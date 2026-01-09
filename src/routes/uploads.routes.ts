import express from 'express';
import multer from 'multer';
import path from 'path';
import { verifyAuthToken } from '../middlewares/authMiddleware';
import { uploadAvatar } from '../controllers/uploads.controller';

const router = express.Router();

// Use memory storage for Vercel (uploads to Supabase Storage instead of disk)
const avatarUpload = multer({ 
  storage: multer.memoryStorage(), 
  limits: { fileSize: 5 * 1024 * 1024 } // 5MB
});

const bannerUpload = multer({ 
  storage: multer.memoryStorage(), 
  limits: { fileSize: 8 * 1024 * 1024 } // 8MB for banners
});

const resumeUpload = multer({ 
  storage: multer.memoryStorage(), 
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB
});

// POST /api/uploads/avatar
router.post('/avatar', verifyAuthToken, avatarUpload.single('avatar'), uploadAvatar);

// POST /api/uploads/banner
// Accepts form field `banner` and returns public URL
router.post('/banner', verifyAuthToken, bannerUpload.single('banner'), (req, res, next) => {
  const { uploadBanner } = require('../controllers/uploads.controller');
  return uploadBanner(req, res, next);
});

// POST /api/uploads/resume
// Accepts form field `resume` and returns public URL
router.post('/resume', verifyAuthToken, resumeUpload.single('resume'), (req, res, next) => {
  const { uploadResume } = require('../controllers/uploads.controller');
  return uploadResume(req, res, next);
});

export default router;
