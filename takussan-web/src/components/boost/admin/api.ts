import { appelBff } from '@/lib/bff';
import { cheminApi } from '@/lib/chemin-api';
import type { PaginationMeta } from '@/types/api';
import type { BoostKind, BoostProduct, BoostStatus, BoostVariant, CreditLot, PropertyBoost } from '../types';

/**
 * TCK-633 lot F — la console des crédits et de la mise en avant, par le relais `/api/super-admin/*`.
 * TCK-3049 — les lectures des portefeuilles vivent dans `@/lib/queries/super-admin-credits` ; l'ajustement reste ici.
 */
export interface BoostStatsRow {
  readonly date: string;
  readonly impressions: number;
  readonly clicks: number;
  readonly ctr: number;
}

export interface BoostStatsResponse {
  /** TCK-3048 — une ligne par jour de la plage, zéros compris. */
  readonly data: readonly BoostStatsRow[];
  readonly totals: {
    readonly impressions: number;
    readonly clicks: number;
    readonly ctr: number;
    /** TCK-3048 — les crédits des mises en avant d'annonces sur la période. */
    readonly credits_spent?: number;
    readonly credits_refunded?: number;
  };
  /** TCK-2525 — les places « Mise en avant » créées sur la période, et les crédits mouvementés pour elles. */
  readonly spotlights?: BoostStatsSpotlights;
}

export interface BoostStatsSpotlights {
  readonly purchased: number;
  readonly offered: number;
  readonly credits_spent: number;
  readonly credits_refunded: number;
}

export interface NewBoostProduct {
  readonly kind: BoostKind;
  readonly variant?: BoostVariant | null;
  readonly duration_days: number;
  readonly price_credits: number;
}

/** TCK-3048 — une offre du catalogue, avec ses ventes et ses crédits du mois civil. */
export interface BoostProductDuMois extends BoostProduct {
  readonly sold_this_month?: number;
  readonly credits_this_month?: number;
}

export function fetchBoostProducts(): Promise<{ readonly data: readonly BoostProductDuMois[] }> {
  return appelBff('/api/super-admin/boost-products');
}

export function createBoostProduct(body: NewBoostProduct): Promise<{ readonly data: BoostProduct }> {
  return appelBff('/api/super-admin/boost-products', { method: 'POST', body });
}

export function updateBoostProduct(
  id: number,
  body: { readonly price_credits?: number; readonly is_active?: boolean },
): Promise<{ readonly data: BoostProduct }> {
  return appelBff(cheminApi`/api/super-admin/boost-products/${id}`, { method: 'PATCH', body });
}

export function adjustCreditWallet(
  agencyId: number,
  body: { readonly amount: number; readonly reason: string },
): Promise<{ readonly data: { readonly balance: number; readonly lot: CreditLot | null } }> {
  return appelBff(cheminApi`/api/super-admin/credit-wallets/${agencyId}/adjustments`, { method: 'POST', body });
}

/** TCK-3048 — une ligne de la console : ce que l'annulation rendrait, lu sur l'API (par tranche, jamais recalculé). */
export interface BoostDeLaConsole extends PropertyBoost {
  readonly paused_at?: string | null;
  readonly property_reference?: string | null;
  readonly refundable_days?: number | null;
  readonly refundable_credits?: number | null;
}

export interface BoostsDeLaConsole {
  readonly data: readonly BoostDeLaConsole[];
  readonly meta: PaginationMeta & {
    readonly counts?: { readonly active: number; readonly paused: number };
    readonly credits_spent_this_month?: number;
  };
}

/** `live` : actives et en pause (le défaut de la console, TCK-3048). */
export type FiltreDeStatut = BoostStatus | 'live' | '';

export function fetchAdminBoosts(params: {
  readonly status?: FiltreDeStatut;
  readonly kind?: BoostKind | '';
  readonly search?: string;
  readonly page?: number;
}): Promise<BoostsDeLaConsole> {
  const qs = new URLSearchParams();
  if (params.status) qs.set('filter[status]', params.status);
  if (params.kind) qs.set('filter[kind]', params.kind);
  if (params.search) qs.set('filter[search]', params.search);
  qs.set('page', String(params.page ?? 1));
  return appelBff(cheminApi`/api/super-admin/boosts${qs}`);
}

