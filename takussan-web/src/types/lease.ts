/**
 * Lease, LeasePayment and Guarantor types.
 * Aligned with `docs/models-spec.md#14-lease-`, `#15-leasepayment-`, `#27-guarantor-`.
 */

import type { AgencySuspension } from '@/types/agency-suspension';
import type { BookingStatus, CustomerReach } from '@/types/booking';
import type { VisiteAVenir } from '@/types/demande-ouverte';

export type LeaseStatus =
  | 'draft'
  | 'pending_signature'
  | 'active'
  | 'expired'
  // TCK-090 — early-termination request in flight (notice period running).
  | 'terminating'
  | 'terminated'
  | 'renewed';

export type LeaseType = 'residential_rent' | 'commercial_rent' | 'seasonal_rent' | 'sale';

export type PaymentFrequency = 'monthly' | 'quarterly' | 'yearly';

export type Currency = 'XOF' | 'XAF' | 'EUR' | 'USD';

export type LeasePaymentType =
  | 'rent'
  | 'charges'
  | 'deposit'
  | 'deposit_refund'
  | 'regularization'
  // TCK-4062 — une part du prix d'une vente.
  | 'sale_price'
  | 'penalty';

// TCK-593 — les valeurs de `PaymentStatus` côté API, à l'identique (`partial` n'y a jamais
// existé ; `partially_paid` et `failed`, si). VERIF-596 passe 5 (M-E) — `cancelled` : une échéance
// d'un bail parent que son renouvellement a remplacée.
export type LeasePaymentStatus =
  | 'pending'
  | 'paid'
  | 'late'
  | 'partially_paid'
  | 'failed'
  | 'refunded'
  | 'cancelled';

export type LeasePaymentMethod =
  | 'cash'
  | 'bank_transfer'
  | 'mobile_money'
  | 'wave'
  | 'orange_money'
  | 'free_money'
  | 'check'
  | 'card';

