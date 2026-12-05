const BENCH_SLOT_COLUMNS = ['bench_1_id', 'bench_2_id', 'bench_3_id'] as const;

function parsePositiveId(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Collects unique non-starter player IDs from a lineup's bench slots plus any
 * active squad members not assigned to a starting slot.
 */
export function getBenchAndReserveIds(
  lineupRow: Record<string, unknown> | null,
  starterIds: number[],
  squadPlayerIds: number[],
): number[] {
  const starterSet = new Set(starterIds);
  const benchSlotIds = lineupRow
    ? BENCH_SLOT_COLUMNS
        .map((column) => parsePositiveId(lineupRow[column]))
        .filter((id): id is number => id !== null && !starterSet.has(id))
    : [];
  const reserveIds = squadPlayerIds.filter((id) => !starterSet.has(id));
  return Array.from(new Set([...benchSlotIds, ...reserveIds]));
}

/**
 * Resolves unique professional team IDs for the given bench/reserve player IDs.
 */
export function resolveBenchTeamIds(
  benchPlayerIds: number[],
  playerMap: ReadonlyMap<number, { team_id?: number | null }>,
): number[] {
  const teamIds = new Set<number>();
  for (const playerId of benchPlayerIds) {
    const teamId = playerMap.get(playerId)?.team_id;
    if (typeof teamId === 'number' && Number.isInteger(teamId) && teamId > 0) {
      teamIds.add(teamId);
    }
  }
  return Array.from(teamIds);
}
