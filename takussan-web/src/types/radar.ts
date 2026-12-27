/**
 * TCK-2386 (ADR-0077) — le Radar, côté console : les formes que rendent `GET /api/admin/radar/*`
 * et `POST /api/admin/radar/listings`. Les valeurs recopient `App\Models\Enums\RadarListingStage`,
 * `RadarSourceSite` et `RadarSourceKind`.
 */

/** Les étapes d'une annonce, dans l'ordre de l'enum de l'API (celui des compteurs du tableau de bord). */
export const RADAR_LISTING_STAGES = [
  'captured',
  'extracted',
  'reviewed',
  'contacted',
  'consented',
  'published',
  'extraction_failed',
  'duplicate',
  'discarded',
  'refused',
  'do_not_contact',
  'purged',
] as const;

export type RadarListingStage = (typeof RADAR_LISTING_STAGES)[number];

export const RADAR_SOURCE_SITES = ['coinafrique', 'expat_dakar', 'facebook', 'whatsapp', 'other'] as const;

export type RadarSourceSite = (typeof RADAR_SOURCE_SITES)[number];

export type RadarSourceKind = 'url' | 'text' | 'captures';

export type RadarConfidence = 'high' | 'medium' | 'low';

/** Un champ extrait, relu par `ExtractionNormalizer` : `{value, confidence, evidence, flags}`. */
export interface RadarExtractedField<T> {
  readonly value: T | null;
  readonly confidence: RadarConfidence;
  readonly evidence?: string | null;
  readonly flags?: readonly string[];
  /** `true` : l'opérateur a remplacé la valeur lue (`RadarReviewFields::apply`). */
  readonly corrected?: boolean;
  /**
   * TCK-2466 — `page` : la valeur a été lue sur la page par l'adaptateur du site, sans IA, et fait foi
   * (`ExtractionNormalizer::SOURCE_PAGE`). Absent : la valeur vient du modèle.
   */
  readonly source?: string;
  /** TCK-2466 — la valeur que le modèle proposait, quand elle contredit la page (`source_conflict`). */
  readonly model_value?: unknown;
}

/** TCK-2466 — `ExtractionNormalizer::SOURCE_PAGE`. */
export const RADAR_SOURCE_PAGE = 'page';

export interface RadarNeighborhoodSuggestion {
  readonly id: number;
  readonly name: string;
  readonly city: string;
}

/** Les drapeaux que lève `ExtractionNormalizer` sur un champ (`FLAG_*`). */
export const RADAR_FIELD_FLAGS = [
  'evidence_missing',
  'evidence_not_in_source',
  'out_of_bounds',
  'invalid_value',
  'unparsed_amount',
  // TCK-2466 — la page dit en clair une autre valeur que le modèle : la page fait foi, `model_value` garde celle du modèle.
  'source_conflict',
] as const;

export type RadarFieldFlag = (typeof RADAR_FIELD_FLAGS)[number];

/** Les types de bien que la fiche propose, dans l'ordre de `App\Models\Enums\PropertyType`. */
export const RADAR_PROPERTY_TYPES = [
  'land', 'house', 'apartment', 'villa', 'studio', 'room', 'office', 'shop',
  'warehouse', 'factory', 'farm', 'hotel', 'resort', 'garage', 'parking', 'other',
] as const;

export type RadarContract = 'rent' | 'sale';

/** `App\Models\Enums\RadarAdvertiserNature`. */
export const RADAR_ADVERTISER_NATURES = ['probable_owner', 'probable_intermediary', 'agency', 'unknown'] as const;

export type RadarAdvertiserNature = (typeof RADAR_ADVERTISER_NATURES)[number];

/** Un indice de nature rendu par le modèle, avec le passage qui le porte. */
export interface RadarNatureSignal {
  readonly signal: string;
  readonly evidence: string | null;
}

/**
 * `radar_listings.extracted` en entier (`ExtractionNormalizer::normalize`) : une entrée par champ, puis
 * les téléphones et les indices de nature. Une fiche lue il y a longtemps, ou une extraction partielle,
 * peut n'en porter qu'une partie : tout est facultatif.
 */
export interface RadarExtracted {
  readonly title?: RadarExtractedField<string>;
  readonly description?: RadarExtractedField<string>;
  readonly property_type?: RadarExtractedField<string>;
  readonly contract?: RadarExtractedField<RadarContract>;
  /** `value` = montant entier en XOF ; `period` = la période lue dans le prix. */
  readonly price?: RadarExtractedField<number> & { readonly raw?: string | null; readonly period?: string | null };
  readonly rent_period?: RadarExtractedField<string>;
  readonly neighborhood?: RadarExtractedField<string> & {
    readonly neighborhood_id?: number | null;
    readonly suggestions?: readonly RadarNeighborhoodSuggestion[];
  };
  readonly city?: RadarExtractedField<string>;
  readonly bedrooms?: RadarExtractedField<number>;
  readonly bathrooms?: RadarExtractedField<number>;
  readonly surface_m2?: RadarExtractedField<number>;
  readonly furnished?: RadarExtractedField<boolean>;
  readonly amenities?: RadarExtractedField<readonly string[]>;
  readonly advertiser_name?: RadarExtractedField<string>;
  readonly advertiser_nature?: RadarExtractedField<RadarAdvertiserNature>;
  /** E.164, ceux que la source porte (les invalides tombent). */
  readonly phones?: readonly string[];
  /** Drapeaux des numéros (`evidence_not_in_source`). */
  readonly phones_flags?: readonly string[];
  /** Les numéros que la source ne porte pas : gardés à part, jamais rattachés. */
  readonly phones_dropped?: readonly string[];
  readonly nature_signals?: readonly RadarNatureSignal[];
}

/** Une ligne de la liste — les seules colonnes de `RADAR_LISTING_FIELDS`. */
export interface RadarListingRow {
  readonly id: number;
  readonly source_kind: RadarSourceKind;
  readonly source_site: RadarSourceSite;
  readonly source_url: string | null;
  readonly extracted: RadarExtracted | null;
  readonly stage: RadarListingStage;
  /** Un code (`radar.fetch.*`, `ai.*`, `radar.extraction.*`), jamais de prose. */
  readonly stage_reason: string | null;
  readonly created_at: string;
  // TCK-3065 — la liste des annonces (`include=advertiser`, `filter[source_gone]=1`) : colonnes et parties facultatives.
  readonly radar_advertiser_id?: number | null;
  readonly discovered_by_run_id?: number | null;
  readonly advertiser?: RadarListingRowAdvertiser | null;
  readonly source_gone_at?: string | null;
  readonly property?: RadarListingRowProperty | null;
}

// TCK-3065 — l'annonceur d'une ligne : `listings_count`, le volume du classement (TCK-3064, `preparePage`).
export interface RadarListingRowAdvertiser {
  readonly id: number;
  readonly display_name: string | null;
  readonly phone: string | null;
  readonly listings_count?: number;
}

// TCK-3065 — le bien qu'une source disparue représente (`filter[source_gone]=1`, TCK-3064).
export interface RadarListingRowProperty {
  readonly id: number;
  readonly title: string | null;
  readonly reference_number: string | null;
  readonly slug: string | null;
  readonly is_public: boolean;
}

