'use client';

import { aLOuverture } from '@/lib/a-l-ouverture';

/** À la demande (ADR-0178, `aLOuverture`) : importer le dialogue d'ici, pas de son fichier. */
export const LeaseRenewalDialog = aLOuverture(() => import('@/components/leases/LeaseRenewalDialog').then((m) => m.LeaseRenewalDialog), (p) => p.open);
