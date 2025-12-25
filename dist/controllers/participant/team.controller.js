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
exports.acceptInviteById = exports.checkInviteStatus = exports.getTeamDetailsController = exports.updateTeamDetailsController = exports.getMyTeamMembers = exports.getAllTeamMembers = exports.removeMember = exports.acceptInvite = exports.deleteTeamController = exports.sendNewInvite = exports.getMyTeam = exports.joinTeam = exports.createTeam = exports.getMyInvitations = exports.getMyTeams = exports.leaveTeamController = void 0;
const crypto_1 = __importDefault(require("crypto"));
const supabaseClient_1 = require("../../lib/supabaseClient");
const constants_1 = require("../../constants");
const team_service_1 = require("../../services/participant/team.service");
// Leave team: current user leaves the specified team
const leaveTeamController = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        const { teamId } = req.params;
        if (!teamId)
            return res.status(400).json({ message: "Team ID is required" });
        // Check membership
        const { data: membership, error: memErr } = yield supabaseClient_1.supabase
            .from('TeamMembers')
            .select('team_id')
            .eq('team_id', teamId)
            .eq('user_id', userId)
            .maybeSingle();
        if (memErr) {
            console.error('[leaveTeam] membership lookup error:', memErr.message);
            return res.status(500).json({ message: 'Server Error' });
        }
        if (!membership)
            return res.status(404).json({ message: 'You are not a member of this team.' });
        // Prevent leader from leaving without transferring leadership
        const { data: teamRec } = yield supabaseClient_1.supabase.from('Teams').select('leader_id').eq('id', teamId).maybeSingle();
        if (teamRec && String(teamRec.leader_id) === String(userId)) {
            return res.status(403).json({ message: 'Team leader cannot leave the team. Transfer leadership or disband the team.' });
        }
        // Remove membership
        yield (0, team_service_1.removeTeamMember)(teamId, userId);
        return res.status(200).json({ message: 'Left the team successfully.' });
    }
    catch (error) {
        console.error('[leaveTeam] Error:', error.message);
        return res.status(500).json({ message: 'Server Error', error: error.message });
    }
});
exports.leaveTeamController = leaveTeamController;
// GET /api/teams/my-teams - list all teams the user belongs to (across hackathons)
const getMyTeams = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        // 1. Find all team_ids the user is a member of
        const { data: memberships, error: memError } = yield supabaseClient_1.supabase
            .from('TeamMembers')
            .select('team_id')
            .eq('user_id', userId);
        if (memError)
            throw memError;
        const teamIds = (memberships || []).map((m) => m.team_id).filter(Boolean);
        if (teamIds.length === 0)
            return res.status(200).json({ teams: [] });
        // 2. Fetch teams with members (without embedded Profiles) + hackathon title
        const { data: teamsRaw, error: teamsError } = yield supabaseClient_1.supabase
            .from('Teams')
            .select(`
                id, name, hackathon_id, leader_id, is_finalized, verification_status, join_code, description,
                members:TeamMembers (
                    user:Users (
                        id, email, role, is_verified
                    )
                ),
                hackathon:Hackathons (id, slug, start_date, end_date)
            `)
            .in('id', teamIds);
        if (teamsError)
            throw teamsError;
        // Normalize to expected frontend shape: add boolean `is_verified` and hackathon_title
        const teams = (teamsRaw || []).map((t) => {
            var _a, _b, _c, _d, _e, _f, _g;
            return (Object.assign(Object.assign({}, t), { is_verified: (typeof t.verification_status === 'string') ? (t.verification_status.toLowerCase() === 'verified' || t.verification_status.toLowerCase() === 'true') : Boolean(t.verification_status), hackathon_title: ((_a = (Array.isArray(t.hackathon) ? t.hackathon[0] : t.hackathon)) === null || _a === void 0 ? void 0 : _a.slug) || null, hackathon_phase: (_e = (_c = (_b = (Array.isArray(t.hackathon) ? t.hackathon[0] : t.hackathon)) === null || _b === void 0 ? void 0 : _b.current_phase) !== null && _c !== void 0 ? _c : (_d = (Array.isArray(t.hackathon) ? t.hackathon[0] : t.hackathon)) === null || _d === void 0 ? void 0 : _d.phase) !== null && _e !== void 0 ? _e : null, hackathon_start_date: ((_f = (Array.isArray(t.hackathon) ? t.hackathon[0] : t.hackathon)) === null || _f === void 0 ? void 0 : _f.start_date) || null, hackathon_end_date: ((_g = (Array.isArray(t.hackathon) ? t.hackathon[0] : t.hackathon)) === null || _g === void 0 ? void 0 : _g.end_date) || null }));
        });
        // Fetch submission status for each team
        const { data: submissionsData, error: subError } = yield supabaseClient_1.supabase
            .from('Submissions')
            .select('team_id, status')
            .in('team_id', teamIds);
        const submissionByTeam = {};
        if (!subError && submissionsData) {
            submissionsData.forEach((s) => {
                // Prioritize 'submitted' status over 'draft'
                if (!submissionByTeam[s.team_id] || s.status === 'submitted') {
                    submissionByTeam[s.team_id] = s.status;
                }
            });
        }
        // Add submission_status to each team
        teams.forEach(team => {
            team.submission_status = submissionByTeam[team.id] || 'no_submission';
        });
        // Collect all user_ids from all teams to fetch profiles in one query
        const memberUserIds = [];
        teams.forEach(team => {
            const members = Array.isArray(team.members) ? team.members : [];
            members.forEach((m) => {
                const u = m.user || m;
                if (u && u.id)
                    memberUserIds.push(u.id);
            });
        });
        // Fetch profiles for all memberUserIds
        let profilesByUser = {};
        if (memberUserIds.length > 0) {
            const { data: profilesData, error: profilesErr } = yield supabaseClient_1.supabase
                .from('Profiles')
                .select('user_id, first_name, last_name, avatar_url')
                .in('user_id', memberUserIds);
            if (!profilesErr && profilesData) {
                profilesByUser = {};
                profilesData.forEach((p) => { profilesByUser[String(p.user_id)] = p; });
            }
        }
        // Attach profile to each member.user as `profile` for backward compatibility
        teams.forEach(team => {
            const members = Array.isArray(team.members) ? team.members : [];
            team.members = members.map((m) => {
                const u = m.user || m;
                const profile = u && u.id ? (profilesByUser[String(u.id)] || null) : null;
                return { user: Object.assign(Object.assign({}, u), { profile }) };
            });
        });
        if (teamsError)
            throw teamsError;
        return res.status(200).json({ teams });
    }
    catch (error) {
        console.error('Get My Teams Error:', error.message);
        return res.status(500).json({ message: 'Server Error', error: error.message });
    }
});
exports.getMyTeams = getMyTeams;
// GET /api/teams/invitations - list pending invitations for current user (by email)
const getMyInvitations = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userEmail = req.user.email;
        if (!userEmail)
            return res.status(400).json({ message: 'User email not available' });
        const { data: invites, error: invitesError } = yield supabaseClient_1.supabase
            .from('TeamInvitations')
            .select(`
                id, token, email, status, created_at,
                team:Teams (
                    id, name, hackathon_id, leader_id,
                    hackathon:Hackathons (id, slug),
                    leader:Users!Teams_leader_id_fkey (id, email)
                )
            `)
            .eq('email', userEmail)
            .eq('status', 'pending');
        if (invitesError)
            throw invitesError;
        // Collect leader user ids to fetch profiles
        const leaderIds = [];
        (invites || []).forEach((inv) => {
            const team = Array.isArray(inv.team) ? inv.team[0] : inv.team;
            const leader = (team === null || team === void 0 ? void 0 : team.leader) ? (Array.isArray(team.leader) ? team.leader[0] : team.leader) : null;
            if (leader && leader.id)
                leaderIds.push(leader.id);
        });
        let leaderProfilesById = {};
        if (leaderIds.length > 0) {
            const { data: leaderProfiles, error: leaderProfilesErr } = yield supabaseClient_1.supabase
                .from('Profiles')
                .select('user_id, first_name, last_name, avatar_url')
                .in('user_id', leaderIds);
            if (!leaderProfilesErr && leaderProfiles) {
                leaderProfiles.forEach((p) => { leaderProfilesById[String(p.user_id)] = p; });
            }
        }
        // Normalize the response to include inviter name and hackathon title at top level
        const normalizedInvites = (invites || []).map((inv) => {
            const team = Array.isArray(inv.team) ? inv.team[0] : inv.team;
            const hackathon = (team === null || team === void 0 ? void 0 : team.hackathon) ? (Array.isArray(team.hackathon) ? team.hackathon[0] : team.hackathon) : null;
            const leader = (team === null || team === void 0 ? void 0 : team.leader) ? (Array.isArray(team.leader) ? team.leader[0] : team.leader) : null;
            const leaderProfile = leader ? leaderProfilesById[String(leader.id)] || null : null;
            const inviterName = (leaderProfile === null || leaderProfile === void 0 ? void 0 : leaderProfile.first_name) ? `${leaderProfile.first_name} ${leaderProfile.last_name || ''}`.trim() : ((leader === null || leader === void 0 ? void 0 : leader.email) || 'Team Leader');
            return {
                id: inv.id,
                token: inv.token,
                email: inv.email,
                status: inv.status,
                created_at: inv.created_at,
                team_id: team === null || team === void 0 ? void 0 : team.id,
                team_name: team === null || team === void 0 ? void 0 : team.name,
                hackathon_id: team === null || team === void 0 ? void 0 : team.hackathon_id,
                hackathon_title: (hackathon === null || hackathon === void 0 ? void 0 : hackathon.slug) || 'Hackathon',
                inviter_name: inviterName,
                inviter_avatar: (leaderProfile === null || leaderProfile === void 0 ? void 0 : leaderProfile.avatar_url) || null,
            };
        });
        return res.status(200).json({ invitations: normalizedInvites });
    }
    catch (error) {
        console.error('Get My Invitations Error:', error.message);
        return res.status(500).json({ message: 'Server Error', error: error.message });
    }
});
exports.getMyInvitations = getMyInvitations;
// 1. CREATE TEAM (POST /api/teams)
const createTeam = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        const userId = req.user.id;
        const { name, description } = req.body;
        // Accept hackathonId from middleware (`req.hackathonId`) or fallback to request body
        const hackathonId = req.hackathonId || ((_a = req.body) === null || _a === void 0 ? void 0 : _a.hackathonId);
        if (!hackathonId)
            return res.status(400).json({ message: "Missing required parameter: hackathonId. Provide x-hackathon-id header or include hackathonId in request body." });
        if (!name)
            return res.status(400).json({ message: "Team name is required" });
        // Prevent a user from creating multiple teams for the same hackathon
        // 1) fetch all team ids for this hackathon
        const { data: teamsForHackathon, error: teamsForHackathonErr } = yield supabaseClient_1.supabase
            .from('Teams')
            .select('id')
            .eq('hackathon_id', hackathonId);
        if (teamsForHackathonErr) {
            console.error('[createTeam] failed to load teams for hackathon:', teamsForHackathonErr.message);
            return res.status(500).json({ message: 'Server Error' });
        }
        const hackathonTeamIds = (teamsForHackathon || []).map((t) => t.id).filter(Boolean);
        if (hackathonTeamIds.length > 0) {
            const { data: existingMemberships, error: existingMembershipsErr } = yield supabaseClient_1.supabase
                .from('TeamMembers')
                .select('team_id')
                .eq('user_id', userId)
                .in('team_id', hackathonTeamIds);
            if (existingMembershipsErr) {
                console.error('[createTeam] failed to check existing memberships:', existingMembershipsErr.message);
                return res.status(500).json({ message: 'Server Error' });
            }
            if (existingMemberships && existingMemberships.length > 0) {
                return res.status(409).json({ message: 'You are already registered for this hackathon.' });
            }
        }
        // NOTE: Allow users to create multiple teams. Do not block creation if they belong to other teams.
        // B. Generate unique Join Code (6 characters)
        const joinCode = crypto_1.default.randomBytes(3).toString("hex").toUpperCase();
        // C. Create the Team (persist hackathon context)
        const { data: teamData, error: teamError } = yield supabaseClient_1.supabase
            .from("Teams")
            .insert([
            {
                name,
                description: description || null,
                join_code: joinCode,
                leader_id: userId,
                hackathon_id: hackathonId,
            },
        ])
            .select()
            .single();
        if (teamError) {
            // Handle unique name constraint
            if (teamError.code === '23505')
                return res.status(409).json({ message: "Team name already taken." });
            throw teamError;
        }
        // D. Add the creator as the 'Leader' in TeamMembers
        const { error: memberError } = yield supabaseClient_1.supabase
            .from("TeamMembers")
            .insert([
            {
                team_id: teamData.id,
                user_id: userId,
                // role: 'leader' // We need to add a 'role' column to TeamMembers table if we want to track this explicitly in the junction table, 
                // OR we just rely on Teams.leader_id. Let's rely on Teams.leader_id for now to keep it simple.
            }
        ]);
        if (memberError) {
            // Rollback: Delete the team if adding the member fails
            yield supabaseClient_1.supabase.from("Teams").delete().eq("id", teamData.id);
            throw memberError;
        }
        return res.status(201).json({
            message: "Team created successfully!",
            team: teamData,
            joinCode: joinCode
        });
    }
    catch (error) {
        console.error("Create Team Error:", error.message);
        return res.status(500).json({ message: "Server Error", error: error.message });
    }
});
exports.createTeam = createTeam;
// ------------------------------------------------------------------
// 2. JOIN TEAM (POST /api/teams/join)
// ------------------------------------------------------------------
const joinTeam = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        const { joinCode } = req.body;
        if (!joinCode)
            return res.status(400).json({ message: "Join code is required" });
        // A. Find the team by code (also get hackathon context)
        const { data: team, error: teamError } = yield supabaseClient_1.supabase
            .from("Teams")
            .select("id, name, is_finalized, hackathon_id")
            .eq("join_code", joinCode)
            .single();
        if (teamError || !team)
            return res.status(404).json({ message: "Invalid join code" });
        if (team.is_finalized)
            return res.status(409).json({ message: "Team is already full." });
        // B. Check if user is already in a team for THIS hackathon
        const { data: teamsSameHackathon, error: teamsSameHackathonErr } = yield supabaseClient_1.supabase
            .from('Teams')
            .select('id')
            .eq('hackathon_id', team.hackathon_id);
        if (teamsSameHackathonErr) {
            console.error('[joinTeam] failed to fetch teams for hackathon:', teamsSameHackathonErr.message);
            return res.status(500).json({ message: 'Server Error' });
        }
        const teamIdsForHackathon = (teamsSameHackathon || []).map((t) => t.id).filter(Boolean);
        if (teamIdsForHackathon.length > 0) {
            const { data: existingMemberships } = yield supabaseClient_1.supabase
                .from('TeamMembers')
                .select('team_id')
                .eq('user_id', userId)
                .in('team_id', teamIdsForHackathon);
            if (existingMemberships && existingMemberships.length > 0)
                return res.status(409).json({ message: 'You are already in a team for this hackathon.' });
        }
        // C. Check current member count
        const { count } = yield supabaseClient_1.supabase
            .from("TeamMembers")
            .select("*", { count: 'exact', head: true })
            .eq("team_id", team.id);
        if (count !== null && count >= constants_1.MAX_TEAM_SIZE) {
            return res.status(409).json({ message: "Team is full (Max 4 members)." });
        }
        // D. Add user to TeamMembers
        const { error: joinError } = yield supabaseClient_1.supabase
            .from("TeamMembers")
            .insert([{ team_id: team.id, user_id: userId }]);
        if (joinError)
            throw joinError;
        // E. Check if team is now full (4 members) -> Mark as Finalized
        if ((count || 0) + 1 === constants_1.MAX_TEAM_SIZE) {
            yield supabaseClient_1.supabase.from("Teams").update({ is_finalized: true }).eq("id", team.id);
        }
        return res.status(200).json({ message: `Successfully joined team: ${team.name}` });
    }
    catch (error) {
        console.error("Join Team Error:", error.message);
        return res.status(500).json({ message: "Server Error", error: error.message });
    }
});
exports.joinTeam = joinTeam;
// ------------------------------------------------------------------
// 3. GET MY TEAM (GET /api/teams/my-team)
// ------------------------------------------------------------------
const getMyTeam = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        // 1. Find which team the user belongs to
        const { data: membership, error: memError } = yield supabaseClient_1.supabase
            .from("TeamMembers")
            .select("team_id")
            .eq("user_id", userId)
            .single();
        if (memError || !membership) {
            return res.status(200).json({ message: "User is not in a team", team: null });
        }
        // 2. Fetch full team details + members (without embedded Profiles)
        const { data: team, error: teamError } = yield supabaseClient_1.supabase
            .from("Teams")
            .select(`
                  *,
                  members:TeamMembers (
                      user:Users (
                          id, email, role, is_verified
                      )
                  )
              `)
            .eq("id", membership.team_id)
            .single();
        if (teamError)
            throw teamError;
        // Fetch profiles for all members and attach as `profile` on each member.user
        const memberUserIds = [];
        const members = Array.isArray(team.members) ? team.members : [];
        members.forEach((m) => {
            const u = m.user || m;
            if (u && u.id)
                memberUserIds.push(u.id);
        });
        if (memberUserIds.length > 0) {
            const { data: profilesData, error: profilesErr } = yield supabaseClient_1.supabase
                .from('Profiles')
                .select('user_id, first_name, last_name, avatar_url')
                .in('user_id', memberUserIds);
            const profilesByUser = {};
            if (!profilesErr && profilesData) {
                profilesData.forEach((p) => { profilesByUser[String(p.user_id)] = p; });
            }
            team.members = members.map((m) => {
                const u = m.user || m;
                const profile = u && u.id ? (profilesByUser[String(u.id)] || null) : null;
                return { user: Object.assign(Object.assign({}, u), { profile }) };
            });
        }
        return res.status(200).json({ team });
    }
    catch (error) {
        console.error("Get Team Error:", error.message);
        return res.status(500).json({ message: "Server Error", error: error.message });
    }
});
exports.getMyTeam = getMyTeam;
// ------------------------------------------------------------------
// 4. INVITE MEMBER
// ------------------------------------------------------------------
const sendNewInvite = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        const { email, teamId } = req.body;
        if (!email)
            return res.status(400).json({ message: "Email is required" });
        if (!teamId)
            return res.status(400).json({ message: "teamId is required" });
        // Determine hackathon context from middleware
        const hackathonId = req.hackathonId;
        // A. Controller Security Check: Ensure the team exists in this hackathon and requester is the Leader
        const { data: team, error: teamErr } = yield supabaseClient_1.supabase
            .from("Teams")
            .select("id, name, leader_id, hackathon_id")
            .eq("id", teamId)
            .maybeSingle();
        if (teamErr) {
            console.error('[sendNewInvite] team lookup error:', teamErr.message);
            return res.status(500).json({ message: 'Server Error' });
        }
        if (!team)
            return res.status(404).json({ message: 'Team not found' });
        // Ensure hackathon scope matches (defensive)
        if (hackathonId && String(team.hackathon_id) !== String(hackathonId)) {
            return res.status(403).json({ message: 'Forbidden. This team does not belong to the current hackathon scope.' });
        }
        if (String(team.leader_id) !== String(userId)) {
            return res.status(403).json({ message: "Forbidden. Only the Team Leader can invite members." });
        }
        // B. Controller Check: Get current member count
        const { count } = yield supabaseClient_1.supabase
            .from("TeamMembers")
            .select("*", { count: 'exact', head: true })
            .eq("team_id", team.id);
        // C. Call the service function (Service handles max size check and DB insert)
        yield (0, team_service_1.inviteTeamMember)(team.id, team.name, email, count || 0);
        return res.status(200).json({ message: `Invitation sent to ${email}` });
    }
    catch (error) {
        // Handle custom service errors gracefully
        if (error.message.includes("Team is already full") || error.message.includes("pending invite")) {
            return res.status(409).json({ message: error.message });
        }
        return res.status(500).json({ message: "Server Error", error: error.message });
    }
});
exports.sendNewInvite = sendNewInvite;
// DELETE /api/teams/:teamId - disband team (leader or admin)
const deleteTeamController = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        const { teamId } = req.params;
        if (!teamId)
            return res.status(400).json({ message: 'Team ID is required' });
        // Fetch team to verify leader or admin
        const { data: teamRec, error: teamErr } = yield supabaseClient_1.supabase.from('Teams').select('id, leader_id').eq('id', teamId).maybeSingle();
        if (teamErr) {
            console.error('[deleteTeam] failed to fetch team:', teamErr.message);
            return res.status(500).json({ message: 'Server Error' });
        }
        if (!teamRec)
            return res.status(404).json({ message: 'Team not found' });
        // Only the team leader can disband
        if (String(teamRec.leader_id) !== String(userId)) {
            return res.status(403).json({ message: 'Only the team leader can disband the team' });
        }
        // Delete related team members
        const { error: delMembersErr } = yield supabaseClient_1.supabase.from('TeamMembers').delete().eq('team_id', teamId);
        if (delMembersErr) {
            console.error('[deleteTeam] failed to delete team members:', delMembersErr.message);
            return res.status(500).json({ message: 'Server Error' });
        }
        // Delete invitations related to this team
        yield supabaseClient_1.supabase.from('TeamInvitations').delete().eq('team_id', teamId);
        // Delete the team record
        const { error: delTeamErr } = yield supabaseClient_1.supabase.from('Teams').delete().eq('id', teamId);
        if (delTeamErr) {
            console.error('[deleteTeam] failed to delete team:', delTeamErr.message);
            return res.status(500).json({ message: 'Server Error' });
        }
        return res.status(200).json({ message: 'Team disbanded successfully' });
    }
    catch (error) {
        console.error('Delete Team Error:', error.message);
        return res.status(500).json({ message: 'Server Error', error: error.message });
    }
});
exports.deleteTeamController = deleteTeamController;
// ------------------------------------------------------------------
// 5. ACCEPT INVITE (Fixed Null Check)
// ------------------------------------------------------------------
const acceptInvite = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        const { token } = req.body;
        if (!token)
            return res.status(400).json({ message: "Invitation token is required" });
        // A. Validate Token
        const { data: invite, error: inviteError } = yield supabaseClient_1.supabase
            .from("TeamInvitations")
            .select("*")
            .eq("token", token)
            .single();
        if (inviteError || !invite)
            return res.status(404).json({ message: "Invalid invitation." });
        if (invite.status !== 'pending')
            return res.status(409).json({ message: "Invite already accepted or used." });
        if (new Date(invite.expires_at) < new Date())
            return res.status(410).json({ message: "Invitation expired." });
        // Validate hackathon scope for this acceptance
        const hackathonId = req.hackathonId;
        if (!hackathonId)
            return res.status(400).json({ message: "Missing required parameter: hackathonId. Provide x-hackathon-id header (middleware required)." });
        // B. Check if Team is full
        const { data: team, error: teamError } = yield supabaseClient_1.supabase
            .from("Teams")
            .select("is_finalized, name, hackathon_id")
            .eq("id", invite.team_id)
            .single();
        // --- FIX: Explicit null check before accessing team.is_finalized ---
        if (teamError || !team) {
            return res.status(404).json({ message: "Team associated with this invite not found." });
        }
        // Ensure the invitation is for the same hackathon the user is scoped to
        if (team.hackathon_id !== hackathonId) {
            return res.status(403).json({ message: "Forbidden. This invitation does not belong to the requested hackathon." });
        }
        if (team.is_finalized)
            return res.status(409).json({ message: "Team is full." });
        // C. Check if User is already in a team
        const { data: existing } = yield supabaseClient_1.supabase.from("TeamMembers").select("team_id").eq("user_id", userId).maybeSingle();
        if (existing)
            return res.status(409).json({ message: "You are already in a team." });
        // D. Add User to Team
        const { error: joinError } = yield supabaseClient_1.supabase
            .from("TeamMembers")
            .insert([{ team_id: invite.team_id, user_id: userId }]);
        if (joinError)
            throw joinError;
        // E. Mark Invite as Accepted
        yield supabaseClient_1.supabase.from("TeamInvitations").update({ status: 'accepted' }).eq("id", invite.id);
        return res.status(200).json({ message: `Successfully joined ${team.name}` });
    }
    catch (error) {
        console.error("Accept Invite Error:", error.message);
        return res.status(500).json({ message: "Server Error", error: error.message });
    }
});
exports.acceptInvite = acceptInvite;
// 6. DELETE /api/team/:teamId/member/remove (Remove Member)
// ------------------------------------------------------------------
const removeMember = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const MIN_MEMBERS = 2; // Assuming minimum team size is 2
        const { teamId } = req.params;
        const { memberId } = req.body;
        const requestingUserId = req.user.id;
        // --- 1. Rule Check: Deadline Passed? (NEW LOGIC) ---
        // Fetch the global submission deadline from the Settings table
        const { data: settings } = yield supabaseClient_1.supabase
            .from("Settings")
            .select("submission_deadline")
            .single();
        if (settings === null || settings === void 0 ? void 0 : settings.submission_deadline) {
            const deadline = new Date(settings.submission_deadline);
            const now = new Date();
            if (now > deadline) {
                return res.status(403).json({
                    message: "Action forbidden. The submission deadline has passed; team composition is locked."
                });
            }
        }
        // --- 2. Security Check: Ensure requester is the Leader ---
        const { data: team } = yield supabaseClient_1.supabase.from("Teams").select("leader_id").eq("id", teamId).single();
        if (!team || team.leader_id !== requestingUserId) {
            return res.status(403).json({ message: "Forbidden. Only the Team Leader can remove members." });
        }
        // --- 3. Rule Check: Prevent Leader from removing themselves ---
        if (memberId === requestingUserId) {
            return res.status(400).json({ message: "You cannot remove yourself as the leader. Transfer leadership first." });
        }
        // --- 4. Rule Check: Check Minimum Member Count ---
        const { count } = yield supabaseClient_1.supabase
            .from("TeamMembers")
            .select("*", { count: 'exact', head: true })
            .eq("team_id", teamId);
        if (count && count <= MIN_MEMBERS) {
            return res.status(400).json({ message: `Cannot remove member. Minimum team size of ${MIN_MEMBERS} required.` });
        }
        // --- 5. Call the service function ---
        // Assuming removeTeamMember is imported from your service layer
        // await removeTeamMember(teamId, memberId); 
        // For now, executing the deletion directly here if service isn't imported
        const { error: removeError } = yield supabaseClient_1.supabase
            .from("TeamMembers")
            .delete()
            .eq("team_id", teamId)
            .eq("user_id", memberId);
        if (removeError) {
            throw removeError;
        }
        return res.status(200).json({ message: "Member removed successfully." });
    }
    catch (error) {
        console.error("Controller Error [removeMember]:", error.message);
        if (error.message.includes("Member not found")) {
            return res.status(404).json({ message: error.message });
        }
        return res.status(500).json({ message: "Server Error", error: error.message });
    }
});
exports.removeMember = removeMember;
// ------------------------------------------------------------------
// 7. GET ALL TEAM MEMBERS (New Read Endpoint using Service)
// ------------------------------------------------------------------
const getAllTeamMembers = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { teamId } = req.params; // Expecting teamId from URL parameter
        // Call the new service function (Service handles complex JOIN query)
        const members = yield (0, team_service_1.getTeamMembers)(teamId);
        return res.status(200).json({ members });
    }
    catch (error) {
        return res.status(500).json({ message: "Server Error", error: error.message });
    }
});
exports.getAllTeamMembers = getAllTeamMembers;
// GET /api/teams/me/members - get members of the current user's team
const getMyTeamMembers = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        // Find the team the user belongs to
        const { data: membership, error: memError } = yield supabaseClient_1.supabase
            .from("TeamMembers")
            .select("team_id")
            .eq("user_id", userId)
            .maybeSingle();
        if (memError)
            throw memError;
        if (!membership)
            return res.status(404).json({ message: "User is not in a team", members: [] });
        const teamId = membership.team_id;
        const members = yield (0, team_service_1.getTeamMembers)(teamId);
        return res.status(200).json({ members });
    }
    catch (error) {
        console.error("Service Error [getMyTeamMembers]:", error.message);
        return res.status(500).json({ message: "Server Error", error: error.message });
    }
});
exports.getMyTeamMembers = getMyTeamMembers;
// 9. PATCH /api/team/update (Update Team Details)
const updateTeamDetailsController = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        const updates = req.body;
        // A. Security Check: Prefer using teamId determined by requireParticipantScope middleware
        const providedTeamId = req.teamId;
        let team = null;
        if (providedTeamId) {
            const { data: teamData, error: teamErr } = yield supabaseClient_1.supabase.from('Teams').select('id, leader_id').eq('id', providedTeamId).maybeSingle();
            if (teamErr) {
                console.error('[updateTeamDetails] team lookup error by teamId:', teamErr.message);
                return res.status(500).json({ message: 'Server Error' });
            }
            team = teamData || null;
            // If team exists but leader doesn't match, forbid
            if (!team || String(team.leader_id) !== String(userId)) {
                return res.status(403).json({ message: 'Forbidden. Only the Team Leader can update team details.' });
            }
        }
        else {
            // Fallback: find a team where this user is leader
            const { data: leaderTeam } = yield supabaseClient_1.supabase.from('Teams').select('id, leader_id').eq('leader_id', userId).maybeSingle();
            if (!leaderTeam) {
                return res.status(403).json({ message: 'Forbidden. Only the Team Leader can update team details.' });
            }
            team = leaderTeam;
        }
        // B. Call Service
        const updatedTeam = yield (0, team_service_1.updateTeamDetails)(team.id, updates);
        return res.status(200).json({
            message: "Team details updated successfully.",
            team: updatedTeam
        });
    }
    catch (error) {
        if (error.message.includes("No valid fields")) {
            return res.status(400).json({ message: error.message });
        }
        return res.status(500).json({ message: "Server Error", error: error.message });
    }
});
exports.updateTeamDetailsController = updateTeamDetailsController;
// GET /api/team/:teamId? (Get Team Details for Admin/Judge or Participant)
const getTeamDetailsController = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        const requestedTeamId = req.params.teamId;
        const userRole = req.user.role;
        console.debug('[getTeamDetails] request:', { userId, requestedTeamId, userRole });
        // Quick check: does the team exist at all? (diagnostic)
        const { data: teamCheck, error: teamCheckErr } = yield supabaseClient_1.supabase
            .from('Teams')
            .select('id, name, leader_id')
            .eq('id', requestedTeamId || 'no-id')
            .maybeSingle();
        console.debug('[getTeamDetails] teamCheck:', { teamCheck, teamCheckErr: teamCheckErr === null || teamCheckErr === void 0 ? void 0 : teamCheckErr.message });
        let teamIdToFetch;
        if (requestedTeamId) {
            // Case 1: ID provided (Admin/Judge lookup)
            if (userRole === 'participant') {
                // Allow participant to fetch the team by ID only if they belong to it
                // Check membership specifically for the requested team to avoid false negatives
                const { data: membership, error: membershipErr } = yield supabaseClient_1.supabase
                    .from('TeamMembers')
                    .select('team_id')
                    .eq('user_id', userId)
                    .eq('team_id', requestedTeamId)
                    .maybeSingle();
                if (membershipErr)
                    console.debug('[getTeamDetails] membershipErr:', membershipErr === null || membershipErr === void 0 ? void 0 : membershipErr.message);
                // If membership exists for the requested team, allow access
                let isAllowed = !!membership && String(membership.team_id) === String(requestedTeamId);
                console.debug('[getTeamDetails] membership for requested team:', { membership });
                // Edge case: the Team Leader might not have an explicit TeamMembers row
                // (e.g., race or migration). Allow access when the user is the leader.
                if (!isAllowed) {
                    const { data: teamRecord, error: teamRecordErr } = yield supabaseClient_1.supabase
                        .from('Teams')
                        .select('leader_id')
                        .eq('id', requestedTeamId)
                        .maybeSingle();
                    if (teamRecordErr)
                        console.debug('[getTeamDetails] teamRecordErr:', teamRecordErr === null || teamRecordErr === void 0 ? void 0 : teamRecordErr.message);
                    if (!teamRecordErr && teamRecord && String(teamRecord.leader_id) === String(userId)) {
                        isAllowed = true;
                    }
                }
                if (!isAllowed) {
                    return res.status(403).json({ message: "Forbidden. Participants can only view their own team." });
                }
            }
            teamIdToFetch = requestedTeamId;
        }
        else {
            // Case 2: No ID provided (Participant looking up their own team)
            const { data: membership } = yield supabaseClient_1.supabase
                .from("TeamMembers")
                .select("team_id")
                .eq("user_id", userId)
                .limit(1)
                .maybeSingle();
            if (!membership) {
                return res.status(404).json({ message: "You do not belong to a team." });
            }
            teamIdToFetch = membership.team_id;
        }
        const { data: team, error: teamError } = yield supabaseClient_1.supabase
            .from("Teams")
            .select(`
                id, name, leader_id, verification_status, join_code, description, hackathon_id,
                members:TeamMembers (
                    user:Users (
                        id, email, role, is_verified
                    )
                ),
                hackathon:Hackathons (id, slug, start_date, end_date)
            `)
            .eq("id", teamIdToFetch)
            .maybeSingle();
        if (teamError || !team) {
            console.error('[getTeamDetails] TEAM FETCH ERROR:', teamError === null || teamError === void 0 ? void 0 : teamError.message, 'team:', team);
            return res.status(404).json({ message: "Team not found." });
        }
        // Attach profiles for members
        try {
            const members = Array.isArray(team.members) ? team.members : [];
            const userIds = [];
            members.forEach((m) => {
                const u = m.user || m;
                if (u && u.id)
                    userIds.push(u.id);
            });
            if (userIds.length > 0) {
                const { data: profilesData, error: profilesErr } = yield supabaseClient_1.supabase
                    .from('Profiles')
                    .select('user_id, first_name, last_name, avatar_url, bio, github_url, linkedin_url, phone')
                    .in('user_id', userIds);
                const profilesByUser = {};
                if (!profilesErr && profilesData)
                    profilesData.forEach((p) => { profilesByUser[String(p.user_id)] = p; });
                team.members = members.map((m) => {
                    const u = m.user || m;
                    const profile = u && u.id ? (profilesByUser[String(u.id)] || null) : null;
                    return { user: Object.assign(Object.assign({}, u), { profile }) };
                });
            }
        }
        catch (e) {
            console.error('Warning: could not attach member profiles in getTeamDetails:', e.message || e);
        }
        return res.status(200).json({ team });
    }
    catch (error) {
        console.error("GET Team Details Error:", error.message);
        return res.status(500).json({ message: "Server Error" });
    }
});
exports.getTeamDetailsController = getTeamDetailsController;
// Public: Check invite status by token (used from email link)
const checkInviteStatus = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    try {
        const { token } = req.params;
        if (!token)
            return res.status(400).json({ message: "Invitation token is required" });
        const { data: invite, error: inviteError } = yield supabaseClient_1.supabase
            .from("TeamInvitations")
            .select("*, team:Teams(id, name, hackathon_id)")
            .eq("token", token)
            .single();
        if (inviteError || !invite)
            return res.status(404).json({ message: "Invalid invitation." });
        if (invite.status !== 'pending')
            return res.status(409).json({ message: "Invite already accepted or used." });
        if (new Date(invite.expires_at) < new Date())
            return res.status(410).json({ message: "Invitation expired." });
        // Check if a user exists with this invite email
        const { data: existingUser } = yield supabaseClient_1.supabase.from('Users').select('id').eq('email', invite.email).maybeSingle();
        // Return invite + team + hackathon context so frontend can set x-hackathon-id and route user appropriately
        return res.status(200).json({
            valid: true,
            token: invite.token,
            email: invite.email,
            userExists: !!existingUser,
            userId: (existingUser === null || existingUser === void 0 ? void 0 : existingUser.id) || null,
            team: {
                id: invite.team_id,
                name: ((_a = invite.team) === null || _a === void 0 ? void 0 : _a.name) || null,
            },
            hackathonId: ((_b = invite.team) === null || _b === void 0 ? void 0 : _b.hackathon_id) || null,
            expiresAt: invite.expires_at,
        });
    }
    catch (error) {
        console.error("Check Invite Error:", error.message);
        return res.status(500).json({ message: "Server Error", error: error.message });
    }
});
exports.checkInviteStatus = checkInviteStatus;
// POST /api/teams/invitations/:invitationId - accept invite by invitation id
const acceptInviteById = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        const { invitationId } = req.params;
        if (!invitationId)
            return res.status(400).json({ message: 'Invitation id is required' });
        // Fetch the invite by id
        const { data: invite, error: inviteError } = yield supabaseClient_1.supabase
            .from('TeamInvitations')
            .select('*')
            .eq('id', invitationId)
            .maybeSingle();
        if (inviteError) {
            console.error('[acceptInviteById] invite lookup error:', inviteError.message);
            return res.status(500).json({ message: 'Server Error' });
        }
        if (!invite)
            return res.status(404).json({ message: 'Invitation not found.' });
        if (invite.status !== 'pending')
            return res.status(409).json({ message: 'Invite already accepted or used.' });
        if (new Date(invite.expires_at) < new Date())
            return res.status(410).json({ message: 'Invitation expired.' });
        // Validate hackathon scope
        const hackathonId = req.hackathonId;
        const { data: team, error: teamError } = yield supabaseClient_1.supabase
            .from('Teams')
            .select('id, name, hackathon_id, is_finalized')
            .eq('id', invite.team_id)
            .maybeSingle();
        if (teamError) {
            console.error('[acceptInviteById] team lookup error:', teamError.message);
            return res.status(500).json({ message: 'Server Error' });
        }
        if (!team)
            return res.status(404).json({ message: 'Team associated with this invite not found.' });
        if (hackathonId && String(team.hackathon_id) !== String(hackathonId)) {
            return res.status(403).json({ message: 'Forbidden. This invitation does not belong to the requested hackathon.' });
        }
        if (team.is_finalized)
            return res.status(409).json({ message: 'Team is full.' });
        // C. Check if User is already in a team
        const { data: existing } = yield supabaseClient_1.supabase.from('TeamMembers').select('team_id').eq('user_id', userId).maybeSingle();
        if (existing)
            return res.status(409).json({ message: 'You are already in a team.' });
        // D. Add User to Team
        const { error: joinError } = yield supabaseClient_1.supabase
            .from('TeamMembers')
            .insert([{ team_id: invite.team_id, user_id: userId }]);
        if (joinError)
            throw joinError;
        // E. Mark Invite as Accepted
        yield supabaseClient_1.supabase.from('TeamInvitations').update({ status: 'accepted' }).eq('id', invite.id);
        return res.status(200).json({ message: `Successfully joined ${team.name}` });
    }
    catch (error) {
        console.error('Accept Invite By Id Error:', error.message);
        return res.status(500).json({ message: 'Server Error', error: error.message });
    }
});
exports.acceptInviteById = acceptInviteById;
