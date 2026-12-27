'use server';

import { ApiError, refusDAction, type RefusDAction } from '@/lib/api';
import { fetchMyProfiles } from '@/lib/profiles';
import { getActiveProfileId, getToken } from '@/lib/session';
import { getTranslations } from 'next-intl/server';
import type { MyProfilesResponse } from '@/types/profile';
import { journaliserErreurInattendue } from '@/lib/journal-erreur-action';

export type ProfilesActionResult =
  | { ok: true; data: MyProfilesResponse }
  /** `status` : le statut HTTP du refus, absent si l'API n'a pas répondu (TCK-3380). */
  | ({ ok: false; status?: number } & RefusDAction);

export async function getMyProfilesAction(): Promise<ProfilesActionResult> {
  const token = await getToken();
  if (!token) {
    // Les quatre littéraux de ce module étaient en anglais, et rendus tels quels (TCK-292, lot K).
    const tErr = await getTranslations('errors');
    return { ok: false, message: tErr('missingToken') };
  }

  // TCK-600 (invariant 11, verif-600 O1) — `getToken()` rend le jeton d'impersonation pendant une
  // session : le profil actif qui l'accompagne est celui de l'ESPACE APPLICATIF, donc aucun, jamais
  // celui de l'opérateur.
  const active = await getActiveProfileId();

  try {
    const data = await fetchMyProfiles(token, active);
    return { ok: true, data };
  } catch (err) {
    journaliserErreurInattendue('profiles', err);
    const [tRacine, t] = await Promise.all([
      getTranslations(),
      getTranslations('serverActions.profiles'),
    ]);
    const repli = t('loadFailed');
    if (err instanceof ApiError) {
      // Module `'use server'` : `err.displayMessage` seul rendait ici la CLÉ `errors.api.*`.
      return { ok: false, status: err.status, ...refusDAction(err, tRacine, repli) };
    }
    return { ok: false, message: repli };
  }
}
