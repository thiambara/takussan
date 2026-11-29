import type { MetadataRoute } from 'next';

import { cheminCanoniqueDeLaListe, domainesStatiques } from '@/lib/canonique';
import { contractTypeValues } from '@/lib/enums/property';
import {
  quartiersDeLaVille,
  replie,
  SEUIL_QUARTIER_INDEXABLE,
  SEUIL_VILLE_INDEXABLE,
  villesAvecComptes,
} from '@/lib/queries/facettes';
import { listerBiensDuSitemap, listerProfilsDuSitemap } from '@/lib/queries/sitemap-catalogue';
import { RESSOURCES_DE_PROFIL } from '@/lib/queries/public-profiles';
import {
  PAGES_STATIQUES_INDEXABLES,
  type PageIndexable,
  type SourceDeSitemap,
  cheminDeFiche,
  cheminDeProfil,
  construireSitemap,
  cheminDuFichier,
  decouperEnFichiers,
  partitionnerPagesLocalisables,
} from '@/lib/sitemap';

/**
 * Les sources du sitemap et leur découpe en fichiers — TCK-431, puis TCK-3021 (index de sitemaps).
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * D'UN FICHIER À UN INDEX
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Jusqu'à TCK-3021, `src/app/sitemap.ts` rendait UN fichier et levait au-delà de 50 000 URL.
 * `/sitemap.xml` est désormais un INDEX (`src/app/sitemap.xml/route.ts`) qui nomme un fichier par
 * source et par tranche de `PAGES_PAR_FICHIER` pages (`src/app/sitemap-{source}.xml/route.ts`, `cheminDuFichier`).
 * Le plafond du protocole est tenu par la DÉCOUPE, plus par une exception ; `construireSitemap`
 * garde la sienne, qui ne peut plus se déclencher que sur une tranche mal faite.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * LA DÉGRADATION EST DÉLIBÉRÉE, ET ELLE N'EST PAS SILENCIEUSE
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Une API injoignable ne fait pas tomber le sitemap : la source en panne est ÉCRITE au journal et
 * absente de l'index, les autres restent (TCK-288, TCK-436). Chaque source échoue séparément, et
 * le tri des pages localisables est DANS la boucle de chaque source ({@link lirePagesDeLaSource}) :
 * *une isolation qui s'arrête avant l'étape qui lève n'isole rien* (TCK-436, passe 2).
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * DONNÉES EN CACHE UNE HEURE — P34.02, ADR-0069 § 3
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Les routes sont rendues à la demande (l'origine du site se lit à l'exécution) ; ce sont les
 * appels à l'API qui sont partagés une heure (`next: { revalidate: 3600 }` sur chacun). L'index
 * lit toutes les sources, un fichier ne relit que la sienne.
 */

/**
 * Les sources d'URL, dans l'ordre de l'index — le point d'extension nommé par TCK-431.
 *
 * Une source neuve s'écrit ici, et la route dynamique qu'elle alimente cite son nom dans
 * `ROUTES_DYNAMIQUES_PUBLIQUES` (`src/lib/sitemap.ts`) : le test de couverture le tient.
 */
export const SOURCES: readonly SourceDeSitemap[] = [
  {
    nom: 'pages-statiques',
    pages: async () => PAGES_STATIQUES_INDEXABLES,
  },
  {
    nom: 'catalogue',
    pages: async () => {
      const biens = await listerBiensDuSitemap();
      return biens.map(
        (bien): PageIndexable => ({
          chemin: cheminDeFiche(bien.slug),
          ...(bien.updated_at ? { lastModified: bien.updated_at } : {}),
          changeFrequency: 'weekly',
          priority: 0.8,
        }),
      );
    },
  },
  // TCK-598 (V14) — les pages de VILLE et de QUARTIER de la liste. Chaque chemin est produit par
  // `cheminCanoniqueDeLaListe` elle-même, avec les mêmes domaines que la page : le sitemap annonce
  // exactement les canoniques, jamais une variante. Aucun `lastModified` : la liste n'a pas de
  // date, et une date inventée est pire qu'une date absente. (TCK-3028 la remplacera par les pages
  // `/places`, ADR-0141 § 1.)
  {
    nom: 'quartiers-et-villes',
    pages: async () => {
      // P35.04 — une entrée par ville repliée, la plus fréquente ; P35.05 — seulement les villes
      // qui atteignent `SEUIL_VILLE_INDEXABLE`.
      const villes = (await villesAvecComptes()).filter(
        (v, i, toutes) =>
          toutes.findIndex((w) => replie(w.value) === replie(v.value)) === i && v.count >= SEUIL_VILLE_INDEXABLE,
      );
      const domaineDesVilles = new Map(villes.map((v) => [replie(v.value), v.value]));
      const pages: PageIndexable[] = [];

      for (const { value: ville, count, contracts } of villes) {
        const quartiers = count >= SEUIL_QUARTIER_INDEXABLE ? await quartiersDeLaVille(ville) : null;
        const domaines = { ...domainesStatiques(), villes: domaineDesVilles, quartiers };

        pages.push({
          chemin: cheminCanoniqueDeLaListe(new URLSearchParams({ city: ville }), domaines),
          changeFrequency: 'daily',
          priority: 0.6,
        });
        for (const contrat of contractTypeValues) {
          if ((contracts?.[contrat] ?? 0) < SEUIL_VILLE_INDEXABLE) continue;
          pages.push({
            chemin: cheminCanoniqueDeLaListe(new URLSearchParams({ contract_type: contrat, city: ville }), domaines),
            changeFrequency: 'daily',
            priority: 0.5,
          });
        }
        for (const quartier of quartiers?.values() ?? []) {
          pages.push({
            chemin: cheminCanoniqueDeLaListe(new URLSearchParams({ city: ville, location: quartier }), domaines),
            changeFrequency: 'daily',
            priority: 0.5,
          });
        }
      }

      return pages;
    },
  },
  // TCK-436 — les deux annuaires de profils, par l'endpoint d'INDEX, qui applique déjà la règle
  // d'éligibilité. TCK-3021 — avec leur `lastModified` : la date du portefeuille public (et de la
  // fiche d'agence), servie par l'API (`App\Services\Seo\DatesDeProfil`) ; absente, aucune date.
  ...(['agencies', 'agents'] as const).map(
    (ressource): SourceDeSitemap => ({
      nom: ressource === 'agencies' ? 'agences' : 'agents',
      pages: async () => {
        const profils = await listerProfilsDuSitemap(ressource);
        return profils.map(
          ({ slug, updated_at }): PageIndexable => ({
            chemin: cheminDeProfil(RESSOURCES_DE_PROFIL[ressource].chemin, slug),
            ...(updated_at ? { lastModified: updated_at } : {}),
            changeFrequency: 'weekly',
            priority: 0.6,
          }),
        );
      },
    }),
  ),
  // TCK-3021 — RÉSERVÉES, vides : les guides (TCK-3029) et l'indice des prix (TCK-3031) rempliront
  // ces deux sources. Une source vide n'a aucun fichier, donc aucune entrée dans l'index : rien
  // n'annonce un `<urlset>` vide.
  { nom: 'guides', pages: async () => [] },
  { nom: 'indice', pages: async () => [] },
];

