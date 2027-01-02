'use client';

import { aLOuverture } from '@/lib/a-l-ouverture';

/** À la demande (ADR-0178, `aLOuverture`) : importer le dialogue d'ici, pas de son fichier. */
export const QuoteRejectionModal = aLOuverture(() => import('@/components/maintenance/QuoteRejectionModal').then((m) => m.QuoteRejectionModal), (p) => p.open);
