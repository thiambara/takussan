import { ApiError } from '@/lib/api';

/**
 * TCK-2814 — ce qu'une lecture en erreur dit à la personne, et si « Réessayer » a un sens.
 *
 *  · `refus` (403) : l'objet relève d'un autre espace, ou d'un droit absent ;
 *  · `introuvable` (404) : l'objet n'existe pas, ou plus ;
 *  · `session` (401, TCK-3212) : la session est fermée ; seule une nouvelle connexion répare (`SessionExpiree`) ;
 *  · `panne` : tout le reste — 5xx, réseau, délai, erreur qui n'est pas une `ApiError`.
 *
 * Seule une panne se répare en réessayant. `QueryBoundary` (TCK-2751), `DataState`, `ErreurDeLecture` et
 * les fiches du bail, du document (TCK-2807), de la visite et de la réservation (TCK-3168) en jugent tous ici.
 */
export type NatureDeLErreur = 'panne' | 'refus' | 'introuvable' | 'session';

export function natureDeLErreur(erreur: unknown): NatureDeLErreur {
  if (erreur instanceof ApiError) {
    if (erreur.status === 401) return 'session';
    if (erreur.status === 403) return 'refus';
    if (erreur.status === 404) return 'introuvable';
  }
  return 'panne';
}

/** Ce qu'une lecture React Query dit d'elle-même ; `data` est la dernière réponse, gardée à côté de l'erreur. */
export interface LectureEnErreur {
  readonly isError: boolean;
  readonly error: unknown;
  readonly data: unknown;
}

/**
 * P262.02, P262.03 (TCK-3160) — l'erreur prend-elle la place de ce que l'écran montre ? Une panne, non, tant
 * qu'une réponse est déjà là : la fiche porte la saisie en cours, et la remplacer la perdrait. Un refus ou une
 * absence, oui : la personne ne lit plus cet objet. Une session fermée n'en dit rien : l'écran entier la dit
 * (`SessionOuverte`), pas chaque fiche. Un premier chargement en échec n'a rien à garder.
 *
 * Toute fiche en juge ici : `isError || !data` efface la saisie à la première relecture en panne.
 */
export function erreurRemplaceLEcran({ isError, error, data }: LectureEnErreur): boolean {
  return isError && (data === undefined || data === null || ['refus', 'introuvable'].includes(natureDeLErreur(error)));
}

/**
 * P269 (TCK-3265) — la lecture a échoué et n'a jamais rien rendu : l'écran ne sait pas. Il ne peut dire ni « aucun »,
 * ni zéro, ni « libre ». Une relecture en échec garde la dernière réponse, qui reste affichable.
 */
export function lectureManquante({ isError, data }: Partial<LectureEnErreur>): boolean {
  return isError === true && (data === undefined || data === null);
}

/**
 * L'erreur à montrer quand un bloc lit plusieurs requêtes à la fois (les documents d'un bail : déposés
 * ET générés). Une panne l'emporte : si l'une des lectures peut se réparer en réessayant, la reprise
 * est proposée — elle relit tout. Une session fermée passe avant : aucune reprise n'aboutirait. Sinon, la première erreur. `null` si aucune lecture n'a échoué.
 */
export function erreurAMontrer(...erreurs: readonly unknown[]): unknown {
  const presentes = erreurs.filter((e) => e !== null && e !== undefined);
  const dabord = (nature: NatureDeLErreur) => presentes.find((e) => natureDeLErreur(e) === nature);
  return dabord('session') ?? dabord('panne') ?? presentes[0] ?? null;
}

/**
 * TCK-3037 (ADR-0142 § 2) — les codes par lesquels l'API refuse un geste de la console à un NIVEAU : la route ne
 * déclare aucun geste et l'opérateur n'est pas `super_admin` (`EnsureSuperAdmin`), ou elle en déclare un qu'il ne
 * porte pas (`EnsurePlatformAbility`). Relevé du 2026-12-03. Les autres 403 de `/api/admin` n'en sont pas : le
 * second facteur (`two_factor_required`, `two_factor_step_up_required`) se résout sur place
 * (`GardeDoubleFacteur`), et `platform.target_is_operator` refuse une CIBLE, pas un niveau.
 */
export const CODES_DE_REFUS_DE_NIVEAU = ['auth.super_admin_required', 'platform.ability_missing'] as const;

/**
 * Ce qu'une lecture de la console en erreur rend à l'opérateur :
 *
 *  · `reservee` — un refus de niveau ({@link CODES_DE_REFUS_DE_NIVEAU}) : l'état « Réservé », jamais le message ;
 *  · `introuvable` — un 404 : l'objet n'existe pas, ou plus ;
 *  · `indisponible` — tout le reste, autres 403 compris : « momentanément indisponible », et « Réessayer ».
 */
export type NatureDeLErreurDeConsole = 'reservee' | 'introuvable' | 'indisponible';

export function natureDeLErreurDeConsole(erreur: unknown): NatureDeLErreurDeConsole {
  if (erreur instanceof ApiError) {
    if (erreur.status === 403 && (CODES_DE_REFUS_DE_NIVEAU as readonly (string | undefined)[]).includes(erreur.codeMetier)) {
      return 'reservee';
    }
    if (erreur.status === 404) return 'introuvable';
  }
  return 'indisponible';
}
