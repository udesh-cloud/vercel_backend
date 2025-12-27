import { supabase } from "../../lib/supabaseClient";
import { getRelevantNotifications } from "../participant/notification.service";

/**
 * Fetches all teams assigned to a specific judge, including necessary team and submission metadata.
 */
// Update the function signature to include pagination parameters
export const getAssignedTeams = async (
    judgeId: string,
    page: number = 1,
    limit: number = 10, // Defaulting values for safety
    hackathonId?: string
): Promise<{ teams: any[], totalCount: number }> => {
    
    // 1. Calculate the OFFSET (skip)
    const offset = (page - 1) * limit;

    // 2. Join JudgeAssignments with Teams and Submissions
    // Request the total count using { count: 'exact' }
    const baseAssignmentsQuery = supabase
        .from("JudgeAssignments")
        .select(
            `
            id,
            hackathon_id,
            hackathon:Hackathons (
                id, name, submission_deadline
            ),
            team:Teams (
                id, name, leader_id, verification_status, project_category,
                
                submission:Submissions!left (
                    id, status, submitted_at, repo_url, zip_storage_path, title
                )
            ),
            
            evaluation:Evaluations!left ( 
                id, status, submitted_at, score_innovation, score_feasibility, score_execution, score_presentation
            )
            `, 
            { count: 'exact' } // <-- CRITICAL: Requests the total count of matching rows
        )
    let assignmentsQuery: any = baseAssignmentsQuery.eq("judge_id", judgeId);
    if (hackathonId) assignmentsQuery = assignmentsQuery.eq('hackathon_id', hackathonId);
    // --- PAGINATION APPLIED HERE ---
    const { data, error, count: totalCount } = await assignmentsQuery
        .range(offset, offset + limit - 1) // Apply the range: Supabase range is inclusive
        // -------------------------------
        .order('created_at', { ascending: false });

    if (error) {
        console.error("Service Error [getAssignedTeams]:", error.message);
        throw new Error("Failed to retrieve judge assignments.");
    }
    
    // 3. Format the response
    const teams = (data || []).map((assignment: any) => {
        const team = assignment?.team ?? null;
        // The submission logic needs to handle Supabase array/object return structure
        const submission = team?.submission ? (Array.isArray(team.submission) ? team.submission[0] : team.submission) : null;
        const evaluation = assignment?.evaluation ? (Array.isArray(assignment.evaluation) ? assignment.evaluation[0] : assignment.evaluation) : null;

        return {
            assignmentId: assignment.id || null,
            hackathonId: assignment.hackathon_id || null,
            hackathonName: assignment.hackathon?.name || null,

            teamId: team?.id || null,
            teamName: team?.name || null,
            verificationStatus: team?.verification_status || 'unknown',
            projectCategory: team?.project_category || 'General',
            
            // Submission Details
            submissionId: submission?.id || null,
            submissionStatus: submission?.status || 'no_submission',
            submittedAt: submission?.submitted_at || null,

             // Hackathon-level submission deadline (if available)
            submissionDeadline: assignment.hackathon?.submission_deadline || null,

            
            // Judge's Evaluation Status (and possible score)
            evaluationId: evaluation?.id || null,
            evaluationStatus: evaluation?.status || 'none', // 'none', 'draft', 'submitted'
            evaluationSubmittedAt: evaluation?.submitted_at || null,
            // Compute aggregate score if detailed score fields exist (assume each component is out of 10)
            evaluationScore: (() => {
                if (!evaluation) return null;
                const s1 = Number(evaluation.score_innovation ?? NaN);
                const s2 = Number(evaluation.score_feasibility ?? NaN);
                const s3 = Number(evaluation.score_execution ?? NaN);
                const s4 = Number(evaluation.score_presentation ?? NaN);
                const parts = [s1, s2, s3, s4].filter(v => !Number.isNaN(v));
                if (parts.length === 0) return null;
                const total = parts.reduce((a, b) => a + b, 0);
                const max = parts.length * 10;
                return `${total}/${max}`;
            })(),
            
            // Consider a submission ready for evaluation if it's been finalized/submitted
            // or accepted/published by admins. Judges should evaluate when status is one of these.
            isReadyForEvaluation: ['submitted', 'accepted', 'published', 'public'].includes(String(submission?.status || '').toLowerCase())
        };
    });

    // 4. Return the paginated assignments AND the total count
    return {
        teams: teams,
        totalCount: totalCount || 0,
    };
};

