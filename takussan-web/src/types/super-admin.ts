import type { ModerationReasonCode } from '@/lib/moderation-reasons';

export type AdminAgency = {
  id: number;
  name: string;
  slug: string;
  status: 'active' | 'inactive' | 'suspended' | null;
  is_verified: boolean;
  verified_at: string | null;
  primary_admin_id: number | null;
  license_number: string | null;
  email: string | null;
  phone: string | null;
  logo_url: string | null;
  properties_count: number;
  members_count: number;
  last_activity_at: string | null;
  created_at: string | null;
  // TCK-3083 — les clés de TCK-3080, servies par la seule liste (`AgencyModerationController::index`) : optionnelles,
  // la fiche et les sélecteurs d'agence ne les lisent pas.
  /** Complet au geste `platform.kyc.view` ; réduit en dessous (`state` ∈ verified|expiring|not_verified, sans `dossier_id`). */
  kyc?: AdminAgencyKyc;
  plan?: AdminAgencyPlan | null;
  /** `super_admin` seul : clé ABSENTE sinon. */
  pending_upgrade?: { id: number; submitted_at: string | null } | null;
  /** Chaîne décimale (principe 3). */
  revenue_30d?: string | null;
  /** P268.06, P328.01 — la devise de l'agence, celle de `revenue_30d` ; le revenu des autres devises suit. */
  currency: string;
  other_currencies?: readonly { readonly currency: string; readonly revenue_30d: string }[];
  city?: string | null;
};

// TCK-3083 — l'état KYC d'une agence dans la liste (TCK-3080, `AgencyKycState`).
export type AdminAgencyKycState = 'missing' | 'pending' | 'submitted' | 'verified' | 'rejected' | 'expiring' | 'not_verified';
export type AdminAgencyKyc = {
  state: AdminAgencyKycState;
  expires_at: string | null;
  /** Forme complète seulement. */
  dossier_id?: number | null;
  submitted_at?: string | null;
};
export type AdminAgencyPlan = {
  code: string | null;
  label: string | null;
  status: 'trialing' | 'active' | 'past_due' | 'suspended' | null;
  trial_ends_at: string | null;
};

export type AdminAgenciesResponse = {
  data: AdminAgency[];
  meta: {
    total: number;
    current_page: number;
    last_page: number;
    per_page: number;
    // TCK-3083 — les comptes des jetons (TCK-3080) ; `kyc_to_review` absent sans `platform.kyc.view`, `upgrade_pending` hors `super_admin`.
    counts?: {
      kyc_to_review?: number;
      kyc_expiring?: number;
      upgrade_pending?: number;
      suspended?: number;
      trial_ending?: number;
    };
  };
};

export type AdminAgencyDetail = AdminAgency & {
  /** TCK-600 — motif et date de la dernière suspension ; `null` hors suspension. */
  suspension?: { reason: string | null; suspended_at: string | null } | null;
  website: string | null;
  description: string | null;
  commission_rate: number | null;
  currency: string | null;
  founded_at: string | null;
  logo_url: string | null;
  public_url: string;
  primary_admin: {
    id: number;
    full_name: string;
    email: string;
    // TCK-3084 — servi avec `primary_admin` (`platform.users.view`, lecture journalisée par l'API, TCK-3080).
    phone?: string | null;
  } | null;
  address: {
    line1: string | null;
    line2: string | null;
    city: string | null;
    region: string | null;
    country: string | null;
  } | null;
  // TCK-3084 — ce que la fiche dit d'un coup d'œil (TCK-3080, `AgencyDetailController::attention`).
  plan?: AdminAgencyDetailPlan | null;
  pending_decisions?: AdminAgencyDecision[];
  legal?: AdminAgencyLegal;
  /** TCK-3738 — aucun administrateur ne peut ouvrir de session. `super_admin` seul : clé ABSENTE sinon. */
  without_administrator?: boolean;
};

// TCK-3084 — les formes de la fiche d'agence (TCK-3080).
export type AdminAgencyDetailPlan = AdminAgencyPlan & {
  /** Chaîne décimale (« 3.00 »), dérogation comprise. */
  fee_pct_effective?: string;
  current_period_end?: string | null;
};
/** Une décision qui attend Takussan, déjà FILTRÉE par geste par l'API (jamais un élément refusé). */
export type AdminAgencyDecision =
  | { kind: 'kyc_submitted'; since: string | null; target: { type: 'kyc_dossier'; id: number } }
  | { kind: 'kyc_expiring'; due_at: string | null; target: { type: 'kyc_dossier'; id: number } }
  | { kind: 'upgrade_pending'; since: string | null; target: { type: 'agency_upgrade_request'; id: number } };
export type AdminAgencyLegal = {
  legal_name: string | null;
  rccm: string | null;
  ninea_masked: string | null;
  /** `super_admin` seul : clé ABSENTE sinon. */
  ninea?: string | null;
};
export type AdminAgencyHistoryEvent = {
  event: string;
  at: string | null;
  /** `super_admin` seul : clé ABSENTE sinon. */
  causer?: { id: number; name: string | null } | null;
  detail: { reason?: string; plan_id?: number; expires_at?: string };
};
export type AdminAgencyHistoryResponse = {
  data: AdminAgencyHistoryEvent[];
  meta: { total: number; current_page: number; last_page: number; per_page: number };
};
export type AdminAgencyMoney = {
  /** P268.06 — la devise de l'agence ; dans chaque bloc, une autre devise suit dans `other_currencies`. */
  currency?: string;
  payments_30d: { count: number; amount: string | number; other_currencies?: readonly { readonly currency: string; readonly amount: string }[] };
  payouts: { pending_amount: string | number; last_paid_at: string | null; other_currencies?: readonly { readonly currency: string; readonly pending_amount: string }[] };
  credits_balance: number;
  active_boosts: number;
};
export type AdminAgencyMoneyResponse = { data: AdminAgencyMoney };
export type AdminSubscriptionPreviewSide = {
  plan: { id: number; code: string; label: string } | null;
  monthly_amount: string | null;
  fee_pct: string;
  fee_cap?: string | null;
  limits: Record<string, number | null>;
};
export type AdminSubscriptionPreview = {
  from: AdminSubscriptionPreviewSide | null;
  to: AdminSubscriptionPreviewSide;
  over_quota: { properties: number; agents: number };
};
export type AdminSubscriptionPreviewResponse = { data: AdminSubscriptionPreview };

export type AdminAgencyDetailResponse = { data: AdminAgencyDetail };

export type KycDossierStatus = 'pending' | 'submitted' | 'verified' | 'rejected';

export type KycDocument = {
  id: number;
  file_name: string;
  mime_type: string | null;
  size: number;
  document_type: 'rccm' | 'ninea' | 'director_id' | string;
  signed_url: string;
  /**
   * ⚠ L'expiration du LIEN SIGNÉ (`signed_url`, valable quelques minutes) — PAS celle de la pièce.
   * L'échéance de la pièce elle-même est {@link document_expires_at}.
   */
  expires_at: string;
  /**
   * TCK-601 — l'échéance de la PIÈCE (`YYYY-MM-DD`), posée au dépôt ; obligatoire pour la pièce du
   * dirigeant (`director_id`), nulle pour une pièce qui n'expire pas. Absente d'une réponse
   * antérieure au ticket.
   */
  document_expires_at?: string | null;
  /**
   * TCK-2669 — le numéro que porte la pièce (RCCM, NINEA), saisi au dépôt ; nul quand il n'a pas été
   * saisi. C'est lui que « Reprendre ces deux numéros » recopie dans les mentions légales (TCK-2670).
   */
  document_number?: string | null;
};

/**
 * TCK-601 — les AUTRES agences qui portent le même NINEA / RIB professionnel que ce dossier (ou
 * cette demande de passage). Super-admin seulement : la clé est absente pour tout autre lecteur.
 * Un signal pour la revue, jamais un refus.
 */