/** Combien de chemins écartés sont NOMMÉS dans le journal avant de basculer sur un compte. */
const ECARTS_NOMMES_MAX = 20;

/**
 * Les pages localisables d'une source, ou `null` si elle est en panne — les deux cas ÉCRITS au
 * journal, jamais tus. Le pourquoi de l'écart : `partitionnerPagesLocalisables` (`src/lib/sitemap.ts`).
 */
export async function lirePagesDeLaSource(source: SourceDeSitemap): Promise<readonly PageIndexable[] | null> {
  try {
    const { retenues, ecartees } = partitionnerPagesLocalisables(await source.pages());

    if (ecartees.length > 0) {
      const nommes = ecartees.slice(0, ECARTS_NOMMES_MAX).map((p) => p.chemin);
      const reste = ecartees.length - nommes.length;
      console.error(
        `[sitemap] source « ${source.nom} » — ${ecartees.length} page(s) écartée(s), `
          + `non localisables : ${nommes.join(', ')}`
          + `${reste > 0 ? ` … et ${reste} de plus` : ''}`,
      );
    }

    return retenues;
  } catch (err) {
    // Nommer la source : « le sitemap est court » n'apprend rien, « la source `catalogue` a
    // échoué » dit où chercher.
    console.error(`[sitemap] source « ${source.nom} » indisponible — ses URL sont absentes.`, err);
    return null;
  }
}

/** Un fichier de l'index : sa source, son rang (à partir de 1), son chemin et ses entrées `<url>`. */
export type FichierDeSitemap = {
  readonly source: string;
  readonly rang: number;
  readonly chemin: string;
  readonly entrees: MetadataRoute.Sitemap;
};

function fichiersDeLaSource(source: SourceDeSitemap, pages: readonly PageIndexable[]): FichierDeSitemap[] {
  return decouperEnFichiers(pages).map((tranche, i) => ({
    source: source.nom,
    rang: i + 1,
    chemin: cheminDuFichier(source.nom, i + 1),
    entrees: construireSitemap(tranche),
  }));
}

/** Tous les fichiers de l'index, source par source ; une source en panne ou vide n'en a aucun. */
export async function fichiersDuSitemap(): Promise<readonly FichierDeSitemap[]> {
  const fichiers: FichierDeSitemap[] = [];
  for (const source of SOURCES) {
    const pages = await lirePagesDeLaSource(source);
    if (pages !== null) fichiers.push(...fichiersDeLaSource(source, pages));
  }
  return fichiers;
}

/**
 * UN fichier, en ne lisant que sa source. `'inconnu'` : aucune source ni tranche de ce rang (404) ;
 * `'indisponible'` : la source est en panne (503 — un `<urlset>` vide serait valide et faux).
 */
export async function fichierDuSitemap(
  nomDeSource: string,
  rang: number,
): Promise<FichierDeSitemap | 'inconnu' | 'indisponible'> {
  const source = SOURCES.find((s) => s.nom === nomDeSource);
  if (!source || !Number.isInteger(rang) || rang < 1) return 'inconnu';

  const pages = await lirePagesDeLaSource(source);
  if (pages === null) return 'indisponible';

  return fichiersDeLaSource(source, pages)[rang - 1] ?? 'inconnu';
}
