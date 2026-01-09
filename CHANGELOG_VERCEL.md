# 🔄 Changelog: Vercel Serverless Migration

## Summary
Converted HackOnX Backend from traditional Express server to Vercel-compatible serverless architecture.

---

## 🆕 New Files Created

### 1. `api/index.ts`
- **Purpose:** Vercel serverless entry point
- **What it does:** Initializes Express app and exports it for Vercel
- **Why:** Vercel doesn't run `node dist/index.js`, it needs an exported function

### 2. `.vercelignore`
- **Purpose:** Exclude unnecessary files from deployment
- **What it excludes:** node_modules, uploads, env files, logs, db scripts

### 3. `VERCEL_DEPLOYMENT_GUIDE.md`
- **Purpose:** Complete deployment instructions
- **For:** Your client/team to deploy successfully

### 4. `SUPABASE_STORAGE_SETUP.md`
- **Purpose:** Step-by-step Supabase Storage setup
- **Critical:** Must be done before deployment

---

## 📝 Modified Files

### 1. `vercel.json`
**Before:**
```json
{
  "builds": [{ "src": "dist/index.js", "use": "@vercel/node" }],
  "routes": [{ "src": "/api/(.*)", "dest": "/dist/index.js" }]
}
```

**After:**
```json
{
  "rewrites": [{ "source": "/(.*)", "destination": "/api" }],
  "functions": { "api/index.ts": { "memory": 1024, "maxDuration": 10 } }
}
```

**Why:** Proper serverless function configuration with memory and timeout limits

---

### 2. `tsconfig.json`
**Changes:**
- Changed `rootDir` from `./src` to `./`
- Added `api/**/*` to `include` array
- Added `resolveJsonModule` and `moduleResolution` options

**Why:** TypeScript needs to compile both `src/` and `api/` directories

---

### 3. `src/index.ts`
**Changes:**
- Wrapped `app.listen()` in conditional (only runs locally, not on Vercel)
- Added `export default app` at the end

**Before:**
```typescript
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
```

**After:**
```typescript
if (process.env.NODE_ENV !== 'production' || !process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

export default app;
```

**Why:** Vercel controls the server lifecycle, not your code

---

