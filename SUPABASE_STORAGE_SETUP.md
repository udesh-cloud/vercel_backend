# 🗄️ Supabase Storage Setup Guide

## ⚠️ CRITICAL: You MUST do this before deploying!

Your backend now uses Supabase Storage instead of local file storage (required for Vercel).

---

## 📦 Create Storage Buckets

### **Step 1: Go to Supabase Dashboard**

1. Open [https://app.supabase.com](https://app.supabase.com)
2. Select your project
3. Click **Storage** in the left sidebar

### **Step 2: Create 3 Buckets**

#### **Bucket 1: avatars**
1. Click **"New bucket"**
2. Name: `avatars`
3. Toggle **"Public bucket"** to ON ✅
4. Click **"Create bucket"**

#### **Bucket 2: banners**
1. Click **"New bucket"**
2. Name: `banners`
3. Toggle **"Public bucket"** to ON ✅
4. Click **"Create bucket"**

#### **Bucket 3: resumes**
1. Click **"New bucket"**
2. Name: `resumes`
3. Toggle **"Public bucket"** to OFF ❌ (resumes should be private)
4. Click **"Create bucket"**

---

## 🔐 Storage Policies (Optional but Recommended)

If you want more security, set up RLS policies:

### **For `avatars` and `banners` (Public Read):**

```sql
-- Allow public read access
CREATE POLICY "Public Access" ON storage.objects
FOR SELECT USING (bucket_id = 'avatars');

-- Allow authenticated users to upload
CREATE POLICY "Authenticated Upload" ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id = 'avatars' 
  AND auth.role() = 'authenticated'
);
```

### **For `resumes` (Private):**

```sql
-- Only allow owner to read their resume
CREATE POLICY "User Access Own Resume" ON storage.objects
FOR SELECT USING (
  bucket_id = 'resumes' 
  AND auth.uid()::text = (storage.foldername(name))[1]
);

-- Allow authenticated users to upload
CREATE POLICY "Authenticated Upload Resume" ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id = 'resumes' 
  AND auth.role() = 'authenticated'
);
```

---

## 🧪 Test Your Buckets

### **Using Supabase Dashboard:**

1. Go to Storage → Click bucket name
2. Click **"Upload file"**
3. Upload a test image/file
4. Click on the file
5. Copy the public URL
6. Open URL in browser - should display the file

### **Using Code:**

```javascript
import { supabase } from './lib/supabaseClient';

// Upload test
const file = new File(['test'], 'test.txt');
const { data, error } = await supabase.storage
  .from('avatars')
  .upload('test.txt', file);

console.log(data, error);

// Get URL
const { data: urlData } = supabase.storage
  .from('avatars')
  .getPublicUrl('test.txt');

console.log(urlData.publicUrl);
```

---

## ✅ Verification Checklist

Before deploying to Vercel:

- [ ] `avatars` bucket created and **PUBLIC**
- [ ] `banners` bucket created and **PUBLIC**
- [ ] `resumes` bucket created (can be private or public based on your needs)
- [ ] Tested uploading a file to each bucket
- [ ] Can access public URL for test files
- [ ] `SUPABASE_URL` in `.env` is correct
- [ ] `SUPABASE_SERVICE_ROLE_KEY` in `.env` is correct

---

## 🔑 Get Your Supabase Credentials

If you don't have them:

1. Go to Supabase Dashboard
2. Click **Settings** (gear icon)
3. Click **API**
4. Copy:
   - **Project URL** → `SUPABASE_URL`
   - **anon public** → `SUPABASE_KEY`
   - **service_role** (click "Reveal") → `SUPABASE_SERVICE_ROLE_KEY`

⚠️ **Never commit `service_role` key to git!**

---

## 🎯 Quick Setup Commands

If you have Supabase CLI installed:

```bash
# Login
supabase login

# Link project
supabase link --project-ref your-project-ref

# Create buckets
supabase storage create avatars --public
supabase storage create banners --public
supabase storage create resumes
```

---

## 🆘 Troubleshooting

### **"Bucket not found" error**
- Check bucket name spelling (must be exact: `avatars`, `banners`, `resumes`)
- Verify buckets exist in Supabase dashboard

### **"403 Forbidden" error**
- For `avatars` and `banners`: Make sure bucket is set to **public**
- Check if RLS policies are blocking access

### **"401 Unauthorized" error**
- Verify `SUPABASE_SERVICE_ROLE_KEY` is correct
- Make sure it's in your `.env` file
- Make sure it's added to Vercel environment variables

### **Files upload but URL doesn't work**
- Bucket might not be public
- Check bucket settings → Toggle "Public bucket" to ON

---

## 📋 Environment Variables to Add

Make sure these are in your `.env` AND in Vercel:

```env
SUPABASE_URL=https://xxxxxxxxxxxxx.supabase.co
SUPABASE_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

---

You're all set! Once buckets are created, your file uploads will work seamlessly on Vercel. 🚀

