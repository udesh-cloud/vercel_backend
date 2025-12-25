"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendSubmissionStatusToTeam = exports.sendSubmissionStatusNotification = exports.markNotificationRead = exports.getRelevantNotifications = void 0;
const supabaseClient_1 = require("../../lib/supabaseClient");
const email_1 = require("../../utils/email");
// ------------------------------------------------------------------
// 1. GET NOTIFICATIONS (Filtering and Joining Read Status)
// ------------------------------------------------------------------
/**
 * Fetches notifications relevant to the user, joined with their read status.
 */
// --- HELPER: Get User Context for Filtering ---
/**
 * Fetches relevant attributes for the user (City, College, Team ID)
 * to compare against notification criteria.
 */
const getUserContext = (userId) => __awaiter(void 0, void 0, void 0, function* () {
    // Fetch team details if the user is in a team
    const { data: membership } = yield supabaseClient_1.supabase
        .from("TeamMembers")
        .select(`
            team_id,
            team:Teams (
                id,
                city,
                college,
                project_category
            )
        `)
        .eq("user_id", userId)
        .maybeSingle();
    // If no team (e.g., user is a Judge or individual), return empty context
    if (!membership || !membership.team)
        return {};
    // Handle Supabase response structure (array vs object)
    const team = Array.isArray(membership.team) ? membership.team[0] : membership.team;
    return {
        teamId: team.id,
        city: team.city,
        college: team.college,
        category: team.project_category
    };
});
// --- SERVICE: Get Relevant Notifications ---
const getRelevantNotifications = (userId, userRole, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Get the user's specific attributes (Context)
    const userContext = yield getUserContext(userId);
    // 2. Fetch Candidates from Announcements table (case-insensitive status check)
    // Try both 'sent' and 'Sent' to handle case variations
    let query = supabaseClient_1.supabase
        .from("Announcements")
        .select("*")
        .order('created_at', { ascending: false });
    // Don't filter by hackathon if not provided - show all announcements
    if (hackathonId) {
        // Include announcements for the specific hackathon OR global announcements (hackathon_id IS NULL)
        // Supabase `.or` accepts a comma-separated list of filters joined with OR
        try {
            query = query.or(`hackathon_id.eq.${hackathonId},hackathon_id.is.null`);
        }
        catch (e) {
            // Fallback to strict equality if .or fails for some reason
            query = query.eq('hackathon_id', hackathonId);
        }
    }
    const { data: notifications, error } = yield query;
    if (error) {
        console.error("Service Error [getRelevantNotifications]:", error.message);
        throw new Error("Failed to retrieve notifications.");
    }
    // total announcements fetched
    // Filter by status case-insensitively (sent/Sent/active/Active)
    const validStatuses = ['sent', 'active'];
    const statusFiltered = (notifications || []).filter((n) => n.status && validStatuses.includes(n.status.toLowerCase()));
    // 3. Apply Criteria Filtering (In-Memory)
    //    We filter out notifications where the user doesn't match the specific 'target_criteria'
    const filteredNotifications = statusFiltered.filter((notification) => {
        // debug: log why each notification is accepted/rejected
        // per-notification checks (debug removed)
        // A. Direct Targeting (Allow if target_user_id specifically matches)
        if (notification.target_user_id && (notification.target_user_id === userId || (Array.isArray(notification.target_user_id) && notification.target_user_id.includes && notification.target_user_id.includes(userId))))
            return true;
        // B. No Criteria (Broadcast) -> Allow
        // If target_criteria is null, undefined, empty object, or empty array, it's a broadcast
        if (!notification.target_criteria)
            return true;
        // Handle if target_criteria is stored as JSON string
        let criteria = notification.target_criteria;
        if (typeof criteria === 'string') {
            try {
                criteria = JSON.parse(criteria);
            }
            catch (e) {
                // If parsing fails, treat as no criteria (broadcast)
                return true;
            }
        }
        // Empty object or array means broadcast
        if (typeof criteria === 'object' && Object.keys(criteria).length === 0)
            return true;
        if (Array.isArray(criteria) && criteria.length === 0)
            return true;
        // C. Check Criteria Matches
        // target_criteria is expected to be an object (e.g., { role: 'participant', city: 'X' })
        for (const key of Object.keys(criteria)) {
            const requiredValue = criteria[key];
            // Skip null or undefined criteria values (treat as wildcard)
            if (requiredValue === null || requiredValue === undefined)
                continue;
            const userValue = userContext[key] || (key === 'role' ? userRole : undefined);
            // 1. If user doesn't have the attribute (e.g. not in a team) but criteria requires it -> Exclude
            if (!userValue)
                return false;
            // 2. Perform comparison (Case-insensitive for strings, strict for IDs)
            if (typeof requiredValue === 'string' && typeof userValue === 'string') {
                if (requiredValue.toLowerCase() !== userValue.toLowerCase())
                    return false;
            }
            else {
                if (requiredValue != userValue)
                    return false;
            }
        }
        return true;
    });
    return filteredNotifications;
});
exports.getRelevantNotifications = getRelevantNotifications;
// ------------------------------------------------------------------
// 2. MARK NOTIFICATION READ
// ------------------------------------------------------------------
/**
 * Inserts or updates a record in the UserNotifications table to mark a notification as read.
 */
