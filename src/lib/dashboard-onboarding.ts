import type { SupabaseClient } from '@supabase/supabase-js';

export interface DashboardOnboardingState {
  hasSquad: boolean;
  ownedPlayerCount: number;
  hasCompleteLineup: boolean;
  hasLeague: boolean;
}

export function getDashboardOnboardingSteps(state: DashboardOnboardingState) {
  return [
    { title: 'Create your fantasy squad', href: '/squads', complete: state.hasSquad, action: 'Create squad' },
    {
      title: 'Fill your 8-player squad',
      href: '/squads',
      complete: state.ownedPlayerCount >= 8,
      action: 'Choose players',
    },
    {
      title: 'Set five starters and a captain',
      href: '/lineups',
      complete: state.hasCompleteLineup,
      action: 'Set lineup',
    },
    { title: 'Join a league', href: '/leagues', complete: state.hasLeague, action: 'Find a league' },
  ];
}

/**
 * Resolve whether the manager has completed setting five starters and a captain.
 * Prefers the season-wide flag when provided so temporary gaps in the currently
 * displayed gameweek (for example after selling or purging an inactive player)
 * do not re-trigger the first-time onboarding checklist.
 */
export function resolveDashboardHasCompleteLineup(
  displayedStarterCount: number,
  hasDisplayedCaptain: boolean,
  hasCompleteSeasonLineup?: boolean,
): boolean {
  return Boolean(hasCompleteSeasonLineup) || (displayedStarterCount === 5 && hasDisplayedCaptain);
}

/**
 * Check whether the manager has at least one lineup in the current fantasy season
 * with all five starter slots and a captain assigned.
 */
export async function fetchHasCompleteSeasonLineup(
  supabase: SupabaseClient,
  fantasySeasonId: number,
): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('fantasy_lineups')
      .select('id')
      .eq('fantasy_season_id', fantasySeasonId)
      .gt('carry_id', 0)
      .gt('mid_id', 0)
      .gt('offlane_id', 0)
      .gt('support_id', 0)
      .gt('hard_support_id', 0)
      .gt('captain_player_id', 0)
      .limit(1);

    if (error) {
      console.warn('[DashboardOnboarding] Unable to check season lineup completeness:', error.message);
      return false;
    }

    return Array.isArray(data) && data.length > 0;
  } catch (err) {
    console.warn('[DashboardOnboarding] Unexpected error checking season lineup completeness:', err);
    return false;
  }
}
