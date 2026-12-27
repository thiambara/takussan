'use server';

import { ApiError, refusDAction, type RefusDAction } from '@/lib/api';
import { getToken } from '@/lib/session';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import {
  listActiveSessions,
  phoneChangeCode,
  phoneSendOtp,
  phoneVerifyOtp,
  revokeSession,
  twoFactorConfirm,
  twoFactorDisable,
  twoFactorEnable,
  twoFactorRegenerateRecoveryCodes,
  type ActiveSession,
  type TwoFactorConfirmResponse,
  type TwoFactorEnableResponse,
} from '@/lib/security';
import type { EnvoiCodeSms } from '@/lib/security';
import { journaliserErreurInattendue } from '@/lib/journal-erreur-action';
import { numeroDejaVerifie } from '@/lib/numero-deja-verifie';

/**
 * TCK-069 — thin server-action wrappers that read the Sanctum token from
 * the HttpOnly cookie. All actions return `{ ok, ... }` envelopes rather
 * than throwing — the UI renders the error message directly.
 */

/**
 * Le jeton manque. Le littéral d'origine était l'anglais « Not authenticated. », affiché tel quel
 * à un utilisateur francophone (TCK-292, lot K) ; `errors.missingToken` est la formulation déjà
 * retenue pour ce cas ailleurs dans le parc.
 */
async function jetonManquant(): Promise<string> {
  const tErr = await getTranslations('errors');
  return tErr('missingToken');
}

function requireToken(
  token: string | null | undefined,
  messageSiAbsent: string,
): asserts token is string {
  if (!token) throw new ApiError(401, { message: messageSiAbsent });
}

type ActionResult<T> =
  | { ok: true; data: T }
  | ({ ok: false } & RefusDAction);

/** Clés de repli de `serverActions.security` — l'union tient lieu de contrôle de frappe. */
type CleRepli =
  | 'enableFailed'
  | 'invalidCode'
  | 'disableFailed'
  | 'regenerateFailed'
  | 'sendOtpFailed'
  | 'invalidOrExpiredCode'
  | 'sessionsFailed'
  | 'revokeSessionFailed';

async function failure(
  err: unknown,
  cleRepli: CleRepli,
): Promise<{ ok: false } & RefusDAction> {
  journaliserErreurInattendue('security', err);
  const t = await getTranslations('serverActions.security');
  const repli = t(cleRepli);
  if (err instanceof ApiError) {
    // ⚠️ C'était `err.displayMessage || repli`, et le repli était MORT : `displayMessage` rendait
    // une clé i18n, et une clé est *truthy*. Un module `'use server'` traduit avec
    // `getTranslations`, jamais en lisant un libellé pré-calculé sur l'erreur.
    // TCK-1203 — le refus de second facteur garde son code : sans lui, `avecGardeDoubleFacteurAction`
    // ne peut pas demander le TOTP, et l'écran n'affiche qu'un « code requis » sans champ. TCK-3008 :
    // `refusDAction` rend le code de tout refus ; la garde ne reconnaît que les siens.
    return { ok: false, ...refusDAction(err, await getTranslations(), repli) };
  }
  return { ok: false, message: repli };
}

export async function twoFactorEnableAction(): Promise<
  ActionResult<TwoFactorEnableResponse>
> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    const data = await twoFactorEnable(token);
    return { ok: true, data };
  } catch (err) {
    return failure(err, 'enableFailed');
  }
}

/**
 * TCK-2635 — « À régler » et le point des rangées du profil se lisent au rendu serveur du cadre
 * (`/app/profile/**`) : un numéro vérifié ou une double authentification activée doit les éteindre
 * sans recharger la page.
 */
function rafraichirLeProfil(): void {
  revalidatePath('/app/profile', 'layout');
}

export async function twoFactorConfirmAction(
  code: string,
): Promise<ActionResult<TwoFactorConfirmResponse>> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    const data = await twoFactorConfirm(token, code);
    rafraichirLeProfil();
    return { ok: true, data };
  } catch (err) {
    return failure(err, 'invalidCode');
  }
}

export async function twoFactorDisableAction(payload: {
  password?: string;
  code?: string;
}): Promise<ActionResult<null>> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    await twoFactorDisable(token, payload);
    rafraichirLeProfil();
    return { ok: true, data: null };
  } catch (err) {
    return failure(err, 'disableFailed');
  }
}

export async function twoFactorRegenerateAction(): Promise<
  ActionResult<{ recovery_codes: string[] }>
> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    const codes = await twoFactorRegenerateRecoveryCodes(token);
    return { ok: true, data: { recovery_codes: codes } };
  } catch (err) {
    return failure(err, 'regenerateFailed');
  }
}

export async function phoneSendOtpAction(
  phone?: string,
): Promise<ActionResult<EnvoiCodeSms> | { ok: false; message: string; attente: number }> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    const data = await phoneSendOtp(token, phone);
    return { ok: true, data };
  } catch (err) {
    const echec = await failure(err, 'sendOtpFailed');
    if (numeroDejaVerifie(echec)) rafraichirLeProfil();
    // TCK-2613 — un 429 garde son délai : l'écran l'écrit sous le champ (« Réessayez dans 2 min »).
    if (err instanceof ApiError && err.status === 429 && err.retryAfter !== undefined) {
      return { ...echec, attente: err.retryAfter };
    }
    return echec;
  }
}

/** TCK-589 p3-1 — le code de preuve, envoyé à l'ancien numéro vérifié. */
export async function phoneChangeCodeAction(): Promise<ActionResult<EnvoiCodeSms>> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    const data = await phoneChangeCode(token);
    return { ok: true, data };
  } catch (err) {
    return failure(err, 'sendOtpFailed');
  }
}

export async function phoneVerifyOtpAction(
  code: string,
): Promise<ActionResult<null>> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    await phoneVerifyOtp(token, code);
    rafraichirLeProfil();
    return { ok: true, data: null };
  } catch (err) {
    const echec = await failure(err, 'invalidOrExpiredCode');
    // P340.04 (TCK-3942) — la première réponse s'est perdue : le cadre du profil n'a pas éteint son « À régler ».
    if (numeroDejaVerifie(echec)) rafraichirLeProfil();
    return echec;
  }
}

export async function listActiveSessionsAction(): Promise<
  ActionResult<ActiveSession[]>
> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    const data = await listActiveSessions(token);
    return { ok: true, data };
  } catch (err) {
    return failure(err, 'sessionsFailed');
  }
}

export async function revokeSessionAction(
  sessionId: number,
): Promise<ActionResult<null>> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    await revokeSession(token, sessionId);
    return { ok: true, data: null };
  } catch (err) {
    return failure(err, 'revokeSessionFailed');
  }
}
