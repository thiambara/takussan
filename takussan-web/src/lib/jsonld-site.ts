import type { Locale } from '@/i18n/config';

import { origineSite } from './alternates';
import { type NoeudJsonLd, sansVides, urlAbsolue } from './jsonld';

/**
 * L'identité du site — `Organization` et `WebSite`, TCK-435.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * ÉMIS UNE SEULE FOIS PAR PAGE, DEPUIS LE LAYOUT DU GROUPE PUBLIC (AC5)
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Le point d'émission est `src/app/[locale]/(public)/layout.tsx`, et il est unique. Poser ces deux
 * nœuds dans un composant partagé — un `Navbar`, un `Footer` — les dupliquerait sur toute page qui
 * en monte deux, et c'est précisément le mode de défaillance que l'AC5 nomme. Un layout est rendu
 * exactement une fois par page ; c'est la seule structure qui le garantisse sans convention.
 *
 * ⚠️ **Rien ici n'est inventé.** Le `logo` est un fichier SERVI par le front
 * (`public/icons/icon-512.png`, le même que le manifeste) — un test vérifie qu'il existe sur le
 * disque. Les comptes sociaux (`sameAs`) viennent de la CONFIGURATION, jamais du code (TCK-3020,
 * dette D-74) : cf. {@link comptesSociaux}.
 */

/**
 * Le chemin du logo, servi tel quel par Next depuis `public/` — hors du `matcher` du proxy (`.png`),
 * donc SANS préfixe de langue. `urlAbsolue()` ajouterait la langue : on concatène l'origine seule.
 */
export const CHEMIN_DU_LOGO = '/icons/icon-512.png';

/**
 * La variable d'environnement des comptes sociaux de Takussan — TCK-3020, ADR-0141 § 7, dette D-74.
 *
 * ⚠ **Une clé d'EXÉCUTION, jamais une `NEXT_PUBLIC_*`** : Next l'inlinerait au build, et
 * `scripts/check-front-env-keys.mjs` refuse toute `NEXT_PUBLIC_*` (ADR-0069 § 3). Elle n'est lue
 * que par le serveur, au rendu du layout public, et n'entre pas dans `ConfigPublique`.
 *
 * Forme : des URL `https://` séparées par des virgules ou des blancs. Vide ou absente : pas de
 * `sameAs` du tout. Action de déploiement : `docs/deploiement/actions/2026-11-28-adresses-des-comptes-sociaux.md`.
 */
export const VARIABLE_COMPTES_SOCIAUX = 'COMPTES_SOCIAUX';

/** Ce que l'analyse rend : les adresses émises, et celles refusées (pour le journal). */
export type ComptesSociaux = {
  readonly retenues: readonly string[];
  readonly refusees: readonly string[];
};

/**
 * Une adresse n'est émise que si elle est une URL `https://` absolue, avec un hôte.
 *
 * ⚠ Le préfixe littéral ET l'analyse : `new URL('https:exemple')` s'analyse (hôte `exemple`), et
 * `new URL('HTTPS://x')` aussi — c'est la forme écrite qu'on exige, pas une forme que le moteur
 * d'URL saurait réparer. *Une adresse devinée est pire qu'une absence* (D-74) : un `http://` ou un
 * `instagram.com/takussan` sans schéma n'est jamais émis.
 */
function estUneAdresseHttps(valeur: string): boolean {
  if (!valeur.startsWith('https://')) return false;
  try {
    const url = new URL(valeur);
    return url.protocol === 'https:' && url.hostname !== '';
  } catch {
    return false;
  }
}

/** Analyse PURE de la valeur brute — éprouvable sans toucher à `process.env`. */
export function analyserComptesSociaux(brut: string | undefined): ComptesSociaux {
  const morceaux = (brut ?? '').split(/[\s,]+/).filter((m) => m !== '');
  const retenues: string[] = [];
  const refusees: string[] = [];
  for (const m of morceaux) {
    if (!estUneAdresseHttps(m)) refusees.push(m);
    else if (!retenues.includes(m)) retenues.push(m);
  }
  return { retenues, refusees };
}

/**
 * Les adresses à émettre en `sameAs`, lues À L'APPEL (une fonction, jamais une constante de module :
 * elle figerait la valeur de la machine de build).
 *
 * Une adresse refusée est **rejetée bruyamment** — au journal du serveur, en nommant la variable —
 * et jamais émise. Elle ne fait pas tomber la page : une erreur levée ici, dans le layout public,
 * rendrait 500 sur tout le site pour une faute de configuration d'un ornement.
 */
export function comptesSociaux(brut: string | undefined = process.env.COMPTES_SOCIAUX): readonly string[] {
  const { retenues, refusees } = analyserComptesSociaux(brut);
  if (refusees.length > 0) {
    console.error(
      `[jsonld] ${VARIABLE_COMPTES_SOCIAUX} : ${refusees.length} adresse(s) refusée(s), jamais émise(s) en sameAs ` +
        `(attendu : des URL https:// absolues) — ${refusees.map((r) => `« ${r} »`).join(', ')}`,
    );
  }
  return retenues;
}

/** Le nom de la marque. Un nom propre ne se traduit pas — il est le même dans les trois langues. */
export const NOM_DU_SITE = 'Takussan';

export function jsonLdOrganisation(locale: Locale, sameAs: readonly string[] = comptesSociaux()): NoeudJsonLd {
  return sansVides({
    '@context': 'https://schema.org',
    '@type': 'Organization',
    // `@id` STABLE et sans langue : c'est la MÊME organisation sur `/fr`, `/en` et `/wo`. Le
    // préfixer par la langue en déclarerait trois.
    '@id': `${origineSite()}/#organisation`,
    name: NOM_DU_SITE,
    url: urlAbsolue('/', locale),
    logo: `${origineSite()}${CHEMIN_DU_LOGO}`,
    // Absent quand la configuration est vide — jamais un tableau vide (D-74).
    sameAs: sameAs.length > 0 ? [...sameAs] : undefined,
  });
}

export function jsonLdSiteWeb(locale: Locale): NoeudJsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    // Un `@id` PAR LANGUE, à l'inverse de l'organisation : trois sites de langue distincts,
    // servis sur trois chemins distincts, dont les `hreflang` disent qu'ils se correspondent.
    '@id': `${urlAbsolue('/', locale)}#site`,
    name: NOM_DU_SITE,
    url: urlAbsolue('/', locale),
    inLanguage: locale,
    publisher: { '@id': `${origineSite()}/#organisation` },
    // La recherche du site. La cible est une URL RÉELLE : `/properties?q=…` est exactement ce
    // que `SEARCH_FILTER_KEYS.q` lit (`src/types/search.ts`). Déclarer une action que le site ne
    // sert pas serait la même faute que déclarer une note inexistante.
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${urlAbsolue('/properties', locale)}?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}