export type Lease = {
  id: number;
  property_id: number;
  landlord_id: number;
  tenant_id: number;
  agency_id: number | null;
  booking_id: number | null;
  renewed_from_lease_id: number | null;
  reference_number: string;
  type: LeaseType;
  status: LeaseStatus;
  start_date: string;
  end_date: string | null;
  renewal_date: string | null;
  monthly_rent: number | null;
  sale_price: number | null;
  currency: Currency;
  deposit_amount: number | null;
  deposit_refunded_amount: number | null;
  deposit_refunded_at: string | null;
  deposit_refund_reason: string | null;
  commission_amount: number | null;
  commission_rate: number | null;
  payment_frequency: PaymentFrequency;
  payment_day: number | null;
  /** ADR-0176 — ce qui est dû du mois d'entrée ; `null` : bail antérieur ou renouvellement. */
  entry_month_billing?: EntryMonthBilling | null;
  /**
   * P133.04 (TCK-1381) — pénalité de retard (%) et délai de grâce (jours) ; le renouvellement
   * les reprend du bail d'origine. Optionnels : une liste en champs choisis ne les rend pas.
   */
  late_fee_percent?: number | null;
  late_fee_grace_days?: number | null;
  /** TCK-3552 — les clauses du contrat ; rendues par le détail seul (`GET /api/leases/{id}`). */
  terms?: string | null;
  special_conditions?: string | null;
  signed_at: string | null;
  terminated_at: string | null;
  // TCK-090 — early-termination workflow snapshot. Always present on the
  // resource (the columns exist; null when no request is open).
  early_termination_requested_at?: string | null;
  early_termination_requested_by?: number | null;
  /** TCK-3902 — la partie qui a demandé la rupture ; `null` sur une demande ancienne sans auteur ; détail seul. */
  early_termination_requested_by_party?: 'tenant' | 'landlord' | 'agency' | 'platform' | null;
  early_termination_effective_date?: string | null;
  early_termination_penalty_amount?: number | null;
  /** P98.05 — mois que la résiliation exécutera (figés sur le bail, sinon le réglage) ; détail seul. */
  early_termination_penalty_months?: number;
  /** TCK-3863 — faux sans date de fin : aucune indemnité, seul le préavis ; détail seul. */
  early_termination_penalty_applies?: boolean;
  /** P355.02 — l'agence a renoncé à l'indemnité : elle n'est plus due. */
  early_termination_penalty_waived_at?: string | null;
  early_termination_reason?: string | null;
  early_termination_invoice_id?: number | null;
  notice_period_days?: number | null;
  // TCK-596 §4B (ADR-0042) — le contrat figé et les preuves de consentement. Rendus par le détail.
  contract_sha256?: string | null;
  signature_requested_at?: string | null;
  signatures?: readonly LeaseSignature[];
  /** Les rôles pour lesquels l'utilisateur courant peut signer — jugés par l'API. */
  can_sign_as?: readonly LeaseSignatureRole[];
  /** L'utilisateur courant peut figer le contrat et lancer la signature (gestionnaire du bail). */
  can_request_signature?: boolean;
  /** La voie papier : gestionnaire ET signataire possible pour le bailleur (`leases.sign`). */
  can_activate_on_paper?: boolean;
  /** TCK-3783 (P327.09) — ce qui empêche de conclure ce brouillon (bien archivé ou vendu), à qui le gère ; `null` : rien. */
  readonly conclusion_refusal?: 'lease.property_closed' | null;
  /**
   * P152.02 — les quatre gestes que `LeasePolicy` juge par capacité, jugés par l'API pour
   * l'utilisateur courant. Rendus par le détail seul ; absents, rien n'est offert.
   */
  abilities?: LeaseAbilities;
  /** TCK-3617 — l'agence du bail est suspendue, dit au tiers (locataire). */
  agency_suspension?: AgencySuspension | null;
  /**
   * TCK-2764 — la candidature d'où le bail est tiré et son statut, au seul lecteur qui peut abandonner
   * (détail) ; `null` quand le bail n'est tiré d'aucune réservation. Le dialogue d'abandon propose de
   * la fermer par son propre geste.
   */
  origin_booking?: { readonly id: number; readonly status: BookingStatus; readonly customer_reach?: CustomerReach | null } | null;
  /**
   * TCK-2764 r1, puis 4a — un état des lieux ENGAGÉ existe sur le brouillon (envoyé en signature, signé,
   * contesté, ou portant une signature) : l'API refuse l'abandon (`lease.abandon_has_inventory`). Un état
   * des lieux encore brouillon ne compte pas : il part avec le bail. Même lecteur que `origin_booking`.
   */
  has_inventory?: boolean;
  /** TCK-2679 — les charges mensuelles, terme du bail ; `null` sur un bail antérieur. TCK-2645 : la carte « Charges ». */
  monthly_charges?: number | null;
  /** TCK-2642 — le plafond de révision que CE bail exécute (figé, sinon l'agence, sinon le global) ; détail seul. */
  rent_review_cap_pct?: number;
  /** TCK-2642 / TCK-2645 — les parties nommées (`include=landlord,agent`) ; le téléphone, seulement quand l'API le sert. */
  landlord?: LeaseParty | null;
  agent?: LeaseParty | null;
  /**
   * TCK-2906 — le jour où la révision du loyer devient possible (la règle du motif `rent_review_open`) ;
   * passé quand elle est ouverte, `null` sans révision possible. Détail seul.
   */
  next_revision_date?: string | null;
  /** TCK-2906 — `include=maintenance_summary` : les interventions du bail que le lecteur lit. */
  maintenance_summary?: ResumeDesInterventions;
  /** TCK-2906 — `include=documentsCount` : les pièces déposées et les documents générés de l'onglet « Documents ». */
  documents_count?: number;
  /** TCK-2906 — `include=historyCount` : les entrées de l'onglet « Historique » ; absent pour qui ne le lit pas. */
  history_count?: number;
  /** TCK-3756 (ADR-0152) — ce qui était réglé avant Takussan ; `rent_settled_until` est le premier jour du dernier mois réglé. Détail seul. */
  settlement?: SettlementDuBail | null;
  /** La question que l'envoi en signature et l'activation attendent ; `null` quand le bail ne commence pas dans le passé. */
  settlement_question?: QuestionDeReprise | null;
  /** TCK-4062 (ADR-0174) — l'argent d'une vente : prix, versé (acompte compris), reste, et ce qu'une saisie peut encore porter ; `null` hors d'une vente. Détail seul. */
  sale_settlement?: { readonly price: number; readonly received: number; readonly remaining: number; readonly recordable: number } | null;
  /** TCK-3758 (ADR-0152) — les mois signalés sans loyer (`AAAA-MM`), à qui peut les émettre. Détail seul. */
  missing_rent_months?: readonly string[];
  created_at: string;
};