export interface RadarDashboard {
  readonly stages: Record<RadarListingStage, number>;
  /** `captured` avec un motif : compté aussi dans `stages.captured`. */
  readonly pending_extraction: number;
  /** TCK-2388 : annonceurs distincts à relancer (message envoyé, sans issue, échéance passée). */
  readonly follow_ups_due: number;
  /** TCK-2388 : messages envoyés qui attendent encore leur échéance de relance. */
  readonly outreaches_awaiting: number;
  // TCK-3061 — les files « Réponses à lire » et « Accord reçu » (TCK-3060) : le point ambre de la colonne. Facultatifs :
  // une API d'avant TCK-3060 ne les rend pas.
  readonly replies_to_read?: number;
  readonly consented_awaiting_claim?: number;
  // TCK-3065 — les sources disparues de biens encore publics (TCK-3064, décision 6a) : le compteur « Sources disparues ».
  readonly source_gone_online?: number;
  readonly ai: {
    readonly spent_today_usd: string;
    readonly daily_budget_usd: string | null;
    readonly global_spent_today_usd: string;
    readonly global_daily_budget_usd: string | null;
    readonly usd_to_xof: string;
  };
}

export interface RadarDashboardResponse {
  readonly data: RadarDashboard;
}

/** Une ligne de la réponse de saisie : une par URL, une seule pour un texte ou des captures. */
export interface RadarIntakeRow {
  readonly id: number;
  readonly stage: RadarListingStage;
  /** `true` : empreinte déjà connue — la fiche existante, aucun nouveau passage (sauf `requeued`). */
  readonly existing: boolean;
  /** `true` : une fiche connue dont l'extraction avait échoué, remise en file par ce renvoi. */
  readonly requeued?: boolean;
}

export interface RadarIntakeResponse {
  readonly data: RadarIntakeRow[];
}

/** Les trois formes de saisie, exclusives : l'API refuse `source_site` avec `urls`. */
export type RadarIntakePayload =
  | { readonly kind: 'urls'; readonly urls: readonly string[] }
  | { readonly kind: 'text'; readonly text: string; readonly sourceSite?: RadarSourceSite }
  | { readonly kind: 'captures'; readonly files: readonly File[]; readonly sourceSite?: RadarSourceSite };

/** Une capture d'écran de la fiche : l'URL est signée et expire (5 minutes), la fiche se relit pour la renouveler. */
export interface RadarCapture {
  readonly id: number;
  readonly mime_type: string;
  readonly size: number;
  readonly sha256: string | null;
  readonly url: string;
}

export interface RadarAdvertiser {
  readonly id: number;
  readonly phone: string | null;
  readonly display_name: string | null;
  readonly nature: RadarAdvertiserNature;
  readonly do_not_contact_at: string | null;
}

/** Le quartier du référentiel rattaché à la fiche (`neighborhood_link`), `null` tant qu'aucun ne l'est. */
export interface RadarNeighborhoodLink {
  readonly id: number;
  readonly name: string;
  readonly city: string | null;
}

/** L'avancement du calcul des empreintes des photos source (`RadarListing::photoFingerprintStatus`). */
export interface RadarPhotoFingerprints {
  readonly status: 'none' | 'pending' | 'done';
  readonly total: number;
  readonly done: number;
}

/** `GET|PATCH /api/admin/radar/listings/{id}` : la fiche complète, source comprise. */
export interface RadarListingDetail extends RadarListingRow {
  readonly radar_advertiser_id: number | null;
  readonly raw_text: string | null;
  readonly photo_urls: readonly string[];
  readonly extracted_at: string | null;
  readonly updated_at?: string;
  readonly property_id: number | null;
  readonly duplicate_of_listing_id: number | null;
  readonly duplicate_of_property_id: number | null;
  readonly photo_fingerprints: RadarPhotoFingerprints;
  readonly neighborhood_link: RadarNeighborhoodLink | null;
  readonly advertiser: RadarAdvertiser | null;
  /** Présent pour une annonce saisie par captures. */
  readonly captures?: readonly RadarCapture[];
  /** TCK-2392 — la fiche et ses doublons, chacun avec sa source et sa présence relevée par la collecte. */
  readonly provenances?: readonly RadarProvenance[];
  /** TCK-2392 — l'instant d'une fusion automatique ; `null` pour un doublon posé à la main. */
  readonly merged_at?: string | null;
  /** TCK-2392 — le passage de collecte qui a trouvé l'annonce ; `null` pour une saisie d'opérateur. */
  readonly discovered_by_run_id?: number | null;
  // TCK-3066 — la clôture de la fiche (`duplicate`, `discarded`, `reviewed`), `null` sinon : son bandeau.
  readonly closed?: RadarListingClosure | null;
}

// TCK-3066 — `RadarListingResource::withClosure()` : le dernier événement de clôture au journal ; sans lui, tout `null`.
export interface RadarListingClosure {
  readonly event: 'radar_listing_marked_duplicate' | 'radar_listing_auto_merged' | 'radar_listing_discarded' | 'radar_listing_reviewed' | null;
  readonly by: { readonly id: number; readonly name: string } | null;
  readonly at: string | null;
}

// TCK-3066 — `POST listings/{id}/source` : un texte collé OU des captures, sur une annonce `extraction_failed`.
export type RadarListingSource = { readonly kind: 'text'; readonly text: string } | { readonly kind: 'captures'; readonly files: readonly File[] };

export interface RadarListingDetailResponse {
  readonly data: RadarListingDetail;
}

/**
 * Les corrections d'une fiche (`PATCH`) : les seuls champs modifiés, aux types que porte `extracted`.
 * `null` efface (sauf la nature de l'annonceur).
 */
export interface RadarListingChanges {
  readonly property_type?: string | null;
  readonly contract?: RadarContract | null;
  readonly rent_period?: string | null;
  readonly price?: number | null;
  readonly neighborhood_id?: number | null;
  readonly city?: string | null;
  readonly bedrooms?: number | null;
  readonly bathrooms?: number | null;
  readonly surface_m2?: number | null;
  readonly furnished?: boolean | null;
  readonly amenities?: readonly string[] | null;
  readonly title?: string | null;
  readonly description?: string | null;
  readonly advertiser_nature?: RadarAdvertiserNature;
}

// ─── Rapprochements et gestes (TCK-2387, tâche 8) ────────────────────────────────────────────

export type RadarMatchStrength = 'high' | 'medium' | 'low';

/** `RadarMatcher::SIGNAL_*`. */
export const RADAR_MATCH_SIGNALS = ['phone', 'neighborhood_price_bedrooms', 'photo', 'text'] as const;

export type RadarMatchSignalName = (typeof RADAR_MATCH_SIGNALS)[number];

export interface RadarMatchSignal {
  readonly signal: RadarMatchSignalName | string;
  readonly strength: RadarMatchStrength;
  /** Photo : distance de Hamming des empreintes. */
  readonly distance?: number;
  /** Quartier, prix, chambres : l'écart relatif de prix. */
  readonly price_gap?: number;
  /** TCK-2392 — texte : la similarité des deux descriptions, de 0 à 1. */
  readonly similarity?: number;
  /** TCK-2423 — texte : la méthode du score. Un cosinus et des trigrammes ne sont pas sur la même échelle. */
  readonly method?: 'trigram' | 'embeddings';
}

/** La cible d'un rapprochement vers un bien du catalogue (`RadarMatchPresenter::properties`). */
export interface RadarPropertyTarget {
  readonly title: string | null;
  readonly price: number | null;
  readonly bedrooms: number | null;
  readonly neighborhood: string | null;
  readonly status: string | null;
  /** Public : une fiche publique existe (`/properties/{slug}`). */
  readonly is_public: boolean;
  readonly slug: string | null;
  readonly reference_number: string | null;
  readonly thumbnail_url: string | null;
}

/** La cible d'un rapprochement vers une autre annonce du Radar (`RadarMatchPresenter::listings`). */
export interface RadarListingTarget {
  readonly title: string | null;
  readonly price: number | null;
  readonly stage: RadarListingStage;
  readonly source_site: RadarSourceSite | null;
  readonly thumbnail_url: string | null;
}

interface RadarMatchBase {
  readonly id: number;
  readonly strength: RadarMatchStrength;
  readonly signals: readonly RadarMatchSignal[];
}

