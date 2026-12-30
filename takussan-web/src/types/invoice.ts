/**
 * Invoice & Payout types — aligned with `InvoiceResource` / `PayoutResource`
 * on the backend (TCK-028). Used by the payments frontend (TCK-063).
 */

import type { AvecAutresDevises } from '@/lib/format/par-devise';

export type InvoiceStatus =
  | 'draft'
  | 'sent'
  | 'paid'
  | 'overdue'
  | 'cancelled'
  | 'void';

export type Invoice = {
  id: number;
  reference_number: string | null;
  invoiceable_id: number | null;
  invoiceable_type: string | null;
  customer_id: number;
  issued_by_id: number;
  agency_id: number | null;
  status: InvoiceStatus;
  issue_date: string | null;
  due_date: string | null;
  subtotal: number;
  tax_rate: number | null;
  tax_amount: number | null;
  total_amount: number;
  currency: string | null;
  notes: string | null;
  created_at: string | null;
  /** TCK-3742 (P320.02) — un encaissement en ligne n'a rien soldé et attend d'être rendu au client. */
  duplicate_refund_pending?: boolean;
  /** ADR-0159, point 7 — Takussan a encaissé cette somme : l'agence n'a pas de geste. */
  duplicate_refund_by_platform?: boolean;
  /** ADR-0159, point 9 — ce qui reste à rendre, un remboursement partiel déduit ; `null` s'il n'y a rien. */
  duplicate_refund_amount?: number | null;
  /** TCK-3750 (P320.05) — quand elle a été réglée ; `null` avant, ou réglée avant que la date soit gardée. */
  paid_at?: string | null;
  /** Le moyen du règlement EN LIGNE ; `null` pour un règlement enregistré à la main. */
  paid_online_by?: string | null;
  /** TCK-3746 (P320.04) — ce que le fournisseur a rendu du règlement ; la facture reste `paid`. */
  refund?: { readonly amount: number; readonly at: string } | null;
  /** TCK-594 (ADR-0039 §5) — une facture ou un avoir ; l'avoir porte la facture qu'il annule. */
  kind?: InvoiceKind;
  credited_invoice_id?: number | null;
  credit_notes?: Array<Pick<Invoice, 'id' | 'reference_number' | 'total_amount' | 'currency' | 'issue_date'>>;
  /**
   * TCK-3011 (ADR-0139) — `show` et les réponses des gestes seulement : chaque geste que l'API accepterait
   * MAINTENANT pour ce lecteur, policy et état compris (`GestesDeLaFacture`). Absent, aucun geste.
   */
  abilities?: InvoiceAbilities;
};

export type InvoiceAbilities = {
  readonly send: boolean;
  readonly mark_paid: boolean;
  readonly cancel: boolean;
  /** Payer en ligne : une facture émise ou échue (`PaymentGatewayService::isPayable`), au client facturé seul (TCK-3205). */
  readonly pay: boolean;
  /** TCK-3742 (P320.02) — « Doublon remboursé ». */
  readonly refund_duplicate?: boolean;
  /** TCK-3748 (P320.04) — « Émettre un avoir » : payée, puis entièrement remboursée, sans avoir. */
  readonly credit?: boolean;
  /** P349.05 — « Remettre à payer » : payée à la main par erreur. */
  readonly reopen?: boolean;
};

export type InvoiceKind = 'invoice' | 'credit_note';

export type PayoutStatus =
  | 'awaiting_approval'
  | 'pending'
  | 'scheduled'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled';

/** TCK-3581 (P293.06) — `no_longer_member` : suspendu, retiré ou bloqué, sans dire lequel ; absent pour le bénéficiaire. */
type ActeurDuReversement = { readonly id: number; readonly name: string; readonly no_longer_member?: boolean };

