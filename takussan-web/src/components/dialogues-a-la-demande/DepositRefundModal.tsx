'use client';

import { aLOuverture } from '@/lib/a-l-ouverture';

/** À la demande (ADR-0178, `aLOuverture`) : importer le dialogue d'ici, pas de son fichier. */
export const DepositRefundModal = aLOuverture(() => import('@/components/leases/DepositRefundModal').then((m) => m.DepositRefundModal), (p) => p.open);
