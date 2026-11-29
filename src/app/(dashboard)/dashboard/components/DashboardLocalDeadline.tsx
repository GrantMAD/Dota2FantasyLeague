'use client';

import { useClientTimeZone } from '@/hooks/useClientTimeZone';

interface DashboardLocalDeadlineProps {
  deadline: string;
}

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
  const timeZone = useClientTimeZone();

  return <>{formatDeadline(deadline, timeZone)}</>;
}
