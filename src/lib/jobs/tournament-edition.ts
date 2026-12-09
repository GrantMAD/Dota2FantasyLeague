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

export function buildTournamentSlug(
  source: 'stratz' | 'opendota',
  providerId: string,
  name: string,
  startDate: string | Date,
): string {
  const normalizedName = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const editionDate = new Date(startDate).toISOString().slice(0, 10);
  return `${source}-${providerId}-${normalizedName}-${editionDate}`;
}

const TIER_1_STRATZ_TIERS = new Set([
  'MAJOR',
  'INTERNATIONAL',
]);

/**
 * Returns true if a provider tournament is Tier 1 / Premier-level.
 * OpenDota tags all pro leagues as 'Professional' without tier granularity,
 * so OpenDota alone cannot create new Tier 1 tournaments.
 */
export function isTier1Tournament(
  tier: string | null | undefined,
  source: 'stratz' | 'opendota',
): boolean {
  if (source === 'opendota') return false;
  if (!tier) return false;
  return TIER_1_STRATZ_TIERS.has(tier.trim().toUpperCase());
}
