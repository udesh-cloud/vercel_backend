# 🚀 Vercel Deployment Guide for HackOnX Backend

## ✅ Backend is Now Vercel-Compatible!

Your backend has been converted to work on Vercel's serverless platform. Here's what changed and how to deploy.

---

## 📋 What Was Changed

### 1. **Created `api/index.ts`**
- New entry point for Vercel serverless functions
- Exports Express app instead of calling `app.listen()`

### 2. **Updated File Uploads**
- ✅ Now uses **Supabase Storage** (cloud storage)
- ❌ Removed local `/uploads` folder (doesn't work on Vercel)
- Files now stored in Supabase buckets: `avatars`, `banners`, `resumes`

### 3. **Updated Configuration**
- `vercel.json` - Configured for serverless functions
- `tsconfig.json` - Includes `api/` directory
- `.vercelignore` - Excludes unnecessary files

### 4. **Modified `src/index.ts`**
- Only calls `app.listen()` in local development
- Exports app for Vercel to use

---

## 🔧 Prerequisites for Deployment

### **1. Supabase Storage Setup (CRITICAL)**

You MUST create storage buckets in Supabase:

1. Go to your Supabase project → **Storage**
2. Create 3 public buckets:
   - `avatars`
   - `banners`
   - `resumes`
3. Make them **public** (Settings → Public bucket: ON)

### **2. Environment Variables**

You need these in your `.env` file (and on Vercel):

```env
# Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Database
DATABASE_URL=postgresql://user:pass@host:5432/dbname

# JWT
JWT_SECRET=your-random-secret-key

# Frontend CORS
FRONTEND_URL=https://your-frontend.vercel.app

# Redis (if using)
REDIS_URL=redis://...

# Email
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password

# Other APIs
VIRUS_TOTAL_API_KEY=your-api-key

# Environment
NODE_ENV=production
```

---

## 🚀 Deployment Steps

### **Step 1: Push to GitHub**

```bash
git add .
git commit -m "Configure backend for Vercel serverless"
git push origin main
```

### **Step 2: Deploy to Vercel**

#### **Option A: Via Vercel Dashboard**

1. Go to [vercel.com](https://vercel.com)
2. Click **"Add New Project"**
3. Import your GitHub repository
4. Configure:
   - **Framework Preset:** Other
   - **Build Command:** `npm run build`
   - **Output Directory:** (leave empty)
   - **Install Command:** `npm install`
   - **Root Directory:** `./`

#### **Option B: Via Vercel CLI**

```bash
npm i -g vercel
vercel login
vercel --prod
```

### **Step 3: Add Environment Variables**

In Vercel Dashboard:

1. Go to your project → **Settings** → **Environment Variables**
2. Add ALL variables from your `.env` file (see list above)
3. Set for: **Production**, **Preview**, and **Development**
4. Click **Save**

### **Step 4: Redeploy**

After adding environment variables:
1. Go to **Deployments** tab
2. Click on latest deployment → **Redeploy**
3. Wait for build to complete

---

## ✅ Testing Your Deployment

### **1. Health Check**

```bash
curl https://your-backend.vercel.app/api/health
```

Should return:
```json
{
  "message": "HackOnX API is running!",
  "environment": "production",
  "platform": "Vercel Serverless"
}
```

### **2. Test File Upload**

Use Postman or frontend to test:
- POST `/api/uploads/avatar`
- Should return Supabase Storage URL

### **3. Check Logs**

In Vercel Dashboard:
- Go to your project → **Functions** tab
- Click on function to see logs
- Look for errors

---

## 🔗 Update Frontend

Your frontend needs to point to the new backend:

```env
# Frontend .env
VITE_API_URL=https://your-backend.vercel.app
# or
NEXT_PUBLIC_API_URL=https://your-backend.vercel.app
# or
REACT_APP_API_URL=https://your-backend.vercel.app
```

**Important:** After changing env vars in Vercel, you MUST redeploy the frontend!

---

## ⚠️ Important Limitations on Vercel

### **What Works:**
✅ All API endpoints  
✅ Database queries  
✅ Redis connections (per request)  
✅ File uploads (to Supabase)  
✅ Authentication  
✅ Email sending  

### **What Doesn't Work:**
❌ Background workers (`worker.ts` won't run)  
❌ Long-running tasks (10-second timeout)  
❌ Persistent connections (Redis, WebSockets)  
❌ Local file storage (use Supabase Storage)  
❌ Cron jobs (use Vercel Cron or external service)  

---

## 🐛 Troubleshooting

### **Issue: 404 on all routes**

**Cause:** Environment variables not set  
**Fix:** Add all env vars in Vercel Dashboard → Redeploy

### **Issue: CORS errors**

**Cause:** `FRONTEND_URL` doesn't match your frontend domain  
**Fix:** 
```env
FRONTEND_URL=https://exact-frontend-url.vercel.app
```

### **Issue: File upload fails**

**Cause:** Supabase buckets not created or not public  
**Fix:** Create buckets in Supabase Storage and make them public

### **Issue: Database connection errors**

**Cause:** Wrong `DATABASE_URL` or connection string  
**Fix:** Verify connection string format:
```
postgresql://user:password@host:5432/database?sslmode=require
```

### **Issue: Function timeout**

**Cause:** Request takes longer than 10 seconds  
**Fix:** Optimize queries or move to different platform (Render, Railway)

---

## 📊 Monitoring

### **View Logs:**
Vercel Dashboard → Your Project → **Functions** → Click function name

### **View Analytics:**
Vercel Dashboard → Your Project → **Analytics**

### **Error Tracking:**
Consider integrating:
- Sentry
- LogRocket
- Datadog

---

## 🔄 Local Development

To run locally (still works as before):

```bash
npm install
npm run dev
```

The app will use `app.listen()` locally and work normally.

---

## 🎯 Deployment Checklist

Before deploying, ensure:

- [ ] Supabase buckets created (`avatars`, `banners`, `resumes`)
- [ ] Buckets are set to public
- [ ] All environment variables ready
- [ ] `DATABASE_URL` includes `?sslmode=require`
- [ ] `FRONTEND_URL` is correct
- [ ] Code pushed to GitHub
- [ ] Vercel project created and connected
- [ ] Environment variables added in Vercel
- [ ] Initial deployment successful
- [ ] Health check endpoint works
- [ ] Frontend updated with new backend URL
- [ ] File uploads tested and working

---

## 🆘 Need Help?

### **Common Issues:**

1. **"Cannot find module"** → Run `npm install` and redeploy
2. **"Database connection failed"** → Check `DATABASE_URL` format
3. **"CORS blocked"** → Verify `FRONTEND_URL` matches exactly
4. **"File upload 500 error"** → Check Supabase buckets exist and are public

### **Still Having Issues?**

Check:
1. Vercel function logs
2. Browser console (for frontend errors)
3. Network tab (for failed requests)
4. Supabase logs (for storage errors)

---

## 🚀 You're All Set!

Your backend is now serverless-compatible and ready for Vercel deployment. The changes maintain backward compatibility with local development.

**Happy Deploying! 🎉**

