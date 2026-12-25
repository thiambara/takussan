'use server';

import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';

import { ApiError, refusDAction } from '@/lib/api';
import { espaceDEcriture } from '@/lib/espace-d-ecriture';
import type { EspaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { getActiveProfileId, getToken } from '@/lib/session';
import { lireAgenceDuRendu } from '@/lib/access/server-guards';
import {
  confirmAgencyPayoutThreshold,
  regenerateAgencyWatermarks,
  updateAgency,
  updateAgencyVitrine,
  uploadAgencyLogo,
  type RegenerateWatermarksResult,
} from '@/lib/queries/agencies';
import { validateAgencyLogoFile } from '@/lib/schemas/agency';
import type { CorpsDeLaFiche } from '@/lib/agence/fiche';
import { traduireMessageValidation, type Traducteur } from '@/lib/schemas/messages';
import type { Agency } from '@/types/agency';
import type { ChargeUtileVitrine } from '@/lib/vitrine-agence';
import { journaliserErreurInattendue } from '@/lib/journal-erreur-action';

/**
 * Admin agency-config server actions — TCK-064.
 */

type ActionResult<T = void> =
  | { ok: true; data?: T }
  | {
      ok: false;
      status?: number;
      message: string;
      errors?: Record<string, string[]>;
      /**
       * TCK-761 — le code métier du refus (TCK-3008 : tout refus, plus seulement le second facteur, que
       * `avecGardeDoubleFacteurAction` reconnaît seul et confie à `GardeDoubleFacteur`, TCK-293).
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
  journaliserErreurInattendue('admin-agency', e);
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

export async function fetchAgencyAction(
  agencyId: number,
): Promise<ActionResult<Agency>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    // TCK-1378 (P138.05) — la lecture mise en cache du rendu : l'accueil, `/app/agency` et
    // l'onboarding partagent la requête que le layout de `/app` fait déjà.
    const data = await lireAgenceDuRendu(auth.token, agencyId, await getActiveProfileId());
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function updateAgencyAction(
  agencyId: number,
  payload: CorpsDeLaFiche,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<Agency>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await updateAgency(auth.token, agencyId, payload, await espaceDEcriture(espace));
    revalidatePath('/app/agency');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

/**
 * TCK-2524 — la vitrine de la fiche publique (accroche, « Pourquoi nous », sélection). Même garde que
 * `updateAgencyAction` : `AgencyController@update`, capacité de configuration et second facteur ; le
 * refus de second facteur remonte avec son `code` pour que l'écran ouvre la boîte de la coque.
 */
export async function updateAgencyVitrineAction(
  agencyId: number,
  payload: ChargeUtileVitrine,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<Agency>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await updateAgencyVitrine(auth.token, agencyId, payload, await espaceDEcriture(espace));
    revalidatePath('/app/agency');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function confirmPayoutThresholdAction(
  agencyId: number,
  expectedThreshold: number | null,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<Agency>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await confirmAgencyPayoutThreshold(auth.token, agencyId, expectedThreshold, await espaceDEcriture(espace));
    revalidatePath('/app/agency');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function uploadAgencyLogoAction(
  agencyId: number,
  formData: FormData,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<Agency>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;

  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) {
    const t = await getTranslations('serverActions.shared');
    return { ok: false, message: t('noFileSelected') };
  }
  const validationError = validateAgencyLogoFile(file);
  if (validationError) {
    // `validateAgencyLogoFile` rend une CLÉ (`validation.agency.…`), pas un libellé. Ce module est
    // `'use server'` : `getTranslations()` de `next-intl/server` est la seule primitive correcte
    // ici (ADR-0019). Sans cette résolution, le client afficherait la clé brute — c'est le défaut
    // EXACT qu'ADR-0019 a été écrite pour fermer (TCK-292, 2026-08-22).
    const tRacine = await getTranslations();
    return {
      ok: false,
      message: traduireMessageValidation(validationError, tRacine as unknown as Traducteur),
    };
  }
  try {
    const data = await uploadAgencyLogo(auth.token, agencyId, file, await espaceDEcriture(espace));
    revalidatePath('/app/agency');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

/**
 * TCK-370 — le geste que le produit avait déjà payé et qu'aucun bouton n'appelait.
 *
 * Pas de `revalidatePath` : le contrôleur rend 202 et le travail part en file. Rien n'a changé
 * à l'instant du retour, et invalider le cache ici ferait croire le contraire.
 */
export async function regenerateAgencyWatermarksAction(
  agencyId: number,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<RegenerateWatermarksResult>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await regenerateAgencyWatermarks(
      auth.token,
      agencyId,
      await espaceDEcriture(espace),
    );
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}
