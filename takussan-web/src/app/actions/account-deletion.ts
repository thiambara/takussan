'use server';

import { ApiError, refusDAction, type RefusDAction } from '@/lib/api';
import { getToken } from '@/lib/session';
import { getTranslations } from 'next-intl/server';
import {
  cancelAccountDeletion,
  getAccountDeletionRequest,
  getAgencesQuiFerment,
  getSommesDuesAuCompte,
  getVoieDuCodeDeSuppression,
  requestAccountDeletion,
  sendAccountDeletionStepUpCode,
  type AccountDeletionObligation,
  type AccountDeletionRequest,
  type AgenceQuiFerme,
  type NatureDObligation,
  type RequestAccountDeletionPayload,
  type SommeDueAuCompte,
  type VoieDuCode,
} from '@/lib/account-deletion';
import { journaliserErreurInattendue } from '@/lib/journal-erreur-action';

/**
 * TCK-080 — server-action wrappers for the deletion lifecycle. All return
 * an `{ ok, ... }` envelope so the SPA can render error/obligations UI
 * without bubbling exceptions across the RSC boundary.
 */

type Echec = {
  ok: false;
  obligations?: AccountDeletionObligation[];
  natures?: NatureDObligation[];
  errors?: Record<string, string[]>;
} & RefusDAction;

type ActionResult<T> =
  | { ok: true; data: T }
  | Echec;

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

/** Clés de repli de `serverActions.accountDeletion`. */
type CleRepli = 'loadFailed' | 'submitFailed' | 'sendCodeFailed' | 'cancelFailed';

async function failure(err: unknown, cleRepli: CleRepli): Promise<Echec> {
  journaliserErreurInattendue('account-deletion', err);
  const t = await getTranslations('serverActions.accountDeletion');
  const fallback = t(cleRepli);
  if (err instanceof ApiError) {
    const data = err.data as
      | {
          obligations?: AccountDeletionObligation[];
          natures?: NatureDObligation[];
          errors?: Record<string, string[]>;
        }
      | undefined;
    return {
      ok: false,
      // `data?.message` pouvait être la sentinelle anglaise « Unauthenticated. » de Laravel, et
      // `err.displayMessage` la CLÉ i18n : `messageErreurApi` écarte les deux.
      ...refusDAction(err, await getTranslations(), fallback),
      obligations: data?.obligations,
      natures: data?.natures,
      errors: data?.errors,
    };
  }
  return { ok: false, message: fallback };
}

export async function getAccountDeletionRequestAction(): Promise<
  ActionResult<AccountDeletionRequest | null>
> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    const data = await getAccountDeletionRequest(token);
    return { ok: true, data };
  } catch (err) {
    return failure(err, 'loadFailed');
  }
}

export async function getAgencesQuiFermentAction(): Promise<ActionResult<AgenceQuiFerme[]>> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    const data = await getAgencesQuiFerment(token);
    return { ok: true, data };
  } catch (err) {
    return failure(err, 'loadFailed');
  }
}

/** P352.06 — ce qui reste dû à la personne, lu à l'ouverture du parcours. */
export async function getSommesDuesAuCompteAction(): Promise<ActionResult<SommeDueAuCompte[]>> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    const data = await getSommesDuesAuCompte(token);
    return { ok: true, data };
  } catch (err) {
    return failure(err, 'loadFailed');
  }
}

/** P339.07 (TCK-4013) — par où partira le code, lu avant l'envoi. */
export async function getVoieDuCodeDeSuppressionAction(): Promise<ActionResult<VoieDuCode | null>> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    const data = await getVoieDuCodeDeSuppression(token);
    return { ok: true, data };
  } catch (err) {
    return failure(err, 'loadFailed');
  }
}

export async function requestAccountDeletionAction(
  payload: RequestAccountDeletionPayload,
): Promise<ActionResult<AccountDeletionRequest>> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    const data = await requestAccountDeletion(token, payload);
    return { ok: true, data };
  } catch (err) {
    return failure(err, 'submitFailed');
  }
}

/**
 * TCK-272 — émission du code de step-up, pour les comptes sans
 * mot de passe utilisable.
 */
export async function sendAccountDeletionStepUpCodeAction(): Promise<
  ActionResult<{ codeApercu: string | null; voie: VoieDuCode | null }>
> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    const data = await sendAccountDeletionStepUpCode(token);
    return { ok: true, data };
  } catch (err) {
    return failure(err, 'sendCodeFailed');
  }
}

export async function cancelAccountDeletionAction(): Promise<ActionResult<null>> {
  try {
    const token = await getToken();
    requireToken(token, await jetonManquant());
    await cancelAccountDeletion(token);
    return { ok: true, data: null };
  } catch (err) {
    return failure(err, 'cancelFailed');
  }
}
