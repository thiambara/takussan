'use client';

import { useApiMutation, useApiQuery } from '@/hooks/useApiQuery';
import type {
  ApiResponse,
  PaginatedResponse,
  PaginationMeta,
  SpatieQueryParams,
} from '@/types/api';
import type {
  Invoice,
  InvoiceStatus,
  OwnerStatement,
  PaymentHistoryRow,
  PaymentHistoryTotals,
  Payout,
  PayoutMethod,
  PayoutMethodKind,
  PayoutPreparation,
  PayoutStatus,
  RepriseEnCours,
  ResumeDuLoyer,
  ServiceProviderBill,
} from '@/types/invoice';
import { cheminApi } from '@/lib/chemin-api';
import { agencyReportingKeys } from './agency-reporting';
import { agenceKeys } from './cles-des-familles';

/**
 * Payments frontend hooks — TCK-063.
 *
 * Covers three slices:
 *   - unified payments history (`GET /api/payments/history`)
 *   - invoices CRUD + status transitions
 *   - payouts CRUD + status transitions
 *
 * All list queries honour spatie sparse fieldsets (CLAUDE.md → API
 * conventions). The payments-history endpoint doesn't go through the
 * spatie builder, but still accepts `filter[...]` params.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Payments history
// ─────────────────────────────────────────────────────────────────────────────

export type PaymentHistoryEntity = 'property' | 'lease' | 'customer' | 'booking';

export type UsePaymentsHistoryParams = {
  /**
   * TCK-3188 (P258.01) — l'agence affichée : `filter[agency_id]`, jugée par l'API (403 sinon). Tout écran
   * d'argent d'une agence l'envoie ; sans elle, l'historique ajoute les paiements PERSONNELS du lecteur
   * (« Mes paiements »), même faits dans une autre agence.
   */
  readonly agency_id?: number;
  readonly status?: string;
  readonly entity_type?: PaymentHistoryEntity;
  readonly entity_id?: number;
  readonly date_from?: string;
  readonly date_to?: string;
  /** TCK-2659 (M1) — l'ENCAISSÉ : `filter[paid_from]` / `filter[paid_to]` bornent `paid_at` seul (jamais l'échéance). */
  readonly paid_from?: string;
  readonly paid_to?: string;
  readonly page?: number;
  readonly per_page?: number;
  readonly sort?: string;
  /*
   * TCK-2659 (contrat de TCK-2657) — l'encaissement nommé et ses filtres métier, tous SERVEUR :
   * `include=payer,property,landlord` ; `filter[payer_id]` (la fiche client), `filter[landlord_id]`
   * (le compte du bailleur), `filter[payment_method]` (une liste : `wave,cash`), `filter[search]`.
   */
  readonly include?: readonly ('payer' | 'property' | 'landlord' | 'reminders')[];
  readonly payer_id?: number;
  /** P376.01 (TCK-4076) — `filter[as_payer]` : les seules lignes que la personne connectée paie elle-même. */
  readonly as_payer?: boolean;
  readonly landlord_id?: number;
  readonly payment_method?: readonly string[];
  readonly search?: string;
  readonly days_late_min?: number;
  /** TCK-2660 — la borne haute du retard (« 8–30 j », « Moins de 8 j »), en jours, bornes incluses. */
  readonly days_late_max?: number;
  /** `false` : la requête ne part pas (une file que le lecteur n'a pas le droit de lire). */
  readonly enabled?: boolean;
};

export type PaymentHistoryMeta = PaginationMeta & {
  totals?: PaymentHistoryTotals;
  truncated?: boolean;
  limit?: number;
};

export type PaymentHistoryResponse = {
  data: PaymentHistoryRow[];
  meta: PaymentHistoryMeta;
};

