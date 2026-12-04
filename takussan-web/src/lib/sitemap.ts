import type { MetadataRoute } from 'next';

import type { Locale } from '@/i18n/config';
import { LOCALES_INDEXABLES, SEGMENTS_NON_LOCALISES, cheminLocalise, estCheminLocalisable } from '@/i18n/routing';

import { alternatesLangues, origineSite } from './alternates';
import { LANGUES_DES_GUIDES } from './guides/langues';

/**
 * La forme du sitemap et de `robots.txt` — TCK-431.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * POURQUOI CE MODULE EXISTE À CÔTÉ DE `src/app/sitemap.ts`
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * `src/app/sitemap.ts` est un fichier de MÉTADONNÉES du routeur : Next l'exécute, en tire un XML,
 * et il n'est ni importable ni instrumentable depuis un test sans monter tout le routeur. La forme
 * — quelles pages, quelles langues, quelles URL absolues, quelles limites — vit donc ici, en
 * fonctions pures, et `src/app/sitemap.ts` ne fait plus que chercher le catalogue et appeler.
 *
 * ⚠ TCK-3021 — `src/app/sitemap.ts` n'existe plus : `/sitemap.xml` est un INDEX
 * (`src/app/sitemap.xml/route.ts`), ses fichiers sont servis par `src/app/sitemaps/[fichier]/route.ts`,
 * et les sources vivent dans `src/lib/sources-du-sitemap.ts`. Ce module garde la FORME.
 *
 * *Un sitemap qu'on ne peut éprouver que par un build est un sitemap qu'on n'éprouve pas.*
 */

/**
 * La limite dure du protocole : 50 000 `<url>` par fichier (sitemaps.org, § « Sitemap file »).
 * Au-delà, un moteur ignore le surplus — silencieusement.
 *
 * ⚠️ **Le dépassement ÉCHOUE, il ne tronque pas.** Une troncature rendrait un sitemap valide,
 * plus court, et parfaitement muet sur ce qu'il a laissé dehors : c'est exactement le mode de
 * défaillance que ce dépôt paie le plus cher. Le jour où le catalogue franchit la limite, la
 * réponse est de découper (TCK-3021 l'a fait : {@link PAGES_PAR_FICHIER}, un index maison — `generateSitemaps()`
 * de Next ne produit pas d'index),
 * ce que la forme retenue ici accueille sans réécriture : {@link construireSitemap} prend une
 * liste de pages, et découper revient à lui en passer une tranche.
 */
export const LIMITE_URL_PAR_SITEMAP = 50_000;

/** Une page indexable, décrite par son chemin SANS langue. */
export type PageIndexable = {
  /** Chemin public sans préfixe de langue : `/`, `/properties`, `/properties/mon-slug`. */
  readonly chemin: string;
  readonly lastModified?: string | Date;
  readonly changeFrequency?: NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>;
  readonly priority?: number;
  /**
   * TCK-3029 — les langues où la page EXISTE, si ce ne sont pas toutes : un `<loc>` par langue de
   * la liste, et des `hreflang` qui ne nomment qu'elles (les guides : `fr`, `en` — ADR-0141 § 5).
   */
  readonly langues?: readonly Locale[];
};

/**
 * Les pages STATIQUES du site public qui entrent dans le sitemap.
 *
 * ⚠️ **Cette liste est courte et écrite, et c'est un test qui la garde honnête** :
 * `src/lib/__tests__/sitemap-couverture.test.ts` marche l'arborescence de
 * `src/app/[locale]/(public)/` et exige l'équivalence — toute page statique qui ne déclare pas
 * `robots: { index: false }` doit être ici, et aucune de celles qui le déclarent ne peut y être.
 * Écrire une liste à la main est tenable exactement dans ce cas : quand une autre source la
 * contredit à chaque exécution.
 */
