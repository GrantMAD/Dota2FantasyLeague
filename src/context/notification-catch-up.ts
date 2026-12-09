import type { HeaderNotification } from '@/components/header-types';

export type NotificationCatchUpEntry =
  | { kind: 'notification'; notification: HeaderNotification }
  | { kind: 'remaining' }
  | { kind: 'summary'; unreadCount: number };

export const MAX_NOTIFICATION_CATCH_UP_TOASTS = 5;
export const MAX_VISIBLE_NOTIFICATION_TOASTS = 3;
export const MAX_MOBILE_VISIBLE_NOTIFICATION_TOASTS = 1;

export function getMaxVisibleNotificationToasts(isMobile: boolean): number {
  return isMobile
    ? MAX_MOBILE_VISIBLE_NOTIFICATION_TOASTS
    : MAX_VISIBLE_NOTIFICATION_TOASTS;
}

export function buildMobileNotificationCatchUpQueue(unreadCount: number): NotificationCatchUpEntry[] {
  return unreadCount > 0 ? [{ kind: 'summary', unreadCount }] : [];
}

export function shouldStartNotificationCatchUp(
  userId: string | null,
  catchUpStartedForUserId: string | null,
): boolean {
  return userId !== null && userId !== catchUpStartedForUserId;
}

export function canScheduleNotificationToast(
  dashboardReady: boolean,
  hasQueuedToasts: boolean,
  timerActive: boolean,
): boolean {
  return dashboardReady && hasQueuedToasts && !timerActive;
}

export function getNotificationToastsToEvict<T>(
  visibleToasts: T[],
  maxVisible = MAX_VISIBLE_NOTIFICATION_TOASTS,
): T[] {
  const overflow = Math.max(0, visibleToasts.length + 1 - maxVisible);
  return visibleToasts.slice(0, overflow);
}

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
