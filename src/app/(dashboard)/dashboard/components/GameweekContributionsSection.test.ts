import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { GameweekPointsBreakdown, PlayerPointCategories } from '@/lib/dashboard-points';
import {
  calculateSharePercentage,
  GameweekContributionsSection,
  getBestGameweek,
  getNonZeroCategories,
  hasTripleCaptainContributor,
} from './GameweekContributionsSection';

const makeCategories = (overrides: Partial<PlayerPointCategories> = {}): PlayerPointCategories => ({
  combat: 0,
  economy: 0,
  objective: 0,
  teamfight: 0,
  win: 0,
  series: 0,
  performance: 0,
  consistency: 0,
  penalty: 0,
  ...overrides,
});

const sampleGameweeks: GameweekPointsBreakdown[] = [
  {
    gameweekId: 8,
    gameweekNumber: 8,
    points: 95.5,
    benchBoost: false,
    categories: makeCategories({ combat: 45, economy: 30, win: 20.5 }),
    contributors: [
      {
        playerId: 101,
        name: 'Yatoro',
        role: 'Carry',
        basePoints: 25,
        points: 50,
        multiplier: 2,
        isCaptain: true,
        isViceCaptain: false,
        isAutoSub: false,
        categories: makeCategories({ combat: 30, economy: 20 }),
      },
      {
        playerId: 102,
        name: 'Miposhka',
        role: 'Hard Support',
        basePoints: 45.5,
        points: 45.5,
        multiplier: 1,
        isCaptain: false,
        isViceCaptain: false,
        isAutoSub: true,
        categories: makeCategories({ combat: 15, economy: 10, win: 20.5 }),
      },
    ],
  },
  {
    gameweekId: 7,
    gameweekNumber: 7,
    points: 140,
    benchBoost: true,
    categories: makeCategories({ combat: 80, objective: 60 }),
    contributors: [
      {
        playerId: 101,
        name: 'Yatoro',
        role: 'Carry',
        basePoints: 30,
        points: 90,
        multiplier: 3,
        isCaptain: true,
        isViceCaptain: false,
        isAutoSub: false,
        categories: makeCategories({ combat: 60, objective: 30 }),
      },
    ],
  },
];

describe('GameweekContributionsSection helpers', () => {
  it('identifies the highest scoring gameweek and triple-captain usage', () => {
    expect(getBestGameweek(sampleGameweeks)?.gameweekNumber).toBe(7);
    expect(getBestGameweek([])).toBeNull();
    expect(hasTripleCaptainContributor(sampleGameweeks[0])).toBe(false);
    expect(hasTripleCaptainContributor(sampleGameweeks[1])).toBe(true);
  });

  it('filters zero categories and computes safe percentage shares', () => {
    const nonZero = getNonZeroCategories(makeCategories({ combat: 12.5, penalty: -2 }));
    expect(nonZero.map((c) => [c.key, c.value])).toEqual([
      ['combat', 12.5],
      ['penalty', -2],
    ]);
    expect(calculateSharePercentage(50, 200)).toBe(25);
    expect(calculateSharePercentage(50, 0)).toBe(0);
    expect(calculateSharePercentage(-5, 100)).toBe(0);
  });
});

describe('GameweekContributionsSection rendering', () => {
  beforeAll(() => {
    (globalThis as typeof globalThis & { React: typeof React }).React = React;
  });

  it('renders an empty state when no gameweek lineups exist', () => {
    const markup = renderToStaticMarkup(
      React.createElement(GameweekContributionsSection, {
        gameweeks: [],
        totalPoints: 0,
        currentGameweekId: null,
      }),
    );

    expect(markup).toContain('No saved gameweek lineups are available yet.');
  });

  it('renders the horizontal gameweek selector, current week spotlight, share metrics, and player drill-down', () => {
    const markup = renderToStaticMarkup(
      React.createElement(GameweekContributionsSection, {
        gameweeks: sampleGameweeks,
        totalPoints: 235.5,
        currentGameweekId: 8,
        initialExpandedPlayerKeys: ['8-101'],
      }),
    );

    expect(markup).toContain('role="tablist"');
    expect(markup).toContain('grid-cols-2 gap-2 sm:grid-cols-4');
    expect(markup).toContain('Best: GW 7');
    expect(markup).toContain('Current');
    expect(markup).toContain('2 scoring players · 41% of season total');
    expect(markup).toContain('Yatoro');
    expect(markup).toContain('Captain 2×');
    expect(markup).toContain('25.00 × 2');
    expect(markup).toContain('Auto-sub');
    expect(markup).toContain('48% of week');
    // 1x player hides redundant base pts summary while showing expanded category drill-down for 8-101
    expect(markup).toContain('Multiplier applied:');
    expect(markup).toContain('+30.00');
    expect(markup).toContain('+20.00');
  });

  it('displays Triple Captain and Bench Boost badges when applicable', () => {
    const markup = renderToStaticMarkup(
      React.createElement(GameweekContributionsSection, {
        gameweeks: [sampleGameweeks[1]],
        totalPoints: 140,
        currentGameweekId: 7,
      }),
    );

    expect(markup).toContain('Bench Boost');
    expect(markup).toContain('Triple Captain');
    // Single-gameweek view should not show Best GW badge
    expect(markup).not.toContain('Best GW');
  });
});
