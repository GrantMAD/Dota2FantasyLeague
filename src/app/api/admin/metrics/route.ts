import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { verifyAdminAuth, createErrorResponse } from '@/lib/auth-utils';
import { withApiTelemetry } from '@/lib/api-telemetry';


/**
 * GET /api/admin/metrics
 * Returns real platform KPI counts directly from database tables.
 */
async function getHandler(request: NextRequest) {
  try {
    await verifyAdminAuth(request);
    const supabase = getSupabaseServerClient();

    // Query live table counts, active season, and active gameweek in parallel
    const [
      usersResult,
      teamsResult,
      leaguesResult,
      activeSeasonResult,
      activeGameweekResult,
      lastJobResult,
      conflictsResult,
      failedJobsResult,
    ] = await Promise.all([
      supabase.from('users').select('*', { count: 'exact', head: true }),
      supabase.from('fantasy_squads').select('*', { count: 'exact', head: true }),
      supabase.from('leagues').select('*', { count: 'exact', head: true }),
      supabase.from('seasons').select('id, name, status').eq('status', 'active').maybeSingle(),
      supabase.from('gameweeks')
        .select('id, gameweek_number, status')
        .eq('status', 'active')
        .order('gameweek_number', { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabase.from('job_execution_log')
        .select('started_at')
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from('data_conflicts')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'unresolved'),
      supabase.from('job_execution_log')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'failed'),
    ]);

    const activeUsers = usersResult.count ?? 0;
    const totalFantasyTeams = teamsResult.count ?? 0;
    const activeLeagues = leaguesResult.count ?? 0;
    const currentSeason = activeSeasonResult.data?.name ?? 'No Active Season';
    const activeGameweek = activeGameweekResult.data
      ? `Gameweek ${activeGameweekResult.data.gameweek_number} active`
      : 'No active gameweek';
    const lastSyncTime = lastJobResult.data?.started_at
      ? new Date(lastJobResult.data.started_at).toLocaleString()
      : 'Never';
    const dataConflicts = conflictsResult.count ?? 0;
    const failedJobs = failedJobsResult.count ?? 0;

    return NextResponse.json({
      success: true,
      metrics: {
        activeUsers,
        totalFantasyTeams,
        activeLeagues,
        currentSeason,
        activeGameweek,
        lastSyncTime,
        dataConflicts,
        lowQualityRecords: 0,
        failedJobs,
      },
    });
  } catch (error) {
    return createErrorResponse(error as Error);
  }
}

export const GET = withApiTelemetry('GET', '/api/admin/metrics', getHandler);