export type Payout = {
  id: number;
  reference_number: string | null;
  lease_id: number | null;
  booking_id: number | null;
  agency_id: number | null;
  landlord_id: number;
  issued_by_id: number;
  status: PayoutStatus;
  /** TCK-594 (ADR-0039 §2) — le bénéficiaire explicite ; une caution rendue est `tenant`. */
  payee_role?: PayeeRole | null;
  /** TCK-2909 — acompte, solde, restitution, remboursement constaté, facture de prestataire ; `null` pour un reversement au bailleur antérieur. */
  nature?: 'advance' | 'balance' | 'deposit_refund' | 'refund' | 'provider_bill' | null;
  service_provider_bill_id?: number | null;
  approved_by_id?: number | null;
  approved_at?: string | null;
  processed_by_id?: number | null;
  issuer?: ActeurDuReversement | null;
  /** TCK-3581 (P293.06) — au détail, pour le personnel seul : jamais au bénéficiaire. */
  approver?: ActeurDuReversement | null;
  payout_method_id?: number | null;
  /** La destination n'est jamais rendue en clair (ADR-0039 §6). */
  destination_masked?: string | null;
  /** VERIF-594 M-4 — la destination prévue, que l'approbateur voit avant d'approuver. */
  payout_method_masked?: string | null;
  /** VERIF-594 M-4 — la destination approuvée, figée : le paiement ne part que vers elle. */
  approved_destination_masked?: string | null;
  period_start: string | null;
  period_end: string | null;
  gross_amount: number;
  commission_amount: number;
  fees_amount: number | null;
  /** TCK-3473 — la reprise imputée à ce reversement, `null` sans reprise ; `net_amount` en est déduit. */
  clawback_amount?: number | null;
  /** P351.03 (ADR-0159) — ce que l'agence rend au bailleur sur ce reversement ; compris dans `net_amount`. */
  credit_amount?: number | null;
  net_amount: number;
  currency: string | null;
  payment_method: string | null;
  transaction_id: string | null;
  scheduled_at: string | null;
  processed_at: string | null;
  failed_reason: string | null;
  notes: string | null;
  created_at: string | null;
  /**
   * TCK-3209 (ADR-0139) — les gestes que ce lecteur peut faire maintenant : au détail, et en liste sur
   * `include=abilities`. Absent, aucun geste.
   */
  abilities?: PayoutAbilities;
  /** TCK-3209 (ADR-0039 § 4) — le geste que SEULS les quatre yeux retiennent : grisé, avec sa phrase. */
  held_by_segregation?: 'approve' | 'pay' | null;
  /**
   * TCK-3451 (P293.02, P293.03) — au détail d'un reversement en attente, pour le personnel qui prépare et jamais au
   * bénéficiaire : personne ne peut l'approuver aujourd'hui, et un autre membre pourrait le refaire pour ce lecteur.
   */
  no_approver_left?: boolean;
  other_preparer_available?: boolean;
};

export type PayoutAbilities = {
  readonly approve: boolean;
  readonly pay: boolean;
  readonly cancel: boolean;
  readonly mark_failed: boolean;
};

/**
 * Unified payment-history row returned by `GET /api/payments/history`.
 * Merges BookingPayment + LeasePayment into a single shape.
 */
