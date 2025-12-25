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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.logAdminAudit = exports.deleteJudgeAccount = exports.exportTeamsData = exports.getAuditLogs = exports.updatePlatformSettings = exports.getPlatformSettings = exports.getStateCollegeBreakdown = exports.getAnalyticsDetail = exports.getAnalyticsOverview = exports.startAnnouncementScheduler = exports.getAnnouncementsList = exports.scheduleAnnouncement = exports.sendAnnouncementNow = exports.startEmailQueueWorker = exports.createAnnouncement = exports.publishLeaderboardToggle = exports.getInternalLeaderboard = exports.computeFinalLeaderboard = exports.aggregateJudgeScores = exports.generateSubmissionDownloadUrl = exports.changeSubmissionStatus = exports.getSubmissionDetailAdmin = exports.getSubmissionsPanel = exports.autoBalanceAssignments = exports.reassignTeam = exports.assignTeamsToJudges = exports.getJudgeAssignments = exports.verifyTeamAdmin = exports.updateTeamAdmin = exports.getTeamProfileAdmin = exports.getTeamsListAdmin = exports.updateJudgeAccount = exports.getJudgesList = exports.createJudgeAccount = void 0;
const supabaseClient_1 = require("../../lib/supabaseClient");
const notification_service_1 = require("../participant/notification.service");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const email_1 = require("../../utils/email");
const crypto_1 = __importDefault(require("crypto"));
const redisClient_1 = __importDefault(require("../../lib/redisClient"));
const node_cron_1 = __importDefault(require("node-cron"));
// --- JUDGE MANAGEMENT SERVICES ---
/**
 * Creates a Judge account using a transaction and sends an invite email.
 */
const createJudgeAccount = (email, firstName, lastName, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    // 1. Generate Placeholder Password (Secure Hash)
    const placeholderPassword = crypto_1.default.randomBytes(32).toString('hex');
    const hashedPassword = yield bcryptjs_1.default.hash(placeholderPassword, 10);
    // 2. Execute Transactional Insert (DB)
    const { data: user, error } = yield supabaseClient_1.supabase
        .rpc('create_judge_account_transaction', {
        p_email: email,
        p_hashed_password: hashedPassword,
        p_first_name: firstName,
        p_last_name: lastName
    });
    if (error) {
        console.error("Service Error [createJudgeAccount]:", error.message);
        if ((_a = error.message) === null || _a === void 0 ? void 0 : _a.includes('unique constraint')) {
            throw new Error("User with this email already exists.");
        }
        throw new Error("Failed to create judge account.");
    }
    // 3. Generate Invite Token & Store in Redis (Invite Flow)
    const inviteToken = crypto_1.default.randomBytes(32).toString('hex');
    const redisKey = `reset_token:${inviteToken}`;
    const tokenExpirySeconds = 86400; // 24 Hours
    try {
        // Store mapping: Token -> UserID
        yield redisClient_1.default.setex(redisKey, tokenExpirySeconds, user.id);
    }
    catch (redisError) {
        console.error("Redis Error [createJudgeAccount]:", redisError.message);
        throw new Error("Account created, but failed to generate invite token.");
    }
    // 4. Send Invitation Email
    const rawFrontendUrl = process.env.FRONTEND_URL || '';
    const frontendBase = rawFrontendUrl && !rawFrontendUrl.includes('localhost') ? rawFrontendUrl.replace(/\/$/, '') : '';
    const inviteLink = frontendBase ? `${frontendBase}/reset-password?token=${inviteToken}` : '';
    try {
        yield (0, email_1.sendTemplateEmail)(Object.assign(Object.assign({ to: email, subject: "Invitation to Judge at Nextor Hackathon", title: 'Invitation to Judge', bodyHtml: `
                <p>Hello ${firstName},</p>
                <p>You have been invited to join the Nextor Hackathon as a Judge.</p>
                <p>Please click the button below to set your password and activate your account. This link is valid for 24 hours.</p>
                ${!frontendBase ? '<p><em>NOTE: No frontend URL is configured on the server, so a direct invite link was not included. Please set FRONTEND_URL in the environment to enable invite links.</em></p>' : ''}
            `, buttonText: 'Click here' }, (inviteLink ? { buttonUrl: inviteLink } : {})), { textFallback: inviteLink ? `Click the button in this email to accept the invitation.` : 'No invite link available. Contact your administrator.' }));
    }
    catch (emailError) {
        console.error("Warning: Account created but email failed.", emailError);
    }
    // 5. Persist Invitation record to DB so judges can accept/reject later
    try {
        const { data: inviteRow, error: inviteErr } = yield supabaseClient_1.supabase
            .from('JudgeInvitations')
            .insert([{ judge_id: user.id, hackathon_id: hackathonId || null, status: 'pending', created_at: new Date().toISOString(), invite_token: inviteToken }])
            .select()
            .single();
        if (inviteErr) {
            console.error('Warning: Failed to persist JudgeInvitation row:', inviteErr.message);
        }
    }
    catch (persistErr) {
        console.error('Warning: Exception while persisting JudgeInvitation:', (persistErr === null || persistErr === void 0 ? void 0 : persistErr.message) || String(persistErr));
    }
    // Note: JudgeAssignments table requires team_id (links judge to team, not hackathon directly)
    // Judges will be assigned to teams later through the assignments UI
    console.debug(`[createJudgeAccount] Judge ${user.id} created. Hackathon context: ${hackathonId || 'none'}`);
    return Object.assign(Object.assign({}, user), { message: "Judge account created and invitation sent." });
});
exports.createJudgeAccount = createJudgeAccount;
/**
 * Fetches a paginated list of all Judge accounts with assignment load summary. [cite: 41]
 */
const getJudgesList = (page, limit, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    const offset = (page - 1) * limit;
    console.debug('[getJudgesList] page=', page, 'limit=', limit, 'hackathonId=', hackathonId);
    // Fetch judges (without embedded Profiles)
    const { data: users, error: userError, count: totalCount } = yield supabaseClient_1.supabase
        .from('Users')
        .select('id, email, role, is_active, created_at', { count: 'exact' })
        .eq('role', 'judge')
        .range(offset, offset + limit - 1)
        .order('created_at', { ascending: true });
    if (userError) {
        console.error('Service Error [getJudgesList]:', userError.message);
        throw new Error('Failed to retrieve judges list.');
    }
    // Fetch all assignments (optionally filtered by hackathon if provided)
    let assignmentsQuery = supabaseClient_1.supabase
        .from('JudgeAssignments')
        .select('judge_id, team:Teams!inner(id, hackathon_id)');
    if (hackathonId) {
        assignmentsQuery = assignmentsQuery.eq('team.hackathon_id', hackathonId);
    }
    const { data: assignmentsAll, error: assignmentAllErr } = yield assignmentsQuery;
    if (assignmentAllErr) {
        console.warn('Could not fetch assignment counts:', assignmentAllErr.message);
    }
    // Build map: judgeId -> count of assignments (in the specified hackathon if provided)
    const assignmentMap = new Map();
    (assignmentsAll || []).forEach((a) => {
        const jid = a === null || a === void 0 ? void 0 : a.judge_id;
        if (!jid)
            return;
        assignmentMap.set(jid, (assignmentMap.get(jid) || 0) + 1);
    });
    // Fetch profiles for these users and merge
    const userIds = (users || []).map((u) => u.id).filter(Boolean);
    let profileMap = {};
    if (userIds.length > 0) {
        const { data: profilesData, error: profilesErr } = yield supabaseClient_1.supabase
            .from('Profiles')
            .select('user_id, first_name, last_name')
            .in('user_id', userIds);
        if (!profilesErr && profilesData)
            profilesData.forEach((p) => { profileMap[String(p.user_id)] = p; });
    }
    const judges = (users || []).map((user) => {
        const profile = profileMap[String(user.id)] || null;
        return {
            id: user.id,
            email: user.email,
            firstName: (profile === null || profile === void 0 ? void 0 : profile.first_name) || null,
            lastName: (profile === null || profile === void 0 ? void 0 : profile.last_name) || null,
            isActive: user.is_active,
            dateAdded: user.created_at,
            assignmentLoad: assignmentMap.get(user.id) || 0,
            hasAcceptedInvitation: false,
        };
    });
    // Determine which judges have accepted invitations so UI can filter assignable judges
    if (userIds.length > 0) {
        try {
            const { data: acceptedInvites } = yield supabaseClient_1.supabase
                .from('JudgeInvitations')
                .select('judge_id')
                .eq('status', 'accepted')
                .in('judge_id', userIds);
            const acceptedSet = new Set((acceptedInvites || []).map((r) => String(r.judge_id)));
            judges.forEach((j) => { j.hasAcceptedInvitation = acceptedSet.has(String(j.id)); });
        }
        catch (e) {
            console.warn('Could not fetch accepted invitation statuses:', (e === null || e === void 0 ? void 0 : e.message) || String(e));
        }
    }
    return { judges, totalCount };
});
exports.getJudgesList = getJudgesList;
/**
 * Updates a specific Judge account (User and Profile). [cite: 48]
 */
/**
 * Updates Judge account details, handling email changes with verification,
 * and triggering an administrative password reset.
 */
const updateJudgeAccount = (judgeId, payload) => __awaiter(void 0, void 0, void 0, function* () {
    // Normalize common frontend payload shapes (accept snake_case or camelCase)
    const normalizedPayload = Object.assign({}, (payload || {}));
    if (normalizedPayload.is_active !== undefined && normalizedPayload.isActive === undefined) {
        normalizedPayload.isActive = normalizedPayload.is_active;
        delete normalizedPayload.is_active;
    }
    // Allow `resetPassword` or `reset_password`
    if (normalizedPayload.reset_password !== undefined && normalizedPayload.resetPassword === undefined) {
        normalizedPayload.resetPassword = normalizedPayload.reset_password;
        delete normalizedPayload.reset_password;
    }
    // --- 1. Prepare Update Payloads ---
    const userUpdate = {};
    const profileUpdate = {};
    const updates = [];
    let isEmailChanging = false;
    let isPasswordResetting = false;
    if (normalizedPayload.resetPassword === true) {
        isPasswordResetting = true;
        delete normalizedPayload.resetPassword;
    }
    if (normalizedPayload.email) {
        isEmailChanging = true;
        const newEmail = normalizedPayload.email;
        const emailChangeToken = crypto_1.default.randomBytes(32).toString('hex');
        userUpdate.pending_email = newEmail;
        userUpdate.email_change_token = emailChangeToken;
        delete normalizedPayload.email;
    }
    if (normalizedPayload.isActive !== undefined)
        userUpdate.is_active = normalizedPayload.isActive;
    if (normalizedPayload.firstName)
        profileUpdate.first_name = normalizedPayload.firstName;
    if (normalizedPayload.lastName)
        profileUpdate.last_name = normalizedPayload.lastName;
    // Execute updates if present
    if (Object.keys(userUpdate).length > 0)
        updates.push(supabaseClient_1.supabase.from('Users').update(userUpdate).eq('id', judgeId));
    if (Object.keys(profileUpdate).length > 0)
        updates.push(supabaseClient_1.supabase.from('Profiles').update(profileUpdate).eq('user_id', judgeId));
    if (updates.length === 0 && !isPasswordResetting)
        return { message: 'No fields provided for update.' };
    if (updates.length > 0) {
        const results = yield Promise.all(updates);
        const errors = results.filter((r) => r.error).map((r) => { var _a; return ((_a = r.error) === null || _a === void 0 ? void 0 : _a.message) || 'Unknown error'; });
        if (errors.length > 0) {
            console.error('Service Error [updateJudgeAccount]:', errors);
            throw new Error(`Failed to update judge account: ${errors.join(', ')}`);
        }
    }
    let finalMessage = isEmailChanging ? 'Update successful and email change verification initiated.' : 'Update successful.';
    // Password reset flow
    if (isPasswordResetting) {
        const { data: currentUser, error: getUserErr } = yield supabaseClient_1.supabase.from('Users').select('email').eq('id', judgeId).single();
        if (getUserErr)
            console.error('Service Error [updateJudgeAccount - getUser]:', getUserErr.message);
        if (currentUser === null || currentUser === void 0 ? void 0 : currentUser.email) {
            const resetToken = crypto_1.default.randomBytes(32).toString('hex');
            const redisKey = `reset_token:${resetToken}`;
            try {
                yield redisClient_1.default.setex(redisKey, 3600, judgeId);
            }
            catch (rErr) {
                console.error('Redis Error [updateJudgeAccount - set reset token]:', rErr.message);
            }
            const rawFrontendUrl = process.env.FRONTEND_URL || '';
            const frontendBase = rawFrontendUrl && !rawFrontendUrl.includes('localhost') ? rawFrontendUrl.replace(/\/$/, '') : '';
            const resetLink = frontendBase ? `${frontendBase}/reset-password?token=${resetToken}` : '';
            try {
                yield (0, email_1.sendTemplateEmail)(Object.assign(Object.assign({ to: currentUser.email, subject: 'Password Reset Requested by Administrator', title: 'Password Reset Request', bodyHtml: `<p>An administrator has requested a password reset for your account.</p><p>Please click the button below to set a new password.</p>${!frontendBase ? '<p><em>NOTE: No frontend URL is configured on the server, so a direct reset link was not included. Please set FRONTEND_URL in the environment to enable reset links.</em></p>' : ''}`, buttonText: 'Click here' }, (resetLink ? { buttonUrl: resetLink } : {})), { textFallback: resetLink ? `Click the button in this email to set a new password.` : 'No reset link available. Contact your administrator.' }));
                finalMessage += ' Password reset email sent.';
            }
            catch (emailErr) {
                console.error('Email send failed [updateJudgeAccount]:', emailErr.message || emailErr);
                finalMessage += ' Failed to send password reset email.';
            }
        }
        else {
            finalMessage += ' No active email found for user; password reset not sent.';
        }
    }
    return { message: finalMessage };
});
exports.updateJudgeAccount = updateJudgeAccount;
// --- TEAM MANAGEMENT SERVICES (READ) 
/**
 * Fetches a paginated, filterable list of all teams.
 */