export const paymentsQueryKeys = {
  history: (params: UsePaymentsHistoryParams) =>
    ['payments', 'history', params] as const,
  invoiceList: (params: UseInvoicesParams) =>
    ['invoices', 'list', params] as const,
  invoiceDetail: (id: number | null | undefined) =>
    ['invoices', 'detail', id] as const,
  payoutList: (params: UsePayoutsParams) =>
    ['payouts', 'list', params] as const,
  payoutDetail: (id: number | null | undefined) =>
    ['payouts', 'detail', id] as const,
  payoutPreparation: (params: UsePayoutPreparationParams) =>
    [...agenceKeys.preparationDUnReversement(), params] as const,
  // Sous `payouts` : créer, verser ou annuler un reversement change ce qui reste dû.
  reprisesEnCours: (page: number) => ['payouts', 'reprises', page] as const,
  myPayoutMethods: ['payout-methods', 'me'] as const,
  beneficiaryPayoutMethods: (userId: number | null | undefined) =>
    ['payout-methods', 'beneficiary', userId] as const,
  ownerStatement: (period: string, landlordId?: number) => ['owner-statements', period, landlordId ?? null] as const,
  serviceProviderBills: (params: UseServiceProviderBillsParams) => ['service-provider-bills', params] as const,
  resumeDuLoyer: ['me', 'rent-summary'] as const,
};

/** TCK-2650 — ce que doit le locataire connecté, total compris, tel que l'API le calcule (TCK-2649). */
export function useResumeDuLoyer(options: { readonly enabled?: boolean } = {}) {
  return useApiQuery<ApiResponse<ResumeDuLoyer>>(paymentsQueryKeys.resumeDuLoyer, '/api/me/rent-summary', {
    enabled: options.enabled ?? true,
  });
}

/**
 * Les `filter[…]` de `GET /api/payments/history` pour ces paramètres. TCK-2721 — une seule écriture,
 * lue par la liste ET par le lien d'export du registre ({@link lienDExportDuRegistre}) : le fichier
 * part avec les filtres mêmes de l'écran.
 */
export function filtresDeLHistorique(params: UsePaymentsHistoryParams): Record<string, string | number> {
  const filter: Record<string, string | number> = {};
  if (params.agency_id) filter.agency_id = params.agency_id;
  if (params.status) filter.status = params.status;
  if (params.entity_type) filter.entity_type = params.entity_type;
  if (params.entity_id) filter.entity_id = params.entity_id;
  if (params.date_from) filter.date_from = params.date_from;
  if (params.date_to) filter.date_to = params.date_to;
  if (params.paid_from) filter.paid_from = params.paid_from;
  if (params.paid_to) filter.paid_to = params.paid_to;
  if (params.payer_id) filter.payer_id = params.payer_id;
  if (params.as_payer) filter.as_payer = 1;
  if (params.landlord_id) filter.landlord_id = params.landlord_id;
  if (params.payment_method && params.payment_method.length > 0) filter.payment_method = params.payment_method.join(',');
  if (params.search && params.search.trim() !== '') filter.search = params.search.trim();
  if (params.days_late_min !== undefined) filter.days_late_min = params.days_late_min;
  if (params.days_late_max !== undefined) filter.days_late_max = params.days_late_max;
  return filter;
}