export type PaymentHistoryRow = {
  source: 'booking' | 'lease';
  id: number;
  reference_number: string | null;
  amount: number;
  currency: string | null;
  payment_method: string | null;
  payment_type: string | null;
  status: string | null;
  paid_amount: number;
  remaining_amount: number;
  /**
   * TCK-593 — lignes de loyer seulement (`PaymentController::leaseRow`) : la même lecture que
   * `LeasePaymentResource`. Le front affiche ces montants, il n'en recalcule aucun.
   */
  late_fee_amount?: number | null;
  late_fee_outstanding?: number;
  late_fee_payable_online?: boolean;
  amount_due?: number;
  date: string | null;
  paid_at: string | null;
  period_start?: string | null;
  period_end?: string | null;
  due_date?: string | null;
  booking_id: number | null;
  lease_id: number | null;
  property_id: number | null;
  customer_id: number | null;
  /** P351.01 (ADR-0159) — reçu par le bailleur : l'agence ne le détient pas. */
  received_by_landlord?: boolean;
  created_at: string | null;
  /**
   * TCK-2657 / TCK-2659 — l'encaissement NOMMÉ, servi par `include=payer,property,landlord` : la
   * fiche client qui paie (`payer.id` est celui de `filter[payer_id]`), le bien, le bailleur
   * (`landlord.id` est celui de `filter[landlord_id]`). Absents sans l'`include`, nuls quand la
   * relation manque.
   */
  payer?: {
    readonly id: number;
    readonly name: string | null;
    readonly phone?: string | null;
    /** TCK-2660 — le prénom et la langue du payeur, pour la relance (ADR-0105 § 1) ; `locale` nulle : l'écran choisit. */
    readonly first_name?: string | null;
    readonly locale?: string | null;
  } | null;
  property?: { readonly id: number; readonly title: string | null; readonly reference_number?: string | null } | null;
  landlord?: { readonly id: number; readonly name: string | null } | null;
  /** Jours de retard (≥ 1), nul sinon ; servi dès qu'un paramètre de TCK-2657 est passé. */
  days_late?: number | null;
  /** TCK-2658 — `include=reminders` : la dernière relance d'une ligne de bail (nulle sinon). */
  last_reminder?: {
    readonly at: string;
    /** TCK-2660 — `manual` (notée par l'agence) ou `automatic` (rappel du job, sans canal ni auteur). */
    readonly source?: 'manual' | 'automatic' | null;
    readonly channel?: string | null;
    /** TCK-2778 — ce que la relance relançait : le loyer (`rent`) ou la pénalité de retard seule (`late_fee`). */
    readonly subject?: 'rent' | 'late_fee' | null;
    readonly by?: { readonly id: number; readonly name: string | null } | null;
  } | null;
  reminders_count?: number;
};

export type PaymentHistoryTotals = {
  count: number;
  /** TCK-3190 — l'argent qui ENTRE : `amount`, `paid_amount` et `remaining_amount` excluent la caution rendue. */
  amount: number;
  paid_amount: number;
  remaining_amount: number;
  /** TCK-2733 — les cautions de la sélection (bail et séjour), que la tuile « Encaissé » exclut ; la caution rendue n'en est pas. */
  deposits_count?: number;
  /** TCK-2733 — la somme de leur `paid_amount`, sur toute la sélection (pas la page). */
  deposits_amount?: number;
  /** TCK-3190 (P258.02) — les cautions RENDUES de la sélection : de l'argent qui sort, dit à part. */
  deposit_refunds_count?: number;
  deposit_refunds_amount?: number;
  /** P351.01 (ADR-0159) — la part que des bailleurs ont reçue eux-mêmes, hors cautions : la tuile « Encaissé » l'exclut. */
  received_by_landlord_amount?: number;
  /** TCK-3192 (P258.03) — la devise des montants ci-dessus : celle de l'agence. Les comptes portent sur toutes. */
  currency?: string;
  /** Les mêmes montants dans chaque autre devise, sans conversion ; absent quand il n'y en a qu'une. */
  other_currencies?: AvecAutresDevises<
    'amount' | 'paid_amount' | 'remaining_amount' | 'deposits_amount' | 'deposit_refunds_amount' | 'received_by_landlord_amount'
  >['other_currencies'];
};

export type PayeeRole = 'landlord' | 'tenant' | 'service_provider';

export type PayoutMethodKind = 'wave' | 'orange_money' | 'free_money' | 'bank_transfer';

/**
 * TCK-594 (ADR-0039 §6) — une destination de paiement. Le titulaire lit son numéro en clair
 * (`account_identifier`) ; l'agence n'en voit que la forme masquée.
 */
export type PayoutMethod = {
  id: number;
  user_id?: number;
  kind: PayoutMethodKind;
  masked_identifier: string | null;
  account_identifier?: string | null;
  account_holder_name?: string | null;
  is_default: boolean;
  /** Pour l'agence qui lit : vérifiée par elle. Pour le titulaire : vérifiée par toutes les agences qui le paient. */
  verified: boolean;
  /** TCK-3977 (P335.02) — au titulaire seul : l'état chez chaque agence qui le paie, sans l'auteur. */
  agency_verifications?: readonly { readonly agency: { readonly id: number; readonly name: string }; readonly status: 'verified' | 'pending' }[];
  /** TCK-3583 (P293.07) — qui a vérifié, au personnel de l'agence ; absent pour le titulaire. */
  verified_by?: { readonly id: number; readonly name: string } | null;
  verified_at?: string | null;
  /**
   * TCK-2863 / TCK-2864 — `in_review` : RIB envoyé, pas encore vérifié (informatif : seul `verified` permet de
   * verser) ; `to_confirm` : rien d'envoyé. Absent d'une API plus ancienne.
   */
  verification_status?: 'verified' | 'in_review' | 'to_confirm';
  bank_statement_submitted_at?: string | null;
  bank_statement_media_id?: number | null;
};