export type SettlementDuBail = {
  readonly rent_settled_until: string | null;
  readonly deposit_settled: boolean;
  readonly arrears_rent: number | null;
  readonly declared_at: string | null;
};

export type QuestionDeReprise = {
  /** Du mois de début au dernier mois payable d'avance (`AAAA-MM`). */
  readonly months: { readonly from: string; readonly to: string };
  /** Faux sans caution, et sur un renouvellement : la caution vit sur le bail d'origine. */
  readonly deposit: boolean;
  /** Déjà répondu à un envoi précédent. */
  readonly declared: boolean;
};

/** Le corps envoyé : `none`, ou le dernier mois réglé (`AAAA-MM`). */
export type DeclarationDeReprise = {
  readonly rent_settled_until: string;
  readonly deposit_settled?: boolean;
  readonly arrears_rent?: number;
};

/** TCK-2906 — `maintenance_summary` du bail et du bien : total, ouvertes, la dernière ouverte (`status` : la valeur de l'enum). */
export type ResumeDesInterventions = {
  readonly total: number;
  readonly open: number;
  readonly latest_open: { readonly id: number; readonly title: string | null; readonly status: string | null } | null;
};

/**
 * TCK-2645 — une partie du bail telle que `LeaseResource::party()` la projette : des noms, et le
 * téléphone au seul lecteur à qui l'API le sert (bailleur : le personnel de l'agence du bail et le
 * bailleur lui-même ; agent : le personnel de l'agence du bail — TCK-2906).
 */
export type LeaseParty = {
  readonly id: number;
  readonly first_name: string | null;
  readonly last_name: string | null;
  readonly full_name: string | null;
  readonly phone?: string | null;
};

export type LeaseSignatureRole = 'tenant' | 'landlord';

/**
 * TCK-3011 (ADR-0139) — chaque clé dit « ce geste est possible MAINTENANT pour ce lecteur », policy ET
 * état du bail compris (`GestesDuBail`). La fiche ne compare plus le statut pour décider ; elle peut le
 * lire pour présenter. Trois repères ne sont pas des gestes : `update` (le lecteur gère le bail),
 * `record_payment` (il encaisse sur ce bail ; l'état se juge par échéance) et `give_notice` (il en est
 * le locataire).
 */
