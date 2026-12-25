import { apiRequest } from './api';
import type { User as CanonicalUser } from '@/types/user';
import type { Locale } from '@/i18n/config';
import { appelBff } from '@/lib/bff';
import { cheminApi } from '@/lib/chemin-api';

export type OAuthProvider = 'google' | 'facebook';

export type OAuthProviderAvailability = {
  provider: OAuthProvider;
  configured: boolean;
  missing: string[];
};

export type User = CanonicalUser;

export type AuthResponse = {
  token: string;
  user: User;
  /** TCK-589 — fin de validité du jeton (ISO 8601) : le cookie n'y survit pas. */
  expires_at?: string;
};

/**
 * TCK-069 — when the account has 2FA enabled, `login` returns a 200 with
 * `{ requires_2fa: true }` (no token) instead of `AuthResponse`. Callers
 * must re-post the credentials with `two_factor_code` or `recovery_code`.
 */
export type TwoFactorChallenge = {
  requires_2fa: true;
  message?: string;
};

export type LoginResponse = AuthResponse | TwoFactorChallenge;

export function isTwoFactorChallenge(
  res: LoginResponse,
): res is TwoFactorChallenge {
  return (res as TwoFactorChallenge).requires_2fa === true;
}

/**
 * TCK-2605/TCK-2606 — l'adresse et le mot de passe suffisent ; le nom est demandé après. Une
 * confirmation ENVOYÉE serait encore vérifiée par l'API : le formulaire n'en envoie plus.
 */
export type RegisterPayload = {
  email: string;
  password: string;
  /** TCK-537 (AC1) — la case des conditions et de la politique : exigée par l'API, qui en garde la preuve. */
  terms_accepted: boolean;
  first_name?: string;
  last_name?: string;
};

export type LoginPayload = {
  email: string;
  password: string;
  two_factor_code?: string;
  recovery_code?: string;
  device_name?: string;
};

export type UpdateProfilePayload = {
  /** TCK-623 — absents, les noms restent tels quels : seule la section qui les montre les envoie. */
  first_name?: string;
  last_name?: string;
  bio?: string;
  avatar?: File | null;
  avatar_remove?: boolean;
  /**
   * E.164-formatted phone (e.g. `+221770000000`). Pass `null` or empty
   * string to clear it. Omit the key entirely to leave the current value
   * untouched. TCK-137: changing the value resets `phone_verified_at`
   * server-side.
   */
  phone?: string | null;
  /**
   * TCK-632 — l'adresse à AJOUTER (compte ouvert par téléphone) ou à corriger tant qu'elle n'est
   * pas vérifiée. L'API envoie le lien de vérification ; elle refuse (403) de remplacer une
   * adresse vérifiée. Omise, l'adresse ne bouge pas.
   */
  email?: string;
  /**
   * TCK-589 p3-1 — la preuve qu'exige le remplacement d'un numéro VÉRIFIÉ : le mot de passe
   * actuel, ou le code reçu sur l'ancien numéro. Sans elle, l'API rend 403
   * `phone.change_requires_proof`.
   */
  current_password?: string;
  phone_change_code?: string;
};

export async function register(payload: RegisterPayload): Promise<AuthResponse & { message: string }> {
  return apiRequest('/api/auth/register', { method: 'POST', body: payload });
}

export async function login(payload: LoginPayload, locale?: Locale): Promise<LoginResponse> {
  return apiRequest('/api/auth/login', { method: 'POST', body: payload, locale });
}

export async function logout(token: string, signal?: AbortSignal): Promise<void> {
  return apiRequest('/api/auth/logout', { method: 'POST', token, signal });
}

/**
 * TCK-1217 (P79.02) — la borne du `getMe` de la mise en page racine. Elle est au-dessus de toute
 * page : tant qu'elle attend `/auth/me`, aucune page ne part. Au-delà, la page se rend en visiteur
 * anonyme, le repli qu'elle avait déjà sur une API en panne.
 */
export const DELAI_ME_RACINE_MS = 5_000;

export async function getMe(token: string, activeProfileId?: string, signal?: AbortSignal): Promise<User> {
  return apiRequest('/api/auth/me', { token, activeProfileId, signal });
}

export async function updateProfile(token: string, payload: UpdateProfilePayload): Promise<User> {
  const formData = new FormData();
  formData.append('_method', 'PUT');
  if (payload.first_name !== undefined) formData.append('first_name', payload.first_name);
  if (payload.last_name !== undefined) formData.append('last_name', payload.last_name);
  if (payload.bio !== undefined) formData.append('bio', payload.bio);
  if (payload.avatar) formData.append('avatar', payload.avatar);
  if (payload.avatar_remove) formData.append('avatar_remove', '1');
  if (payload.phone !== undefined) formData.append('phone', payload.phone ?? '');
  if (payload.email !== undefined) formData.append('email', payload.email);
  if (payload.current_password) formData.append('current_password', payload.current_password);
  if (payload.phone_change_code) formData.append('phone_change_code', payload.phone_change_code);

  return apiRequest('/api/auth/profile', {
    method: 'POST',
    body: formData,
    token,
    formData: true,
  });
}

