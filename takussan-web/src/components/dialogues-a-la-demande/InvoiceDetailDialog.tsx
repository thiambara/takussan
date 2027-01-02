'use client';

import { aLOuverture } from '@/lib/a-l-ouverture';

/** À la demande (ADR-0178, `aLOuverture`) : importer le dialogue d'ici, pas de son fichier. */
export const InvoiceDetailDialog = aLOuverture(() => import('@/components/payments/InvoiceDetailDialog').then((m) => m.InvoiceDetailDialog), (p) => p.invoiceId !== null);
