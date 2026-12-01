import { describe, expect, it } from 'vitest';

import { guidesDeLaLangue } from '@/lib/guides/contenu';

import { guidesDuLieu } from '../guides-du-lieu';

/** TCK-3028 (suite) — les guides liés d'une page de lieu : ce lieu ou sa ville, le lieu d'abord, quatre au plus. */
const guide = (slug: string, places: string[], updated = '2026-11-01') => ({
  slug,
  title: slug,
  updated,
  related: { places, guides: [] },
});

describe('guidesDuLieu', () => {
  const guides = [
    guide('ville-ancien', ['/places/dakar'], '2026-10-01'),
    guide('ville-recent', ['/places/dakar'], '2026-11-20'),
    guide('mermoz', ['/places/dakar/mermoz']),
    guide('ouakam', ['/places/dakar/ouakam']),
    guide('pikine', ['/places/pikine']),
    guide('aucun', []),
  ];

  it('un quartier : ses guides d’abord, puis ceux de sa ville (le plus récent d’abord) ; jamais un autre lieu', () => {
    expect(guidesDuLieu(guides, { ville: 'dakar', quartier: 'mermoz' }).map((g) => g.slug)).toEqual([
      'mermoz',
      'ville-recent',
      'ville-ancien',
    ]);
  });

  it('une ville : les guides de la ville seulement (pas ceux d’un de ses quartiers) ; borné', () => {
    expect(guidesDuLieu(guides, { ville: 'dakar' }).map((g) => g.slug)).toEqual(['ville-recent', 'ville-ancien']);
    expect(guidesDuLieu(guides, { ville: 'dakar' }, 1).map((g) => g.slug)).toEqual(['ville-recent']);
    expect(guidesDuLieu(guides, { ville: 'thies' })).toEqual([]);
  });

  it('sur les vrais guides du dépôt : Dakar en a, en français comme en anglais', async () => {
    for (const langue of ['fr', 'en'] as const) {
      const liés = guidesDuLieu(await guidesDeLaLangue(langue), { ville: 'dakar', quartier: 'mermoz' });
      expect(liés.length).toBeGreaterThan(0);
      for (const g of liés) expect(g.related.places).toContain('/places/dakar');
    }
  });
});
