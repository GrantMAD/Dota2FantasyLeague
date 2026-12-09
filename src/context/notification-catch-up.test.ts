import {
  buildMobileNotificationCatchUpQueue,
  buildNotificationCatchUpQueue,
  canScheduleNotificationToast,
  getMaxVisibleNotificationToasts,
  getNotificationToastsToEvict,
  shouldStartNotificationCatchUp,
} from './notification-catch-up';
import type { HeaderNotification } from '@/components/header-types';

function notification(id: number, createdAt: string, isRead = false): HeaderNotification {
  return {
    id,
    type: 'deadline',
    title: `Notification ${id}`,
    message: `Message ${id}`,
    is_read: isRead,
    created_at: createdAt,
  };
}

describe('buildNotificationCatchUpQueue', () => {
  it('uses one count-based summary for mobile catch-up notifications', () => {
    expect(buildMobileNotificationCatchUpQueue(4)).toEqual([
      { kind: 'summary', unreadCount: 4 },
    ]);
    expect(buildMobileNotificationCatchUpQueue(0)).toEqual([]);
  });

  it('orders unread notifications oldest first and omits read notifications', () => {
    const queue = buildNotificationCatchUpQueue([
      notification(3, '2026-10-03T00:00:00.000Z'),
      notification(2, '2026-10-02T00:00:00.000Z', true),
      notification(1, '2026-10-01T00:00:00.000Z'),
    ], 2);

    expect(queue).toEqual([
      { kind: 'notification', notification: notification(1, '2026-10-01T00:00:00.000Z') },
      { kind: 'notification', notification: notification(3, '2026-10-03T00:00:00.000Z') },
    ]);
  });

  describe('shouldStartNotificationCatchUp', () => {
    it('starts once for each signed-in account and does not restart for repeated auth events', () => {
      expect(shouldStartNotificationCatchUp('user-1', null)).toBe(true);
      expect(shouldStartNotificationCatchUp('user-1', 'user-1')).toBe(false);
      expect(shouldStartNotificationCatchUp('user-2', 'user-1')).toBe(true);
      expect(shouldStartNotificationCatchUp(null, null)).toBe(false);
    });
  });

  describe('canScheduleNotificationToast', () => {
    it('holds queued notifications until the dashboard is ready', () => {
      expect(canScheduleNotificationToast(false, true, false)).toBe(false);
      expect(canScheduleNotificationToast(true, true, false)).toBe(true);
    });

    it('does not schedule when the queue is empty or a toast timer is active', () => {
      expect(canScheduleNotificationToast(true, false, false)).toBe(false);
      expect(canScheduleNotificationToast(true, true, true)).toBe(false);
    });
  });

  describe('getNotificationToastsToEvict', () => {
    it('keeps three visible and evicts the oldest before appending a fourth', () => {
      expect(getNotificationToastsToEvict(['first', 'second'])).toEqual([]);
      expect(getNotificationToastsToEvict(['first', 'second', 'third'])).toEqual(['first']);
    });

    it('limits mobile to one visible toast while preserving the desktop limit', () => {
      expect(getMaxVisibleNotificationToasts(true)).toBe(1);
      expect(getMaxVisibleNotificationToasts(false)).toBe(3);
      expect(getNotificationToastsToEvict(['first'], getMaxVisibleNotificationToasts(true)))
        .toEqual(['first']);
    });
  });

  it('uses the final toast for a view-remaining summary when backlog exceeds the cap', () => {
    const queue = buildNotificationCatchUpQueue(
      Array.from({ length: 5 }, (_, index) =>
        notification(index + 1, `2026-10-0${index + 1}T00:00:00.000Z`)),
      8,
    );

    expect(queue).toHaveLength(5);
    expect(queue.slice(0, 4).map((entry) => entry.kind)).toEqual([
      'notification',
      'notification',
      'notification',
      'notification',
    ]);
    expect(queue[4]).toEqual({ kind: 'remaining' });
  });

  it('counts fetched unread records when the server count is stale or lower', () => {
    const queue = buildNotificationCatchUpQueue(
      Array.from({ length: 7 }, (_, index) =>
        notification(index + 1, `2026-10-0${index + 1}T00:00:00.000Z`)),
      2,
    );

    expect(queue).toHaveLength(5);
    expect(queue[4]).toEqual({ kind: 'remaining' });
  });

  it('uses notification IDs to order entries with identical timestamps', () => {
    const queue = buildNotificationCatchUpQueue([
      notification(8, '2026-10-01T00:00:00.000Z'),
      notification(4, '2026-10-01T00:00:00.000Z'),
    ], 2);

    expect(queue.map((entry) => entry.kind === 'notification' ? entry.notification.id : null))
      .toEqual([4, 8]);
  });
});
