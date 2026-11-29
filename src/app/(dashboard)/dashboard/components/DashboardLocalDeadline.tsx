'use client';

import { useSyncExternalStore } from 'react';

interface DashboardLocalDeadlineProps {
  deadline: string;
}

const subscribeToNoChanges = () => () => undefined;

function formatDeadline(deadline: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone,
  }).format(new Date(deadline));
}

export function DashboardLocalDeadline({ deadline }: DashboardLocalDeadlineProps) {
  const displayedDeadline = useSyncExternalStore(
    subscribeToNoChanges,
    () => {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      return formatDeadline(deadline, timeZone);
    },
    () => formatDeadline(deadline, 'UTC'),
  );

  return <>{displayedDeadline}</>;
}
