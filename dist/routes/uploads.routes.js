"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const multer_1 = __importDefault(require("multer"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const authMiddleware_1 = require("../middlewares/authMiddleware");
const uploads_controller_1 = require("../controllers/uploads.controller");
const router = express_1.default.Router();
// Ensure uploads folders exist for avatars and banners
const avatarsRoot = path_1.default.join(process.cwd(), 'uploads', 'avatars');
const bannersRoot = path_1.default.join(process.cwd(), 'uploads', 'banners');
const resumesRoot = path_1.default.join(process.cwd(), 'uploads', 'resumes');
fs_1.default.mkdirSync(avatarsRoot, { recursive: true });
fs_1.default.mkdirSync(bannersRoot, { recursive: true });
fs_1.default.mkdirSync(resumesRoot, { recursive: true });
// Multer storage for avatars
const avatarStorage = multer_1.default.diskStorage({
    destination: (req, file, cb) => cb(null, avatarsRoot),
    filename: (req, file, cb) => {
        const ext = path_1.default.extname(file.originalname) || '';
        const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
        cb(null, name);
    }
});
// Multer storage for banners (separate folder)
const bannerStorage = multer_1.default.diskStorage({
    destination: (req, file, cb) => cb(null, bannersRoot),
    filename: (req, file, cb) => {
        const ext = path_1.default.extname(file.originalname) || '';
        const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
        cb(null, name);
    }
});
const avatarUpload = (0, multer_1.default)({ storage: avatarStorage, limits: { fileSize: 5 * 1024 * 1024 } }); // 5MB
const bannerUpload = (0, multer_1.default)({ storage: bannerStorage, limits: { fileSize: 8 * 1024 * 1024 } }); // 8MB for banners
// Multer storage for resume files (PDF, DOCX) - limit 10MB
const resumeStorage = multer_1.default.diskStorage({
    destination: (req, file, cb) => cb(null, resumesRoot),
    filename: (req, file, cb) => {
        const ext = path_1.default.extname(file.originalname) || '';
        const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
        cb(null, name);
    }
});
const resumeUpload = (0, multer_1.default)({ storage: resumeStorage, limits: { fileSize: 10 * 1024 * 1024 } }); // 10MB
// POST /api/uploads/avatar
router.post('/avatar', authMiddleware_1.verifyAuthToken, avatarUpload.single('avatar'), uploads_controller_1.uploadAvatar);
// POST /api/uploads/banner
// Accepts form field `banner` and returns public URL
router.post('/banner', authMiddleware_1.verifyAuthToken, bannerUpload.single('banner'), (req, res, next) => {
    const { uploadBanner } = require('../controllers/uploads.controller');
    return uploadBanner(req, res, next);
});
// POST /api/uploads/resume
// Accepts form field `resume` and returns public URL
router.post('/resume', authMiddleware_1.verifyAuthToken, resumeUpload.single('resume'), (req, res, next) => {
    const { uploadResume } = require('../controllers/uploads.controller');
    return uploadResume(req, res, next);
});
exports.default = router;
