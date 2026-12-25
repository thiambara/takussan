/**
 * P296.06 (TCK-3602) — le fournisseur n'a qu'une adresse de retour, `/auth/oauth/{provider}/callback`, et le proxy en
 * renvoie une session ouverte. Quand ce navigateur est parti LIER un compte depuis son profil, le retour mène à la page
 * qui finit ce geste. Module sans dépendance : le proxy le lit.
 */
export const COOKIE_DE_LIAISON = 'oauth_liaison';

const RETOUR = /^\/auth\/oauth\/(google|facebook)\/callback\/?$/;

/** Le chemin de la page qui finit la liaison, `code` et `state` seuls repris ; `null` pour tout autre chemin. */
export function pageDeLiaison(pathname: string, params: URLSearchParams): string | null {
  const fournisseur = RETOUR.exec(pathname)?.[1];
  if (!fournisseur) return null;
  const suite = new URLSearchParams();
  for (const nom of ['code', 'state']) {
    const valeur = params.get(nom);
    if (valeur) suite.set(nom, valeur);
  }
  return `/app/profile/security/linked-accounts/${fournisseur}${suite.size > 0 ? `?${suite}` : ''}`;
}

/** L'issue que la page de retour écrit dans `?liaison=`, liste fermée : l'adresse se modifie à la main. */
const ISSUES = ['linked', 'taken', 'alreadyLinked', 'cancelled', 'failed'] as const;
export type IssueDeLiaison = (typeof ISSUES)[number];

export function issueDeLiaison(brute: string | null): IssueDeLiaison | null {
  return ISSUES.find((issue) => issue === brute) ?? null;
}

/** Du code de refus de l'API à l'issue affichée. */
export function issueDuRefus(code: string | undefined): IssueDeLiaison {
  if (code === 'linked_accounts.taken') return 'taken';
  if (code === 'linked_accounts.already_linked') return 'alreadyLinked';
  return 'failed';
}
