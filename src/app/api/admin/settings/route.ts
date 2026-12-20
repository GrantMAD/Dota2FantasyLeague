import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { verifyAdminAuth, createErrorResponse } from '@/lib/auth-utils';
import { logAuditAction } from '@/lib/audit-logger';
import { withApiTelemetry } from '@/lib/api-telemetry';
import { deliverPushNotifications, type PushNotificationCandidate } from '@/lib/push-notifications';


interface AdminGameweekRow {
  id: number;
  season_id: number;
  gameweek_number: number;
  start_date: string;
  end_date: string;
  deadline: string;
  status: string;
  is_international_break: boolean;
}

/**
 * GET /api/admin/settings
 * Returns active season + upcoming gameweeks for admin management.
 */
async function getHandler(request: NextRequest) {
  try {
    await verifyAdminAuth(request);
    const supabase = getSupabaseServerClient();

    // Fetch all seasons ordered most recent first
    const { data: seasons, error: seasonsError } = await supabase
      .from('seasons')
      .select('*')
      .order('start_date', { ascending: false });

    if (seasonsError) {
      return NextResponse.json({ error: 'Failed to fetch seasons', details: seasonsError.message }, { status: 500 });
    }

    // Fetch upcoming/active gameweeks for deadline overrides
    const { data: gameweeks, error: gameweeksError } = await supabase
      .from('gameweeks')
      .select('id, season_id, gameweek_number, start_date, end_date, deadline, status, is_international_break')
      .in('status', ['upcoming', 'active'])
      .order('gameweek_number', { ascending: true });

    if (gameweeksError) {
      return NextResponse.json({ error: 'Failed to fetch gameweeks', details: gameweeksError.message }, { status: 500 });
    }

    const normalizedGameweeks = ((gameweeks ?? []) as AdminGameweekRow[]).map((gw) => ({
      ...gw,
      deadline_date: gw.deadline,
      is_international_break: !!gw.is_international_break,
    }));

    return NextResponse.json({ seasons: seasons || [], gameweeks: normalizedGameweeks });
  } catch (error) {
    return createErrorResponse(error as Error);
  }
}

/**
 * PUT /api/admin/settings
 * Updates season settings or a gameweek deadline / status.
 * Body: 
 * - season: { type: 'season', id: number, status?: string, starting_budget?: number, max_players_per_team?: number, squad_size?: number, starters_required?: number, bench_size?: number }
 * - gameweek: { type: 'gameweek', id: number, deadline_date?: string, is_international_break?: boolean }
 */
