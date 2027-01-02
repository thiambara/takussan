'use client';

import { aLOuverture } from '@/lib/a-l-ouverture';

/** À la demande (ADR-0178, `aLOuverture`) : importer le dialogue d'ici, pas de son fichier. */
export const CreateInvoiceDialog = aLOuverture(() => import('@/components/payments/CreateInvoiceDialog').then((m) => m.CreateInvoiceDialog), (p) => p.open);
