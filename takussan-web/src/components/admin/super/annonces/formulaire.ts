import type {
  Announcement,
  AnnouncementAudience,
  AnnouncementPayload,
  AnnouncementSegment,
  AnnouncementServerState,
  AnnouncementSeverity,
} from '@/types/super-admin';
import type { StatusTone } from '@/components/console';

/**
 * TCK-3055 — l'état du composeur d'annonces et ses dérivations PURES : l'annonce reçue → le formulaire, le formulaire →
 * ce que l'API reçoit. Éprouvées sans rendu (`__tests__/formulaire.test.ts`).
 */

/** TCK-292 — la donnée porte la CLÉ, le rendu la résout (`superAdmin.announcements.severities.*`). */
export const SEVERITES: readonly AnnouncementSeverity[] = ['info', 'success', 'warning', 'critical'];

/** L'état dérivé au serveur (TCK-3054) → le ton du DS (`StatusBadge`). */
export const TONS_DES_ETATS: Record<AnnouncementServerState, StatusTone> = {
  draft: 'neutral',
  scheduled: 'primary',
  live: 'success',
  ended: 'neutral',
  stopped: 'danger',
};

/**
 * Le public, dans l'ordre de la maquette (décision 8a) : les deux CRITÈRES (`segment.audiences`, TCK-3054 — ce ne sont
 * pas des rôles), puis les rôles. « Prestataires » et « Super-admins » viennent après les autres : l'API les atteint
 * aujourd'hui, les retirer aurait rétréci les publics possibles (exception du ticket).
 */
export const CRITERES: readonly AnnouncementAudience[] = ['tenants', 'clients'];
export const ROLES = ['owner', 'agent', 'agency_admin', 'service_provider', 'super_admin'] as const;

/** La fin proposée à une annonce neuve : début + 7 jours (modifiable, effaçable). */
export const DUREE_PROPOSEE_MS = 7 * 24 * 60 * 60 * 1000;

/** L'aide du texte : au plus 200 caractères (la borne dure reste celle de l'API, 4 000). */
export const TEXTE_CONSEILLE = 200;

export type FormState = {
  titleFr: string;
  titleEn: string;
  titleWo: string;
  bodyFr: string;
  bodyEn: string;
  bodyWo: string;
  severity: AnnouncementSeverity;
  audiences: AnnouncementAudience[];
  roles: string[];
  agencyIds: number[];
  rollout: string;
  /** `''` : « Dès la publication » — l'instant de l'envoi. */
  startsAt: string;
  endsAt: string;
  /** La fin est encore celle que le composeur a proposée : elle suit le début. */
  finProposee: boolean;
  isActive: boolean;
};

/**
 * ISO (UTC, ce que l'API rend) → la valeur d'un champ date-heure, qui est de l'heure LOCALE sans fuseau.
 *
 * `toISOString().slice(0, 16)` ne convient pas : `toPayload` relit la chaîne avec `new Date(...)`, qui l'interprète en
 * local — une annonce ré-enregistrée trois fois depuis Dakar aurait glissé de trois heures. Éprouvée sous un fuseau
 * simulé (la machine de développement et la CI sont à UTC+00).
 */
export function isoToLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const decale = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return decale.toISOString().slice(0, 16);
}

/** Les champs de locale, dans l'ordre de l'écran. FR et EN requis ; WO facultatif (décision 7a, wolof en pause). */
export const LOCALE_FIELDS = [
  { locale: 'fr', titleKey: 'titleFr', bodyKey: 'bodyFr', obligatoire: true },
  { locale: 'en', titleKey: 'titleEn', bodyKey: 'bodyEn', obligatoire: true },
  { locale: 'wo', titleKey: 'titleWo', bodyKey: 'bodyWo', obligatoire: false },
] as const;

/** Les champs requis restés vides : désignés, au lieu d'un refus global de l'API. */
export function champsDeLocaleVides(form: FormState): string[] {
  return LOCALE_FIELDS.filter(({ obligatoire }) => obligatoire).flatMap(({ titleKey, bodyKey }) => (
    [titleKey, bodyKey].filter((cle) => form[cle].trim() === '')
  ));
}

/** La fin proposée pour un début donné (`''` = maintenant). */
export function finProposeePour(startsAt: string, maintenant: Date = new Date()): string {
  const debut = startsAt ? new Date(startsAt) : maintenant;
  return isoToLocalInput(new Date(debut.getTime() + DUREE_PROPOSEE_MS).toISOString());
}

