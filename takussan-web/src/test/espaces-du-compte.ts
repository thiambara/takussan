import type { MyProfilesResponse } from '@/types/profile';

/**
 * TCK-3302 — la lecture des espaces du compte (`useMyProfiles`) pour les tests qui doublent `AuthContext` et ne
 * montent aucun `QueryClient` : un compte sans espace, donc un particulier.
 *
 * `vi.mock('@/hooks/useProfiles', async () => (await import('@/test/espaces-du-compte')).SANS_ESPACE);`
 *
 * Un test neuf n'en a pas besoin : `rendre` et `doublerLApi()` exercent la vraie lecture (TCK-3010).
 */
const reponse: MyProfilesResponse = { data: [], meta: { active_profile_id: null, count: 0 } };

export const SANS_ESPACE = {
  useMyProfiles: () => ({ data: reponse }),
  fetchProfilesViaProxy: async () => reponse,
};