export async function forgotPassword(email: string): Promise<{ message: string }> {
  return apiRequest('/api/auth/forgot-password', { method: 'POST', body: { email } });
}

export async function resetPassword(payload: {
  token: string;
  email: string;
  password: string;
  password_confirmation: string;
  /** TCK-781 — lien d'activation du gérant provisionné (jeton de 7 jours). */
  activation?: boolean;
}): Promise<{ message: string }> {
  return apiRequest('/api/auth/reset-password', { method: 'POST', body: payload });
}

export async function resendVerification(token: string): Promise<{ message: string }> {
  return apiRequest('/api/auth/email/resend', { method: 'POST', token });
}

/**
 * L'adresse du fournisseur, prête à être suivie. TCK-3351 (P277.03) — le navigateur garde d'abord l'empreinte du
 * `state` qu'elle porte : sans elle, son retour serait refusé, donc un échec ici empêche le départ.
 */
export async function oauthRedirect(
  provider: OAuthProvider,
): Promise<{ redirect_url: string }> {
  const res = await apiRequest<{ data: { redirect_url: string } }>(
    cheminApi`/api/auth/oauth/${provider}/redirect`,
  );
  await garderLeDepartOAuth(provider, res.data.redirect_url);
  return res.data;
}

/** `liaison` (P296.06, TCK-3602) : on part lier un compte depuis son profil ; le retour finit ce geste, sans ouvrir de session. */
export async function garderLeDepartOAuth(provider: OAuthProvider, adresse: string, liaison = false): Promise<void> {
  const state = new URL(adresse).searchParams.get('state');
  if (!state) throw new Error('oauth_state_missing');
  await appelBff<null>('/api/auth/oauth/depart', { method: 'POST', body: { provider, state, ...(liaison ? { liaison } : {}) } });
}

export async function oauthProviders(): Promise<OAuthProviderAvailability[]> {
  const res = await apiRequest<{ data: { providers: OAuthProviderAvailability[] } }>(
    '/api/auth/oauth/providers',
  );
  return res.data.providers;
}

/**
 * TCK-589, vérification adverse B2 — le rappel OAuth d'un compte à 2FA ne rend pas de jeton
 * mais un défi, court et à usage unique, que `oauthSecondFactor` solde avec le TOTP ou un code
 * de récupération.
 */
export type OAuthTwoFactorChallenge = {
  requires_2fa: true;
  challenge: string;
  message?: string;
};

export type OAuthCallbackResponse = AuthResponse | OAuthTwoFactorChallenge;

export function isOAuthTwoFactorChallenge(
  res: OAuthCallbackResponse,
): res is OAuthTwoFactorChallenge {
  return (res as OAuthTwoFactorChallenge).requires_2fa === true;
}

/** TCK-3351 — le retour d'un fournisseur que CE navigateur n'a pas demandé. */
export class RetourOAuthInconnu extends Error {}

/**
 * Compare le `state` du retour à l'empreinte gardée au départ, et l'efface. Un retour annulé, sans `state` à échanger,
 * passe aussi par ici, pour ne pas laisser l'empreinte derrière lui.
 */
export async function retourOAuthReconnu(provider: OAuthProvider, state: string): Promise<boolean> {
  const { reconnu } = await appelBff<{ reconnu: boolean }>('/api/auth/oauth/retour', {
    method: 'POST',
    body: { provider, state },
  });
  return reconnu;
}

/** Échange le `code` à l'API, seulement si ce navigateur a demandé ce `state` ; sinon {@link RetourOAuthInconnu}. */
export async function oauthCallback(
  provider: OAuthProvider,
  code: string,
  state: string,
): Promise<OAuthCallbackResponse> {
  if (!(await retourOAuthReconnu(provider, state))) throw new RetourOAuthInconnu();
  const res = await apiRequest<{ data: OAuthCallbackResponse }>(
    cheminApi`/api/auth/oauth/${provider}/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`,
  );
  return res.data;
}

export async function oauthSecondFactor(
  challenge: string,
  proof: { two_factor_code: string } | { recovery_code: string },
): Promise<AuthResponse> {
  const res = await apiRequest<{ data: AuthResponse }>('/api/auth/oauth/2fa', {
    method: 'POST',
    body: { challenge, ...proof },
  });
  return res.data;
}
