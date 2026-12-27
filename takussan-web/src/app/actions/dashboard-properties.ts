'use server';

import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { ApiError, refusDAction } from '@/lib/api';
import { espaceDEcriture } from '@/lib/espace-d-ecriture';
import type { EspaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { getToken } from '@/lib/session';
import {
  createProperty,
  deleteProperty,
  deletePropertyMedia,
  duplicateProperty,
  fetchDashboardProperty,
  fetchListingQuota,
  fetchPropertyMedia,
  reorderPropertyMedia,
  type DeplacementDePhoto,
  changePropertyTags,
  setPropertyTags,
  type GestesSurLesEquipements,
  updateProperty,
  updatePropertyStatus,
  updatePropertyVisibility,
  uploadPropertyPhotos,
  type ListingQuota,
  type PropertyMediaItem,
  type PropertyMediaUploaded,
} from '@/lib/queries/properties-server';
import type {
  PropertyCreatePayload,
  PropertyUpdatePayload,
} from '@/components/property-form/payload';
import type { PropertyDetail } from '@/types/property';
import { bulkPropertyArchive, bulkPropertyAssign, bulkPropertyVisibility } from '@/lib/queries/agent-crm';
import type { BulkResult } from '@/types/agent-crm';
import { journaliserErreurInattendue } from '@/lib/journal-erreur-action';

/**
 * Dashboard Agent — server actions wrapping the property CRUD mutations
 * (TCK-041). All calls require a Sanctum token from the auth cookie; we
 * forward 422 validation details back to the client so the forms can map
 * them onto their fields via `useApiForm`.
 */

type ActionResult<T = void> =
  | { ok: true; data?: T }
  | {
      ok: false;
      status?: number;
      message: string;
      /** TCK-3008 — le code métier et les paramètres du refus, quand l'API en donne. */
      code?: string;
      params?: Readonly<Record<string, unknown>>;
      errors?: Record<string, string[]>;
    };

async function mapError(e: unknown): Promise<{
  status?: number;
  message: string;
  errors?: Record<string, string[]>;
  code?: string;
  params?: Readonly<Record<string, unknown>>;
}> {
  journaliserErreurInattendue('dashboard-properties', e);
  // cf. `admin-agency.ts` — un module `'use server'` traduit avec `getTranslations`, jamais
  // en lisant un libellé pré-calculé sur l'objet d'erreur.
  const tRacine = await getTranslations();
  if (e instanceof ApiError) {
    const t = await getTranslations('serverActions.shared');
    return {
      status: e.status,
      ...refusDAction(e, tRacine, t('networkErrorRetry')),
      errors: e.validationErrors,
    };
  }
  const t = await getTranslations('serverActions.shared');
  return { message: t('networkErrorRetry') };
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

export async function createPropertyAction(
  payload: PropertyCreatePayload,
  espace: EspaceDeLOnglet,
  cleIdempotence?: string,
): Promise<ActionResult<PropertyDetail>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await createProperty(auth.token, payload, await espaceDEcriture(espace), cleIdempotence);
    revalidatePath('/app/properties');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

/**
 * TCK-4054 (P350.01) — le bien qu'un brouillon a déjà créé existe-t-il encore ? Seul un 404 dit `supprime` ; un refus, une
 * coupure ou l'absence de session ne prouvent rien.
 */
export async function fetchBienDuBrouillonAction(propertyId: number): Promise<'present' | 'supprime' | 'inconnu'> {
  const token = await getToken();
  if (!token) return 'inconnu';
  try {
    await fetchDashboardProperty(token, propertyId);
    return 'present';
  } catch (e) {
    return e instanceof ApiError && e.status === 404 ? 'supprime' : 'inconnu';
  }
}

export async function updatePropertyAction(
  propertyId: number,
  payload: PropertyUpdatePayload,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<PropertyDetail>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await updateProperty(auth.token, propertyId, payload, await espaceDEcriture(espace));
    revalidatePath('/app/properties');
    revalidatePath(`/app/properties/${propertyId}`);
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function deletePropertyAction(
  propertyId: number,
  espace: EspaceDeLOnglet,
): Promise<ActionResult> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    await deleteProperty(auth.token, propertyId, await espaceDEcriture(espace));
    revalidatePath('/app/properties');
    return { ok: true };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function duplicatePropertyAction(
  propertyId: number,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<PropertyDetail>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await duplicateProperty(auth.token, propertyId, await espaceDEcriture(espace));
    revalidatePath('/app/properties');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function updatePropertyStatusAction(
  propertyId: number,
  status: string,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<PropertyDetail>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await updatePropertyStatus(auth.token, propertyId, status, await espaceDEcriture(espace));
    revalidatePath('/app/properties');
    revalidatePath(`/app/properties/${propertyId}`);
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

/**
 * TCK-627 — le quota d'annonces, lu AVANT l'assistant : une limite atteinte se dit à l'entrée,
 * pas par un 422 après six étapes. Un échec de lecture rend `null` — l'assistant s'ouvre, et
 * la publication contrôlera de toute façon (`PropertyController::publish`).
 */
export async function fetchListingQuotaAction(): Promise<ListingQuota | null> {
  const auth = await requireToken();
  if (!auth.ok) return null;
  try {
    return await fetchListingQuota(auth.token);
  } catch (err) {
    journaliserErreurInattendue('dashboard-properties', err);
    return null;
  }
}

export async function updatePropertyVisibilityAction(
  propertyId: number,
  visibility: 'public' | 'private',
  espace: EspaceDeLOnglet,
): Promise<ActionResult<PropertyDetail>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await updatePropertyVisibility(
      auth.token,
      propertyId,
      visibility,
      await espaceDEcriture(espace),
    );
    revalidatePath('/app/properties');
    revalidatePath(`/app/properties/${propertyId}`);
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

/**
 * TCK-591 §7 — archiver / dépublier en UN appel : l'API autorise ligne à ligne et rend un bilan
 * (`updated`, `updated_ids`, `failed[{id, reason}]`). La boucle d'appels unitaires qu'elle remplace
 * s'arrêtait au premier refus, ne disait que lui, et laissait la sélection entière.
 */
async function runBulk(
  espace: EspaceDeLOnglet,
  call: (token: string, activeProfileId: string | null) => Promise<BulkResult>,
): Promise<ActionResult<BulkResult>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await call(auth.token, await espaceDEcriture(espace));
    if (data.updated > 0) revalidatePath('/app/properties');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function bulkArchivePropertiesAction(propertyIds: number[], espace: EspaceDeLOnglet): Promise<ActionResult<BulkResult>> {
  return runBulk(espace, (token, activeProfileId) => bulkPropertyArchive(token, propertyIds, activeProfileId));
}

export async function bulkUnpublishPropertiesAction(propertyIds: number[], espace: EspaceDeLOnglet): Promise<ActionResult<BulkResult>> {
  return runBulk(espace, (token, activeProfileId) => bulkPropertyVisibility(token, propertyIds, activeProfileId));
}

/** Un identifiant venu du client : un entier positif sûr, rien d'autre. */
const estIdentifiant = (id: unknown): id is number => Number.isSafeInteger(id) && (id as number) > 0;

/**
 * TCK-603 — « Changer l'agent responsable » d'un lot, en UN appel (`bulk-assign`) : la cible devient
 * l'agent principal de chaque bien, le propriétaire ne change jamais (ADR-0036). Les identifiants
 * viennent du client : hors d'entiers positifs, rien ne part.
 */
export async function bulkAssignPropertiesAction(
  propertyIds: number[],
  userId: number,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<BulkResult>> {
  if (!Array.isArray(propertyIds) || propertyIds.length === 0 || !propertyIds.every(estIdentifiant) || !estIdentifiant(userId)) {
    const t = await getTranslations('propertyDashboard.list');
    return { ok: false, status: 422, message: t('bulkError') };
  }
  return runBulk(espace, (token, activeProfileId) => bulkPropertyAssign(token, propertyIds, userId, activeProfileId));
}

export async function uploadPropertyPhotosAction(
  propertyId: number,
  formData: FormData,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<PropertyMediaUploaded[]>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  const files = formData.getAll('photos').filter((f): f is File => f instanceof File);
  if (files.length === 0) {
    const t = await getTranslations('serverActions.properties');
    return { ok: false, message: t('noPhotoSelected') };
  }
  try {
    // TCK-2370 (P237.03) — les médias créés, pour que la grille les montre sans relecture.
    const data = await uploadPropertyPhotos(auth.token, propertyId, files, await espaceDEcriture(espace));
    revalidatePath(`/app/properties/${propertyId}`);
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

/**
 * TCK-120 — sync the amenity tags of a property (full replace).
 *
 * TCK-633 — `tagNames` : les équipements saisis hors du catalogue, que l'API crée en PROPOSITION
 * (`pending`) et attache au bien (`SyncPropertyTagRequest`, tâche 11).
 */
export async function setPropertyTagsAction(
  propertyId: number,
  tagIds: number[],
  tagNames: string[],
  espace: EspaceDeLOnglet,
): Promise<ActionResult<{ status: string | null }>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    return { ok: true, data: await setPropertyTags(auth.token, propertyId, tagIds, tagNames, await espaceDEcriture(espace)) };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

/**
 * P330.05 — l'édition d'un bien : les équipements ajoutés et retirés, et non la liste finale, qui effaçait ceux qu'un
 * collègue venait d'ajouter. L'assistant de création garde `setPropertyTagsAction` : son bien n'a pas d'autre lecteur.
 */
export async function changePropertyTagsAction(
  propertyId: number,
  gestes: GestesSurLesEquipements,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<{ status: string | null }>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    return { ok: true, data: await changePropertyTags(auth.token, propertyId, gestes, await espaceDEcriture(espace)) };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

/**
 * TCK-071 — list the current media (used by `MediaManager` on mount).
 */
export async function fetchPropertyMediaAction(
  propertyId: number,
): Promise<ActionResult<PropertyMediaItem[]>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await fetchPropertyMedia(auth.token, propertyId);
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

/**
 * TCK-071 — delete one media item.
 */
export async function deletePropertyMediaAction(
  propertyId: number,
  mediaId: number,
  espace: EspaceDeLOnglet,
): Promise<ActionResult> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    await deletePropertyMedia(auth.token, propertyId, mediaId, await espaceDEcriture(espace));
    revalidatePath(`/app/properties/${propertyId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

/** TCK-071, TCK-3822 — déplace UNE photo ; la première place est la couverture. */
export async function reorderPropertyMediaAction(
  propertyId: number,
  deplacement: DeplacementDePhoto,
  espace: EspaceDeLOnglet,
): Promise<ActionResult> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    await reorderPropertyMedia(auth.token, propertyId, deplacement, await espaceDEcriture(espace));
    revalidatePath(`/app/properties/${propertyId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}
