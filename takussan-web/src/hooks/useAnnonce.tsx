'use client';

import { useState, type ReactNode } from 'react';

/**
 * P306.04 — une phrase courte dite aux lecteurs d'écran seulement. `zone` se rend toujours, dans ce qui survit au geste :
 * une zone montée avec sa phrase n'est pas lue. La `key` fait relire une phrase répétée.
 */
export function useAnnonce(): { readonly zone: ReactNode; readonly annoncer: (phrase: string) => void } {
  const [annonce, setAnnonce] = useState({ n: 0, phrase: '' });
  return {
    zone: (
      <p role="status" className="sr-only">
        <span key={annonce.n}>{annonce.phrase}</span>
      </p>
    ),
    annoncer: (phrase) => setAnnonce(({ n }) => ({ n: n + 1, phrase })),
  };
}