const markNotificationRead = (userId, notificationId, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // The frontend may pass either an Announcement id or a Notifications id.
    // UserNotifications.notification_id FK references Notifications.id, so
    // we must ensure we insert a Notifications.id here. Strategy:
    // 1. If `notificationId` already exists in Notifications, use it.
    // 2. Else, if it exists as an Announcement, attempt to find a matching
    //    Notifications row by title+created_at. If none, create one.
    // 3. Use the resolved Notifications id for the UserNotifications upsert.
    let resolvedNotificationId = null;
    try {
        // 1. Check Notifications table directly
        const { data: notifRow } = yield supabaseClient_1.supabase.from('Notifications').select('id').eq('id', notificationId).maybeSingle();
        if (notifRow && notifRow.id) {
            resolvedNotificationId = notifRow.id;
        }
    }
    catch (e) {
        // ignore and continue to Announcement lookup
    }
    if (!resolvedNotificationId) {
        // 2. Check Announcements table for the provided id
        try {
            let annQuery = supabaseClient_1.supabase.from('Announcements').select('id, title, content, created_at, hackathon_id').eq('id', notificationId).maybeSingle();
            if (hackathonId)
                annQuery = annQuery.eq('hackathon_id', hackathonId);
            const { data: annRow, error: annErr } = yield annQuery;
            if (annErr) {
                console.warn('[markNotificationRead] failed to fetch Announcement:', annErr.message);
            }
            if (annRow && annRow.id) {
                // Try find matching Notifications row by title + created_at
                try {
                    const { data: matched } = yield supabaseClient_1.supabase
                        .from('Notifications')
                        .select('id')
                        .eq('title', annRow.title)
                        .eq('created_at', annRow.created_at)
                        .maybeSingle();
                    if (matched && matched.id) {
                        resolvedNotificationId = matched.id;
                    }
                    else {
                        // Create a Notifications row as fallback
                        const { data: created, error: createErr } = yield supabaseClient_1.supabase
                            .from('Notifications')
                            .insert([{ title: annRow.title || 'Announcement', content: annRow.content || '', category: 'announcement', created_at: annRow.created_at }])
                            .select('id')
                            .maybeSingle();
                        if (createErr) {
                            console.warn('[markNotificationRead] failed to create Notifications entry:', createErr.message);
                        }
                        else if (created && created.id) {
                            resolvedNotificationId = created.id;
                        }
                    }
                }
                catch (e) {
                    console.warn('[markNotificationRead] Notifications lookup/create threw:', e);
                }
            }
        }
        catch (e) {
            console.warn('[markNotificationRead] Announcement lookup threw:', e);
        }
    }
    if (!resolvedNotificationId) {
        console.error('[markNotificationRead] could not resolve a Notifications id for provided id:', notificationId);
        throw new Error('Could not resolve notification id for read update.');
    }
    // Upsert ensures we create the record if it doesn't exist, or update it if it does
    const { error } = yield supabaseClient_1.supabase
        .from('UserNotifications')
        .upsert({
        user_id: userId,
        notification_id: resolvedNotificationId,
        is_read: true,
        read_at: new Date().toISOString()
    }, { onConflict: 'user_id, notification_id' }); // Conflict resolution key
    if (error) {
        console.error("Service Error [markNotificationRead]:", error.message);
        throw new Error("Failed to update notification read status.");
    }
});
exports.markNotificationRead = markNotificationRead;
// ------------------------------------------------------------------
// 3. SEND SUBMISSION STATUS CHANGE NOTIFICATION
// ------------------------------------------------------------------
/**
 * Creates an announcement targeted to a single user (team leader) and
 * inserts a corresponding UserNotifications entry so the user sees it
 * in their notification feed immediately.
 */