/** P355.01, P355.04 — une facture réglée du bail dont la somme revient au bailleur. */
export type FactureDuBailleur = {
  payment_type: 'exit_penalty' | 'deposit_retention';
  lease_id: number;
  lease_reference: string | null;
  paid_at: string | null;
  commission_rate: number;
};

type PreparationLine = {
  id: number;
  reference_number: string | null;
  property_id: number | null;
  amount: number;
};

/**
 * TCK-2074 (P178.03) — la commission de la plateforme sur une pièce qu'elle a encaissée : l'agence
 * la porte, le bailleur n'en voit rien. Nuls hors des pièces soldées par la plateforme.
 */
type PlatformFeeFields = {
  settled_by_platform: boolean;
  platform_fee_rate: number | null;
  platform_fee: number | null;
  agency_received: number | null;
  commission_below_platform_fee: boolean;
};

/** `GET /api/payouts/preparation` — la lecture qui précède un reversement : rien ne s'y saisit. */
/** P351.03 — l'acompte que le bailleur a rendu à la place de l'agence, ou une commission qui n'est plus due. */
export type CreditDuBailleur = {
  id: number;
  part: 'booking_refund' | 'commission' | string;
  reference_number: string | null;
  credited_at: string;
  amount: number;
  currency: string;
};

/** P351.01 (ADR-0159) — un loyer, un acompte ou une pénalité reçus par le bailleur, et la commission qu'il en doit. */
export type RecuParLeBailleur = {
  kind: 'lease_payment' | 'booking_payment' | 'late_fee';
  id: number;
  payment_type: string | null;
  reference_number: string | null;
  property_id: number | null;
  paid_at: string | null;
  amount: number;
  commission_rate: number;
  commission: number;
  currency: string;
};

