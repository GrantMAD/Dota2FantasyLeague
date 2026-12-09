import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

describe('DashboardLiveMatches', () => {
  it('renders full tournament and team names with theme-aware card colors', async () => {
    (globalThis as typeof globalThis & { React: typeof React }).React = React;
    const { DashboardLiveMatches } = await import('./DashboardLiveMatches');
    const tournamentName = 'The International Championship Qualifier';
    const radiantName = 'Very Long Radiant Esports Team Name';
    const direName = 'Another Extremely Long Dire Team Name';
    const markup = renderToStaticMarkup(React.createElement(DashboardLiveMatches, {
      matches: [{
        id: 177,
        status: 'live',
        scheduled_at: '2026-11-16T15:00:00.000Z',
        duration_seconds: 900,
        radiant_team_id: 1,
        dire_team_id: 2,
        winner_team_id: null,
        radiant_team: { id: 1, name: radiantName },
        dire_team: { id: 2, name: direName },
        tournaments: { id: 3, name: tournamentName, slug: 'international-qualifier' },
      }],
    }));

    expect(markup).toContain(tournamentName);
    expect(markup).toContain(radiantName);
    expect(markup).toContain(direName);
    expect(markup).toContain('overflow-wrap:anywhere');
    expect(markup).toContain('grid-cols-1 gap-3.5 md:grid-cols-2');
    expect(markup).toContain('from-rose-500 via-orange-500 to-amber-500');
    expect(markup).toContain('var(--surface-raised)');
    expect(markup).toContain('var(--text-primary)');
    expect(markup).toContain('Live Box Score');
    expect(markup).toContain('flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between');
    expect(markup).toContain('mt-0.5 text-xs sm:mt-0');
    expect(markup).toContain('self-end items-center gap-1.5');
    expect(markup).toContain('sm:self-auto');
  });

  it('shows Bench Players Playing when only bench players match a live fixture, and + Bench Players when starters also play', async () => {
    (globalThis as typeof globalThis & { React: typeof React }).React = React;
    const { DashboardLiveMatches } = await import('./DashboardLiveMatches');
    const sampleMatch = {
      id: 178,
      status: 'live',
      scheduled_at: '2026-12-05T15:00:00.000Z',
      duration_seconds: 900,
      radiant_team_id: 2,
      dire_team_id: 50,
      winner_team_id: null,
      radiant_team: { id: 2, name: 'Team Yandex' },
      dire_team: { id: 50, name: 'Natus Vincere' },
      tournaments: { id: 3, name: 'Blast Slam', slug: 'blast-slam' },
    };

    const benchOnlyMarkup = renderToStaticMarkup(React.createElement(DashboardLiveMatches, {
      matches: [sampleMatch],
      userSquadTeamIds: [1, 24],
      userBenchTeamIds: [2],
    }));
    expect(benchOnlyMarkup).toContain('Bench Players Playing');
    expect(benchOnlyMarkup).not.toContain('Fantasy Starters Playing');

    const startersAndBenchMarkup = renderToStaticMarkup(React.createElement(DashboardLiveMatches, {
      matches: [sampleMatch],
      userSquadTeamIds: [50],
      userBenchTeamIds: [2],
    }));
    expect(startersAndBenchMarkup).toContain('Fantasy Starters Playing');
    expect(startersAndBenchMarkup).toContain('+ Bench Players');
  });
});
