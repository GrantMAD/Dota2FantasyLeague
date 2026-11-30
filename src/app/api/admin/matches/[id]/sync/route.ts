import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { verifyAdminAuth, createErrorResponse } from '@/lib/auth-utils';
import { runJob } from '@/lib/jobs/scheduler';
import { logAuditAction } from '@/lib/audit-logger';
import { withApiTelemetry } from '@/lib/api-telemetry';


async function postHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminId = await verifyAdminAuth(request);

    const { id } = await params;
    const matchId = parseInt(id);

    if (isNaN(matchId)) {
      return NextResponse.json({ error: 'Invalid match ID' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();

    // Verify match exists
    const { data: match, error: matchError } = await supabase
      .from('matches')
      .select('id, status, external_match_id, detailed_stats_fetched_at')
      .eq('id', matchId)
      .single();

    if (matchError || !match) {
      return NextResponse.json({ error: 'Match not found' }, { status: 404 });
    }

    if (match.status !== 'completed') {
      return NextResponse.json(
        { error: 'Only completed matches can be re-synced' },
        { status: 400 }
      );
    }

    // Dispatch the fetch-match-details job asynchronously (fire and forget)
    // The job will pick up any matches missing detailed stats.
    // We also optimistically clear the detailed_stats_fetched_at flag so the job
    // re-processes this specific match.
    const { error: updateError } = await supabase
      .from('matches')
      .update({ detailed_stats_fetched_at: null })
      .eq('id', matchId);

    if (updateError) {
      console.warn(`Failed to clear stats flag for match ${matchId}:`, updateError.message);
    } else {
      await logAuditAction({
        tableName: 'matches',
        recordId: matchId,
        action: 'UPDATE',
        changedBy: adminId,
        oldValues: { detailed_stats_fetched_at: match.detailed_stats_fetched_at },
        newValues: { detailed_stats_fetched_at: null, queued_job: 'fetch-match-details' },
        reason: 'Admin queued a completed match for detail re-sync',
      });
    }

    // Trigger the job in background (don't await)
    runJob('fetch-match-details').catch(err =>
      console.error(`Background sync failed for match ${matchId}:`, err)
    );

    return NextResponse.json({
      success: true,
      message: `Match ${matchId} queued for re-sync. Stats will update shortly.`,
    });
  } catch (error) {
    return createErrorResponse(error as Error);
  }
}

export const POST = withApiTelemetry('POST', '/api/admin/matches/:id/sync', postHandler);
