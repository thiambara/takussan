'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { profileTypeLabel, type TraducteurTypeProfil } from '@/components/profile/ProfileBadge';
import { useToast } from '@/components/ui/toast';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import { appelBff } from '@/lib/bff';
import type { MyProfilesResponse, Profile } from '@/types/profile';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { CLE_DE_BASCULE_D_ESPACE, CLE_PROFILS, oublierLeCacheDEspace } from '@/lib/cache-d-espace';

export const profilesKeys = {
  all: CLE_PROFILS,
};

/** Exportée pour TCK-2601 : la publication sans compte relit les espaces au moment de publier. */
export async function fetchProfilesViaProxy(): Promise<MyProfilesResponse> {
  return appelBff<MyProfilesResponse>('/api/me/profiles');
}

/**
 * TCK-2621 — ce que reçoit la bascule : l'identifiant seul (le menu du compte : l'API retient l'espace,
 * son défaut), ou l'identifiant et `remember` (l'écran « Choisir un espace », sa case « Se souvenir de
 * mon choix »).
 */
export type BasculeDEspace = string | { readonly profileId: string; readonly remember: boolean };

const profilDeLaBascule = (bascule: BasculeDEspace): string =>
  typeof bascule === 'string' ? bascule : bascule.profileId;

async function patchActiveProfileViaProxy(bascule: BasculeDEspace): Promise<{ data: Profile }> {
  const corps =
    typeof bascule === 'string'
      ? { profile_id: bascule }
      : { profile_id: bascule.profileId, remember: bascule.remember };
  return appelBff('/api/me/active-profile', { method: 'PATCH', body: corps });
}

/**
 * Libellé d'un espace : l'agence, sinon le rôle traduit, jamais le code du type (TCK-3873).
 * `secours` est le repli quand le profil n'a pas encore été chargé. Il arrive traduit de l'appelant,
 * comme le traducteur des rôles (patron TCK-286 : la donnée porte la clé, le rendu la résout).
 */
function profileLabel(profile: Profile | undefined, secours: string, tTypes: TraducteurTypeProfil): string {
  if (!profile) return secours;
  if (profile.agency?.name) return profile.agency.name;
  return profileTypeLabel(profile.type, tTypes);
}

type SwitchContext = {
  previousProfiles: MyProfilesResponse | undefined;
};

export function useMyProfiles() {
  const { user } = useAuth();
  return useQuery<MyProfilesResponse, ApiError>({
    queryKey: profilesKeys.all,
    queryFn: fetchProfilesViaProxy,
    enabled: !!user,
    staleTime: 30_000,
  });
}

export function useSwitchActiveProfile() {
  const queryClient = useQueryClient();
  const { refreshUser, setActiveProfileId } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations('profile.switcher');
  const tTypes = useTranslations('profile.types');
  const messageErreur = useMessageErreurApi();

  return useMutation<{ data: Profile }, ApiError, BasculeDEspace, SwitchContext>({
    // TCK-2482 (revue M3) — partagée : la palette voit une bascule lancée par le sélecteur.
    mutationKey: CLE_DE_BASCULE_D_ESPACE,
    mutationFn: patchActiveProfileViaProxy,
    onMutate: async (bascule) => {
      const profileId = profilDeLaBascule(bascule);
      // Optimistically flip the active id so the menu's check mark moves
      // before the network round-trip resolves. Snapshot the previous value
      // for rollback in `onError`.
      await queryClient.cancelQueries({ queryKey: profilesKeys.all });
      const previousProfiles = queryClient.getQueryData<MyProfilesResponse>(profilesKeys.all);
      if (previousProfiles) {
        queryClient.setQueryData<MyProfilesResponse>(profilesKeys.all, {
          ...previousProfiles,
          meta: { ...previousProfiles.meta, active_profile_id: profileId },
        });
      }
      return { previousProfiles };
    },
    onSuccess: (data, bascule) => {
      const profileId = profilDeLaBascule(bascule);
      // TCK-2050 (P174.01) — le relais vient de poser le cookie, que le navigateur ne transmet pas
      // à l'API : les appels qui suivent (relectures ci-dessous comprises) portent le profil choisi.
      setActiveProfileId(data.data.id);
      const profiles = queryClient.getQueryData<MyProfilesResponse>(profilesKeys.all);
      const switched = profiles?.data.find((p) => p.id === profileId);
      toast.add({
        title: t('switched', { name: profileLabel(switched, t('fallbackLabel'), tTypes) }),
        type: 'success',
      });
      // Re-render server components with the new cookie context so dashboard
      // pages refetch under the right team_id.
      router.refresh();
      // TCK-2091 (P197.05) — le cache suit le changement d'espace confirmé : tout est OUBLIÉ et
      // relu, hors les profils (`onSettled` les relit). Ici et non dans un effet sur
      // `meta.active_profile_id`, que `onMutate` réécrit AVANT le `PATCH`. Le `router.refresh()`
      // ci-dessus rend le profil déjà posé par `setActiveProfileId` : `AuthProvider`, qui oublie
      // aussi le cache quand la mise en page change le profil (TCK-2229), ne le refait pas.
      return oublierLeCacheDEspace(queryClient);
    },
    onError: (err, _profileId, context) => {
      if (context?.previousProfiles) {
        queryClient.setQueryData(profilesKeys.all, context.previousProfiles);
      }
      toast.add({
        title: t('switchFailed'),
        description: messageErreur(err, t('switchFailed')),
        type: 'error',
      });
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: profilesKeys.all }),
        // TCK-135 — custom roles and permission catalogue are scoped by
        // active profile's agency, so swapping profiles must drop both.
        queryClient.invalidateQueries({ queryKey: ['roles'] }),
        queryClient.invalidateQueries({ queryKey: ['permissions'] }),
        refreshUser(),
      ]);
    },
  });
}