export type PayoutPreparation = {
  agency_id: number;
  landlord_id: number;
  period_start: string;
  period_end: string;
  currency: string;
  lines: {
    lease_payments: Array<PreparationLine & {
      payment_type: string | null;
      lease_id: number;
      lease_reference: string | null;
      paid_at: string | null;
      commission_rate: number;
      commission_rate_source: 'lease' | 'agency';
      commission: number;
    } & PlatformFeeFields>;
    booking_payments: Array<PreparationLine & {
      payment_type: string | null;
      booking_id: number;
      booking_reference: string | null;
      paid_at: string | null;
      commission_rate: number;
      commission: number;
    } & PlatformFeeFields>;
    service_provider_bills: Array<PreparationLine & { maintenance_request_id: number | null }>;
    /**
     * P206.01 (ADR-0039, amendement du 2026-10-24, point 6) — la pénalité de retard réglée, ligne
     * propre : `id` est la ligne de loyer qui la porte, `paid_at` la date de son règlement.
     */
    late_fees?: Array<PreparationLine & {
      lease_id: number;
      lease_reference: string | null;
      paid_at: string | null;
      commission_rate: number;
      commission_rate_source: 'lease' | 'agency';
      commission: number;
    }>;
    /** P355.01, P355.04 (ADR-0039) — l'indemnité de départ et la part retenue sur la caution, par leur facture réglée. */
    lease_invoices?: Array<PreparationLine & FactureDuBailleur & { commission_rate_source: 'lease' | 'agency'; commission: number } & Partial<PlatformFeeFields>>;
  };
  /**
   * `platform_fee` (TCK-2074) : la commission de la plateforme sur les pièces qu'elle a encaissées.
   * `clawback` (TCK-3473) : la reprise imputée ; `net` en est déduit, comme à la création.
   */
  totals: { gross: number; commission: number; fees: number; clawback: number; credit?: number; net: number; platform_fee: number };
  /** P268.01 — les pièces d'une autre devise : montrées, jamais reversables ici (devise de l'agence seule). */
  other_currencies?: AvecAutresDevises<'gross' | 'commission' | 'fees' | 'net'>['other_currencies'];
  /** TCK-4012 — tout ce que le bailleur doit encore à l'agence, imputé par ce calcul (`totals.clawback`) ou non. */
  clawback_outstanding: number;
  /** P351.03 (ADR-0159, point 5) — ce que l'agence doit rendre au bailleur, compris dans `net`. */
  credits?: CreditDuBailleur[];
  /** P351.04 (ADR-0159, point 6) — ce que le bailleur a reçu lui-même sur la période : dit, jamais compté. */
  received_by_landlord?: RecuParLeBailleur[];
  requires_approval: boolean;
  approval_threshold: number | null;
  /** VERIF-594 passe 2, N-3 — la fenêtre du cumul, en jours glissants (`PayoutApprovalRule::WINDOW_DAYS`). */
  approval_window_days: number;
  /**
   * P281.10 (TCK-3477) — les pièces de la période écartées du calcul, hors des totaux : encaissées par la plateforme et
   * pas encore versées à l'agence (`awaiting_platform`), ou acomptes à rembourser (`held_for_refund`, TCK-2154).
   */
  awaiting_platform: Array<{
    kind: 'lease_payment' | 'booking_payment' | 'late_fee' | 'lease_invoice';
    id: number;
    /** TCK-4058 — nomme la ligne d'un bail qui n'est pas un loyer. */
    payment_type?: string | null;
    reference: string | null;
    amount: number;
    currency: string;
    paid_at: string | null;
  }>;
  held_for_refund: Array<{
    id: number;
    booking_id: number;
    booking_reference: string | null;
    amount: number;
    currency: string;
    paid_at: string | null;
  }>;
  payout_methods: Array<Pick<PayoutMethod, 'id' | 'kind' | 'masked_identifier' | 'is_default' | 'verified' | 'verified_by'>>;
};

/**
 * TCK-594 (ADR-0039 §3) — le relevé de gérance d'un bailleur pour un mois (`YYYY-MM`) ou une année
 * (`YYYY`, l'attestation annuelle). Le même calcul nourrit le JSON, le PDF et le CSV.
 */