export const PAGES_STATIQUES_INDEXABLES: readonly PageIndexable[] = [
  { chemin: '/', changeFrequency: 'daily', priority: 1 },
  { chemin: '/properties', changeFrequency: 'hourly', priority: 0.9 },
  // TCK-436 — les deux index de profils. Ils n'ont pas été AJOUTÉS à cette liste par choix : le
  // test de couverture ci-dessous marche l'arborescence et exige que toute page statique publique
  // sans `robots: { index: false }` y figure. Les livrer sans les déclarer faisait rougir.
  { chemin: '/agencies', changeFrequency: 'daily', priority: 0.7 },
  { chemin: '/agents', changeFrequency: 'daily', priority: 0.7 },
  // TCK-3029 — l'index des guides, en `fr` et `en` seulement (ADR-0141 § 5 : `/wo/guides` redirige).
  { chemin: '/guides', changeFrequency: 'weekly', priority: 0.6, langues: LANGUES_DES_GUIDES },
  // TCK-3032 — l'indice des prix et sa méthode (ADR-0141 § 3), `fr` et `en` comme les guides (`/wo/…` redirige).
  // Indexables même sans case publiée : la page dit le seuil et ce qui sera publié.
  { chemin: '/price-index', changeFrequency: 'monthly', priority: 0.7, langues: LANGUES_DES_GUIDES },
  { chemin: '/price-index/method', changeFrequency: 'yearly', priority: 0.4, langues: LANGUES_DES_GUIDES },
];

/**
 * Les routes DYNAMIQUES du site public, et ce qui les alimente — **le point d'extension nommé.**
 *
 * Chaque route publique portant un segment dynamique doit apparaître ici, alimentée ou non. Le
 * test de couverture le vérifie : une fiche neuve ne peut pas rejoindre le catalogue public sans
 * que quelqu'un ait tranché si elle entre au sitemap. *Un `TODO` dans un commentaire n'est lu par
 * personne ; une entrée manquante dans cette table fait rougir.*
 *
 * `source: null` = délibérément absente du sitemap, avec le ticket qui la fera entrer — ou,
 * `exclue`, le ticket qui a décidé qu'elle n'y entrera JAMAIS, la raison écrite en commentaire au
 * droit de l'entrée (sa page déclare alors `noindex`, et elle n'émet pas d'`alternates` :
 * `alternates.test.ts` l'écarte).
 */
export const ROUTES_DYNAMIQUES_PUBLIQUES: Readonly<
  Record<string, { readonly source: string | null; readonly ticket?: string; readonly exclue?: string }>
> = {
  '/properties/[slug]': { source: 'catalogue' },
  // TCK-436 a livré `GET /api/public/agencies` et `GET /api/public/agents` — les deux
  // énumérations qui manquaient. Elles ne servent pas seulement les pages d'index : elles SONT la
  // définition de « profil éligible à la présence publique », appliquée une seule fois côté
  // serveur. Le sitemap les pagine, il ne rejuge rien — un sitemap qui réécrirait la condition
  // divergerait de l'index le jour où l'une des deux bouge, et annoncerait des URL rendant 404.
  '/agencies/[slug]': { source: 'agences' },
  '/agents/[slug]': { source: 'agents' },
  // TCK-3029 — les guides, fichiers MDX du dépôt (`content/guides/`), `lastmod` = leur `updated`.
  '/guides/[slug]': { source: 'guides' },
  // TCK-587 §8 — la réception d'un lien de partage de document. Le jeton EST le droit d'accès :
  // l'URL est un secret, jamais une page à annoncer.
  '/share/[token]': {
    source: null,
    exclue: 'TCK-587',
  },
  // TCK-602 (ADR-0051 §1) — le lien de paiement d'une échéance. Même nature : un lien PORTEUR, dont
  // le jeton autorise à lire et payer l'échéance ; la page est `noindex` et `no-referrer`.
  '/pay/[token]': {
    source: null,
    exclue: 'TCK-602',
  },
  // TCK-2390 (ADR-0077 §3) — la réclamation de ses annonces par l'annonceur du Radar : un lien
  // signé, propre à lui, `noindex` et `no-referrer`.
  '/claim/[token]': {
    source: null,
    exclue: 'TCK-2390',
  },
  // TCK-2983 (ADR-0132 § 5) — le lien d'action du pont : le jeton est le droit de faire un geste sur un
  // objet (confirmer, accepter, signer), propre à une personne ; `noindex` et `no-referrer`.
  '/fil/a/[token]': {
    source: null,
    exclue: 'TCK-2983',
  },
  // TCK-3028 (ADR-0141 § 1, § 2) — les pages de lieu, une route par profondeur. La source les énumère depuis
  // `GET /api/public/places`, qui ne rend que les lieux et facettes INDEXABLES : le seuil vit dans l'API.
  '/places/[city]': { source: 'quartiers-et-villes' },
  '/places/[city]/[s1]': { source: 'quartiers-et-villes' },
  '/places/[city]/[s1]/[s2]': { source: 'quartiers-et-villes' },
  '/places/[city]/[s1]/[s2]/[s3]': { source: 'quartiers-et-villes' },
};

