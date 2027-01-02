'use client';

import { aLOuverture } from '@/lib/a-l-ouverture';

/** À la demande (ADR-0178, `aLOuverture`) : importer le dialogue d'ici, pas de son fichier. */
export const CreatePayoutDialog = aLOuverture(() => import('@/components/payments/CreatePayoutDialog').then((m) => m.CreatePayoutDialog), (p) => p.open);