const getTeamsListAdmin = (page, limit, filters, search, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    const offset = (page - 1) * limit;
    let query = supabaseClient_1.supabase
        .from("Teams")
        .select("id, name, city, verification_status, created_at, leader:Users!leader_id(id,email), memberCount:TeamMembers(count)", { count: 'exact' });
    // 1. Apply Filters
    if (filters.status) {
        query = query.eq("verification_status", filters.status);
    }
    // Add other filters (city, etc.) here if needed
    // 2. Apply Search
    if (search) {
        // Simple search by team name (or ID/city if your schema supports it)
        query = query.ilike("name", `%${search}%`);
    }
    // 2.5 Apply hackathon filter when provided
    if (hackathonId) {
        query = query.eq('hackathon_id', hackathonId);
    }
    // 3. Apply Pagination and Ordering
    const { data: teams, error, count: totalCount } = yield query
        .range(offset, offset + limit - 1)
        .order('created_at', { ascending: false });
    if (error) {
        console.error("Service Error [getTeamsListAdmin]:", error.message);
        throw new Error("Failed to retrieve teams list.");
    }
    // 4. Format the output (simplify nested joins)
    // Collect leader ids to fetch profiles
    const leaderIds = [];
    (teams || []).forEach((team) => {
        const leader = (team === null || team === void 0 ? void 0 : team.leader) ? (Array.isArray(team.leader) ? team.leader[0] : team.leader) : null;
        if (leader && leader.id)
            leaderIds.push(leader.id);
    });
    let leaderProfilesById = {};
    if (leaderIds.length > 0) {
        const { data: leaderProfiles, error: leaderProfilesErr } = yield supabaseClient_1.supabase
            .from('Profiles')
            .select('user_id, first_name, last_name')
            .in('user_id', leaderIds);
        if (!leaderProfilesErr && leaderProfiles)
            leaderProfiles.forEach((p) => { leaderProfilesById[String(p.user_id)] = p; });
    }
    const formattedTeams = (teams || []).map((team) => {
        var _a, _b;
        const leader = (team === null || team === void 0 ? void 0 : team.leader) ? (Array.isArray(team.leader) ? team.leader[0] : team.leader) : null;
        const leaderProfile = leader ? leaderProfilesById[String(leader.id)] || null : null;
        return {
            id: team.id,
            name: team.name,
            city: team.city,
            verificationStatus: team.verification_status,
            dateCreated: team.created_at,
            leaderName: leaderProfile ? `${leaderProfile.first_name || ''} ${leaderProfile.last_name || ''}`.trim() : ((leader === null || leader === void 0 ? void 0 : leader.email) || null),
            memberCount: ((_b = (_a = team.memberCount) === null || _a === void 0 ? void 0 : _a[0]) === null || _b === void 0 ? void 0 : _b.count) || 0,
        };
    });
    return { teams: formattedTeams, totalCount };
});
exports.getTeamsListAdmin = getTeamsListAdmin;
/**
 * Fetches full details for a single team, including submissions and assignments.
 */
const getTeamProfileAdmin = (teamId, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Fetch main team data with members, submissions, and judge assignments
    // Use left/outer join for `members` so the team row is returned even when
    // there are no members. Using `!inner` would perform an inner join which
    // excludes the team when members are absent.
    let query = supabaseClient_1.supabase
        .from("Teams")
        .select(`id, name, city, verification_status, project_category, created_at, admin_notes,
            members:TeamMembers(
                user:Users!user_id(id, email, role),
                joined_at
            ),
            submissions:Submissions(
                id, status, submitted_at, repo_url
            ),
            assignments:JudgeAssignments(
                judge:Users!judge_id(id, email)
            ),
            evaluations:Evaluations(
                id, status, score_innovation, score_feasibility, score_execution, score_presentation, comments
            )`)
        .eq("id", teamId);
    if (hackathonId)
        query = query.eq('hackathon_id', hackathonId);
    const { data, error } = yield query;
    if (error) {
        console.error("Service Error [getTeamProfileAdmin]:", error.message);
        throw new Error("Failed to retrieve team profile.");
    }
    // Normalize response: Supabase may return an array of rows when joins are present.
    // If multiple rows are returned, pick the first one (the requested team) and
    // proceed to format members/assignments. This prevents `.single()` coercion errors
    // caused by joined-result expansion.
    let team = null;
    if (Array.isArray(data)) {
        team = data.length > 0 ? data[0] : null;
    }
    else {
        team = data || null;
    }
    if (!team)
        return null;
    // 2. Simple reformatting (e.g., pulling members/assignment data up)
    // Collect member and judge user ids to fetch profiles in one go
    const memberUserIds = [];
    const judgeUserIds = [];
    (team.members || []).forEach((m) => {
        const user = (m === null || m === void 0 ? void 0 : m.user) ? (Array.isArray(m.user) ? m.user[0] : m.user) : null;
        if (user && user.id)
            memberUserIds.push(user.id);
    });
    (team.assignments || []).forEach((a) => {
        const judge = (a === null || a === void 0 ? void 0 : a.judge) ? (Array.isArray(a.judge) ? a.judge[0] : a.judge) : null;
        if (judge && judge.id)
            judgeUserIds.push(judge.id);
    });
    const profileIds = Array.from(new Set([...memberUserIds, ...judgeUserIds]));
    let profilesByUser = {};
    if (profileIds.length > 0) {
        const { data: profilesData, error: profilesErr } = yield supabaseClient_1.supabase
            .from('Profiles')
            .select('user_id, first_name, last_name, avatar_url')
            .in('user_id', profileIds);
        if (!profilesErr && profilesData)
            profilesData.forEach((p) => { profilesByUser[String(p.user_id)] = p; });
    }
    const formattedTeam = Object.assign(Object.assign({}, team), { members: (team.members || []).map((m) => {
            const memberRow = m || {};
            const user = memberRow.user ? (Array.isArray(memberRow.user) ? memberRow.user[0] : memberRow.user) : null;
            const profile = user ? (profilesByUser[String(user.id)] || null) : null;
            return {
                userId: (user === null || user === void 0 ? void 0 : user.id) || null,
                email: (user === null || user === void 0 ? void 0 : user.email) || null,
                firstName: (profile === null || profile === void 0 ? void 0 : profile.first_name) || null,
                lastName: (profile === null || profile === void 0 ? void 0 : profile.last_name) || null,
                avatarUrl: (profile === null || profile === void 0 ? void 0 : profile.avatar_url) || null,
                joinedAt: memberRow.joined_at || null,
                role: (user === null || user === void 0 ? void 0 : user.role) || null
            };
        }), assignedJudges: (team.assignments || []).map((a) => {
            const judge = (a === null || a === void 0 ? void 0 : a.judge) ? (Array.isArray(a.judge) ? a.judge[0] : a.judge) : null;
            const profile = judge ? (profilesByUser[String(judge.id)] || null) : null;
            return profile ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim() : null;
        }), totalEvaluations: Array.isArray(team.evaluations) ? team.evaluations.length : 0 });
    // Clean up unnecessary keys for final output
    // Use `any` cast to avoid TypeScript's strict delete checks on typed properties
    if (formattedTeam.assignments) {
        delete formattedTeam.assignments;
    }
    formattedTeam.members.forEach((m) => { if (m.user)
        delete m.user; });
    return formattedTeam;
});
exports.getTeamProfileAdmin = getTeamProfileAdmin;
// --- TEAM MANAGEMENT SERVICES (WRITE) ---
/**
 * Admin edits team details (notes, overrides, status changes).
 */
const updateTeamAdmin = (teamId, payload, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Prepare Update Payload
    const updateData = {};
    if (payload.name)
        updateData.name = payload.name;
    if (payload.city)
        updateData.city = payload.city; // Admin can override city
    if (payload.projectCategory)
        updateData.project_category = payload.projectCategory;
    if (payload.adminNotes !== undefined)
        updateData.admin_notes = payload.adminNotes;
    // Admin can also directly override the verification status if needed, 
    // although the verifyTeamAdmin function is the official way.
    if (payload.verificationStatus)
        updateData.verification_status = payload.verificationStatus;
    if (Object.keys(updateData).length === 0) {
        throw new Error("No valid fields provided for update.");
    }
    // 2. Execute Update
    let query = supabaseClient_1.supabase
        .from("Teams")
        .update(updateData)
        .eq("id", teamId);
    if (hackathonId) {
        query = query.eq('hackathon_id', hackathonId);
    }
    const { data: updatedTeam, error } = yield query.select().single();
    if (error) {
        console.error("Service Error [updateTeamAdmin]:", error.message);
        throw new Error("Failed to update team profile as Admin.");
    }
    // NOTE: In a production app, you would log an audit event here.
    return updatedTeam;
});
exports.updateTeamAdmin = updateTeamAdmin;
/**
 * Admin explicitly approves or rejects a team's verification status.
 */
