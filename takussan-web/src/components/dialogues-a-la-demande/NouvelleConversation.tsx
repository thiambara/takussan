'use client';

import { aLOuverture } from '@/lib/a-l-ouverture';

/** À la demande (ADR-0178, `aLOuverture`) : importer le dialogue d'ici, pas de son fichier. */
export const NouvelleConversation = aLOuverture(() => import('@/components/messages/NouvelleConversation').then((m) => m.NouvelleConversation), (p) => p.open);
