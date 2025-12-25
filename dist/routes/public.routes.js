"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const public_controller_1 = require("../controllers/public.controller");
const router = (0, express_1.Router)();
// This route uses NO authentication middleware.
// 1. GET /api/public/leaderboard (Get Published Leaderboard)
router.get("/leaderboard", public_controller_1.getPublicLeaderboardController);
// 2. GET /api/public/hackathons/active (Get List of Active Hackathons)
router.get("/hackathons/active", public_controller_1.getActiveHackathonsController);
// 3. GET /api/public/hackathons/:id (Get hackathon details)
router.get("/hackathons/:id", public_controller_1.getHackathonDetailController);
// 3.a GET /api/public/hackathons/:id/leaderboard (Get published leaderboard for a hackathon)
router.get('/hackathons/:id/leaderboard', public_controller_1.getPublicHackathonLeaderboardController);
// 4. GET /api/public/hackathons (Get All Hackathons with optional status filter)
router.get("/hackathons", public_controller_1.getAllHackathonsController);
// 5. GET /api/public/users/:id/wins - number of top-3 leaderboard placements for a user
router.get('/users/:id/wins', public_controller_1.getUserWinsController);
// 6. GET /api/public/users/:id/participation - count distinct hackathons the user has participated in
router.get('/users/:id/participation', public_controller_1.getUserParticipationController);
exports.default = router;
