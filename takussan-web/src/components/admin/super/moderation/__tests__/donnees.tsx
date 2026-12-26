/**
 * TCK-3052 — le jeu de la maquette `console-moderation` (a), à la forme de `ModerationDossierPresenter` (TCK-3050) :
 * un doublon ×4, un bien signalé 3 fois, un bien à valider, un doublon pris par Awa Sarr ; un avis signalé, un avis
 * suspect. Partagé par les tests de la file.
 */
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import type { BienDuDossier, DossierDeModeration, FileDeModerationResponse } from '@/lib/queries/moderation-dossiers';

export const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
export const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.agencies.view', 'platform.users.view', 'platform.moderation.view'],
};
export const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.agencies.view'],
  // Ce que rend l'API : la modération s'ouvre dès le niveau support.
  minimum_levels: { 'platform.moderation.view': 'support' },
};
export const COMPTE = { utilisateur: { id: 1, roles: ['super_admin'] } };

const MAINTENANT = Date.now();
const iso = (minutesAvant: number) => new Date(MAINTENANT - minutesAvant * 60_000).toISOString();

export function bien(id: number, titre: string, extra: Partial<BienDuDossier> = {}): BienDuDossier {
  return {
    id,
    title: titre,
    reference: `PR-${id}`,
    type: 'villa',
    transaction: 'sale',
    price: 185_000_000,
    currency: 'XOF',
    rent_period: null,
    surface: 320,
    address_line: 'Route des Almadies',
    city: 'Dakar',
    neighborhood: 'Almadies',
    description_excerpt: 'Villa F5 avec piscine, vue mer.',
    photos: [
      { url: `https://media.test/${id}-1.webp`, thumb_url: `https://media.test/${id}-1-t.webp` },
      { url: `https://media.test/${id}-2.webp`, thumb_url: `https://media.test/${id}-2-t.webp` },
    ],
    is_public: true,
    public_slug: `bien-${id}`,
    platform_hold_at: null,
    ...extra,
  };
}

const vide = { pending_review: 0, reports: 0, duplicates: 0 };

export const DOUBLON: DossierDeModeration = {
  key: 'subject:property:12',
  type: 'property',
  oldest_at: iso(6 * 1440),
  age_minutes: 6 * 1440,
  agency: { id: 3, name: 'Dakar Immo' },
  claim: null,
  sources: [1, 2, 3, 4].map((n) => ({
    queue_id: `suspected_duplicate:${n}`,
    source_type: 'suspected_duplicate' as const,
    decisions: ['hide', 'reject'] as const,
    reason_code: null,
    created_at: iso(6 * 1440),
    reporter: null,
    details: null,
  })),
  counts: { ...vide, duplicates: 4 },
  suspicious: { flag: false, signals: [] },
  property: bien(12, 'Villa F5 avec piscine aux Almadies'),
  duplicates: [1, 2, 3, 4].map((n) => ({
    queue_id: `suspected_duplicate:${n}`,
    signal: n === 1 ? 'photo' : 'address',
    distance: 2,
    matched: bien(100 + n, `Villa piscine Almadies (original ${n})`, { photos: [{ url: `https://media.test/o${n}.webp`, thumb_url: `https://media.test/o${n}-t.webp` }] }),
    matched_agency: { id: 9, name: 'Teranga Résidences' },
  })),
  review: null,
};

export const SIGNALE: DossierDeModeration = {
  key: 'subject:property:20',
  type: 'property',
  oldest_at: iso(9 * 1440),
  age_minutes: 9 * 1440,
  agency: { id: 4, name: 'Saint-Louis Habitat' },
  claim: null,
  sources: [31, 32, 33].map((n, i) => ({
    queue_id: `property_report:${n}`,
    source_type: 'property_report' as const,
    decisions: ['hide', 'remove', 'reject'] as const,
    reason_code: i === 0 ? 'fraud' : 'misleading',
    created_at: iso((9 - i) * 1440),
    reporter: i === 2 ? null : { id: 40 + i, name: ['Moussa Diop', 'Bineta Faye'][i] },
    details: i === 0 ? 'On m’a demandé un acompte par Wave avant la visite.' : null,
  })),
  counts: { ...vide, reports: 3 },
  suspicious: { flag: false, signals: [] },
  property: bien(20, 'Appartement F3 à Mermoz'),
  duplicates: [],
  review: null,
};

