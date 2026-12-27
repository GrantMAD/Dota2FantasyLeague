export interface LeagueActivityEntry {
  id: number;
  type: 'transfer' | 'captain_pick' | 'rank_change';
  createdAt: string;
  manager: string;
  gameweekNumber: number | null;
  fromRank: number | null;
  toRank: number | null;
  playersIn: string[];
  playersOut: string[];
  captain: string | null;
  viceCaptain: string | null;
}

export function isLeagueActivityEntry(value: unknown): value is LeagueActivityEntry {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const activity = value as Record<string, unknown>;
  return Number.isSafeInteger(activity.id)
    && (activity.type === 'transfer' || activity.type === 'captain_pick' || activity.type === 'rank_change')
    && typeof activity.createdAt === 'string'
    && !Number.isNaN(Date.parse(activity.createdAt))
    && typeof activity.manager === 'string'
    && (activity.gameweekNumber === null || Number.isInteger(activity.gameweekNumber))
    && (activity.fromRank === null || Number.isInteger(activity.fromRank))
    && (activity.toRank === null || Number.isInteger(activity.toRank))
    && Array.isArray(activity.playersIn)
    && activity.playersIn.every((player) => typeof player === 'string')
    && Array.isArray(activity.playersOut)
    && activity.playersOut.every((player) => typeof player === 'string')
    && (activity.captain === null || typeof activity.captain === 'string')
    && (activity.viceCaptain === null || typeof activity.viceCaptain === 'string');
}
