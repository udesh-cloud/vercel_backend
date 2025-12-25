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
exports.updateSubmissionDetailsController = exports.getSubmissionDetails = exports.finalizeSubmission = exports.handleSubmissionDraft = exports.uploadMiddleware = void 0;
const submission_service_1 = require("../../services/participant/submission.service");
const supabaseClient_1 = require("../../lib/supabaseClient");
const multer_1 = __importDefault(require("multer"));
const file_service_1 = require("../../services/file.service");
const file_util_1 = require("../../utils/file.util");
const deadline_util_1 = require("../../utils/deadline.util");
// --- MULTER SETUP ---
// Multer configuration for in-memory storage (allowing us to get the buffer for AV scan)
const storage = multer_1.default.memoryStorage();
exports.uploadMiddleware = (0, multer_1.default)({
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 } // Limit file size to 10MB
}).single('zipFile'); // Assuming the frontend field name is 'zipFile'
const getTeamMembershipDetails = (userId, hackathonId) => __awaiter(void 0, void 0, void 0, function* () {
    // 1. Find the team the user belongs to for the specified hackathon
    let query = supabaseClient_1.supabase
        .from("TeamMembers")
        .select("team_id, team:Teams (id, leader_id, hackathon_id)")
        .eq("user_id", userId);
    const { data: memberships, error } = yield query;
    if (error) {
        console.error('[getTeamMembershipDetails] DB error:', error.message);
        return null;
    }
    if (!memberships || memberships.length === 0) {
        console.log('[getTeamMembershipDetails] No memberships found for user:', userId);
        return null;
    }
    // Find membership for the specific hackathon if hackathonId is provided
    let match = null;
    if (hackathonId) {
        match = memberships.find((m) => {
            const team = Array.isArray(m.team) ? m.team[0] : m.team;
            return team && String(team.hackathon_id) === String(hackathonId);
        });
    }
    else {
        // Fallback to first membership if no hackathonId specified
        match = memberships[0];
    }
    if (!match) {
        console.log('[getTeamMembershipDetails] No matching membership for hackathon:', hackathonId, 'user:', userId);
        return null;
    }
    const team = Array.isArray(match.team) ? match.team[0] : match.team;
    if (!team) {
        console.log('[getTeamMembershipDetails] Team data not found for membership:', match);
        return null;
    }
    return {
        teamId: match.team_id,
        leaderId: team.leader_id
    };
});
// moved getExtension to src/utils/file.util.ts and imported above
// 1. POST /api/submissions (Create/Update Draft)
const handleSubmissionDraft = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        const { title, description, repoUrl } = req.body;
        const file = req.file; // Multer attached file
        const hackathonId = req.hackathonId;
        // --- DEADLINE CHECK: Prefer hackathon-specific deadline, fallback to global settings ---
        if (hackathonId) {
            const { data: hackathon } = yield supabaseClient_1.supabase.from('Hackathons').select('submission_deadline').eq('id', hackathonId).maybeSingle();
            const deadline = hackathon === null || hackathon === void 0 ? void 0 : hackathon.submission_deadline;
            if (deadline) {
                const now = new Date();
                const deadlineDate = new Date(deadline);
                if (now > deadlineDate) {
                    return res.status(403).json({ message: "Action forbidden. The submission deadline for this hackathon has passed." });
                }
            }
            else {
                // Fallback to global deadline if hackathon-specific not set
                if (yield (0, deadline_util_1.isDeadlinePassed)()) {
                    return res.status(403).json({ message: "Action forbidden. The submission deadline has passed." });
                }
            }
        }
        else {
            if (yield (0, deadline_util_1.isDeadlinePassed)()) {
                return res.status(403).json({ message: "Action forbidden. The submission deadline has passed." });
            }
        }
        // A. Security Check: Use the consolidated helper
        const details = yield getTeamMembershipDetails(userId, hackathonId); // returns { teamId: string, leaderId: string }
        if (!details) {
            return res.status(403).json({ message: "Forbidden. You must belong to a team to create a submission." });
        }
        // --- NEW: Ensure the team is verified before allowing submissions ---
        const { data: teamRecord, error: teamErr } = yield supabaseClient_1.supabase
            .from('Teams')
            .select('verification_status')
            .eq('id', details.teamId)
            .maybeSingle();
        if (teamErr) {
            console.error('[Submission Draft] Failed to fetch team verification:', teamErr.message);
            return res.status(500).json({ message: 'Server Error while checking team verification.' });
        }
        const teamVerified = (teamRecord && (typeof teamRecord.verification_status === 'string' ? teamRecord.verification_status.toLowerCase() === 'verified' : Boolean(teamRecord.verification_status)));
        if (!teamVerified) {
            return res.status(403).json({ message: 'Forbidden. Only verified teams can create submissions.' });
        }
        if (!title) {
            return res.status(400).json({ message: "Project title is required." });
        }
        let zipStoragePath;
        if (file) {
            // A. File Validation (Adapted from Accrefin)
            const ext = (0, file_util_1.getExtension)(file.originalname);
            // Allow .zip files for submission (update if needed)
            if (ext.toLowerCase() !== '.zip') {
                return res.status(400).json({ message: "Invalid file type. Only .zip archives are permitted." });
            }
            // B. CALL FILE SERVICE FOR SCAN AND UPLOAD
            const filename = `${details.teamId}-${Date.now()}${ext}`; // Build unique filename
            // The service handles the AV scan, then the S3 upload
            const fileUrl = yield file_service_1.FileService.uploadSubmissionZip(details.teamId, filename, file.buffer, file.mimetype);
            // The file service returns the path/URL
            zipStoragePath = fileUrl;
        }
        // B. Call Service - Accessing the teamId string property
        const submissionData = {
            teamId: details.teamId, // <-- Accessing the string property
            title,
            description,
            repoUrl,
            zipStoragePath,
            hackathonId
        };
        const submission = yield (0, submission_service_1.createSubmission)(submissionData, hackathonId);
        return res.status(201).json({
            message: "Submission draft saved successfully.",
            submission
        });
    }
    catch (error) {
        // Handle specific errors from file service (AV or Upload failure)
        if (error.message.includes("FileService: buffer flagged as infected")) {
            return res.status(403).json({ message: "Upload failed: Security risk detected (Virus).", code: "VIRUS_DETECTED" });
        }
        if (error.message.includes("Upload failed")) {
            return res.status(500).json({ message: "File upload failed due to cloud storage error.", code: "STORAGE_FAILURE" });
        }
        console.error("Submission Draft Error:", error.message);
        return res.status(500).json({ message: "Server Error", error: error.message });
    }
});
exports.handleSubmissionDraft = handleSubmissionDraft;
// 2. PUT /api/submissions/:id/finalize (Lock Submission)
const finalizeSubmission = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        const hackathonId = req.hackathonId;
        const submissionId = req.params.id;
        // A. Security Check: Find team and verify ownership / role
        const details = yield getTeamMembershipDetails(userId, hackathonId);
        if (!details) {
            return res.status(403).json({ message: "Forbidden. You must belong to a team to finalize submissions." });
        }
        // Ensure the team is verified before finalizing
        const { data: teamRecord2, error: teamErr2 } = yield supabaseClient_1.supabase
            .from('Teams')
            .select('verification_status')
            .eq('id', details.teamId)
            .maybeSingle();
        if (teamErr2) {
            console.error('[Submission Finalize] Failed to fetch team verification:', teamErr2.message);
            return res.status(500).json({ message: 'Server Error while checking team verification.' });
        }
        const teamVerified2 = (teamRecord2 && (typeof teamRecord2.verification_status === 'string' ? teamRecord2.verification_status.toLowerCase() === 'verified' : Boolean(teamRecord2.verification_status)));
        if (!teamVerified2) {
            return res.status(403).json({ message: 'Forbidden. Only verified teams can finalize submissions.' });
        }
        // --- CRITICAL CHECK: ONLY LEADER CAN SUBMIT ---
        if (userId !== details.leaderId) {
            return res.status(403).json({ message: "Forbidden. Only the Team Leader can finalize the submission." });
        }
        // ---------------------------------------------
        // B. Update the submission status and record submitted_at time
        const { data: updatedSubmission, error: updateError } = yield supabaseClient_1.supabase
            .from("Submissions")
            .update({
            status: 'submitted',
            submitted_at: new Date().toISOString()
        })
            .eq("id", submissionId)
            .eq("team_id", details.teamId) // Ensure submission belongs to the user's team
            .eq("hackathon_id", hackathonId)
            .select()
            .single();
        if (updateError || !updatedSubmission) {
            return res.status(404).json({ message: "Submission not found or you do not have permission to finalize it." });
        }
        return res.status(200).json({
            message: "Submission finalized!",
            submission: updatedSubmission
        });
    }
    catch (error) {
        console.error("Submission Finalize Error:", error.message);
        return res.status(500).json({ message: "Server Error", error: error.message });
    }
});
exports.finalizeSubmission = finalizeSubmission;
// 3. GET /api/submissions/:id (Get Submission Details)
const getSubmissionDetails = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const submissionId = req.params.id;
        const hackathonId = req.hackathonId;
        // 1. Fetch submission first (without hackathon filter to allow viewing across hackathons)
        const submission = yield (0, submission_service_1.getSubmissionById)(submissionId, undefined);
        if (!submission)
            return res.status(404).json({ message: 'Submission not found.' });
        console.log('[Submission Details] Submission status:', submission.status, 'User role:', req.user.role);
        // 2. If submission is public, allow any authenticated user to view.
        // Normalize status by converting to string, trimming whitespace and lowercasing
        const submissionStatus = (submission.status || '').toString().toLowerCase().trim();
        // Treat these statuses as publicly viewable (allow participants to view)
        const publicStatuses = ['submitted', 'accepted', 'published', 'public'];
        if (publicStatuses.includes(submissionStatus)) {
            return res.status(200).json({ submission });
        }
        // 3. For non-public submissions, only allow admin/judge or team members
        // Ensure we check membership for the submission's hackathon to avoid matching a different team
        const details = yield getTeamMembershipDetails(req.user.id, submission.hackathon_id);
        // DEBUG: log membership details and submission team for troubleshooting
        console.log('[Submission Details Debug] userId:', req.user.id, 'userRole:', req.user.role);
        console.log('[Submission Details Debug] team membership details:', details);
        console.log('[Submission Details Debug] submission.team_id:', submission.team_id);
        const role = req.user.role;
        const isAdmin = role === 'admin';
        const isJudge = role === 'judge';
        // Admins can view any submission. Judges may only view submissions after admin acceptance.
        if (isJudge) {
            const allowedForJudges = ['accepted', 'published', 'public'];
            const statusNormalized = (submission.status || '').toString().toLowerCase();
            if (!allowedForJudges.includes(statusNormalized)) {
                return res.status(403).json({ message: 'Forbidden. This submission is not yet accepted for judging.' });
            }
        }
        // Participants must be members of the team to view non-public submissions
        if (!isAdmin && !isJudge) {
            if (!details || !details.teamId) {
                return res.status(403).json({ message: 'Forbidden. You must be an admin, judge, or team member.' });
            }
            if (submission.team_id !== details.teamId) {
                return res.status(403).json({ message: 'Forbidden. You can only view your own team\'s submission.' });
            }
        }
        return res.status(200).json({ submission });
    }
    catch (error) {
        console.error('[Submission Details Error]:', error.message);
        return res.status(500).json({ message: "Server Error", error: error.message });
    }
});
exports.getSubmissionDetails = getSubmissionDetails;
// 4. PATCH /api/submissions/:id (Update Submission Details)
const updateSubmissionDetailsController = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const userId = req.user.id;
        const submissionId = req.params.id;
        const updates = req.body; // Contains title, description, repoUrl, etc.
        if (yield (0, deadline_util_1.isDeadlinePassed)()) {
            return res.status(403).json({
                message: "Action forbidden. The submission deadline has passed, and submission details cannot be changed."
            });
        }
        // A. Security Check: Only Team Leaders can update submissions
        const hackathonId = req.hackathonId;
        const details = yield getTeamMembershipDetails(userId, hackathonId);
        if (!details || userId !== details.leaderId) {
            return res.status(403).json({ message: "Forbidden. Only the Team Leader can update submission details." });
        }
        // B. Check Submission Status: Cannot edit finalized submissions
        const { data: currentSubmission } = yield supabaseClient_1.supabase
            .from("Submissions")
            .select("status")
            .eq("id", submissionId)
            .eq("hackathon_id", hackathonId)
            .single();
        if ((currentSubmission === null || currentSubmission === void 0 ? void 0 : currentSubmission.status) === 'submitted') {
            return res.status(403).json({ message: "Cannot edit a finalized submission." });
        }
        // C. Call Service
        const updatedSubmission = yield (0, submission_service_1.updateSubmissionDetails)(submissionId, details.teamId, updates, hackathonId);
        return res.status(200).json({
            message: "Submission updated successfully.",
            submission: updatedSubmission
        });
    }
    catch (error) {
        if (error.message.includes("Submission not found")) {
            return res.status(404).json({ message: "Submission not found or permission denied." });
        }
        return res.status(500).json({ message: "Server Error", error: error.message });
    }
});
exports.updateSubmissionDetailsController = updateSubmissionDetailsController;