export type OwnerStatement = {
  agency: { id: number; name: string };
  /** P234.06 (TCK-2315) — `company_name` : la raison sociale d'un bailleur société, `null` sinon. */
  landlord: { id: number; name: string; company_name: string | null };
  period: string;
  annual: boolean;
  period_start: string;
  period_end: string;
  currency: string;
  totals: { gross: number; commission: number; fees: number; net: number; paid_out: number };
  /** P268.01 — les mêmes totaux dans les autres devises ; absent quand tout est dans `currency`. */
  other_currencies?: AvecAutresDevises<CleDuReleve>['other_currencies'];
  /** P206.03 (ADR-0057, amendement du 2026-10-24) — pénalités des échéances de la période non réglées. */
  late_fees_outstanding?: { count: number; amount: number } & AvecAutresDevises;
  payouts: Array<{
    id: number;
    reference_number: string | null;
    status: PayoutStatus;
    net_amount: number;
    currency?: string | null;
    transaction_id: string | null;
    processed_at: string | null;
    /** TCK-2651 — versé DANS la période (le « Déjà versé » du mois), pas seulement porteur d'une pièce. */
    paid_in_period?: boolean;
    /** TCK-2915 — le moyen du reversement, et sa nature (TCK-2909 ; `null` avant la colonne). */
    payment_method?: string | null;
    nature?: 'advance' | 'balance' | 'refund' | 'deposit_refund' | 'provider_bill' | string | null;
  }>;
  /** TCK-2915 — le compteur de l'onglet « Versements » : la longueur de `payouts[]`. */
  payouts_count?: number;
  /** TCK-2915 — la règle de versement : le jour du mandat, sinon celui de l'agence ; `null` sans règle. */
  payout_rule?: { day: number | null; source: 'mandate' | 'agency' | null };
  /**
   * TCK-2321 (P177.05) — le relevé envoyé : un mois qui en a un est servi depuis lui, et ce qui a
   * été écrit depuis vient en rectificatif. Nuls hors instantané (mois non envoyé, attestation).
   */
  snapshot?: { sent_at: string } | null;
  rectification?: OwnerStatementRectification | null;
  /**
   * TCK-2760 (ADR-0100, amendement du 2026-11-12) — le SOLDE cumulé au jour : ce que l'agence doit au
   * bailleur aujourd'hui, quel que soit le mois demandé. C'est le seul « reste à verser » qu'un écran
   * affiche (TCK-2651). L'écart du mois, `totals.remaining_to_pay`, n'est volontairement pas typé :
   * aucun écran ne doit le lire sous ce libellé.
   */
  balance?: ({ remaining_to_pay: number; as_of: string } & AvecAutresDevises<'remaining_to_pay'>) | null;
  /** TCK-2649 — le prochain reversement programmé au bailleur, `null` s'il n'y en a pas. */
  next_payout?: {
    id: number;
    scheduled_at: string | null;
    payment_method: string | null;
    status: PayoutStatus | null;
    net_amount: number;
    currency?: string | null;
    /** TCK-2915 — le compte du versement, MASQUÉ (« •••• 4521 »), et sa nature (`wave`, `bank_transfer`…). */
    payout_method_kind?: string | null;
    payout_method_masked?: string | null;
    /** `payout` : le compte du reversement ; `default` : le moyen par défaut vérifié pour l'agence. */
    payout_method_source?: 'payout' | 'default' | null;
  } | null;
  /** TCK-2649 — une ligne par bien du bailleur dans l'agence, sur la période. */
  properties?: OwnerStatementProperty[];
  /** Les pièces de la période ; seul le taux de commission de chacune est lu à l'écran (TCK-2651). */
  /** P351.01 — `received_by_landlord` manque aux relevés envoyés avant. */
  lines?: Partial<Record<'lease_payments' | 'booking_payments' | 'late_fees', Array<{ commission_rate?: number | null; payment_type?: string | null }>>> & {
    received_by_landlord?: RecuParLeBailleur[];
    /** P355.01, P355.04 — dites chacune sur sa ligne ; absentes d'un relevé envoyé avant elles. */
    lease_invoices?: Array<FactureDuBailleur & { id: number; amount: number; currency?: string | null }>;
  };
};

/** TCK-2649 — `properties[]` du relevé : le bien, son locataire et l'état du loyer sur la période. */
export type OwnerStatementProperty = {
  property_id: number;
  title: string | null;
  tenant_name: string | null;
  expected_rent: number;
  collected: number;
  commission: number;
  fees: number;
  net: number;
  has_movements: boolean;
  /** `paid`, `late`, `partial`, `due`, `none` (bail sans échéance émise) ou `vacant` (`RentMonthStatus`). */
  /** `refunded` : loyer échu reçu puis remboursé (TCK-2651, décision 18 du porteur). */
  month_status: 'paid' | 'late' | 'partial' | 'due' | 'none' | 'vacant' | 'refunded' | string;
  days_late: number | null;
  /** TCK-2915 — la référence du bail de la ligne, la vignette du bien (`null` sans photo). */
  lease_reference?: string | null;
  photo_url?: string | null;
  /**
   * TCK-2915 (ADR-0105, amendement du 2026-11-15) — les relances NOTÉES par l'agence des échéances en
   * retard de la période, de la plus récente à la plus ancienne. Jamais la note interne.
   */
  reminders?: Array<{ at: string | null; channel: 'whatsapp' | 'call' | string | null; by_name: string | null }>;
} & AvecAutresDevises<'expected_rent' | 'collected' | 'commission' | 'fees' | 'net'>;

/** Les totaux du relevé, dans une devise. */
export type CleDuReleve = 'gross' | 'commission' | 'fees' | 'net' | 'paid_out' | 'clawback' | 'credit';

