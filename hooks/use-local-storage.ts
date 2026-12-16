/* `useLocalStorage`
 *
 * Features:
 *  - JSON Serializing
 *  - Also value will be updated everywhere, when value updated (via `storage` event)
 */

import { useCallback, useSyncExternalStore } from "react";

const cache = new Map<string, { raw: string | null; value: unknown }>();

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

export default function useLocalStorage<T>(
  key: string,
  defaultValue: T
): [T, (value: T) => void] {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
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
      return () => window.removeEventListener("storage", handler);
    },
    [key, defaultValue]
  );

  const value = useSyncExternalStore(
    subscribe,
    () => readValue(key, defaultValue),
    () => defaultValue
  );

  const setValueWrap = useCallback(
    (newValue: T) => {
      try {
        localStorage.setItem(key, JSON.stringify(newValue));
        window.dispatchEvent(new StorageEvent("storage", { key }));
      } catch (e) {
        console.log(e);
      }
    },
    [key]
  );

  return [value, setValueWrap];
}