export type RadarMatch =
  | (RadarMatchBase & { readonly kind: 'property'; readonly target: RadarPropertyTarget })
  | (RadarMatchBase & { readonly kind: 'listing'; readonly target: RadarListingTarget });

export interface RadarMatches {
  readonly photos: RadarPhotoFingerprints;
  readonly matches: readonly RadarMatch[];
}

export interface RadarMatchesResponse {
  readonly data: RadarMatches;
}

/** `App\Models\Enums\RadarDiscardReason` : la liste fermée, sans texte libre. */
export const RADAR_DISCARD_REASONS = [
  'not_real_estate',
  'out_of_scope',
  'no_longer_available',
  'unusable_source',
  'other',
] as const;

export type RadarDiscardReason = (typeof RADAR_DISCARD_REASONS)[number];

/** « Doublon de » : une autre annonce OU un bien, jamais les deux. */
export type RadarDuplicateTarget =
  | { readonly of_listing_id: number; readonly of_property_id?: never }
  | { readonly of_property_id: number; readonly of_listing_id?: never };

// ─── L'annonceur et son message d'accord (TCK-2388) ──────────────────────────────────────────

/**
 * Les langues du message (`RADAR_MESSAGE_LOCALES`, décision du porteur du 2026-10-28) : le français et
 * l'anglais. Le wolof est en pause : l'API rend 422 `radar.outreach.locale_unsupported` pour tout autre code.
 */
export const RADAR_MESSAGE_LOCALES = ['fr', 'en'] as const;

export type RadarMessageLocale = (typeof RADAR_MESSAGE_LOCALES)[number];

/** `ConsentMessageComposer::SALUTATION_MAX` et `SUMMARY_MAX` : au-delà, le composeur rogne — le champ s'arrête donc là. */
export const RADAR_SALUTATION_MAX = 120;
export const RADAR_SUMMARY_MAX = 500;

/** Le motif d'une issue (`RecordRadarOutreachOutcomeRequest` : `max:2000`). */
export const RADAR_REASON_MAX = 2000;

/** TCK-2413 — le motif facultatif de « délier le compte » (`ReleaseRadarAdvertiserAccountRequest`). */
export const RADAR_ACCOUNT_RELEASE_REASON_MAX = 500;

/** `StoreRadarOutreachRequest::MAX_LISTINGS` : les annonces qu'un seul message peut couvrir. */
export const RADAR_OUTREACH_MAX_LISTINGS = 20;

/** L'état d'un message (`RadarOutreachResource::status`) : `closed` = une issue finale est posée. */
export const RADAR_OUTREACH_STATUSES = ['prepared', 'sent', 'closed'] as const;

export type RadarOutreachStatus = (typeof RADAR_OUTREACH_STATUSES)[number];

/** `App\Models\Enums\RadarOutreachOutcome`. */
export const RADAR_OUTREACH_OUTCOMES = ['consented', 'refused', 'stop', 'question', 'no_answer'] as const;

export type RadarOutreachOutcome = (typeof RADAR_OUTREACH_OUTCOMES)[number];

/** Ce que l'IA a lu dans une réponse (`classification` du verdict). Un verdict n'ouvre rien : seul l'humain confirme. */
export const RADAR_VERDICT_CLASSIFICATIONS = ['consent', 'refusal', 'stop', 'question', 'ambiguous'] as const;

export type RadarVerdictClassification = (typeof RADAR_VERDICT_CLASSIFICATIONS)[number];

/** `App\Models\Enums\RadarOutreachChannel` (TCK-2395) : par où le message est parti. */
export type RadarOutreachChannel = 'whatsapp_manual' | 'whatsapp_cloud';

/**
 * L'état d'un envoi par l'API : `accepted` (Meta a rendu un identifiant) ou `ambiguous` (délai, 5xx : il a pu partir) à
 * l'envoi (TCK-2395), puis les accusés de Meta qui le font avancer (TCK-2427, `RadarWhatsappReceipts`) : `sent`,
 * `delivered`, `read`, ou `failed` (non remis).
 */
export type RadarOutreachProviderStatus = 'accepted' | 'ambiguous' | 'sent' | 'delivered' | 'read' | 'failed';

/** `App\Models\Enums\RadarConsentProof`. */
export type RadarConsentProof = 'screenshot' | 'provider_message' | 'otp';

export type RadarVerificationStatus = 'pending' | 'done' | 'failed';

/** `RadarConsentVerdict::from` : la sortie de l'agent, relue par le code (numéro, clauses). */
export interface RadarVerdict {
  readonly classification: RadarVerdictClassification;
  readonly confidence: RadarConfidence;
  readonly transcript: string;
  readonly reply_text: string | null;
  readonly counterpart_phone: string | null;
  readonly counterpart_name: string | null;
  readonly number_matches: boolean | null;
  readonly number_checked_by: 'code' | 'model';
  readonly name_matches: boolean | null;
  /** L'API l'écrit toujours ; l'écran se défend d'une ligne mal formée (`Array.isArray`). */
  readonly clauses_found: readonly number[];
  readonly clauses_complete: boolean;
  /** Des codes, jamais de prose. L'API l'écrit toujours ; absent, `discordancesDe` lit « pas de verdict exploitable ». */
  readonly discordances?: readonly string[];
}

export interface RadarConsentCapture {
  readonly id: number;
  /** Signée : elle expire, la fiche se relit pour la renouveler. */
  readonly url: string;
  readonly sha256: string | null;
}

/** Une réponse d'annonceur déposée (`RadarConsentResource`). */
export interface RadarConsent {
  readonly id: number;
  readonly proof: RadarConsentProof;
  readonly captures: readonly RadarConsentCapture[];
  readonly verification_status: RadarVerificationStatus;
  /** Un code `radar.verification.*` quand la vérification a échoué ou n'a rien pu lire. */
  readonly verification_reason: string | null;
  readonly verdict: RadarVerdict | null;
  readonly transcript: string | null;
  readonly confirmed_by: { readonly id: number; readonly name: string } | null;
  readonly confirmed_at: string | null;
  readonly confirmation_reason: string | null;
  readonly revoked_at: string | null;
  /** TCK-3191 — tranchée avec l'issue de son message, ou d'elle-même quand elle est arrivée après. */
  readonly settled_at: string | null;
  readonly settled_by: { readonly id: number; readonly name: string } | null;
  readonly created_at: string;
}

/** Un morceau du message : `fixed` est le gabarit des clauses (figé), `salutation` et `resume` se retouchent. */
export interface RadarMessageSegment {
  readonly kind: 'fixed' | 'salutation' | 'resume';
  readonly text: string;
}

export interface RadarOutreachFollowUp {
  readonly due_at: string | null;
  readonly propose_no_answer: boolean;
}