/** TCK-3048 — un bien trouvé par `GET /api/admin/search?type=property` : titre, référence, agence, ville. */
export interface BienTrouve {
  readonly type: 'property';
  readonly id: number;
  readonly label: string;
  readonly sublabel: string | null;
  readonly agency: { readonly id: number; readonly name: string } | null;
  readonly city?: string | null;
  readonly status?: string | null;
}

export function searchProperties(q: string): Promise<{ readonly data: readonly BienTrouve[] }> {
  return appelBff(cheminApi`/api/super-admin/search${new URLSearchParams({ q, type: 'property' })}`);
}

export function cancelBoost(id: number, body: { readonly refund: boolean; readonly reason: string }): Promise<{ readonly data: PropertyBoost }> {
  return appelBff(cheminApi`/api/super-admin/boosts/${id}/cancel`, { method: 'POST', body });
}

export function offerBoost(propertyId: number, body: { readonly product_id: number; readonly reason: string }): Promise<{ readonly data: PropertyBoost }> {
  return appelBff(cheminApi`/api/super-admin/properties/${propertyId}/offered-boost`, { method: 'POST', body });
}

export function fetchBoostStats(params: { readonly from: string; readonly to: string }): Promise<BoostStatsResponse> {
  return appelBff(cheminApi`/api/super-admin/boost-stats${new URLSearchParams(params)}`);
}

/** TCK-2520 (ADR-0092) — une place « Mise en avant » de l'annuaire des agences, offerte par la plateforme. */
export interface AgencySpotlight {
  readonly id: number;
  readonly agency_id: number;
  readonly agency: { readonly id: number; readonly name: string; readonly slug: string; readonly status: string | null } | null;
  readonly geo_city_id: number | null;
  readonly city: { readonly id: number; readonly name: string } | null;
  readonly starts_at: string;
  readonly ends_at: string;
  readonly note: string | null;
  readonly granted_by: { readonly id: number; readonly name: string } | null;
  /** TCK-2525 — offerte par la plateforme, ou achetée en crédits par l'agence. */
  readonly origin: AgencySpotlightOrigin;
  /** Le prix figé à l'achat ; nul pour une place offerte. */
  readonly price_credits: number | null;
  readonly purchased_by: { readonly id: number; readonly name: string } | null;
  /** La libération (suspension, retrait d'une place achetée) ; la place reste dans l'historique. */
  readonly cancelled_at: string | null;
  readonly refunded_credits: number | null;
  /** TCK-3048 — ce que le retrait d'une place achetée rendrait maintenant (prorata de l'API) ; nul sinon. */
  readonly refundable_credits?: number | null;
}

export type AgencySpotlightOrigin = 'offered' | 'purchased';

export type AgencySpotlightWhen = '' | 'current' | 'upcoming' | 'past';

export interface NewAgencySpotlight {
  readonly agency_id: number;
  readonly geo_city_id: number | null;
  readonly starts_at: string;
  readonly ends_at: string;
  readonly note: string;
}

export interface AgencyChoice {
  readonly id: number;
  readonly name: string;
}

export function fetchAgencySpotlights(params: { readonly when?: AgencySpotlightWhen; readonly page?: number }): Promise<{ readonly data: readonly AgencySpotlight[]; readonly meta: PaginationMeta }> {
  const qs = new URLSearchParams();
  if (params.when) qs.set('filter[when]', params.when);
  qs.set('page', String(params.page ?? 1));
  return appelBff(cheminApi`/api/super-admin/agency-spotlights${qs}`);
}

export function createAgencySpotlight(body: NewAgencySpotlight): Promise<{ readonly data: AgencySpotlight }> {
  return appelBff('/api/super-admin/agency-spotlights', { method: 'POST', body });
}

export function deleteAgencySpotlight(id: number): Promise<unknown> {
  return appelBff(cheminApi`/api/super-admin/agency-spotlights/${id}`, { method: 'DELETE' });
}

/** Les agences actives dont le nom contient la saisie — le choix de l'agence à mettre en avant. */
export function searchActiveAgencies(search: string): Promise<{ readonly data: readonly AgencyChoice[] }> {
  const qs = new URLSearchParams({ 'filter[search]': search, 'filter[status]': 'active', per_page: '10' });
  return appelBff(cheminApi`/api/super-admin/agencies${qs}`);
}
