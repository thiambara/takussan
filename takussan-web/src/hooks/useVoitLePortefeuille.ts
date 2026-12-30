'use client';

import { useMyCapabilities } from '@/hooks/useCan';
import { lireLePortefeuille, voitLePortefeuille } from '@/lib/navigation/acces-app';
import type { User } from '@/types/user';

/**
 * TCK-3441 (P291.06) — ce compte voit-il « Crédits » et son solde ? La règle du menu de `/app`
 * (`voitLePortefeuille`), pour les barres qui n'ont pas son contexte. `false` tant que les capacités ne
 * sont pas lues ; elles ne se demandent que pour le personnel d'une agence.
 */
export function useVoitLePortefeuille(user: User): boolean {
  const { data } = useMyCapabilities(undefined, lireLePortefeuille(user.roles));
  return voitLePortefeuille(user.roles, data?.data.reading_capabilities ?? data?.data.capabilities ?? null);
}