export type SharedLegalIdentifiers = {
  ninea: Array<{ id: number; name: string }>;
  rib_pro: Array<{ id: number; name: string }>;
};

/**
 * Le SUJET du dossier, tel que `KycDossierResource` l'émet quand la relation est chargée
 * (TCK-362). Optionnel parce que la ressource ne le pose que sous `whenLoaded` : un appelant qui
 * n'envoie pas `include=subject` n'obtient rien, et lire `subject!.name` serait un mensonge de
 * typage. `name` est nul pour tout sujet qui n'est pas une agence — aucun n'ouvre de dossier
 * aujourd'hui, mais le champ est polymorphe côté base.
 */
export type KycDossierSubject = {
  id: number;
  type: string;
  name: string | null;
  slug: string | null;
};

export type KycDossier = {
  /** Nul pour une agence qui n'a encore aucun dossier : la lecture ne le crée pas (TCK-3172). */
  id: number | null;
  subject_type: string;
  subject_id: number;
  subject?: KycDossierSubject | null;
  status: KycDossierStatus;
  submitted_at: string | null;
  reviewed_at: string | null;
  reviewed_by: number | null;
  /** TCK-3708 — l'opérateur qui a décidé : servi à la console seule. */
  reviewer?: { id: number; name: string } | null;
  rejection_reason: string | null;
  metadata: Record<string, unknown>;
  documents: KycDocument[];
  /**
   * TCK-601 — l'échéance du dossier vérifié (ISO 8601) : la plus proche des pièces les plus
   * récentes de chaque type. Nulle tant que le dossier n'est pas vérifié ou qu'aucune pièce
   * n'expire.
   */
  expires_at?: string | null;
  /**
   * TCK-2671 — quand la pièce du dirigeant d'un dossier VÉRIFIÉ se remplace : `opens_on` est le
   * premier jour civil (`AAAA-MM-JJ`) où l'API l'accepte (`KycWorkflowService::renewalOpensOn()`).
   * Nul pour un dossier non vérifié ou sans échéance. Le front ne recalcule pas la fenêtre.
   */
  renewal?: { document_type: string; opens_on: string } | null;
  /** TCK-601 — super-admin seulement ; voir {@link SharedLegalIdentifiers}. */
  shared_identifiers?: SharedLegalIdentifiers;
  created_at: string | null;
  updated_at: string | null;
};

export type KycDossierResponse = { data: KycDossier };

export type KycDossiersResponse = {
  data: KycDossier[];
  meta: {
    total: number;
    current_page: number;
    last_page: number;
    per_page: number;
  };
};

export type Plan = {
  id: number;
  code: string;
  label: string;
  description: string | null;
  monthly_price_xof: number;
  platform_fee_pct: number;
  /** TCK-4098 — le plafond de la commission par paiement, en FCFA ; `null` : sans plafond. */
  platform_fee_cap_xof?: number | null;
  trial_days: number;
  limits: Record<string, number>;
  is_active: boolean;
  sort_order: number;
  // TCK-3046 — l'impact d'une modification, posé par `PlanController` (TCK-3045) : absent d'un plan inclus ailleurs.
  agencies_count?: number;
  trialing_count?: number;
  past_due_count?: number;
  fee_override_count?: number;
  /** Chaîne décimale (`numeric(14,2)`), XOF. */
  monthly_revenue?: string;
  created_at: string | null;
  updated_at: string | null;
};

export type PlansResponse = { data: Plan[] };
export type PlanResponse = { data: Plan };

export type PlanPayload = {
  code?: string;
  label?: string;
  description?: string | null;
  monthly_price_xof?: number;
  platform_fee_pct?: number;
  platform_fee_cap_xof?: number | null;
  trial_days?: number;
  /** TCK-3046 — au `PATCH`, une clé à `null` retire la borne (l'API fusionne clé par clé). */
  limits?: Record<string, number | null>;
  is_active?: boolean;
  sort_order?: number;
};

export type AgencySubscription = {
  id: number;
  agency_id: number;
  plan_id: number;
  status: 'trialing' | 'active' | 'past_due' | 'suspended' | 'ended';
  trial_ends_at: string | null;
  current_period_start: string;
  current_period_end: string;
  ended_at: string | null;
  platform_fee_pct_override: number | null;
  platform_fee_cap_xof_override?: number | null;
  limits_override: Record<string, number>;
  effective_platform_fee_pct: number;
  effective_platform_fee_cap_xof?: number | null;
  effective_limits: Record<string, number>;
  plan?: Plan;
  created_at: string | null;
  updated_at: string | null;
};

export type AgencySubscriptionResponse = { data: AgencySubscription | null };

// TCK-3046 — une ligne de la liste transverse des abonnements (`GET admin/subscriptions`, TCK-3045).
export type AdminSubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'suspended';
export type AdminSubscriptionRow = {
  id: number;
  agency: { id: number; name: string | null };
  plan: { id: number; code: string | null; label: string | null };
  status: AdminSubscriptionStatus;
  started_at: string | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  /** Chaîne décimale : le prix du plan. */
  monthly_amount: string;
  currency: string;
  fee_pct_effective: number;
};
export type AdminSubscriptionsResponse = {
  data: AdminSubscriptionRow[];
  meta: { current_page: number; last_page: number; per_page: number; total: number; counts: Record<AdminSubscriptionStatus, number> };
};
// fin TCK-3046

export type AdminAgencyHealth = {
  active_properties: number;
  properties_in_moderation: number;
  transactions_30d: number;
  revenue_30d: number;
  currency?: string;
  other_currencies?: readonly { readonly currency: string; readonly revenue_30d: string }[];
  last_platform_payment_at: string | null;
  open_complaints: number;
};

export type AdminAgencyHealthResponse = { data: AdminAgencyHealth };

export type AdminAgencyTeamMember = {
  id: number;
  first_name: string | null;
  last_name: string | null;
  full_name: string;
  email: string;
  status: string | null;
  roles: string[];
  last_login_at: string | null;
  // TCK-3084 — la colonne « Double authentification » de l'équipe (TCK-3080).
  two_factor_enabled?: boolean;
};

export type AdminAgencyTeamResponse = {
  data: AdminAgencyTeamMember[];
  meta: {
    total: number;
    current_page: number;
    last_page: number;
    per_page: number;
  };
};

export type AgencyProvisioningResponse = {
  data: {
    agency: {
      id: number;
      name: string;
      slug: string;
      status: string | null;
      is_verified: boolean;
      primary_admin_id: number | null;
      // TCK-270 — display currency picked at provisioning time.
      currency: string | null;
    };
    admin: {
      id: number;
      first_name: string | null;
      last_name: string | null;
      full_name: string;
      email: string;
      preferred_language: string | null;
    };
  };
};

export type AdminUserDetail = {
  id: number;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  status: string | null;
  preferred_language: string | null;
  timezone: string | null;
  email_verified_at: string | null;
  phone_verified_at: string | null;
  last_login_at: string | null;
  two_factor_enabled: boolean;
  mfa_enabled: boolean;
  /** P83.04 (TCK-1775) — échéance du verrou de connexion qui court, `null` sans verrou (un verrou échu rend `null`). */
  locked_until: string | null;
  force_2fa_reconfigure: boolean;
  created_at: string | null;
  roles: Array<{ name: string; team_id: number | null }>;
  profiles: {
    agent: Array<{ id: number; agency_id: number; agency_name: string | null; status: string | null; license_number: string | null }>;
    owner: Array<{ id: number; agency_id: number; agency_name: string | null; status: string | null }>;
    service_provider: { id: number; status: string | null } | null;
  };
  agencies: Array<{ id: number; name: string; slug: string }>;
};

export type AdminUserDetailResponse = { data: AdminUserDetail };