/**
 * Fetches aggregated data for the Judge Dashboard.
 */
export const getJudgeDashboardSummary = async (judgeId: string, hackathonId?: string): Promise<any> => {
        // 1. Get all assignments for the judge (fetch many so dashboard has a full picture)
    const { teams: assignments } = await getAssignedTeams(judgeId, 1, 100, hackathonId);

    const userRole = 'judge';

    // We fetch all relevant announcements and include the read status via the service helper
    const relevantNotifications = await getRelevantNotifications(judgeId, userRole, hackathonId);

    // Filter to find unread notifications
    const unreadNotifications = relevantNotifications.filter((n: any) => {
        // The service returns the read_status as a nested array/object or null
        const readStatus = n.read_status?.[0]; 
        return !readStatus || readStatus.is_read === false;
    });

    const unreadCount = unreadNotifications.length;
    const latestNotification = relevantNotifications.length > 0 ? relevantNotifications[0] : null;

    const announcementsSummary = {
        unreadCount: unreadCount,
        latestTitle: latestNotification ? latestNotification.title : null,
        latestDate: latestNotification ? latestNotification.created_at : null,
    };

    const totalAssigned = assignments.length;
    let completedCount = 0;
    let pendingCount = 0;
    let readyForEvaluationCount = 0;

    assignments.forEach((assignment: any) => {
        if (assignment.evaluationStatus === 'submitted') {
            completedCount++;
        } else if (assignment.evaluationStatus === 'draft') {
            // Count drafts as pending (not fully completed)
            pendingCount++;
        }
        
        if (assignment.isReadyForEvaluation) {
            readyForEvaluationCount++;
        }
    });

    // Final Calculation: Pending is Total - Completed
    const actualPendingCount = totalAssigned - completedCount;

    
    // Build evaluation timeline for the last 7 days
    const DAYS = 7;
    const now = new Date();
    const dayBuckets: Record<string, number> = {};
    for (let i = 0; i < DAYS; i++) {
        const d = new Date(now.getTime() - (DAYS - 1 - i) * 24 * 60 * 60 * 1000);
        const key = d.toISOString().slice(0, 10);
        dayBuckets[key] = 0;
    }

    (assignments || []).forEach((a: any) => {
        if (a.evaluationStatus === 'submitted' && a.evaluationSubmittedAt) {
            const dayKey = new Date(a.evaluationSubmittedAt).toISOString().slice(0, 10);
            if (dayBuckets[dayKey] !== undefined) dayBuckets[dayKey]++;
        }
    });

    const timeline = Object.keys(dayBuckets).map((k) => ({ day: k, completed: dayBuckets[k] }));

    // Determine nearest upcoming submission deadline among assigned hackathons
    let nextDeadlineTime: string | null = null;
    let nextDeadlineEvent: string | null = null;
    const upcoming = (assignments || [])
        .map((a: any) => ({
            hackathonId: a.hackathonId,
            hackathonName: a.hackathonName,
            submissionDeadline: a.submissionDeadline || a.hackathonSubmissionDeadline || null
        }))
        .filter((x: any) => x.submissionDeadline)
        .map((x: any) => ({ ...x, ts: new Date(x.submissionDeadline).getTime() }))
        .filter((x: any) => !isNaN(x.ts) && x.ts > Date.now())
        .sort((a: any, b: any) => a.ts - b.ts);

    if (upcoming.length > 0) {
        nextDeadlineTime = new Date(upcoming[0].submissionDeadline).toISOString();
        nextDeadlineEvent = upcoming[0].hackathonName || 'Hackathon';
    }

    // Fetch score distribution for bias check
    const scoreDistribution = await getJudgeScoreDistribution(judgeId, hackathonId);

    // Also fetch judge reports for dashboard flags (non-fatal)
    let reports: any[] = [];
    try {
        reports = await getJudgeReports(judgeId, hackathonId);
    } catch (e) {
        // ignore - not critical for dashboard
    }

    return {
        totalAssigned,
        readyForEvaluationCount,
        completedCount,
        pendingCount: actualPendingCount,
        announcementsSummary,
        scoreDistribution,
        evaluationProgress: {
            completed: completedCount,
            pending: actualPendingCount,
            timeline
        },
        nextDeadlineTime,
        nextDeadlineEvent
        ,
        reports
    };
};