/**
 * Une source d'URL du sitemap. TCK-436 en ajoute deux (agences, agents) sans toucher au reste :
 * il écrit sa fonction, la range dans `SOURCES` (`src/lib/sources-du-sitemap.ts` depuis TCK-3021), et remplace `source:
 * null` par son nom dans {@link ROUTES_DYNAMIQUES_PUBLIQUES}.
 */
export type SourceDeSitemap = {
  readonly nom: string;
  readonly pages: () => Promise<readonly PageIndexable[]>;
};

/**
 * Le chemin d'une fiche de bien, slug ENCODÉ.
 *
 * ⚠ L'encodage n'est pas décoratif. Next sérialise le sitemap sans échapper quoi que ce soit —
 * mesuré dans `node_modules/next/dist/build/webpack/loaders/metadata/resolve-route-data.js` :
 * `content += \`<loc>${item.url}</loc>\``, interpolation nue. Un `&` dans un slug produirait donc
 * un XML **invalide**, c'est-à-dire un sitemap entier rejeté à cause d'une seule fiche.
 * `encodeURIComponent` le rend `%26`, ce qui est à la fois l'URL juste et du XML valide.
 */
export function cheminDeFiche(slug: string): string {
  return `/properties/${encodeURIComponent(slug)}`;
}

/**
 * Le chemin d'une fiche de PROFIL, slug ENCODÉ — TCK-436.
 *
 * Même encodage et même raison que {@link cheminDeFiche} : Next interpole le `<loc>` sans rien
 * échapper, et un `&` dans un slug rendrait le sitemap ENTIER invalide. Le risque est réel ici :
 * le slug d'un agent est son `username`, une chaîne saisie par l'utilisateur.
 *
 * `base` est `/agencies` ou `/agents` — écrit une seule fois, dans
 * `src/lib/queries/public-profiles.ts`.
 */
export function cheminDeProfil(base: string, slug: string): string {
  return `${base}/${encodeURIComponent(slug)}`;
}

/**
 * Une URL absolue sur l'origine du site — et le point qui refuse de rendre autre chose.
 *
 * AC5 de TCK-431 : *« un sitemap contenant des URL relatives ou `undefined` fait rougir »*. Il ne
 * suffit pas que l'origine soit valide au démarrage ; il faut que RIEN, dans la chaîne qui va du
 * catalogue au `<loc>`, ne puisse produire autre chose qu'une URL absolue. Un slug vide, un chemin
 * sans barre initiale, une interpolation d'`undefined` : tous meurent ici, en nommant la variable.
 */