### 4. `src/routes/uploads.routes.ts`
**Changes:**
- Removed `fs.mkdirSync()` (can't create folders on Vercel)
- Removed `multer.diskStorage()` 
- Changed to `multer.memoryStorage()` (files stored in memory temporarily)

**Before:**
```typescript
const avatarStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, avatarsRoot),
  filename: (req, file, cb) => { /* ... */ }
});
```

**After:**
```typescript
const avatarUpload = multer({ 
  storage: multer.memoryStorage(), 
  limits: { fileSize: 5 * 1024 * 1024 }
});
```

**Why:** Vercel has read-only filesystem, can't save files locally

---

### 5. `src/controllers/uploads.controller.ts`
**Complete rewrite** - Now uses Supabase Storage instead of local disk

**Before (Local Storage):**
```typescript
export const uploadAvatar = async (req, res) => {
  const host = req.protocol + '://' + req.get('host');
  const publicUrl = `${host}/uploads/avatars/${file.filename}`;
  return res.json({ url: publicUrl });
};
```

**After (Supabase Storage):**
```typescript
export const uploadAvatar = async (req, res) => {
  const { data, error } = await supabase.storage
    .from('avatars')
    .upload(filename, file.buffer, { contentType: file.mimetype });
    
  const { data: { publicUrl } } = supabase.storage
    .from('avatars')
    .getPublicUrl(filename);
    
  return res.json({ url: publicUrl });
};
```

**Why:** Files must be stored in cloud storage (Supabase), not local disk

**Note:** Same changes applied to `uploadBanner()` and `uploadResume()`

---

## ⚙️ How It Works Now

### **Traditional Server (Before):**
```
1. Run: node dist/index.js
2. Express server starts on port 4000
3. Server stays alive 24/7
4. Handles requests continuously
```

### **Serverless (After):**
```
1. Vercel imports: api/index.ts
2. Gets exported Express app
3. For each request:
   - Spins up function
   - Handles request
   - Returns response
   - Shuts down function
```

---

## 🔄 Migration Path

### **What Still Works:**
✅ All API routes (`/api/auth`, `/api/teams`, etc.)  
✅ Database connections (PostgreSQL)  
✅ Redis (per-request connections)  
✅ Authentication (JWT)  
✅ Email sending  
✅ Middleware  
✅ Local development (`npm run dev`)  

### **What Changed:**
🔄 File uploads → Now use Supabase Storage  
🔄 File storage → Cloud-based instead of `/uploads` folder  
🔄 Server lifecycle → Managed by Vercel, not Express  

### **What Doesn't Work (Limitations):**
❌ Background workers (`worker.ts`)  
❌ Cron jobs (`node-cron`)  
❌ Long-running tasks (10-second timeout)  
❌ Persistent connections (WebSockets)  
❌ Local file system (read-only)  

---

## 🎯 Next Steps for Deployment

### **1. Setup Supabase Storage (REQUIRED)**
Follow: `SUPABASE_STORAGE_SETUP.md`
- Create 3 buckets: `avatars`, `banners`, `resumes`
- Make first two public

### **2. Deploy to Vercel**
Follow: `VERCEL_DEPLOYMENT_GUIDE.md`
- Connect GitHub repo
- Add environment variables
- Deploy

### **3. Update Frontend**
Change API URL to new Vercel backend:
```env
VITE_API_URL=https://your-backend.vercel.app
```

---

## 🧪 Testing

### **Local Testing (Still Works):**
```bash
npm install
npm run dev
# Server runs on http://localhost:4000
```

### **Vercel Testing:**
```bash
npm i -g vercel
vercel dev
# Simulates Vercel environment locally
```

### **Production Testing:**
```bash
curl https://your-backend.vercel.app/api/health
```

---

## 📊 File Structure

```
hackonx-backend/
├── api/
│   └── index.ts              # NEW: Vercel entry point
├── src/
│   ├── index.ts              # MODIFIED: Now exports app
│   ├── controllers/
│   │   └── uploads.controller.ts  # MODIFIED: Supabase Storage
│   ├── routes/
│   │   └── uploads.routes.ts      # MODIFIED: Memory storage
│   └── ...
├── .vercelignore             # NEW
├── vercel.json               # MODIFIED
├── tsconfig.json             # MODIFIED
├── VERCEL_DEPLOYMENT_GUIDE.md    # NEW
├── SUPABASE_STORAGE_SETUP.md     # NEW
└── CHANGELOG_VERCEL.md       # NEW (this file)
```

---

## 🔑 Required Environment Variables

Add these to Vercel:

```env
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-key
DATABASE_URL=postgresql://...
JWT_SECRET=your-secret
FRONTEND_URL=https://your-frontend.vercel.app
REDIS_URL=redis://...
SMTP_HOST=smtp.gmail.com
SMTP_USER=your-email
SMTP_PASS=your-password
VIRUS_TOTAL_API_KEY=your-key
NODE_ENV=production
```

---

## ✅ Verification Checklist

Before going live:

- [ ] All files created/modified successfully
- [ ] Supabase buckets created
- [ ] Environment variables ready
- [ ] Code pushed to GitHub
- [ ] Vercel project created
- [ ] Environment variables added to Vercel
- [ ] Successful deployment
- [ ] Health check returns 200
- [ ] File upload tested
- [ ] Frontend can communicate with backend
- [ ] CORS working correctly

---

## 🎉 You're Ready!

Your backend is now fully Vercel-compatible. Follow the deployment guides and you'll be live in minutes!

**Questions?** Check the troubleshooting sections in:
- `VERCEL_DEPLOYMENT_GUIDE.md`
- `SUPABASE_STORAGE_SETUP.md`

