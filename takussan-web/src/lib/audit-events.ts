/**
 * Les événements d'audit qui ont un libellé (`admin.audit.events.*`), et le libellé d'une entrée.
 *
 * TCK-601 — jusqu'ici le journal ne connaissait que les quatre événements de modèle, affichés tels
 * quels (`created`…) ; les événements métier (`agent_suspended`, `role_capabilities_changed`,
 * `personal_data_viewed`…) arrivaient en `snake_case` brut.
 *
 * P06.09 (TCK-2336) — l'écran affiche l'événement TRADUIT, et la description brute seulement pour
 * un événement sans clé : l'API écrit ses descriptions en français, en anglais ou en code
 * (`->log('Exported audit trail')`, `->log('role_assigned')`). La description reste dans l'export,
 * que l'API produit. Un événement absent de cette liste n'est jamais caché : il se lit par sa
 * description, ou à défaut par sa valeur d'API.
 */
export const KNOWN_AUDIT_EVENTS = [
  'created',
  'updated',
  'deleted',
  'exported',
  'agent_suspended',
  'agent_removed',
  'agent_reactivated',
  'role_capabilities_changed',
  'role_created',
  'role_assigned',
  'personal_data_viewed',
  'kyc_expired',
  'data_exported',
] as const;
export type KnownAuditEvent = (typeof KNOWN_AUDIT_EVENTS)[number];

export function isKnownAuditEvent(event: string | null): event is KnownAuditEvent {
  return event !== null && (KNOWN_AUDIT_EVENTS as readonly string[]).includes(event);
}

/**
 * Le libellé d'une entrée : l'événement traduit par `traduire` s'il a sa clé, sinon la description
 * brute, sinon la valeur d'API ; `null` quand l'entrée ne porte ni l'un ni l'autre, et l'appelant
 * choisit alors son repli.
 */
export function libelleEvenementAudit(
  entree: { readonly event: string | null; readonly description: string | null },
  traduire: (event: KnownAuditEvent) => string,
): string | null {
  if (isKnownAuditEvent(entree.event)) return traduire(entree.event);
  return entree.description || entree.event || null;
}

/* ───────────────────────── TCK-3077 — le journal d'audit en phrases ───────────────────────── */

/** TCK-3077 — les familles du journal, dans l'ordre des filtres (`App\Services\Audit\AuditFamilies`). */
export const FAMILLES_DU_JOURNAL = ['accounts', 'money', 'settings', 'account_consultation', 'moderation', 'radar', 'platform'] as const;
export type FamilleDuJournal = (typeof FAMILLES_DU_JOURNAL)[number];

/** Les clés stables d'objet que l'API rend (`ActivityLabels::SUBJECT_TYPES`), et `other` pour le reste. */
export type TypeDObjet =
  | 'user'
  | 'agency'
  | 'property'
  | 'lease'
  | 'payout_period'
  | 'platform_setting'
  | 'feature_flag'
  | 'maintenance_window'
  | 'privacy_request'
  | 'data_export'
  | 'other';

/**
 * TCK-3077 — une activité au contrat des noms, commun au journal d'audit (`GET admin/audit`) et aux « Dernières
 * actions de l'équipe » de l'accueil (`team_actions`) : l'auteur et l'objet NOMMÉS (jamais une classe PHP),
 * l'opérateur derrière une action faite en consultant un compte, l'avant → après tiré des propriétés expurgées.
 * L'accueil n'envoie pas `properties` ; il peut ne pas envoyer non plus les champs facultatifs.
 */
export interface ActiviteNommee {
  readonly id: number;
  readonly event: string | null;
  readonly log_name?: string | null;
  readonly family?: string | null;
  readonly at: string | null;
  readonly causer: { readonly id: number; readonly name: string | null } | null;
  readonly subject: { readonly type: string; readonly id: number; readonly label: string | null } | null;
  readonly impersonator?: { readonly id: number; readonly name: string | null } | null;
  readonly changes?: readonly { readonly field: string; readonly before: unknown; readonly after: unknown }[];
  readonly properties?: Record<string, unknown> | null;
}

/** La clé de traduction d'un événement : les points de l'API (`property.approved`) ne sont pas des clés next-intl. */
export function cleDEvenement(event: string): string {
  return event.replace(/\./g, '_');
}

/** Les événements dont `reason` est un code, les mots éventuels étant dans `note` (`LectureDeLAgence::MOTIF_EN_CODE`). */
const MOTIF_EN_CODE: ReadonlySet<string> = new Set(['payment_ignored', 'payment_unignored', 'booking_expired', 'maintenance.cancelled_property_deleted']);

/**
 * TCK-4028 — le motif que portent les propriétés d'une activité, pour le panneau de la console, qui les reçoit entières.
 * Le motif du geste d'abord, puis celui d'un refus de bien.
 */
export function motifDesProprietes(a: Pick<ActiviteNommee, 'event' | 'properties'>): { readonly reason: string | null; readonly reason_code: string | null } {
  const lire = (cle: string): string | null => {
    const valeur = a.properties?.[cle];
    return typeof valeur === 'string' && valeur.trim() !== '' ? valeur.trim() : null;
  };
  if (a.event !== null && MOTIF_EN_CODE.has(a.event)) return { reason: lire('note'), reason_code: lire('reason') };
  const duGeste = { reason: lire('reason'), reason_code: lire('reason_code') };
  return duGeste.reason ?? duGeste.reason_code ? duGeste : { reason: lire('rejection_reason'), reason_code: lire('rejection_reason_code') };
}

/**
 * « de » élidé devant une voyelle (« d’Awa Ndiaye », « d’octobre 2026 ») : la phrase de la maquette, mot pour mot.
 * Le `h` est laissé de côté : aspiré ou muet, un nom propre ne se devine pas.
 */
export function commenceParUneVoyelle(nom: string): boolean {
  return /^[aeiouâàäéèêëîïôöûùüœ]/i.test(nom.trim());
}
