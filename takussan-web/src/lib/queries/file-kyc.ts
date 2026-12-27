import { appelBff } from '@/lib/bff';
import { cheminApi } from '@/lib/chemin-api';
import { KYC_DOSSIER_FIELDS } from '@/lib/queries/super-admin-coque';
import type { KycDocument, KycDossier, KycDossierStatus } from '@/types/super-admin';

/**
 * TCK-3085 — la file KYC de la console, telle que TCK-3080 § 5 l'a enrichie (`KycController::index`) : quatre onglets
 * comptés par `meta.counts`, l'échéance (`filter[expiring_within]`), et par ligne `waiting_since`, `documents_count`,
 * `documents_required`. Le compte « À instruire » reste celui de la coque (`queueCountQueryOptions('kyc-pending')`) :
 * une seule entrée de cache pour l'accueil, la colonne et l'onglet.
 */

/** Les onglets de la file, dans l'ordre de l'écran. La valeur est celle de `?file=` (absente : `a-instruire`). */
export const ONGLETS_KYC = ['a-instruire', 'expirent', 'a-completer', 'decides'] as const;
export type OngletKyc = (typeof ONGLETS_KYC)[number];
export const ONGLET_KYC_PAR_DEFAUT: OngletKyc = 'a-instruire';

/** La fenêtre de l'onglet « Expirent sous 30 j » : `AgencyKycState::EXPIRING_DAYS`, le compte `expiring_30`. */
export const JOURS_D_ECHEANCE = 30;

export function ongletDepuisUrl(valeur: string | null | undefined): OngletKyc {
  return ONGLETS_KYC.includes(valeur as OngletKyc) ? (valeur as OngletKyc) : ONGLET_KYC_PAR_DEFAUT;
}

/**
 * Ce que chaque onglet demande. Mesuré contre l'API le 2026-12-03 : `filter[status]=verified,rejected` est accepté
 * (filtre exact, liste) ; `sort=expires_at`, `-reviewed_at`, `created_at` le sont, `updated_at` non (400).
 */
const REQUETE_DE_L_ONGLET: Record<OngletKyc, { status: string; sort: string; echeance?: number }> = {
  // Plus ancien d'abord : le dossier qui attend depuis le plus longtemps en tête.
  'a-instruire': { status: 'submitted', sort: 'submitted_at' },
  // L'échéance la plus proche d'abord. L'API restreint déjà aux vérifiés ; le statut le dit aussi.
  expirent: { status: 'verified', sort: 'expires_at', echeance: JOURS_D_ECHEANCE },
  'a-completer': { status: 'pending', sort: 'created_at' },
  decides: { status: 'verified,rejected', sort: '-reviewed_at' },
};

export const PAR_PAGE_KYC = 20;

export function requeteDeLOnglet(onglet: OngletKyc, page = 1): URLSearchParams {
  const { status, sort, echeance } = REQUETE_DE_L_ONGLET[onglet];
  const qs = new URLSearchParams();
  qs.set('fields[kyc_dossiers]', KYC_DOSSIER_FIELDS);
  qs.set('include', 'subject');
  qs.set('filter[subject_type]', 'Agency');
  qs.set('filter[status]', status);
  if (echeance) qs.set('filter[expiring_within]', String(echeance));
  qs.set('sort', sort);
  qs.set('per_page', String(PAR_PAGE_KYC));
  if (page > 1) qs.set('page', String(page));
  return qs;
}

/** Une pièce, avec le numéro saisi au dépôt (TCK-2669) — à comparer à celui de l'agence. */
export type PieceKyc = KycDocument & { document_number?: string | null };

/** Une ligne de la file (TCK-3080 § 5) ; `show` ne sert pas les trois champs de ligne. */
export type DossierKyc = Omit<KycDossier, 'id' | 'documents' | 'status'> & {
  id: number;
  status: KycDossierStatus;
  documents: PieceKyc[];
  waiting_since?: string | null;
  documents_count?: number;
  documents_required?: number;
};

export type ComptesDeLaFile = { submitted: number; expiring_30: number; pending: number; decided: number };

export type FileKycResponse = {
  data: DossierKyc[];
  meta: { total: number; current_page: number; last_page: number; per_page: number; counts?: ComptesDeLaFile };
};

export const cleFileKyc = (onglet: OngletKyc, page: number) => ['super-admin', 'kyc', 'queue', onglet, page] as const;
export const cleDossierKyc = (id: number) => ['super-admin', 'kyc', 'dossier', id] as const;

export function fetchFileKyc(onglet: OngletKyc, page = 1): Promise<FileKycResponse> {
  return appelBff<FileKycResponse>(cheminApi`/api/super-admin/kyc?${requeteDeLOnglet(onglet, page).toString()}`);
}

/**
 * Un dossier par son identifiant (`?dossier=<id>` hors de la page courante de la file). `show` charge le sujet de
 * lui-même ; chaque lecture est journalisée comme une consultation (`PersonalDataAccessLogger`).
 */
export function fetchDossierKyc(id: number): Promise<{ data: DossierKyc }> {
  // P60.03 — un `show` rend la ressource entière et charge `subject` de lui-même : ni `fields`, ni `include`.
  return appelBff<{ data: DossierKyc }>(cheminApi`/api/super-admin/kyc/${id}`);
}

/** « Rouvrir le dossier » (TCK-3714) : un dossier vérifié revient « à compléter » ; 422 `kyc.not_reopenable` sinon. */
export function postReouvertureKyc(id: number, reason: string): Promise<{ data: DossierKyc }> {
  return appelBff<{ data: DossierKyc }>(cheminApi`/api/super-admin/kyc/${id}/reopen`, { method: 'POST', body: { reason } });
}

/** « Prévenir l'agence » (TCK-3080) : 422 `kyc.remind_too_soon` sous 24 h du précédent. */
export function postRappelKyc(id: number): Promise<{ data: { last_reminded_at: string | null } }> {
  return appelBff<{ data: { last_reminded_at: string | null } }>(cheminApi`/api/super-admin/kyc/${id}/remind`, { method: 'POST' });
}
