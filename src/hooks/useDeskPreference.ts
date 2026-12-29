import { useState } from 'react';

/** Session preferences stay out of save files and work with storage disabled. */
export function useDeskPreference<T extends string>(key: string, options: readonly T[], fallback: T) {
  const storageKey = 'playground.desk.' + key;
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);
      return options.find(option => option === saved) ?? fallback;
    } catch {
      return fallback;
    }
  });
  function select(next: T) {
    setValue(next);
    try { sessionStorage.setItem(storageKey, next); } catch { /* Memory only. */ }
  }
  return [value, select] as const;
}
