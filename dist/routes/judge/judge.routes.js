"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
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
const express_1 = require("express");
const judge_controller_1 = require("../../controllers/judge/judge.controller");
const authMiddleware_1 = require("../../middlewares/authMiddleware");
const roleMiddleware_1 = require("../../middlewares/roleMiddleware");
const requireJudgeScope_middleware_1 = require("../../middlewares/requireJudgeScope.middleware");
const requireJudgeScopeIfPresent_middleware_1 = require("../../middlewares/requireJudgeScopeIfPresent.middleware");
const requireHackathon_middleware_1 = require("../../middlewares/requireHackathon.middleware");
const evaluation_validation_1 = require("../../utils/evaluation.validation");
const router = (0, express_1.Router)();
// All judge routes must be authenticated and require the 'judge' role
router.use(authMiddleware_1.verifyAuthToken);
router.use((0, roleMiddleware_1.requireRole)(["judge"]));
// Allow judges to list the events they belong to without requiring a currently-selected hackathon
router.get("/events", judge_controller_1.getJudgeEventsController);
// Invitation endpoints - accessible without selecting a hackathon
router.get('/invitations', judge_controller_1.getInvitationsController);
router.post('/invitations/:id/accept', judge_controller_1.acceptInvitationController);
router.post('/invitations/:id/reject', judge_controller_1.rejectInvitationController);
// 1. GET /api/judge/assignments (Get Assigned Teams)
// Allow optional hackathon selection. If not provided, fetch across all hackathons.
// Order middlewares so optionalHackathonId runs before scope check, and use requireJudgeScopeIfPresent
router.get("/assignments", requireHackathon_middleware_1.optionalHackathonId, requireJudgeScopeIfPresent_middleware_1.requireJudgeScopeIfPresent, judge_controller_1.getAssignedTeamsController);
// The remaining judge routes expect a selected hackathon (in header/localStorage)
router.use(requireHackathon_middleware_1.requireHackathonId);
// 2. GET /api/judge/dashboard (Judge Dashboard)
router.get("/dashboard", judge_controller_1.getJudgeDashboardController);
// 2a. GET /api/judge/notifications (Judge Notifications)
router.get("/notifications", (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { getNotificationsController } = yield Promise.resolve().then(() => __importStar(require('../../controllers/participant/notification.controller')));
    return getNotificationsController(req, res);
}));
// 2b. PATCH /api/judge/notifications/read (Mark notification read)
router.patch("/notifications/read", (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { markNotificationReadController } = yield Promise.resolve().then(() => __importStar(require('../../controllers/participant/notification.controller')));
    return markNotificationReadController(req, res);
}));
// 3. GET /api/judge/submission/:teamId (Get Submission for Evaluation)
router.get("/submission/:teamId", requireJudgeScope_middleware_1.requireJudgeScope, judge_controller_1.getSubmissionForEvaluationController);
// Evaluation Routes
// 4. POST /api/judge/evaluation/:teamId/draft (Save Evaluation Draft)
router.post("/evaluation/:teamId/draft", requireJudgeScope_middleware_1.requireJudgeScope, evaluation_validation_1.validateScoreRanges, judge_controller_1.saveEvaluationDraftController);
// 5. GET /api/judge/evaluation/:teamId (Retrieve Saved/In-Progress Draft)
router.get("/evaluation/:teamId", requireJudgeScope_middleware_1.requireJudgeScope, judge_controller_1.getEvaluationDraftController);
// 6. GET /api/judge/evaluation/:teamId/status (Get Evaluation Status Only)
router.get("/evaluation/:teamId/status", requireJudgeScope_middleware_1.requireJudgeScope, judge_controller_1.getEvaluationStatusController);
// 7. POST /api/judge/evaluation/:teamId/submit (Submit Final Evaluation)
router.post("/evaluation/:teamId/submit", requireJudgeScope_middleware_1.requireJudgeScope, evaluation_validation_1.validateScoreRanges, judge_controller_1.submitFinalEvaluationController);
// 8. PATCH /api/judge/evaluation/:teamId/update (Update Submitted Evaluation)
// Uses the same validation rules as submit (scores/comments must be valid)
router.patch("/evaluation/:teamId/update", requireJudgeScope_middleware_1.requireJudgeScope, evaluation_validation_1.validateScoreRanges, judge_controller_1.updateSubmittedEvaluationController);
// 9. GET /api/judge/my-reviews (List Completed and Draft Reviews)
router.get("/my-reviews", requireJudgeScope_middleware_1.requireJudgeScope, judge_controller_1.getMyReviewsController);
// 10. GET /api/judge/my-reports (List Reports/Flags Submitted by Judge)
router.get("/my-reports", (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const judgeId = (_a = req.user) === null || _a === void 0 ? void 0 : _a.id;
    const hackathonId = req.hackathonId;
    if (!judgeId)
        return res.status(401).json({ message: 'Unauthorized' });
    const { getJudgeReports } = yield Promise.resolve().then(() => __importStar(require('../../services/judge/judge.service')));
    try {
        const reports = yield getJudgeReports(judgeId, hackathonId);
        return res.status(200).json({ message: 'Reports retrieved successfully.', reports });
    }
    catch (error) {
        console.error('Error fetching judge reports:', error.message);
        return res.status(500).json({ message: 'Failed to fetch reports.' });
    }
}));
// 11. POST /api/judge/report (Report/Flag a Submission)
router.post("/report", judge_controller_1.reportSubmissionController);
exports.default = router;
