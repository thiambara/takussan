/**
 * TCK-600 (ADR-0055) — la session d'impersonation, côté front.
 *
 * Le JETON ne quitte jamais le serveur du front : le route handler `POST /api/impersonation/start`
 * le range dans le cookie httpOnly {@link IMPERSONATION_COOKIE}, et le navigateur n'en reçoit
 * aucune copie — ni corps JSON, ni `localStorage`, ni `sessionStorage` (l'ancienne session vivait
 * en clair dans `localStorage`, lisible par tout script de la page).
 *
 * Le navigateur sait seulement QU'UNE session est ouverte, par le témoin
 * {@link IMPERSONATION_MARKER_COOKIE} (`1`, sans secret) : c'est ce qui fait passer `apiRequest`
 * par le relais same-origin {@link IMPERSONATION_RELAY}, qui ajoute le jeton côté serveur.
 */

export const IMPERSONATION_COOKIE = 'impersonation_token';
export const IMPERSONATION_MARKER_COOKIE = 'impersonation_active';
export const IMPERSONATION_RELAY = '/api/impersonation/proxy';
/** TCK-3345 — le détour d'une page demandée avec le témoin mais sans le jeton (`reprise/route.ts`). */
export const IMPERSONATION_REPRISE = '/api/impersonation/reprise';

/** Ce que le navigateur reçoit au démarrage — sans jeton. */
export type ImpersonationDemarree = {
  session_id: number;
  expires_at: string;
  target: { id: number; name: string | null };
};

/** `GET /api/impersonation/current` : ce que la bannière affiche. */
export type ImpersonationCourante = {
  session_id: number;
  impersonator: { id: number | null; name: string | null };
  target: { id: number | null; name: string | null };
  expires_at: string;
  /** Secondes restantes au moment de la réponse, comptées par le serveur. */
  remaining_seconds: number;
  read_only: true;
};

/** Le témoin est-il posé ? Toujours `false` hors navigateur. */
export function relaisImpersonationActif(): boolean {
  if (typeof document === 'undefined') return false;
  return document.cookie
    .split(';')
    .some((morceau) => morceau.trim().startsWith(`${IMPERSONATION_MARKER_COOKIE}=`));
}

/**
 * TCK-3176 (P254.04, ADR-0055, amendement du 2026-12-23) — cet appel du navigateur passe-t-il par le
 * relais ? Pendant une session, oui, **même quand la page tient un jeton** : un onglet chargé avant la
 * session garde celui de l'opérateur en mémoire, et lirait ou écrirait en son nom sous la bannière
 * « lecture seule ». Seule la console (`/super-admin`) garde le jeton de l'opérateur : c'est son espace.
 */
export function passeParLeRelais(jeton: string | null | undefined): boolean {
  if (!relaisImpersonationActif()) return false;
  return !jeton || !/^\/super-admin(\/|$)/.test(window.location.pathname);
}

/** Le chemin du relais pour un chemin d'API (`/api/…`), ou `null` s'il n'en est pas un. */
export function cheminParLeRelais(path: string): string | null {
  if (!path.startsWith('/api/')) return null;
  return `${IMPERSONATION_RELAY}/${path.slice('/api/'.length)}`;
}

/**
 * Les deux chemins de la console que le proxy générique ne relaie JAMAIS (ADR-0055 §6) : le jeton
 * de démarrage n'atteindrait la page que par lui. Seuls les route handlers dédiés démarrent et
 * terminent.
 */
export function cheminReserveAuxRouteHandlers(path: string): boolean {
  const propre = path.replace(/^\/+|\/+$/g, '');
  return /^users\/[^/]+\/impersonate$/.test(propre) || propre === 'impersonate/stop';
}

type MagasinDeCookies = { get(name: string): { value: string } | undefined };

/**
 * TCK-3345 (P277.01) — une session est-elle ouverte, vue du serveur ? Le TÉMOIN suffit : le jeton est en
 * `SameSite=Strict`, une navigation partie d'un autre site ne le porte pas. Conclure de son absence « pas de session »
 * servait le compte de l'opérateur sous la bannière au nom de la cible.
 */
export function enImpersonation(magasin: MagasinDeCookies): boolean {
  return Boolean(magasin.get(IMPERSONATION_COOKIE)?.value || magasin.get(IMPERSONATION_MARKER_COOKIE)?.value);
}

/** TCK-3345 — une session ouverte dont le jeton n'est pas arrivé : ni la cible ni l'opérateur ne peuvent être servis. */
export function sessionSansJeton(magasin: MagasinDeCookies): boolean {
  return enImpersonation(magasin) && !magasin.get(IMPERSONATION_COOKIE)?.value;
}

/**
 * TCK-600 (ADR-0055 §6) — le jeton d'un route handler de l'ESPACE APPLICATIF : celui de la
 * session d'impersonation s'il y en a une, sinon celui de l'utilisateur. Sans cela, un relais de
 * l'espace applicatif lirait — et ÉCRIRAIT — avec le jeton de l'opérateur pendant que la bannière
 * annonce la lecture seule. Les relais de la console lisent `auth_token`, eux, directement.
 *
 * TCK-3345 — session ouverte mais jeton absent : `undefined`, jamais le jeton de l'opérateur.
 */
export function jetonEspaceApplicatif(magasin: MagasinDeCookies): string | undefined {
  return magasin.get(enImpersonation(magasin) ? IMPERSONATION_COOKIE : 'auth_token')?.value;
}

/** Invariant 11 : pendant une session, le profil actif de l'opérateur n'est jamais transmis. */
export function profilActifEspaceApplicatif(magasin: MagasinDeCookies): string | undefined {
  if (enImpersonation(magasin)) return undefined;
  return magasin.get('active_profile_id')?.value;
}