/** Un message de démarchage (`RadarOutreachResource`) — le texte (`message`, `segments`) est TOUJOURS celui de l'API. */
export interface RadarOutreach {
  readonly id: number;
  readonly locale: string;
  readonly clauses_version: string;
  readonly status: RadarOutreachStatus;
  readonly listing_ids: readonly number[];
  readonly salutation: string;
  readonly summary: string;
  readonly message: string;
  readonly segments: readonly RadarMessageSegment[];
  /**
   * TCK-2471 — la raison de la phrase de la demande (`accord.v4` : « Des personnes recherchent en ce moment sur Takussan un
   * bien comme le vôtre. ») : le nom des cibles de la demande qui couvrent ses annonces. `[]` pour toute autre version.
   */
  readonly demand_targets: readonly string[];
  /** TCK-2471 — le message cite la demande (`accord.v4`). */
  readonly cites_demand: boolean;
  /**
   * TCK-2471 (décision 15a) — l'API peut envoyer CE message : offerte pour la fiche ET un gabarit Meta approuvé pour sa
   * version. Faux pour un `accord.v4` tant que le gabarit v4 n'est pas configuré : il part par `wa.me`.
   */
  readonly api_channel_available: boolean;
  /** Absent (`null`) tant que les deux parties ne sont pas écrites, une fois envoyé, si l'annonceur a dit STOP, et si `send_blocked`. */
  readonly wa_me_url: string | null;
  /** Brouillon seulement : le code du refus qu'essuierait « J'ai envoyé » (annonce d'un autre annonceur, chaîne fermée, annonce sortie d'étape). */
  readonly send_blocked: string | null;
  readonly follow_up_of_id: number | null;
  readonly follow_up_rank: number;
  readonly created_by: { readonly id: number; readonly name: string } | null;
  readonly created_at: string;
  readonly sent_at: string | null;
  readonly outcome: RadarOutreachOutcome | null;
  readonly outcome_at: string | null;
  readonly follow_up: RadarOutreachFollowUp | null;
  readonly consents: readonly RadarConsent[];
  /** TCK-2395 — `whatsapp_manual` (lien `wa.me`, valeur par défaut, brouillon compris) ou `whatsapp_cloud` (l'API). */
  readonly channel: RadarOutreachChannel;
  /** TCK-2395 — `null` pour un message manuel ou un brouillon. */
  readonly provider_status: RadarOutreachProviderStatus | null;
  /** TCK-2444 — le code de Meta d'un échec de remise (`131026`…) ; `null` hors `failed` ou sans code. Jamais son texte. */
  readonly provider_error_code: number | null;
}

/** La réponse de la préparation : le message, plus ce que l'IA a rendu (`ai_error` : un code, jamais de prose). */
export interface RadarPreparedOutreach extends RadarOutreach {
  readonly generated: boolean;
  readonly ai_error: string | null;
}

/** La prise en charge d'un annonceur : à qui, jusqu'à quand, et si c'est à l'utilisateur courant. */
export interface RadarClaim {
  readonly by: { readonly id: number; readonly name: string };
  readonly until: string;
  readonly mine: boolean;
}

/** Une annonce de la fiche annonceur (`RadarAdvertiserResource::cardPart`). */
export interface RadarAdvertiserListing {
  readonly id: number;
  readonly stage: RadarListingStage;
  readonly source_site: RadarSourceSite;
  readonly title: string | null;
  readonly price: number | null;
  readonly property_type: string | null;
  readonly contract: RadarContract | null;
  readonly neighborhood: string | null;
  readonly bedrooms: number | null;
  readonly covered_by_consent: boolean;
  readonly created_at: string;
  /** TCK-2413 — un code (`radar.publish.no_photo`…) : pourquoi la publication de la réclamation l'a laissée à l'opérateur. */
  readonly stage_reason: string | null;
  /** TCK-2413 — l'échéance de purge d'une annonce jamais publiée (ADR-0077 §9). */
  readonly purge_at: string | null;
}

/** TCK-2413 — le compte rattaché à l'annonceur ; supprimé, il bloque la réclamation tant qu'il n'est pas délié. */
export interface RadarAdvertiserAccount {
  readonly user_id: number;
  readonly deleted: boolean;
  /** Le geste « délier » est offert : compte supprimé, et aucun STOP ni révocation. */
  readonly releasable: boolean;
  /** L'annonceur a réclamé avec ce compte ; sinon, c'est le compte que le Radar a créé pour lui. */
  readonly claimed: boolean;
}

/** `POST /api/admin/radar/advertisers/{id}/release-account` (TCK-2413). */
export interface RadarAccountReleaseResponse {
  readonly data: { readonly advertiser_id: number; readonly previous_user_id: number };
}

/** `GET /api/admin/radar/advertisers/{id}` : la fiche annonceur. */
export interface RadarAdvertiserDetail {
  readonly id: number;
  readonly phone: string | null;
  readonly display_name: string | null;
  readonly nature: RadarAdvertiserNature;
  readonly do_not_contact_at: string | null;
  readonly claim: RadarClaim | null;
  readonly nature_signals: readonly RadarNatureSignal[];
  readonly listings: readonly RadarAdvertiserListing[];
  /** Du plus récent au plus ancien. */
  readonly outreaches: readonly RadarOutreach[];
  /** `null` : aucun compte rattaché. */
  readonly account: RadarAdvertiserAccount | null;
  /** TCK-2395 — l'envoi par l'API du numéro du Radar est configuré : le bouton « Envoyer par l'API » s'offre (TCK-2426). */
  readonly whatsapp_api_available: boolean;
  // TCK-3062 — l'état calculé (TCK-3060, `RadarAdvertiserState`) et la préparation résumée de la publication.
  readonly state: RadarAdvertiserState;
  readonly publication_readiness: RadarPublicationReadiness;
  /** TCK-3063 — les relances de réclamation envoyées, la plus récente d'abord : un type d'envoi distinct des messages. */
  readonly claim_reminders?: readonly RadarClaimReminderSent[];
}

// TCK-3063 (ADR-0143) — « Relancer la réclamation » : le texte fixe `reclamation.v1` qui renvoie le lien de l'accord.
/** Les relances d'un accord : `next_possible_at` vaut `null` avant la première, à la limite, ou après l'échéance du lien. */
export interface RadarClaimReminderSummary {
  readonly sent: number;
  readonly max: number;
  readonly last_sent_at: string | null;
  readonly next_possible_at: string | null;
}

/** `GET advertisers/{id}/claim-reminder` (`RadarClaimReminders::preview`) : sans blocage seulement, le texte et `wa.me`. */
export interface RadarClaimReminderPreview {
  readonly version: string;
  readonly locale: RadarMessageLocale | null;
  readonly blocking: readonly string[];
  readonly claim_expires_at: string | null;
  readonly reminders: RadarClaimReminderSummary;
  readonly text: string | null;
  readonly wa_me: string | null;
  readonly api_channel_available: boolean;
}

export interface RadarClaimReminderResponse {
  readonly data: RadarClaimReminderPreview;
}

export type RadarClaimReminderChannel = 'manual' | 'api';

/** Une relance envoyée, dans l'historique de la fiche. */
export interface RadarClaimReminderSent {
  readonly id: number;
  readonly outreach_id: number;
  readonly version: string;
  readonly locale: RadarMessageLocale;
  readonly message: string;
  readonly channel: 'whatsapp_manual' | 'whatsapp_cloud';
  /** TCK-3119 — suivi par les accusés de Meta, comme celui d'un message ; le code, avec `failed` seulement. */
  readonly provider_status: RadarOutreachProviderStatus | null;
  readonly provider_error_code: number | null;
  readonly sent_at: string;
  readonly sent_by: { readonly id: number; readonly name: string } | null;
}

// TCK-3062 — `RadarAdvertiserState::of()` : une règle ordonnée, la première qui s'applique l'emporte.
export type RadarAdvertiserStateKey =
  | 'do_not_contact'
  | 'reply_to_read'
  | 'consented'
  | 'follow_up_due'
  | 'awaiting'
  | 'left_to_operator'
  | 'to_contact'
  | 'idle';

// TCK-3062 — `publish` n'est rendu qu'au niveau qui porte `platform.radar.publish` ; `remind_claim` attend TCK-3063.
export type RadarAdvertiserNextAction = 'decide_reply' | 'follow_up' | 'prepare_message' | 'remind_claim' | 'publish';

// TCK-3062 — `queue` : la file où la liste range l'annonceur (« ← <file> » sans `?queue=`).
export interface RadarAdvertiserState {
  readonly key: RadarAdvertiserStateKey;
  readonly since: string | null;
  readonly next_action: RadarAdvertiserNextAction | null;
  readonly queue: RadarAdvertiserQueue | null;
  /** Sur un accord reçu seulement : l'échéance du lien de réclamation (`ClaimLinks::expiresAt`), `null` sans lien émis. */
  readonly claim_expires_at?: string | null;
}