export function absolu(chemin: string): string {
  if (!chemin.startsWith('/')) {
    throw new Error(
      `Chemin de sitemap « ${chemin} » : attendu un chemin absolu commençant par « / ». ` +
        `Une URL relative dans un <loc> est ignorée par les moteurs.`,
    );
  }

  const url = `${origineSite()}${chemin}`;
  if (!/^https?:\/\/[^/]+\//.test(url) || url.includes('undefined')) {
    throw new Error(
      `URL de sitemap non absolue ou incomplète : « ${url} ». Vérifier SITE_URL.`,
    );
  }

  return url;
}

/**
 * Les entrées `<url>` d'une page : **une par langue**, chacune déclarant les trois alternatives.
 *
 * C'est la forme que Google demande pour un site multilingue — chaque version linguistique est une
 * URL à part entière, et chacune répète le jeu complet des `xhtml:link`. Une seule entrée portant
 * trois alternatives laisserait deux des trois URL hors du sitemap.
 *
 * ⚠ Le garde-fou `estCheminLocalisable` est écrit ICI, en plus de celui d'`alternatesLangues` :
 * une source qui rendrait par erreur un chemin de console (`/app/…`) ferait sinon échouer la
 * génération avec le message d'`alternatesLangues`, qui parle de `hreflang` et non de sitemap.
 */
export function entreesLocalisees(page: PageIndexable): MetadataRoute.Sitemap {
  if (!estCheminLocalisable(page.chemin)) {
    throw new Error(
      `« ${page.chemin} » n'appartient pas à la surface publique localisée et n'a rien à faire ` +
        `dans le sitemap (segments non localisés : ${SEGMENTS_NON_LOCALISES.join(', ')}).`,
    );
  }

  const langues = page.langues ?? LOCALES_INDEXABLES;
  const { languages } = alternatesLangues(page.chemin, langues);

  return langues.map((locale) => ({
    url: absolu(cheminLocalise(page.chemin, locale)),
    alternates: { languages: languages as Record<string, string> },
    ...(page.lastModified !== undefined ? { lastModified: page.lastModified } : {}),
    ...(page.changeFrequency !== undefined ? { changeFrequency: page.changeFrequency } : {}),
    ...(page.priority !== undefined ? { priority: page.priority } : {}),
  }));
}

