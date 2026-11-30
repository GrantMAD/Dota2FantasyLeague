import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { createErrorResponse, verifyAdminAuth } from '@/lib/auth-utils';
import { withApiTelemetry } from '@/lib/api-telemetry';


/**
 * PATCH /api/teams/[id] - Update a professional team (admin only)
 * Accepts: { name, region, tag, slug, logo_url }
 */
async function patchHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await verifyAdminAuth(request);
    const supabase = getSupabaseServerClient();
    const { id: rawId } = await params;
    const id = parseInt(rawId, 10);

    if (isNaN(id)) {
      return NextResponse.json({ error: 'Invalid team id' }, { status: 400 });
    }

    const body = await request.json();

    // Only allow safe fields to be updated
    const allowed = ['name', 'region', 'tag', 'slug', 'logo_url'];
    const update: Record<string, unknown> = {};
    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(body, key)) {
        update[key] = body[key];
      }
    }

    if (Object.keys(update).length === 0) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('professional_teams')
      .update(update)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Failed to update team', details: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ data });
  } catch (error: unknown) {
    return createErrorResponse(error as Error);
  }
}

export const PATCH = withApiTelemetry('PATCH', '/api/teams/:id', patchHandler);