// TCK-3062 — `RadarPublisher::readiness()` : les annonces couvertes, prêtes ou non, sans rien du compte à créer.
export type RadarReadinessMissing = 'photos' | 'fields' | 'neighborhood';

export interface RadarPublicationReadiness {
  readonly ready: number;
  readonly total: number;
  readonly listings: readonly { readonly id: number; readonly ready: boolean; readonly missing: readonly RadarReadinessMissing[] }[];
}

export interface RadarAdvertiserResponse {
  readonly data: RadarAdvertiserDetail;
}

export interface RadarClaimResponse {
  readonly data: { readonly claim: RadarClaim };
}

export interface RadarOutreachResponse {
  readonly data: RadarOutreach;
}

export interface RadarPreparedOutreachResponse {
  readonly data: RadarPreparedOutreach;
}

/** Un nouveau message : sur des annonces relues, OU la relance d'un message envoyé — jamais les deux. */
export type RadarPrepareRequest =
  | { readonly listing_ids: readonly number[]; readonly locale: RadarMessageLocale }
  | { readonly follow_up_of_id: number; readonly locale: RadarMessageLocale };

/** Les retouches d'un message : seulement les parties modifiées (l'API refuse un corps vide). */
export interface RadarOutreachChanges {
  readonly salutation?: string;
  readonly resume?: string;
}

// ─── Les files d'annonceurs (TCK-2388) ───────────────────────────────────────────────────────

/**
 * `filter[queue]` de `GET /api/admin/radar/advertisers` : une file inconnue ne rend rien.
 * TCK-3061 — les six files de `RadarAdvertiserQueues::QUEUES` (TCK-3060), dans l'ordre des onglets : « En attente »,
 * la seule file sans geste, en dernier.
 */
export const RADAR_ADVERTISER_QUEUES = ['replied', 'to_contact', 'follow_up', 'consented', 'left_to_operator', 'awaiting'] as const;

export type RadarAdvertiserQueue = (typeof RADAR_ADVERTISER_QUEUES)[number];

// TCK-3061 — `GET advertisers/queue-counts` : le compte de chaque file, égal au `total` de la liste sous la même file.
export interface RadarAdvertiserQueueCountsResponse {
  readonly data: Readonly<Record<RadarAdvertiserQueue, number>>;
}

// TCK-3061 — la réponse à lire d'une ligne de « Réponses à lire » (`RadarAdvertiserResource::replyColumn`). `excerpt`
// vaut `null` pour des captures sans transcription ; `ai_verdict`, tant que la vérification n'a pas rendu de verdict.
export interface RadarAdvertiserRowReply {
  readonly excerpt: string | null;
  readonly proof: RadarConsentProof;
  readonly received_at: string;
  readonly ai_verdict: { readonly decision: RadarVerdictClassification | null; readonly confidence: RadarConfidence | null } | null;
  readonly verification_status: RadarVerificationStatus;
  /** TCK-3061 (clôture) — qui a déposé les captures ; `null` pour une réponse reçue par l'API. */
  readonly deposited_by?: { readonly id: number; readonly name: string } | null;
  /** TCK-3061 (clôture) — l'annonce du message (la première non purgée) : titre et quartier lus. */
  readonly listing?: { readonly id: number; readonly title: string | null; readonly neighborhood: string | null } | null;
}

// TCK-3061 — l'accord d'une ligne d'« Accord reçu » : l'échéance du lien de réclamation (`null` : aucun lien émis).
export interface RadarAdvertiserRowConsent {
  readonly confirmed_at: string | null;
  readonly claim_expires_at: string | null;
  readonly consented_count: number;
}

/** Le message ouvert d'une ligne de file (`RadarAdvertiserResource::rowPart`) : le plus récemment envoyé. */
export interface RadarAdvertiserRowFollowUp {
  readonly outreach_id: number;
  readonly sent_at: string | null;
  readonly due_at: string | null;
  readonly rank: number;
  readonly propose_no_answer: boolean;
}

/**
 * Une ligne de file. Les colonnes de `RADAR_ADVERTISER_FIELDS` ; `claim`, les comptes et `follow_up` sont calculés
 * par l'API et toujours rendus, sparse fieldset compris (la liste lit elle-même les colonnes de la prise).
 * `claim` vaut `null` quand personne ne tient l'annonceur, ou que sa prise est échue.
 */
export interface RadarAdvertiserRow {
  readonly id: number;
  readonly phone: string | null;
  readonly display_name: string | null;
  readonly nature: RadarAdvertiserNature;
  readonly do_not_contact_at: string | null;
  readonly claim: RadarClaim | null;
  readonly counts?: {
    readonly reviewed?: number;
    readonly contacted?: number;
    readonly consented?: number;
  };
  readonly follow_up?: RadarAdvertiserRowFollowUp | null;
  /** TCK-2413 — l'échéance de purge de la première annonce que la publication a laissée ; `null` : aucune. */
  readonly left_purge_at?: string | null;
  // TCK-3061 — chaque colonne n'est rendue que dans sa file (TCK-3060, `queueColumns`).
  readonly reply?: RadarAdvertiserRowReply | null;
  readonly oldest_reviewed_at?: string | null;
  readonly consent?: RadarAdvertiserRowConsent;
  /** TCK-3063 — dans « Accord reçu » seule : les relances de réclamation de l'accord dont le lien court. */
  readonly claim_reminders?: RadarClaimReminderSummary;
}

/** Le corps d'une issue (`POST outreaches/{id}/outcome`) : le motif n'est exigé que pour confirmer un accord discordant. */
export interface RadarOutcomeRequest {
  readonly outcome: RadarOutreachOutcome;
  readonly reason?: string;
}

/**
 * TCK-3191 — trancher une réponse reçue après l'issue de son message (`POST consents/{id}/settle`) : le motif n'est exigé que
 * pour lire « sans suite » une réponse que l'IA a classée en refus.
 */
export interface RadarSettleRequest {
  readonly decision: 'read' | 'stop';
  readonly reason?: string;
}

// ─── « Publier pour lui » (TCK-2389) ─────────────────────────────────────────────────────────

/** Les bornes de la réserve de photos : `radar.photos.reserve_max`, et `StoreRadarListingPhotosRequest` (10 par envoi). */
export const RADAR_RESERVE_PHOTOS_MAX = 20;
export const RADAR_PHOTOS_PAR_ENVOI_MAX = 10;

/** La préparation des photos d'une annonce (`RadarListing::photoPreparationStatus`) : `none` = rien à lire à la source. */
export type RadarPhotoPreparationStatus = 'none' | 'pending' | 'done';

export interface RadarPhotoPreparation {
  readonly status: RadarPhotoPreparationStatus;
  readonly total: number;
  readonly done: number;
}

/** Une photo de la réserve : une URL signée de l'original (privé). */
export interface RadarReservePhoto {
  readonly id: number;
  readonly url: string;
}

/** Un rapprochement tel qu'il est gelé sur l'annonce (`RadarMatcher::matchesFor`) : l'identifiant de la cible et ses signaux. */
export interface RadarFrozenMatch {
  readonly kind: 'property' | 'listing';
  readonly id: number;
  readonly signals: readonly RadarMatchSignal[];
}

