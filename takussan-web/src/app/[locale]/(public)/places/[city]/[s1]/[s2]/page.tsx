import type { Metadata } from 'next';

import { PageDuLieu } from '@/components/public/lieu/PageDuLieu';
import { alternatesPubliques } from '@/lib/alternates';
import { metadonneesDuLieu } from '@/lib/places/metadonnees-du-lieu';
import type { PropsDuLieu } from '@/lib/places/page-du-lieu';

/**
 * TCK-3028 (ADR-0141 § 1) — une page de lieu (`/places/{ville}[/{quartier}][/{contrat}[/{type}]]`). Les quatre
 * profondeurs partagent `PageDuLieu` ; un dossier par profondeur plutôt qu'un attrape-tout, parce que Next
 * refuse une image de partage (`opengraph-image`) sous un segment attrape-tout.
 *
 * La métadonnée est rendue en objet LITTÉRAL (gardes `canonique-de-chaque-page`, `sitemap-couverture`) :
 * canonique et `hreflang` toujours, `noindex, follow` sous le seuil d'indexation de l'API.
 */
export async function generateMetadata(props: PropsDuLieu): Promise<Metadata> {
  const m = await metadonneesDuLieu(props);
  return {
    title: m.titre,
    description: m.description,
    alternates: alternatesPubliques(m.chemin, m.locale),
    ...(m.openGraph ? { openGraph: m.openGraph } : {}),
    ...(m.horsIndex ? { robots: { index: false, follow: true } } : {}),
  };
}

export default PageDuLieu;
