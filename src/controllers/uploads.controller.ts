import { Request, Response } from 'express';
import path from 'path';
import { supabase } from '../lib/supabaseClient';

/**
 * Upload avatar to Supabase Storage (Vercel-compatible)
 */
export const uploadAvatar = async (req: Request, res: Response): Promise<any> => {
  try {
    const file = (req as any).file;
    if (!file) {
      return res.status(400).json({ message: 'No file uploaded.' });
    }

    // Generate unique filename
    const ext = path.extname(file.originalname) || '';
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2,8)}${ext}`;
    
    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from('avatars')
      .upload(filename, file.buffer, {
        contentType: file.mimetype,
        upsert: false
      });

    if (error) {
      console.error('Supabase upload error:', error);
      return res.status(500).json({ message: 'Upload to storage failed', error: error.message });
    }

    // Get public URL
    const { data: { publicUrl } } = supabase.storage
      .from('avatars')
      .getPublicUrl(filename);

    return res.status(200).json({ message: 'Upload successful', url: publicUrl });
  } catch (err: any) {
    console.error('Upload error:', err?.message || err);
    return res.status(500).json({ message: 'Upload failed', error: err?.message });
  }
};

/**
 * Upload banner to Supabase Storage (Vercel-compatible)
 */
export const uploadBanner = async (req: Request, res: Response): Promise<any> => {
  try {
    const file = (req as any).file;
    if (!file) {
      return res.status(400).json({ message: 'No file uploaded.' });
    }

    // Generate unique filename
    const ext = path.extname(file.originalname) || '';
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2,8)}${ext}`;
    
    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from('banners')
      .upload(filename, file.buffer, {
        contentType: file.mimetype,
        upsert: false
      });

    if (error) {
      console.error('Supabase upload error:', error);
      return res.status(500).json({ message: 'Upload to storage failed', error: error.message });
    }

    // Get public URL
    const { data: { publicUrl } } = supabase.storage
      .from('banners')
      .getPublicUrl(filename);

    return res.status(200).json({ message: 'Upload successful', url: publicUrl });
  } catch (err: any) {
    console.error('Upload banner error:', err?.message || err);
    return res.status(500).json({ message: 'Upload failed', error: err?.message });
  }
};

/**
 * Upload resume to Supabase Storage (Vercel-compatible)
 */
export const uploadResume = async (req: Request, res: Response): Promise<any> => {
  try {
    const file = (req as any).file;
    if (!file) {
      return res.status(400).json({ message: 'No file uploaded.' });
    }

    // Generate unique filename
    const ext = path.extname(file.originalname) || '';
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2,8)}${ext}`;
    
    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from('resumes')
      .upload(filename, file.buffer, {
        contentType: file.mimetype,
        upsert: false
      });

    if (error) {
      console.error('Supabase upload error:', error);
      return res.status(500).json({ message: 'Upload to storage failed', error: error.message });
    }

    // Get public URL
    const { data: { publicUrl } } = supabase.storage
      .from('resumes')
      .getPublicUrl(filename);

    return res.status(200).json({ message: 'Upload successful', url: publicUrl });
  } catch (err: any) {
    console.error('Upload resume error:', err?.message || err);
    return res.status(500).json({ message: 'Upload failed', error: err?.message });
  }
};