export interface LeaseAbilities {
  readonly renew: boolean;
  readonly review_rent: boolean;
  readonly record_payment: boolean;
  readonly refund_deposit: boolean;
  /** P189.03 — `LeasePolicy::requestEarlyTermination` ; TCK-3011 : sur un bail en cours ou échu, hors préavis. */
  readonly request_early_termination: boolean;
  /** TCK-3011 — annuler le préavis : en préavis, avant sa date d'effet, indemnité non payée. */
  readonly cancel_early_termination?: boolean;
  /** P355.02 — renoncer à l'indemnité de départ encore due. */
  readonly waive_exit_penalty?: boolean;
  /** TCK-3536 (P300.01) — le bail court, son bien est encore en ligne, et le lecteur peut le passer « Loué ». */
  readonly mark_property_rented?: boolean;
  /** TCK-3610 (P300.09) — la vente est signée, son bien n'est pas encore « Vendu », et le lecteur peut l'y passer. */
  readonly mark_property_sold?: boolean;
  /** TCK-4061 — la vente est annulée, son bien est resté « Vendu », et le lecteur peut le remettre en vente. */
  readonly relist_property?: boolean;
  /** TCK-4062 — saisir une part du prix d'une vente signée. */
  readonly record_sale_payment?: boolean;
  /** TCK-3578 (P304.03) — modifier les termes : un brouillon, par qui gère le bail. */
  readonly edit_terms?: boolean;
  /** TCK-3011 — poser une ligne (charges, régularisation, pénalité) sur un bail qui court. */
  readonly add_payment?: boolean;
  /** TCK-3011 — générer l'échéancier d'un bail actif dont aucun loyer n'est émis. */
  readonly generate_schedule?: boolean;
  /** TCK-3758 (ADR-0152) — des mois sont signalés sans loyer (`missing_rent_months`), et le lecteur peut les émettre. */
  readonly issue_missing_rents?: boolean;
  /** TCK-3011 — envoyer, ou renvoyer, en signature : un brouillon ou un bail qui l'attend. */
  readonly request_signature?: boolean;
  /** TCK-3011 — signer le contrat figé, pour un rôle que le lecteur tient et n'a pas encore signé. */
  readonly sign?: boolean;
  /** P189.03 — `LeasePolicy::update` : l'ajout de garant et le lien de paiement d'une échéance. */
  readonly update: boolean;
  /**
   * TCK-2642 — les quatre gestes que la fiche ouvrait par le rôle ; TCK-2645 les lit. `leave_review`
   * et `give_notice` sont des gestes du LOCATAIRE (hors `Gate::before` : faux pour le super-admin) ;
   * `give_notice` est le repère « le lecteur est le locataire » (décision 12 de TCK-2645). Optionnels :
   * un bail lu avant TCK-2642 ne les porte pas, et rien n'est alors offert.
   */
  readonly add_document?: boolean;
  readonly download_contract?: boolean;
  readonly leave_review?: boolean;
  readonly give_notice?: boolean;
  /** TCK-2645 (décision 3) — « Passer outre » le plafond de révision : capacité ET plafond non figé. */
  readonly rent_review_force?: boolean;
  /**
   * TCK-2764 — abandonner le brouillon (`DELETE /api/leases/{id}`) : la règle de `update`, sur un bail
   * `draft`. TCK-3011 — et sans échéance saisie ni état des lieux engagé : faux quand l'API le refuserait
   * (la fiche dit alors pourquoi, `raisonDAbandonEmpeche`).
   */
  readonly abandon?: boolean;
  /**
   * TCK-607 (n3, ADR-0042 amendé le 2026-11-16) — « Ajouter un garant » : la règle d'`update`, sur un
   * bail non signé (`draft`, `pending_signature`) ou l'enfant `active` d'un renouvellement qui n'a
   * encore aucun garant. Ailleurs l'API rend 409 `lease.guarantors_frozen` : la fiche n'offre rien.
   * Optionnel : absent, rien n'est offert.
   */
  readonly attach_guarantor?: boolean;
  /** P351.07 (ADR-0049) — le bailleur a activé ce bail sans commission : l'administrateur la complète, une fois. */
  readonly complete_commission?: boolean;
}

/**
 * TCK-596 §4B (ADR-0042 §3) — une preuve de consentement. Jamais l'IP ni l'agent utilisateur :
 * l'API ne les rend pas. `current` : la preuve porte sur le contrat figé en vigueur.
 */
export type LeaseSignature = {
  id: number;
  role: LeaseSignatureRole;
  method: 'otp' | 'paper';
  signed_at: string | null;
  document_sha256: string;
  current: boolean;
  signer_name: string | null;
  on_behalf_of_name: string | null;
  otp_channel: 'sms' | 'mail' | null;
};

/**
 * TCK-593 — aligné CLÉ PAR CLÉ sur `LeasePaymentResource` (`takussan-api`,
 * `LeasePaymentResourceContractTest::KEYS`). Le type déclarait `late_fee` là où l'API envoie
 * `late_fee_amount` : le « +X FCFA » de l'échéancier ne s'affichait jamais. Il déclarait aussi
 * `transaction_id` et `updated_at`, que la ressource n'envoie pas.
 *
 * Les montants dus sont calculés UNE fois, par l'API : `amount_due` est exactement ce que la
 * passerelle demandera, pénalité comprise si `late_fee_payable_online`. Aucun écran ne refait
 * l'addition.
 */