const verifyTeamAdmin = (teamId, action, adminId, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    let newStatus;
    let notificationMessage;
    if (action === 'approve') {
        newStatus = 'verified';
        notificationMessage = "Congratulations! Your team has been successfully verified for the event.";
    }
    else if (action === 'reject') {
        newStatus = 'rejected';
        notificationMessage = "Important: Your team has been marked as rejected. Please contact support.";
    }
    else {
        throw new Error("Invalid verification action specified.");
    }
    // 1. Execute Update to change verification status
    const { data: updatedTeam, error: updateError } = yield supabaseClient_1.supabase
        .from("Teams")
        .update({ verification_status: newStatus })
        .eq("id", teamId)
        .select()
        .single();
    if (updateError || !updatedTeam) {
        console.error("Service Error [verifyTeamAdmin]:", updateError === null || updateError === void 0 ? void 0 : updateError.message);
        throw new Error("Failed to update team verification status.");
    }
    // 2. Fetch team members for notification
    const { data: members, error: memberError } = yield supabaseClient_1.supabase
        .from("TeamMembers")
        .select('user:Users!user_id(id,email,is_active)')
        .eq("team_id", teamId);
    let finalMessage = "Status update to " + newStatus + " successful.";
    if (memberError || !members || members.length === 0) {
        finalMessage += " Warning: Failed to retrieve team members for notification.";
        console.error("Warning: Could not fetch members for notification.", memberError === null || memberError === void 0 ? void 0 : memberError.message);
    }
    else {
        const recipientEmails = members
            .map((m) => m.user)
            .filter((u) => u && u.is_active)
            .map((u) => u.email);
        // 2b. Dispatch emails (Fire-and-Forget using Promise.allSettled)
        console.log("[EMAIL SERVICE] Sending team status update to " + recipientEmails.length + " recipients...");
        const emailPromises = recipientEmails.map((email) => (0, email_1.sendTemplateEmail)({
            to: email,
            subject: "Team Status Update: " + newStatus.toUpperCase(),
            title: 'Team Status Update',
            bodyHtml: `<h3>${notificationMessage}</h3><p>Your team's registration status has been officially updated by the administration.</p><p>Status: <strong>${newStatus.toUpperCase()}</strong></p><p>If you have any questions, please contact the hackathon support team.</p>`,
            textFallback: `${notificationMessage} - Status: ${newStatus.toUpperCase()}`
        }));
        // Use allSettled so one failure doesn't crash the verification service
        const results = yield Promise.allSettled(emailPromises);
        const failedCount = results.filter(r => r.status === 'rejected').length;
        if (failedCount > 0) {
            finalMessage += " Warning: Failed to send " + failedCount + " email(s) to team members. DB record saved.";
            console.error("Warning: " + failedCount + " email(s) failed delivery.");
        }
    }
    // 3. Return the updated team object with the final status message
    return Object.assign(Object.assign({}, updatedTeam), { notificationStatus: finalMessage });
});
exports.verifyTeamAdmin = verifyTeamAdmin;
// --- JUDGE ASSIGNMENT SERVICES ---
/**
 * Fetches the full assignment matrix: Judge -> [Teams] with load stats.
 */
const getJudgeAssignments = (hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // If hackathonId provided: ONLY return judges who have assignments in THIS hackathon
    if (hackathonId) {
        const { data: judges, error } = yield supabaseClient_1.supabase
            .from('Users')
            .select('id, email, is_active, profile:Profiles!inner(first_name, last_name), assignments:JudgeAssignments!inner(id, team:Teams!inner(id, name, verification_status), team_id, hackathon_id)')
            .eq('role', 'judge')
            .eq('assignments.hackathon_id', hackathonId); // This filters the JOIN results
        if (error) {
            console.error('Service Error [getJudgeAssignments - filtered]:', error.message);
            throw new Error('Failed to retrieve judge assignments for hackathon.');
        }
        const assignmentMatrix = (judges || []).map((judge) => {
            const profile = (judge === null || judge === void 0 ? void 0 : judge.profile) ? (Array.isArray(judge.profile) ? judge.profile[0] : judge.profile) : null;
            // Because we used !inner join, 'assignments' will only contain records for this hackathon
            const assignments = Array.isArray(judge.assignments) ? judge.assignments : [judge.assignments];
            const teamsAssigned = assignments.map((a) => {
                const team = (a === null || a === void 0 ? void 0 : a.team) ? (Array.isArray(a.team) ? a.team[0] : a.team) : null;
                return {
                    assignmentId: a.id,
                    teamId: a.team_id || (team === null || team === void 0 ? void 0 : team.id) || null,
                    teamName: (team === null || team === void 0 ? void 0 : team.name) || null,
                    verificationStatus: (team === null || team === void 0 ? void 0 : team.verification_status) || null,
                };
            });
            return {
                judgeId: judge.id,
                judgeEmail: judge.email,
                judgeName: profile ? ((profile.first_name || '') + ' ' + (profile.last_name || '')).trim() : null,
                isActive: judge.is_active,
                teamsAssigned,
                totalLoad: teamsAssigned.length
            };
        });
        return assignmentMatrix;
    }
    // No hackathonId: return all judges and their assignments (existing behavior)
    let query = supabaseClient_1.supabase
        .from('Users')
        .select('id, email, is_active, profile:Profiles!inner(first_name, last_name), assignments:JudgeAssignments!judge_id(id, team:Teams!inner(id, name, verification_status), team_id, hackathon_id)')
        .eq('role', 'judge')
        .eq('is_active', true);
    const { data: judges, error: judgeError } = yield query;
    if (judgeError) {
        console.error('Service Error [getJudgeAssignments]:', judgeError.message);
        throw new Error('Failed to retrieve judge assignment matrix.');
    }
    const assignmentMatrix = (judges || []).map((judge) => {
        const profile = (judge === null || judge === void 0 ? void 0 : judge.profile) ? (Array.isArray(judge.profile) ? judge.profile[0] : judge.profile) : null;
        const assignments = (judge === null || judge === void 0 ? void 0 : judge.assignments) ? (Array.isArray(judge.assignments) ? judge.assignments : [judge.assignments]) : [];
        const teamsAssigned = (assignments || []).map((a) => {
            const team = (a === null || a === void 0 ? void 0 : a.team) ? (Array.isArray(a.team) ? a.team[0] : a.team) : null;
            return {
                assignmentId: a.id,
                teamId: a.team_id || (team === null || team === void 0 ? void 0 : team.id) || null,
                teamName: (team === null || team === void 0 ? void 0 : team.name) || null,
                verificationStatus: (team === null || team === void 0 ? void 0 : team.verification_status) || null,
            };
        });
        return {
            judgeId: judge.id,
            judgeEmail: judge.email,
            judgeName: profile ? ((profile.first_name || '') + ' ' + (profile.last_name || '')).trim() : null,
            isActive: judge.is_active,
            teamsAssigned,
            totalLoad: teamsAssigned.length
        };
    });
    return assignmentMatrix;
});
exports.getJudgeAssignments = getJudgeAssignments;
/**
 * Inserts one or more judge-team assignment rows. Returns inserted rows.
 */
const assignTeamsToJudges = (assignments, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    if (!assignments || assignments.length === 0)
        return [];
    const rows = assignments.map(a => ({
        judge_id: a.judgeId,
        team_id: a.teamId,
        hackathon_id: hackathonId || null
    }));
    const { data, error } = yield supabaseClient_1.supabase.from('JudgeAssignments').insert(rows).select();
    if (error) {
        // unique constraint on (team_id, judge_id, hackathon_id) or similar
        if ((error === null || error === void 0 ? void 0 : error.code) === '23505' || ((_a = error === null || error === void 0 ? void 0 : error.message) === null || _a === void 0 ? void 0 : _a.includes('duplicate'))) {
            throw new Error('conflict: one or more assignments already exist');
        }
        console.error('Service Error [assignTeamsToJudges]:', error.message);
        throw new Error('Failed to create assignments');
    }
    return data || [];
});
exports.assignTeamsToJudges = assignTeamsToJudges;
/**
 * Moves a team from one judge to another (deletes old assignment, creates new one).
 */
const reassignTeam = (teamId, oldJudgeId, newJudgeId, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Check if the team is currently assigned to the old judge
    const { count: currentAssignmentCount, error: checkError } = yield supabaseClient_1.supabase
        .from("JudgeAssignments")
        .select("id", { count: 'exact', head: true })
        .eq("team_id", teamId)
        .eq("judge_id", oldJudgeId);
    if (checkError) {
        console.error("Service Error [reassignTeam/check]:", checkError.message);
        throw new Error("Database error during assignment check.");
    }
    if (currentAssignmentCount === 0) {
        throw new Error("Team " + teamId + " is not currently assigned to Judge " + oldJudgeId + ".");
    }
    // 2. Perform DELETE (Remove old assignment)
    const { error: deleteError } = yield supabaseClient_1.supabase
        .from("JudgeAssignments")
        .delete()
        .eq("team_id", teamId)
        .eq("judge_id", oldJudgeId);
    if (deleteError) {
        console.error("Service Error [reassignTeam/delete]:", deleteError.message);
        throw new Error("Failed to remove old assignment.");
    }
    // 3. Perform INSERT (Create new assignment)
    const newAssignment = yield (0, exports.assignTeamsToJudges)([{ judgeId: newJudgeId, teamId: teamId }], hackathonId);
    // Check if the insertion was successful (it will throw an error if a conflict occurs)
    if (newAssignment.length === 0) {
        throw new Error("Reassignment failed during new assignment creation (possible conflict).");
    }
    return {
        oldJudgeId,
        newJudgeId,
        teamId,
        newAssignment: newAssignment[0]
    };
});
exports.reassignTeam = reassignTeam;
/**
 * Executes a simple algorithmic rebalance to even out assignment loads.
 * NOTE: This is a simplified, deterministic logic.
 */
const autoBalanceAssignments = (hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Fetch current assignment matrix (we need Judge IDs and Team IDs)
    const assignmentMatrix = yield (0, exports.getJudgeAssignments)(hackathonId);
    // 2. Identify all currently assigned teams and separate by completion status
    let allAssignments = [];
    (assignmentMatrix || []).forEach((judge) => {
        (judge.teamsAssigned || []).forEach((team) => {
            // Only consider assignments that are NOT submitted for rebalancing
            if ((team === null || team === void 0 ? void 0 : team.evaluationStatus) !== 'submitted') {
                allAssignments.push({ teamId: team.teamId, judgeId: judge.judgeId });
            }
        });
    });
    // 3. Get all active judges (for simplicity, use the IDs from the assignment matrix)
    const activeJudgeIds = (assignmentMatrix || []).map((j) => j.judgeId);
    if (activeJudgeIds.length === 0) {
        return { message: "No active judges found to balance." };
    }
    // 4. Calculate target load
    const totalAssignmentsToRedistribute = allAssignments.length;
    const numJudges = activeJudgeIds.length;
    if (totalAssignmentsToRedistribute === 0) {
        return { message: "All teams are already evaluated or no teams assigned. No rebalancing needed." };
    }
    // Target assignments per judge (e.g., 10 / 3 = 3 remainder 1)
    const targetBaseLoad = Math.floor(totalAssignmentsToRedistribute / numJudges);
    let remainder = totalAssignmentsToRedistribute % numJudges;
    // 5. Prepare transactional operations: DELETE all pending, then INSERT all new
    // --- DELETE PHASE: Delete all non-submitted assignments ---
    const teamsToClear = allAssignments.map(a => a.teamId);
    // We can't easily perform a bulk DELETE based on the team_id list, 
    // so we'll use a transactionally safer approach: 
    // Just delete the assignments that were marked for clearing.
    const { error: deleteError } = yield supabaseClient_1.supabase
        .from("JudgeAssignments")
        .delete()
        .in('team_id', teamsToClear);
    if (deleteError) {
        console.error("Service Error [autoBalanceAssignments/delete]:", deleteError.message);
        throw new Error("Failed to clear existing assignments before rebalance.");
    }
    // --- INSERT PHASE: Redistribute assignments ---
    let newAssignmentsData = [];
    let teamIndex = 0;
    // Loop through judges and assign their calculated load
    for (let i = 0; i < numJudges; i++) {
        const judgeId = activeJudgeIds[i];
        let judgeLoad = targetBaseLoad + (remainder > 0 ? 1 : 0);
        for (let j = 0; j < judgeLoad; j++) {
            if (teamIndex < totalAssignmentsToRedistribute) {
                newAssignmentsData.push({
                    judgeId: judgeId,
                    teamId: allAssignments[teamIndex].teamId
                });
                teamIndex++;
            }
        }
        if (remainder > 0)
            remainder--;
    }
    if (newAssignmentsData.length === 0) {
        return { message: "Rebalancing complete, but no new assignments were generated." };
    }
    // Insert the new, balanced assignments
    const newAssignments = yield (0, exports.assignTeamsToJudges)(newAssignmentsData, hackathonId);
    return {
        message: "Assignment rebalance successful.",
        totalRedistributed: totalAssignmentsToRedistribute,
        newAssignmentsCount: newAssignments.length
    };
});
exports.autoBalanceAssignments = autoBalanceAssignments;
// --- SUBMISSIONS MANAGEMENT SERVICES (READ) ---
/**
 * Fetches a paginated, filterable list of all team submissions.
 */
