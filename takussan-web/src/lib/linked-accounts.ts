import { apiRequest } from '@/lib/api';
import type { OAuthProvider } from '@/lib/auth';
import { cheminApi } from '@/lib/chemin-api';
import { codeApercu } from '@/lib/otp-preview';

/**
 * P296.06 (TCK-3602, ADR-0033) — les comptes Google et Facebook liés au compte. Appelé par les actions serveur de
 * `src/app/actions/linked-accounts.ts`, qui lisent le jeton.
 */
export interface CompteLie {
  readonly provider: OAuthProvider;
  readonly configured: boolean;
  readonly linked: boolean;
  /** Faux sur la dernière voie d'entrée : l'API refuserait de la détacher. */
  readonly removable: boolean;
}

export interface ComptesLies {
  readonly accounts: readonly CompteLie[];
  /** La preuve que l'API attend ; `null` quand aucun code ne peut être reçu. */
  readonly proof: 'password' | 'code' | null;
  readonly two_factor_required: boolean;
}

export interface PreuveDeLiaison {
  readonly current_password?: string;
  readonly code?: string;
  readonly two_factor_code?: string;
}

const URL = '/api/auth/me/linked-accounts';

export async function comptesLies(token: string): Promise<ComptesLies> {
  return (await apiRequest<{ data: ComptesLies }>(URL, { token })).data;
}

export async function envoyerLeCodeDeLiaison(token: string): Promise<{ codeApercu: string | null }> {
  return { codeApercu: codeApercu(await apiRequest(`${URL}/code`, { method: 'POST', token })) };
}

export async function partirLier(token: string, provider: OAuthProvider, preuve: PreuveDeLiaison): Promise<{ redirect_url: string }> {
  return (await apiRequest<{ data: { redirect_url: string } }>(cheminApi`/api/auth/me/linked-accounts/${provider}/redirect`, { method: 'POST', token, body: preuve })).data;
}

export async function finirDeLier(token: string, provider: OAuthProvider, code: string, state: string): Promise<void> {
  await apiRequest(cheminApi`/api/auth/me/linked-accounts/${provider}`, { method: 'POST', token, body: { code, state } });
}

export async function detacherLeCompte(token: string, provider: OAuthProvider, preuve: PreuveDeLiaison): Promise<void> {
  await apiRequest(cheminApi`/api/auth/me/linked-accounts/${provider}`, { method: 'DELETE', token, body: preuve });
}
