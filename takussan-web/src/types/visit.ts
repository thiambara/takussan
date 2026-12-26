import type { AgencySuspension } from '@/types/agency-suspension';
import type { CompteRendu } from '@/lib/visites/compte-rendu';

export type VisitType = 'in_person' | 'virtual' | 'self_guided' | 'hybrid';

export type VisitStatus =
  | 'scheduled'
  | 'confirmed'
  | 'completed'
  | 'cancelled'
  | 'no_show';

/**
 * TCK-2502 — la tranche de la journée demandée à la place d'une heure (`VisitWindow` de l'API) :
 * l'agent fixe l'heure en confirmant. Début à Dakar : 09:00, 14:00, 17:00 — jamais une heure promise.
 */
export type VisitWindow = 'morning' | 'afternoon' | 'evening';

/**
 * TCK-2503 — SOIT une heure (`scheduled_at`, sur la grille de Dakar), SOIT un jour et une tranche :
 * l'API refuse les deux ensemble (422).
 */
export type VisitRequestWhen =
  | { scheduled_at: string; date?: never; preferred_window?: never }
  | { date: string; preferred_window: VisitWindow; scheduled_at?: never };

export type VisitRequestPayload = VisitRequestWhen & VisitRequestDetails;

export interface VisitRequestDetails {
  type: VisitType;
  duration_minutes?: number;
  visitor_name?: string;
  visitor_email?: string;
  visitor_phone?: string;
  notes?: string;
  /** TCK-590 — la source d'arrivée retenue pour la session (`lib/attribution.ts`). */
  source?: string;
  medium?: string;
}

/**
 * TCK-075 — Server-side PropertyVisit shape returned by
 * `/api/property-visits`. Sparse fieldsets mean most columns are
 * optional in the wire format.
 */
