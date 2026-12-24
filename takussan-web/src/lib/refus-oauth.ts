import { ApiError } from '@/lib/api';

/**
 * P296.02 (TCK-3508) — les refus de l'API dont le retour de Google ou de Facebook dit la cause : compte bloqué, fenêtre
 * de maintenance, débit dépassé. Tout autre refus garde le message commun.
 *
 * Liste FERMÉE : le code voyage dans l'URL (`/auth/login?error=…`, `/publish?reprise=…`), que n'importe qui peut écrire.
 * Un code inconnu n'affiche rien, et l'URL ne porte jamais le texte.
 */
export const REFUS_OAUTH = ['oauth_blocked', 'oauth_maintenance', 'oauth_throttled'] as const;
export type RefusOAuth = (typeof REFUS_OAUTH)[number];

export function refusOAuthDe(erreur: unknown): RefusOAuth | null {
  if (!(erreur instanceof ApiError)) return null;
  if (erreur.status === 403 && erreur.codeMetier === 'account_blocked') return 'oauth_blocked';
  if (erreur.status === 503 && erreur.codeMetier === 'maintenance.in_progress') return 'oauth_maintenance';
  return erreur.status === 429 ? 'oauth_throttled' : null;
}

/** Le code lu dans une URL : l'un de la liste, ou rien. */
export function refusOAuthLu(valeur: string | null): RefusOAuth | null {
  return REFUS_OAUTH.find((code) => code === valeur) ?? null;
}