/**
 * Sépare les pages que le sitemap peut LOCALISER de celles qu'il ne peut pas — TCK-436, passe 2.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * CE QUE CETTE FONCTION EXISTE POUR EMPÊCHER, ET QUI EST ARRIVÉ
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * `/sitemap.xml` est passé de 200 à **500, zéro octet** dès que les profils y sont entrés. La
 * cause : quatre agents éligibles RÉELS portent un `username` contenant un point
 * (`owner.agency1` à `owner.agency4`), et {@link estCheminLocalisable} refuse tout chemin dont le
 * dernier segment ressemble à une extension de fichier. {@link entreesLocalisees} lève alors, et
 * comme {@link construireSitemap} traite la liste ENTIÈRE, **une seule URL de profil emportait le
 * catalogue de biens et les pages statiques avec elle**.
 *
 * ⚠ Le docblock de `src/app/sitemap.ts` affirmait « chaque source échoue SÉPARÉMENT ». **C'était
 * faux**, et précisément pour ce cas : le `try` par source couvre l'obtention des pages, pas leur
 * mise en forme. *Une isolation qui s'arrête avant l'étape qui lève n'isole rien.*
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * LE PRÉDICAT A ÉTÉ CORRIGÉ DEPUIS (2026-09-16) — LE FILET RESTE
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * `estCheminLocalisable` ne refuse plus qu'une liste FERMÉE d'extensions
 * (`EXTENSIONS_DE_FICHIERS`) : `owner.agency1` est localisable, sa fiche rend 200 avec titre et
 * canonique, et il entre au sitemap. Le déclencheur a été un retour d'administration —
 * `/agents/owner.agency4` rendait **404** en préproduction, le proxy ne voyant pas le chemin.
 * Les paragraphes qui suivent décrivent l'état d'avant ; la partition reste, parce qu'une source
 * peut encore rendre un chemin réellement non localisable (`/…/x.pdf`, `/app/…`).
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * POURQUOI ÉCARTER PLUTÔT QUE CORRIGER LE PRÉDICAT (état au 2026-08-28)
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * `estCheminLocalisable` refuse une extension finale pour une raison qui tient : c'est ce qui
 * empêche `/robots.txt`, `/sitemap.xml`, `/favicon.ico` d'être préfixés d'une langue par
 * `src/proxy.ts`. Mesuré : les quatre rendent `false`, comme les slugs pointés. Le prédicat ne
 * sait pas distinguer les deux familles, et le relâcher depuis ici toucherait le proxy, les
 * `hreflang` et le routage — bien au-delà de ce ticket.
 *
 * ⚠ **Le vrai défaut est en amont et il n'est pas de ce commit.** La FICHE `/agents/<slug>`
 * appelle `alternatesPubliques` dans son `generateMetadata`, qui lève sur ces mêmes chemins.
 * Mesuré le 2026-08-28 sur un serveur réel — et le résultat n'est pas celui qu'on déduit du
 * code :
 *
 *     /fr/agents/owner.agency1        → 200,  <title> absent,  canonical absente
 *     /fr/agents/thies-properties-owner-1 → 200,  <title> présent, canonical présente
 *
 * Next n'échoue donc PAS sur une exception de `generateMetadata` : il sert la page et **jette
 * ses métadonnées en silence**. La trace ne vit que dans le journal du serveur. *Un défaut qui
 * rend 200 et perd son titre est plus cher qu'un 500 : rien ne le signale.* Écarter ces pages du
 * sitemap reste juste — on n'annonce pas une URL sans titre ni canonique — mais c'est un
 * pansement sur un défaut qui vit ailleurs (TCK-434 / TCK-433), et le journal le nomme.
 *
 * ⚠ J'avais d'abord écrit « la fiche rend 500 », déduit du fait qu'`alternatesLangues` lève.
 * C'était une déduction, pas une mesure, et elle était fausse.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * L'EXCLUSION EST NOMMÉE, JAMAIS SILENCIEUSE
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * L'appelant journalise ce qui sort. C'est la même règle que {@link LIMITE_URL_PAR_SITEMAP} :
 * *un sitemap raccourci en silence est valide, plus court, et parfaitement muet sur ce qu'il
 * laisse dehors.*
 *
 * ⚠ Le prédicat employé ici est **le même appel** que celui d'`entreesLocalisees`, pas une copie :
 * une seconde condition écrite à la main divergerait, et la divergence rendrait soit un 500 (une
 * page passe le filtre et fait lever la mise en forme), soit une exclusion muette.
 */
export function partitionnerPagesLocalisables(pages: readonly PageIndexable[]): {
  readonly retenues: readonly PageIndexable[];
  readonly ecartees: readonly PageIndexable[];
} {
  const retenues: PageIndexable[] = [];
  const ecartees: PageIndexable[] = [];

  for (const page of pages) {
    (estCheminLocalisable(page.chemin) ? retenues : ecartees).push(page);
  }

  return { retenues, ecartees };
}

/**
 * TCK-598 — `&` échappé en `&amp;` dans `<loc>` et dans chaque `xhtml:link`.
 *
 * Next interpole les URL SANS échappement (`resolve-route-data.js` : `<loc>${item.url}</loc>`, et
 * `href="${languages[language]}"`). Les fiches n'en souffraient pas — leur slug est encodé
 * ({@link cheminDeFiche}). Les pages de ville et de quartier portent une requête
 * (`/properties?city=Dakar&location=Mermoz`) : leur `&` nu rendrait le fichier ENTIER invalide.
 * Le lecteur XML rend `&amp;` en `&` : l'URL lue est l'URL canonique, au caractère près.
 */