/**
 * Get score distribution for judge's completed evaluations (for bias checking)
 */
export const getJudgeScoreDistribution = async (judgeId: string, hackathonId?: string): Promise<any[]> => {
    let query: any = supabase
        .from('Evaluations')
        .select('score_innovation, score_feasibility, score_execution, score_presentation')
        .eq('judge_id', judgeId)
        .eq('status', 'submitted');
    
    if (hackathonId) query = query.eq('hackathon_id', hackathonId);
    
    const { data, error } = await query;
    
    if (error) {
        console.error('Error fetching score distribution:', error.message);
        return [];
    }
    
    // Calculate total score for each evaluation and group into ranges
    const distribution = [
        { range: '0-10', count: 0 },
        { range: '11-20', count: 0 },
        { range: '21-30', count: 0 },
        { range: '31-35', count: 0 },
        { range: '36-40', count: 0 },
    ];
    
    (data || []).forEach((evaluation: any) => {
        const total = (evaluation.score_innovation || 0) + 
                     (evaluation.score_feasibility || 0) + 
                     (evaluation.score_execution || 0) + 
                     (evaluation.score_presentation || 0);
        
        if (total <= 10) distribution[0].count++;
        else if (total <= 20) distribution[1].count++;
        else if (total <= 30) distribution[2].count++;
        else if (total <= 35) distribution[3].count++;
        else distribution[4].count++;
    });
    
    return distribution;
};

/**
 * Fetches the submitted project files/links for a specific team,
 * ONLY if the requesting judge is assigned to that team.
 */
export const getSubmissionForEvaluation = async (judgeId: string, teamId: string, hackathonId?: string): Promise<any> => {
    // 1. Check Judge Assignment (CRITICAL SECURITY CHECK)
    let assignmentQuery: any = supabase
        .from("JudgeAssignments")
        .select("*", { count: 'exact', head: true })
        .eq("judge_id", judgeId)
        .eq("team_id", teamId);
    if (hackathonId) assignmentQuery = assignmentQuery.eq('hackathon_id', hackathonId);
    const { count, error: assignmentError } = await assignmentQuery;

    if (assignmentError) {
        console.error("Assignment Check Error:", assignmentError.message);
        throw new Error("Database error during assignment check.");
    }
    
    // If the count is 0, the judge is not assigned to this team.
    if (count === 0) {
        // Return a custom error that the controller can map to 403
        throw new Error("Forbidden. Judge not assigned to this team.");
    }

    // 2. Fetch the Submitted Submission Data
    // Allow judges to fetch submissions that are finalized for judging.
    // This includes 'submitted' (participant finalized) as well as 'accepted' or 'published' set by admins.
    let submissionQuery: any = supabase
        .from("Submissions")
        .select(`
            id,
            title,
            description,
            status,
            submitted_at,
            repo_url,
            zip_storage_path,
            team_id,
            team:Teams (id, name, project_category)
        `)
        .eq("team_id", teamId); // fetch latest submission for the team; status check is performed in JS (case-insensitive)
    if (hackathonId) submissionQuery = submissionQuery.eq('hackathon_id', hackathonId);
    const { data: submissionData, error: submissionError } = await submissionQuery
        .order('submitted_at', { ascending: false })
        .limit(1)
        .single(); // Use single since we limit(1)

    if (submissionError || !submissionData) {
        // This is okay if the team hasn't submitted yet.
        console.warn(`Submission not found for Team ${teamId} or not submitted.`);
        return null;
    }

    // Accept a submission if its status (case-insensitive) is one of the allowed values
    const allowedStatuses = ['submitted', 'accepted', 'published', 'public'];
    const submissionStatus = String(submissionData.status || '').toLowerCase();
    if (!allowedStatuses.includes(submissionStatus)) {
        console.warn(`Submission for Team ${teamId} has status '${submissionData.status}', which is not ready for evaluation.`);
        return null;
    }

    // Normalize the response to include team fields at top-level for easier frontend consumption
    const team = submissionData.team ? (Array.isArray(submissionData.team) ? submissionData.team[0] : submissionData.team) : null;

    return {
        id: submissionData.id,
        title: submissionData.title,
        description: submissionData.description,
        repo_url: submissionData.repo_url,
        zip_storage_path: submissionData.zip_storage_path,
        submitted_at: submissionData.submitted_at,
        status: submissionData.status,
        team_id: submissionData.team_id,
        team_name: team ? team.name : null,
        project_category: team ? team.project_category : null,
        team: team,
    };
};

