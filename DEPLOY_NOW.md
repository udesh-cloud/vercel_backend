# 🚀 Quick Deploy to Vercel - READY NOW!

## ✅ Your Backend is Ready to Deploy (Upload Routes Disabled)

File uploads are disabled, so you can deploy immediately without Supabase Storage setup.

---

## 🎯 Deploy Steps (5 Minutes)

### **Step 1: Set Environment Variables in Vercel**

Go to [vercel.com](https://vercel.com) → Your Project → Settings → Environment Variables

**Add these (REQUIRED):**

```env
DATABASE_URL=your_postgresql_connection_string
JWT_SECRET=your_jwt_secret_key
FRONTEND_URL=https://your-frontend.vercel.app
NODE_ENV=production
```

**Add these if you use them:**

```env
REDIS_URL=your_redis_url
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_email@gmail.com
SMTP_PASS=your_app_password
VIRUS_TOTAL_API_KEY=your_api_key
SUPABASE_URL=your_supabase_url (if using Supabase for DB)
SUPABASE_KEY=your_anon_key (if using Supabase for DB)
```

---

### **Step 2: Deploy**

#### **Option A: Deploy via Vercel Dashboard**

1. Go to [vercel.com](https://vercel.com)
2. Click **"Add New Project"**
3. Import your GitHub repository
4. Settings:
   - **Framework Preset:** Other
   - **Build Command:** `npm run build`
   - **Output Directory:** (leave empty)
   - **Root Directory:** `./`
5. Click **Deploy**

#### **Option B: Deploy via CLI**

```bash
npm i -g vercel
vercel login
vercel --prod
```

---

### **Step 3: Test Deployment**

After deployment completes, test:

```bash
curl https://your-backend.vercel.app/api/health
```

**Expected Response:**
```json
{
  "message": "HackOnX API is running!",
  "environment": "production",
  "platform": "Vercel Serverless"
}
```

✅ If you see this, your backend is live!

---

## 📋 What Works Now

✅ `/api/health` - Health check  
✅ `/api/auth/*` - Authentication  
✅ `/api/teams/*` - Team management  
✅ `/api/submissions/*` - Submissions  
✅ `/api/notifications/*` - Notifications  
✅ `/api/participant/*` - Participant dashboard  
✅ `/api/judge/*` - Judge routes  
✅ `/api/admin/*` - Admin routes  
✅ `/api/public/*` - Public routes  
✅ `/api/admin/hackathons/*` - Hackathon management  

❌ `/api/uploads/*` - Disabled (returns 404)

---

## 🔗 Update Your Frontend

After backend deploys, update frontend environment variable:

```env
VITE_API_URL=https://your-backend.vercel.app
```

Or:
```env
NEXT_PUBLIC_API_URL=https://your-backend.vercel.app
REACT_APP_API_URL=https://your-backend.vercel.app
```

**Important:** Redeploy frontend after changing env vars!

---

## 🐛 Troubleshooting

### **Issue: 404 on all routes**

**Fix:** Add environment variables in Vercel Dashboard, then redeploy

### **Issue: CORS errors**

**Fix:** Make sure `FRONTEND_URL` exactly matches your frontend domain:
```env
FRONTEND_URL=https://exact-url.vercel.app
```

### **Issue: Database connection error**

**Fix:** Check `DATABASE_URL` format:
```
postgresql://user:password@host:5432/database?sslmode=require
```

### **Issue: "Cannot find module" errors**

**Fix:** Run `npm install` locally and push again

---

## 📊 View Logs

To debug issues:

1. Go to Vercel Dashboard
2. Your Project → **Functions** tab
3. Click on `api/index.ts`
4. View real-time logs

---

## 🎉 You're Done!

Your backend is Vercel-ready! All core functionality works without file uploads.

**Deploy now and your app will be live! 🚀**

---

## 💡 Optional: Enable Uploads Later

If you need file uploads in the future:

1. Follow `SUPABASE_STORAGE_SETUP.md`
2. Create the 3 buckets
3. Uncomment these 2 lines in `api/index.ts`:
   ```typescript
   // Line 15: import uploadsRoutes from '../src/routes/uploads.routes';
   // Line 58: app.use('/api/uploads', uploadsRoutes);
   ```
4. Redeploy

But for now, you're good to go! ✅

