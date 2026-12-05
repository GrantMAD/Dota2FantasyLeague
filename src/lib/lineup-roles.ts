export const LINEUP_STARTER_SLOTS = ['carry', 'mid', 'offlane', 'support', 'hard_support'] as const;
export const LINEUP_SLOTS = [...LINEUP_STARTER_SLOTS, 'bench_1', 'bench_2', 'bench_3'] as const;

export type LineupSlot = (typeof LINEUP_SLOTS)[number];
export type LineupStarterSlot = (typeof LINEUP_STARTER_SLOTS)[number];

const REQUIRED_ROLE_BY_STARTER_SLOT: Partial<Record<LineupStarterSlot, string>> = {
  carry: 'carry',
  mid: 'mid',
  offlane: 'offlane',
};

export function normalizeLineupRole(role: string | null | undefined): string {
  return (role ?? '').trim().toLowerCase().replaceAll(' ', '_');
}

export function isLineupStarterSlot(slot: string): slot is LineupStarterSlot {
  return (LINEUP_STARTER_SLOTS as readonly string[]).includes(slot);
}

/**
 * Checks whether a player's primary role can be placed in a lineup slot.
 * Support and Hard Support slots accept Support and Hard Support players interchangeably;
 * bench slots accept any role.
 */
export function isPlayerRoleCompatibleWithSlot(
  primaryRole: string | null | undefined,
  slot: string,
): boolean {
  if (!isLineupStarterSlot(slot)) return true;
  const normalized = normalizeLineupRole(primaryRole);
  if (slot === 'support' || slot === 'hard_support') {
    return normalized === 'support' || normalized === 'hard_support';
  }
  return REQUIRED_ROLE_BY_STARTER_SLOT[slot] === normalized;
}

export function formatLineupSlotName(slot: string): string {
  return slot.replaceAll('_', ' ');
}
