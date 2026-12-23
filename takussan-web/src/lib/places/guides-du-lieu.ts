import type { EnTeteDeGuide } from '@/lib/guides/contenu';

import { cheminDuLieu } from './lieux';

/** Quatre cartes au plus : une rangée au bureau (maquettes quartier A et ville A). */
export const GUIDES_DU_LIEU_MAX = 4;

/**
 * TCK-3028 (suite) — les guides liés d'une page de lieu : ceux dont `related.places` (TCK-3029, chemins
 * `/places/<ville>[/<quartier>]` sans langue) vise CE lieu ou SA VILLE. Ceux qui visent le lieu lui-même
 * d'abord, puis ceux de la ville ; dans chaque groupe, le plus récent d'abord (puis par titre).
 *
 * Module PUR : il reçoit les guides d'une langue (`guidesDeLaLangue`) ; la page ne l'appelle que dans une
 * langue des guides (fr, en) — sous `/wo`, aucun bloc (`/wo/guides/…` redirige vers le français).
 */
export function guidesDuLieu<G extends Pick<EnTeteDeGuide, 'slug' | 'title' | 'updated' | 'related'>>(
  guides: readonly G[],
  lieu: { readonly ville: string; readonly quartier?: string },
  max: number = GUIDES_DU_LIEU_MAX,
): readonly G[] {
  const propre = cheminDuLieu(lieu);
  const deLaVille = cheminDuLieu({ ville: lieu.ville });
  const rang = (g: G) => (g.related.places.includes(propre) ? 0 : g.related.places.includes(deLaVille) ? 1 : null);
  return guides
    .map((g) => ({ g, r: rang(g) }))
    .filter((x): x is { g: G; r: number } => x.r !== null)
    .sort((a, b) => a.r - b.r || b.g.updated.localeCompare(a.g.updated) || a.g.title.localeCompare(b.g.title))
    .slice(0, max)
    .map((x) => x.g);
}
