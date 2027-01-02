'use client';

import { aLOuverture } from '@/lib/a-l-ouverture';

/** À la demande (ADR-0178, `aLOuverture`) : importer le dialogue d'ici, pas de son fichier. */
export const ModifierLaFiche = aLOuverture(() => import('@/components/customer-dashboard/fiche/ModifierLaFiche').then((m) => m.ModifierLaFiche), (p) => p.open);
