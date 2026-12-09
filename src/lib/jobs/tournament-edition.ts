const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const TOURNAMENT_EDITION_GAP_DAYS = 21;

/**
 * Returns true when an incoming tournament/edition starts more than `gapDays`
 * after an existing tournament's end date, indicating a separate edition
 * reusing the same provider league ID.
 */
export function isSeparateTournamentEdition(
  existingEndDate: string | Date | null | undefined,
  incomingStartDate: string | Date,
  gapDays = TOURNAMENT_EDITION_GAP_DAYS,
): boolean {
  if (!existingEndDate) return false;
  const endMs = new Date(existingEndDate).getTime();
  const startMs = new Date(incomingStartDate).getTime();
  if (!Number.isFinite(endMs) || !Number.isFinite(startMs)) return false;
  return startMs - endMs > gapDays * MS_PER_DAY;
}
