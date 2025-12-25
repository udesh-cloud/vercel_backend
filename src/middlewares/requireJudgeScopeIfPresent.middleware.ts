import { Request, Response, NextFunction } from 'express';
import { supabase } from '../lib/supabaseClient';
import { AuthenticatedRequest } from './authMiddleware';

/**
 * Middleware that checks judge assignment scope only when a hackathonId is provided.
 * If no hackathonId is supplied, this middleware is a no-op and allows the request to continue.
 */
export const requireJudgeScopeIfPresent = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    const role = req.user?.role;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });
    if (role !== 'judge') return res.status(403).json({ message: 'Forbidden: Judge role required.' });

    const hackathonId = (req as any).hackathonId || (req.query?.hackathonId as string) || (req.body?.hackathonId as string) || (req.headers['x-hackathon-id'] as string) || undefined;

    // If no hackathonId is present, allow the request to proceed (caller intends to fetch across all hackathons)
    if (!hackathonId) return next();

    // Otherwise enforce that the judge has assignments in the requested hackathon
    const { count, error } = await supabase
      .from('JudgeAssignments')
      .select('id', { count: 'exact', head: true })
      .eq('judge_id', userId)
      .eq('hackathon_id', hackathonId);

    if (error) {
      console.error('requireJudgeScopeIfPresent DB error:', error.message || error);
      return res.status(500).json({ message: 'Server error' });
    }

    if (!count || count === 0) {
      return res.status(403).json({ message: 'Forbidden. You have no assignments for this hackathon.' });
    }

    // Attach hackathonId for downstream handlers
    (req as any).hackathonId = hackathonId;
    return next();
  } catch (err: any) {
    console.error('requireJudgeScopeIfPresent error:', err.message || err);
    return res.status(500).json({ message: 'Server error' });
  }
};

export default requireJudgeScopeIfPresent;
