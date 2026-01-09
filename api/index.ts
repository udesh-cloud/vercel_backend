import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import authRoutes from '../src/routes/auth.routes';
import teamRoutes from '../src/routes/participant/team.routes';
import submissionRoutes from '../src/routes/participant/submission.routes';
import notificationRoutes from '../src/routes/participant/notification.routes';
import dashboardRoutes from '../src/routes/participant/dashboard.routes';
import judgeRoutes from '../src/routes/judge/judge.routes';
import adminRoutes from '../src/routes/admin/admin.routes';
import publicRoutes from '../src/routes/public.routes';
// import uploadsRoutes from '../src/routes/uploads.routes'; // Disabled - not needed for deployment
import hackathonRoutes from '../src/routes/admin/hackathon.routes';

// Initialize environment variables from .env
dotenv.config();

const app = express();

// Middleware Setup
app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' }
}));

app.use(cors({
    origin: process.env.FRONTEND_URL, 
    credentials: true,
}));

app.use(morgan('dev'));
app.use(express.json());
app.use(cookieParser());

// Simple Health Check Route
app.get('/api/health', (req, res) => {
    res.status(200).json({ 
        message: 'HackOnX API is running!',
        environment: process.env.NODE_ENV,
        platform: 'Vercel Serverless'
    });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/teams', teamRoutes);
app.use('/api/team', teamRoutes);
app.use('/api/submissions', submissionRoutes);
app.use('/api/notifications', notificationRoutes); 
app.use('/api/event', notificationRoutes);
app.use('/api/participant', dashboardRoutes);
app.use('/api/judge', judgeRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/public', publicRoutes);
// app.use('/api/uploads', uploadsRoutes); // Disabled - not needed for deployment
app.use('/api/admin/hackathons', hackathonRoutes);

// Export for Vercel serverless
export default app;