export type LeasePayment = {
  id: number;
  reference_number: string | null;
  lease_id: number;
  payer_id: number;
  collector_id: number | null;
  /** P351.01 (ADR-0159) — reçu par le bailleur : l'agence ne le détient pas. */
  received_by_landlord?: boolean;
  amount: number;
  currency: Currency;
  payment_method: LeasePaymentMethod | null;
  payment_type: LeasePaymentType;
  period_start: string;
  period_end: string;
  due_date: string | null;
  paid_at: string | null;
  status: LeasePaymentStatus;
  paid_amount: number;
  remaining_amount: number;
  late_fee_amount: number | null;
  late_fee_applied_at: string | null;
  late_fee_paid_at: string | null;
  /** P206.04 (ADR-0039, amendement du 2026-10-24, point 7) — la part de pénalité rendue par un remboursement. */
  late_fee_refund_amount?: number | null;
  /** Pénalité restant due (0 si aucune, ou réglée). Ne se lit jamais dans `status`. */
  late_fee_outstanding: number;
  /** La pénalité restant due est INCLUSE dans `amount_due`. */
  late_fee_payable_online: boolean;
  /** Ce que le paiement en ligne demandera ; 0 si l'échéance n'est pas payable. */
  amount_due: number;
  /**
   * TCK-2778 — verdicts de l'API sur la pénalité de retard SEULE, restée due sur un loyer payé : la
   * relance notée est admise (`subject: late_fee`), et le lien qui ne fait payer qu'elle aussi
   * (l'agence l'encaisse en ligne). Le front ne refait pas la règle.
   */
  late_fee_reminder_allowed?: boolean;
  late_fee_link_allowed?: boolean;
  receipt_available: boolean;
  /**
   * TCK-1831 (P183.01) — en retard, jugé par l'API à la règle de `scopeOverdue` : `late`, ou
   * `pending`/`partially_paid` dû AVANT aujourd'hui ; jamais pour une restitution de caution. Le
   * front ne compare pas `due_date` à l'horloge du navigateur.
   */
  is_overdue: boolean;
  /**
   * TCK-608 — un encaissement en double (part pénalité comprise) reste à rendre au locataire : la
   * gestion le constate par « Doublon remboursé ». Optionnel : une réponse antérieure ne le porte pas.
   */
  duplicate_refund_pending?: boolean;
  /** ADR-0159, point 7 — Takussan a encaissé cette somme : l'agence n'a pas de geste. */
  duplicate_refund_by_platform?: boolean;
  /** ADR-0159, point 9 — ce qui reste à rendre, un remboursement partiel déduit ; `null` s'il n'y a rien. */
  duplicate_refund_amount?: number | null;
  /**
   * TCK-2958 (ADR-0128 § 4) — les gestes du lecteur sur l'échéance, jugés par l'API ; rendus par
   * l'échéancier du bail et repris par la carte du fil. Optionnel : une réponse antérieure ne les porte pas.
   */
  abilities?: { pay: boolean; remind: boolean; record_payment: boolean; write_off?: boolean; annul_payment?: boolean; annul_late_fee?: boolean };
  /**
   * TCK-3186 (P264.06) — la dernière ouverture du lien de paiement en cours (`null` : aucun lien, ou jamais ouvert).
   * Rendue par l'échéancier à l'agence seule.
   */
  payment_link_opened_at?: string | null;
  notes: string | null;
  created_at: string;
};

