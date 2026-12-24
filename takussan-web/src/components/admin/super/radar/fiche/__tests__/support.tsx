/**
 * TCK-3066 — les fixtures et le montage de la fiche annonce du Radar, au harnais du dépôt (`rendre`, `doublerLApi`) :
 * aucun module de requêtes doublé, la fiche lit et écrit par le vrai client, contre le BFF `/api/super-admin/radar/…`
 * que la doublure ramène au chemin Laravel `/api/admin/radar/…`.
 */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/api';
import { ToastProvider, Toaster } from '@/components/ui/toast';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import type { ApiSimulee, AppelSimule } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import type { LocaleDeTest } from '@/test/intl';
import { rendre } from '@/test/rendu';
import type { GlobalSearchHit } from '@/lib/queries/super-admin-coque';
import type { RadarExtracted, RadarListingDetail, RadarMatch, RadarMatchesResponse } from '@/types/radar';
import { RadarListingFiche } from '../RadarListingFiche';

export const TEXTE = 'Appartement F3 à louer aux Almadies.\nLoyer : 350 000 FCFA par mois.\nContact via WhatsApp.';

export const EXTRACTED: RadarExtracted = {
  title: { value: 'Appartement F3', confidence: 'high', evidence: 'Appartement F3 à louer', flags: [] },
  property_type: { value: 'apartment', confidence: 'high', evidence: 'Appartement', flags: [] },
  contract: { value: 'rent', confidence: 'high', evidence: 'à louer', flags: [] },
  price: { value: 350000, confidence: 'high', evidence: 'Loyer : 350 000 FCFA', flags: [], raw: '350 000 FCFA', period: 'monthly' },
  rent_period: { value: 'monthly', confidence: 'medium', evidence: 'par mois', flags: [] },
  bedrooms: { value: 3, confidence: 'high', evidence: 'F3', flags: [] },
  neighborhood: {
    value: 'Almadies',
    confidence: 'high',
    evidence: 'aux Almadies',
    flags: [],
    neighborhood_id: null,
    suggestions: [{ id: 12, name: 'Almadies', city: 'Dakar' }],
  },
  advertiser_nature: { value: 'unknown', confidence: 'low', evidence: null, flags: [] },
  nature_signals: [],
  phones: ['+221771234567'],
  phones_dropped: ['+221761112233'],
};

export function fiche(partiel: Partial<RadarListingDetail> = {}): RadarListingDetail {
  return {
    id: 42,
    source_kind: 'text',
    source_site: 'whatsapp',
    source_url: null,
    extracted: EXTRACTED,
    stage: 'extracted',
    stage_reason: null,
    created_at: '2026-10-27T10:00:00+00:00',
    updated_at: '2026-10-27T10:05:00+00:00',
    radar_advertiser_id: null,
    raw_text: TEXTE,
    photo_urls: [],
    extracted_at: '2026-10-27T10:01:00+00:00',
    property_id: null,
    duplicate_of_listing_id: null,
    duplicate_of_property_id: null,
    photo_fingerprints: { status: 'none', total: 0, done: 0 },
    neighborhood_link: null,
    advertiser: null,
    ...partiel,
  };
}

export const BIEN_PUBLIC: RadarMatch = {
  kind: 'property',
  id: 7,
  strength: 'high',
  signals: [
    { signal: 'phone', strength: 'medium' },
    { signal: 'photo', strength: 'high', distance: 1 },
  ],
  target: {
    title: 'Villa aux Almadies',
    price: 450000,
    bedrooms: 3,
    neighborhood: 'Almadies',
    status: 'published',
    is_public: true,
    slug: 'villa-aux-almadies',
    reference_number: 'TKS-0007',
    thumbnail_url: 'https://cdn.test/bien-7.jpg',
  },
};

export const BIEN_PRIVE: RadarMatch = {
  kind: 'property',
  id: 8,
  strength: 'medium',
  signals: [{ signal: 'neighborhood_price_bedrooms', strength: 'medium', price_gap: 0.02 }],
  target: {
    title: 'Brouillon Mermoz',
    price: 350000,
    bedrooms: 3,
    neighborhood: 'Mermoz',
    status: 'draft',
    is_public: false,
    slug: 'brouillon-mermoz',
    reference_number: 'TKS-0008',
    thumbnail_url: null,
  },
};

export const ANNONCE: RadarMatch = {
  kind: 'listing',
  id: 51,
  strength: 'low',
  signals: [{ signal: 'neighborhood_price_bedrooms', strength: 'low', price_gap: 0.1 }],
  target: { title: 'F3 Almadies (autre site)', price: 360000, stage: 'extracted', source_site: 'coinafrique', thumbnail_url: null },
};

export const AUCUNE_EMPREINTE = { status: 'none', total: 0, done: 0 } as const;

