/* `useLocalStorage`
 *
 * Features:
 *  - JSON Serializing
 *  - Also value will be updated everywhere, when value updated (via `storage` event)
 */

import { startTransition, useCallback, useSyncExternalStore } from "react";

const cache = new Map<string, { raw: string | null; value: unknown }>();
const hydratedKeys = new Set<string>();

function readValue<T>(key: string, defaultValue: T): T {
  const raw = window.localStorage.getItem(key);
  const cached = cache.get(key);

  if (cached && cached.raw === raw) {
    return cached.value as T;
  }

  let value = defaultValue;
  if (raw !== null) {
    try {
      value = JSON.parse(raw) as T;
    } catch {
      value = defaultValue;
    }
  }

  cache.set(key, { raw, value });
  return value;
}

export function getLocalStorageSnapshot<T>(key: string, defaultValue: T): T {
  if (!hydratedKeys.has(key)) {
    return defaultValue;
  }
  return readValue(key, defaultValue);
}

export function subscribeLocalStorageKey<T>(
  key: string,
  defaultValue: T,
  onStoreChange: () => void,
): () => void {
  if (window.localStorage.getItem(key) === null) {
    try {
      window.localStorage.setItem(key, JSON.stringify(defaultValue));
    } catch (e) {
      console.log(e);
    }
  }

  function handler(e: StorageEvent) {
    if (e.key !== null && e.key !== key) return;
    onStoreChange();
  }

  window.addEventListener("storage", handler);

  if (!hydratedKeys.has(key)) {
    hydratedKeys.add(key);
    const stored = readValue(key, defaultValue);
    if (!Object.is(stored, defaultValue)) {
      startTransition(() => {
        onStoreChange();
      });
    }
  }

  return () => window.removeEventListener("storage", handler);
}

export function writeLocalStorageValue<T>(key: string, newValue: T): void {
  hydratedKeys.add(key);
  try {
    localStorage.setItem(key, JSON.stringify(newValue));
    window.dispatchEvent(new StorageEvent("storage", { key }));
  } catch (e) {
    console.log(e);
  }
}

export function resetLocalStorageHydrationForTests(): void {
  hydratedKeys.clear();
  cache.clear();
}

export default function useLocalStorage<T>(
  key: string,
  defaultValue: T
): [T, (value: T) => void] {
  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      subscribeLocalStorageKey(key, defaultValue, onStoreChange),
    [key, defaultValue]
  );

  const value = useSyncExternalStore(
    subscribe,
    () => getLocalStorageSnapshot(key, defaultValue),
    () => defaultValue
  );

  const setValueWrap = useCallback(
    (newValue: T) => {
      writeLocalStorageValue(key, newValue);
    },
    [key]
  );

  return [value, setValueWrap];
}