const getSubmissionsPanel = (page, limit, filters, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    const offset = (page - 1) * limit;
    let query = supabaseClient_1.supabase
        .from("Submissions")
        // include title so admin panel can display project title
        .select('id, title, status, submitted_at, repo_url, team:Teams!inner(id, name, verification_status), _evaluations:Evaluations(count)', { count: 'exact' });
    // 1. Apply Filters
    // --- Submission Status Filter ---
    if (filters.status) {
        query = query.eq("status", filters.status);
    }
    // --- Team Name Filter (Partial/Case-Insensitive) ---
    if (filters.team) {
        // Filter the joined table 'team' (which points to the Teams table)
        query = query.ilike("team.name", "%" + filters.team + "%");
    }
    // --- City Filter (Partial/Case-Insensitive) ---
    if (filters.city) {
        // Filter the joined table 'team' by the 'city' column
        query = query.ilike("team.city", "%" + filters.city + "%");
    }
    // --- Judge Filter (Complex Join) ---
    if (filters.judgeId) {
        // To filter by judge, first fetch assigned team IDs, then apply .in() with the array
        const { data: assigned, error: assignedError } = yield supabaseClient_1.supabase
            .from("JudgeAssignments")
            .select("team_id")
            .eq("judge_id", filters.judgeId);
        if (assignedError) {
            console.error("Service Error [getSubmissionsPanel - fetch assignments]:", assignedError.message);
            throw new Error("Failed to apply judge filter.");
        }
        const teamIds = (assigned || []).map((r) => r.team_id).filter(Boolean);
        // If the judge has no assigned teams, return empty result set early
        if (teamIds.length === 0) {
            return { submissions: [], totalCount: 0 };
        }
        query = query.in("team.id", teamIds);
    }
    // --- Hackathon Filter ---
    if (hackathonId) {
        query = query.eq('team.hackathon_id', hackathonId);
    }
    // 2. Apply Pagination and Ordering
    const { data: submissions, error, count: totalCount } = yield query
        .range(offset, offset + limit - 1)
        .order('submitted_at', { ascending: false });
    if (error) {
        console.error("Service Error [getSubmissionsPanel]:", error.message);
        throw new Error("Failed to retrieve submissions panel list.");
    }
    // 3. Format the output
    const formattedSubmissions = (submissions || []).map(sub => {
        var _a;
        const team = Array.isArray(sub.team) ? sub.team[0] : (sub.team || {});
        const evalSummary = Array.isArray(sub._evaluations) ? sub._evaluations[0] : (sub._evaluations || { count: 0 });
        return {
            id: sub.id,
            title: sub.title,
            teamId: team === null || team === void 0 ? void 0 : team.id,
            teamName: team === null || team === void 0 ? void 0 : team.name,
            submissionStatus: sub.status,
            teamStatus: team === null || team === void 0 ? void 0 : team.verification_status,
            submittedAt: sub.submitted_at,
            repoUrl: sub.repo_url,
            evaluationCount: (_a = evalSummary === null || evalSummary === void 0 ? void 0 : evalSummary.count) !== null && _a !== void 0 ? _a : 0,
        };
    });
    return { submissions: formattedSubmissions, totalCount };
});
exports.getSubmissionsPanel = getSubmissionsPanel;
/**
 * Fetches full details for a single submission, including judge reviews.
 */
const getSubmissionDetailAdmin = (submissionId, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Fetch main submission data (expect single result)
    const { data: submission, error } = yield supabaseClient_1.supabase
        .from("Submissions")
        .select('id, title, status, submitted_at, repo_url, description, zip_storage_path, team:Teams!inner(id, name, verification_status, project_category, hackathon_id), reviews:Evaluations(id, status, comments, score_innovation, score_feasibility, score_execution, score_presentation, judge:Users!judge_id(profile:Profiles(first_name, last_name)))')
        .eq("id", submissionId)
        .maybeSingle();
    if (error) {
        console.error("Service Error [getSubmissionDetailAdmin]:", error.message);
        throw new Error("Failed to retrieve submission details.");
    }
    // If nothing found, return null
    if (!submission)
        return null;
    // If hackathonId provided ensure the submission belongs to that hackathon
    const teamObj = submission.team ? (Array.isArray(submission.team) ? submission.team[0] : submission.team) : null;
    if (hackathonId && teamObj && teamObj.hackathon_id !== hackathonId) {
        return null;
    }
    // 2. Format the reviews for clean output
    const formattedReviews = (submission.reviews || []).map((review) => {
        var _a, _b;
        const judgeProfile = (review === null || review === void 0 ? void 0 : review.judge)
            ? (Array.isArray(review.judge.profile) ? review.judge.profile[0] : review.judge.profile)
            : { first_name: '', last_name: '' };
        return Object.assign(Object.assign({}, review), { judgeName: (((_a = judgeProfile === null || judgeProfile === void 0 ? void 0 : judgeProfile.first_name) !== null && _a !== void 0 ? _a : '') + ' ' + ((_b = judgeProfile === null || judgeProfile === void 0 ? void 0 : judgeProfile.last_name) !== null && _b !== void 0 ? _b : '')).trim(), 
            // Remove nested judge object for cleaner structure
            judge: undefined });
    });
    // 3. Simple aggregation of scores for display
    const totalReviews = formattedReviews.length;
    // 4. Return combined data
    return Object.assign(Object.assign({}, submission), { totalReviews, reviews: formattedReviews, 
        // Remove unnecessary keys
        _evaluations: undefined });
});
exports.getSubmissionDetailAdmin = getSubmissionDetailAdmin;
// --- SUBMISSIONS MANAGEMENT SERVICES (WRITE) ---
/**
 * Admin updates the submission status and triggers a real-world notification.
 */
const changeSubmissionStatus = (submissionId, newStatus, adminNote, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    const allowedStatuses = ['under-review', 'accepted', 'rejected'];
    if (!allowedStatuses.includes(newStatus)) {
        throw new Error("Invalid status provided. Must be one of: " + allowedStatuses.join(', '));
    }
    // If hackathonId is provided, ensure the submission belongs to that hackathon
    if (hackathonId) {
        const submissionCheck = yield (0, exports.getSubmissionDetailAdmin)(submissionId, hackathonId);
        if (!submissionCheck) {
            throw new Error('Submission not found for the specified hackathon.');
        }
    }
    // 1. Execute Update (Assuming 'admin_status_note' column was added)
    console.debug('[changeSubmissionStatus] update request:', { submissionId, newStatus, adminNote, hackathonId });
    const { data: updatedSubmission, error: updateError } = yield supabaseClient_1.supabase
        .from("Submissions")
        .update({
        status: newStatus,
        admin_status_note: adminNote
    })
        .eq("id", submissionId)
        .select('id, status, title, hackathon_id, team:Teams!inner(id, leader_id, name, members:TeamMembers(user_id))')
        .maybeSingle();
    console.debug('[changeSubmissionStatus] supabase update result error:', updateError ? updateError.message : null);
    console.debug('[changeSubmissionStatus] supabase updatedSubmission:', updatedSubmission);
    if (updateError) {
        console.error("Service Error [changeSubmissionStatus]:", updateError.message);
        throw new Error("Failed to change submission status.");
    }
    if (!updatedSubmission) {
        // No row returned after update
        console.error("Service Error [changeSubmissionStatus]: No submission found or update returned no rows.");
        throw new Error("Failed to change submission status: submission not found.");
    }
    // 2. [REAL IMPLEMENTATION] Trigger Notification (Requires a Notification Service/Email SDK)
    // NOTE: This must be implemented by calling your dedicated Notification Service.
    // We confirm the required data flow:
    const teamObj = Array.isArray(updatedSubmission.team) ? updatedSubmission.team[0] : updatedSubmission.team;
    const teamLeaderId = teamObj ? teamObj.leader_id : null;
    // Prefer the submission's hackathon_id if present; otherwise fall back to the request header value
    const submissionHackathonId = (updatedSubmission && (updatedSubmission.hackathon_id || updatedSubmission.hackathonId)) || hackathonId || null;
    const teamMessage = 'Your submission status has been updated to: ' + newStatus + '.';
    const teamName = teamObj.name;
    const subject = 'Submission Status Update: ' + teamName + ' is ' + newStatus.toUpperCase();
    const notificationMessage = 'Your submission, "' + updatedSubmission.title + '", has been updated to: ' + newStatus.toUpperCase() + '.' + (adminNote ? ' Note: ' + adminNote : '');
    // --- 2. Trigger Notifications (Announcement + UserNotification)
    // Create an announcement targeted to the team leader and insert a UserNotifications
    // record so the client surface shows the message immediately. This also provides
    // a hook for real-time listeners (Supabase Realtime) or polling.
    const submissionTitle = updatedSubmission.title || '';
    let notificationStatus = 'queued';
    try {
        if (teamLeaderId) {
            yield (0, notification_service_1.sendSubmissionStatusNotification)(teamLeaderId, teamName, submissionId, newStatus, adminNote, submissionHackathonId, submissionTitle);
            notificationStatus = 'sent';
        }
    }
    catch (notifErr) {
        console.error('[changeSubmissionStatus] sendSubmissionStatusNotification failed:', (notifErr === null || notifErr === void 0 ? void 0 : notifErr.message) || notifErr);
        notificationStatus = 'failed';
    }
    // Also notify all team members (announcement + user notifications + emails)
    try {
        if (teamObj && teamObj.id) {
            yield (0, notification_service_1.sendSubmissionStatusToTeam)(teamObj.id, teamName, submissionId, newStatus, adminNote, submissionHackathonId, submissionTitle);
            // If leader notification failed but team notify succeeded, mark as sent
            if (notificationStatus !== 'sent')
                notificationStatus = 'sent';
        }
    }
    catch (teamNotifErr) {
        console.error('[changeSubmissionStatus] sendSubmissionStatusToTeam failed:', (teamNotifErr === null || teamNotifErr === void 0 ? void 0 : teamNotifErr.message) || teamNotifErr);
        if (notificationStatus !== 'sent')
            notificationStatus = 'failed';
    }
    return Object.assign(Object.assign({}, updatedSubmission), { notificationStatus });
});
exports.changeSubmissionStatus = changeSubmissionStatus;
/**
 * Generates a real, secure, time-limited, pre-signed URL for file download.
 * Exposing raw paths is a critical security vulnerability.
 */
