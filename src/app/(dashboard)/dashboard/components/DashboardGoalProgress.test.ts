jest.mock('@/lib/db/supabase-server', () => ({
  getSupabaseServerClient: jest.fn(),
  getSupabaseClient: jest.fn(),
}));

jest.mock('@/lib/fetch-with-auth', () => ({
  fetchWithAuth: jest.fn(),
}));

import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ToastProvider } from '@/components/Toast';
import { DashboardGoalProgress } from './DashboardGoalProgress';

describe('DashboardGoalProgress', () => {
  it('keeps large point targets and their pts unit together on mobile', () => {
    (globalThis as typeof globalThis & { React: typeof React }).React = React;
    const markup = renderToStaticMarkup(
      React.createElement(
        ToastProvider,
        null,
        React.createElement(DashboardGoalProgress, {
          initialTargetPoints: 30_000,
          totalPoints: 12_345.6,
          globalRank: null,
        }),
      ),
    );

    expect(markup).toContain('mb-2 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between');
    expect(markup).toContain('flex items-baseline gap-1.5 whitespace-nowrap');
    expect(markup).toContain('/ 30000.0 pts');
  });
});
