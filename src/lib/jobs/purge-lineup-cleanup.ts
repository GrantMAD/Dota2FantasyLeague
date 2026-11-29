export const PURGE_LINEUP_SLOT_COLUMNS = [
  'carry_id',
  'mid_id',
  'offlane_id',
  'support_id',
  'hard_support_id',
  'bench_1_id',
  'bench_2_id',
  'bench_3_id',
  'captain_player_id',
  'vice_captain_player_id',
] as const;

export interface PurgeLineupRow {
  id: number;
  locked: boolean;
  gameweek_id?: number | null;
  [column: string]: unknown;
}

export interface PurgeGameweekWindow {
  id: number;
  status: string | null;
  deadline: string | null;
}

/**
 * Returns true only when a lineup is still unlocked and its gameweek deadline
 * has not yet passed, so inactive-player cleanup does not mutate active or
 * historical Starting Five lineups after lock.
 */
export function isLineupEditableForPurgeCleanup(
  lineup: Pick<PurgeLineupRow, 'locked'>,
  gameweek: Pick<PurgeGameweekWindow, 'status' | 'deadline'> | undefined,
  nowMs = Date.now(),
): boolean {
  if (lineup.locked) return false;
  if (gameweek?.status === 'closed' || gameweek?.status === 'locked') return false;
  if (gameweek?.deadline) {
    const deadlineMs = Date.parse(gameweek.deadline);
    if (Number.isFinite(deadlineMs) && deadlineMs <= nowMs) {
      return false;
    }
  }
  return true;
}

/**
 * Compute the column-nulling patch for a single fantasy_lineups row during purge.
 * Preserved players (those with historical match performances) are only cleared
 * from pre-deadline editable lineups; players being hard-deleted in Step 4 are
 * cleared from any unlocked lineup so foreign-key deletion succeeds cleanly.
 */
export function buildPurgeLineupSlotPatch(
  lineup: PurgeLineupRow,
  gameweek: Pick<PurgeGameweekWindow, 'status' | 'deadline'> | undefined,
  candidateIds: ReadonlySet<number>,
  safeToDeleteIds: ReadonlySet<number>,
  nowMs = Date.now(),
): Record<string, null> | null {
  if (lineup.locked) return null;

  const idsToClear = isLineupEditableForPurgeCleanup(lineup, gameweek, nowMs)
    ? candidateIds
    : safeToDeleteIds;

  if (idsToClear.size === 0) return null;

  const patch: Record<string, null> = {};
  for (const col of PURGE_LINEUP_SLOT_COLUMNS) {
    const slotPlayerId = lineup[col];
    if (typeof slotPlayerId === 'number' && idsToClear.has(slotPlayerId)) {
      patch[col] = null;
    }
  }

  return Object.keys(patch).length > 0 ? patch : null;
}