export function usePaymentsHistory(params: UsePaymentsHistoryParams = {}) {
  const query: SpatieQueryParams = {
    filter: filtresDeLHistorique(params),
    include: params.include && params.include.length > 0 ? params.include : undefined,
    page: params.page ?? 1,
    per_page: params.per_page ?? 20,
    sort: params.sort ?? '-date',
  };

  const { enabled, ...cle } = params;
  return useApiQuery<PaymentHistoryResponse>(
    paymentsQueryKeys.history(cle),
    '/api/payments/history',
    { params: query, enabled: enabled ?? true },
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Invoices
// ─────────────────────────────────────────────────────────────────────────────

export const INVOICE_LIST_FIELDS = [
  'id',
  'reference_number',
  'customer_id',
  'issued_by_id',
  'agency_id',
  'status',
  'issue_date',
  'due_date',
  'subtotal',
  'tax_rate',
  'tax_amount',
  'total_amount',
  'currency',
  'created_at',
] as const;

// P150.03 (TCK-1284) — pas de `search` : `GET /api/invoices` ne déclare aucun `filter[search]` (400).
export type UseInvoicesParams = {
  /** Un statut, ou plusieurs (`filter[status]=sent,overdue`). */
  readonly status?: InvoiceStatus | readonly InvoiceStatus[];
  readonly customer_id?: number;
  /** P376.01 — `filter[as_customer]` : les seules factures adressées à la personne connectée. */
  readonly as_customer?: boolean;
  readonly page?: number;
  readonly per_page?: number;
};

export function useInvoices(params: UseInvoicesParams = {}) {
  const filter: Record<string, string | number> = {};
  if (params.status) filter.status = typeof params.status === 'string' ? params.status : params.status.join(',');
  if (params.customer_id) filter.customer_id = params.customer_id;
  if (params.as_customer) filter.as_customer = 1;

  const query: SpatieQueryParams = {
    fields: { invoices: INVOICE_LIST_FIELDS },
    filter,
    sort: '-created_at',
    page: params.page ?? 1,
    per_page: params.per_page ?? 20,
  };

  return useApiQuery<PaginatedResponse<Invoice>>(
    paymentsQueryKeys.invoiceList(params),
    '/api/invoices',
    { params: query },
  );
}

export function useInvoice(id: number | null | undefined) {
  // TCK-594 — `show` charge les avoirs (`credit_notes`) : l'avoir se lit sur la facture d'origine.
  return useApiQuery<ApiResponse<Invoice>>(
    paymentsQueryKeys.invoiceDetail(id),
    cheminApi`/api/invoices/${id ?? 0}`,
    { enabled: Boolean(id) },
  );
}

export type CreateInvoicePayload = {
  customer_id: number;
  invoiceable_type?: 'lease' | 'booking';
  invoiceable_id?: number;
  issue_date: string;
  due_date?: string;
  /** P133.02 (TCK-1377) — sans `items` seulement : avec elles, l'API recompte le sous-total. */
  subtotal?: number;
  items?: ReadonlyArray<{ description: string; quantity: number; unit_price: number }>;
  tax_rate?: number;
  currency?: 'XOF' | 'XAF' | 'EUR' | 'USD';
  notes?: string;
};

export function useCreateInvoice() {
  return useApiMutation<ApiResponse<Invoice>, CreateInvoicePayload>(
    { path: '/api/invoices', method: 'POST' },
    // TCK-1402 (ADR-0072) — renvoyée après une réponse perdue, la facture n'est créée qu'une fois.
    { idempotence: true, invalidate: [['invoices'], agencyReportingKeys.finance] },
  );
}

/** TCK-3625 (P299.08) — un brouillon dont l'échéance est passée ne s'envoie qu'avec une nouvelle (`due_date`). */
export function useInvoiceSend(invoiceId: number) {
  return useApiMutation<ApiResponse<Invoice>, { readonly due_date: string } | void>(
    {
      path: cheminApi`/api/invoices/${invoiceId}/send`,
      method: 'POST',
      body: (envoi) => envoi ?? undefined,
    },
    { relireSurErreur: true, invalidate: [['invoices'], agencyReportingKeys.finance] },
  );
}

export function useInvoiceMarkPaid(invoiceId: number) {
  return useApiMutation<ApiResponse<Invoice>, { payment_method: string; paid_at?: string }>(
    {
      path: cheminApi`/api/invoices/${invoiceId}/mark-paid`,
      method: 'POST',
      body: (reglement) => reglement,
    },
    { relireSurErreur: true, invalidate: [['invoices'], agencyReportingKeys.finance] },
  );
}

/** P349.05 — « Remettre à payer » : le règlement noté par erreur se défait, motif obligatoire. L'indemnité d'un préavis rouvre son bail. */
export function useInvoiceReopen(invoiceId: number) {
  return useApiMutation<ApiResponse<Invoice>, { reason: string }>(
    {
      path: cheminApi`/api/invoices/${invoiceId}/reopen`,
      method: 'POST',
      body: (corps) => corps,
    },
    { relireSurErreur: true, invalidate: [['invoices'], ['leases'], agencyReportingKeys.finance] },
  );
}

/** TCK-3742 (P320.02) — « Doublon remboursé » d'une facture, sous second facteur ; 409 s'il n'y a rien à constater. */
export function useInvoiceDuplicateRefunded(invoiceId: number) {
  return useApiMutation<ApiResponse<Invoice>, void>(
    {
      path: cheminApi`/api/invoices/${invoiceId}/duplicate-refunded`,
      method: 'POST',
      body: () => ({}),
    },
    { relireSurErreur: true, invalidate: [['invoices']] },
  );
}

/** TCK-3748 (P320.04) — l'avoir d'une facture payée puis entièrement remboursée ; 422 s'il n'y a pas lieu. */
export function useInvoiceCreditNote(invoiceId: number) {
  return useApiMutation<ApiResponse<Invoice>, void>(
    {
      path: cheminApi`/api/invoices/${invoiceId}/credit-note`,
      method: 'POST',
      body: () => undefined,
    },
    { relireSurErreur: true, invalidate: [['invoices']] },
  );
}

export function useInvoiceCancel(invoiceId: number) {
  return useApiMutation<ApiResponse<Invoice>, void>(
    {
      path: cheminApi`/api/invoices/${invoiceId}/cancel`,
      method: 'POST',
      body: () => undefined,
    },
    { relireSurErreur: true, invalidate: [['invoices'], agencyReportingKeys.finance] },
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Payouts
// ─────────────────────────────────────────────────────────────────────────────

export const PAYOUT_LIST_FIELDS = [
  'id',
  'reference_number',
  'lease_id',
  'booking_id',
  'agency_id',
  'landlord_id',
  'payee_role',
  // TCK-2910 — acompte ou solde (TCK-2909) : « Derniers reversements » de la fiche du bailleur.
  'nature',
  'issued_by_id',
  'approved_by_id',
  'status',
  'period_start',
  'period_end',
  'gross_amount',
  'commission_amount',
  'fees_amount',
  'net_amount',
  'currency',
  'payment_method',
  'scheduled_at',
  'processed_at',
  'created_at',
] as const;

export type UsePayoutsParams = {
  readonly status?: PayoutStatus;
  readonly landlord_id?: number;
  readonly page?: number;
  readonly per_page?: number;
  /** TCK-3209 (ADR-0139 § 5) — `include=abilities` : chaque ligne porte les gestes de ce lecteur. */
  readonly avecGestes?: boolean;
  /** TCK-2659 — `false` : la file ne se lit pas (« À approuver » sans `payouts.approve`, ou vide). */
  readonly enabled?: boolean;
};

export function usePayouts(params: UsePayoutsParams = {}) {
  const filter: Record<string, string | number> = {};
  if (params.status) filter.status = params.status;
  if (params.landlord_id) filter.landlord_id = params.landlord_id;

  const query: SpatieQueryParams = {
    fields: { payouts: PAYOUT_LIST_FIELDS },
    filter,
    ...(params.avecGestes ? { include: ['abilities'] } : {}),
    sort: '-created_at',
    page: params.page ?? 1,
    per_page: params.per_page ?? 20,
  };

  const { enabled, ...cle } = params;
  return useApiQuery<PaginatedResponse<Payout>>(
    paymentsQueryKeys.payoutList(cle),
    '/api/payouts',
    { params: query, enabled: enabled ?? true },
  );
}

export function usePayout(id: number | null | undefined) {
  return useApiQuery<ApiResponse<Payout>>(
    paymentsQueryKeys.payoutDetail(id),
    cheminApi`/api/payouts/${id ?? 0}`,
    { enabled: Boolean(id) },
  );
}

/**
 * TCK-594 (ADR-0039 §1) — un reversement se crée depuis les PIÈCES citées : le brut, la commission
 * et les frais se calculent côté serveur, aucun montant ne se saisit.
 */
export type CreatePayoutPayload = {
  landlord_id: number;
  lease_payment_ids?: number[];
  booking_payment_ids?: number[];
  service_provider_bill_ids?: number[];
  /** P206.01 — les lignes de loyer dont la pénalité de retard réglée est reversée. */
  late_fee_lease_payment_ids?: number[];
  /** P355.01, P355.04 — les factures réglées qui reviennent au bailleur. */
  invoice_ids?: number[];
  /** P283.03 (TCK-3481) — le net lu à la préparation : s'il a changé, 409 `payout.net_changed`, rien n'est créé. */
  expected_net?: number;
  period_start?: string;
  period_end?: string;
  payout_method_id?: number;
  payment_method?: string;
  scheduled_at?: string;
  notes?: string;
};

export type UsePayoutPreparationParams = {
  readonly landlord_id?: number;
  readonly period_start?: string;
  readonly period_end?: string;
};

/** La lecture qui précède un reversement : lignes éligibles, commission, frais, net. */
export function usePayoutPreparation(params: UsePayoutPreparationParams) {
  const enabled = Boolean(params.landlord_id && params.period_start && params.period_end);
  return useApiQuery<ApiResponse<PayoutPreparation>>(
    paymentsQueryKeys.payoutPreparation(params),
    '/api/payouts/preparation',
    {
      params: {
        extra: {
          landlord_id: params.landlord_id,
          period_start: params.period_start,
          period_end: params.period_end,
        },
      },
      enabled,
    },
  );
}

/** TCK-4012 (ADR-0039, point 2.9) — les reprises que les bailleurs de l'agence doivent encore, la plus ancienne d'abord. */
export function useReprisesEnCours(page: number) {
  return useApiQuery<PaginatedResponse<RepriseEnCours>>(paymentsQueryKeys.reprisesEnCours(page), '/api/payout-clawbacks', { params: { page } });
}

/** Solder à la main ce qui reste dû d'une reprise : la note est obligatoire. */
export function useSolderUneReprise() {
  return useApiMutation<ApiResponse<{ id: number; settled_amount: number }>, { id: number; note: string }>(
    { path: ({ id }) => cheminApi`/api/payout-clawbacks/${id}/settle`, method: 'POST', body: ({ note }) => ({ note }) },
    { relireSurErreur: true, attendreLaRelecture: true, invalidate: [['payouts']] },
  );
}

/** Le second geste d'un reversement au-dessus du seuil de l'agence (ADR-0039 §4). */
/** VERIF-594 N-1 — l'approbateur peut fixer la destination en approuvant (vérifiée pour l'agence). */
export function usePayoutApprove(payoutId: number) {
  return useApiMutation<ApiResponse<Payout>, { payout_method_id?: number } | void>(
    { path: cheminApi`/api/payouts/${payoutId}/approve`, method: 'POST', body: (v) => v ?? undefined },
    { relireSurErreur: true, invalidate: [['payouts'], agencyReportingKeys.finance] },
  );
}

/** Les destinations d'un bénéficiaire, vues de l'agence : masquées, avec leur état de vérification. */
/**
 * TCK-594 (ADR-0039 §6) — les destinations d'un bénéficiaire, lues par l'agence qui le paie (forme
 * masquée seule). Au marquage payé, un reversement Wave, Orange Money, Free Money ou par virement
 * part vers une destination VÉRIFIÉE de son bénéficiaire, sinon 422 `payout.unverified_destination`.
 */
export function useBeneficiaryPayoutMethods(userId: number | null | undefined, enabled = true) {
  return useApiQuery<ApiResponse<PayoutMethod[]>>(
    paymentsQueryKeys.beneficiaryPayoutMethods(userId),
    '/api/payout-methods',
    { params: { filter: { user_id: userId ?? undefined } }, enabled: enabled && Boolean(userId) },
  );
}

export function useVerifyPayoutMethod() {
  return useApiMutation<ApiResponse<PayoutMethod>, { id: number }>(
    { path: ({ id }) => cheminApi`/api/payout-methods/${id}/verify`, method: 'POST', body: () => undefined },
    {
      // Le reversement choisit sa destination dans la préparation relue : jamais dans l'ancienne.
      attendreLaRelecture: true,
      invalidate: [['payout-methods'], agenceKeys.preparationDUnReversement()],
    },
  );
}

/** TCK-3583 (P293.07) — revenir sur la vérification de l'agence : la destination ne reçoit plus de paiement d'elle. */
export function useUnverifyPayoutMethod() {
  return useApiMutation<ApiResponse<PayoutMethod>, { id: number }>(
    { path: ({ id }) => cheminApi`/api/payout-methods/${id}/verification`, method: 'DELETE', body: () => undefined },
    {
      // Le reversement choisit sa destination dans la préparation relue : celle-ci n'est plus vérifiée.
      attendreLaRelecture: true,
      invalidate: [['payout-methods'], agenceKeys.preparationDUnReversement()],
    },
  );
}

export function useCreatePayout() {
  return useApiMutation<ApiResponse<Payout>, CreatePayoutPayload>(
    { path: '/api/payouts', method: 'POST' },
    { invalidate: [['payouts'], agencyReportingKeys.finance] },
  );
}

/**
 * Un reversement qui aboutit, échoue ou s'annule change aussi la facture d'intervention qu'il règle :
 * son statut, et son geste « Payer » (`abilities.pay`, TCK-3135), que l'API ferme tant qu'il court.
 * Il change enfin les chiffres d'argent de l'agence (TCK-3140).
 */
const RELIRE_LE_REVERSEMENT = [['payouts'], ['service-provider-bills'], agencyReportingKeys.finance];

export function usePayoutMarkProcessed(payoutId: number) {
  return useApiMutation<
    ApiResponse<Payout>,
    { transaction_id?: string; payment_method?: string; payout_method_id?: number; notes?: string }
  >(
    {
      path: cheminApi`/api/payouts/${payoutId}/mark-processed`,
      method: 'POST',
    },
    { relireSurErreur: true, invalidate: RELIRE_LE_REVERSEMENT },
  );
}

export function usePayoutMarkFailed(payoutId: number) {
  return useApiMutation<ApiResponse<Payout>, { failed_reason: string }>(
    {
      path: cheminApi`/api/payouts/${payoutId}/mark-failed`,
      method: 'POST',
    },
    { relireSurErreur: true, invalidate: RELIRE_LE_REVERSEMENT },
  );
}

/** TCK-2922 — `reason` : le motif du « Refuser » en ligne, gardé par l'API (`metadata.cancel_reason`). */
export function usePayoutCancel(payoutId: number) {
  return useApiMutation<ApiResponse<Payout>, { reason?: string } | void>(
    {
      path: cheminApi`/api/payouts/${payoutId}/cancel`,
      method: 'POST',
      body: (v) => v ?? undefined,
    },
    { relireSurErreur: true, invalidate: RELIRE_LE_REVERSEMENT },
  );
}

/**
 * TCK-594 (ADR-0039 §3) — le relevé de gérance du lecteur (bailleur), pour un mois ou une année.
 * Sans `landlord_id`, l'API rend celui du lecteur ; l'autorisation est `OwnerStatementPolicy::view`.
 * TCK-1016 — avec `landlordId`, celui de ce bailleur, lu par le personnel tenant `payouts.create`.
 */
export function useOwnerStatement(period: string, landlordId?: number) {
  const extra: Record<string, string | number> = { period };
  if (landlordId !== undefined) extra.landlord_id = landlordId;
  return useApiQuery<ApiResponse<OwnerStatement>>(
    paymentsQueryKeys.ownerStatement(period, landlordId),
    '/api/owner-statements',
    { params: { extra }, enabled: /^\d{4}(-(0[1-9]|1[0-2]))?$/.test(period) },
  );
}

/**
 * TCK-594 (ADR-0039 §6) — les destinations de paiement du titulaire connecté (bailleur,
 * prestataire). L'API ne rend jamais que le numéro MASQUÉ à l'agence ; l'écran ne montre que lui.
 */
export function useMyPayoutMethods(enabled = true) {
  // TCK-2909 — `meta.payout_day` : le jour de versement du mandat du profil bailleur actif (1-28), `null` sinon.
  // TCK-2915 — sinon celui de l'agence ; `payout_day_source` dit lequel (`mandate`, `agency`, `null`).
  return useApiQuery<ApiResponse<PayoutMethod[]> & { meta?: { payout_day?: number | null; payout_day_source?: 'mandate' | 'agency' | null } }>(paymentsQueryKeys.myPayoutMethods, '/api/me/payout-methods', {
    enabled,
  });
}

export type PayoutMethodPayload = {
  kind: PayoutMethodKind;
  account_identifier: string;
  account_holder_name?: string | null;
};

export function useCreateMyPayoutMethod() {
  return useApiMutation<ApiResponse<PayoutMethod>, PayoutMethodPayload>(
    { path: '/api/me/payout-methods', method: 'POST' },
    { invalidate: [['payout-methods']] },
  );
}

export function useSetDefaultPayoutMethod() {
  return useApiMutation<ApiResponse<PayoutMethod>, { id: number }>(
    { path: ({ id }) => cheminApi`/api/me/payout-methods/${id}`, method: 'PATCH', body: () => ({ is_default: true }) },
    { invalidate: [['payout-methods']] },
  );
}

/**
 * TCK-2864 — le RIB d'un compte bancaire « à confirmer » (`POST /api/me/payout-methods/{id}/bank-statement`,
 * TCK-2863) : un PDF ou une image, sous step-up 2FA comme les autres écritures des destinations —
 * `useApiMutation` résout le refus sur place (`GardeDoubleFacteur`) puis rejoue l'envoi. Succès : le
 * compte passe « En revue ».
 */
export function useSendPayoutBankStatement() {
  return useApiMutation<ApiResponse<PayoutMethod>, { id: number; file: File }>(
    {
      path: ({ id }) => cheminApi`/api/me/payout-methods/${id}/bank-statement`,
      method: 'POST',
      formData: true,
      body: ({ file }) => {
        const fd = new FormData();
        fd.append('file', file);
        return fd;
      },
    },
    { invalidate: [['payout-methods']] },
  );
}

export function useDeleteMyPayoutMethod() {
  return useApiMutation<null, { id: number }>(
    { path: ({ id }) => cheminApi`/api/me/payout-methods/${id}`, method: 'DELETE', body: () => undefined },
    {
      invalidate: [['payout-methods']],
      retirer: ({ variables }) => [{ cle: paymentsQueryKeys.myPayoutMethods, estElle: (m: PayoutMethod) => m.id === variables.id }],
    },
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TCK-594 (ADR-0039 §8) — factures d'intervention
// ─────────────────────────────────────────────────────────────────────────────

const SERVICE_PROVIDER_BILL_FIELDS = [
  'id',
  'maintenance_request_id',
  'agency_id',
  'property_id',
  'provider_id',
  'reference_number',
  'provider_reference',
  'amount',
  'currency',
  'exceeds_quote',
  'status',
  'validated_at',
  'rejection_reason',
  'rechargeable_to_landlord',
  'imputed_payout_id',
  'created_at',
];

export type UseServiceProviderBillsParams = {
  /** Le prestataire lit SES factures ; l'agence lit celles qu'elle a à traiter. */
  provider_id?: number;
  agency_id?: number;
  page?: number;
  /** TCK-2750 — la densité du registre (10, 20 ou 50), 20 par défaut. */
  per_page?: number;
  /** TCK-3135 (ADR-0139 § 5) — `include=abilities` : les gestes de ce lecteur sur chaque facture. */
  avecGestes?: boolean;
};

export function useServiceProviderBills(params: UseServiceProviderBillsParams, enabled = true) {
  const filter: Record<string, number> = {};
  if (params.provider_id) filter.provider_id = params.provider_id;
  if (params.agency_id) filter.agency_id = params.agency_id;
  return useApiQuery<PaginatedResponse<ServiceProviderBill>>(
    paymentsQueryKeys.serviceProviderBills(params),
    '/api/service-provider-bills',
    {
      params: {
        fields: { service_provider_bills: SERVICE_PROVIDER_BILL_FIELDS },
        filter,
        ...(params.avecGestes ? { include: ['abilities'] } : {}),
        sort: '-created_at',
        page: params.page ?? 1,
        per_page: params.per_page ?? 20,
      },
      enabled,
    },
  );
}

export function useValidateServiceProviderBill() {
  return useApiMutation<ApiResponse<ServiceProviderBill>, { id: number; rechargeable_to_landlord: boolean; expected_version?: string }>(
    {
      path: ({ id }) => cheminApi`/api/service-provider-bills/${id}/validate`,
      method: 'POST',
      // P367.03 — la facture lue ; 409 si elle a été renvoyée depuis.
      body: ({ rechargeable_to_landlord, expected_version }) => ({ rechargeable_to_landlord, expected_version }),
    },
    { relireSurErreur: true, invalidate: [['service-provider-bills'], ['payouts']] },
  );
}

export function useRejectServiceProviderBill() {
  return useApiMutation<ApiResponse<ServiceProviderBill>, { id: number; rejection_reason: string; expected_version?: string }>(
    {
      path: ({ id }) => cheminApi`/api/service-provider-bills/${id}/reject`,
      method: 'POST',
      body: ({ rejection_reason, expected_version }) => ({ rejection_reason, expected_version }),
    },
    { relireSurErreur: true, invalidate: [['service-provider-bills'], ['payouts']] },
  );
}

/** TCK-3704 (P314.03) — corriger « Refacturer au bailleur » après la validation, tant qu'aucun reversement ne l'impute. */
export function useRechargeServiceProviderBill() {
  return useApiMutation<ApiResponse<ServiceProviderBill>, { id: number; rechargeable_to_landlord: boolean }>(
    {
      path: ({ id }) => cheminApi`/api/service-provider-bills/${id}/recharge`,
      method: 'POST',
      body: ({ rechargeable_to_landlord }) => ({ rechargeable_to_landlord }),
    },
    { invalidate: [['service-provider-bills'], ['payouts']] },
  );
}

/** Crée le reversement au prestataire (soumis au seuil des quatre yeux), sans le marquer payé. */
export function usePayServiceProviderBill() {
  return useApiMutation<ApiResponse<Payout>, { id: number }>(
    { path: ({ id }) => cheminApi`/api/service-provider-bills/${id}/pay`, method: 'POST', body: () => ({}) },
    { invalidate: [['service-provider-bills'], ['payouts'], agencyReportingKeys.finance] },
  );
}