/**
 * Saves or updates an evaluation draft using UPSERT.
 */
export const saveEvaluationDraft = async (
    judgeId: string,
    teamId: string,
    submissionId: string,
    assignmentId: string,
    payload: any,
    hackathonId?: string
): Promise<any> => {
    // 1. Prepare data for UPSERT
    // We rely on the controller to handle assignment and validation checks.
    const evaluationData = {
        judge_id: judgeId,
        team_id: teamId,
        submission_id: submissionId,
        assignment_id: assignmentId,
        hackathon_id: hackathonId || null,
        
        // Scores (Map directly to the new database columns)
        score_innovation: payload.score_innovation,
        score_feasibility: payload.score_feasibility,
        score_execution: payload.score_execution,
        score_presentation: payload.score_presentation,
        
        comments: payload.comments,
        status: 'draft', // Always set to draft for this endpoint
        
        // These fields are only set on submit/update, not draft
        submitted_at: null, 
        is_locked_by_admin: false,
    };
    
    // 2. Perform UPSERT (Insert ON CONFLICT Update)
    const { data: evaluation, error } = await supabase
        .from("Evaluations")
        .upsert(evaluationData, { 
            onConflict: 'judge_id, team_id', // Conflict resolution key (from schema)
            ignoreDuplicates: false 
        })
        .select()
        .single();

    if (error) {
        console.error("Service Error [saveEvaluationDraft]:", error.message);
        throw new Error("Failed to save evaluation draft.");
    }

    return evaluation;
};


/**
 * Retrieves the JudgeAssignment ID for a specific judge/team combination.
 * This ID is needed for the Evaluations table.
 */
export const getAssignmentId = async (judgeId: string, teamId: string, hackathonId?: string): Promise<string | null> => {
    let assignmentIdQuery: any = supabase
        .from("JudgeAssignments")
        .select("id")
        .eq("judge_id", judgeId)
        .eq("team_id", teamId);
    if (hackathonId) assignmentIdQuery = assignmentIdQuery.eq('hackathon_id', hackathonId);
    const { data, error } = await assignmentIdQuery.maybeSingle();

    if (error) {
        console.error("Service Error [getAssignmentId]:", error.message);
        throw new Error("Failed to look up assignment ID.");
    }

    return data ? data.id : null;
};


/**
 * Retrieves a judge's evaluation record (draft or submitted) for a specific team.
 */
