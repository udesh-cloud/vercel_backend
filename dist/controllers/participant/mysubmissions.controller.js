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
exports.getMySubmissionsController = void 0;
const supabaseClient_1 = require("../../lib/supabaseClient");
/**
 * GET /api/participant/my-submissions
 * Fetch all submissions for teams the user belongs to
 */
const getMySubmissionsController = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        // 1. Find all teams the user is a member of
        const { data: memberships, error: memberError } = yield supabaseClient_1.supabase
            .from("TeamMembers")
            .select("team_id")
            .eq("user_id", userId);
        if (memberError)
            throw memberError;
        if (!memberships || memberships.length === 0) {
            return res.status(200).json({
                message: "No submissions found.",
                submissions: []
            });
        }
        const teamIds = memberships.map(m => m.team_id);
        // 2. Fetch all submissions for these teams with team and hackathon details
        const { data: submissions, error: subError } = yield supabaseClient_1.supabase
            .from("Submissions")
            .select(`
                id,
                title,
                description,
                repo_url,
                zip_storage_path,
                status,
                submitted_at,
                created_at,
                team:Teams (
                    id,
                    name,
                    leader_id
                ),
                hackathon:Hackathons (
                    id,
                    name,
                    slug
                )
            `)
            .in("team_id", teamIds)
            .order("created_at", { ascending: false });
        if (subError)
            throw subError;
        // 3. Enrich submissions with permission info
        const enrichedSubmissions = (submissions || []).map((sub) => {
            const team = Array.isArray(sub.team) ? sub.team[0] : sub.team;
            const hackathon = Array.isArray(sub.hackathon) ? sub.hackathon[0] : sub.hackathon;
            return {
                id: sub.id,
                title: sub.title,
                description: sub.description,
                repoUrl: sub.repo_url,
                zipStoragePath: sub.zip_storage_path,
                status: sub.status,
                submittedAt: sub.submitted_at,
                createdAt: sub.created_at,
                team: {
                    id: team === null || team === void 0 ? void 0 : team.id,
                    name: team === null || team === void 0 ? void 0 : team.name,
                    leaderId: team === null || team === void 0 ? void 0 : team.leader_id
                },
                hackathon: {
                    id: hackathon === null || hackathon === void 0 ? void 0 : hackathon.id,
                    name: hackathon === null || hackathon === void 0 ? void 0 : hackathon.name,
                    slug: hackathon === null || hackathon === void 0 ? void 0 : hackathon.slug
                },
                // Permission flags
                isLeader: (team === null || team === void 0 ? void 0 : team.leader_id) === userId,
                canEdit: (team === null || team === void 0 ? void 0 : team.leader_id) === userId && sub.status === 'draft'
            };
        });
        return res.status(200).json({
            message: "Submissions retrieved successfully.",
            submissions: enrichedSubmissions
        });
    }
    catch (error) {
        console.error("Get My Submissions Error:", error.message);
        return res.status(500).json({
            message: "Server Error",
            error: error.message
        });
    }
});
exports.getMySubmissionsController = getMySubmissionsController;
