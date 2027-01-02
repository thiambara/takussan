'use client';

import { aLOuverture } from '@/lib/a-l-ouverture';

/** À la demande (ADR-0178, `aLOuverture`) : importer le dialogue d'ici, pas de son fichier. */
export const FeuilleDesGarants = aLOuverture(() => import('@/components/leases/fiche/FeuilleDesGarants').then((m) => m.FeuilleDesGarants), (p) => p.ouverte);
