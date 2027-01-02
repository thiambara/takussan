'use client';

import type { ReactNode } from 'react';
import { LargeurPresumee } from '@/lib/largeur-presumee';

/** Donne aux écrans la largeur que le serveur suppose, pour qu'il prépare la version du téléphone à un téléphone (ADR-0178). */
export function EcranPresume({ largeur, children }: { largeur: number | null; children: ReactNode }) {
  return <LargeurPresumee value={largeur}>{children}</LargeurPresumee>;
}