export type AdminUserSession = {
  id: number;
  name: string;
  last_used_at: string | null;
  ip: string | null;
  user_agent: string | null;
  created_at: string | null;
  expires_at: string | null;
};

export type AdminUserSessionsResponse = {
  data: AdminUserSession[];
  meta: {
    total: number;
    current_page: number;
    last_page: number;
    per_page: number;
  };
};

export type SystemMetrics = {
  agencies: {
    total: number;
    verified: number;
    active: number;
    suspended: number;
    verification_rate: number;
  };
  users: {
    total: number;
    active: number;
  };
  properties: {
    published: number;
    pending_review: number;
  };
  leases: {
    active: number;
  };
  revenue: {
    /**
     * TCK-595 (ADR-0057) — le FLUX ENCAISSÉ : loyers et réservations payés, jamais une caution ni sa
     * restitution. Optionnel : une API antérieure ne le rend pas, et la tuile retombe alors sur
     * `platform_total_paid` (même valeur pendant la transition).
     */
    collected_total?: number;
    /** @deprecated TCK-595 — remplacé par `collected_total`, gardé le temps de la transition. */
    platform_total_paid: number;
    /** Volume d'affaires des 30 derniers jours (loyers et réservations payés). */
    gmv_30d?: number;
    platform_fees_30d?: number;
    /** Frais plateforme ÷ volume d'affaires, en fraction (`0.0833`), `null` sans volume. */
    take_rate?: number | null;
    /** Abonnements payants seulement : les essais en sont sortis (ADR-0057 §3). */
    mrr?: number;
    mrr_trialing?: number;
    active_subscriptions?: number;
    currency: string;
    /** P268.06 — les mêmes flux dans chaque autre devise. */
    other_currencies?: readonly { readonly currency: string; readonly collected_total?: string | number; readonly gmv_30d?: string | number; readonly platform_fees_30d?: string | number }[];
  };
  /**
   * TCK-360 — le point de comparaison à J-30, jamais la variation elle-même.
   *
   * `previous` ne porte QUE les métriques réellement reconstructibles côté API. Une clé absente
   * signifie « pas de période de comparaison » — et c'est pour cela qu'elle est optionnelle plutôt
   * que nullable à zéro : un `0` se soustrait, une absence non.
   *
   * `trend` lui-même est optionnel : une réponse antérieure au ticket (cache, mock, environnement
   * non déployé) n'en porte pas, et l'accueil doit rendre les tuiles sans delta plutôt que planter.
   */
  trend?: {
    period_days: number;
    since: string;
    /**
     * TCK-595 (ADR-0057 §4) — lu dans l'instantané quotidien de J-30. `revenue_collected_total` et
     * `revenue_mrr` remplacent `revenue_platform_total_paid`, qui n'est plus émis.
     */
    previous: {
      agencies_total?: number;
      users_total?: number;
      revenue_collected_total?: number;
      revenue_mrr?: number;
    };
  };
  generated_at: string;
};

export type SystemMetricsResponse = { data: SystemMetrics };

export type AuditLogEntry = {
  id: number;
  log_name: string | null;
  event: string | null;
  description: string | null;
  causer_type: string | null;
  causer_id: number | null;
  subject_type: string | null;
  subject_id: number | null;
  properties: Record<string, unknown> | null;
  /** TCK-600 (ADR-0055) — l'opérateur, quand l'entrée s'est écrite pendant une impersonation. */
  impersonator?: { id: number; name: string | null } | null;
  created_at: string | null;
};

export type AuditLogResponse = {
  data: AuditLogEntry[];
  meta: {
    total: number;
    current_page: number;
    last_page: number;
    per_page: number;
  };
};

export type ModerationItemType = 'property' | 'review';
export type ModerationItemStatus = 'pending' | 'flagged';
/** `republish` (TCK-3674) : la seule décision d'un avis masqué. */
export type ModerationDecision = 'approve' | 'reject' | 'hide' | 'remove' | 'republish';
/** TCK-597 — la source de l'élément, préfixe de son identifiant (`property_report:12`). */
export type ModerationSourceType = 'property' | 'property_report' | 'review' | 'suspected_duplicate';

export type AdminModerationItem = {
  id: string;
  type: ModerationItemType;
  source_type: ModerationSourceType;
  /** TCK-597 (ADR-0043 §4) — les seules décisions valides pour CE type, rendues par l'API. */
  decisions: ModerationDecision[];
  status: ModerationItemStatus;
  subject_type: 'property' | 'review';
  subject_id: number;
  subject: {
    id: number;
    title: string;
    subtitle: string | null;
    href: string;
  } | null;
  reporter: {
    id: number;
    /** P193.05 (TCK-2053) — `full_name ?: email ?: phone` : nul pour un compte sans aucun des trois. */
    name: string | null;
    email: string | null;
  } | null;
  agency: {
    id: number;
    name: string;
    slug: string;
  } | null;
  reason: string;
  reported_count: number | null;
  /** TCK-597 (ADR-0054 §6) — drapeau de tri d'un avis suspect, jamais une décision. */
  suspicious: boolean;
  /** TCK-597 (ADR-0054 §5) — le signal d'une suspicion de doublon, et l'annonce recopiée. */
  duplicate: {
    signal: 'photo' | 'address';
    distance: number | null;
    matched: { id: number; title: string; subtitle: string | null; agency: string | null } | null;
  } | null;
  /** TCK-597 (ADR-0043 §7) — qui tient l'élément, et jusqu'à quand. */
  claim: {
    by: { id: number; name: string | null };
    claimed_at: string | null;
    expires_at: string | null;
  } | null;
  reported_at: string | null;
  created_at: string | null;
  /** L'âge de l'élément dans la file, en minutes, calculé par le serveur. */
  age_minutes: number | null;
};

export type ModerationDecisionPayload = {
  decision: ModerationDecision;
  reason_code?: ModerationReasonCode;
  reason?: string;
};

export type ModerationBatchResult = {
  id: string;
  ok: boolean;
  status?: number;
  code?: string;
};

/** P199.02 (TCK-2165) — les comptes par type de toute la file filtrée, calculés par l'API. */
export type ModerationCounts = {
  property: number;
  review: number;
};

export type AdminModerationResponse = {
  data: AdminModerationItem[];
  meta: {
    total: number;
    current_page: number;
    last_page: number;
    per_page: number;
    counts?: ModerationCounts;
  };
};

export type BusinessEnumValue = {
  value: string;
  labels: {
    fr: string;
    en: string;
    wo: string;
  };
  is_active: boolean;
  is_custom: boolean;
  usage_count: number;
};

export type BusinessEnum = {
  key: string;
  name: string;
  description: string;
  values: BusinessEnumValue[];
};

export type BusinessEnumsResponse = { data: BusinessEnum[] };

export type NotificationTemplateChannel = 'email' | 'sms' | 'push';
export type NotificationTemplateLocale = 'fr' | 'en' | 'wo';

export type NotificationTemplateDetail = {
  event: string;
  channel: NotificationTemplateChannel;
  name: string;
  domain: string;
  placeholders: string[];
  sample_data: Record<string, unknown>;
  is_active: boolean;
  // TCK-3058 — un gabarit actif existe : « Texte personnalisé » (sinon « Texte par défaut »).
  customized: boolean;
  templates: Record<NotificationTemplateLocale, { subject: string | null; body: string }>;
};

// TCK-3058 — `meta` : la portée de la page, en codes de notification (`editable` sur `total`).
export type NotificationTemplatesResponse = { data: NotificationTemplateDetail[]; meta: { editable: number; total: number } };
export type NotificationTemplateResponse = { data: NotificationTemplateDetail };
export type NotificationTemplatePreviewResponse = {
  data: {
    event: string;
    channel: NotificationTemplateChannel;
    locale: NotificationTemplateLocale;
    subject: string;
    body: string;
  };
};

