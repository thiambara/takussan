import type { CaseDeLIndice, MetaDeLIndice, ReponseDeLIndice } from '../indice';

/** TCK-3032 — des cases de l'indice à la forme exacte de `PublicMarketIndexController::formater()`. */
export const META: MetaDeLIndice = {
  measure: 'asking_prices',
  method_version: 1,
  threshold: 10,
  window_days: 90,
  license: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', attribution: 'Indice Takussan' },
  period: '2026-11',
  first_period: '2026-06',
};

const DAKAR = { type: 'city' as const, id: 1, name: 'Dakar', slug: 'dakar', city: null };
const MERMOZ = { type: 'neighborhood' as const, id: 7, name: 'Mermoz', slug: 'mermoz', city: { name: 'Dakar', slug: 'dakar' } };

export function caseDe(surcharge: Partial<CaseDeLIndice> = {}): CaseDeLIndice {
  return {
    period: '2026-11',
    method_version: 1,
    place: MERMOZ,
    contract: 'rent',
    type_group: 'apartment',
    bedrooms: 2,
    metric: 'monthly_rent',
    currency: 'XOF',
    median: 550000,
    q1: 480000,
    q3: 650000,
    sample_size: 21,
    ...surcharge,
  };
}

/** Une case PUBLIÉE par lieu et contrat, plus une case SOUS LE SEUIL aux valeurs reconnaissables (987 654, 7 annonces). */
export const PUBLIEE_MERMOZ = caseDe();
export const PUBLIEE_DAKAR = caseDe({ place: DAKAR, bedrooms: null, median: 400000, q1: 300000, q3: 520000, sample_size: 64 });
export const PUBLIEE_VENTE = caseDe({ contract: 'sale', type_group: 'land', bedrooms: null, metric: 'price_per_sqm', median: 125000, q1: 90000, q3: 160000, sample_size: 12 });
export const SOUS_LE_SEUIL = caseDe({ type_group: 'house', bedrooms: 4, median: 987654, q1: 900000, q3: 1100000, sample_size: 7 });

/** La réponse de l'API… avec une case sous le seuil qu'elle ne devrait jamais servir (le filtre du front la retient). */
export const REPONSE: ReponseDeLIndice = { data: [PUBLIEE_DAKAR, PUBLIEE_MERMOZ, PUBLIEE_VENTE, SOUS_LE_SEUIL], meta: META };

export const REPONSE_VIDE: ReponseDeLIndice = { data: [], meta: { ...META, period: null } };
