import { avecRedirection } from '@/lib/redirection-interne';
import type { Profile, ProfileType } from '@/types/profile';

/**
 * TCK-589 — le profil sur lequel monter un assistant d'onboarding (owner, agent, prestataire).
 *
 * Les liens de reprise portent l'identifiant du profil (`src/lib/wizard-drafts.ts` : `?owner=`,
 * `?agent=`, `?sp=`), mais les trois pages prenaient le PREMIER profil du type sans lire le
 * paramètre : invité par une deuxième agence, on était renvoyé sur le profil déjà finalisé de la
 * première.
 *
 *  1. le profil que désigne le paramètre de reprise, s'il est bien à ce compte et de ce type ;
 *  2. à défaut, le premier profil du type encore à compléter ;
 *  3. à défaut, `null` — la page renvoie vers `/app`.
 *
 * « À compléter » : `draft` est le statut des trois enums de profil côté API
 * (`AgentProfileStatus`, `OwnerProfileStatus`, `ServiceProviderProfileStatus`) ; `pending` est
 * accepté aussi, c'est le mot du ticket.
 */
const A_COMPLETER: ReadonlySet<string> = new Set(['draft', 'pending']);

/** L'identifiant que porte le lien, chiffres seuls ; `null` sinon. */
function profilNomme(parametre: string | string[] | undefined): string | null {
  const brut = Array.isArray(parametre) ? parametre[0] : parametre;
  return brut !== undefined && /^\d+$/.test(brut) ? brut : null;
}

export function profilAReprendre(
  profils: readonly Profile[],
  type: ProfileType,
  parametre: string | string[] | undefined,
): Profile | null {
  const duType = profils.filter((p) => p.type === type);
  const nomme = profilNomme(parametre);
  if (nomme !== null) {
    const designe = duType.find((p) => p.numeric_id === Number(nomme));
    if (designe) return designe;
  }
  return duType.find((p) => p.status !== null && A_COMPLETER.has(p.status)) ?? null;
}

/**
 * P305.03 (TCK-3591) — où passer pour se connecter, puis revenir à l'assistant AVEC le profil que nommait le lien
 * (`?sp=31`). L'acceptation a déjà passé ce profil à `active` : sans le paramètre, `profilAReprendre` ne le retrouve
 * plus, et le retour menait à `/app`. `vers` : la connexion, ou la sortie d'une session refusée.
 */
export function connexionPuisReprise(
  vers: '/auth/login' | '/api/auth/session-expired',
  page: string,
  cle: 'owner' | 'agent' | 'sp',
  parametre: string | string[] | undefined,
): string {
  const nomme = profilNomme(parametre);
  return avecRedirection(vers, nomme === null ? page : `${page}?${cle}=${nomme}`);
}
