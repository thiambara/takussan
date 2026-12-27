import { beforeEach, describe, expect, it, vi } from 'vitest';

import { origineSite } from '@/lib/alternates';
import { dakar, quartierDeVille } from '@/lib/places/__tests__/fixtures';
import type { LieuDuSitemap } from '@/lib/places/lieux';

/**
 * TCK-916 (P35.02), puis TCK-3028 — les liens « Quartiers de <ville> » d'une page de ville de la liste.
 *
 * Décision du porteur : chaque lien vise « une canonique présente au sitemap ». Depuis TCK-3028, ce sont les pages
 * de quartier `/places/…` que l'API déclare indexables ; le test joue la source du sitemap sur LA MÊME réponse de
 * l'API et exige chaque lien rendu dans ses URL.
 */
const api = vi.hoisted(() => ({ resoudreLieuParNoms: vi.fn(), listerLieuxDuSitemap: vi.fn() }));

vi.mock('@/lib/queries/places', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/queries/places')>()),
  resoudreLieuParNoms: api.resoudreLieuParNoms,
  listerLieuxDuSitemap: api.listerLieuxDuSitemap,
}));
vi.mock('@/lib/queries/sitemap-catalogue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/queries/sitemap-catalogue')>()),
  listerBiensDuSitemap: async () => [],
  listerProfilsDuSitemap: async () => [],
}));

const { liensDesQuartiers } = await import('@/lib/liens-de-lieu');

const VILLE = dakar({
  neighborhoods: [quartierDeVille('Ngor', 'ngor'), quartierDeVille('Mermoz', 'mermoz'), quartierDeVille('Yoff', 'yoff', 1, false)],
});
const SITEMAP: LieuDuSitemap[] = ['ngor', 'mermoz'].map((q) => ({
  type: 'neighborhood',
  city: 'dakar',
  neighborhood: q,
  text_locales: [],
  indexable_locales: ['fr', 'en', 'wo'],
  listings_count: 5,
  lastmod: null,
  indexable_facets: [],
}));

beforeEach(() => {
  api.resoudreLieuParNoms.mockReset();
  api.resoudreLieuParNoms.mockResolvedValue({ ville: VILLE, quartier: null });
  api.listerLieuxDuSitemap.mockReset();
  api.listerLieuxDuSitemap.mockResolvedValue(SITEMAP);
});

describe('liensDesQuartiers', () => {
  it('AC1 — un lien par quartier INDEXABLE (selon l’API), vers sa page de lieu, triés par nom', async () => {
    expect(await liensDesQuartiers('Dakar')).toEqual([
      { libelle: 'Mermoz', href: '/places/dakar/mermoz' },
      { libelle: 'Ngor', href: '/places/dakar/ngor' },
    ]);
    expect(api.resoudreLieuParNoms).toHaveBeenCalledWith('Dakar');
  });

  it('AC1 — chaque lien est une page présente au sitemap', async () => {
    const liens = await liensDesQuartiers('Dakar');
    const urls = new Set(
      (await (await import('@/lib/sources-du-sitemap')).fichiersDuSitemap()).flatMap((f) => f.entrees).map((e) => e.url),
    );

    expect(liens.length).toBeGreaterThan(0);
    for (const { href } of liens) expect(urls).toContain(`${origineSite()}/fr${href}`);
  });

  it('AC2 — ville que l’API ne résout pas : aucun lien', async () => {
    api.resoudreLieuParNoms.mockResolvedValue(null);
    expect(await liensDesQuartiers('Dakar')).toEqual([]);
  });
});
