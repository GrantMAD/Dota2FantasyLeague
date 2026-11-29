import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LandingStats } from './LandingStats';

describe('LandingStats hydration', () => {
  it('formats large counts consistently with en-US grouping during SSR', () => {
    (globalThis as typeof globalThis & { React: typeof React }).React = React;
    const markup = renderToStaticMarkup(
      React.createElement(LandingStats, { playerCount: 4600, teamCount: 1200 }),
    );

    expect(markup).toContain('4,600+');
    expect(markup).toContain('1,200');
  });
});
