/**
 * TCK-080 — Backend client for the RGPD self-service deletion endpoints.
 * Server-action wrappers live in `src/app/actions/account-deletion.ts`.
 */

import { apiRequest } from './api';
import { codeApercu } from '@/lib/otp-preview';

export type AccountDeletionRequest = {
  id: number;
  requested_at: string | null;
  scheduled_for: string | null;
  /** TCK-3908 (P334.04) — qui l'a décidée : la personne, ou la plateforme par la console. */
  origin?: 'user' | 'platform';
  reason?: string | null;
  reason_code?: string | null;
  days_remaining: number;
  executed_at?: string | null;
};

/** P318.05 (TCK-3680) — une agence active que l'effacement du compte fermerait. */
export type AgenceQuiFerme = {
  id: number;
  name: string;
  kind: 'standard' | 'individual' | null;
};

/** P352.06 — une somme encore due au titulaire du compte : annoncée, jamais retenue, sans dire qui doit. */
export type SommeDueAuCompte = {
  kind: 'duplicate' | 'deposit';
  context: 'lease' | 'booking' | 'invoice';
  reference: string | null;
  amount: number;
  currency: string;
};

export type AccountDeletionObligation = {
  // TCK-2015 (P175.03) — `payout` : un reversement en cours ; `payout_due` : une agence qui doit encore un reversement (`id` = l'agence).
  // TCK-2166 (P204.02) — `agency_admin_succession` : une agence dont le compte est le seul administrateur (`id` = l'agence).
  // TCK-3728 (P318.02) — ce que l'agence qui fermerait doit à un tiers : `third_party_payout_due` (`id` = ce tiers), `third_party_payout` (`id` = le reversement).
  type:
    | 'lease'
    | 'lease_payment'
    | 'invoice'
    | 'booking'
    | 'payout'
    | 'payout_due'
    | 'third_party_payout_due'
    | 'third_party_payout'
    // P352.05 — une somme payée deux fois à l'agence qui fermerait, pas encore rendue (`id` = la pièce).
    | 'duplicate_refund_due'
    | 'agency_admin_succession';
  id: number;
  reference: string | null;
  label: string;
};

/** P339.01 (TCK-4007) — ce que l'API dit des obligations avant la preuve : leurs natures, et rien d'autre. */
export const NATURES_D_OBLIGATION = ['lease', 'payment', 'booking', 'payout'] as const;
export type NatureDObligation = (typeof NATURES_D_OBLIGATION)[number];

/**
 * TCK-272 — deux modes de step-up mutuellement exclusifs, et c'est le
 * SERVEUR qui tranche : `password` pour les comptes qui en ont un,
 * `step_up_code` (6 chiffres reçus par e-mail) pour ceux dont le hash
 * stocké est une valeur machine. Envoyer le mauvais champ produit un 422
 * qui oriente vers l'autre voie — pas un « Mot de passe incorrect. ».
 */
export type RequestAccountDeletionPayload = {
  password?: string;
  step_up_code?: string;
  reason?: string;
  reason_code?: 'service_completed' | 'quality_issue' | 'privacy' | 'other';
  two_factor_code?: string;
  recovery_code?: string;
};

export async function getAccountDeletionRequest(
  token: string,
): Promise<AccountDeletionRequest | null> {
  const res = await apiRequest<{ data: AccountDeletionRequest | null }>(
    '/api/auth/me/deletion-request',
    { token },
  );
  return res.data;
}

export async function getAgencesQuiFerment(token: string): Promise<AgenceQuiFerme[]> {
  const res = await apiRequest<{ data: AgenceQuiFerme[] }>(
    '/api/auth/me/deletion-request/closing-agencies',
    { token },
  );
  return res.data;
}

export async function getSommesDuesAuCompte(token: string): Promise<SommeDueAuCompte[]> {
  const res = await apiRequest<{ data: SommeDueAuCompte[] }>('/api/auth/me/deletion-request/sums-due', { token });
  return res.data;
}

export async function requestAccountDeletion(
  token: string,
  payload: RequestAccountDeletionPayload,
): Promise<AccountDeletionRequest> {
  const res = await apiRequest<{ data: AccountDeletionRequest }>(
    '/api/auth/me/deletion-request',
    { method: 'POST', token, body: payload },
  );
  return res.data;
}

/** P339.07 (TCK-4013) — par où part le code de confirmation : son canal, et sa destination masquée par l'API. */
export type VoieDuCode = { readonly channel: 'mail' | 'sms'; readonly destination: string };

/** La voie d'un code, ou `null` : aucun n'arriverait, ou l'API en rend une que cet écran ne connaît pas. */
function voieDe(corps: unknown): VoieDuCode | null {
  const { channel, destination } = (corps ?? {}) as Partial<VoieDuCode>;
  return (channel === 'mail' || channel === 'sms') && typeof destination === 'string' ? { channel, destination } : null;
}

export async function getVoieDuCodeDeSuppression(token: string): Promise<VoieDuCode | null> {
  const res = await apiRequest<{ data: unknown }>('/api/auth/me/deletion-request/step-up', { token });
  return voieDe(res.data);
}

/**
 * TCK-272 — demande l'envoi du code de step-up, par la voie du compte. Le préfixe
 * `/api` est écrit ici : `apiRequest` ne l'ajoute pas (contrairement à
 * `apiFetch`), et l'oublier produit un `net::ERR_FAILED` par CORS.
 */
export async function sendAccountDeletionStepUpCode(
  token: string,
): Promise<{ codeApercu: string | null; voie: VoieDuCode | null }> {
  const res = await apiRequest('/api/auth/me/deletion-request/step-up', {
    method: 'POST',
    token,
  });
  // TCK-620 (ADR-0060) — un compte sans e-mail reçoit son code par SMS ; hors production, l'API
  // le rend aussi.
  return { codeApercu: codeApercu(res), voie: voieDe(res) };
}

export async function cancelAccountDeletion(token: string): Promise<void> {
  await apiRequest('/api/auth/me/deletion-request', {
    method: 'DELETE',
    token,
  });
}