/** TCK-600 — le catalogue se réduit aux clés qu'un code lit : `format.*` et `transaction.*` sont partis. */
export type PlatformSettingCategory = 'currency' | 'limits' | 'boost' | 'rentals' | 'crm' | 'radar' | 'ai' | 'support'; // TCK-2979, TCK-3617
/** TCK-651 (ADR-0065) — `boolean`, `decimal` et `integer_list` servent les réglages métier `rentals`. */
export type PlatformSettingType = 'select' | 'multi_select' | 'integer' | 'decimal' | 'boolean' | 'integer_list' | 'text';
export type PlatformSettingValue = string | number | boolean | null | string[] | number[];

export type PlatformSetting = {
  key: string;
  category: PlatformSettingCategory;
  /** TCK-600 — ni libellé ni description servis par l'API : traduits par clé (`superAdmin.platformSettings.keys`). */
  type: PlatformSettingType;
  value: PlatformSettingValue;
  default_value: PlatformSettingValue;
  options: string[] | null;
  /** TCK-651 — la valeur peut être vide (`late_fees.cap_percent` : vide = aucun plafond). */
  nullable: boolean;
  public: boolean;
  requires_restart: boolean;
  updated_at: string | null;
  updated_by: {
    id: number;
    name: string;
    email: string;
  } | null;
};

export type PlatformSettingsGrouped = Partial<Record<PlatformSettingCategory, PlatformSetting[]>>;
export type PlatformSettingsResponse = { data: PlatformSettingsGrouped };

/**
 * TCK-1834 (P146.04) — les états de santé qu'`IntegrationService` pose sur une intégration. Ce ne
 * sont pas les cas d'un enum de l'API : `check-status-unions` ne les garde pas.
 * TCK-3450 — `provider_retired` : la clé du fournisseur a quitté le registre ; ni test, ni identifiants neufs.
 */
export type IntegrationStatus = 'unknown' | 'healthy' | 'failed' | 'disabled' | 'provider_retired';

export type AdminIntegration = {
  id: number;
  provider: string;
  label: string;
  category: 'payments' | 'messaging' | 'email' | 'storage' | 'other';
  critical: boolean;
  agency_id: number | null;
  is_active: boolean;
  status: IntegrationStatus | string;
  // TCK-3076 — l'agence nommée (nulle : une intégration de la plateforme), l'environnement borné (`metadata.environment`).
  agency: { id: number; name: string; city: string | null } | null;
  environment: 'sandbox' | 'production' | null;
  last_used_at: string | null;
  last_health_check_at: string | null;
  metadata: Record<string, unknown>;
  // TCK-3076 — les identifiants sous les champs du schéma, dans son ordre ; `masked: null` = non renseigné.
  masked_credentials: IntegrationMaskedCredential[];
};

// TCK-3076 — un identifiant masqué : jamais la valeur entière (`••••` et, au-delà de douze caractères, les quatre derniers).
export type IntegrationMaskedCredential = { field: string; label: string; secret: boolean; masked: string | null };

// TCK-3076 — les filtres de `GET admin/integrations`.
export type AdminIntegrationsFilters = { agencyId?: number | null; provider?: string | null };

export type IntegrationSchemaField = {
  name: string;
  label: string;
  type: string;
  secret: boolean;
  required: boolean;
};

export type IntegrationSchema = {
  provider: string;
  label: string;
  category: string;
  fields: IntegrationSchemaField[];
};

// TCK-3076 — `meta.failing` compte les échecs de toute la plateforme, filtres ignorés (le signe ⚠ de l'onglet).
export type AdminIntegrationsResponse = { data: AdminIntegration[]; meta: { total: number; failing: number } };
export type AdminIntegrationResponse = { data: AdminIntegration };
export type AdminIntegrationSchemaResponse = { data: IntegrationSchema };
export type IntegrationTestResponse = { data: { success: boolean; latency_ms: number; error: string | null } };

export type IntegrationWebhookLog = {
  id: number;
  status: string;
  direction: string;
  event_type: string | null;
  /** TCK-602 (ADR-0051 §4) — la vue EXPURGÉE du corps reçu, jamais le corps lui-même. */
  payload: Record<string, unknown>;
  http_status?: number | null;
  error_code?: string | null;
  matched_count?: number | null;
  processed_at: string | null;
  created_at: string | null;
};

export type IntegrationWebhooksResponse = {
  data: IntegrationWebhookLog[];
  meta: {
    total: number;
    current_page: number;
    last_page: number;
    per_page: number;
  };
};

export type MaintenanceMode = 'banner' | 'read_only' | 'down';
export type MaintenanceSeverity = 'info' | 'scheduled' | 'interruption';

export type MaintenanceWindow = {
  id: number;
  starts_at: string;
  ends_at: string;
  mode: MaintenanceMode;
  severity: MaintenanceSeverity;
  messages: { fr: string; en?: string | null; wo?: string | null };
  banner_lead_minutes: number;
};

export type MaintenanceStatus = {
  active: boolean;
  show_banner: boolean;
  window: MaintenanceWindow | null;
  generated_at: string;
};

export type MaintenanceStatusResponse = { data: MaintenanceStatus };

// TCK-3074 — ce que la console seule lit en plus (`GET admin/maintenance`) : la fenêtre courante et son auteur,
// l'histoire. Le statut public (`MaintenanceStatus`) ne nomme personne.
export type MaintenanceAuteur = { id: number; name: string };
export type MaintenanceCourante = {
  id: number;
  state: 'scheduled' | 'active';
  starts_at: string;
  ends_at: string;
  mode: MaintenanceMode;
  severity: MaintenanceSeverity;
  banner_lead_minutes: number;
  banner_from: string;
  messages: { fr: string; en: string | null };
  created_by: MaintenanceAuteur | null;
  created_at: string | null;
};
export type MaintenancePassee = {
  id: number;
  starts_at: string;
  ends_at: string;
  mode: MaintenanceMode;
  created_by: MaintenanceAuteur | null;
  outcome: 'completed' | 'cancelled' | 'cancelled_before_start';
  cancelled_by: MaintenanceAuteur | null;
  cancelled_at: string | null;
};
export type MaintenanceDeLaConsole = MaintenanceStatus & { current: MaintenanceCourante | null; history: MaintenancePassee[] };
export type MaintenanceDeLaConsoleResponse = { data: MaintenanceDeLaConsole };

export type AdminFeatureFlag = {
  key: string;
  client_visible: boolean;
  // TCK-3075 — lue sans compte : s'ouvre à tout le monde ou à personne, ni ciblage ni « Essayer pour moi ».
  global_only?: boolean;
  enabled: boolean;
  segments: {
    roles?: string[];
    agency_ids?: number[];
    rollout_percentage?: number;
    // TCK-3075 — les noms des agences ciblées (une agence disparue n'y figure pas).
    agencies?: { id: number; name: string }[];
  };
  updated_at: string | null;
  /** P98.10 — l'état évalué pour l'opérateur, bascule de session comprise. */
  enabled_for_me?: boolean;
  // TCK-3075 — la bascule de session de l'opérateur (`null` sans bascule) et son échéance : « Pour vous » part d'elle.
  override?: boolean | null;
  override_expires_at?: string | null;
};

// TCK-3075 — `meta.profile_types` : les rôles qu'un segment peut cibler.
export type AdminFeatureFlagsResponse = { data: AdminFeatureFlag[]; meta?: { profile_types: string[] } };
export type FeatureFlagsMeResponse = { data: Record<string, boolean> };

/** TCK-600 — servie par clé : le libellé de l'événement se traduit (`superAdmin.alerts.events`). */
export type AlertRule = {
  id: number;
  event: string;
  /** TCK-3448 — `false` : l'événement a quitté `AlertableEvents`, la règle ne sonnera plus et ne se teste plus. */
  event_known: boolean;
  channels: string[];
  recipients: { emails?: string[]; webhooks?: string[] };
  /** P387.01 — celles de `recipients.emails` qui ne reçoivent plus rien (compte bloqué, supprimé ou retiré de la console). */
  departed_emails?: string[];
  /** P387.02 — `false` : la règle ne prévient plus personne. */
  reaches_someone?: boolean;
  is_active: boolean;
  last_triggered_at: string | null;
  failure_count: number;
};

