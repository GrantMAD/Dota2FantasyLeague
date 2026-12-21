import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/db/supabase-server';
import { createErrorResponse, verifyAdminAuth } from '@/lib/auth-utils';
import { logAuditAction } from '@/lib/audit-logger';
import { withApiTelemetry } from '@/lib/api-telemetry';

interface GameweekInput {
  gameweek_number: number;
  start_date: string;
  end_date: string;
  deadline: string;
  is_international_break?: boolean;
}

function normalizeTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim().length === 0) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

async function postHandler(request: NextRequest) {
  try {
    const adminId = await verifyAdminAuth(request);
    const body: unknown = await request.json();

    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const { season_id, gameweeks } = body as {
      season_id?: unknown;
      gameweeks?: unknown;
    };

    const seasonId = Number(season_id);
    if (!Number.isInteger(seasonId) || seasonId <= 0) {
      return NextResponse.json({ error: 'A valid season_id is required.' }, { status: 400 });
    }

    if (!Array.isArray(gameweeks) || gameweeks.length === 0) {
      return NextResponse.json({ error: 'At least one gameweek is required.' }, { status: 400 });
    }

    if (gameweeks.length > 100) {
      return NextResponse.json({ error: 'Cannot create more than 100 gameweeks at once.' }, { status: 400 });
    }

    const seenNumbers = new Set<number>();
    const rowsToInsert: Array<{
      season_id: number;
      gameweek_number: number;
      start_date: string;
      end_date: string;
      deadline: string;
      status: 'upcoming';
      is_international_break: boolean;
    }> = [];

    for (let i = 0; i < gameweeks.length; i++) {
      const gw = gameweeks[i] as Partial<GameweekInput> | null;
      if (!gw || typeof gw !== 'object') {
        return NextResponse.json({ error: `Gameweek entry #${i + 1} is invalid.` }, { status: 400 });
      }

      const gwNumber = Number(gw.gameweek_number);
      if (!Number.isInteger(gwNumber) || gwNumber <= 0) {
        return NextResponse.json(
          { error: `Gameweek #${i + 1} must have a positive integer gameweek_number.` },
          { status: 400 },
        );
      }
      if (seenNumbers.has(gwNumber)) {
        return NextResponse.json(
          { error: `Duplicate gameweek number ${gwNumber} in request.` },
          { status: 400 },
        );
      }
      seenNumbers.add(gwNumber);

      const startDate = normalizeTimestamp(gw.start_date);
      const endDate = normalizeTimestamp(gw.end_date);
      const deadline = normalizeTimestamp(gw.deadline ?? gw.start_date);

      if (!startDate || !endDate || !deadline) {
        return NextResponse.json(
          { error: `GW${gwNumber} has an invalid start_date, end_date, or deadline.` },
          { status: 400 },
        );
      }
      if (new Date(endDate).getTime() < new Date(startDate).getTime()) {
        return NextResponse.json(
          { error: `GW${gwNumber} end_date must be on or after start_date.` },
          { status: 400 },
        );
      }

      rowsToInsert.push({
        season_id: seasonId,
        gameweek_number: gwNumber,
        start_date: startDate,
        end_date: endDate,
        deadline,
        status: 'upcoming',
        is_international_break: Boolean(gw.is_international_break),
      });
    }

    const supabase = getSupabaseServerClient();
    const { data: season, error: seasonError } = await supabase
      .from('seasons')
      .select('id')
      .eq('id', seasonId)
      .maybeSingle();

    if (seasonError) {
      return NextResponse.json(
        { error: 'Failed to verify season.', details: seasonError.message },
        { status: 500 },
      );
    }
    if (!season) {
      return NextResponse.json({ error: 'Season not found.' }, { status: 404 });
    }

    const { data, error } = await supabase
      .from('gameweeks')
      .insert(rowsToInsert)
      .select('id, season_id, gameweek_number, start_date, end_date, deadline, status, is_international_break');

    if (error) {
      const status = error.code === '23505' ? 409 : 500;
      return NextResponse.json(
        { error: status === 409 ? 'One or more gameweek numbers already exist for this season.' : 'Failed to create gameweeks.', details: error.message },
        { status },
      );
    }

    await logAuditAction({
      tableName: 'gameweeks',
      recordId: seasonId,
      action: 'INSERT',
      changedBy: adminId,
      newValues: { count: rowsToInsert.length, gameweek_numbers: rowsToInsert.map((r) => r.gameweek_number) },
      reason: 'Admin created gameweeks for season',
    });

    return NextResponse.json({ success: true, data: data ?? [] }, { status: 201 });
  } catch (error) {
    return createErrorResponse(error as Error);
  }
}

export const POST = withApiTelemetry('POST', '/api/admin/gameweeks', postHandler);