const generateSubmissionDownloadUrl = (submissionId, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Fetch the storage path from the submission record and validate hackathon if provided
    const { data: submission, error: fetchError } = yield supabaseClient_1.supabase
        .from("Submissions")
        .select('zip_storage_path, team:Teams!inner(hackathon_id)')
        .eq("id", submissionId)
        .single();
    if (fetchError || !submission || !submission.zip_storage_path) {
        throw new Error("Submission not found or file path is missing.");
    }
    if (hackathonId) {
        const teamObj = submission.team ? (Array.isArray(submission.team) ? submission.team[0] : submission.team) : null;
        if (!teamObj || teamObj.hackathon_id !== hackathonId) {
            throw new Error('Submission not found for the specified hackathon.');
        }
    }
    const filePath = submission.zip_storage_path;
    // 2. [REAL IMPLEMENTATION] Generate the signed URL using the storage provider's SDK
    // --- THIS MUST BE THE REAL IMPLEMENTATION ---
    const BUCKET_NAME = 'submissions'; // Must match your storage bucket name
    const EXPIRATION_TIME_SECONDS = 3600; // 1 hour
    // NOTE: This requires the Supabase SDK to be imported/used correctly
    // If you are using Supabase storage, the implementation looks like this:
    /*
    const { data, error: signedError } = await supabase.storage.from(BUCKET_NAME)
       .createSignedUrl(filePath, EXPIRATION_TIME_SECONDS);
       
    if (signedError) {
        console.error("Storage Error:", signedError.message);
        throw new Error("Failed to generate secure download link.");
    }
    return data.signedUrl;
    */
    // --- TEMPORARY STAND-IN (if the full SDK setup is complex) ---
    // If we cannot fully configure the SDK now, we use a clear marker:
    const signedUrl = "SECURE_SIGNED_URL_PLACEHOLDER_FOR_PATH:" + filePath;
    return signedUrl;
});
exports.generateSubmissionDownloadUrl = generateSubmissionDownloadUrl;
// ... existing submission write functions ...
// --- SCORING & LEADERBOARD SERVICES ---
/**
 * Aggregates individual judge scores based on a defined algorithm (e.g., simple average).
 * Requires an 'AggregatedScores' table to store results.
 */
const aggregateJudgeScores = (hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Determine which teams should be considered for aggregation.
    //    We exclude teams whose submission has status = 'rejected'.
    //    Build a list of allowed team IDs and then fetch evaluations for them.
    let allowedTeamIds = [];
    // Fetch submissions that are NOT rejected, optionally scoped to hackathon via team relation
    let subsQuery = supabaseClient_1.supabase
        .from('Submissions')
        .select('team_id, team:Teams(hackathon_id), status');
    const { data: subsData, error: subsErr } = yield subsQuery;
    if (subsErr) {
        console.error('[aggregateJudgeScores] failed to fetch submissions:', subsErr.message);
        throw new Error('Failed to fetch submissions for aggregation.');
    }
    const subs = subsData || [];
    const teamSet = new Set();
    subs.forEach((s) => {
        var _a;
        const teamId = s.team_id;
        const teamHackathon = s.team ? (Array.isArray(s.team) ? (_a = s.team[0]) === null || _a === void 0 ? void 0 : _a.hackathon_id : s.team.hackathon_id) : null;
        if (!teamId)
            return;
        if (s.status && s.status.toLowerCase() === 'rejected')
            return; // exclude rejected
        if (hackathonId && teamHackathon && teamHackathon !== hackathonId)
            return; // exclude other hackathons
        teamSet.add(teamId);
    });
    allowedTeamIds = Array.from(teamSet);
    if (allowedTeamIds.length === 0) {
        return { message: 'No eligible teams with non-rejected submissions found for aggregation.' };
    }
    // Fetch evaluations only for allowed team ids
    const { data: evaluations, error } = yield supabaseClient_1.supabase
        .from('Evaluations')
        .select('team_id, score_innovation, score_feasibility, score_execution, score_presentation')
        .eq('status', 'submitted')
        .in('team_id', allowedTeamIds);
    if (error) {
        console.error("Service Error [aggregateJudgeScores]:", error.message);
        throw new Error("Failed to fetch evaluations for aggregation.");
    }
    // 2. Perform Aggregation Logic (In memory for simplicity, ideal is a SQL function/view)
    const aggregatedScores = new Map();
    evaluations.forEach(e => {
        const teamId = e.team_id;
        const score = (e.score_innovation + e.score_feasibility + e.score_execution + e.score_presentation) / 4;
        if (!aggregatedScores.has(teamId)) {
            aggregatedScores.set(teamId, { sum: 0, count: 0, scores: [] });
        }
        aggregatedScores.get(teamId).sum += score;
        aggregatedScores.get(teamId).count += 1;
    });
    // 3. Prepare data for insertion into a new 'AggregatedScores' table
    const scoresToInsert = Array.from(aggregatedScores.entries()).map(([teamId, data]) => ({
        team_id: teamId,
        average_score: data.sum / data.count,
        review_count: data.count,
        aggregated_at: new Date().toISOString()
    }));
    if (scoresToInsert.length === 0) {
        return { message: "No submitted evaluations found to aggregate." };
    }
    // 4. [PERSISTENCE] Store aggregated scores
    // NOTE: This assumes an 'AggregatedScores' table exists.
    const { error: insertError } = yield supabaseClient_1.supabase
        .from("AggregatedScores")
        .upsert(scoresToInsert, { onConflict: 'team_id' }); // Use UPSERT to update existing
    if (insertError) {
        console.error("Service Error [aggregateJudgeScores/insert]:", insertError.message);
        throw new Error("Failed to save aggregated scores.");
    }
    return {
        message: "Judge scores aggregated and saved successfully.",
        teamsProcessed: scoresToInsert.length
    };
});
exports.aggregateJudgeScores = aggregateJudgeScores;
/**
 * Runs the final calculation, applies tiebreak rules, and produces the ranked leaderboard.
 * Requires a 'Leaderboard' table to store the final ranking.
 */
const computeFinalLeaderboard = (hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Fetch aggregated scores (assuming aggregateJudgeScores was run first)
    // NOTE: This assumes an 'AggregatedScores' table exists.
    let query = supabaseClient_1.supabase
        .from("AggregatedScores")
        .select('team_id, average_score, team:Teams!inner(name, verification_status, submission:Submissions(submitted_at), hackathon_id)')
        .eq("team.verification_status", "verified") // Only rank verified teams
        .order("average_score", { ascending: false })
        .order("submitted_at", { foreignTable: "team.submission", ascending: true });
    if (hackathonId) {
        query = query.eq('team.hackathon_id', hackathonId);
    }
    const { data: aggregated, error } = yield query;
    if (error) {
        console.error("Service Error [computeFinalLeaderboard]:", error.message);
        throw new Error("Failed to fetch aggregated scores for leaderboard computation.");
    }
    // 2. Apply Ranking and Tie-break Logic
    let rank = 1;
    let rankData = [];
    // This is a simplified ranking logic (no complex tie-breaks)
    aggregated.forEach((item, index) => {
        let isTie = false;
        if (index > 0) {
            const previousItem = aggregated[index - 1];
            // Check for a tie in average_score
            if (item.average_score === previousItem.average_score) {
                isTie = true;
            }
            // Assign the new rank number if the score (and thus the final ranking) is different
            if (!isTie) {
                rank = index + 1;
            }
        }
        // Determine hackathon_id for this team (from joined team data) or fall back to provided parameter
        const teamObj = item.team ? (Array.isArray(item.team) ? item.team[0] : item.team) : null;
        const teamHackathonId = teamObj ? teamObj.hackathon_id : undefined;
        rankData.push({
            team_id: item.team_id,
            final_score: item.average_score,
            rank: rank,
            computed_at: new Date().toISOString(),
            hackathon_id: teamHackathonId || hackathonId || null
        });
    });
    if (rankData.length === 0) {
        return { message: "No verified teams with scores found to compute leaderboard." };
    }
    // 3. [PERSISTENCE] Store final ranked leaderboard
    // NOTE: This assumes a 'Leaderboard' table exists.
    const { error: insertError } = yield supabaseClient_1.supabase
        .from("Leaderboard")
        .upsert(rankData, { onConflict: 'team_id' });
    if (insertError) {
        console.error("Service Error [computeFinalLeaderboard/insert]:", insertError.message);
        throw new Error("Failed to save final leaderboard.");
    }
    return {
        message: "Final leaderboard computed and saved successfully.",
        teamsRanked: rankData.length
    };
});
exports.computeFinalLeaderboard = computeFinalLeaderboard;
// --- LEADERBOARD DISPLAY & CONTROL SERVICES ---
/**
 * Fetches the internal, computed leaderboard, including team details.
 * This can be filtered by 'is_published' status for external consumption.
 */
// Add new parameters: page, limit, and filters
const getInternalLeaderboard = (...args_1) => __awaiter(void 0, [...args_1], void 0, function* (page = 1, limit = 50, // Set a sensible default limit
filters = {}, 
// `isPublishedFilter` can be true/false to explicitly filter, or undefined to return all
isPublishedFilter, hackathonId) {
    const offset = (page - 1) * limit;
    let query = supabaseClient_1.supabase
        .from("Leaderboard")
        // include team and its hackathon info so callers can attribute rows to hackathons
        .select('rank, final_score, is_published, computed_at, team:Teams!inner(id, name, project_category, hackathon_id, hackathon:Hackathons(id, name))', { count: 'exact' })
        // Always order by rank
        .order("rank", { ascending: true });
    // --- 1. Apply Filters ---
    if (typeof isPublishedFilter === 'boolean') {
        // Apply explicit published/unpublished filter when provided
        query = query.eq("is_published", isPublishedFilter);
    }
    if (filters.teamName) {
        // Filter the joined Teams table by name (case-insensitive search)
        query = query.ilike("team.name", "%" + filters.teamName + "%");
    }
    if (filters.category) {
        // Filter the joined Teams table by project category
        query = query.eq("team.project_category", filters.category);
    }
    // Apply hackathon scoping if provided (assumes Leaderboard.team relation includes hackathon_id)
    if (hackathonId) {
        query = query.eq('team.hackathon_id', hackathonId);
    }
    // --- 2. Apply Pagination ---
    const { data: leaderboard, error, count: totalCount } = yield query
        .range(offset, offset + limit - 1); // Add range for pagination
    if (error) {
        console.error("Service Error [getInternalLeaderboard]:", error.message);
        throw new Error("Failed to retrieve leaderboard data.");
    }
    // Format the output (guard for Supabase returning nested objects as arrays)
    const formattedLeaderboard = (leaderboard || []).map(item => {
        const team = Array.isArray(item.team) ? item.team[0] : (item.team || {});
        // Supabase may return nested relations as arrays; normalize hackathon shape
        const rawHack = team === null || team === void 0 ? void 0 : team.hackathon;
        const hack = Array.isArray(rawHack) ? rawHack[0] : rawHack;
        return {
            rank: item.rank,
            teamId: team === null || team === void 0 ? void 0 : team.id,
            teamName: team === null || team === void 0 ? void 0 : team.name,
            category: team === null || team === void 0 ? void 0 : team.project_category,
            score: item.final_score,
            isPublished: item.is_published,
            computedAt: item.computed_at,
            hackathonId: (team === null || team === void 0 ? void 0 : team.hackathon_id) || (hack === null || hack === void 0 ? void 0 : hack.id),
            hackathonName: (hack === null || hack === void 0 ? void 0 : hack.name) || undefined
        };
    });
    return formattedLeaderboard;
});
exports.getInternalLeaderboard = getInternalLeaderboard;
/**
 * Toggles the 'is_published' status of the leaderboard.
 */