export type AlertRulesResponse = {
  data: AlertRule[];
  /** Les clés des événements alertables (`AlertableEvents::keys()`). */
  catalogue: string[];
};
export type AlertRuleResponse = { data: AlertRule };

export type AnnouncementSeverity = 'info' | 'success' | 'warning' | 'critical';

export type AnnouncementSegment = {
  roles?: string[];
  agency_ids?: number[];
  // TCK-3054 (décision 8a) — les critères de public ; les agences et la part RESTREIGNENT (ADR-0005, 2026-12-03).
  audiences?: AnnouncementAudience[];
  rollout_percentage?: number;
};

// TCK-3054 — le critère de public (`AnnouncementAudience`, API) et l'état dérivé au serveur.
export type AnnouncementAudience = 'tenants' | 'clients';
export type AnnouncementServerState = 'draft' | 'scheduled' | 'live' | 'ended' | 'stopped';

export type AnnouncementLocaleMap = {
  fr: string;
  en: string;
  // TCK-3054 (décision 7a) — facultatif pendant la pause du wolof.
  wo?: string | null;
};

export type Announcement = {
  id: number;
  title: AnnouncementLocaleMap;
  body: AnnouncementLocaleMap;
  severity: AnnouncementSeverity;
  segment: AnnouncementSegment;
  starts_at: string;
  ends_at: string | null;
  is_active: boolean;
  // TCK-3054 — l'état dérivé au serveur, l'arrêt, et « fermée par N » (`include=dismissalsCount`).
  state?: AnnouncementServerState | null;
  stopped_at?: string | null;
  stopped_by_id?: number | null;
  dismissals_count?: number;
  created_by: number | null;
  created_at: string | null;
  updated_at: string | null;
};

// TCK-3055 — `POST admin/announcements/audience` (TCK-3054) : `exact` faux quand une part restrictive n'a pas pu se tirer.
export type AnnouncementAudienceCount = {
  count: number;
  public_count: number;
  exact: boolean;
  computed_at: string;
};

export type AnnouncementsResponse = {
  data: Announcement[];
  meta?: {
    total: number;
    current_page: number;
    last_page: number;
    per_page: number;
  };
};

export type AnnouncementPayload = {
  title: AnnouncementLocaleMap;
  body: AnnouncementLocaleMap;
  severity: AnnouncementSeverity;
  segment?: AnnouncementSegment;
  starts_at: string;
  ends_at?: string | null;
  is_active: boolean;
};

export type DataExportStatus = 'queued' | 'processing' | 'ready' | 'expired' | 'failed';

export type DataExport = {
  id: number;
  user_id: number;
  requested_by: number | null;
  reason: string | null;
  status: DataExportStatus;
  size_bytes: number | null;
  requested_at: string;
  ready_at: string | null;
  expires_at: string | null;
  last_downloaded_at: string | null;
};

export type DataExportsResponse = {
  data: DataExport[];
  meta?: {
    total: number;
    current_page: number;
    last_page: number;
    per_page: number;
  };
};

/** TCK-600 — `degraded` distingue « marche mal » de « en panne » ; chaque sonde est datée. */
export type HealthLevel = 'ok' | 'degraded' | 'failed';

/**
 * Les raisons qu'une sonde émet par code (`HealthcheckService`) : le front les traduit.
 * TCK-2131 — `HealthcheckMotifsConcordanceTest` (API) compare cette union aux `'reason' =>` émis.
 */
export type HealthReason =
  | 'no_delivery'
  | 'unreachable'
  | 'not_meilisearch'
  | 'wildcard_trusts_nobody'
  | 'signing_secret_missing'
  | 'radar_phone_key_missing'
  | 'ai_provider_host_not_allowed';

// TCK-3071 — le domaine d'une sonde, que la page Santé regroupe (`HealthcheckService::DOMAINS`).
export type HealthDomain = 'data' | 'delivery' | 'processing' | 'configuration';

export type HealthcheckStatus = {
  status: HealthLevel;
  checked_at?: string;
  latency_ms?: number;
  driver?: string;
  value?: string;
  /** TCK-3071 — `null` quand la sonde n'émet pas de motif. */
  reason?: HealthReason | null;
  /** TCK-3071 — toujours présent depuis l'API (`data|delivery|processing|configuration`). */
  domain?: HealthDomain;
  /** TCK-3071 — l'instant d'entrée dans le statut courant ; `null` quand il est inconnu (premier passage). */
  since?: string | null;
  /** TCK-3071 — le message brut d'une sonde en échec : la clé n'existe que pour le `super_admin`. */
  error?: string;
};

/** TCK-3071 — le détail d'une file d'attente (`queue.queues`), trié par nom. */
export type HealthQueueDetail = {
  name: string;
  status: HealthLevel;
  pending: number;
  oldest_at: string | null;
  oldest_pending_seconds: number;
};

/** TCK-3071 — le battement d'une file (`workers.queues`), dans l'ordre de `RecordQueueHeartbeat::QUEUES`. */
export type HealthWorkerDetail = {
  name: string;
  status: HealthLevel;
  last_heartbeat_at: string | null;
  last_heartbeat_seconds: number | null;
};

export type PlatformHealth = {
  db: HealthcheckStatus;
  cache: HealthcheckStatus;
  storage: HealthcheckStatus;
  media_storage?: HealthcheckStatus & { disks?: string[]; disk?: string };
  mail: HealthcheckStatus;
  sms: HealthcheckStatus & { attempts_1h?: number; failure_rate_1h?: number };
  whatsapp?: HealthcheckStatus & { attempts_1h?: number; failure_rate_1h?: number };
  search?: HealthcheckStatus & { documents?: number; expected?: number; gap?: number };
  queue: Partial<HealthcheckStatus> & {
    pending: number;
    processing: number;
    failed_24h: number;
    oldest_pending_seconds?: number;
    /** TCK-3071 — une liste nommée (et non plus un objet indexé par file). */
    queues?: HealthQueueDetail[];
  };
  workers?: HealthcheckStatus & {
    /** TCK-3071 — une liste nommée (et non plus un objet indexé par file). */
    queues?: HealthWorkerDetail[];
  };
  /** TCK-2129 — `failed` quand aucune tâche n'a tourné depuis le seuil (`HealthcheckService::scheduler()`). */
  scheduler?: HealthcheckStatus & { last_run_at?: string | null };
  proxies?: HealthcheckStatus;
  lemon_squeezy_webhook?: HealthcheckStatus;
  /** TCK-2414 — `degraded` hors local tant que `RADAR_PHONE_HMAC_KEY` n'est pas posée. */
  radar_phone_key?: HealthcheckStatus;
  /** TCK-2450 — `degraded` quand une clé est posée sur une adresse hors des hôtes acceptés. */
  ai_providers?: HealthcheckStatus;
  status?: HealthLevel;
  generated_at: string;
};

export type PlatformHealthResponse = { data: PlatformHealth };

/**
 * TCK-3071 — la sûreté du rejeu d'une tâche (`CatalogueDesTaches`) : `safe` (idempotente), `unsafe` (argent, envoi),
 * `unknown` (hors catalogue). `unsafe` et `unknown` : 409 `failed_job.replay_unsafe` sans `force`, et `retry-all` ne
 * les emporte jamais.
 */
export type JobReplay = 'safe' | 'unsafe' | 'unknown';

/** TCK-3071 — les domaines du catalogue des tâches. */
export type JobDomain =
  | 'leases'
  | 'billing'
  | 'bookings'
  | 'radar'
  | 'compliance'
  | 'notifications'
  | 'messaging'
  | 'search'
  | 'system';

