import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';

import type { Locale } from '@/i18n/config';
import { LOCALE_OPEN_GRAPH } from '@/lib/partage/locale-open-graph';
import { resumePourMeta } from '@/lib/resume-pour-meta';

import { cleDuTitre, nomDuLieu } from './lieux';
import { type PropsDuLieu, pageDuLieu } from './page-du-lieu';

export type MetadonneesDuLieu = {
  readonly titre: string;
  readonly description?: string;
  /** Le chemin CANONIQUE, sans langue — celui de la canonique ET des trois `hreflang`. */
  readonly chemin: string;
  readonly locale: Locale;
  /** `noindex, follow` : sous le seuil de l'API, au-delà de la dernière page, ou API en panne. */
  readonly horsIndex: boolean;
  readonly openGraph?: { title: string; description?: string; type: 'website'; siteName: string; locale: string };
};

/**
 * Les métadonnées d'une page de lieu, que chaque `page.tsx` rend en objet LITTÉRAL (les gardes
 * `canonique-de-chaque-page` et `sitemap-couverture` lisent le littéral, pas cet appel).
 *
 * - `horsIndex` lit `indexable` / `indexable_facets` de l'API, jamais un seuil recopié.
 * - La canonique est le chemin aux slugs de l'API, plus `?page=N` au-delà de la première ; le tri n'existe pas
 *   sur une page de lieu, aucun autre paramètre n'y entre.
 * - Les `hreflang` nomment les trois langues : l'interface est traduite, seul le texte reste en français sous
 *   `/wo` (ADR-0141 § 5).
 */
export async function metadonneesDuLieu(props: PropsDuLieu): Promise<MetadonneesDuLieu> {
  const donnees = await pageDuLieu(props, await getLocale());
  if (donnees.etat === 'introuvable') notFound();
  const t = await getTranslations('places');

  if (donnees.etat === 'indisponible') {
    return { titre: t('unavailable.title'), chemin: donnees.chemin, locale: donnees.locale, horsIndex: true };
  }
  if (donnees.etat === 'fusionne') {
    return { titre: t('unavailable.title'), chemin: donnees.cible, locale: donnees.locale, horsIndex: true };
  }

  const { lieu, demande, locale, compte } = donnees;
  const titre = t(cleDuTitre(demande.contrat, demande.type), { place: nomDuLieu(lieu, true) });
  // TCK-3132 — une page de contrat ou de type dit ce qu'elle liste : son titre et son compte.
  const description =
    (demande.contrat
      ? compte > 0 ? t('facetMetaDescription', { title: titre, count: compte }) : undefined
      : resumePourMeta(lieu.text?.intro))
    ?? t('metaDescription', { count: compte, place: nomDuLieu(lieu, true) });
  return {
    titre,
    description,
    chemin: donnees.chemin,
    locale,
    horsIndex: donnees.horsIndex,
    // L'image vient de `opengraph-image.tsx` voisin (TCK-3023) ; cet objet remplace celui du layout public.
    openGraph: { title: titre, description, type: 'website', siteName: 'Takussan', locale: LOCALE_OPEN_GRAPH[locale] },
  };
}
