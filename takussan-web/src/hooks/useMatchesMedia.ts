'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Subscribes to a CSS media-query via `useSyncExternalStore` so we don't
 * trigger cascading renders from a `setState` inside `useEffect`. The SSR
 * snapshot returns `false` (conservative "no match" assumption), which means
 * viewport-gated logic only flips on after hydration once we've actually
 * measured the client. Use this for any component that needs to mirror a
 * Tailwind responsive class (e.g. `md:hidden`) in JS.
 *
 * Write the threshold in `rem`, as Tailwind does (`@/lib/seuils-d-ecran`): in a
 * media query `rem` follows the browser's default font size, so a pixel
 * threshold drifts from the CSS as soon as the user enlarges it (TCK-3414).
 */
export function useMatchesMedia(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    [query],
  );
  const getSnapshot = useCallback(() => window.matchMedia(query).matches, [query]);
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

/**
 * Wrapper for `(max-width: ${px}px)`. Pixel threshold: no new caller, the remaining
 * ones are listed in `__tests__/seuils-en-rem.test.ts`.
 */
export function useMatchesMaxWidth(maxWidthPx: number): boolean {
  return useMatchesMedia(`(max-width: ${maxWidthPx}px)`);
}
