import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { createErrorResponse, verifyAdminAuth } from '@/lib/auth-utils';
import { withApiTelemetry } from '@/lib/api-telemetry';


interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/gameweeks/[id]/flags
 * Returns all double/blank team flags for a specific gameweek.
 * Used by the frontend to warn users which teams have special gameweek status.
 */
async function getHandler(request: NextRequest, context: RouteContext) {
  try {
    const params = await context.params;
    const gameweekId = parseInt(params.id, 10);
    if (isNaN(gameweekId)) {
      return NextResponse.json({ error: 'Invalid gameweek ID.' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
      const { data, error } = await supabase
        .from('gameweek_team_flags')
      .select(`
        id,
        flag,
        team_id,
        professional_teams (
          id,
          name,
          tag
        )
      `)
      .eq('gameweek_id', gameweekId);

    if (error) {
      return NextResponse.json(
        { error: 'Failed to fetch gameweek flags.', details: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ gameweekId, flags: data ?? [] });
  } catch {
    return NextResponse.json({ error: 'An unexpected error occurred.' }, { status: 500 });
  }
}

/**
 * POST /api/gameweeks/[id]/flags
 * Admin only. Adds a double or blank flag for a team in a gameweek.
 * Body: { teamId: number, flag: 'double' | 'blank' }
 */
async function postHandler(request: NextRequest, context: RouteContext) {
  try {
    await verifyAdminAuth(request);

    const params = await context.params;
    const gameweekId = parseInt(params.id, 10);
    if (isNaN(gameweekId)) {
      return NextResponse.json({ error: 'Invalid gameweek ID.' }, { status: 400 });
    }

    const body = await request.json();
    const { teamId, flag } = body;

    if (!teamId || typeof teamId !== 'number') {
      return NextResponse.json({ error: 'Invalid or missing teamId.' }, { status: 400 });
    }

    if (!flag || !['double', 'blank'].includes(flag)) {
      return NextResponse.json(
        { error: 'flag must be either "double" or "blank".' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();
      const { data, error } = await supabase
        .from('gameweek_team_flags')
      .upsert(
        { gameweek_id: gameweekId, team_id: teamId, flag },
        { onConflict: 'gameweek_id,team_id' }
      )
      .select()
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Failed to set gameweek flag.', details: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ message: 'Flag set successfully.', flag: data });
  } catch (error: unknown) {
    return createErrorResponse(error as Error);
  }
}

/**
 * DELETE /api/gameweeks/[id]/flags
 * Admin only. Removes a double or blank flag for a team in a gameweek.
 * Body: { teamId: number }
 */
async function deleteHandler(request: NextRequest, context: RouteContext) {
  try {
    await verifyAdminAuth(request);

    const params = await context.params;
    const gameweekId = parseInt(params.id, 10);
    if (isNaN(gameweekId)) {
      return NextResponse.json({ error: 'Invalid gameweek ID.' }, { status: 400 });
    }

    const body = await request.json();
    const { teamId } = body;

    if (!teamId || typeof teamId !== 'number') {
      return NextResponse.json({ error: 'Invalid or missing teamId.' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
      const { error } = await supabase
        .from('gameweek_team_flags')
      .delete()
      .eq('gameweek_id', gameweekId)
      .eq('team_id', teamId);

    if (error) {
      return NextResponse.json(
        { error: 'Failed to remove gameweek flag.', details: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ message: 'Flag removed successfully.' });
  } catch (error: unknown) {
    return createErrorResponse(error as Error);
  }
}

export const GET = withApiTelemetry('GET', '/api/gameweeks/:id/flags', getHandler);
export const POST = withApiTelemetry('POST', '/api/gameweeks/:id/flags', postHandler);
export const DELETE = withApiTelemetry('DELETE', '/api/gameweeks/:id/flags', deleteHandler);
