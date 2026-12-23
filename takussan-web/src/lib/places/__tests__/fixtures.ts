import type { CompteursDuLieu, LieuDto, QuartierDeLaVille, TexteDuLieu } from '../lieux';

/** TCK-3028 — des réponses de `GET /api/public/places/…` à la forme exacte de `PublicPlaceController`. */
const types = (n: Partial<Record<'apartment' | 'room' | 'house' | 'land' | 'commercial', number>> = {}) => ({
  apartment: 0, room: 0, house: 0, land: 0, commercial: 0, ...n,
});

export function compteurs(rentApartment = 4, saleHouse = 1): CompteursDuLieu {
  return {
    total: rentApartment + saleHouse,
    contracts: {
      rent: { total: rentApartment, types: types({ apartment: rentApartment }) },
      sale: { total: saleHouse, types: types({ house: saleHouse }) },
      'short-stay': { total: 0, types: types() },
    },
  };
}

export const TEXTE: TexteDuLieu = {
  locale: 'fr',
  intro: 'Mermoz est un quartier résidentiel calme, entre la corniche et la VDN.',
  body: '## Vivre à Mermoz\n\nDes rues **arborées** et des villas.\n\n- Écoles proches\n- [Voir Dakar](/places/dakar)',
  author_name: 'Équipe Takussan',
  signed_by_editorial_team: false,
  reviewed_by: 'Awa Ndiaye',
  reviewed_at: '2026-11-20T10:00:00+00:00',
  published_at: '2026-11-20T10:00:00+00:00',
  updated_at: '2026-11-21T10:00:00+00:00',
};

export function quartierDeVille(nom: string, slug: string, total = 5, indexable = true): QuartierDeLaVille {
  return { id: slug.length, name: nom, slug, photo: null, counts: compteurs(total, 0), indexable };
}

export function mermoz(surcharges: Partial<LieuDto> = {}): LieuDto {
  return {
    type: 'neighborhood',
    id: 12,
    name: 'Mermoz',
    slug: 'mermoz',
    city: { name: 'Dakar', slug: 'dakar' },
    region: { name: 'Dakar', slug: 'dakar' },
    latitude: 14.7,
    longitude: -17.47,
    photo: null,
    counts: compteurs(4, 1),
    indexable: true,
    indexable_facets: [],
    text: TEXTE,
    neighborhoods: null,
    agencies: [],
    canonical: null,
    ...surcharges,
  };
}

export function dakar(surcharges: Partial<LieuDto> = {}): LieuDto {
  return {
    type: 'city',
    id: 1,
    name: 'Dakar',
    slug: 'dakar',
    city: null,
    region: { name: 'Dakar', slug: 'dakar' },
    latitude: 14.69,
    longitude: -17.44,
    photo: null,
    counts: compteurs(30, 10),
    indexable: true,
    indexable_facets: [{ contract: 'rent', type: null, count: 30 }],
    text: null,
    neighborhoods: [quartierDeVille('Mermoz', 'mermoz'), quartierDeVille('Sacré-Cœur', 'sacre-coeur'), quartierDeVille('Rent', 'rent-quartier')],
    agencies: [],
    canonical: null,
    ...surcharges,
  };
}
