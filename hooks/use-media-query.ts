import { useCallback, useSyncExternalStore } from "react";

type MediaQuery = string | number;

export function useMediaQuery(query: MediaQuery): boolean {
  const mediaQuery = String(query);

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const mediaQueryList = window.matchMedia(mediaQuery);
      mediaQueryList.addEventListener("change", onStoreChange);
      return () => mediaQueryList.removeEventListener("change", onStoreChange);
    },
    [mediaQuery]
  );

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(mediaQuery).matches,
    () => false
  );
}