function echapperPourXml(entree: MetadataRoute.Sitemap[number]): MetadataRoute.Sitemap[number] {
  // Tout `&` : aucune URL n'arrive ici déjà échappée — elles sortent toutes de `URLSearchParams`,
  // qui encode le `&` d'une VALEUR en `%26`.
  const echappe = (url: string) => url.replaceAll('&', '&amp;');
  const languages = entree.alternates?.languages as Record<string, string> | undefined;
  return {
    ...entree,
    url: echappe(entree.url),
    ...(languages
      ? {
          alternates: {
            ...entree.alternates,
            languages: Object.fromEntries(Object.entries(languages).map(([l, u]) => [l, echappe(u)])),
          },
        }
      : {}),
  };
}

/** Le sitemap complet, une page devenant {@link LOCALES_INDEXABLES}`.length` entrées. */
export function construireSitemap(pages: readonly PageIndexable[]): MetadataRoute.Sitemap {
  const entrees = pages.flatMap(entreesLocalisees).map(echapperPourXml);

  if (entrees.length > LIMITE_URL_PAR_SITEMAP) {
    throw new Error(
      `Le sitemap porte ${entrees.length} URL pour une limite de ${LIMITE_URL_PAR_SITEMAP} ` +
        `(${pages.length} pages × ${LOCALES_INDEXABLES.length} langues). Découper par ` +
        `generateSitemaps() plutôt que tronquer : un sitemap tronqué est valide, plus court, et ` +
        // TCK-3021 — ne peut plus se déclencher que sur une tranche mal faite : les sources sont
        // découpées par `decouperEnFichiers` avant d'arriver ici.
        `muet sur ce qu'il laisse dehors.`,
    );
  }

  return entrees;
}

/**
 * Les segments servis aux robots bien qu'ils ne portent pas de langue.
 *
 * ⚠️ **Ne JAMAIS interdire `/_next`.** Ce sont le CSS et le JS du site : un moteur qui ne peut
 * pas les charger rend la page sans style ni contenu hydraté et juge ce qu'il voit. C'est la
 * raison pour laquelle {@link CHEMINS_INTERDITS_AUX_ROBOTS} se dérive de
 * {@link SEGMENTS_NON_LOCALISES} par SOUSTRACTION explicite plutôt que par recopie : la liste des
 * surfaces internes vit à un seul endroit (`src/i18n/routing.ts`), et l'exception est nommée.
 */
export const SEGMENTS_SERVIS_AUX_ROBOTS: readonly string[] = ['_next'];

/**
 * Ce que `robots.txt` interdit — dérivé de {@link SEGMENTS_NON_LOCALISES}, jamais recopié.
 *
 * DEUX règles par segment, `/app/` et `/app$` : le segment lui-même, et ce qu'il contient.
 * ⚠ TCK-926 (P34.05) — elles s'écrivaient `/app`, sans barre finale. Une règle `Disallow` se lit
 * par PRÉFIXE : `/app` interdisait aussi `/apple-icon.png`, l'icône Apple du site, servie à la
 * racine, et tout sosie (`/appartements`). Ce docblock affirmait qu'« aucune surface publique ne
 * commence par l'un de ces préfixes » : c'était vrai des pages, pas des fichiers. Le test
 * (`sitemap.test.ts`) confronte désormais les règles aux fichiers servis à la racine.
 */
export const CHEMINS_INTERDITS_AUX_ROBOTS: readonly string[] = SEGMENTS_NON_LOCALISES.filter(
  (segment) => !SEGMENTS_SERVIS_AUX_ROBOTS.includes(segment),
).flatMap((segment) => [`/${segment}/`, `/${segment}$`]);

// ════════════════════════════════════════════════════════════════════════════════════════════════
// L'INDEX DE SITEMAPS — TCK-3021 (ADR-0141 § 4)
// ════════════════════════════════════════════════════════════════════════════════════════════════