export const getEvaluationByTeamId = async (judgeId: string, teamId: string, hackathonId?: string): Promise<any> => {
    // We already checked assignment in previous steps, so we just fetch the record.
    let evalQuery: any = supabase
        .from("Evaluations")
        .select(`
            id, status, comments, submitted_at, is_locked_by_admin, 
            score_innovation, score_feasibility, score_execution, score_presentation
        `)
        .eq("judge_id", judgeId)
        .eq("team_id", teamId);
    if (hackathonId) evalQuery = evalQuery.eq('hackathon_id', hackathonId);
    const { data, error } = await evalQuery.maybeSingle();

    if (error) {
        console.error("Service Error [getEvaluationByTeamId]:", error.message);
        throw new Error("Failed to retrieve evaluation record.");
    }

    // Return the data or null if not found
    return data;
};

/**
 * Finalizes the evaluation record by setting status to 'submitted'.
 */
export const submitFinalEvaluation = async (
    judgeId: string, 
    teamId: string, 
    submissionId: string, // Needed to ensure we are submitting against a valid record
    payload: any
    ,
    hackathonId?: string
): Promise<any> => {
    // 1. Prepare data for update
    const submissionData = {
        // Scores (Must be present due to validateScoreRanges middleware)
        score_innovation: payload.score_innovation,
        score_feasibility: payload.score_feasibility,
        score_execution: payload.score_execution,
        score_presentation: payload.score_presentation,
        
        comments: payload.comments,
        status: 'submitted', // CRITICAL: Final status flag
        submitted_at: new Date().toISOString(),
    };
    
    // 2. Perform UPDATE based on unique key
    let submitQuery: any = supabase
        .from("Evaluations")
        .update(submissionData)
        .eq("judge_id", judgeId)
        .eq("team_id", teamId);
    if (hackathonId) submitQuery = submitQuery.eq('hackathon_id', hackathonId);
    const { data: evaluation, error } = await submitQuery
        .select()
        .maybeSingle();

    if (error) {
        console.error("Service Error [submitFinalEvaluation]:", error.message);
        throw new Error("Failed to submit final evaluation.");
    }

    // Supabase returns null when no rows matched the UPDATE; guard against that
    if (!evaluation) {
        console.warn('Service Warning [submitFinalEvaluation]: No evaluation row was updated. Attempting to insert a new evaluation record...');

        // Try to create a new evaluation record (handle case where judge didn't save a draft)
        try {
            const assignmentId = await getAssignmentId(judgeId, teamId, hackathonId);
            const insertData: any = {
                judge_id: judgeId,
                team_id: teamId,
                submission_id: submissionId || null,
                assignment_id: assignmentId || null,
                hackathon_id: hackathonId || null,
                score_innovation: payload.score_innovation,
                score_feasibility: payload.score_feasibility,
                score_execution: payload.score_execution,
                score_presentation: payload.score_presentation,
                comments: payload.comments,
                status: 'submitted',
                submitted_at: new Date().toISOString(),
            };

            const { data: insertedEval, error: insertErr } = await supabase
                .from('Evaluations')
                .insert(insertData)
                .select()
                .maybeSingle();

            if (insertErr) {
                console.error('Service Error [submitFinalEvaluation - insert fallback]:', insertErr.message);
                throw new Error('Failed to submit final evaluation (insert fallback).');
            }

            if (!insertedEval) {
                console.error('Service Error [submitFinalEvaluation - insert fallback]: no row returned after insert.');
                throw new Error('Failed to submit final evaluation: insert did not return a record.');
            }

            return insertedEval;
        } catch (insErr: any) {
            console.error('Service Error [submitFinalEvaluation - fallback]:', insErr?.message ?? insErr);
            throw new Error('Failed to submit final evaluation: ' + (insErr?.message || String(insErr)));
        }
    }

    return evaluation;
};

/**
 * Updates a submitted evaluation. Requires the judge/team record exists 
 * and is NOT locked by admin.
 */
