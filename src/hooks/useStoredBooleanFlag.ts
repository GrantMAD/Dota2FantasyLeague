'use client';

import { useCallback, useSyncExternalStore } from 'react';

const BOOLEAN_FLAG_EVENT = 'fantasy:stored-boolean-flag-change';

function readStoredBooleanFlag(storageKey: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(storageKey) === 'true';
  } catch {
    return false;
  }
}

/**
 * Subscribe to a boolean flag persisted in localStorage while keeping SSR and
 * initial client hydration deterministic (`false`) to prevent hydration errors.
 */
export function useStoredBooleanFlag(storageKey: string): [boolean, (next: boolean | ((current: boolean) => boolean)) => void] {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (typeof window === 'undefined') return () => undefined;

      const handleCustomChange = (event: Event) => {
        const detailKey = (event as CustomEvent<{ key?: string }>).detail?.key;
        if (!detailKey || detailKey === storageKey) {
          onStoreChange();
        }
      };

      const handleStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === storageKey) {
          onStoreChange();
        }
      };

      window.addEventListener(BOOLEAN_FLAG_EVENT, handleCustomChange);
      window.addEventListener('storage', handleStorage);
      return () => {
        window.removeEventListener(BOOLEAN_FLAG_EVENT, handleCustomChange);
        window.removeEventListener('storage', handleStorage);
      };
    },
    [storageKey],
  );

  const value = useSyncExternalStore(
    subscribe,
    () => readStoredBooleanFlag(storageKey),
    () => false,
  );

  const setValue = useCallback(
    (nextOrUpdater: boolean | ((current: boolean) => boolean)) => {
      const current = readStoredBooleanFlag(storageKey);
      const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(current) : nextOrUpdater;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(storageKey, String(next));
        } catch {
          // Ignore storage access errors
        }
        window.dispatchEvent(new CustomEvent(BOOLEAN_FLAG_EVENT, { detail: { key: storageKey } }));
      }
    },
    [storageKey],
  );

  return [value, setValue];
}
