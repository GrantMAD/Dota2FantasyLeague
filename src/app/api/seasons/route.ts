import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { createErrorResponse, verifyAdminAuth } from '@/lib/auth-utils';
import { withApiTelemetry } from '@/lib/api-telemetry';


/**
 * GET /api/seasons - Fetch all seasons
 * Query params:
 *   - status: Filter by status (planning, active, ended, archived)
 *   - limit: Limit results (default: 50)
 *   - offset: Pagination offset (default: 0)
 */
async function getHandler(request: NextRequest) {
  try {
    const supabase = getSupabaseServerClient();
    const searchParams = request.nextUrl.searchParams;
    
    const status = searchParams.get('status');
    const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 1000);
    const offset = parseInt(searchParams.get('offset') || '0');
    
    let query = supabase
      .from('seasons')
      .select('*')
      .order('start_date', { ascending: false })
      .range(offset, offset + limit - 1);
    
    if (status) {
      query = query.eq('status', status);
    }
    
    const { data, error } = await query;
    
    if (error) {
      return NextResponse.json(
        { error: 'Failed to fetch seasons', details: error.message },
        { status: 500 }
      );
    }
    
    return NextResponse.json({ data, count: data?.length || 0 });
  } catch (error) {
    return NextResponse.json(
      { error: 'Internal server error', details: String(error) },
      { status: 500 }
    );
  }
}

/**
 * POST /api/seasons - Create a new season (admin only)
 */
async function postHandler(request: NextRequest) {
  try {
    await verifyAdminAuth(request);
    const body: unknown = await request.json();
    const allowedFields = [
      'name',
      'slug',
      'status',
      'start_date',
      'end_date',
      'starting_budget',
      'max_players_per_team',
      'squad_size',
      'starters_required',
      'bench_size',
    ];
    if (
      typeof body !== 'object' ||
      body === null ||
      Array.isArray(body) ||
      Object.keys(body).some((field) => !allowedFields.includes(field))
    ) {
      return NextResponse.json({ error: 'Invalid season fields.' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    const { data, error } = await supabase
      .from('seasons')
      .insert([{ ...(body as Record<string, unknown>), name: typeof (body as Record<string, unknown>).name === 'string' ? ((body as Record<string, unknown>).name as string).trim() : (body as Record<string, unknown>).name, slug: typeof (body as Record<string, unknown>).slug === 'string' && ((body as Record<string, unknown>).slug as string).trim().length > 0 ? ((body as Record<string, unknown>).slug as string).trim().toLowerCase() : String((body as Record<string, unknown>).name ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') }])
      .select();
    
    if (error) {
      return NextResponse.json(
        { error: 'Failed to create season', details: error.message },
        { status: 500 }
      );
    }
    
    return NextResponse.json({ data }, { status: 201 });
  } catch (error: unknown) {
    return createErrorResponse(error as Error);
  }
}

export const GET = withApiTelemetry('GET', '/api/seasons', getHandler);
export const POST = withApiTelemetry('POST', '/api/seasons', postHandler);