/** TCK-3071 — une tâche en mots : `type` lu dans `payload.displayName`, `key` à traduire côté front. */
export type FailedJobKind = {
  type: string | null;
  key: string | null;
  domain: JobDomain | null;
  replay: JobReplay;
};

export type FailedJob = {
  id: number;
  uuid: string;
  connection: string;
  queue: string;
  payload: string;
  exception: string;
  failed_at: string;
  /** TCK-3071 */
  job: FailedJobKind;
  /** TCK-3071 — la première ligne de l'exception, sans chemin de fichier. */
  exception_first_line: string;
};

/** TCK-3071 — `GET /api/admin/jobs/failed/groups` : les échecs groupés par type, le plus récent d'abord. */
export type FailedJobGroup = FailedJobKind & {
  count: number;
  queues: string[];
  first_failed_at: string | null;
  last_failed_at: string | null;
  exception_first_line: string;
  /** Les 50 identifiants les plus récents du groupe au plus. */
  latest_ids: number[];
};

export type FailedJobGroupsResponse = {
  data: FailedJobGroup[];
  meta: { total: number; types: number; oldest_failed_at: string | null };
};

export type FailedJobsResponse = {
  data: FailedJob[];
  meta: {
    total: number;
    current_page: number;
    last_page: number;
    per_page: number;
  };
};

/**
 * Le détail d'UN job échoué (`GET /api/admin/jobs/failed/{id}`).
 *
 * Même forme que `FailedJob`, mais `payload` et `exception` y arrivent ENTIERS : c'est la liste
 * qui les tronque, côté serveur, à 1024 caractères (`FailedJobService::present($job, true)`).
 * D'où le type distinct plutôt qu'un `FailedJob` réutilisé — les deux se ressemblent et ne
 * portent pas la même chose (TCK-365).
 */
export type FailedJobDetailResponse = {
  data: FailedJob;
  /** L'API prévient que le payload complet peut porter des données sensibles. */
  warning?: string;
};

/**
 * TCK-383 — `last_status` est l'issue de la DERNIÈRE exécution, pas un agrégat.
 *
 * Il reste `string | null` plutôt qu'une union fermée : la colonne est alimentée depuis 2026-05 et
 * porte des lignes écrites avant que le vocabulaire existe. Une union fermée ferait mentir le
 * typage sur des lignes réelles.
 */
export type ScheduledTaskStatus = 'finished' | 'failed' | 'skipped' | 'running';

/**
 * TCK-3071 — la cadence lisible d'une expression cron : `minute` (minute de l'heure) pour `hourly`, `at` (« HH:MM »,
 * fuseau de la tâche) pour `daily|weekly|monthly`, `weekday` ISO (1 = lundi … 7 = dimanche), `day` du mois.
 */
export type ScheduledTaskCadence =
  | { kind: 'every_minutes'; minutes: number }
  | { kind: 'hourly'; minute: number }
  | { kind: 'daily'; at: string }
  | { kind: 'weekly'; at: string; weekday: number }
  | { kind: 'monthly'; at: string; day: number }
  | { kind: 'cron' };

/**
 * TCK-3071 — `late` : l'échéance précédente est passée de plus que la grâce sans exécution depuis.
 * TCK-3446 — `retired` : absente du planificateur (instantané frais, relevé après son dernier passage) ; hors des comptes.
 */
export type ScheduledTaskState = 'on_time' | 'late' | 'failed' | 'running' | 'never_run' | 'retired';

export type ScheduledTask = {
  task: string;
  last_run_at: string | null;
  last_status: ScheduledTaskStatus | string | null;
  next_due_at: string | null;
  average_duration_ms: number | null;
  // TCK-3071 — les champs suivants : `null` pour une tâche qui n'est plus planifiée (ligne d'historique seule).
  key: string | null;
  domain: JobDomain | null;
  expression: string | null;
  timezone: string | null;
  /** `false` quand un filtre `when()` la tait (jamais « en retard ») ; `null` hors planification. */
  enabled: boolean | null;
  cadence: ScheduledTaskCadence | null;
  state: ScheduledTaskState;
  late_since: string | null;
  /** Les 7 derniers passages au plus, du plus récent. */
  recent_runs: { status: ScheduledTaskStatus | string; started_at: string; duration_ms: number | null }[];
};

export type SchedulerResponse = {
  data: ScheduledTask[];
  // TCK-3071 — `catalogue_stale` : instantané des tâches planifiées absent ou de plus de 30 min.
  meta: {
    total: number;
    on_time: number;
    late: number;
    failed: number;
    never_run: number;
    running: number;
    catalogue_at: string | null;
    catalogue_stale: boolean;
  };
};

// TCK-227 — Cross-tenant reporting.
// TCK-3047 — `7d` : le parcours de location sur sept jours.
export type ReportPeriod = '7d' | '30d' | '90d' | '3m' | '6m' | '12m';
export type ReportGranularity = 'day' | 'week' | 'month';
export type GrowthMetric = 'agencies' | 'users' | 'listings';

export type ReportEnvelope<TRow> = {
  rows: TRow[];
  totals: Record<string, number | string | null>;
  period: { range: string; granularity: string };
  generated_at: string;
};

/**
 * TCK-388 — `days` / `partial` disent ce que `bucket` ne peut pas dire.
 *
 * `bucket` est une étiquette de calendrier : `2026-03` vaut dix-sept jours sur une plage qui
 * commence un 15, et trente-et-un sur un mois entier. La comparaison alignant les deux séries par
 * INDEX, c'est cette durée-là — et non l'étiquette — qui dit si deux points sont comparables.
 */
export type GrowthRow = {
  bucket: string;
  starts_at: string;
  ends_at: string;
  /** Jours calendaires couverts, bornes comprises. */
  days: number;
  /** Vrai quand la fenêtre a rogné l'intervalle : son étiquette annonce alors plus que lui. */
  partial: boolean;
  count: number;
};

export type RevenueRow = GrowthRow & {
  mrr: number;
  arr: number;
  active_subscriptions: number;
  // TCK-3047 — le revenu de la plateforme, ventilé, en chaînes décimales : `revenue` = commissions + abonnements,
  // additionné par l'API. `credits_sold` vaut `null` tant qu'aucun crédit n'a de prix (phase 2 d'ADR-0061).
  commissions: string;
  collected: string;
  subscriptions: string;
  credits_sold: string | null;
  revenue: string;
  other_currencies?: FluxEnAutreDevise[];
};

/** P268.06 — l'encaissé et les commissions d'une autre devise que celle de la plateforme : jamais dans `revenue`. */
export type FluxEnAutreDevise = { readonly currency: string; readonly collected: string; readonly commissions: string };

export type CohortCell = { month: number; active: number | null; rate: number | null };
export type CohortRow = { cohort: string; cohort_size: number; cells: CohortCell[] };

// TCK-3047 — parcours emboîté : `rate_from_previous` (null pour la première étape, ou après une étape vide).
export type FunnelRow = { stage: string; count: number; rate_from_previous?: number | null };

/** TCK-3047 — un côté du rapport du mois (`GET /api/admin/reports/month`). `null` = non mesuré, jamais 0. */
export type MonthReportSide = {
  period: string;
  days: number;
  partial: boolean;
  revenue: { total: string | null; commissions: string | null; subscriptions: string | null; credits_sold: string | null };
  collected: string | null;
  other_currencies?: FluxEnAutreDevise[];
  agencies: { total: number | null; verified: number | null; trialing: number | null };
  properties_published: number | null;
  users: number | null;
};
export type MonthReport = MonthReportSide & { previous: MonthReportSide; generated_at: string };
export type MonthReportResponse = { data: MonthReport };

