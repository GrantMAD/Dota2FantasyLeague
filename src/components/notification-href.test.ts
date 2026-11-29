import { notificationHref } from './notification-href';
import type { HeaderNotification } from './header-types';

function notification(type: string, metadata: Record<string, unknown> | null = null): HeaderNotification {
  return {
    id: 1,
    type,
    title: 'Test',
    message: 'Test notification',
    is_read: false,
    created_at: '2026-11-29T12:00:00Z',
    metadata,
  };
}

describe('notificationHref', () => {
  it('routes league notifications with a deep link', () => {
    expect(notificationHref(notification('league_activity', { league_id: 9 })))
      .toBe('/leagues?leagueId=9');
  });

  it('routes match lifecycle notifications to match details', () => {
    expect(notificationHref(notification('match_finished', { match_id: 42 })))
      .toBe('/matches/42');
  });

  it('routes player and deadline notifications to their destinations', () => {
    expect(notificationHref(notification('player_unavailable', { player_id: 280 })))
      .toBe('/players/280');
    expect(notificationHref(notification('lineup_deadline')))
      .toBe('/lineups');
  });

  it('falls back to the notification center', () => {
    expect(notificationHref(notification('unknown_type'))).toBe('/notifications');
  });
});
