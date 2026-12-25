'use server';

import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';

import { ApiError, apiRequest, refusDAction, type RefusDAction } from '@/lib/api';
import { cheminApi } from '@/lib/chemin-api';
import { espaceDEcriture } from '@/lib/espace-d-ecriture';
import type { EspaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { getToken } from '@/lib/session';
import type { PropertyDetail } from '@/types/property';
import { journaliserErreurInattendue } from '@/lib/journal-erreur-action';

/**
 * TCK-633 (lot C) — publier par `POST /api/properties/{id}/publish`, avec l'acceptation des CGU
 * (`accept_terms`) que vaut la phrase sous le formulaire. Un refus faute de coordonnées rend
 * `missing` et `contactIsSelf` : l'écran fait compléter sans quitter la publication.
 */
export type ResultatPublication =
  | { ok: true; data: PropertyDetail }
  | ({ ok: false; status?: number; missing: string[] | null; contactIsSelf: boolean } & RefusDAction);

export async function publishPropertyAction(
  propertyId: number,
  { acceptTerms }: { acceptTerms: boolean },
  espace: EspaceDeLOnglet,
): Promise<ResultatPublication> {
  return envoyer(espace, propertyId, cheminApi`/api/properties/${propertyId}/publish`, 'POST', { accept_terms: acceptTerms });
}

/**
 * Correction du lot C, tour 2 — `PUT …/status` vers un statut affichable REMET EN LIGNE un bien
 * public retiré par son statut, et l'API le garde comme une publication
 * (`property.publish_contact_incomplete`). Le menu « Statut » passe donc par la même boîte que
 * « Publier » ({@link usePublicationAvecCoordonnees}), qui rejoue ce geste avec `accept_terms`.
 * Un statut qui retire n'exige rien : l'API ignore alors `accept_terms`.
 */
export async function changePropertyStatusAction(
  propertyId: number,
  status: string,
  { acceptTerms }: { acceptTerms: boolean },
  espace: EspaceDeLOnglet,
): Promise<ResultatPublication> {
  return envoyer(espace, propertyId, cheminApi`/api/properties/${propertyId}/status`, 'PUT', {
    status,
    accept_terms: acceptTerms,
  });
}

async function envoyer(
  espace: EspaceDeLOnglet,
  propertyId: number,
  chemin: string,
  method: 'POST' | 'PUT',
  body: Record<string, unknown>,
): Promise<ResultatPublication> {
  const token = await getToken();
  if (!token) {
    return {
      ok: false,
      status: 401,
      message: (await getTranslations('errors'))('missingToken'),
      missing: null,
      contactIsSelf: true,
    };
  }
  try {
    const res = await apiRequest<{ data: PropertyDetail }>(chemin, {
      method,
      token,
      activeProfileId: await espaceDEcriture(espace),
      body,
    });
    revalidatePath('/app/properties');
    revalidatePath(`/app/properties/${propertyId}`);
    return { ok: true, data: res.data };
  } catch (err) {
    journaliserErreurInattendue('publish-property', err);
    const incomplet = err instanceof ApiError && err.codeMetier === 'property.publish_contact_incomplete';
    // `missing` et `contact_is_self` sont rangés À CÔTÉ du code, pas dans `params`.
    const corps = incomplet ? (err.data as { missing?: unknown; contact_is_self?: unknown }) : null;
    const missing = corps && Array.isArray(corps.missing)
      ? corps.missing.filter((m): m is string => typeof m === 'string')
      : null;
    const repli = (await getTranslations('property.form.publishContact'))('failed');
    return {
      ok: false,
      status: err instanceof ApiError ? err.status : undefined,
      ...refusDAction(err, await getTranslations(), repli),
      missing,
      contactIsSelf: missing !== null ? corps?.contact_is_self === true : true,
    };
  }
}
