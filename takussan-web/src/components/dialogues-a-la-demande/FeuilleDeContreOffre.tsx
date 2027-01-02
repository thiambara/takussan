'use client';

import { aLOuverture } from '@/lib/a-l-ouverture';

/** À la demande (ADR-0178, `aLOuverture`) : importer le dialogue d'ici, pas de son fichier. */
export const FeuilleDeContreOffre = aLOuverture(() => import('@/components/bookings/feuilles/FeuilleDeContreOffre').then((m) => m.FeuilleDeContreOffre), (p) => p.open);
