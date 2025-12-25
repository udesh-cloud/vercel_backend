# Nextor Backend

Purpose
- REST API, judge/admin services, notifications, email dispatch, and background workers.

Prerequisites
- Node.js 18+ and npm
- Postgres (or Supabase) configured for the app
- Redis for the email queue
- SMTP account for outgoing email

Quick start (development)

1. Install dependencies:

   npm install

2. Start in development (if a dev script exists):

   npm run dev

Production build & run

1. Build TypeScript:

   npm run build

2. Start the server:

   npm start

Important environment variables
- `FRONTEND_URL` - public URL of the frontend (must not be localhost in production)
- `SUPABASE_URL` and `SUPABASE_KEY` - if using Supabase
- `DATABASE_URL` - Postgres connection string (if applicable)
- `REDIS_URL` - Redis connection for queueing
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` - SMTP credentials for sending mail
- `JWT_SECRET` - signing secret for tokens
- `PORT` - server port

Workers & background tasks
- The app uses an email queue and a scheduler. Ensure the queue worker and scheduler run as separate/background processes in production (e.g., a second service on Render or a background worker):

  - Email queue worker that processes Redis jobs
  - Announcement scheduler / cron runner

Deployment notes
- Recommended: Host frontend on Vercel and backend on Render (or Railway/Fly). Render supports long-running processes, background workers and Redis easily.
- Before deploying, set `FRONTEND_URL` to the frontend domain, configure SMTP, Redis and database credentials.

Testing & checks
- Run static/type checks before deploying:

  npm run lint
  npm run typecheck

Contact
- See repository root for maintainers and contribution notes.