export type Guarantor = {
  id: number;
  first_name: string;
  last_name: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  id_type: 'id_card' | 'passport' | 'driving_license' | null;
  /** TCK-954 (ADR-0070) — la pièce et le revenu ne sortent plus que masqués (`•••• 5566`, `••••`). */
  id_number_masked: string | null;
  occupation: string | null;
  employer: string | null;
  monthly_income_masked: string | null;
  relationship_to_tenant: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * TCK-2643 — d'où vient une valeur préremplie : l'annonce du bien, un réglage de l'agence du bien, ou
 * le catalogue de la plateforme (qui porte le défaut). L'écran le dit à côté du champ.
 */
/** ADR-0176 — jours habités, mois entier, ou offert. */
export type EntryMonthBilling = 'prorated' | 'full' | 'free';

export type SourceDuDefaut = 'property' | 'agency' | 'platform';

export type DefautDuBail<T = number> = { readonly value: T; readonly source: SourceDuDefaut };

/** TCK-3606 — un séjour confirmé, sans son voyageur : `end_date` est le jour du départ. */
export interface SejourConfirme {
  readonly id: number;
  readonly reference_number: string | null;
  readonly start_date: string;
  readonly end_date: string;
}

/**
 * TCK-2643 — `GET /api/leases/defaults?property_id=` (`App\Services\Lease\LeaseDefaults`). Préremplir
 * n'est pas imposer : le formulaire n'écrit que les champs que l'agent n'a pas touchés. `null` : rien
 * à reprendre (un bien loué à l'année n'a pas de loyer mensuel ; `property_price` le dit).
 */
export type LeaseDefaults = {
  readonly property_id: number;
  readonly type: LeaseType;
  readonly currency: Currency;
  readonly property_price: { readonly amount: number; readonly period: string | null; readonly contract_type: string | null } | null;
  readonly monthly_rent: DefautDuBail | null;
  readonly sale_price: DefautDuBail | null;
  readonly monthly_charges: DefautDuBail | null;
  readonly deposit_months: DefautDuBail | null;
  readonly deposit_amount: DefautDuBail | null;
  readonly advance_months: DefautDuBail | null;
  readonly agency_fee_months: DefautDuBail | null;
  readonly payment_day: DefautDuBail;
  readonly entry_month_billing?: DefautDuBail<EntryMonthBilling>;
  readonly late_fee_percent: DefautDuBail;
  readonly late_fee_grace_days: DefautDuBail;
  readonly early_termination_penalty_months: DefautDuBail;
  readonly rent_review_max_pct: DefautDuBail;
  /** TCK-2906 — le préavis de départ, en jours (aucun réglage : le défaut de la plateforme). */
  readonly notice_period_days?: DefautDuBail;
  /** TCK-2734 — les candidatures ouvertes du bien, que la création du bail clôturera (ou complétera). */
  readonly open_applications: readonly { readonly id: number; readonly customer_id: number }[];
  /** TCK-3540 (P300.07) — les visites à venir que l'appelant peut annuler ; vide pour un renouvellement et une vente. */
  readonly upcoming_visits?: readonly VisiteAVenir[];
  /**
   * ADR-0148 (TCK-3479) — les baux en cours du bien (`active`, `terminating`), ventes exceptées ; `end_date` est la fin
   * effective (celle du préavis), `null` sans terme. Absent d'une API antérieure.
   */
  readonly ongoing_leases?: readonly {
    readonly id: number;
    readonly reference_number: string | null;
    readonly start_date: string;
    readonly end_date: string | null;
  }[];
  /** ADR-0148 (TCK-3610) — la vente déjà signée du bien : une seconde ne prendra pas effet. Absent d'une API antérieure. */
  readonly active_sales?: readonly { readonly id: number; readonly reference_number: string | null; readonly start_date: string }[];
  /**
   * TCK-3606 (P300.03) — les séjours confirmés à venir du bien ; pour un brouillon, ceux que ses dates recouvrent. Vide
   * pour une vente. Absent d'une API antérieure.
   */
  readonly confirmed_stays?: readonly SejourConfirme[];
  /** À qui fixe la commission seul, et jamais un terme du bail ; il préremplit la commission d'une vente (TCK-3626). */
  readonly agency_commission_rate?: DefautDuBail | null;
  /** TCK-3867 — l'appelant écrit ce taux : le lien vers le réglage, quand il manque. Servi avec lui. */
  readonly can_edit_commission_rate?: boolean;
  /** TCK-2832 — l'appelant écrit les réglages de bail de l'agence du bien : l'encart montre « Modifier ». */
  readonly can_edit_agency_settings?: boolean;
};