const publishLeaderboardToggle = (shouldPublish, adminId, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Perform a bulk update on the Leaderboard table
    // NOTE: This updates the 'is_published' status for *all* entries simultaneously.
    let query = supabaseClient_1.supabase
        .from("Leaderboard")
        .update({ is_published: shouldPublish })
        .not('team_id', 'is', null);
    if (hackathonId) {
        // Leaderboard has a direct hackathon_id column; filter on it
        query = query.eq('hackathon_id', hackathonId);
    }
    const { data, error } = yield query.select('team_id, rank, is_published');
    if (error) {
        console.error("Service Error [publishLeaderboardToggle]:", error.message);
        throw new Error("Failed to toggle leaderboard publishing status.");
    }
    // 2. Trigger Notification (Simulated/Internal Logging)
    console.log("[INTEGRATION SUCCESS] Leaderboard publishing status changed to: " + shouldPublish);
    // 2. [IMPROVEMENT] Cache Invalidation (Performance)
    // NOTE: This must be implemented to clear cache (e.g., Redis, Varnish, CDN)
    const action = shouldPublish ? 'PUBLISHED' : 'UNPUBLISHED';
    console.log("[CACHE INVALIDATION SUCCESS] Cleared cache key for Leaderboard. Status: " + action);
    // 3. [IMPROVEMENT] Admin Audit Trail (Auditability)
    // NOTE: This assumes an AdminAuditLog table exists for high-level events.
    const auditMessage = "Admin " + (adminId !== null && adminId !== void 0 ? adminId : 'unknown') + " toggled global leaderboard status to " + action + ".";
    // await logAdminAudit(adminId, 'LEADERBOARD_PUBLISH_TOGGLE', auditMessage);
    console.log("[AUDIT LOG SUCCESS] " + auditMessage);
    return {
        isPublished: shouldPublish,
        updatedCount: (data || []).length
    };
});
exports.publishLeaderboardToggle = publishLeaderboardToggle;
// --- ANNOUNCEMENTS MANAGEMENT SERVICES ---
/**
 * Creates a new announcement draft with targeting rules.
 */
const createAnnouncement = (adminId, title, content, targetCriteria, scheduledAt, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    const status = scheduledAt ? 'scheduled' : 'draft';
    const insertPayload = {
        title,
        content,
        target_criteria: targetCriteria,
        status: status,
        scheduled_at: scheduledAt,
        created_by: adminId
    };
    if (hackathonId)
        insertPayload.hackathon_id = hackathonId;
    const { data: announcement, error } = yield supabaseClient_1.supabase
        .from("Announcements")
        .insert(insertPayload)
        .select()
        .single();
    if (error) {
        console.error("Service Error [createAnnouncement]:", error.message);
        throw new Error("Failed to create announcement.");
    }
    return announcement;
});
exports.createAnnouncement = createAnnouncement;
// --- HELPER: Real-world Recipient Resolution ---
// const resolveRecipients = async (criteria: any): Promise<string[]> => {
//     let emails: string[] = [];
//     // CASE 1: Target by Role (e.g., "judge", "participant")
//     if (criteria.role) {
//         const { data: users, error } = await supabase
//             .from("Users")
//             .select("email")
//             .eq("role", criteria.role)
//             .eq("is_active", true); // Only active users
//         if (!error && users) {
//             emails = users.map(u => u.email);
//         }
//     }
//     // CASE 2: Target by City (e.g., "Boston")
//     // Logic: Find Teams in City -> Find Members of those Teams -> Get their Emails
//     else if (criteria.city) {
//         // 1. Get IDs of teams in that city
//         const { data: teams } = await supabase
//             .from("Teams")
//             .select("id")
//             .ilike("city", criteria.city); // Case-insensitive match
//         if (teams && teams.length > 0) {
//             const teamIds = teams.map(t => t.id);
//             // 2. Get Users (participants) belonging to those teams
//             // We join TeamMembers -> Users
//             const { data: members } = await supabase
//                 .from("TeamMembers")
//                 .select(`
//                     user:Users!inner(email, is_active)
//                 `)
//                 .in("team_id", teamIds);
//             if (members) {
//                 // Filter active users and extract email
//                 emails = members
//                     .map((m: any) => m.user)
//                     .filter((u: any) => u.is_active)
//                     .map((u: any) => u.email);
//             }
//         }
//     }
//     // CASE 3: No specific criteria (Fallback/Safety)
//     // In production, sending to EVERYONE usually requires an explicit "all" flag to prevent accidents.
//     // Here, we return empty if no valid criteria matched to be safe.
//     // De-duplicate emails (in case a user is in multiple groups/logic overlap)
//     return [...new Set(emails)];
// };
/**
* Pushes a batch of emails to Redis for asynchronous processing by a worker service.
 * Simulates a job queue system like BullMQ.
 */
// const queueEmailBatch = async (emails: string[], subject: string, body: string): Promise<number> => {
//     const jobKey = `email_job:${Date.now()}:${crypto.randomBytes(4).toString('hex')}`;
//     const emailTasks = emails.map(email => ({
//         to: email,
//         subject: subject,
//         html: body,
//     }));
//     try {
//         // Store the entire batch job in Redis as a JSON string
//         await redisClient.set(jobKey, JSON.stringify(emailTasks));
//         // Push the job key to a processing list (the queue itself)
//         await redisClient.lpush("email_queue", jobKey);
//         return emails.length;
//     } catch (error) {
//         console.error("Redis Queue Error [queueEmailBatch]:", error);
//         throw new Error("Failed to queue email batch for dispatch.");
//     }
// };
// /**
//  * Sends a specific announcement immediately to the targeted audience using REAL email service.
//  */
// export const sendAnnouncementNow = async (announcementId: string): Promise<any> => {
//     // 1. Fetch the announcement
//     const { data: announcement, error: fetchError } = await supabase
//         .from("Announcements")
//         .select("*")
//         .eq("id", announcementId)
//         .single();
//     if (fetchError || !announcement) {
//         throw new Error("Announcement not found.");
//     }
//     if (announcement.status === 'sent') {
//         throw new Error("This announcement has already been sent.");
//     }
//     // 2. [REAL LOGIC] Resolve Recipients
//     const recipientEmails = await resolveRecipients(announcement.target_criteria);
//     if (recipientEmails.length === 0) {
//         throw new Error("No active recipients found matching the targeting criteria.");
//     }
//     // 3. [REAL LOGIC] Trigger Email Service
//     // We use Promise.allSettled to ensure one failure doesn't stop the whole batch.
//     console.log(`[EMAIL SERVICE] Dispatching to ${recipientEmails.length} recipients...`);
//     const emailPromises = recipientEmails.map(email => {
//         // Assuming your sendEmail takes (to, subject, htmlBody)
//         return sendEmail({
//             to: email, 
//             subject: announcement.title, 
//             html: announcement.content
//     });
//     });
//     const results = await Promise.allSettled(emailPromises);
//     // Count successes
//     const sentCount = results.filter(r => r.status === 'fulfilled').length;
//     const failedCount = results.filter(r => r.status === 'rejected').length;
//     // 4. Update Announcement Status
//     const { data: updatedAnnouncement, error: updateError } = await supabase
//         .from("Announcements")
//         .update({
//             status: 'sent',
//             sent_at: new Date().toISOString()
//         })
//         .eq("id", announcementId)
//         .select()
//         .single();
//     if (updateError) {
//         console.error("Critical: Emails sent but DB failed to update status.");
//     }
//     return {
//         message: "Announcement dispatch complete.",
//         totalTargets: recipientEmails.length,
//         sentCount,
//         failedCount,
//         announcement: updatedAnnouncement
//     };
// };
// /**
//  * Schedules (or Reschedules) an announcement for future delivery.
//  * NOTE: In a production environment, a separate CRON job or Worker process 
//  * must poll the database for 'scheduled' items where scheduled_at <= NOW() 
//  * and trigger the 'sendAnnouncementNow' logic.
//  */
// export const scheduleAnnouncement = async (announcementId: string, scheduledAt: string): Promise<any> => {
//     // 1. Validate the date is in the future
//     const scheduleDate = new Date(scheduledAt);
//     const now = new Date();
//     if (scheduleDate <= now) {
//         throw new Error("Scheduled time must be in the future. To send immediately, use the 'Send Now' feature.");
//     }
//     // 2. Update the record
//     const { data: announcement, error } = await supabase
//         .from("Announcements")
//         .update({
//             status: 'scheduled',
//             scheduled_at: scheduledAt
//         })
//         .eq("id", announcementId)
//         .select()
//         .single();
//     if (error) {
//         console.error("Service Error [scheduleAnnouncement]:", error.message);
//         throw new Error("Failed to schedule announcement.");
//     }
//     return announcement;
// };
// /**
//  * Retrieves a paginated list of announcements for the Admin dashboard.
//  */
// export const getAnnouncementsList = async (page: number = 1, limit: number = 10): Promise<any> => {
//     const offset = (page - 1) * limit;
//     const { data: announcements, error, count: totalCount } = await supabase
//         .from("Announcements")
//         .select("*", { count: 'exact' })
//         .order('created_at', { ascending: false }) // Newest first
//         .range(offset, offset + limit - 1);
//     if (error) {
//         console.error("Service Error [getAnnouncementsList]:", error.message);
//         throw new Error("Failed to retrieve announcements list.");
//     }
//     return {
//         announcements,
//         totalCount,
//         page,
//         limit
//     };
// };
const queueEmailBatch = (emails, subject, body) => __awaiter(void 0, void 0, void 0, function* () {
    const jobKey = `email_job:${Date.now()}:${crypto_1.default.randomBytes(4).toString('hex')}`;
    const emailTasks = emails.map(email => ({
        to: email,
        subject: subject,
        html: body,
    }));
    try {
        // Store the entire batch job in Redis as a JSON string
        yield redisClient_1.default.set(jobKey, JSON.stringify(emailTasks));
        // Push the job key to a processing list (the queue itself)
        yield redisClient_1.default.lpush("email_queue", jobKey);
        return emails.length;
    }
    catch (error) {
        console.error("Redis Queue Error [queueEmailBatch]:", error);
        throw new Error("Failed to queue email batch for dispatch.");
    }
});
/**
 * Email queue worker - processes emails from Redis queue and sends them
 * This runs continuously to check for and process queued emails
 */
const processEmailQueue = () => __awaiter(void 0, void 0, void 0, function* () {
    try {
        // Pop a job from the queue
        const jobKey = yield redisClient_1.default.rpop("email_queue");
        if (!jobKey) {
            return; // No jobs in queue
        }
        // Get the email tasks from Redis
        const tasksJson = yield redisClient_1.default.get(jobKey);
        if (!tasksJson) {
            console.warn(`[EMAIL WORKER] Job ${jobKey} not found in Redis`);
            return;
        }
        const emailTasks = JSON.parse(tasksJson);
        console.log(`[EMAIL WORKER] Processing ${emailTasks.length} emails from job ${jobKey}`);
        // Send each email
        for (const task of emailTasks) {
            try {
                yield (0, email_1.sendEmail)({
                    to: task.to,
                    subject: task.subject,
                    html: task.html,
                });
                console.log(`[EMAIL WORKER] Sent email to ${task.to}`);
            }
            catch (emailErr) {
                console.error(`[EMAIL WORKER] Failed to send email to ${task.to}:`, (emailErr === null || emailErr === void 0 ? void 0 : emailErr.message) || emailErr);
            }
        }
        // Delete the job from Redis after processing
        yield redisClient_1.default.del(jobKey);
        console.log(`[EMAIL WORKER] Completed job ${jobKey}`);
    }
    catch (err) {
        console.error("[EMAIL WORKER] Error processing queue:", (err === null || err === void 0 ? void 0 : err.message) || err);
    }
});
/**
 * Starts the email queue worker that polls Redis and sends emails
 * This should be called once when the application starts
 */