/** Une annonce neuve : BROUILLON, début « dès la publication », fin proposée à 7 jours. */
export function emptyForm(maintenant: Date = new Date()): FormState {
  return {
    titleFr: '',
    titleEn: '',
    titleWo: '',
    bodyFr: '',
    bodyEn: '',
    bodyWo: '',
    severity: 'info',
    audiences: [],
    roles: [],
    agencyIds: [],
    rollout: '',
    startsAt: '',
    endsAt: finProposeePour('', maintenant),
    finProposee: true,
    isActive: false,
  };
}

/**
 * L'annonce reçue → le formulaire. Le ciblage est recopié TEL QUEL — y compris les agences qu'aucune page chargée ne
 * nomme, et les critères (`audiences`) : une édition qui n'y touche pas le réémet à l'identique, jamais élargi.
 */
export function toForm(announcement: Announcement): FormState {
  const segment = announcement.segment ?? {};
  return {
    titleFr: announcement.title?.fr ?? '',
    titleEn: announcement.title?.en ?? '',
    titleWo: announcement.title?.wo ?? '',
    bodyFr: announcement.body?.fr ?? '',
    bodyEn: announcement.body?.en ?? '',
    bodyWo: announcement.body?.wo ?? '',
    severity: announcement.severity,
    audiences: [...(segment.audiences ?? [])],
    roles: [...(segment.roles ?? [])],
    agencyIds: [...(segment.agency_ids ?? [])],
    rollout: segment.rollout_percentage === undefined || segment.rollout_percentage === null
      ? ''
      : String(segment.rollout_percentage),
    startsAt: isoToLocalInput(announcement.starts_at),
    endsAt: isoToLocalInput(announcement.ends_at),
    finProposee: false,
    isActive: announcement.is_active,
  };
}

/** « Dupliquer » : le message et le public d'une annonce, en BROUILLON neuf, sans dates. */
export function dupliquer(announcement: Announcement): FormState {
  return { ...toForm(announcement), startsAt: '', endsAt: '', finProposee: false, isActive: false };
}

/** La part progressive saisie, ou `undefined` (tout le public). `0` reste `0` : 0 %, pas « tout le monde ». */
export function partDe(form: FormState): number | undefined {
  if (form.rollout.trim() === '') return undefined;
  const part = Number(form.rollout);
  return Number.isFinite(part) ? part : undefined;
}

/**
 * Le segment ne porte QUE les restrictions posées ; `{}` quand rien n'est ciblé (TCK-366 : un `{"roles":[]}` n'atteignait
 * plus personne). Le même segment part à l'audience et à l'enregistrement : le public dit est le public servi.
 */
export function segmentDe(form: FormState): AnnouncementSegment {
  const roles = form.roles.map((role) => role.trim()).filter(Boolean);
  const agencyIds = form.agencyIds.filter((id) => Number.isFinite(id) && id > 0);
  const part = partDe(form);
  const segment: AnnouncementSegment = {};
  if (form.audiences.length > 0) segment.audiences = [...form.audiences];
  if (roles.length > 0) segment.roles = roles;
  if (agencyIds.length > 0) segment.agency_ids = agencyIds;
  if (part !== undefined) segment.rollout_percentage = part;
  return segment;
}

/** Le début saisi (heure locale) → l'instant ; `''` → maintenant. */
export function instantDuDebut(form: FormState, maintenant: Date = new Date()): Date {
  return form.startsAt ? new Date(form.startsAt) : maintenant;
}

/** Le début est-il à venir ? (« Programmer » au lieu de « Publier maintenant… ») */
export function debutAVenir(form: FormState, maintenant: Date = new Date()): boolean {
  return form.startsAt !== '' && instantDuDebut(form, maintenant).getTime() > maintenant.getTime();
}

/**
 * Le formulaire → le corps de l'API. ⚠ `segment` est TOUJOURS présent (`{}` retire un ciblage : `update()` n'écrit que
 * les clés reçues). Le wolof vide n'est PAS envoyé : l'API le tient pour facultatif et rend le français à sa place.
 */
export function toPayload(form: FormState, maintenant: Date = new Date()): AnnouncementPayload {
  const titleWo = form.titleWo.trim();
  const bodyWo = form.bodyWo.trim();
  return {
    title: { fr: form.titleFr, en: form.titleEn, ...(titleWo ? { wo: form.titleWo } : {}) },
    body: { fr: form.bodyFr, en: form.bodyEn, ...(bodyWo ? { wo: form.bodyWo } : {}) },
    severity: form.severity,
    segment: segmentDe(form),
    starts_at: instantDuDebut(form, maintenant).toISOString(),
    ends_at: form.endsAt ? new Date(form.endsAt).toISOString() : null,
    is_active: form.isActive,
  };
}