const sendSubmissionStatusNotification = (leaderUserId, teamName, submissionId, newStatus, adminNote, hackathonId, submissionTitle) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d;
    if (!leaderUserId)
        return;
    const title = `Submission status updated: ${teamName || 'Your team'}`;
    const submissionRef = submissionTitle ? `"${submissionTitle}"` : 'Your submission';
    const body = `${submissionRef} status has been updated to ${newStatus.toUpperCase()}.${adminNote ? ' Note: ' + adminNote : ''}`;
    // Create an announcement targeted at the leader user
    const { data: inserted, error: insertErr } = yield supabaseClient_1.supabase
        .from('Announcements')
        .insert([{
            title,
            content: body,
            target_user_id: leaderUserId,
            hackathon_id: hackathonId || null,
            status: 'sent',
            created_at: new Date().toISOString()
        }])
        .select('*')
        .maybeSingle();
    if (insertErr) {
        console.error('[sendSubmissionStatusNotification] failed to insert announcement:', insertErr.message);
        return;
    }
    // Try to resolve the authoritative primary key value for the inserted announcement.
    // Some deployments have different PK column names (id, announcement_id, etc.),
    // so re-fetch the announcement row and pick the most likely PK.
    const createdAt = new Date().toISOString();
    // If insert returned a row, try to use its created_at to find it; else fall back to the createdAt we constructed.
    const probeCreatedAt = (inserted && (inserted.created_at || (Array.isArray(inserted) && ((_a = inserted[0]) === null || _a === void 0 ? void 0 : _a.created_at)))) || createdAt;
    let fetchedAnn = null;
    try {
        const { data: fetched, error: fetchErr } = yield supabaseClient_1.supabase
            .from('Announcements')
            .select('*')
            .eq('title', title)
            .eq('created_at', probeCreatedAt)
            .maybeSingle();
        if (fetchErr) {
            console.warn('[sendSubmissionStatusNotification] could not fetch announcement after insert:', fetchErr.message);
        }
        else {
            fetchedAnn = fetched;
        }
    }
    catch (e) {
        console.warn('[sendSubmissionStatusNotification] fetch announcement threw:', e);
    }
    const insertedRow = fetchedAnn || (Array.isArray(inserted) ? inserted[0] : inserted);
    // Determine candidate PK value: prefer `id`, then any column that endsWith('_id') but is not target_user_id
    let announcementId = null;
    if (insertedRow) {
        if (insertedRow.id)
            announcementId = insertedRow.id;
        else {
            const keys = Object.keys(insertedRow || {});
            for (const k of keys) {
                if (k === 'target_user_id' || k === 'target_criteria')
                    continue;
                if (k.toLowerCase() === 'announcement_id' || k.toLowerCase() === 'notification_id') {
                    announcementId = insertedRow[k];
                    break;
                }
            }
            // fallback: pick the first key ending with _id that's not target_user_id
            if (!announcementId) {
                for (const k of keys) {
                    if (k === 'target_user_id' || k === 'target_criteria')
                        continue;
                    if (k.endsWith('_id')) {
                        announcementId = insertedRow[k];
                        break;
                    }
                }
            }
        }
    }
    // If we've found a candidate announcementId, insert UserNotifications; otherwise skip to avoid FK violations.
    // Create a corresponding Notifications row (the UserNotifications table references Notifications.id)
    let notificationPk = null;
    try {
        const { data: notifInserted, error: notifErr } = yield supabaseClient_1.supabase
            .from('Notifications')
            .insert([{
                title,
                content: body,
                category: 'announcement'
            }])
            .select('id')
            .maybeSingle();
        if (notifErr) {
            console.warn('[sendSubmissionStatusNotification] failed to insert into Notifications table:', notifErr.message);
        }
        else if (notifInserted) {
            if (Array.isArray(notifInserted))
                notificationPk = (_c = (_b = notifInserted[0]) === null || _b === void 0 ? void 0 : _b.id) !== null && _c !== void 0 ? _c : null;
            else
                notificationPk = (_d = notifInserted.id) !== null && _d !== void 0 ? _d : null;
        }
    }
    catch (e) {
        console.warn('[sendSubmissionStatusNotification] insert into Notifications threw:', e);
    }
    // Prefer the Notifications PK for UserNotifications to satisfy FK; fallback to announcementId if available
    const userNotificationId = notificationPk || announcementId;
    if (userNotificationId) {
        const { error: userNotifErr } = yield supabaseClient_1.supabase
            .from('UserNotifications')
            .insert([{
                user_id: leaderUserId,
                notification_id: userNotificationId,
                is_read: false,
                created_at: new Date().toISOString()
            }]);
        if (userNotifErr) {
            console.error('[sendSubmissionStatusNotification] failed to insert user notification:', userNotifErr.message);
        }
    }
    else {
        console.warn('[sendSubmissionStatusNotification] no notification id available; skipping UserNotifications insert to avoid FK error');
    }
});
exports.sendSubmissionStatusNotification = sendSubmissionStatusNotification;
/**
 * Send submission status notification to all members of a team:
 * - Inserts an Announcement with `target_criteria: { teamId }` so clients
 *   filtering via `getRelevantNotifications` will surface it.
 * - Inserts UserNotifications rows for each member so their feed shows it immediately.
 * - Sends an email to each team member (if email present).
 */