async function putHandler(request: NextRequest) {
  try {
    const adminId = await verifyAdminAuth(request);
    const supabase = getSupabaseServerClient();
    const body = await request.json();
    const { type, id, status, deadline_date, is_international_break, ...extraFields } = body;

    if (!type || !id) {
      return NextResponse.json({ error: 'Missing required fields: type, id' }, { status: 400 });
    }

    if (type === 'season') {
      const updates: Record<string, unknown> = {};

      if (status !== undefined) {
        const validStatuses = ['planning', 'active', 'ended', 'archived'];
        if (!validStatuses.includes(status)) {
          return NextResponse.json({ error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` }, { status: 400 });
        }
        updates.status = status;
      }

      if (extraFields.starting_budget !== undefined) {
        updates.starting_budget = Number(extraFields.starting_budget);
      }
      if (extraFields.max_players_per_team !== undefined) {
        updates.max_players_per_team = Number(extraFields.max_players_per_team);
      }
      if (extraFields.squad_size !== undefined) {
        updates.squad_size = Number(extraFields.squad_size);
      }
      if (extraFields.starters_required !== undefined) {
        updates.starters_required = Number(extraFields.starters_required);
      }
      if (extraFields.bench_size !== undefined) {
        updates.bench_size = Number(extraFields.bench_size);
      }

      if (Object.keys(updates).length === 0) {
        return NextResponse.json({ error: 'No valid update fields provided for season' }, { status: 400 });
      }

      const auditFields = ['status', 'starting_budget', 'max_players_per_team', 'squad_size', 'starters_required', 'bench_size'];
      const changedFields = auditFields.filter((field) => updates[field] !== undefined);
      const { data: oldData, error: oldDataError } = await supabase
        .from('seasons')
        .select(auditFields.join(', '))
        .eq('id', id)
        .maybeSingle();
      if (oldDataError || !oldData) {
        return NextResponse.json({ error: 'Failed to load season before update' }, { status: oldDataError ? 500 : 404 });
      }
      const oldValues = Object.fromEntries(changedFields.map((field) => [field, (oldData as unknown as Record<string, unknown>)[field]]));

      updates.updated_at = new Date().toISOString();

      const { data, error } = await supabase
        .from('seasons')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (error) {
        return NextResponse.json({ error: 'Failed to update season', details: error.message }, { status: 500 });
      }

      await logAuditAction({
        tableName: 'seasons',
        recordId: data.id,
        action: 'UPDATE',
        changedBy: adminId,
        oldValues,
        newValues: Object.fromEntries(changedFields.map((field) => [field, (data as unknown as Record<string, unknown>)[field]])),
        reason: 'Admin updated season settings',
      });

      // Notify enrolled managers when a season transitions to 'ended'
      let notificationsSent = 0;
      if (oldValues.status !== 'ended' && data.status === 'ended') {
        try {
          const { data: enrollments, error: enrollError } = await supabase
            .from('fantasy_seasons')
            .select('user_id')
            .eq('season_id', data.id);

          if (!enrollError && Array.isArray(enrollments) && enrollments.length > 0) {
            const userIds = [...new Set(
              enrollments
                .map((row) => (row as { user_id: string | null }).user_id)
                .filter((uid): uid is string => Boolean(uid)),
            )];

            if (userIds.length > 0) {
              const title = `${data.name || 'Season'} has ended`;
              const message = 'Final results are in! Check out your Season Recap to see your highlights. A new season is coming soon.';
              const metadata = {
                season_id: data.id,
                season_name: data.name ?? null,
                href: '/season-recap',
              };

              const rowsToInsert = userIds.map((userId) => ({
                user_id: userId,
                type: 'season_ended',
                title,
                message,
                metadata,
              }));

              const { error: notifyError } = await supabase
                .from('user_notifications')
                .insert(rowsToInsert);

              if (notifyError) {
                console.error('[AdminSettings] Failed to insert season_ended notifications:', notifyError);
              } else {
                notificationsSent = rowsToInsert.length;
                const pushCandidates: PushNotificationCandidate[] = userIds.map((userId) => ({
                  userId,
                  type: 'season_ended',
                  title,
                  body: message,
                  metadata,
                }));
                await deliverPushNotifications(supabase, pushCandidates);
              }
            }
          }
        } catch (notifyErr) {
          console.error('[AdminSettings] Error sending season_ended notifications:', notifyErr);
        }
      }

      return NextResponse.json({ success: true, data, notificationsSent });
    }

    if (type === 'gameweek') {
      const updates: Record<string, unknown> = {};

      if (deadline_date !== undefined) {
        updates.deadline = deadline_date;
      }
      if (is_international_break !== undefined) {
        updates.is_international_break = Boolean(is_international_break);
      }

      if (Object.keys(updates).length === 0) {
        return NextResponse.json({ error: 'No valid update fields provided for gameweek' }, { status: 400 });
      }

      const auditFields = ['deadline', 'is_international_break'];
      const changedFields = auditFields.filter((field) => updates[field] !== undefined);
      const { data: oldData, error: oldDataError } = await supabase
        .from('gameweeks')
        .select(auditFields.join(', '))
        .eq('id', id)
        .maybeSingle();
      if (oldDataError || !oldData) {
        return NextResponse.json({ error: 'Failed to load gameweek before update' }, { status: oldDataError ? 500 : 404 });
      }
      const oldValues = Object.fromEntries(changedFields.map((field) => [field, (oldData as unknown as Record<string, unknown>)[field]]));

      updates.updated_at = new Date().toISOString();

      const { data, error } = await supabase
        .from('gameweeks')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (error) {
        return NextResponse.json({ error: 'Failed to update gameweek', details: error.message }, { status: 500 });
      }

      await logAuditAction({
        tableName: 'gameweeks',
        recordId: data.id,
        action: 'UPDATE',
        changedBy: adminId,
        oldValues,
        newValues: Object.fromEntries(changedFields.map((field) => [field, (data as unknown as Record<string, unknown>)[field]])),
        reason: 'Admin updated gameweek settings',
      });

      return NextResponse.json({ success: true, data });
    }

    return NextResponse.json({ error: 'Invalid type. Must be "season" or "gameweek"' }, { status: 400 });
  } catch (error) {
    return createErrorResponse(error as Error);
  }
}

export const GET = withApiTelemetry('GET', '/api/admin/settings', getHandler);
export const PUT = withApiTelemetry('PUT', '/api/admin/settings', putHandler);
