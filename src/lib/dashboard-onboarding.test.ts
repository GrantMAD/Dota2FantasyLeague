import type { SupabaseClient } from '@supabase/supabase-js';
import {
  fetchHasCompleteSeasonLineup,
  getDashboardOnboardingSteps,
  resolveDashboardHasCompleteLineup,
} from './dashboard-onboarding';

describe('getDashboardOnboardingSteps', () => {
  it('marks only milestones completed by the current dashboard data', () => {
    const steps = getDashboardOnboardingSteps({
      hasSquad: true,
      ownedPlayerCount: 6,
      hasCompleteLineup: false,
      hasLeague: true,
    });

    expect(steps.map((step) => step.complete)).toEqual([true, false, false, true]);
  });

  it('completes the full checklist when the manager has finished setup', () => {
    const steps = getDashboardOnboardingSteps({
      hasSquad: true,
      ownedPlayerCount: 8,
      hasCompleteLineup: true,
      hasLeague: true,
    });

    expect(steps.every((step) => step.complete)).toBe(true);
  });
});

describe('resolveDashboardHasCompleteLineup', () => {
  it('stays complete when the season already has a complete lineup even if the displayed gameweek is missing a starter', () => {
    expect(resolveDashboardHasCompleteLineup(4, true, true)).toBe(true);
    expect(resolveDashboardHasCompleteLineup(0, false, true)).toBe(true);
  });

  it('returns false when neither the season nor the displayed gameweek has 5 starters and a captain', () => {
    expect(resolveDashboardHasCompleteLineup(4, true, false)).toBe(false);
    expect(resolveDashboardHasCompleteLineup(5, false, false)).toBe(false);
  });

  it('falls back to the displayed gameweek counts when season flag is omitted', () => {
    expect(resolveDashboardHasCompleteLineup(5, true, undefined)).toBe(true);
    expect(resolveDashboardHasCompleteLineup(4, true, undefined)).toBe(false);
  });
});

describe('fetchHasCompleteSeasonLineup', () => {
  function mockLineupSupabase(result: { data: unknown; error: { message: string } | null }) {
    const limit = jest.fn().mockResolvedValue(result);
    const builder = {
      eq: jest.fn(),
      gt: jest.fn(),
      limit,
    };
    builder.eq.mockReturnValue(builder);
    builder.gt.mockReturnValue(builder);
    const select = jest.fn().mockReturnValue(builder);
    const from = jest.fn().mockReturnValue({ select });
    return { supabase: { from } as unknown as SupabaseClient, from, select, limit };
  }

  it('returns true when at least one complete lineup exists for the fantasy season', async () => {
    const { supabase } = mockLineupSupabase({ data: [{ id: 8 }], error: null });
    await expect(fetchHasCompleteSeasonLineup(supabase, 1)).resolves.toBe(true);
  });

  it('returns false when no complete lineup exists or query errors', async () => {
    const empty = mockLineupSupabase({ data: [], error: null });
    await expect(fetchHasCompleteSeasonLineup(empty.supabase, 1)).resolves.toBe(false);

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const errored = mockLineupSupabase({ data: null, error: { message: 'timeout' } });
    await expect(fetchHasCompleteSeasonLineup(errored.supabase, 1)).resolves.toBe(false);
    warnSpy.mockRestore();
  });
});