const sendSubmissionStatusToTeam = (teamId, teamName, submissionId, newStatus, adminNote, hackathonId, submissionTitle) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d;
    if (!teamId)
        return;
    // 1. Fetch team member user IDs and emails
    const { data: members, error: membersErr } = yield supabaseClient_1.supabase
        .from('TeamMembers')
        .select('user_id, user:Users(id, email)')
        .eq('team_id', teamId);
    if (membersErr) {
        console.error('[sendSubmissionStatusToTeam] failed to fetch team members:', membersErr.message);
        return;
    }
    const userRows = (members || []).map((m) => {
        var _a;
        return ({
            user_id: m.user_id,
            email: ((_a = m.user) === null || _a === void 0 ? void 0 : _a.email) || null
        });
    }).filter((r) => r.user_id);
    // 2. Create announcement targeted at teamId via target_criteria
    const title = `Submission status updated: ${teamName || 'Your team'}`;
    const submissionRef = submissionTitle ? `"${submissionTitle}"` : 'Your submission';
    const body = `${submissionRef} status has been updated to ${newStatus.toUpperCase()}.${adminNote ? ' Note: ' + adminNote : ''}`;
    const { data: inserted, error: insertErr } = yield supabaseClient_1.supabase
        .from('Announcements')
        .insert([{
            title,
            content: body,
            target_user_id: null,
            target_criteria: JSON.stringify({ teamId }),
            hackathon_id: hackathonId || null,
            status: 'sent',
            created_at: new Date().toISOString()
        }])
        .select('*')
        .maybeSingle();
    if (insertErr) {
        console.error('[sendSubmissionStatusToTeam] failed to insert announcement:', insertErr.message);
    }
    // Re-resolve inserted announcement row to find authoritative PK column/value
    const probeCreatedAt = (inserted && (inserted.created_at || (Array.isArray(inserted) && ((_a = inserted[0]) === null || _a === void 0 ? void 0 : _a.created_at)))) || new Date().toISOString();
    let fetchedAnn = null;
    try {
        const { data: fetched, error: fetchErr } = yield supabaseClient_1.supabase
            .from('Announcements')
            .select('*')
            .eq('title', title)
            .eq('created_at', probeCreatedAt)
            .maybeSingle();
        if (fetchErr) {
            console.warn('[sendSubmissionStatusToTeam] could not fetch announcement after insert:', fetchErr.message);
        }
        else {
            fetchedAnn = fetched;
        }
    }
    catch (e) {
        console.warn('[sendSubmissionStatusToTeam] fetch announcement threw:', e);
    }
    const insertedRow = fetchedAnn || (Array.isArray(inserted) ? inserted[0] : inserted);
    let announcementId = null;
    if (insertedRow) {
        if (insertedRow.id)
            announcementId = insertedRow.id;
        else {
            const keys = Object.keys(insertedRow || {});
            for (const k of keys) {
                if (k === 'target_user_id' || k === 'target_criteria')
                    continue;
                if (k.toLowerCase() === 'announcement_id' || k.toLowerCase() === 'notification_id') {
                    announcementId = insertedRow[k];
                    break;
                }
            }
            if (!announcementId) {
                for (const k of keys) {
                    if (k === 'target_user_id' || k === 'target_criteria')
                        continue;
                    if (k.endsWith('_id')) {
                        announcementId = insertedRow[k];
                        break;
                    }
                }
            }
        }
    }
    // 3. Insert UserNotifications for each member and send email
    if (userRows.length > 0) {
        // Insert into Notifications table to get a notification id that satisfies FK on UserNotifications
        let notificationPk = null;
        try {
            const { data: notifInserted, error: notifErr } = yield supabaseClient_1.supabase
                .from('Notifications')
                .insert([{
                    title,
                    content: body,
                    category: 'announcement'
                }])
                .select('id')
                .maybeSingle();
            if (notifErr) {
                console.warn('[sendSubmissionStatusToTeam] failed to insert into Notifications table:', notifErr.message);
            }
            else if (notifInserted) {
                if (Array.isArray(notifInserted))
                    notificationPk = (_c = (_b = notifInserted[0]) === null || _b === void 0 ? void 0 : _b.id) !== null && _c !== void 0 ? _c : null;
                else
                    notificationPk = (_d = notifInserted.id) !== null && _d !== void 0 ? _d : null;
            }
        }
        catch (e) {
            console.warn('[sendSubmissionStatusToTeam] insert into Notifications threw:', e);
        }
        const userNotificationId = notificationPk || announcementId;
        if (!userNotificationId) {
            console.warn('[sendSubmissionStatusToTeam] no notification id available; skipping UserNotifications insert to avoid FK error');
        }
        else {
            const userNotifInserts = userRows.map((u) => ({
                user_id: u.user_id,
                notification_id: userNotificationId,
                is_read: false,
                created_at: new Date().toISOString()
            }));
            const { error: userNotifErr } = yield supabaseClient_1.supabase
                .from('UserNotifications')
                .insert(userNotifInserts);
            if (userNotifErr) {
                console.error('[sendSubmissionStatusToTeam] failed to insert user notifications:', userNotifErr.message);
            }
        }
        // Also create per-user Announcements targeted at each member so
        // `getRelevantNotifications` (which queries Announcements) will surface them
        try {
            const perUserAnnouncements = userRows.map((u) => ({
                title,
                content: body,
                target_user_id: u.user_id,
                target_criteria: null,
                hackathon_id: hackathonId || null,
                status: 'sent',
                created_at: new Date().toISOString()
            }));
            const { data: perAnnRows, error: perAnnErr } = yield supabaseClient_1.supabase
                .from('Announcements')
                .insert(perUserAnnouncements)
                .select('*');
            if (perAnnErr) {
                console.warn('[sendSubmissionStatusToTeam] failed to insert per-user announcements:', perAnnErr.message);
            }
        }
        catch (e) {
            console.warn('[sendSubmissionStatusToTeam] per-user announcements insert threw:', e);
        }
        // Send emails in parallel (best-effort)
        yield Promise.all(userRows.map((u) => __awaiter(void 0, void 0, void 0, function* () {
            if (!u.email)
                return;
            try {
                yield (0, email_1.sendTemplateEmail)({
                    to: u.email,
                    subject: title,
                    title: title,
                    bodyHtml: `<p>${body}</p>`,
                    textFallback: String(body)
                });
            }
            catch (e) {
                console.error('[sendSubmissionStatusToTeam] email to', u.email, 'failed:', (e === null || e === void 0 ? void 0 : e.message) || e);
            }
        })));
    }
});
exports.sendSubmissionStatusToTeam = sendSubmissionStatusToTeam;