export type OwnerStatementTotals = OwnerStatement['totals'] & { clawback?: number; credit?: number };

export type OwnerStatementRectification = {
  as_of: string;
  totals: OwnerStatementTotals;
  delta: Partial<Record<keyof OwnerStatementTotals, number>>;
  delta_other_currencies?: AvecAutresDevises<CleDuReleve>['other_currencies'];
  lines: { added: Record<string, unknown[]>; removed: Record<string, unknown[]> };
};

/** TCK-594 (ADR-0039 §8) — la facture d'un prestataire pour une intervention terminée. */
/** TCK-2911 (ADR-0120 § 1) — `draft` : « À facturer », lue du seul prestataire, envoyée par `POST …/submit`. */
export type ServiceProviderBillStatus = 'draft' | 'pending_validation' | 'validated' | 'rejected' | 'paid' | 'cancelled';

export type ServiceProviderBill = {
  id: number;
  maintenance_request_id: number | null;
  agency_id: number | null;
  property_id: number | null;
  provider_id: number;
  reference_number: string | null;
  provider_reference: string | null;
  amount: number;
  currency: string;
  /** Le montant dépasse le devis approuvé : l'agence le lit avant de valider. */
  exceeds_quote: boolean;
  status: ServiceProviderBillStatus;
  validated_at: string | null;
  /** TCK-3708 — qui a validé ou rejeté : servi au personnel de l'agence seul. */
  decided_by?: { readonly id: number; readonly name: string } | null;
  rejection_reason: string | null;
  rechargeable_to_landlord: boolean;
  imputed_payout_id: number | null;
  created_at: string | null;
  /** TCK-2911 (ADR-0120 § 1) — l'instant de « Facturer » (nul pour un brouillon ou une facture antérieure). */
  /** P367.03 — l'empreinte de la facture lue, renvoyée avec la décision (`expected_version`). */
  version?: string | null;
  submitted_at?: string | null;
  /** TCK-2911 — la pièce du prestataire, au détail seulement (URL d'API signée). */
  invoice?: { id: number; name: string; mime_type: string | null; size: number; url: string } | null;
  /** TCK-2654 — servis par `include=maintenanceRequest,property`, réduits au titre. */
  maintenance_request?: { readonly id: number; readonly title: string } | null;
  property?: { readonly id: number; readonly title: string } | null;
  /**
   * TCK-3135 (ADR-0139) — les gestes de CE lecteur, policy ET état compris (`GestesDeLaFactureDIntervention`) :
   * au détail, et en liste sur `include=abilities`. Absent, aucun geste.
   */
  abilities?: { readonly validate: boolean; readonly reject: boolean; readonly pay: boolean; readonly recharge: boolean; readonly submit: boolean };
};


/**
 * TCK-2649 / TCK-2650 (ADR-0100) — `GET /api/me/rent-summary` : ce que doit le locataire connecté, en
 * un montant calculé par l'API (pénalités comprises), et ce qui le compose. La page n'additionne rien.
 */
export type EtatDeLEcheancier = 'due' | 'up_to_date' | 'none';

export interface LigneDuDu {
  /**
   * `rent`, `charges` (TCK-2679), `regularization`, `penalty` (posées à la main, TCK-4058) ou `late_fee` : une
   * pénalité de retard restant due, même sur un loyer payé.
   */
  readonly kind: 'rent' | 'charges' | 'regularization' | 'penalty' | 'late_fee' | string;
  readonly lease_payment_id: number;
  readonly lease_id: number;
  /** TCK-4077 — le logement de l'échéance, montré quand le dû couvre plusieurs baux. */
  readonly property_title?: string | null;
  readonly payment_type: string | null;
  readonly due_date: string | null;
  readonly period_start: string | null;
  readonly period_end: string | null;
  readonly amount: number;
  readonly currency: string | null;
  readonly days_late: number | null;
  readonly payable_online: boolean;
}

export interface ProchainLoyer {
  readonly lease_id: number;
  readonly lease_payment_id: number;
  readonly due_date: string;
  readonly amount: number;
  readonly charges_amount: number;
  readonly currency: string | null;
  readonly payable_online: boolean;
}