export const updateSubmittedEvaluation = async (
    judgeId: string, 
    teamId: string, 
    payload: any
    ,
    hackathonId?: string
): Promise<any> => {
    // 1. Prepare data for update (only scores and comments are updated)
    const updateData = {
        score_innovation: payload.score_innovation,
        score_feasibility: payload.score_feasibility,
        score_execution: payload.score_execution,
        score_presentation: payload.score_presentation,
        comments: payload.comments,
        updated_at: new Date().toISOString(), // Manual update is okay, but the trigger should catch this too
    };
    
    // 2. Perform UPDATE based on unique key and ensure it's NOT locked
    let updateQuery: any = supabase
        .from("Evaluations")
        .update(updateData)
        .eq("judge_id", judgeId)
        .eq("team_id", teamId)
        .eq("is_locked_by_admin", false); // CRITICAL: Only update if not locked
    if (hackathonId) updateQuery = updateQuery.eq('hackathon_id', hackathonId);
    const { data: evaluation, error } = await updateQuery
        .select()
        .single();

    if (error) {
        console.error("Service Error [updateSubmittedEvaluation]:", error.message);
        throw new Error("Failed to update submitted evaluation.");
    }
    
    // Check if the update succeeded (it returns null if the record exists but the WHERE clause failed)
    if (!evaluation) {
         // This will be caught if the record was locked OR if the record simply didn't exist/wasn't submitted
         throw new Error("Update failed. Evaluation may be locked by an Administrator or not submitted.");
    }

    return evaluation;
};

/**
 * Lists all evaluations (drafts and submitted) created by the judge.
 */
export const getMyReviews = async (judgeId: string, hackathonId?: string): Promise<any> => {
    // 1. Fetch Evaluations, joining to get the Team name and Submission status
    let myReviewsQuery: any = supabase
        .from("Evaluations")
        .select(`
            id, status, submitted_at, updated_at, is_locked_by_admin,
            
            team:Teams (
                id, name, verification_status
            ),
            submission:Submissions!inner (
                status
            )
        `)
        .eq("judge_id", judgeId)
    if (hackathonId) myReviewsQuery = myReviewsQuery.eq('hackathon_id', hackathonId);
    const { data, error } = await myReviewsQuery.order('updated_at', { ascending: false }); // Show most recently modified first

    if (error) {
        console.error("Service Error [getMyReviews]:", error.message);
        throw new Error("Failed to retrieve judge reviews list.");
    }
    
    // 2. Format the response for a clean list view
    const reviews = (data || []).map((review: any) => {
        const team = review?.team ? (Array.isArray(review.team) ? review.team[0] : review.team) : null;
        const submission = review?.submission ? (Array.isArray(review.submission) ? review.submission[0] : review.submission) : null;

        return {
            evaluationId: review.id,
            teamId: team?.id || null,
            teamName: team?.name || null,
            evaluationStatus: review.status, // 'draft', 'submitted'
            isLocked: review.is_locked_by_admin,
            submittedAt: review.submitted_at,
            lastUpdatedAt: review.updated_at,
            submissionStatus: submission?.status || null
        };
    });

    return reviews;
};

/**
 * Get reports/flags that this judge has submitted
 */