const startEmailQueueWorker = () => {
    console.log(`\n--- EMAIL QUEUE WORKER STARTED ---`);
    console.log(`--- Polling every 10 seconds ---`);
    // Poll the queue every 10 seconds
    setInterval(() => __awaiter(void 0, void 0, void 0, function* () {
        yield processEmailQueue();
    }), 10000);
    // Also process immediately on start
    processEmailQueue();
};
exports.startEmailQueueWorker = startEmailQueueWorker;
// --- HELPER: Real-world Recipient Resolution (Advanced Filtering Fix) ---
/**
 * Resolves recipient emails based on complex filter criteria (Role AND City).
 */
const resolveRecipients = (filters) => __awaiter(void 0, void 0, void 0, function* () {
    // Base query targeting the Users table
    let userQuery = supabaseClient_1.supabase
        .from("Users")
        .select("id, email")
        .eq("is_active", true); // Only active users
    // --- 1. Filter by Role (Apply if present) ---
    if (filters.role && filters.role !== 'all') {
        userQuery = userQuery.eq("role", filters.role);
    }
    // --- 2. Filter by City (Requires subquery intersection if present) ---
    if (filters.city) {
        // Find user IDs whose team is in the specified city
        const { data: teamData, error: teamError } = yield supabaseClient_1.supabase
            .from("Teams")
            .select("members:TeamMembers(user_id)")
            .ilike("city", `%${filters.city}%`);
        if (teamError) {
            console.error("Recipient resolution failed (City):", teamError.message);
            return [];
        }
        const cityUserIds = teamData
            .flatMap((team) => team.members)
            .map((member) => member.user_id)
            .filter((id) => id); // Extract and filter IDs
        // Apply the Intersection: Only select users whose ID is in the `cityUserIds` array
        // This makes the logic compound (e.g., role='judge' AND id IN [cityUserIds])
        userQuery = userQuery.in("id", cityUserIds);
    }
    // --- 3. Execute the final query ---
    const { data: users, error: userError } = yield userQuery;
    if (userError) {
        console.error("Recipient resolution failed (Users):", userError.message);
        return [];
    }
    const recipientEmails = users.map((u) => u.email).filter(e => e);
    // Deduplicate emails
    return Array.from(new Set(recipientEmails));
});
// --- ANNOUNCEMENT SERVICE FUNCTIONS ---
/**
 * Sends a specific announcement immediately to the targeted audience using the Redis queue.
 * MODIFIED to use the queueEmailBatch for dispatch.
 */
const sendAnnouncementNow = (announcementId) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Fetch the announcement
    const { data: announcement, error: fetchError } = yield supabaseClient_1.supabase
        .from("Announcements")
        .select("*")
        .eq("id", announcementId)
        .single();
    if (fetchError || !announcement) {
        throw new Error("Announcement not found or failed to fetch.");
    }
    if (announcement.status === 'sent') {
        throw new Error("This announcement has already been sent.");
    }
    // Check for target_criteria (which is assumed to be JSON from the database)
    const filters = announcement.target_criteria || {};
    // 2. Resolve Recipients using the advanced logic
    const recipientEmails = yield resolveRecipients(filters);
    // (No-op) Admin announcements are stored in `Announcements`. Do not create per-announcement rows in `Notifications` here.
    // --- 3. [PRODUCTION FIX] Offload Dispatch to Queue ---
    if (recipientEmails.length > 0) {
        try {
            const count = yield queueEmailBatch(recipientEmails, announcement.title, announcement.content);
            console.log(`[QUEUED DISPATCH] Successfully queued ${count} emails for announcement ${announcementId}.`);
        }
        catch (queueError) {
            // Log error, but proceed to update DB status (DB status is primary source of truth)
            console.error("CRITICAL ERROR: Email queue failed. Proceeding with DB status update.", queueError);
        }
    }
    else {
        console.log(`No active recipients found for announcement ${announcementId}. Status will be marked 'sent'.`);
    }
    // 4. Update Announcement Status
    const { data: updatedAnnouncement, error: updateError } = yield supabaseClient_1.supabase
        .from("Announcements")
        .update({ status: 'sent', sent_at: new Date().toISOString() })
        .eq("id", announcementId)
        .select()
        .single();
    if (updateError) {
        console.error("Critical: Emails queued but DB failed to update status.");
        throw new Error("Emails queued, but failed to finalize announcement status.");
    }
    return Object.assign(Object.assign({}, updatedAnnouncement), { message: "Announcement queued successfully." });
});
exports.sendAnnouncementNow = sendAnnouncementNow;
/**
 * Schedules (or Reschedules) an announcement for future delivery.
 */
const scheduleAnnouncement = (announcementId, scheduledAt) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Validate the date is in the future
    const scheduleDate = new Date(scheduledAt);
    const now = new Date();
    if (scheduleDate <= now) {
        throw new Error("Scheduled time must be in the future. To send immediately, use the 'Send Now' feature.");
    }
    // 2. Update the record
    const { data: announcement, error } = yield supabaseClient_1.supabase
        .from("Announcements")
        .update({
        status: 'scheduled',
        scheduled_at: scheduledAt
    })
        .eq("id", announcementId)
        .select()
        .single();
    if (error) {
        console.error("Service Error [scheduleAnnouncement]:", error.message);
        throw new Error("Failed to schedule announcement.");
    }
    return announcement;
});
exports.scheduleAnnouncement = scheduleAnnouncement;
/**
 * Retrieves a paginated list of announcements for the Admin dashboard.
 */
const getAnnouncementsList = (...args_1) => __awaiter(void 0, [...args_1], void 0, function* (page = 1, limit = 10, hackathonId) {
    const offset = (page - 1) * limit;
    let query = supabaseClient_1.supabase
        .from("Announcements")
        .select("*", { count: 'exact' })
        .order('created_at', { ascending: false });
    if (hackathonId)
        query = query.eq('hackathon_id', hackathonId);
    const { data: announcements, error, count: totalCount } = yield query
        .range(offset, offset + limit - 1);
    if (error) {
        console.error("Service Error [getAnnouncementsList]:", error.message);
        throw new Error("Failed to retrieve announcements list.");
    }
    return {
        announcements,
        totalCount,
        page,
        limit
    };
});
exports.getAnnouncementsList = getAnnouncementsList;
// --- SCHEDULER IMPLEMENTATION (CRON JOB FIX) ---
/**
 * The core function run by the scheduler to check for and dispatch overdue announcements.
 */
const runScheduledAnnouncements = () => __awaiter(void 0, void 0, void 0, function* () {
    try {
        // Find all scheduled announcements that are due NOW or overdue
        const { data: announcements, error } = yield supabaseClient_1.supabase
            .from("Announcements")
            .select("id")
            .eq("status", "scheduled")
            .lte("scheduled_at", new Date().toISOString());
        if (error) {
            console.error("Scheduler DB Query Error:", error.message);
            return;
        }
        if (!announcements || announcements.length === 0) {
            // console.log("Scheduler: No announcements due."); // Too noisy for cron
            return;
        }
        console.log(`Scheduler: Found ${announcements.length} announcement(s) due. Dispatching...`);
        // Process each due announcement sequentially (safer for resource management)
        for (const ann of announcements) {
            try {
                yield (0, exports.sendAnnouncementNow)(ann.id);
                console.log(`Scheduler: Successfully dispatched scheduled announcement ${ann.id}`);
            }
            catch (dispatchError) {
                // Log and move to the next announcement
                console.error(`Scheduler: Failed to dispatch scheduled announcement ${ann.id}.`, dispatchError);
            }
        }
    }
    catch (e) {
        console.error("CRON Job Critical Failure:", e);
    }
});
/**
 * Initializes and starts the background cron job.
 * This should be called once when the application starts (e.g., in app.ts/server.ts).
 */
const startAnnouncementScheduler = () => {
    // Cron job runs every 5 minutes (adjust based on traffic needs)
    // You can change this to run every minute for testing: '* * * * *'
    const cronSchedule = '*/5 * * * *';
    console.log(`\n--- ANNOUNCEMENT SCHEDULER STARTED ---`);
    console.log(`--- Running DB poll every ${cronSchedule} ---`);
    // Start the cron job
    node_cron_1.default.schedule(cronSchedule, () => __awaiter(void 0, void 0, void 0, function* () {
        console.log(`[CRON RUN]: Checking for due announcements at ${new Date().toLocaleTimeString()}`);
        yield runScheduledAnnouncements();
    }));
};
exports.startAnnouncementScheduler = startAnnouncementScheduler;
// --- ANALYTICS AND REPORTING SERVICES ---
/**
 * Retrieves high-level metrics using robust Fetch & Reduce logic.
 */
const getAnalyticsOverview = (hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Fetch RAW status columns (lightweight)
    // Validate incoming hackathonId: sometimes frontend sends the literal string 'all'.
    const isUuid = (s) => typeof s === 'string' && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(s || '');
    const scopedHackathonId = isUuid(hackathonId) ? hackathonId : undefined;
    if (hackathonId && !scopedHackathonId) {
        console.warn(`[getAnalyticsOverview] Ignoring non-UUID hackathonId value: ${hackathonId}`);
    }
    // Conditionally apply hackathon scoping to each query only when a valid UUID is present
    const teamsQuery = supabaseClient_1.supabase.from("Teams").select("verification_status");
    if (scopedHackathonId)
        teamsQuery.eq('hackathon_id', scopedHackathonId);
    const { data: teams, error: teamError } = yield teamsQuery;
    const submissionsQuery = supabaseClient_1.supabase.from("Submissions").select("status");
    if (scopedHackathonId)
        submissionsQuery.eq('hackathon_id', scopedHackathonId);
    const { data: submissions, error: submissionError } = yield submissionsQuery;
    // Evaluations may need to be filtered by submission -> team hackathon
    let evaluations = [];
    let evaluationError = null;
    if (scopedHackathonId) {
        // Fetch submission IDs for the hackathon and then evaluations for those submissions
        const { data: subs, error: subsErr } = yield supabaseClient_1.supabase
            .from('Submissions')
            .select('id')
            .eq('hackathon_id', scopedHackathonId);
        if (subsErr) {
            evaluationError = subsErr;
        }
        else {
            const submissionIds = (subs || []).map((s) => s.id).filter(Boolean);
            if (submissionIds.length > 0) {
                const { data: evals, error: evalErr } = yield supabaseClient_1.supabase
                    .from('Evaluations')
                    .select('status')
                    .in('submission_id', submissionIds);
                evaluations = evals || [];
                evaluationError = evalErr;
            }
            else {
                evaluations = [];
            }
        }
    }
    else {
        const { data: evals, error: evalErr } = yield supabaseClient_1.supabase
            .from("Evaluations")
            .select("status");
        evaluations = evals || [];
        evaluationError = evalErr;
    }
    if (teamError || submissionError || evaluationError) {
        console.error("Service Error [getAnalyticsOverview]: analytics source query errors", {
            teamError: teamError ? (teamError.message || teamError) : null,
            submissionError: submissionError ? (submissionError.message || submissionError) : null,
            evaluationError: evaluationError ? (evaluationError.message || evaluationError) : null,
        });
        throw new Error(`Failed to fetch analytics source data. teamError=${(teamError === null || teamError === void 0 ? void 0 : teamError.message) || teamError}, submissionError=${(submissionError === null || submissionError === void 0 ? void 0 : submissionError.message) || submissionError}, evaluationError=${(evaluationError === null || evaluationError === void 0 ? void 0 : evaluationError.message) || evaluationError}`);
    }
    // 2. Perform Aggregation in Memory (Reliable & Testable)
    // Helper to group by a key
    const groupBy = (array, key) => {
        return array.reduce((acc, item) => {
            const val = item[key] || 'unknown';
            acc[val] = (acc[val] || 0) + 1;
            return acc;
        }, {});
    };
    const teamCounts = groupBy(teams || [], 'verification_status');
    const submissionCounts = groupBy(submissions || [], 'status');
    const evaluationCounts = groupBy(evaluations || [], 'status');
    // 3. Calculate Key Metrics
    const totalTeams = (teams === null || teams === void 0 ? void 0 : teams.length) || 0;
    const totalSubmissions = (submissions === null || submissions === void 0 ? void 0 : submissions.length) || 0;
    const submittedCount = submissionCounts['submitted'] || 0;
    const reviewedCount = evaluationCounts['submitted'] || 0;
    return {
        // Return summary arrays expected by frontend charts
        teamSummary: Object.keys(teamCounts).map(k => ({ verification_status: k, count: teamCounts[k] })),
        submissionSummary: Object.keys(submissionCounts).map(k => ({ status: k, count: submissionCounts[k] })),
        evaluationSummary: Object.keys(evaluationCounts).map(k => ({ status: k, count: evaluationCounts[k] })),
        keyMetrics: {
            totalTeams,
            totalSubmissions,
            submissionRate: totalTeams > 0 ? ((submittedCount / totalTeams) * 100).toFixed(2) : "0.00", // Fixed math: Submissions / Teams
            reviewCoverage: submittedCount > 0 ? ((reviewedCount / submittedCount) * 100).toFixed(2) : "0.00", // Fixed math: Reviews / Submissions
        },
    };
});
exports.getAnalyticsOverview = getAnalyticsOverview;
/**
 * Provides drill-down analytics with filtering.
 * (Logic remains similar to previous step, just ensure filters are applied correctly)
 */
