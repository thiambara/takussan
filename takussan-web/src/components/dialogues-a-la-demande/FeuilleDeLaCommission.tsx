'use client';

import { aLOuverture } from '@/lib/a-l-ouverture';

/** À la demande (ADR-0178, `aLOuverture`) : importer le dialogue d'ici, pas de son fichier. */
export const FeuilleDeLaCommission = aLOuverture(() => import('@/components/leases/fiche/FeuilleDeLaCommission').then((m) => m.FeuilleDeLaCommission), () => true);
