'use server';

import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';

import { ApiError, refusDAction } from '@/lib/api';
import { espaceDEcriture } from '@/lib/espace-d-ecriture';
import type { EspaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { getActiveProfileId, getToken } from '@/lib/session';
import {
  createIntegration,
  deleteIntegration,
  fetchIntegrations,
  fetchIntegrationWebhookEndpoint,
  fetchPaymentProviderSchemas,
  rotateIntegrationWebhookEndpoint,
  testIntegration,
  updateIntegration,
} from '@/lib/queries/settings';
import type { IntegrationFormPayload } from '@/lib/schemas/setting';
import type {
  Integration,
  IntegrationTestResult,
  IntegrationWebhookEndpoint,
  PaymentProviderSchema,
} from '@/types/setting';
import type { PaginatedResponse } from '@/types/api';
import { journaliserErreurInattendue } from '@/lib/journal-erreur-action';

/**
 * Admin settings & integrations server actions — TCK-068.
 *
 * TCK-650 — l'éditeur brut des paramètres globaux a quitté ce module pour `console.ts` : c'est un
 * écran de la console, qui agit au jeton de l'opérateur. Ne restent ici que les intégrations de
 * l'agence, page de l'espace applicatif (`/app/agency/integrations`).
 *
 * ⚠️ **Chaque appel passe `await getActiveProfileId()`, sans exception.**
 *
 * `getToken()` dit QUI appelle ; il ne dit pas DEPUIS QUELLE AGENCE. Pour un
 * `agency_admin` mono-agence les deux se confondent, et c'est ce qui a rendu
 * l'omission invisible ici pendant que `admin-agency.ts` la corrigeait de son
 * côté. Pour un multi-agences, `ResolveActiveProfile` refuse de deviner :
 * `user.agency_id` reste `null`, et les cinq endpoints de ce module abandonnent
 * en **403** — mesuré. Le détail du mécanisme est dans l'en-tête de
 * `lib/queries/settings.ts`.
 *
 * *Deux requêtes qui portent la même identité doivent porter le même contexte,
 * sinon elles ne parlent pas du même utilisateur.*
 */

type ActionResult<T = void> =
  | { ok: true; data?: T }
  | {
      ok: false;
      status?: number;
      message: string;
      errors?: Record<string, string[]>;
      /**
       * TCK-293 — le code métier du refus, rendu tel quel : une action serveur ne transmet pas
       * d'`ApiError`, et sans ce code l'écran ne peut pas confier un refus de second facteur à
       * `GardeDoubleFacteur` (TCK-3008 : tout code, `avecGardeDoubleFacteurAction` reconnaît les siens).
       */
      code?: string;
      params?: Readonly<Record<string, unknown>>;
    };

async function mapError(e: unknown): Promise<{
  status?: number;
  message: string;
  errors?: Record<string, string[]>;
  code?: string;
  params?: Readonly<Record<string, unknown>>;
}> {
  journaliserErreurInattendue('admin-settings', e);
  // `refusDAction` (`messageErreurApi`) compose le CODE de l'erreur avec un traducteur que CE contexte sait
  // obtenir. Ce module est `'use server'` : `getTranslations` de `next-intl/server` est la seule
  // primitive correcte ici. Lire `e.displayMessage` seul rendait la clé i18n brute à l'écran.
  const [tRacine, t] = await Promise.all([
    getTranslations(),
    getTranslations('serverActions.shared'),
  ]);
  const repli = t('networkErrorRetry');
  if (e instanceof ApiError) {
    return {
      status: e.status,
      ...refusDAction(e, tRacine, repli),
      errors: e.validationErrors,
    };
  }
  return { message: repli };
}

async function requireToken(): Promise<
  { ok: true; token: string } | { ok: false; result: ActionResult<never> }
> {
  const token = await getToken();
  if (!token) {
    const t = await getTranslations('serverActions.shared');
    return {
      ok: false,
      result: { ok: false, status: 401, message: t('authRequired') },
    };
  }
  return { ok: true, token };
}

export async function fetchIntegrationsAction(): Promise<
  ActionResult<PaginatedResponse<Integration>>
> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await fetchIntegrations(auth.token, {}, await getActiveProfileId());
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

/** TCK-602 (ADR-0051 §3) — les champs que chaque fournisseur de paiement exige. */
export async function fetchPaymentProviderSchemasAction(): Promise<ActionResult<PaymentProviderSchema[]>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const res = await fetchPaymentProviderSchemas(auth.token, await getActiveProfileId());
    return { ok: true, data: res.data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function createIntegrationAction(
  payload: IntegrationFormPayload,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<Integration>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await createIntegration(auth.token, payload, await espaceDEcriture(espace));
    revalidatePath('/app/agency/integrations');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function updateIntegrationAction(
  integrationId: number,
  payload: Partial<IntegrationFormPayload>,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<Integration>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await updateIntegration(
      auth.token,
      integrationId,
      payload,
      await espaceDEcriture(espace),
    );
    revalidatePath('/app/agency/integrations');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function testIntegrationAction(
  integrationId: number,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<IntegrationTestResult>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await testIntegration(auth.token, integrationId, await espaceDEcriture(espace));
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function deleteIntegrationAction(
  integrationId: number,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<void>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    await deleteIntegration(auth.token, integrationId, await espaceDEcriture(espace));
    revalidatePath('/app/agency/integrations');
    return { ok: true };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

/** TCK-293 (ADR-0046) — l'adresse de notification de l'intégration, à déclarer chez le fournisseur. */
export async function fetchIntegrationWebhookEndpointAction(
  integrationId: number,
): Promise<ActionResult<IntegrationWebhookEndpoint>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await fetchIntegrationWebhookEndpoint(
      auth.token,
      integrationId,
      await getActiveProfileId(),
    );
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

/**
 * TCK-293 — régénère l'adresse. Geste protégé par le second facteur côté API : le refus revient
 * avec son `code`, que l'écran confie à la garde avant de rejouer.
 */
export async function rotateIntegrationWebhookEndpointAction(
  integrationId: number,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<IntegrationWebhookEndpoint>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await rotateIntegrationWebhookEndpoint(
      auth.token,
      integrationId,
      await espaceDEcriture(espace),
    );
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}
