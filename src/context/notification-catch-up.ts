import type { HeaderNotification } from '@/components/header-types';

export type NotificationCatchUpEntry =
  | { kind: 'notification'; notification: HeaderNotification }
  | { kind: 'remaining' };

export const MAX_NOTIFICATION_CATCH_UP_TOASTS = 5;

export function buildNotificationCatchUpQueue(
  notifications: HeaderNotification[],
  unreadCount: number,
  maxToasts = MAX_NOTIFICATION_CATCH_UP_TOASTS,
): NotificationCatchUpEntry[] {
  const unreadNotifications = notifications
    .filter((notification) => !notification.is_read)
    .slice()
    .sort((left, right) => {
      const byCreatedAt = new Date(left.created_at).getTime() - new Date(right.created_at).getTime();
      return byCreatedAt || left.id - right.id;
    });
  const totalUnread = Math.max(unreadCount, unreadNotifications.length);

  if (totalUnread <= maxToasts) {
    return unreadNotifications.map((notification) => ({ kind: 'notification', notification }));
  }

  const individualToastCount = Math.max(0, maxToasts - 1);
  const entries: NotificationCatchUpEntry[] = unreadNotifications
    .slice(0, individualToastCount)
    .map((notification) => ({ kind: 'notification', notification }));
  if (totalUnread > entries.length) entries.push({ kind: 'remaining' });
  return entries;
}