export interface MoyensHorsLigne {
  readonly wave_number?: string;
  readonly orange_money_number?: string;
  readonly bank_details?: string;
  readonly agency_phone?: string;
}

export interface ResumeDuLoyer {
  readonly currency: string | null;
  readonly total_due: number;
  readonly parts: { readonly payable_online: number; readonly payable_at_agency: number };
  /** TCK-4065 — ce qui est dû dans une autre devise que `currency`, jamais additionné ; absent sans autre devise. */
  readonly other_currencies?: readonly { readonly currency: string; readonly total_due: number; readonly payable_online: number; readonly payable_at_agency: number }[];
  readonly items: readonly LigneDuDu[];
  readonly next_rent: ProchainLoyer | null;
  /** `null` : aucun bail (un client de réservation). */
  readonly schedule_state: EtatDeLEcheancier | null;
  readonly lease: {
    readonly id: number;
    readonly reference_number: string | null;
    readonly status: string | null;
    readonly monthly_rent: number | null;
    readonly monthly_charges: number | null;
    readonly currency: string | null;
    /** TCK-2852 (servi par TCK-2851) — jusqu'à quand court le bail (`AAAA-MM-JJ`). */
    readonly end_date?: string | null;
    /**
     * TCK-2852 (servi par TCK-2851) — la photo du bien (`cover_url`) et son lieu en « quartier, ville »
     * (`address_line`, jamais la rue).
     */
    readonly property: {
      readonly id: number;
      readonly title: string;
      readonly cover_url?: string | null;
      readonly address_line?: string | null;
    } | null;
    /**
     * TCK-2852 (servi par TCK-2851) — l'agent du bail, `null` sans agent ou s'il n'est plus personnel
     * actif de l'agence. Jamais de téléphone ni de courriel : le locataire lui écrit par la messagerie.
     */
    readonly agent?: { readonly user_id: number; readonly name: string; readonly avatar_url: string | null } | null;
    readonly agency: { readonly id: number; readonly name: string; readonly phone: string | null } | null;
  } | null;
  readonly offline_payment: MoyensHorsLigne | null;
  /**
   * TCK-2852 (servi par TCK-2851) — les fournisseurs EN LIGNE ouverts pour l'agence et la devise du bail
   * (`wave`, `orange_money`…, codes de `PaymentProvider`) ; `[]` sans bail.
   */
  readonly online_means?: readonly string[];
  /**
   * TCK-4077 — le dû agence par agence : `lease` et `offline_payment` ne parlent que d'UN bail, alors que
   * les montants réunissent tous ceux du compte.
   */
  readonly agencies?: readonly AgenceDuDu[];
}

export interface AgenceDuDu {
  readonly id: number;
  readonly name: string;
  readonly phone: string | null;
  readonly lease_ids: readonly number[];
  /** Un bail en cours chez elle. */
  readonly ongoing: boolean;
  readonly payable_at_agency: number;
  /** TCK-4065 — la devise de `payable_at_agency` ; absente d'une API d'avant : celle du résumé. */
  readonly currency?: string | null;
  readonly other_currencies?: readonly { readonly currency: string; readonly payable_at_agency: number }[];
  readonly offline_payment: MoyensHorsLigne | null;
}

/** TCK-4012 (ADR-0039, amendement du 2026-10-24, point 2.9) — une reprise que le bailleur doit encore. */
export interface RepriseEnCours {
  id: number;
  landlord_id: number;
  landlord_name: string | null;
  source_payout_id: number | null;
  /** La part remboursée (la pièce, ou sa pénalité de retard), ou la commission d'une somme reçue par le bailleur (P351.01). */
  part: 'payment' | 'late_fee' | 'commission' | 'late_fee_commission';
  lease_reference: string | null;
  booking_reference: string | null;
  property_title: string | null;
  refunded_at: string;
  amount: number;
  remaining: number;
  currency: string;
  /** Un reversement pas encore versé en porte une part : elle ne se solde pas à la main. */
  held_by_payout: boolean;
  abilities: { settle: boolean };
}