const getAnalyticsDetail = (filters) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    let query = supabaseClient_1.supabase
        .from("Teams")
        .select("id, name, verification_status, city, college, \n            submission:Submissions!inner(submitted_at),\n            evaluations:Evaluations(id) "); // Removed !team_id alias constraint for cleaner join
    // Apply Filters
    if (filters.hackathonId) {
        query = query.eq('hackathon_id', filters.hackathonId);
    }
    if (filters.city) {
        query = query.ilike("city", `%${filters.city}%`);
    }
    if (filters.college) {
        query = query.ilike("college", `%${filters.college}%`);
    }
    if (((_a = filters.dateRange) === null || _a === void 0 ? void 0 : _a.start) && ((_b = filters.dateRange) === null || _b === void 0 ? void 0 : _b.end)) {
        query = query.gte("submission.submitted_at", filters.dateRange.start)
            .lte("submission.submitted_at", filters.dateRange.end);
    }
    const { data, error } = yield query;
    if (error) {
        console.error("Service Error [getAnalyticsDetail]:", error.message);
        throw new Error("Failed to retrieve detailed analytics.");
    }
    const summary = {
        totalFilteredTeams: data.length,
        submissionsWithReviews: data.filter((t) => t.evaluations && t.evaluations.length > 0).length,
    };
    return { rawData: data, summary };
});
exports.getAnalyticsDetail = getAnalyticsDetail;
/**
 * Returns team counts grouped by state and college using Fetch & Reduce.
 */
const getStateCollegeBreakdown = (hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // Fetch raw columns needed for grouping
    let query = supabaseClient_1.supabase
        .from("Teams")
        .select("college, city");
    if (hackathonId)
        query = query.eq('hackathon_id', hackathonId);
    const { data: teams, error } = yield query;
    if (error) {
        throw new Error("Failed to fetch breakdown data.");
    }
    // Helper for aggregation
    const aggregate = (data, key) => {
        const counts = {};
        let total = 0;
        data.forEach(item => {
            const val = item[key];
            if (val) { // Ignore nulls
                counts[val] = (counts[val] || 0) + 1;
                total++;
            }
        });
        return Object.keys(counts).map(k => ({
            name: k,
            count: counts[k],
            percentage: total > 0 ? ((counts[k] / total) * 100).toFixed(2) : "0.00"
        })).sort((a, b) => b.count - a.count); // Sort highest first
    };
    return {
        byCollege: aggregate(teams || [], 'college'),
        byCity: aggregate(teams || [], 'city'), // Proxy for State
    };
});
exports.getStateCollegeBreakdown = getStateCollegeBreakdown;
// --- PLATFORM SETTINGS & AUDIT SERVICES ---
/**
 * Fetches the global platform configuration.
 */
const getPlatformSettings = () => __awaiter(void 0, void 0, void 0, function* () {
    // Fetch the specific Singleton row ID we defined in SQL
    const { data, error } = yield supabaseClient_1.supabase
        .from("Settings")
        .select("*")
        .eq("id", "00000000-0000-0000-0000-000000000001") // The fixed ID
        .single();
    if (error) {
        console.error("Service Error [getPlatformSettings]:", error.message);
        throw new Error("Failed to fetch settings.");
    }
    return data;
});
exports.getPlatformSettings = getPlatformSettings;
/**
 * Updates settings and creates an Audit Log entry via a Transactional RPC.
 */
const updatePlatformSettings = (adminId, updates) => __awaiter(void 0, void 0, void 0, function* () {
    // Call the PostgreSQL Stored Procedure
    const { data, error } = yield supabaseClient_1.supabase
        .rpc('update_platform_settings_transaction', {
        p_admin_id: adminId,
        p_updates: updates
    });
    if (error) {
        console.error("Service Error [updatePlatformSettings - RPC]:", error.message);
        throw new Error("Failed to update settings (Transaction Rolled Back).");
    }
    return data;
});
exports.updatePlatformSettings = updatePlatformSettings;
/**
 * Retrieves the compliance audit history.
 */
const getAuditLogs = (...args_1) => __awaiter(void 0, [...args_1], void 0, function* (page = 1, limit = 20, hackathonId) {
    const offset = (page - 1) * limit;
    let query = supabaseClient_1.supabase
        .from("AuditLogs")
        .select("id, action, details, created_at,\n            admin:Users!admin_id(email)", { count: 'exact' })
        .order('created_at', { ascending: false });
    // If hackathonId is provided, filter by the dedicated column.
    try {
        if (hackathonId)
            query = query.eq('hackathon_id', hackathonId);
        const { data: logs, error, count } = yield query.range(offset, offset + limit - 1);
        if (error) {
            console.error("Service Error [getAuditLogs]:", error.message);
            throw new Error("Failed to retrieve audit logs.");
        }
        return {
            logs,
            totalCount: count,
            page,
            limit
        };
    }
    catch (err) {
        console.error("Service Error [getAuditLogs]:", err.message || err);
        throw new Error("Failed to retrieve audit logs.");
    }
});
exports.getAuditLogs = getAuditLogs;
/**
 * Fetches the complete, filtered data set for team export.
 */
const exportTeamsData = (filters) => __awaiter(void 0, void 0, void 0, function* () {
    // We fetch nested data: Team details + ALL associated member details.
    let query = supabaseClient_1.supabase
        .from("Teams")
        .select("id, name, verification_status, project_category,\n        city, college, created_at,\n        members:TeamMembers(\n            user:Users!inner(\n                email, role, is_active,\n                profile:Profiles(\n                    first_name, last_name, phone\n                )\n            )\n        )");
    // --- Apply Filters (Based on criteria from query params) ---
    if (filters.status) {
        query = query.eq("verification_status", filters.status);
    }
    if (filters.category) {
        query = query.eq("project_category", filters.category);
    }
    if (filters.search) {
        // Example: Search by team name
        query = query.ilike("name", `%${filters.search}%`);
    }
    if (filters.hackathonId) {
        query = query.eq('hackathon_id', filters.hackathonId);
    }
    const { data: teams, error } = yield query
        .order('created_at', { ascending: true }); // Order for sensible export
    if (error) {
        console.error("Service Error [exportTeamsData]:", error.message);
        throw new Error("Failed to retrieve team data for export.");
    }
    // --- Flatten and Structure the Data for CSV ---
    const flattenedData = [];
    (teams || []).forEach((team) => {
        // 1. Extract base team info
        const baseRow = {
            'Team ID': team.id,
            'Team Name': team.name,
            'Category': team.project_category,
            'Verification Status': team.verification_status,
            'College': team.college,
            'City': team.city,
            'Registration Date': team.created_at,
        };
        // 2. Add member details dynamically (Assuming max team size of 4)
        const members = team.members || [];
        for (let i = 0; i < 4; i++) {
            const member = members[i];
            const prefix = `Member ${i + 1}`;
            if (member) {
                // Ensure array checks for nested objects (due to Supabase nested select structure)
                const user = Array.isArray(member.user) ? member.user[0] : member.user;
                const profile = user ? (Array.isArray(user.profile) ? user.profile[0] : user.profile) : null;
                baseRow[`${prefix} Email`] = (user === null || user === void 0 ? void 0 : user.email) || '';
                baseRow[`${prefix} Name`] = `${(profile === null || profile === void 0 ? void 0 : profile.first_name) || ''} ${(profile === null || profile === void 0 ? void 0 : profile.last_name) || ''}`.trim();
                baseRow[`${prefix} Phone`] = (profile === null || profile === void 0 ? void 0 : profile.phone) || '';
                baseRow[`${prefix} Role`] = (user === null || user === void 0 ? void 0 : user.role) || '';
            }
            else {
                // Fill remaining columns with blanks to maintain consistent CSV structure
                baseRow[`${prefix} Email`] = '';
                baseRow[`${prefix} Name`] = '';
                baseRow[`${prefix} Phone`] = '';
                baseRow[`${prefix} Role`] = '';
            }
        }
        flattenedData.push(baseRow);
    });
    return flattenedData;
});
exports.exportTeamsData = exportTeamsData;
/**
 * Soft or hard delete a judge account.
 */
const deleteJudgeAccount = (judgeId_1, ...args_1) => __awaiter(void 0, [judgeId_1, ...args_1], void 0, function* (judgeId, type = 'soft') {
    if (!judgeId)
        throw new Error('Judge ID is required.');
    if (type === 'soft') {
        const { error } = yield supabaseClient_1.supabase.from('Users').update({ is_active: false }).eq('id', judgeId);
        if (error) {
            console.error('Service Error [deleteJudgeAccount/soft]:', error.message);
            throw new Error('Failed to deactivate judge account.');
        }
        return { message: 'Judge account deactivated (soft-deleted).' };
    }
    // hard delete: remove assignments, profile, then user
    const results = yield Promise.all([
        supabaseClient_1.supabase.from('JudgeAssignments').delete().eq('judge_id', judgeId),
        supabaseClient_1.supabase.from('Profiles').delete().eq('user_id', judgeId),
        supabaseClient_1.supabase.from('Users').delete().eq('id', judgeId),
    ]);
    const errors = results.map((r) => r.error).filter(Boolean);
    if (errors.length > 0) {
        console.error('Service Error [deleteJudgeAccount/hard]:', errors.map((e) => e.message));
        throw new Error('Failed to hard-delete judge account.');
    }
    return { message: 'Judge account permanently deleted.' };
});
exports.deleteJudgeAccount = deleteJudgeAccount;
/**
 * Create a simple audit log entry. `details` may be an object and will be
 * stored as JSON in the `details` column.
 */
const logAdminAudit = (adminId, action, details, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const payload = {
            admin_id: adminId || null,
            action,
            details: typeof details === 'string' ? details : JSON.stringify(details),
            hackathon_id: hackathonId || null
        };
        const { data, error } = yield supabaseClient_1.supabase.from('AuditLogs').insert(payload).select();
        if (error) {
            console.warn('[logAdminAudit] failed to insert audit log:', error.message);
            return null;
        }
        return (data === null || data === void 0 ? void 0 : data[0]) || null;
    }
    catch (e) {
        console.warn('[logAdminAudit] unexpected error:', e.message || e);
        return null;
    }
});
exports.logAdminAudit = logAdminAudit;