export const A_VALIDER: DossierDeModeration = {
  key: 'subject:property:30',
  type: 'property',
  oldest_at: iso(2 * 1440),
  age_minutes: 2 * 1440,
  agency: { id: 5, name: 'Keur Immo Mbour' },
  claim: null,
  sources: [{ queue_id: 'property:30', source_type: 'property', decisions: ['approve', 'reject'], reason_code: 'pending_review', created_at: iso(2 * 1440), reporter: null, details: null }],
  counts: { ...vide, pending_review: 1 },
  suspicious: { flag: false, signals: [] },
  property: bien(30, 'Terrain 300 m² à Diamniadio', { is_public: false, public_slug: null }),
  duplicates: [],
  review: null,
};

export const PRIS_PAR_AWA: DossierDeModeration = {
  ...DOUBLON,
  key: 'subject:property:40',
  claim: { by: { id: 9, name: 'Awa Sarr' }, claimed_at: iso(5), expires_at: new Date(MAINTENANT + 5 * 60_000).toISOString() },
  property: bien(40, 'Chambre à louer à Grand Yoff'),
  sources: DOUBLON.sources.slice(0, 2).map((s, i) => ({ ...s, queue_id: `suspected_duplicate:${41 + i}` })),
  duplicates: DOUBLON.duplicates.slice(0, 2).map((d, i) => ({ ...d, queue_id: `suspected_duplicate:${41 + i}` })),
  counts: { ...vide, duplicates: 2 },
};

export const AVIS_SIGNALE: DossierDeModeration = {
  key: 'subject:review:7',
  type: 'review',
  oldest_at: iso(17 * 1440),
  age_minutes: 17 * 1440,
  agency: { id: 3, name: 'Dakar Immo' },
  claim: null,
  sources: [{ queue_id: 'review:7', source_type: 'review', decisions: ['approve', 'hide', 'remove'], reason_code: 'reported', created_at: iso(17 * 1440), reporter: null, details: null }],
  counts: { ...vide, reports: 1 },
  suspicious: { flag: false, signals: [] },
  property: null,
  duplicates: [],
  review: {
    id: 7,
    rating: 1,
    title: 'Agence injoignable',
    content: 'Caution jamais rendue après trois mois, personne ne répond au téléphone.',
    created_at: iso(17 * 1440),
    target: { type: 'agency', id: 3, label: 'Dakar Immo' },
    author: { id: 51, name: 'Khady Ba' },
    eligibility: { context_type: 'lease', context_label: 'Appartement F2 Ouakam' },
    reports: [{ by: { id: 60, name: 'Mamadou Fall' }, by_kind: 'agency', reason_code: 'other', details: 'Faux, la caution a été rendue le 12/11.', at: iso(16 * 1440) }],
  },
};

export const AVIS_SUSPECT: DossierDeModeration = {
  ...AVIS_SIGNALE,
  key: 'subject:review:8',
  sources: [{ ...AVIS_SIGNALE.sources[0], queue_id: 'review:8' }],
  counts: { ...vide },
  suspicious: { flag: true, signals: ['burst', 'new_account'] },
  age_minutes: 180,
  review: { ...AVIS_SIGNALE.review!, id: 8, rating: 5, title: 'Parfait', content: 'Top agence.', author: { id: 52, name: 'Coumba Ndiaye' }, eligibility: null, reports: [] },
};

/** TCK-3674 — un avis masqué, rendu sous `filter[status]=hidden` seulement. */
export const AVIS_MASQUE: DossierDeModeration = {
  ...AVIS_SUSPECT,
  key: 'subject:review:9',
  sources: [{ ...AVIS_SIGNALE.sources[0], queue_id: 'review:9', decisions: ['republish'], reason_code: 'hidden' }],
  age_minutes: 12 * 1440,
  review: { ...AVIS_SUSPECT.review!, id: 9, title: 'Très bon accueil' },
};

export function page(
  dossiers: readonly DossierDeModeration[],
  meta: Partial<FileDeModerationResponse['meta']> = {},
): FileDeModerationResponse {
  return {
    data: dossiers,
    meta: {
      total: dossiers.length,
      current_page: 1,
      last_page: 1,
      per_page: 20,
      counts: { property: 410, review: 112 },
      overdue: 0,
      last_decision: null,
      ...meta,
    },
  };
}