export const getJudgeReports = async (judgeId: string, hackathonId?: string): Promise<any[]> => {
        // First, fetch raw reports (avoid relying on DB relationship names)
    const { data: reportsData, error: reportsErr } = await supabase
        .from('reports')
        .select('id, subject, message, status, created_at, submission_id, team_id, hackathon_id, reporter_id')

        .eq('reporter_id', judgeId)
        .order('created_at', { ascending: false });
    
    if (reportsErr) {
        console.error('Service Error [getJudgeReports - fetch reports]:', reportsErr.message);
        throw new Error('Failed to retrieve judge reports.');
    }

    const reports = reportsData || [];

    // Optional hackathon filter (if provided) - filter locally to avoid additional complicated joins
    const filteredReports = hackathonId ? reports.filter((r: any) => String(r.hackathon_id) === String(hackathonId)) : reports;

    // Collect submission and team ids to fetch related metadata
    const submissionIds = Array.from(new Set(filteredReports.map((r: any) => r.submission_id).filter(Boolean)));
    const teamIdsFromReports = Array.from(new Set(filteredReports.map((r: any) => r.team_id).filter(Boolean)));

    // Fetch submissions in bulk
    let submissionsById: Record<string, any> = {};
    if (submissionIds.length > 0) {
        const { data: subsData, error: subsErr } = await supabase
            .from('Submissions')
            .select('id, title, team_id')
            .in('id', submissionIds);

        if (subsErr) {
            console.error('Service Error [getJudgeReports - fetch submissions]:', subsErr.message);
            // Non-fatal: continue without submission metadata
        } else {
            (subsData || []).forEach((s: any) => { submissionsById[String(s.id)] = s; });
        }
    }

    // Gather team ids from submissions as well
    const teamIdsFromSubmissions = Object.values(submissionsById).map((s: any) => s.team_id).filter(Boolean);
    const teamIds = Array.from(new Set([...teamIdsFromReports, ...teamIdsFromSubmissions]));

    // Fetch teams in bulk
    let teamsById: Record<string, any> = {};
    if (teamIds.length > 0) {
        const { data: teamsData, error: teamsErr } = await supabase
            .from('Teams')
            .select('id, name')
            .in('id', teamIds);

        if (teamsErr) {
            console.error('Service Error [getJudgeReports - fetch teams]:', teamsErr.message);
        } else {
            (teamsData || []).forEach((t: any) => { teamsById[String(t.id)] = t; });
        }
    }

    // Compose final results
    return filteredReports.map((report: any) => {
        const sub = report.submission_id ? submissionsById[String(report.submission_id)] : null;
        const team = report.team_id ? teamsById[String(report.team_id)] : (sub ? teamsById[String(sub.team_id)] : null);

        return {
            id: report.id,
            subject: report.subject,
            message: report.message,
            status: report.status,
            createdAt: report.created_at,
            submissionId: sub?.id || null,
            submissionTitle: sub?.title || null,
            teamId: team?.id || null,
            teamName: team?.name || null
        };
    });
};

/**
 * Returns a list of hackathons (events) where the given judge has at least one assignment.
 * Includes stats: assigned teams count, completed evaluations count.
 */
export const getJudgeEvents = async (judgeId: string): Promise<any[]> => {
    // 1. Find distinct hackathon_ids from JudgeAssignments for this judge
    const { data: assignRows, error: assignErr } = await supabase
        .from('JudgeAssignments')
        .select('hackathon_id, team_id')
        .eq('judge_id', judgeId);

    if (assignErr) {
        console.error('Service Error [getJudgeEvents - assignments]:', assignErr.message);
        throw new Error('Failed to retrieve judge assignments.');
    }

    const hackathonIds = Array.from(new Set((assignRows || []).map((r: any) => r.hackathon_id).filter(Boolean)));

    if (hackathonIds.length === 0) return [];

    // 2. Fetch Hackathon details
    const { data: hackathons, error: hackErr } = await supabase
        .from('Hackathons')
        .select('id, name, slug, status, submission_deadline')
        .in('id', hackathonIds);

    if (hackErr) {
        console.error('Service Error [getJudgeEvents - hackathons]:', hackErr.message);
        throw new Error('Failed to retrieve hackathon details.');
    }

    // 3. Fetch completed evaluations count for each hackathon
    const { data: evaluations, error: evalErr } = await supabase
        .from('Evaluations')
        .select('hackathon_id, status')
        .eq('judge_id', judgeId)
        .eq('status', 'submitted')
        .in('hackathon_id', hackathonIds);

    if (evalErr) {
        console.error('Service Error [getJudgeEvents - evaluations]:', evalErr.message);
        throw new Error('Failed to retrieve evaluation stats.');
    }

    // 4. Compute stats for each hackathon
    const hackathonsWithStats = (hackathons || []).map((hackathon: any) => {
        const assignedTeamsCount = (assignRows || []).filter((a: any) => a.hackathon_id === hackathon.id).length;
        const completedEvaluationsCount = (evaluations || []).filter((e: any) => e.hackathon_id === hackathon.id).length;

        return {
            ...hackathon,
            assigned_teams_count: assignedTeamsCount,
            completed_evaluations_count: completedEvaluationsCount,
        };
    });

    return hackathonsWithStats;
};

