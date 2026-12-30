'use server';

import { getTranslations } from 'next-intl/server';

import { apiRequest, refusDAction, type RefusDAction } from '@/lib/api';
import { getToken } from '@/lib/session';
import type { User } from '@/types/user';
import { journaliserErreurInattendue } from '@/lib/journal-erreur-action';

/**
 * TCK-633 (lot C) — prénom, nom et cases d'un numéro (WhatsApp, affichage du second), par `PUT /api/auth/profile` en JSON.
 * Une action à part de `updateProfileAction` (FormData, `lib/auth.ts` hors territoire) : elle
 * n'envoie QUE ce qu'on lui donne : sans `phone`, le numéro ne bouge pas.
 */
export type PreferencesDeContact = {
  first_name?: string;
  last_name?: string;
  /** P366.01 (TCK-4066) — le numéro qu'un invité garde sans code, quand aucun code ne peut l'atteindre. */
  phone?: string;
  phone_whatsapp?: boolean;
  secondary_phone_whatsapp?: boolean;
  secondary_phone_on_listings?: boolean;
};

export type ResultatPreferences = { ok: true; user: User } | ({ ok: false } & RefusDAction);

export async function updateContactPreferencesAction(
  payload: PreferencesDeContact,
): Promise<ResultatPreferences> {
  const token = await getToken();
  if (!token) return { ok: false, message: (await getTranslations('errors'))('missingToken') };
  try {
    const user = await apiRequest<User>('/api/auth/profile', { method: 'PUT', token, body: payload });
    return { ok: true, user };
  } catch (err) {
    journaliserErreurInattendue('contact-preferences', err);
    const repli = (await getTranslations('profile.contact'))('saveError');
    return { ok: false, ...refusDAction(err, await getTranslations(), repli) };
  }
}