/**
 * Combien de PAGES tient un fichier : chacune y devient une entrée par langue, et le fichier ne
 * dépasse jamais {@link LIMITE_URL_PAR_SITEMAP} (AC1). 16 666 pages, soit 49 998 `<url>`.
 */
export const PAGES_PAR_FICHIER = Math.floor(LIMITE_URL_PAR_SITEMAP / LOCALES_INDEXABLES.length);

/**
 * Le chemin d'un fichier de l'index : `/sitemap-{source}.xml`, puis `?n={rang}` à partir du deuxième.
 *
 * ⚠ **À la RACINE, et pas sous un dossier** (`/sitemaps/…`) : un sitemap ne couvre que les URL de
 * son propre dossier (sitemaps.org, « Sitemap file location »), et un dossier racine sans
 * extension serait jugé localisable (`routing.test.ts`). Une route dynamique à la racine étant
 * interdite par `app/[locale]`, chaque source a son dossier statique, `src/app/sitemap-{source}.xml/`
 * (`index-de-sitemaps.test.ts` le tient). Le `.xml` final les tient hors du proxy (ADR-0026 § 2).
 */
export function cheminDuFichier(nomDeSource: string, rang: number): string {
  return `/sitemap-${nomDeSource}.xml${rang > 1 ? `?n=${rang}` : ''}`;
}

/** Découpe les pages d'une source en tranches de {@link PAGES_PAR_FICHIER}. Aucune page : aucune tranche. */
export function decouperEnFichiers<T>(pages: readonly T[]): readonly (readonly T[])[] {
  const tranches: T[][] = [];
  for (let i = 0; i < pages.length; i += PAGES_PAR_FICHIER) {
    tranches.push(pages.slice(i, i + PAGES_PAR_FICHIER));
  }
  return tranches;
}

/** La date la plus récente d'un fichier, pour le `<lastmod>` de l'index ; `undefined` sans date. */
export function dernierLastModified(entrees: MetadataRoute.Sitemap): string | undefined {
  let max: number | undefined;
  for (const { lastModified } of entrees) {
    if (lastModified === undefined) continue;
    const t = new Date(lastModified).getTime();
    if (!Number.isNaN(t) && (max === undefined || t > max)) max = t;
  }
  return max === undefined ? undefined : new Date(max).toISOString();
}

const ECHAPPEMENTS_XML: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

/**
 * Le XML de l'index (sitemaps.org, « Sitemap index »). Next n'en produit pas : `generateSitemaps`
 * sert `/sitemap/{id}.xml` et laisse `/sitemap.xml` sans index.
 */
export function xmlDeLIndex(fichiers: readonly { readonly loc: string; readonly lastModified?: string }[]): string {
  const echapper = (s: string) => s.replace(/[&<>"']/g, (c) => ECHAPPEMENTS_XML[c]!);
  const lignes = fichiers.map(
    ({ loc, lastModified }) =>
      `<sitemap>\n<loc>${echapper(loc)}</loc>\n${lastModified ? `<lastmod>${echapper(lastModified)}</lastmod>\n` : ''}</sitemap>`,
  );
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + lignes.join('\n')
    + (lignes.length > 0 ? '\n' : '')
    + '</sitemapindex>\n'
  );
}

/**
 * TCK-3021 (ADR-0141 § 4) — les robots que `robots.txt` NOMME, un bloc chacun, tous admis.
 *
 * Recherche (OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot, Applebot)
 * comme entraînement (GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, CCBot) : *pour un
 * nouvel entrant, être connu des modèles vaut plus que protéger des annonces déjà publiques.* Le
 * bloc `*` suffirait à les admettre ; les nommer rend la décision LISIBLE, et un robot nommé ne lit
 * QUE son bloc — d'où les mêmes `Disallow` répétés dans chacun.
 */
export const ROBOTS_NOMMES: readonly string[] = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Google-Extended',
  'Applebot',
  'Applebot-Extended',
  'CCBot',
];
