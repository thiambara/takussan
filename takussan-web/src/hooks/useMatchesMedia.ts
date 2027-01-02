'use client';

import { useCallback, use, useSyncExternalStore } from 'react';
import { LargeurPresumee, reponseDuServeur } from '@/lib/largeur-presumee';

/**
 * Subscribes to a CSS media-query via `useSyncExternalStore` so we don't
 * trigger cascading renders from a `setState` inside `useEffect`. The SSR
 * snapshot answers from the width the server assumes (`EcranPresume`, ADR-0178)
 * and returns `false` where it assumes none; the real width is measured right
 * after hydration and always wins. Use this for any component that needs to mirror a
 * Tailwind responsive class (e.g. `md:hidden`) in JS.
 *
 * Write the threshold in `rem`, as Tailwind does (`@/lib/seuils-d-ecran`): in a
 * media query `rem` follows the browser's default font size, so a pixel
 * threshold drifts from the CSS as soon as the user enlarges it (TCK-3414);
 * `__tests__/seuils-en-rem.test.ts` refuses it.
 */
export function useMatchesMedia(query: string): boolean {
  const largeur = use(LargeurPresumee);
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    [query],
  );
  const getSnapshot = useCallback(() => window.matchMedia(query).matches, [query]);
  return useSyncExternalStore(subscribe, getSnapshot, () => reponseDuServeur(query, largeur));
}