export type GrowthResponse = { data: ReportEnvelope<GrowthRow> };
export type RevenueResponse = { data: ReportEnvelope<RevenueRow> };
export type CohortsResponse = { data: ReportEnvelope<CohortRow> };
export type FunnelResponse = { data: ReportEnvelope<FunnelRow> };

// TCK-223 — Platform → agency payouts.
export type PlatformPayoutStatus = 'pending' | 'approved' | 'processing' | 'paid' | 'failed' | 'cancelled';

export type PlatformPayoutBreakdownGroup = {
  count: number;
  gross: number;
  fees: number;
};

export type PlatformPayout = {
  id: number;
  agency_id: number;
  period_start: string | null;
  period_end: string | null;
  gross_amount: number;
  platform_fee_amount: number;
  net_amount: number;
  currency: string;
  status: PlatformPayoutStatus;
  approved_by: number | null;
  /** TCK-594 (ADR-0039 §4) — les trois mains : qui a clôturé, approuvé, payé, et la preuve du virement. */
  closed_by_id?: number | null;
  approved_at?: string | null;
  paid_by_id?: number | null;
  payment_reference?: string | null;
  processed_at: string | null;
  failure_reason: string | null;
  metadata: Record<string, unknown> | null;
  breakdown?: { booking: PlatformPayoutBreakdownGroup; lease: PlatformPayoutBreakdownGroup; invoice?: PlatformPayoutBreakdownGroup } | null;
  /** TCK-2320 (P39.07) — les lignes remboursées depuis le versement : un signal, sans montant. */
  refunded_since_paid?: PlatformPayoutRefundedLine[];
  // TCK-3044 — l'agence et les trois mains NOMMÉES, les lignes du reversement (contrat de TCK-3043, console seule).
  agency?: { id: number; name: string | null } | null;
  closed_by?: PlatformPayoutPerson | null;
  approver?: PlatformPayoutPerson | null;
  paid_by?: PlatformPayoutPerson | null;
  payments?: PlatformPayoutPaymentLine[];
  payments_count?: number;
  /** TCK-3455 — aucun super-admin ne peut approuver ce reversement en attente (détail seul). */
  no_approver_left?: boolean;
  // fin TCK-3044
  created_at: string | null;
  updated_at: string | null;
};

// TCK-3044 — le contrat de TCK-3043 lu par la console des reversements : montants en chaîne décimale, jamais recalculés.
export type PlatformPayoutPerson = { id: number; name: string | null };

export type PlatformPayoutPaymentLine = {
  type: 'booking_payment' | 'lease_payment' | 'invoice';
  id: number;
  reference_number: string | null;
  property: { id: number; title: string | null } | null;
  paid_at: string | null;
  /** Une pénalité de retard payée seule, que ce reversement a prise. */
  late_fee_only: boolean;
  gross: string;
  fee: string;
  net: string;
  currency: string;
};

/** Les étapes comptées par `GET admin/payouts/summary`. */
export type PlatformPayoutStage = 'to_approve' | 'to_pay' | 'paid' | 'cancelled';

export type PlatformPayoutNetTotal = { currency: string; net: string };

export type PlatformPayoutsSummaryResponse = {
  data: {
    stages: Record<PlatformPayoutStage, { count: number; net_total: PlatformPayoutNetTotal[] }>;
    /** Ce qui attend le geste de l'opérateur (règle des quatre yeux de l'API). */
    actionable_by_me: { to_approve: number; to_pay: number };
  };
};

/** `POST admin/payouts/close-period/preview` : ce que la clôture créerait, rien d'écrit. Sans enveloppe `data`. */
export type PlatformPayoutClosePreview = {
  would_create: {
    agency: { id: number; name: string | null };
    period_start: string;
    period_end: string;
    payments_count: number;
    gross: string;
    fee: string;
    net: string;
    currency: string;
  }[];
  excluded: PlatformPayoutExclusion[];
  totals: { currency: string; payments_count: number; gross: string; fee: string; net: string }[];
  fingerprint: string;
};
// fin TCK-3044

export type PlatformPayoutRefundedLine = {
  payment_type: 'lease_payment' | 'booking_payment' | 'invoice';
  payment_id: number;
  reference_number: string;
  refunded_at: string;
};

export type PlatformPayoutsResponse = {
  data: PlatformPayout[];
  meta: {
    total: number;
    current_page: number;
    last_page: number;
    per_page: number;
  };
};

export type PlatformPayoutResponse = { data: PlatformPayout };
/** TCK-594 — une agence écartée de la clôture, et pourquoi : un code, le libellé est au front. */
export type PlatformPayoutExclusion = {
  agency_id: number;
  // TCK-3044 — l'agence écartée NOMMÉE (TCK-3043).
  agency?: { id: number; name: string | null };
  reason: 'agency_not_active' | 'already_closed' | 'mixed_currencies';
};

export type PlatformPayoutClosePeriodResponse = {
  data: PlatformPayout[];
  excluded?: PlatformPayoutExclusion[];
};

/**
 * TCK-132 — row shape for the cross-tenant properties table. Only fields the
 * UI actually renders, fed by `fields[properties]=...&include=address,agency`
 * (see `ADMIN_PROPERTY_FIELDS`).
 */
export type AdminPropertyRow = {
  id: number;
  reference_number: string;
  title: string;
  slug: string;
  type: string | null;
  status: string | null;
  visibility: string | null;
  contract_type: string | null;
  rent_period: 'daily' | 'weekly' | 'monthly' | 'yearly' | null;
  price: number;
  currency: string | null;
  published_at: string | null;
  created_at: string;
  location: {
    city: string | null;
    region: string | null;
    country: string | null;
  };
  agency: { id: number; name: string; slug: string } | null;
};

export type AdminPropertiesResponse = {
  data: AdminPropertyRow[];
  meta: {
    total: number;
    current_page: number;
    last_page: number;
    per_page: number;
  };
};

/** TCK-602 — la console « Paiements » : une échéance ou un acompte en échec ou en retard. */
export type PaymentSupervisionRow = {
  type: 'lease_payment' | 'booking_payment' | 'invoice';
  /** `duplicate_refund` (ADR-0159, point 7) : un trop-payé encaissé par la plateforme ; `amount` est ce qui reste à rendre. */
  reason: 'failed' | 'late' | 'refund_due' | 'duplicate_refund';
  id: number;
  reference_number: string | null;
  status: string;
  provider: string | null;
  amount: number | null;
  currency: string | null;
  agency_id: number | null;
  event_at: string | null;
  due_date: string | null;
  // TCK-3042 — la ligne nommée : agence, bien, contrepartie (le nom seul), jours de retard (heure de Dakar).
  agency: { id: number; name: string | null } | null;
  property: { id: number; title: string | null } | null;
  counterparty: { name: string } | null;
  days_late: number | null;
};

// TCK-3042 — le total de tout l'ensemble filtré, par devise (chaîne décimale).
export type PaymentSupervisionTotal = { currency: string | null; amount: string; count: number };

export type PaymentSupervisionResponse = {
  data: PaymentSupervisionRow[];
  meta: { total: number; current_page: number; last_page: number; per_page: number; totals?: PaymentSupervisionTotal[] };
};

export type PaymentProviderCounts = { failed: number; late: number; unmatched: number };

// TCK-3042 — les quatre chiffres-filtres d'une fenêtre : compte, montant par devise, plus ancien / dernier.
export type PaymentMetric = { count: number; amount: Record<string, string>; oldest_at: string | null };
export type PaymentWindowTotals = {
  late: PaymentMetric;
  failed: PaymentMetric;
  refund_due: PaymentMetric;
  /** Sans borne de date. Optionnel : une réponse antérieure ne le porte pas. */
  duplicate_refund?: PaymentMetric;
  unmatched: { count: number; latest_at: string | null };
};
export type PaymentWindow = 'last_7_days' | 'last_30_days';

