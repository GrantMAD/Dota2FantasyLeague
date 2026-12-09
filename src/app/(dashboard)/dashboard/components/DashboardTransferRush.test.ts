jest.mock('@/lib/db/supabase-server', () => ({
  getSupabaseServerClient: jest.fn(),
  getSupabaseClient: jest.fn(),
}));

jest.mock('@/lib/fetch-with-auth', () => ({
  fetchWithAuth: jest.fn(),
}));

import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { TransferRushData } from '@/types/fantasy';
import {
  formatCountdown,
  getMobileActivityPulseMessage,
  getRushBadgeMeta,
} from './DashboardTransferRush';
import { DashboardTransferRush } from './DashboardTransferRush';

const transferRushData: TransferRushData = {
  gameweek: {
    id: 8,
    gameweekNumber: 8,
    deadline: '2026-12-10T12:00:00.000Z',
    status: 'active',
    isLocked: false,
    secondsRemaining: 3 * 86400,
  },
  windowMinutes: 60,
  totalTransfersInWindow: 0,
  transfersPerMinute: 0,
  topTransferredIn: [],
  topTransferredOut: [],
  activityPulses: [],
  isRushActive: false,
};

describe('DashboardTransferRush helpers', () => {
  it('shortens the quiet-window pulse only on mobile', () => {
    expect(getMobileActivityPulseMessage(
      'Quiet market window. Beat the deadline rush before lock!',
    )).toBe('Quiet market window.');
    expect(getMobileActivityPulseMessage(
      'Transfer rush active: 2 transfers/min across all leagues.',
    )).toBe('Transfer rush active: 2 transfers/min across all leagues.');
  });

  it('places the status badge below the heading on mobile and inline at larger sizes', () => {
    (globalThis as typeof globalThis & { React: typeof React }).React = React;
    const markup = renderToStaticMarkup(
      React.createElement(DashboardTransferRush, { initialData: transferRushData }),
    );

    expect(markup).toContain('flex flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:gap-2');
    expect(markup).toContain('mt-1 text-xs sm:mt-0');
    expect(markup).toContain('flex items-start gap-3 sm:items-center');
    expect(markup).toContain('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:mt-0 sm:h-10 sm:w-10 sm:rounded-xl');
    expect(markup).toContain('h-4 w-4 sm:h-5 sm:w-5');
    expect(markup).toContain('Transfer Deadline Rush');
    expect(markup).toContain('Market Open');
  });

  it('uses a full-width mobile deadline panel and concise mobile market pulse text', () => {
    (globalThis as typeof globalThis & { React: typeof React }).React = React;
    const markup = renderToStaticMarkup(
      React.createElement(DashboardTransferRush, {
        initialData: {
          ...transferRushData,
          totalTransfersInWindow: 12,
          activityPulses: [{
            id: 'calm-window',
            type: 'milestone',
            message: 'Quiet market window. Beat the deadline rush before lock!',
            timestamp: '2026-12-09T10:00:00.000Z',
          }],
        },
      }),
    );

    expect(markup).toContain('flex w-full items-center justify-between gap-3 rounded-xl px-4 py-2 sm:w-auto sm:justify-start');
    expect(markup).toContain('Market Pulse: ');
    expect(markup).toContain('Quiet market window.');
    expect(markup).toContain('Beat the deadline rush before lock!');
    expect(markup).toContain('class="sm:hidden"');
    expect(markup).toContain('class="hidden sm:inline"');
    expect(markup).toContain('class="ml-auto shrink-0 px-2 py-0.5 text-[11px] font-medium"');
    expect(markup).toContain('12 moves / hr');
  });

  describe('formatCountdown', () => {
    it('formats days, hours, and minutes when remaining time is greater than 24 hours', () => {
      const remainingSeconds = 2 * 86400 + 4 * 3600 + 30 * 60; // 2d 4h 30m
      expect(formatCountdown(remainingSeconds)).toBe('2d 4h 30m');
    });

    it('formats HH:MM:SS when remaining time is under 24 hours', () => {
      const remainingSeconds = 3600 + 15 * 60 + 42; // 01:15:42
      expect(formatCountdown(remainingSeconds)).toBe('01:15:42');
    });

    it('returns 00:00:00 when remaining time is zero or negative', () => {
      expect(formatCountdown(0)).toBe('00:00:00');
      expect(formatCountdown(-10)).toBe('00:00:00');
    });
  });

  describe('getRushBadgeMeta', () => {
    it('returns Lineups Locked styling when isLocked is true', () => {
      const meta = getRushBadgeMeta(true, false, false);
      expect(meta.label).toBe('Lineups Locked');
      expect(meta.badgeStyle).toContain('rose');
    });

    it('returns Rush Active badge when rush is active and lineups are not locked', () => {
      const meta = getRushBadgeMeta(false, true, true);
      expect(meta.label).toBe('Rush Active');
      expect(meta.badgeStyle).toContain('amber');
    });

    it('returns Deadline Today when approaching under 24 hours', () => {
      const meta = getRushBadgeMeta(false, false, true);
      expect(meta.label).toBe('Deadline Today');
      expect(meta.badgeStyle).toContain('sky');
    });

    it('returns Market Open when deadline is far away', () => {
      const meta = getRushBadgeMeta(false, false, false);
      expect(meta.label).toBe('Market Open');
      expect(meta.badgeStyle).toContain('emerald');
    });
  });
});
