import { appelBff } from '@/lib/bff';
import { cheminApi, requete } from '@/lib/chemin-api';
import type { CreditLot, CreditMovement, CreditMovementType } from '@/components/boost/types';
import type { PaginationMeta } from '@/types/api';

/**
 * TCK-3049 (audit 10, chantier G) — les lectures de « Crédits » dans la console, par le relais `/api/super-admin/*`
 * (`GET admin/credit-wallets`, `GET admin/credit-wallets/{agency}`, `super_admin` seul). L'ajustement (`POST`) reste
 * `adjustCreditWallet` de `components/boost/admin/api.ts`. Les crédits ne sont pas des montants (ADR-0061) : des
 * entiers, jamais un équivalent en F CFA.
 */

/** Les tris que l'API accepte, en liste blanche : le nom, le solde décroissant, l'expiration la plus proche. */
export const TRIS_DES_PORTEFEUILLES = ['name', '-balance', 'next_expiry'] as const;
export type TriDesPortefeuilles = (typeof TRIS_DES_PORTEFEUILLES)[number];

/** Le dernier mouvement d'une agence : l'opération entière (une dépense sur deux lots compte une fois). */
export interface DernierMouvement {
  readonly at: string | null;
  readonly kind: CreditMovementType;
  readonly credits: number;
}

export interface PortefeuilleDeCredits {
  readonly id: number;
  readonly name: string;
  readonly status: string | null;
  readonly balance: number;
  readonly next_expiry_at: string | null;
  readonly last_movement: DernierMouvement | null;
}

/** Les chiffres de tête, sur TOUS les portefeuilles (ni la page, ni la recherche). */
export interface TotauxDesCredits {
  readonly in_circulation: number;
  readonly agencies_with_balance: number;
  readonly next_expiry: { readonly date: string; readonly credits: number } | null;
}

export interface PortefeuillesDeCredits {
  readonly data: readonly PortefeuilleDeCredits[];
  readonly meta: PaginationMeta & { readonly totals: TotauxDesCredits };
}

/** Un lot vu par la console : son état et les crédits perdus à l'expiration. */
export interface LotDeLaConsole extends CreditLot {
  readonly state: 'active' | 'consumed' | 'expired';
  readonly expired_credits: number;
}

/** Une ligne du journal vue par la console : le solde après, l'auteur, l'origine du lot. */
export interface MouvementDeLaConsole extends CreditMovement {
  readonly balance_after: number;
  readonly actor: { readonly id: number; readonly name: string } | null;
  readonly lot: { readonly id: number; readonly origin: CreditLot['origin'] } | null;
}

export interface PortefeuilleDetaille {
  readonly data: {
    readonly agency: { readonly id: number; readonly name: string; readonly status: string | null };
    readonly balance: number;
    readonly lots: readonly LotDeLaConsole[];
  };
  readonly movements: readonly MouvementDeLaConsole[];
  readonly meta: PaginationMeta;
}

export function fetchPortefeuillesDeCredits(params: {
  readonly search?: string;
  readonly page?: number;
  readonly sort: TriDesPortefeuilles;
}): Promise<PortefeuillesDeCredits> {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  qs.set('sort', params.sort);
  qs.set('page', String(params.page ?? 1));
  return appelBff(cheminApi`/api/super-admin/credit-wallets${requete(qs)}`);
}

export function fetchPortefeuilleDeCredits(agencyId: number, page = 1): Promise<PortefeuilleDetaille> {
  return appelBff(cheminApi`/api/super-admin/credit-wallets/${agencyId}${requete(new URLSearchParams({ page: String(page) }))}`);
}

export const clesDesCredits = {
  tout: ['super-admin', 'credit-wallets'] as const,
  liste: (vue: { readonly search: string; readonly page: number; readonly sort: TriDesPortefeuilles }) =>
    ['super-admin', 'credit-wallets', 'liste', vue] as const,
  portefeuille: (agencyId: number, page: number) => ['super-admin', 'credit-wallets', agencyId, page] as const,
};
