import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ToastProvider, type Toast } from './ToastContext';
import { ToastItem } from './ToastItem';
import {
  formatToastRelativeTime,
  getToastAriaRole,
  getToastVisualConfig,
  resolveToastCategoryKey,
} from './toast-theme';

describe('toast-theme', () => {
  it('maps notification types to distinct domain categories without amber overrides', () => {
    expect(resolveToastCategoryKey('info', 'live_squad_match')).toBe('live');
    expect(resolveToastCategoryKey('info', 'gameweek_deadline')).toBe('deadline');
    expect(resolveToastCategoryKey('info', 'price_change')).toBe('market');
    expect(resolveToastCategoryKey('info', 'player_unavailable')).toBe('squad');
    expect(resolveToastCategoryKey('info', 'fantasy_points_calculated')).toBe('scoring');
    expect(resolveToastCategoryKey('info', 'match_finished')).toBe('match');
    expect(resolveToastCategoryKey('info', 'league_activity')).toBe('league');
    expect(resolveToastCategoryKey('info', 'issue_report_status')).toBe('support');
    expect(resolveToastCategoryKey('info', 'digest')).toBe('digest');
    expect(resolveToastCategoryKey('success')).toBe('success');
  });

  it('provides light/dark theme classes and avoids globals amber overrides', () => {
    const categories = [
      'live_squad_match',
      'gameweek_deadline',
      'price_change',
      'player_unavailable',
      'fantasy_points_calculated',
      'league_activity',
      'digest',
    ];

    for (const notificationType of categories) {
      const config = getToastVisualConfig('info', notificationType);
      expect(config.badgeLabel).toBeTruthy();
      expect(config.iconTileClass).toContain('dark:');
      expect(config.badgeClass).toContain('dark:');
      expect(config.accentBarClass).not.toContain('amber');
      expect(config.iconClass).not.toContain('amber');
    }
  });

  it('assigns assertive alert role only to errors and urgent categories', () => {
    expect(getToastAriaRole('error', 'error')).toBe('alert');
    expect(getToastAriaRole('info', 'live')).toBe('alert');
    expect(getToastAriaRole('info', 'deadline')).toBe('alert');
    expect(getToastAriaRole('info', 'squad')).toBe('alert');
    expect(getToastAriaRole('success', 'success')).toBe('status');
    expect(getToastAriaRole('info', 'market')).toBe('status');
  });

  it('formats relative notification timestamps safely', () => {
    const now = new Date('2026-12-04T12:00:00.000Z').getTime();
    expect(formatToastRelativeTime(undefined, now)).toBeNull();
    expect(formatToastRelativeTime('invalid-date', now)).toBeNull();
    expect(formatToastRelativeTime('2026-12-04T11:59:45.000Z', now)).toBe('Just now');
    expect(formatToastRelativeTime('2026-12-04T11:55:00.000Z', now)).toBe('5m ago');
    expect(formatToastRelativeTime('2026-12-04T09:00:00.000Z', now)).toBe('3h ago');
    expect(formatToastRelativeTime('2026-12-02T12:00:00.000Z', now)).toBe('2d ago');
  });

  it('renders notification toast markup with category pill, actions, and paused progress state', () => {
    const sampleToast: Toast = {
      id: 'toast-1',
      type: 'info',
      title: 'Team Spirit vs Liquid is live',
      message: 'Two of your starters are currently playing.',
      duration: 7000,
      notificationType: 'live_squad_match',
      timestamp: new Date(Date.now() - 120_000).toISOString(),
      action: { label: 'Open', onClick: () => {} },
      secondaryAction: { label: 'Mark read', onClick: () => {} },
    };

    const markup = renderToStaticMarkup(
      React.createElement(
        ToastProvider,
        null,
        React.createElement(ToastItem, { toast: sampleToast, isExiting: false, isPaused: true }),
      ),
    );

    expect(markup).toContain('role="alert"');
    expect(markup).toContain('bg-[var(--surface-raised)]/95');
    expect(markup).toContain('Live');
    expect(markup).toContain('Team Spirit vs Liquid is live');
    expect(markup).toContain('Open');
    expect(markup).toContain('Mark read');
    expect(markup).toContain('line-clamp-1');
    expect(markup).toContain('line-clamp-2 break-words');
    expect(markup).toContain('hidden items-center');
    expect(markup).toContain('sm:inline-flex');
    expect(markup).toContain('animation-play-state:paused');
  });
});