export function reponseMatches(matches: RadarMatch[], photos: RadarMatchesResponse['data']['photos'] = AUCUNE_EMPREINTE): RadarMatchesResponse {
  return { data: { photos, matches } };
}

/** Des réponses servies dans l'ordre, la dernière répétée ; une `ApiError` de la file part en refus. */
export function enSuite<T>(...reponses: (T | ApiError)[]): () => T {
  let rang = 0;
  return () => {
    const reponse = reponses[Math.min(rang, reponses.length - 1)]!;
    rang += 1;
    if (reponse instanceof ApiError) throw reponse;
    return reponse;
  };
}

/** Le chemin Laravel d'une route de la fiche (le BFF `/api/super-admin/…` y est ramené par la doublure). */
export const cheminFiche = (id: number, suite = '') => `/api/admin/radar/listings/${id}${suite}`;
export const LISTE = '/api/admin/radar/listings';

export const VILLES = [{ id: 1, region_id: 1, name: 'Dakar', slug: 'dakar', latitude: null, longitude: null }];
export const QUARTIERS = [{ id: 12, city_id: 1, name: 'Almadies', slug: 'almadies', latitude: null, longitude: null, status: 'approved' }];

export interface OptionsDeFiche {
  readonly locale?: LocaleDeTest;
  readonly gestes?: PlatformAbilities;
  /** La réponse des rapprochements, ou son producteur (`enSuite(…)` pour une suite de réponses). */
  readonly matches?: RadarMatchesResponse | ((appel: AppelSimule) => RadarMatchesResponse);
  readonly quartiers?: readonly object[];
}

/** L'état du serveur d'essai, que les tests font évoluer : la fiche relue, la suivante, les listes de la recherche. */
export interface ServeurDeFiche {
  courant: RadarListingDetail;
  /** L'identifiant que rend la lecture de la suivante (`fields[radar_listings]=id`) ; `null` : plus rien à relire. */
  suivante: number | null;
  /** Les annonces que rend la recherche du doublon (`filter[search]`), l'annonce ouverte comprise si on l'y met. */
  annonces: { id: number; title: string }[];
  /** Les résultats de la recherche globale (`/api/admin/search`). */
  recherche: GlobalSearchHit[];
}

/**
 * Monte la fiche : les LECTURES qu'elle fait sont servies ici (la fiche, ses rapprochements, la suivante, la
 * recherche du doublon, le référentiel géographique), jamais le tableau du Radar ni un geste d'écriture — un geste
 * se déclare dans le test, et une écriture non déclarée fait échouer le test.
 */
export async function rendreFiche(api: ApiSimulee, detail: RadarListingDetail, options: OptionsDeFiche = {}) {
  const { locale = 'fr', gestes = SUPER_ADMIN, matches = reponseMatches([]), quartiers = QUARTIERS } = options;
  const serveur: ServeurDeFiche = { courant: detail, suivante: 99, annonces: [], recherche: [] };
  api.sur('GET', cheminFiche(detail.id), () => ({ data: serveur.courant }));
  api.sur('GET', cheminFiche(detail.id, '/matches'), matches);
  api.sur('GET', LISTE, (appel) => {
    if (appel.requete.get('fields[radar_listings]') === 'id') {
      // La fiche ouverte peut encore être `extracted` au moment de la lecture : elle vient en tête, le client l'écarte.
      const lignes = [{ id: serveur.courant.id }, ...(serveur.suivante === null ? [] : [{ id: serveur.suivante }])];
      return { data: lignes, meta: { total: lignes.length, per_page: 2, current_page: 1, last_page: 1 } };
    }
    return {
      data: serveur.annonces.map(({ id, title }) => ({ id, stage: 'extracted', extracted: { title: { value: title } } })),
      meta: { total: serveur.annonces.length, per_page: 6, current_page: 1, last_page: 1 },
    };
  });
  api.sur('GET', '/api/admin/search', () => ({ data: serveur.recherche }));
  api.sur('GET', '/api/public/geo/cities', { data: VILLES });
  api.sur('GET', '/api/public/geo/neighborhoods', (appel) => ({ data: appel.requete.get('city') === '1' ? quartiers : [] }));

  const rendu = rendre(<ToastProvider><RadarListingFiche id={detail.id} /><Toaster /></ToastProvider>, { compte: { utilisateur: { id: 179, roles: [] } }, locale, gestes });
  await screen.findByTestId('radar-fiche');
  return { serveur, user: userEvent.setup(), queryClient: rendu.client };
}

/** Les écritures parties, dans l'ordre du journal : `PATCH /api/admin/radar/listings/42`, `POST …/review`… */
export function ecritures(api: ApiSimulee): string[] {
  return api.appels().filter((a) => a.methode !== 'GET').map((a) => `${a.methode} ${a.chemin}`);
}
