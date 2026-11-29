import {
  buildPurgeLineupSlotPatch,
  isLineupEditableForPurgeCleanup,
} from '../purge-lineup-cleanup';

describe('purge-lineup-cleanup', () => {
  const nowMs = Date.parse('2026-11-29T04:01:00.000Z');
  const candidateIds = new Set([476, 999]);
  const safeToDeleteIds = new Set([999]);

  it('treats locked, closed, and past-deadline gameweek lineups as non-editable', () => {
    expect(isLineupEditableForPurgeCleanup({ locked: true }, { status: 'upcoming', deadline: '2026-11-30T00:00:00Z' }, nowMs)).toBe(false);
    expect(isLineupEditableForPurgeCleanup({ locked: false }, { status: 'closed', deadline: '2026-11-30T00:00:00Z' }, nowMs)).toBe(false);
    expect(isLineupEditableForPurgeCleanup({ locked: false }, { status: 'active', deadline: '2026-11-23T00:00:00Z' }, nowMs)).toBe(false);
    expect(isLineupEditableForPurgeCleanup({ locked: false }, { status: 'upcoming', deadline: '2026-11-30T00:00:00Z' }, nowMs)).toBe(true);
  });

  it('preserves historical/inactive players with performances in past-deadline active lineups', () => {
    const activeGw7Lineup = {
      id: 7,
      locked: false,
      gameweek_id: 7,
      carry_id: 280,
      mid_id: 73,
      offlane_id: 476,
      support_id: 1,
      hard_support_id: 42,
      bench_1_id: 178,
      bench_2_id: 333,
      bench_3_id: 341,
      captain_player_id: 280,
      vice_captain_player_id: 73,
    };

    const patch = buildPurgeLineupSlotPatch(
      activeGw7Lineup,
      { status: 'active', deadline: '2026-11-23T00:00:00Z' },
      candidateIds,
      safeToDeleteIds,
      nowMs,
    );

    expect(patch).toBeNull();
  });

  it('clears purged players from future pre-deadline editable lineups', () => {
    const upcomingGw8Lineup = {
      id: 8,
      locked: false,
      gameweek_id: 8,
      carry_id: 280,
      mid_id: 73,
      offlane_id: 476,
      support_id: 333,
      hard_support_id: 1,
      bench_1_id: 178,
      bench_2_id: null,
      bench_3_id: 42,
      captain_player_id: 476,
      vice_captain_player_id: 280,
    };

    const patch = buildPurgeLineupSlotPatch(
      upcomingGw8Lineup,
      { status: 'upcoming', deadline: '2026-11-30T00:00:00Z' },
      candidateIds,
      safeToDeleteIds,
      nowMs,
    );

    expect(patch).toEqual({
      offlane_id: null,
      captain_player_id: null,
    });
  });

  it('still clears safe-to-delete players from unlocked lineups to prevent foreign-key deletion failures', () => {
    const closedLineupWithUnreferencedPlayer = {
      id: 6,
      locked: false,
      gameweek_id: 6,
      carry_id: 280,
      mid_id: 999,
      offlane_id: 476,
      support_id: 333,
      hard_support_id: 1,
      bench_1_id: null,
      bench_2_id: null,
      bench_3_id: null,
      captain_player_id: 280,
      vice_captain_player_id: 73,
    };

    const patch = buildPurgeLineupSlotPatch(
      closedLineupWithUnreferencedPlayer,
      { status: 'closed', deadline: '2026-11-16T00:00:00Z' },
      candidateIds,
      safeToDeleteIds,
      nowMs,
    );

    expect(patch).toEqual({ mid_id: null });
  });
});
