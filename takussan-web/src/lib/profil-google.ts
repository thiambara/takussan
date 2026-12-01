/**
 * TCK-3033 (ADR-0141 § 7) — l'adresse d'un profil Google Business, et rien d'autre.
 *
 * Elle part en `sameAs` du JSON-LD `RealEstateAgent` de la fiche publique d'une agence : une
 * affirmation d'identité faite aux moteurs en notre nom. D'où une **liste fermée d'hôtes** —
 * `google.com` et ses sous-domaines (`business.google.com`, `www.google.com`, `maps.google.com`…),
 * `g.page` et `maps.app.goo.gl` exactement.
 *
 * ⚠ Le JUMEAU de `App\Rules\ProfilGoogleBusiness` (API), et la même lecture : l'hôte se lit par une
 * expression sur la CHAÎNE, jamais par `new URL()` — un navigateur lit `https://exemple.com\@g.page`
 * autrement que PHP. L'autorité ne contient que lettres, chiffres, points et tirets : ni identifiants
 * (`https://g.page@exemple.com`), ni port, ni barre inverse ; `https://` seul, ni blanc.
 *
 * Le formulaire de la console s'en sert pour refuser avant l'envoi ; `jsonLdAgence` le rejoue, et
 * n'émet jamais une adresse refusée, quoi que l'API ait servi.
 */
export const HOTES_DU_PROFIL_GOOGLE = ['google.com', 'g.page', 'maps.app.goo.gl'] as const;

const AUTORITE = /^https:\/\/([a-z0-9.-]+)(?:[/?#]|$)/i;

export function estUnProfilGoogle(valeur: unknown): valeur is string {
  if (typeof valeur !== 'string' || /\s/.test(valeur) || valeur.length > 255) return false;
  const m = AUTORITE.exec(valeur);
  if (!m) return false;
  const hote = m[1].toLowerCase();
  if (hote.startsWith('.') || hote.includes('..')) return false;
  return (HOTES_DU_PROFIL_GOOGLE as readonly string[]).includes(hote) || hote.endsWith('.google.com');
}
