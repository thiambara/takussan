'use client';

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/context/AuthContext';
import { appelBff } from '@/lib/bff';
import { oublierLeCacheDEspace } from '@/lib/cache-d-espace';
import { profilDInvitation } from '@/lib/invitation-destination';

/**
 * P305.07 (TCK-3597) — l'espace qu'une invitation acceptée fait rejoindre devient l'espace actif, avant même
 * l'assistant : qui le quitte se retrouve chez l'agence qu'il vient de rejoindre, pas dans son ancien espace.
 *
 * ⚠ À appeler APRÈS `openSession`, qui efface le cookie de l'espace. Un échec ne retient personne : l'invitation est
 * acceptée, et la fin de l'assistant pose le même espace.
 */
export function useRejoindreLEspace(): (role: string, invitableId: number | null) => Promise<void> {
  const { setActiveProfileId } = useAuth();
  const queryClient = useQueryClient();

  return useCallback(
    async (role, invitableId) => {
      const profil = profilDInvitation(role, invitableId);
      if (profil === null) return;
      try {
        // `POST` : le cookie seul. `PATCH` retiendrait aussi l'espace sur le compte (ADR-0004).
        const reponse = await appelBff<{ data: { id: string } }>('/api/me/active-profile', { method: 'POST', body: { profile_id: profil } });
        setActiveProfileId(reponse.data.id);
        void oublierLeCacheDEspace(queryClient);
      } catch {
        // l'assistant s'ouvre quand même
      }
    },
    [setActiveProfileId, queryClient],
  );
}
