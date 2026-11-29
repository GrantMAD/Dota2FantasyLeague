'use client';

import { useSyncExternalStore } from 'react';

const subscribeToNoChanges = () => () => undefined;

/**
 * Return `'UTC'` during SSR and initial hydration, then resolve to the user's
 * browser IANA timezone on the client so localized date/time formatting never
 * causes a React hydration mismatch.
 */
export function useClientTimeZone(): string {
  return useSyncExternalStore(
    subscribeToNoChanges,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    () => 'UTC',
  );
}
