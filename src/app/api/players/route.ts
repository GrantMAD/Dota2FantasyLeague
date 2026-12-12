import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { createErrorResponse, verifyAdminAuth } from '@/lib/auth-utils';
import { withApiTelemetry } from '@/lib/api-telemetry';
import { getPlayersCatalogData, PlayersCatalogError } from '@/lib/players-catalog';
import {
  ADMIN_PLAYER_ROLES,
  buildAdminPlayerSlug,
  resolveAdminPlayerTeamId,
} from '@/lib/admin-player-mutations';

/**
 * GET /api/players - Fetch all professional players
 * Query params:
 *   - season_id: Filter by season (optional)
 *   - team_id: Filter by team (optional)
 *   - role: Filter by role (optional)
 *   - limit: Limit results (default: 100)
 *   - offset: Pagination offset (default: 0)
 */
async function getHandler(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const cacheHeaders = { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=30' };

  try {
    const response = await getPlayersCatalogData(getSupabaseServerClient(), searchParams);
    return NextResponse.json(response, { headers: cacheHeaders });
  } catch (error) {
    if (error instanceof PlayersCatalogError) {
      return NextResponse.json(
        { error: error.responseMessage, details: error.details },
        { status: 500 },
      );
    }
    return NextResponse.json(
      { error: 'Internal server error', details: String(error) },
      { status: 500 }
    );
  }
}

/**
 * POST /api/players - Create a new professional player (admin only)
 */
async function postHandler(request: NextRequest) {
  try {
    await verifyAdminAuth(request);
    const body: unknown = await request.json();
    const allowedFields = [
      'name',
      'slug',
      'in_game_name',
      'team_id',
      'primary_role',
      'secondary_roles',
      'profile_image_url',
      'country',
      'data_provider_id',
      'availability_status',
      'last_synced_at',
      'current_price',
      'team_name',
    ];
    if (
      typeof body !== 'object' ||
      body === null ||
      Array.isArray(body) ||
      Object.keys(body).some((field) => !allowedFields.includes(field))
    ) {
      return NextResponse.json({ error: 'Invalid player fields.' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    const mutation = { ...(body as Record<string, unknown>) };
    const teamName = mutation.team_name;
    delete mutation.team_name;

    if (typeof teamName === 'string') {
      try {
        mutation.team_id = await resolveAdminPlayerTeamId(supabase, teamName);
      } catch (error: unknown) {
        return NextResponse.json(
          { error: error instanceof Error ? error.message : 'Unable to resolve team.' },
          { status: 400 },
        );
      }
    }

    if (typeof mutation.name !== 'string' || !mutation.name.trim()) {
      return NextResponse.json({ error: 'Player name is required.' }, { status: 400 });
    }
    mutation.name = mutation.name.trim();
    if (typeof mutation.in_game_name === 'string') {
      mutation.in_game_name = mutation.in_game_name.trim();
    }
    if (
      typeof mutation.primary_role === 'string'
      && !ADMIN_PLAYER_ROLES.includes(mutation.primary_role as (typeof ADMIN_PLAYER_ROLES)[number])
    ) {
      return NextResponse.json({ error: 'Invalid player role.' }, { status: 400 });
    }
    if (
      typeof mutation.current_price === 'number'
      && (!Number.isFinite(mutation.current_price) || mutation.current_price < 0)
    ) {
      return NextResponse.json({ error: 'Player price must be zero or greater.' }, { status: 400 });
    }

    if (typeof mutation.name === 'string' && typeof mutation.slug !== 'string') {
      mutation.slug = buildAdminPlayerSlug(mutation.name);
    }

    const { data, error } = await supabase
      .from('professional_players')
      .insert([mutation])
      .select();
    
    if (error) {
      return NextResponse.json(
        { error: 'Failed to create player', details: error.message },
        { status: 500 }
      );
    }
    
    return NextResponse.json({ data }, { status: 201 });
  } catch (error: unknown) {
    return createErrorResponse(error as Error);
  }
}

export const GET = withApiTelemetry('GET', '/api/players', getHandler);
export const POST = withApiTelemetry('POST', '/api/players', postHandler);
