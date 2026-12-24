/**
 * Agency types — TCK-015 / TCK-064.
 *
 * Source of truth: `takussan-api/app/Http/Resources/AgencyResource.php`.
 * Keep the optional fields aligned with what the backend actually returns
 * (sparse fieldsets may omit some keys).
 */

export type AgencyStatus = 'active' | 'inactive' | 'suspended';

/** TCK-248 — agency typology. `individual` is a sole-host (no portfolio of
 *  external owners), `standard` is the multi-owner agency. */
export type AgencyKind = 'standard' | 'individual';

/**
 * TCK-269 — JSON metadata bag carried verbatim by `AgencyResource.metadata`.
 * `legal_info.*` is no longer written by the agency-upgrade flow (TCK-960):
 * the flip writes the legal columns of `agencies`, and `legal_info` only keeps
 * values curated by hand before that migration. `welcome.standard_unlocked_at`
 * is stamped by the flip so the agency-admin welcome modale fires once.
 *
 * TCK-601 (A2) — `legal_info.rib_pro` n'existe plus : le flip ne le recopie plus, la migration
 * l'a retiré des données et `AgencyResource` ne le rend jamais. La seule source du RIB pro est la
 * demande de passage (`types/agency-upgrade.ts`), chiffrée en base et lisible du seul admin de
 * l'agence et du super-admin. Ne pas le rajouter ici : ce type est celui que tout membre lit.
 */