/** Une annonce couverte par un accord valide, telle que l'aperçu la présente (`RadarPublisher::previewOf`). */
export interface RadarPublicationListing {
  readonly id: number;
  /** Le titre qui sera PUBLIÉ : celui de l'annonce, sinon le titre construit des champs (`title_built`). */
  readonly title: string | null;
  /** Le titre n'est pas celui de l'annonce : il se construit du type, des chambres, du contrat et du quartier (décision 5). */
  readonly title_built: boolean;
  readonly price: number | null;
  readonly contract: RadarContract | null;
  readonly property_type: string | null;
  readonly neighborhood_id: number | null;
  /** Le nom du quartier du référentiel, pour que l'écran dise où le bien sera publié. */
  readonly neighborhood: string | null;
  readonly photo_preparation: RadarPhotoPreparation;
  readonly photos: readonly RadarReservePhoto[];
  readonly matches: readonly RadarFrozenMatch[];
  readonly duplicate_of_listing_id: number | null;
  readonly duplicate_of_property_id: number | null;
  /** Les codes qui bloquent CETTE annonce (`radar.publish.no_photo`, `photos_pending`, `missing_field`). */
  readonly blocking: readonly string[];
}

export interface RadarPublicationAccount {
  /** Un compte est déjà rattaché à l'annonceur (une publication précédente) : il est repris tel quel. */
  readonly exists: boolean;
  readonly first_name: string;
  readonly last_name: string;
  readonly phone: string;
  readonly space_name: string;
  /** TCK-3195 — l'espace déjà rattaché modère ses biens : ils iront dans sa file, pas en ligne. Dit, sans bloquer. */
  readonly moderated: boolean;
  /** TCK-3295 — les places de son quota d'annonces actives ; `null` : rien ne le borne, ou l'espace n'existe pas encore. */
  readonly listings_remaining: number | null;
}

export interface RadarPublicationPreview {
  readonly advertiser: {
    readonly id: number;
    readonly display_name: string | null;
    readonly nature: RadarAdvertiserNature;
    readonly do_not_contact_at: string | null;
    /** TCK-2394 (ADR-0079) — la première publication de la période de mandat ; `null` : jamais publié sous mandat. */
    readonly mandate_at: string | null;
    /** TCK-2421 — repris par l'annonceur dans son espace : la période de mandat est close (`mandate_at` en reste la trace). */
    readonly mandate_taken_back_at: string | null;
  };
  readonly account: RadarPublicationAccount;
  readonly listings: readonly RadarPublicationListing[];
  /** Les biens que le Radar a DÉJÀ publiés pour cet annonceur : de quoi composer le second message sans la réponse d'un `publish`. */
  readonly published: readonly RadarPublishedProperty[];
  /** Le plafond de photos d'UNE publication (somme des réserves des annonces cochées) : au-delà, l'API refuse en 422. */
  readonly max_photos: number;
  /** Les codes qui bloquent l'ensemble (`radar.advertiser.phone_registered`, `account_unavailable`, `do_not_contact`, `radar.publish.nothing_covered`). */
  readonly blocking: readonly string[];
  /** TCK-2394 — la publication sous mandat Takussan : drapeau `radar_mandate` éteint, `enabled` faux et rien d'autre. */
  readonly mandate: RadarMandatePreview;
}

/** TCK-2394 (ADR-0079, proposé) — ce que l'aperçu dit du mandat (`RadarMandate::preview`). */
export interface RadarMandatePreview {
  readonly enabled: boolean;
  /** L'espace des mandats (réglage `radar.mandate_agency_id`), s'il est désigné et ouvert ; `null` sinon. */
  readonly space: { readonly id: number; readonly name: string } | null;
  /** TCK-3295 — les places du quota de l'espace des mandats ; `null` : rien ne le borne, ou aucun espace. */
  readonly listings_remaining: number | null;
  /** Ce qui empêche la publication sous mandat (`radar.mandate.space_missing`, `account_exists`, `do_not_contact`, `nothing_covered`). */
  readonly blocking: readonly string[];
}

export interface RadarPublicationPreviewResponse {
  readonly data: RadarPublicationPreview;
}

export interface RadarPublishedProperty {
  readonly id: number;
  readonly slug: string;
  readonly title: string | null;
  readonly radar_listing_id: number | null;
  /** L'adresse publique en français (`RadarPublisher::publicUrl`). */
  readonly public_url: string;
}

export interface RadarPublication {
  /** `null` sous mandat (TCK-2394) : aucun compte n'est créé ni rattaché. */
  readonly user: {
    readonly id: number;
    readonly first_name: string;
    readonly last_name: string;
    readonly phone: string;
  } | null;
  /** L'espace où les biens sont nés : celui de l'annonceur, ou l'espace des mandats. */
  readonly agency: {
    readonly id: number;
    readonly name: string;
    readonly slug: string;
    /** TCK-3195 — les biens attendent la validation de l'espace ; absent d'une publication sous mandat. */
    readonly moderated?: boolean;
  };
  readonly created_account: boolean;
  /** TCK-2394 — publié sous mandat Takussan (ADR-0079) ; absent d'une publication « pour lui ». */
  readonly mandate?: boolean;
  readonly properties: readonly RadarPublishedProperty[];
}

export interface RadarPublicationResponse {
  readonly data: RadarPublication;
}

/** Le second message : un texte fixe versionné (`publie.v2`, qui porte le lien de réclamation — TCK-2390) et son lien `wa.me`. */
export interface RadarPublishedMessage {
  readonly text: string;
  readonly wa_me: string;
  readonly version: string;
}

export interface RadarPublishedMessageResponse {
  readonly data: RadarPublishedMessage;
}

// ─── Collecte automatique (TCK-2392) ─────────────────────────────────────────────────────────

/** Une provenance de la fiche (`RadarListingResource::withProvenances`). */
export interface RadarProvenance {
  readonly listing_id: number;
  /** L'annonce qui fait foi ; les autres en sont les doublons. */
  readonly is_root: boolean;
  readonly source_kind: RadarSourceKind;
  readonly source_site: RadarSourceSite;
  readonly source_url: string | null;
  readonly stage: RadarListingStage;
  /** Fusionnée automatiquement : l'opérateur peut la séparer. */
  readonly merged_at: string | null;
  /** Trouvée par la collecte, et non saisie. */
  readonly crawled: boolean;
  /** Premier et dernier passage qui l'ont vue — `null` sans instantané. */
  readonly first_seen_at: string | null;
  readonly last_seen_at: string | null;
  readonly last_price: number | null;
}

/** `RadarCrawlStatus`. */
export const RADAR_CRAWL_STATUSES = ['queued', 'running', 'finished', 'failed'] as const;

export type RadarCrawlStatus = (typeof RADAR_CRAWL_STATUSES)[number];

export type RadarCrawlTrigger = 'schedule' | 'manual';

/**
 * TCK-2468 — `App\Models\Enums\RadarCrawlScope` : `targeted` ne saisit une annonce nouvelle que si sa carte peut
 * correspondre à une cible active ; `all` saisit tout ce qui est vu (ADR-0080).
 */
export const RADAR_CRAWL_SCOPES = ['targeted', 'all'] as const;

export type RadarCrawlScope = (typeof RADAR_CRAWL_SCOPES)[number];

/**
 * TCK-2467 — `App\Models\Enums\RadarCrawlDiscovery` : `sitemap` lit les sitemaps des catégories (tout l'inventaire en
 * quelques requêtes) ; `lists` suit les pages de liste (ADR-0080), le seul chemin d'un site sans sitemap.
 */
export const RADAR_CRAWL_DISCOVERIES = ['lists', 'sitemap'] as const;

export type RadarCrawlDiscovery = (typeof RADAR_CRAWL_DISCOVERIES)[number];

/**
 * TCK-2467 — `radar.crawl.max_new_per_run` (`config/radar.php`) : annonces neuves saisies au plus par passage. L'API
 * l'impose et le dit (`RadarCrawlSource.max_new_per_run`) ; cette valeur n'est que le repli d'une réponse qui ne le dit pas.
 */
export const RADAR_CRAWL_MAX_NEW_PER_RUN = 200;