export type PaymentSummaryResponse = {
  // TCK-3042 — par fournisseur (la clé `none` : « sans fournisseur »), et `totals` par fenêtre.
  data: Record<PaymentWindow, Record<string, PaymentProviderCounts>> & { totals?: Record<PaymentWindow, PaymentWindowTotals> };
};

/** TCK-602 (ADR-0051 §4) — une ligne du journal des webhooks entrants, tous canaux. */
export type WebhookLog = {
  id: number;
  channel: 'payment' | 'sms' | 'whatsapp' | string;
  provider: string;
  status: 'received' | 'processed' | 'rejected' | 'failed' | string;
  event_type?: string | null;
  /** TCK-3042 — la vue expurgée du corps reçu (liste blanche par fournisseur, ADR-0051 §4), jamais le corps. */
  payload?: Record<string, unknown>;
  http_status?: number | null;
  error_code?: string | null;
  external_id?: string | null;
  matched_count?: number | null;
  attempts?: number;
  authenticated_at?: string | null;
  body_truncated?: boolean;
  replayed_at?: string | null;
  created_at?: string | null;
  replayable?: boolean;
};

export type WebhookLogsResponse = {
  data: WebhookLog[];
  meta: { total: number; current_page: number; last_page: number; per_page: number };
};

// TCK-2385 (ADR-0076 §12) — la console IA.
export type AiModelRole = 'extraction' | 'redaction' | 'raisonnement' | 'vision' | 'embedding' | 'transcription'; // TCK-2976
export type AiEvaluationStatus = 'queued' | 'running' | 'done' | 'failed';
/** P274.08 — ce que fait un modèle ; `natureDuRole` dit celle qu’un rôle demande. */
export type AiModelKind = 'text' | 'transcription' | 'embedding';
export type AiModelLink = { provider: string; model: string; max_tokens: number | null };
/** TCK-2450 (ADR-0085 §4) — sélectionnable : déclaré, une clé, une adresse sur un hôte accepté. `host` : jamais l'adresse entière. */
export type AiProvider = {
  key: string;
  legal_name: string;
  key_present: boolean;
  selectable: boolean;
  reason: 'key_missing' | 'host_not_allowed' | 'training_opt_out_undeclared' | null;
  host: string | null;
  models: string[];
  /** P274.08 — la nature de chaque modèle de `models`. */
  model_kinds?: Record<string, AiModelKind>;
};
export type AiRoleRow = {
  role: AiModelRole;
  source: 'database' | 'config';
  chain: AiModelLink[];
  updated_at: string | null;
  /** P274.03 — le délai de chaque maillon, pour une chaîne de un à cinq maillons joués ; vide si aucun usage ne joue le rôle. */
  link_timeouts_seconds?: number[];
  /** P274.06 — les modèles de la chaîne sans tarif : appelés, mais leur coût n'est pas compté dans le plafond. */
  unpriced?: { provider: string; model: string }[];
};
export type AdminAiRolesResponse = { data: { roles: AiRoleRow[]; providers: AiProvider[] } };
export type AiUsageRow = {
  key: string;
  role: AiModelRole;
  prompt_version: number;
  max_data_class: 'publique' | 'personnelle' | 'sensible';
  authority: string;
  enabled: boolean;
  forced: AiModelLink | null;
  /** ADR-0086 — des chaînes décimales en dollars, sans nombre de décimales figé : jamais de `Number`. */
  daily_budget_usd: string | null;
  default_daily_budget_usd: string | null;
  spent_today_usd: string;
  chain: AiModelLink[];
  /** P274.07 — tous les rôles que l'usage peut jouer (`vision` pour ses captures), et la chaîne de chacun. */
  played_roles?: { role: AiModelRole; chain: AiModelLink[] }[];
  /** P274.06 — les modèles de cette chaîne sans tarif. */
  unpriced?: { provider: string; model: string }[];
};
export type AdminAiUsagesResponse = { data: AiUsageRow[]; meta: { usd_to_xof: string } };
export type AiModelPrices = { input: string; output: string; cache_read: string; cache_write: string };
export type AiCatalogueModel = AiModelPrices & {
  id: number | null;
  provider: string;
  model: string;
  kind?: AiModelKind;
  active: boolean;
  origin: 'console' | 'config';
  in_config: boolean;
  updated_at: string | null;
  /** Un modèle retiré encore employé : ses emplois. Nul sinon. */
  uses: AiModelUses | null;
};
export type AdminAiModelsResponse = { data: AiCatalogueModel[]; meta: { usd_to_xof: string } };
/** Ce que nomme un retrait refusé, code `ai.model_in_use`. */
export type AiModelUses = { roles: string[]; usages: string[]; fallback_roles: string[] };
export type AdminAiProvidersResponse = { data: AiProvider[] };
export type AiProviderTestResponse = { data: { ok: boolean; model: string; duration_ms: number | null; error_code: string | null } };
/** Le verdict du cliquet pour un usage : `null` quand l'évaluation passe (`EvaluationRunner::verdict`). */
export type AiEvalVerdict = 'ai.eval.failures' | 'ai.eval.baseline_stale' | 'ai.eval.below_baseline';
export type AiEvalBaseline = {
  global: number;
  fields?: Record<string, number>;
  model?: string;
  prompt_version?: number;
  updated_at?: string | null;
};
export type AiEvalReport = {
  usage: string;
  model: string;
  cases: number;
  failures: number;
  fields: Record<string, number>;
  global: number;
  cost_usd: string;
  baseline: { global: number; fields: Record<string, number>; model?: string } | null;
  below_baseline: boolean;
  verdict?: AiEvalVerdict | null;
};
/** P274.01 — un usage sans score (coupé, ou en erreur) : ce n'est pas un verdict. */
export type AiEvalSkipped = { usage: string; error_code: string; /** Payé avant l'interruption. */ cost_usd?: string };
export type AiEvaluationRun = {
  id: number;
  /** TCK-2459 — `null` : l'évaluation complète, tous les usages sur leur chaîne en place. */
  role: AiModelRole | null;
  candidate: AiModelLink | null;
  status: AiEvaluationStatus;
  below_baseline: boolean | null;
  report: { usages: Record<string, AiEvalReport>; not_evaluated?: AiEvalSkipped[] } | null;
  /** TCK-2459 — la somme des usages, calculée par l'API : un montant IA reste une chaîne (ADR-0086). */
  total_cost_usd: string | null;
  /** Un code pointé : `ai.eval.job_lost`, `ai.eval.job_failed`, ou un échec d'appel `ai.*` (`AiErrorCode`, TCK-2399). */
  error_code: string | null;
  created_at: string | null;
  finished_at: string | null;
  usd_to_xof: string;
};
export type AdminAiEvaluationResponse = { data: AiEvaluationRun };
export type AdminAiEvaluationSuiteResponse = { data: AiEvaluationRun | null };
export type AiDashboardDay = {
  date: string;
  usage_key: string;
  calls: number;
  cost_usd: string;
  avg_duration_ms: number | null;
  errors: number;
  refusals: number;
  failovers: number;
  cache_hits: number;
  provider_rejections: number;
  /** P274.06 — les réponses d'un modèle sans tarif, à part des défauts du fournisseur. */
  unpriced_calls?: number;
};
export type AdminAiDashboardResponse = {
  data: {
    days: AiDashboardDay[];
    /** P274.09 — la dépense des évaluations sur la période : hors des jours, du total et du plafond. */
    evaluations?: { cost_usd: string; calls: number };
    acceptance: Record<string, { decided: number; accepted: number; edited: number; rejected: number; rate: number | null }>;
    /** `EvaluationRunner::writeBaseline` : la dernière référence d'évaluation de chaque usage qui en a une. */
    baselines: Record<string, AiEvalBaseline>;
    today: { spent_usd: string; daily_budget_usd: string | null };
    usd_to_xof: string;
  };
};