/**
 * Invitation flow for judges
 */
export const getInvitations = async (judgeId: string): Promise<any[]> => {
    // Invitations table (JudgeInvitations) expected columns: id, judge_id, team_id, hackathon_id, status, created_at
    const { data, error } = await supabase
        .from('JudgeInvitations')
        .select(`id, team_id, hackathon_id, status, created_at, team:Teams (id, name, hackathon_id), hackathon:Hackathons (id, name)`)
        .eq('judge_id', judgeId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Service Error [getInvitations]:', error.message);
        throw new Error('Failed to retrieve invitations');
    }

    return (data || []).map((inv: any) => {
        const team = Array.isArray(inv.team) ? inv.team[0] : inv.team || null;
        const hackathon = Array.isArray(inv.hackathon) ? inv.hackathon[0] : inv.hackathon || null;
        return {
            id: inv.id,
            team_id: inv.team_id || (team && team.id) || null,
            team_name: team ? team.name : null,
            hackathon_id: inv.hackathon_id || (hackathon && hackathon.id) || null,
            hackathon_name: hackathon ? hackathon.name : null,
            status: inv.status,
            created_at: inv.created_at
        };
    });
};

export const acceptInvitation = async (invitationId: string, judgeId: string): Promise<any> => {
    // 1. Fetch invitation and verify ownership & pending status
    const { data: inviteRow, error: fetchErr } = await supabase
        .from('JudgeInvitations')
        .select('*')
        .eq('id', invitationId)
        .maybeSingle();

    if (fetchErr || !inviteRow) {
        console.error('Service Error [acceptInvitation - fetch]:', fetchErr?.message);
        throw new Error('Invitation not found');
    }

    if (String(inviteRow.judge_id) !== String(judgeId)) {
        throw new Error('Forbidden. Invitation does not belong to this judge.');
    }

    if (inviteRow.status !== 'pending') {
        throw new Error('Invitation is no longer pending.');
    }

    // 2. Insert into JudgeAssignments (create the actual assignment)
    const insertRow = {
        judge_id: judgeId,
        team_id: inviteRow.team_id,
        hackathon_id: inviteRow.hackathon_id || null
    };

    const { data: created, error: assignErr } = await supabase.from('JudgeAssignments').insert([insertRow]).select().single();
    if (assignErr) {
        console.error('Service Error [acceptInvitation - assign]:', assignErr.message);
        throw new Error('Failed to create assignment');
    }

    // 3. Update invitation status to accepted
    const { data: updated, error: updateErr } = await supabase
        .from('JudgeInvitations')
        .update({ status: 'accepted', responded_at: new Date().toISOString() })
        .eq('id', invitationId)
        .select()
        .single();

    if (updateErr) {
        console.error('Service Error [acceptInvitation - update invite]:', updateErr.message);
        // Not fatal: return created assignment info
    }

    return { assignment: created, invitation: updated || inviteRow };
};

export const rejectInvitation = async (invitationId: string, judgeId: string): Promise<any> => {
    const { data: inviteRow, error: fetchErr } = await supabase
        .from('JudgeInvitations')
        .select('*')
        .eq('id', invitationId)
        .maybeSingle();

    if (fetchErr || !inviteRow) {
        console.error('Service Error [rejectInvitation - fetch]:', fetchErr?.message);
        throw new Error('Invitation not found');
    }

    if (String(inviteRow.judge_id) !== String(judgeId)) {
        throw new Error('Forbidden. Invitation does not belong to this judge.');
    }

    if (inviteRow.status !== 'pending') {
        throw new Error('Invitation is no longer pending.');
    }

    const { data: updated, error: updateErr } = await supabase
        .from('JudgeInvitations')
        .update({ status: 'rejected', responded_at: new Date().toISOString() })
        .eq('id', invitationId)
        .select()
        .single();

    if (updateErr) {
        console.error('Service Error [rejectInvitation - update]:', updateErr.message);
        throw new Error('Failed to update invitation');
    }

    return updated;
};