/** Un site collecté (`GET /api/admin/radar/crawl/sources`). */
export interface RadarCrawlSource {
  readonly id: number;
  readonly site: RadarSourceSite;
  readonly enabled: boolean;
  readonly frequency_minutes: number;
  readonly max_pages: number;
  readonly enabled_at: string | null;
  /** `include=operator` : celui au nom duquel les annonces trouvées sont extraites. */
  readonly operator?: { readonly id: number; readonly name: string } | null;
  /** TCK-2438 — les URL de départ réglées, dans l'ordre ; null : celle de la configuration (`default_start_url`). */
  readonly start_urls: readonly string[] | null;
  /** L'URL de départ de la configuration, lue quand `start_urls` est nulle. */
  readonly default_start_url: string | null;
  /** Les hôtes d'où une URL de départ peut partir (déclarés par l'adaptateur du site). */
  readonly start_hosts: readonly string[];
  /** TCK-2469 — la portée de la collecte (TCK-2468) ; absente d'une réponse antérieure. */
  readonly scope?: RadarCrawlScope;
  /** TCK-2467 — ce que la source suit VRAIMENT (son réglage, sinon le défaut de l'adaptateur) ; absente d'une réponse antérieure. */
  readonly discovery?: RadarCrawlDiscovery;
  /** TCK-2467 — l'adaptateur déclare-t-il des sitemaps ? Faux : `lists` est le seul chemin. */
  readonly sitemap_available?: boolean;
  /** Le plafond d'annonces neuves d'un passage (`radar.crawl.max_new_per_run`), dit par l'API ; absent d'une réponse antérieure. */
  readonly max_new_per_run?: number;
  // TCK-3067 — le rendement du site, sous `include=yield` (TCK-3064) ; absent sans lui.
  /** Le dernier passage du site (le plus récemment mis en file), ou null s'il n'en a eu aucun. */
  readonly last_run?: RadarCrawlLastRun | null;
  /** Les annonces neuves trouvées par ses passages des 7 derniers jours (la somme de `crawl/summary`). */
  readonly new_last_7_days?: number;
  /** Les cibles actives qui le lisent (`RadarTargetMatcher::activeFor`) : 0 sur une portée ciblée = aucune annonce neuve. */
  readonly active_targets_reading?: number;
}

// TCK-3067 — le dernier passage d'un site (`RadarCrawlYield::lastRuns`).
export interface RadarCrawlLastRun {
  readonly id: number;
  readonly started_at: string | null;
  readonly status: RadarCrawlStatus;
  readonly stop_reason: string | null;
}

// TCK-3067 — les sommes d'une période de collecte (`GET crawl/summary?days=N`, `RadarCrawlYield::summary`).
export interface RadarCrawlTotals {
  readonly runs: number;
  readonly runs_failed: number;
  readonly pages: number;
  readonly cards: number;
  readonly new: number;
  readonly known: number;
  readonly out_of_scope: number;
  readonly published_from_new: number;
}

export interface RadarCrawlSummary extends RadarCrawlTotals {
  readonly days: number;
  readonly since: string;
  readonly sites: readonly (RadarCrawlTotals & { readonly site: string })[];
}

export interface RadarCrawlSummaryResponse {
  readonly data: RadarCrawlSummary;
}

export interface RadarCrawlSourcesResponse {
  readonly data: readonly RadarCrawlSource[];
}

export interface RadarCrawlSourceResponse {
  readonly data: RadarCrawlSource;
}

export interface RadarCrawlSourceChanges {
  readonly enabled?: boolean;
  readonly frequency_minutes?: number;
  readonly max_pages?: number;
  /** Vide : retour à l'URL de la configuration. */
  readonly start_urls?: readonly string[];
  /** TCK-2469 — `targeted` ou `all`. */
  readonly scope?: RadarCrawlScope;
  /** TCK-2467 — `sitemap` sur un site sans sitemap : 422 `radar.crawl.discovery_unavailable`. */
  readonly discovery?: RadarCrawlDiscovery;
}

/** Un passage de collecte (`GET /api/admin/radar/crawl/runs`). */
export interface RadarCrawlRun {
  readonly id: number;
  readonly site: RadarSourceSite;
  readonly trigger: RadarCrawlTrigger;
  readonly status: RadarCrawlStatus;
  readonly started_at: string | null;
  readonly finished_at: string | null;
  readonly pages_read: number;
  readonly cards_seen: number;
  readonly listings_created: number;
  readonly listings_known: number;
  readonly snapshots_opened: number;
  /** TCK-2468 — les cartes laissées par une source ciblée : aucune cible ne pouvait les retenir. */
  readonly cards_skipped?: number;
  readonly reached_end: boolean;
  /** Un code `radar.crawl.*` ou `radar.fetch.*`. */
  readonly stop_reason: string | null;
  readonly created_at: string;
}

export interface RadarCrawlRunResponse {
  readonly data: RadarCrawlRun;
}

/** Les bornes de `config/radar.php` (`radar.crawl`) : le formulaire les respecte, l'API les impose. */
export const RADAR_CRAWL_FREQUENCY_MIN = 60;
export const RADAR_CRAWL_FREQUENCY_MAX = 10_080;
export const RADAR_CRAWL_MAX_PAGES_LIMIT = 20;
/** TCK-2438 — `radar.crawl.max_start_urls`. */
export const RADAR_CRAWL_MAX_START_URLS = 10;

// ─── La relance d'activation (TCK-2394) ──────────────────────────────────────────────────────

/** Un bien publié par le Radar et ce qu'il a rapporté sur la période. */
export interface RadarActivationProperty {
  readonly id: number;
  readonly title: string | null;
  readonly public_url: string;
  readonly views: number;
  readonly contact_requests: number;
  readonly visit_requests: number;
}

/** Les chiffres réels de la période : depuis la dernière relance envoyée, sinon depuis la mise en ligne. */
export interface RadarActivationFigures {
  readonly since: string;
  readonly until: string;
  readonly views: number;
  readonly contact_requests: number;
  readonly visit_requests: number;
  /** Les crédits que l'activation offrira ; 0 s'ils ont déjà été accordés (la ligne sort du texte). */
  readonly welcome_credits: number;
  readonly properties: readonly RadarActivationProperty[];
}

/**
 * L'aperçu de la relance (`RadarActivationReminders::preview`) : `none` quand le Radar n'a créé aucun compte pour
 * l'annonceur ; sinon les chiffres, ce qui bloque et, sans blocage, le texte fixe versionné et son lien `wa.me`.
 */
export interface RadarActivationReminder {
  readonly state: 'none' | 'activation';
  readonly blocking: readonly string[];
  /** La date où la période atteint l'intervalle minimal (`radar.activation.min_interval_days`). */
  readonly available_at: string | null;
  readonly reminders: { readonly count: number; readonly last_at: string | null };
  readonly figures: RadarActivationFigures | null;
  readonly text: string | null;
  readonly wa_me: string | null;
  readonly version: string;
}

export interface RadarActivationReminderResponse {
  readonly data: RadarActivationReminder;
}

// ─── Les cibles (TCK-2468, TCK-2469 — ADR-0087 §5) ───────────────────────────────────────────

/** `App\Models\Enums\RadarTargetStatus`. Seule une cible `active` borne la collecte ; `retired` remplace la suppression. */
export const RADAR_TARGET_STATUSES = ['active', 'paused', 'retired'] as const;

export type RadarTargetStatus = (typeof RADAR_TARGET_STATUSES)[number];

/** `App\Models\Enums\RadarTargetOrigin` : posée par l'opérateur, ou tirée de la demande (TCK-2470). */
export const RADAR_TARGET_ORIGINS = ['operator', 'demand'] as const;

export type RadarTargetOrigin = (typeof RADAR_TARGET_ORIGINS)[number];

