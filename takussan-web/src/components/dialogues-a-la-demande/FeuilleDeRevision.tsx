'use client';

import { aLOuverture } from '@/lib/a-l-ouverture';

/** À la demande (ADR-0178, `aLOuverture`) : importer le dialogue d'ici, pas de son fichier. */
export const FeuilleDeRevision = aLOuverture(() => import('@/components/leases/fiche/FeuilleDeRevision').then((m) => m.FeuilleDeRevision), (p) => p.ouverte);
