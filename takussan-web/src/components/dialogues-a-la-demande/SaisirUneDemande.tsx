'use client';

import { aLOuverture } from '@/lib/a-l-ouverture';

/** À la demande (ADR-0178, `aLOuverture`) : importer le dialogue d'ici, pas de son fichier. */
export const SaisirUneDemande = aLOuverture(() => import('@/components/bookings/SaisirUneDemande').then((m) => m.SaisirUneDemande), (p) => p.open);