/** Un quartier de critère : son nom, et la ville qui le départage quand elle est connue. */
export interface RadarTargetNeighborhood {
  readonly name: string;
  readonly city: string | null;
}

/**
 * Les critères d'une cible, sous la forme normalisée que rend l'API (`RadarTargetCriteria::ordered()`) : toutes les clés,
 * toujours. Une liste vide ou `null` : sans contrainte. Les critères sont en ET.
 */
export interface RadarTargetCriteria {
  readonly cities: readonly string[];
  readonly neighborhoods: readonly RadarTargetNeighborhood[];
  /** Des valeurs de `PropertyType`. */
  readonly types: readonly string[];
  readonly contract: RadarContract | null;
  /** XOF ; loyer mensuel ou prix de vente. */
  readonly price_min: number | null;
  readonly price_max: number | null;
  readonly bedrooms_min: number | null;
  readonly bedrooms_max: number | null;
  readonly furnished: boolean | null;
  readonly sites: readonly RadarSourceSite[];
  readonly max_age_days: number | null;
}

/** Une cible (`RadarTargetResource`) — chaque clé est omise si `fields[radar_targets]` ne la demande pas. */
export interface RadarTarget {
  readonly id: number;
  readonly name: string;
  readonly origin: RadarTargetOrigin;
  readonly status: RadarTargetStatus;
  /** Une cible de la demande épinglée n'est plus révisée par l'IA (TCK-2470). */
  readonly pinned: boolean;
  readonly criteria: RadarTargetCriteria;
  /** `null` pour une cible de l'opérateur. */
  readonly demand_count: number | null;
  readonly matches_count: number;
  readonly last_matched_at: string | null;
  readonly created_at: string;
  readonly updated_at?: string;
  // TCK-3067 — l'entonnoir, sous `include=funnel` (TCK-3064) : trouvées → relues ou au-delà → contactées → publiées.
  readonly funnel?: RadarTargetFunnel;
}

// TCK-3067 — `RadarTargetFunnel::of()`.
export interface RadarTargetFunnel {
  readonly found: number;
  readonly reviewed: number;
  readonly contacted: number;
  readonly published: number;
}

export interface RadarTargetResponse {
  readonly data: RadarTarget;
}

/** `POST /targets` : `origin` est interdit (l'API pose `operator`) ; `status` vaut `active` par défaut. */
export interface RadarTargetCreation {
  readonly name: string;
  readonly criteria: RadarTargetCriteria;
  readonly status?: Exclude<RadarTargetStatus, 'retired'>;
}

/** `PATCH /targets/{id}` : seuls les champs envoyés changent. `retired` passe par `DELETE`. */
export interface RadarTargetChanges {
  readonly name?: string;
  readonly criteria?: RadarTargetCriteria;
  readonly status?: Exclude<RadarTargetStatus, 'retired'>;
  readonly pinned?: boolean;
}

/** Une annonce trouvée par une cible : les colonnes de la carte compacte (`RADAR_TARGET_LISTING_FIELDS`). */
export interface RadarTargetListingRow {
  readonly id: number;
  readonly source_site: RadarSourceSite;
  readonly source_url: string | null;
  readonly photo_urls?: readonly string[];
  readonly extracted: RadarExtracted | null;
  readonly stage: RadarListingStage;
  readonly created_at: string;
}

/** Les bornes de `config/radar.php` (`radar.targets`, `radar.bounds`) : le formulaire les respecte, l'API les impose. */
export const RADAR_TARGET_NAME_MAX = 120;
export const RADAR_TARGET_MAX_LIST_ITEMS = 30;
export const RADAR_TARGET_BEDROOMS_MAX = 30;
export const RADAR_TARGET_MAX_AGE_DAYS = 365;

// ─── Les cibles de la demande (TCK-2470 — ADR-0087 §6) ──────────────────────────────────────

/** Ce qui empêche un passage (`RadarDemandSetting::blockedReason()`) : éteint, ou opérateur disparu. */
export type RadarDemandBlockedReason = 'radar.demand.disabled' | 'radar.demand.operator_missing';

/** Le réglage des cibles de la demande (`RadarDemandSettingResource`) : toutes les clés, toujours. */
export interface RadarDemandSetting {
  readonly enabled: boolean;
  /** Celui au nom duquel l'IA est jugée ; `null` si personne ne l'a allumé, ou compte supprimé. */
  readonly operator: { readonly id: number; readonly name: string } | null;
  readonly enabled_at: string | null;
  readonly blocked_reason: RadarDemandBlockedReason | null;
  readonly last_run_at: string | null;
  /**
   * `applied`, `unchanged`, `no_signals`, `no_signals_retired` (aucun signal : cibles de la demande retirées sans IA), un
   * `blocked_reason`, `radar.demand.invalid_output`, ou un code `ai.*`.
   */
  readonly last_run_outcome: string | null;
  /** La révision la plus récente, défaite ou non. */
  readonly last_revision_at: string | null;
  /** `radar.targets.max_demand` (`config/radar.php`) : jamais plus de cibles `demand` actives. L'API l'impose et le dit. */
  readonly max_demand: number;
}

export interface RadarDemandSettingResponse {
  readonly data: RadarDemandSetting;
}

/** Les opérations que l'IA propose (`RadarDemandCurator`). */
export type RadarTargetRevisionOp = 'create' | 'update' | 'merge' | 'retire';

/** Une opération appliquée : `criteria` est la forme complète, `null` pour un retrait. */
export interface RadarTargetRevisionOperation {
  readonly op: RadarTargetRevisionOp;
  readonly target_id: number | null;
  /** Une fusion : toutes les cibles fusionnées, la gardée (`target_id`) comprise. */
  readonly merge_ids: readonly number[];
  readonly name: string | null;
  readonly criteria: RadarTargetCriteria | null;
  /** Le motif donné par l'IA ; ou un code (`radar.demand.no_demand`) quand le code a agi seul, sans IA. */
  readonly reason: string;
  readonly signal_refs: readonly string[];
}

/** Une opération écartée par le code, avec le code du refus (`radar.demand.*`, `radar.targets.*`). `op` peut être absurde. */
export interface RadarTargetRevisionDiscarded {
  readonly op: string | null;
  readonly target_id: number | null;
  readonly merge_ids: readonly number[];
  readonly name: string | null;
  /** Le nom de la cible visée (`target_id`) au moment de l'écart ; absent d'une révision antérieure. */
  readonly target_name?: string | null;
  readonly reason: string | null;
  readonly code: string;
  readonly params?: Record<string, unknown>;
}

/** L'état d'avant d'une cible touchée ; `created: true` pour une cible créée par la révision. */
export type RadarTargetRevisionBefore =
  | { readonly id: number; readonly created: true }
  | {
    readonly id: number;
    readonly created?: undefined;
    readonly name: string;
    readonly status: RadarTargetStatus;
    readonly pinned: boolean;
    readonly criteria: RadarTargetCriteria;
    readonly demand_count: number | null;
  };

/** Une révision (`RadarTargetRevisionResource`) — chaque clé est omise si `fields[radar_target_revisions]` ne la demande pas. */
export interface RadarTargetRevision {
  readonly id: number;
  readonly operations: readonly RadarTargetRevisionOperation[];
  readonly discarded: readonly RadarTargetRevisionDiscarded[];
  readonly before: readonly RadarTargetRevisionBefore[];
  readonly signals_count: number;
  readonly reverted_at: string | null;
  readonly reverted_by_id: number | null;
  /** Avec `include=revertedBy` seulement. */
  readonly reverted_by?: { readonly id: number; readonly name: string } | null;
  readonly created_at: string;
}

export interface RadarTargetRevisionResponse {
  readonly data: RadarTargetRevision;
}