export interface AgencyMetadata {
  legal_info?: {
    rc?: string | null;
    ninea?: string | null;
    company_legal_name?: string | null;
    address_fiscale?: string | null;
    [key: string]: unknown;
  };
  welcome?: {
    /** ISO-8601 timestamp set when the agency was flipped to `standard`. */
    standard_unlocked_at?: string | null;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface AgencySettings {
  /** TCK-589 — second facteur exigé de chaque membre de l'agence. */
  require_team_two_factor?: boolean;
  /**
   * TCK-593 — l'agence encaisse la pénalité de retard AVEC le loyer payé en ligne. Absente = non :
   * une agence neuve n'encaisse que le loyer, la pénalité se règle auprès d'elle.
   */
  late_fee_online_collection?: boolean;
  /**
   * TCK-2849 / TCK-2869 (ADR-0112) — « Les bailleurs confirment les visites de leurs biens ». Absente
   * = non : seule l'agence confirme (TCK-590).
   */
  owners_confirm_visits?: boolean;
  /** TCK-2979 (ADR-0131) — l'assistant de la messagerie et la transcription des notes vocales ; vrais par défaut. */
  copilot_enabled?: boolean;
  voice_transcription_enabled?: boolean;
  /**
   * TCK-2915 — le jour du mois (1-28) où partent les reversements aux bailleurs dont le mandat n'en
   * fixe pas ; absent = aucune règle d'agence.
   */
  payout_day?: number | null;
  /**
   * TCK-2483 — les modules que l'agence retire du menu de son personnel (codes d'`AgencyModule`).
   * Lu par `modulesMasquesDe`, jamais tel quel : un code inconnu y est ignoré.
   */
  hidden_modules?: readonly string[];
  /**
   * TCK-2504 — les moyens de paiement hors ligne que le lien de paiement affiche. Numéros rendus en
   * E.164 par l'API (`+221771234567`), coordonnées bancaires en texte libre (≤ 500, sauts de ligne
   * admis). Absente = rien de déclaré.
   */
  offline_payment_wave_number?: string;
  offline_payment_orange_money_number?: string;
  offline_payment_bank_details?: string;
  [key: string]: unknown;
}

export interface Agency {
  id: number;
  name: string;
  slug: string;
  /**
   * TCK-1004 (P49.04) — le slug s'édite UNE fois, après le passage en professionnelle. L'API le
   * refuse (`prohibited`) partout ailleurs.
   */
  slug_editable?: boolean;
  license_number: string | null;
  description: string | null;
  email: string | null;
  phone: string | null;
  /** TCK-2576 — le numéro WhatsApp de l'agence (E.164), offert au premier rang de sa fiche publique. */
  phone_whatsapp?: string | null;
  website: string | null;
  /** TCK-3033 — le profil Google Business de l'agence, émis en `sameAs` de sa fiche publique. */
  google_business_url?: string | null;
  commission_rate: number | null;
  /**
   * TCK-084 — agency-level default currency. Populated by `AgencyResource`;
   * falls back to `XOF` server-side for legacy rows. Use {@link
   * useAgencyCurrency} on the client to consume it without re-fetching.
   */
  currency?: string;
  is_verified: boolean;
  status: AgencyStatus | null;
  /** TCK-248 — typology that gates owner-invitation features (TCK-256). */
  kind?: AgencyKind;
  properties_count?: number;
  active_leases_count?: number;
  average_rating?: number | null;
  logo_url: string | null;
  settings: AgencySettings | null;
  /** TCK-269 — JSON bag, exposes `welcome.standard_unlocked_at` and `legal_info.*`. */
  metadata?: AgencyMetadata | null;
  /** TCK-098 — when true, new property publications require admin approval. */
  moderation_required?: boolean;
  /**
   * TCK-633 — le filigrane est-il allumé pour la plateforme (`media_watermark`) ? La configuration
   * d'agence ne propose « Regénérer les filigranes » que s'il l'est. Absent = non.
   */
  watermark_available?: boolean;
  /**
   * TCK-2979 (ADR-0131 § 8) — ce que la plateforme laisse aux deux interrupteurs de l'assistant, rendu à qui peut
   * mettre l'agence à jour : `copilot` (au moins une fonction servie), `transcription` (pas coupée),
   * `transcription_configured` (un fournisseur qui transcrit est affecté). Absent : rien n'est grisé.
   */
  ai_platform?: { copilot: boolean; transcription: boolean; transcription_configured: boolean };
  /**
   * TCK-2518 / TCK-2524 — la vitrine de la fiche publique : accroche (≤ 120), « Pourquoi nous »
   * (trois chaînes ≤ 80, `[]` sans), sélection (six biens de l'agence au plus, dans l'ordre choisi).
   */
  tagline?: string | null;
  highlights?: readonly string[];
  showcase_property_ids?: readonly number[];
  /**
   * TCK-594 (ADR-0039 §4) — au-dessus de ce net, un reversement attend une seconde personne. `null` = désactivé.
   * VERIF-594 m-2 — ABSENT (avec `pending_payout_threshold_change`) pour qui ne détient ni `payouts.approve` ni
   * `payouts.create` dans l'agence.
   */
  payout_approval_threshold?: number | null;
  /** TCK-3451 (P293.02) — sous un seuil actif, moins de deux personnes peuvent approuver. Au détail seulement. */
  payout_approver_missing?: boolean;
  /**
   * VERIF-594 M-2 — un relâchement du seuil (coupé, ou relevé) en attente d'un SECOND détenteur de
   * `payouts.approve`. `threshold` à `null` : la demande est de couper le contrôle.
   */
  pending_payout_threshold_change?: {
    threshold: number | null;
    requested_by_id: number | null;
    requested_at: string | null;
    /** VERIF-594 passe 2, N-4 — la demande expire 7 jours après ; expirée, l'API ne la rend plus. */
    expires_at?: string | null;
  } | null;
  /** TCK-594 (ADR-0039 §7) — TVA appliquée par défaut aux factures (un taux explicite gagne). */
  default_tax_rate?: number | null;
  /** TCK-594 (ADR-0039 §7) — mentions légales imprimées sur les factures ; jamais pour une agence `individual`. */
  legal_name?: string | null;
  ninea?: string | null;
  rccm?: string | null;
  legal_address?: string | null;
  primary_admin_id: number | null;
  created_at?: string;
}