export interface PropertyVisit {
  id: number;
  property_id: number;
  visitor_id?: number | null;
  customer_id?: number | null;
  agent_id?: number | null;
  visitor_name?: string | null;
  visitor_phone?: string | null;
  visitor_email?: string | null;
  type?: VisitType | null;
  status?: VisitStatus | null;
  scheduled_at?: string | null;
  /** TCK-2502 — non nul : `scheduled_at` n'est que le début de la tranche, l'heure reste à fixer. */
  preferred_window?: VisitWindow | null;
  completed_at?: string | null;
  cancelled_at?: string | null;
  cancellation_reason?: string | null;
  /** TCK-2871 / TCK-2883 — qui a annulé (« Annulée par vous ») ; `null` avant la colonne, ou non annulée. */
  cancelled_by?: 'visitor' | 'agency' | null;
  duration_minutes?: number | null;
  feedback?: string | null;
  rating?: number | null;
  notes?: string | null;
  metadata?: Record<string, unknown> | null;
  property?: {
    id: number;
    title?: string | null;
    slug?: string | null;
    /** TCK-2585 — la photo du bien, par le chemin des URL publiques (filigrane respecté). */
    cover_url?: string | null;
    /** TCK-2871 / TCK-2883 — le QUARTIER, servi à tout lecteur dès la demande (la rue reste sous `address`). */
    neighborhood?: string | null;
    /** TCK-2883 — l'agence du bien (`GET /api/agencies/{agency}/response-time`) ; `null` sans agence. */
    agency_id?: number | null;
    /**
     * TCK-2585 — l'adresse : au personnel et au propriétaire toujours, au visiteur une fois la visite
     * confirmée. Clé ABSENTE sinon.
     */
    address?: {
      line: string | null;
      neighborhood: string | null;
      city: string | null;
      latitude: number | null;
      longitude: number | null;
    } | null;
  } | null;
  /** TCK-3781 — `false` : la page publique du bien rend 404, la fiche ne la lie pas. Détail seulement ; absent, rien ne change. */
  readonly property_has_public_page?: boolean;
  /** TCK-3855 — bien vendu ou archivé : le visiteur ne reporte plus sa visite, il l'annule. Détail seulement. */
  readonly property_no_longer_available?: boolean;
  visitor?: {
    id: number;
    first_name?: string | null;
    last_name?: string | null;
    email?: string | null;
    phone?: string | null;
  } | null;
  agent?: {
    id: number;
    first_name?: string;
    last_name?: string;
    /**
     * TCK-2587 (lot C) — le contact de l'agent, au SEUL demandeur d'une visite confirmée à venir ;
     * clés absentes ailleurs. `phone` à `null` : aucun numéro servi, pas de geste.
     */
    phone?: string | null;
    phone_whatsapp?: boolean;
    agency_name?: string | null;
  } | null;
  customer?: {
    id: number;
    user_id?: number | null;
    first_name?: string | null;
    last_name?: string | null;
    email?: string | null;
    phone?: string | null;
  } | null;
  created_at?: string | null;
  /**
   * P152.04 — rendu sur la seule visite de la route : `manage` dit si l'utilisateur courant gère la
   * visite au nom de ceux qui gèrent le bien (`PropertyVisitPolicy::gere`) — qui la fiche sert, jamais
   * un geste (TCK-3005 : chaque geste a sa clé). Absent, rien n'est offert.
   */
  /** TCK-3617 — l'agence du bien est suspendue, dit au visiteur. Détail seulement. */
  readonly agency_suspension?: AgencySuspension | null;
  /**
   * `feedback_customer` (TCK-2581, AC6 ; API 627ecd6e6) : le lecteur est le DEMANDEUR de la visite (le
   * visiteur, ou le client de la fiche) — celui dont l'API accepte l'avis visiteur et un autre créneau.
   * Il ne reçoit ni `customer` ni `visitor` (fiche masquée, TCK-2585) : sans ce drapeau, le front ne
   * peut pas le reconnaître. Détail seulement, comme `manage`.
   *
   * TCK-3135 — une liste n'en sert que `cancel` et `propose`, quand `fields[property_visits]` nomme `abilities`.
   */
  abilities?: {
    readonly manage?: boolean;
    readonly feedback_customer?: boolean;
    /**
     * TCK-2716 — « Créer sa fiche » : vrai exactement quand `POST /api/customers` avec
     * `property_visit_id` réussirait pour ce lecteur (personnel actif de l'agence du bien, sous son
     * espace, visite sans fiche). Le préremplissage et le geste ne s'allument que sur lui.
     */
    readonly create_customer?: boolean;
    /**
     * TCK-2849 / TCK-2869 (ADR-0112) — « Confirmer » et « Autre créneau » : `manage`, ou le bailleur
     * d'un bien d'agence quand l'agence lui confie ses visites (`PropertyVisitPolicy::peutConfirmer`).
     */
    readonly confirm?: boolean;
    /**
     * TCK-3005 (ADR-0139) — une clé par geste, « possible maintenant pour ce lecteur » : policy ET état
     * (`GestesDeLaVisite::peut*`). La fiche les lit par `gestesDeLaVisite` (`components/visits/fiche/gestes.ts`)
     * et n'en recalcule rien. `no_show` ne dit pas l'heure : la fiche grise « Absent » jusqu'à elle.
     */
    readonly complete?: boolean;
    readonly no_show?: boolean;
    readonly cancel?: boolean;
    /** Déplacer l'heure au nom de l'agence (`PATCH`). */
    readonly reschedule?: boolean;
    /** Prendre en charge une visite sans agent. */
    readonly claim?: boolean;
    /** Attribuer à un collègue (`crm.assign` dans l'agence du bien). */
    readonly assign?: boolean;
    /** Le demandeur propose un autre créneau (`POST …/reschedule`). */
    readonly propose?: boolean;
  };
  /**
   * TCK-2849 / TCK-2869 — la même capacité que `abilities.confirm`, servie AUSSI en liste quand
   * `fields[property_visits]` la nomme (l'accueil du bailleur). Absente : rien n'est offert.
   */
  can_confirm?: boolean;
  /**
   * TCK-2578 / TCK-2581 (ADR-0101) — le compte rendu de l'agence. Clé ABSENTE hors du personnel de
   * l'agence du bien (visiteur, client, bailleur) : sa présence est la garde (`compteRenduLisible`).
   * `null` : lisible, pas encore écrit.
   */
  report?: CompteRendu | null;
  /**
   * TCK-4040 — la relance encore ouverte née de cette visite, au lecteur du compte rendu, au détail seulement ; `null` :
   * aucune. `due_at` nul : elle existe, et ce lecteur ne lit pas la tâche.
   */
  readonly follow_up_task?: { readonly due_at: string | null } | null;
  /**
   * TCK-2585 — la carte du visiteur, pour le personnel de l'agence du bien (et le propriétaire d'un
   * bien sans agence) ; `null` pour tout autre lecteur. `visits_on_property` compte celle-ci.
   *
   * TCK-2717 — servie aussi, RÉDUITE, au propriétaire d'un bien d'agence qui n'en est pas personnel,
   * sur une visite sans fiche : le nom et le numéro de `visitor_*`, jamais `kind: 'customer'`, et
   * `visits_on_property` nul (il relierait des visites que ce lecteur ne voit pas comme une même
   * personne). La carte n'ouvre pas « Créer sa fiche » : `abilities.create_customer` seul (TCK-2716).
   */
  visitor_display?: {
    readonly name: string | null;
    readonly phone: string | null;
    readonly kind: 'customer' | 'account' | 'anonymous';
    readonly visits_on_property: number | null;
  } | null;
}

export interface VisitFeedbackPayload {
  role: 'customer' | 'agent';
  rating?: number;
  comment?: string;
}

export interface BookingRequestPayload {
  start_date: string;
  end_date: string;
  /** TCK-2892 — un séjour seulement : l'API refuse le nombre sur une candidature (422). */
  guests?: number;
  message?: string;
  /** TCK-2874 (ADR-0110 § 6) — l'indice du lien d'invitation, sans droit. */
  via?: 'invitation';
}

/**
 * TCK-176 — purchase-offer payload for a `sale` property. Posts to the
 * same endpoint (`/api/public/properties/{slug}/booking-request`) but
 * never sends `start_date` / `end_date` / `guests`.
 */
export interface OfferRequestPayload {
  offer_amount: number;
  offer_expires_at: string;
  terms_accepted: true;
  message?: string;
  /** TCK-2874 (ADR-0110 § 6) — l'indice du lien d'invitation, sans droit. */
  via?: 'invitation';
}

export interface ReportPayload {
  /** Un code : celui d'une annonce (`ReportPublicPropertyRequest`) ou d'un avis (`ReviewReportReason`). */
  reason: string;
  details?: string;
  /** Pot de miel : vide pour un humain (TCK-597). */
  company?: string;
}
