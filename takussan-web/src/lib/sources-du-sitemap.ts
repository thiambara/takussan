import type { MetadataRoute } from 'next';

import { cheminDuLieu } from '@/lib/places/lieux';
import { listerLieuxDuSitemap } from '@/lib/queries/places';
import { chargerLesGuides } from '@/lib/guides/contenu';
import { LANGUES_DES_GUIDES } from '@/lib/guides/langues';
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
  // TCK-3028 (ADR-0141 § 1, § 2) — les PAGES DE LIEU `/places/…`, depuis `GET /api/public/places`, qui
  // n'énumère que les lieux indexables (texte relu publié OU ≥ 3 annonces) et, pour chacun, ses facettes
  // indexables (≥ 5 annonces). Le front ne rejuge RIEN : un seuil recopié ici annoncerait une page que sa
  // propre métadonnée déclare `noindex`. Remplace les pages de ville et de quartier de la liste (TCK-598) :
  // `/properties?city=…` redirige désormais en 301 vers ces chemins. Le nom de la source (donc du fichier
  // `/sitemap-quartiers-et-villes.xml`) est gardé.
  {
    nom: 'quartiers-et-villes',
    pages: async () => {
      const pages: PageIndexable[] = [];
      for (const lieu of await listerLieuxDuSitemap()) {
        const base = { ville: lieu.city, ...(lieu.neighborhood ? { quartier: lieu.neighborhood } : {}) };
        const date = lieu.lastmod ? { lastModified: lieu.lastmod } : {};
        pages.push({
          chemin: cheminDuLieu(base),
          ...date,
          changeFrequency: 'daily',
          priority: lieu.neighborhood ? 0.6 : 0.7,
          // TCK-3124 — les langues où CETTE page est indexable : un texte anglais seul ne sert que `/en`.
          langues: lieu.indexable_locales,
        });
        for (const facette of lieu.indexable_facets) {
          pages.push({
            chemin: cheminDuLieu({ ...base, contrat: facette.contract, ...(facette.type ? { type: facette.type } : {}) }),
            ...date,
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
  // TCK-3029 — les guides (`content/guides/`), `fr` et `en` seulement ; `lastmod` = `updated`, la date
  // de la relecture, la même dans les deux langues (la garde l'exige). Un guide invalide fait lever
  // le chargeur : la source est alors en panne et NOMMÉE au journal, jamais annoncée à moitié.
  {
    nom: 'guides',
    pages: async () =>
      [...(await chargerLesGuides()).entries()].map(
        ([slug, { fr }]): PageIndexable => ({
          chemin: `/guides/${encodeURIComponent(slug)}`,
          lastModified: fr.updated,
          changeFrequency: 'monthly',
          priority: 0.6,
          langues: LANGUES_DES_GUIDES,
        }),
      ),
  },
  // TCK-3021 — RÉSERVÉE, vide. TCK-3032 : les deux pages de l'indice (`/price-index`, `…/method`) sont des
  // routes STATIQUES, donc dans `PAGES_STATIQUES_INDEXABLES` (le test de couverture l'exige) — pas ici, où
  // elles seraient annoncées deux fois. Une source vide n'a aucun fichier, donc aucune entrée dans l'index.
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
