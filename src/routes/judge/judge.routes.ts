import { Router } from "express";
import { getAssignedTeamsController, 
        getJudgeDashboardController, 
        getSubmissionForEvaluationController, 
        saveEvaluationDraftController, 
        getEvaluationDraftController, 
        getEvaluationStatusController, 
        submitFinalEvaluationController, 
        updateSubmittedEvaluationController,
        getMyReviewsController,
        getJudgeEventsController,
        getInvitationsController,
        acceptInvitationController,
        rejectInvitationController,
        reportSubmissionController } from "../../controllers/judge/judge.controller";
import { verifyAuthToken } from "../../middlewares/authMiddleware";
import { requireRole } from "../../middlewares/roleMiddleware";
import { requireJudgeScope } from "../../middlewares/requireJudgeScope.middleware";
import { requireJudgeScopeIfPresent } from "../../middlewares/requireJudgeScopeIfPresent.middleware";
import { requireHackathonId, optionalHackathonId } from "../../middlewares/requireHackathon.middleware";
import { validateScoreRanges } from "../../utils/evaluation.validation";

const router = Router();

// All judge routes must be authenticated and require the 'judge' role
router.use(verifyAuthToken);
router.use(requireRole(["judge"]));

// Allow judges to list the events they belong to without requiring a currently-selected hackathon
router.get("/events", getJudgeEventsController);

// Invitation endpoints - accessible without selecting a hackathon
router.get('/invitations', getInvitationsController);
router.post('/invitations/:id/accept', acceptInvitationController);
router.post('/invitations/:id/reject', rejectInvitationController);

// 1. GET /api/judge/assignments (Get Assigned Teams)
// Allow optional hackathon selection. If not provided, fetch across all hackathons.
// Order middlewares so optionalHackathonId runs before scope check, and use requireJudgeScopeIfPresent
router.get("/assignments", optionalHackathonId, requireJudgeScopeIfPresent, getAssignedTeamsController);

// The remaining judge routes expect a selected hackathon (in header/localStorage)
router.use(requireHackathonId);

// 2. GET /api/judge/dashboard (Judge Dashboard)
router.get("/dashboard", getJudgeDashboardController);

// 2a. GET /api/judge/notifications (Judge Notifications)
router.get("/notifications", async (req: any, res: any) => {
    const { getNotificationsController } = await import('../../controllers/participant/notification.controller');
    return getNotificationsController(req, res);
});

// 2b. PATCH /api/judge/notifications/read (Mark notification read)
router.patch("/notifications/read", async (req: any, res: any) => {
    const { markNotificationReadController } = await import('../../controllers/participant/notification.controller');
    return markNotificationReadController(req, res);
});

// 3. GET /api/judge/submission/:teamId (Get Submission for Evaluation)
router.get("/submission/:teamId", requireJudgeScope, getSubmissionForEvaluationController);

// Evaluation Routes
// 4. POST /api/judge/evaluation/:teamId/draft (Save Evaluation Draft)
router.post("/evaluation/:teamId/draft", requireJudgeScope, validateScoreRanges, saveEvaluationDraftController);

// 5. GET /api/judge/evaluation/:teamId (Retrieve Saved/In-Progress Draft)
router.get("/evaluation/:teamId", requireJudgeScope, getEvaluationDraftController);

// 6. GET /api/judge/evaluation/:teamId/status (Get Evaluation Status Only)
router.get("/evaluation/:teamId/status", requireJudgeScope, getEvaluationStatusController);

// 7. POST /api/judge/evaluation/:teamId/submit (Submit Final Evaluation)
router.post("/evaluation/:teamId/submit", requireJudgeScope, validateScoreRanges, submitFinalEvaluationController);

// 8. PATCH /api/judge/evaluation/:teamId/update (Update Submitted Evaluation)
// Uses the same validation rules as submit (scores/comments must be valid)
router.patch("/evaluation/:teamId/update", requireJudgeScope, validateScoreRanges, updateSubmittedEvaluationController);

// 9. GET /api/judge/my-reviews (List Completed and Draft Reviews)
router.get("/my-reviews", requireJudgeScope, getMyReviewsController);

// 10. GET /api/judge/my-reports (List Reports/Flags Submitted by Judge)
router.get("/my-reports", async (req: any, res: any) => {
    const judgeId = req.user?.id;
    const hackathonId = req.hackathonId;
    if (!judgeId) return res.status(401).json({ message: 'Unauthorized' });
    
    const { getJudgeReports } = await import('../../services/judge/judge.service');
    try {
        const reports = await getJudgeReports(judgeId, hackathonId);
        return res.status(200).json({ message: 'Reports retrieved successfully.', reports });
    } catch (error: any) {
        console.error('Error fetching judge reports:', error.message);
        return res.status(500).json({ message: 'Failed to fetch reports.' });
    }
});

// 11. POST /api/judge/report (Report/Flag a Submission)
router.post("/report", reportSubmissionController);

export default router;