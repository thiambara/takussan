/**
 * Server-safe property queries — dashboard CRUD surface.
 *
 * No `'use client'` directive: these are plain async functions that take an
 * explicit token and can be called from Server Components or Server Actions.
 *
 * React Query hooks for public discovery live in `properties.ts` (which has
 * `'use client'` and re-exports everything from this file for backward compat).
 */

import { apiRequest, buildQueryString } from '@/lib/api';
import type {
  ApiResponse,
  PaginatedResponse,
  SpatieQueryParams,
} from '@/types/api';
import type {
  PropertyDetail,
  PropertyListItem,
  ResumeDuPortefeuille,
} from '@/types/property';
/**
 * TCK-470 — le corps part IMBRIQUÉ, et le type le dit désormais. `PropertyFormPayload` (plat,
 * `city` au premier niveau) n'est PAS ce que ces deux fonctions envoient : c'est l'entrée de
 * `payload.ts`, pas sa sortie.
 */
import type {
  PropertyCreatePayload,
  PropertyUpdatePayload,
} from '@/components/property-form/payload';
import { cheminApi, requete } from '@/lib/chemin-api';

/**
 * Colonnes que la liste CRUD agent rend réellement — la garder étroite.
 *
 * ⚠ Cette liste ne couvre PAS tout ce que `PropertyList` affiche, et c'est délibéré :
 * `location` et `main_photo_url` sont des attributs **calculés** (adresse jointe, media
 * library), pas des colonnes. Spatie ne valide `fields[]` que contre
 * `Property::$queryFields` et refuse tout le reste — mesuré le 2026-08-21 :
 *
 *     GET /api/properties?fields[properties]=id,title,main_photo_url  → 400 InvalidFieldQuery
 *     GET /api/properties?fields[properties]=id,title,location        → 400 InvalidFieldQuery
 *     GET /api/properties?fields[properties]=id,title                 → 200
 *
 * Le contrat de TCK-336 est donc à deux ensembles disjoints : ce qui se DEMANDE ici, et ce
 * que `PropertyResource` sert INCONDITIONNELLEMENT. Le second est écrit, avec sa garde, dans
 * `__tests__/property-fields.coverage.test.ts` — ne pas le déduire de ce commentaire.
 *
 * ⚠⚠ `user_id` est demandé alors qu'AUCUN composant ne le lit, et il ne s'agit pas d'un
 * oubli — même raison que `agency_id` dans `ADMIN_PROPERTY_FIELDS` : Eloquent a besoin de
 * la clé étrangère sur chaque ligne parente pour résoudre `include=owner`
 * (`belongsTo(User::class)`). Le retirer rendrait `property.owner` nul partout, sans erreur
 * TypeScript ni test rouge — mesuré : la ressource n'émet même pas `user_id`, donc le
 * supprimer ne se voit dans aucune réponse, seulement dans la disparition de `owner`.
 */
export const DASHBOARD_PROPERTY_FIELDS = [
  'id',
  'user_id',
  // TCK-603 — `PropertyResource` ne sert `primary_contact` sur l'index que si `agency_id` et
  // `user_id` sont chargés : la liste distingue propriétaire et agent responsable. TCK-590 lit
  // aussi `agency_id` sur la route de détail (`agenceDuBien`), qui l'hérite d'ici.
  'agency_id',
  'reference_number',
  'title',
  'slug',
  'price',
  'currency',
  'type',
  'contract_type',
  'rent_period',
  'status',
  'visibility',
  // TCK-2908 — ni `views_count` ni `favorites_count` : la carte d'annonce lit désormais `stats_30d`
  // (`include=stats30d`), et plus aucun composant de la liste ne lit le compteur de toujours. Le tri
  // « Plus vues d'abord » (`sort=views_count`) n'a pas besoin de la colonne dans la réponse.
  'bedrooms',
  'area',
  'published_at',
  'created_at',
  // TCK-2638 (lot B2) — la pastille « Boostée » de la carte d'annonce (`CarteAnnonce`).
  'sponsored_until',
] as const;

export interface DashboardPropertyFilters {
  readonly status?: string;
  readonly type?: string;
  readonly contract_type?: string;
  readonly visibility?: string;
  /** TCK-2036 (P198.03) — `'1'` : les seuls biens publiés au sens du catalogue (`Property::public()`). */
  readonly public?: string;
  readonly search?: string;
  readonly city?: string;
  readonly user_id?: string;
  readonly price_min?: string;
  readonly price_max?: string;
  readonly created_from?: string;
  readonly created_to?: string;
  readonly include_archived?: string;
  /** TCK-2637 — `occupied` (préavis compris), `vacant` ou `notice` : la pastille du mode Gestion. */
  readonly occupancy?: string;
  /** TCK-2637 — `'1'` : les biens dont le loyer du mois est en retard. */
  readonly rent_late?: string;
  /** TCK-2637 — le nom ou le téléphone du locataire du bail courant. */
  readonly tenant?: string;
  /** TCK-2638 (lot B) — `online`, `pending`, `draft` ou `offline` : la pastille du mode Annonces. */
  readonly listing?: string;
  /** TCK-2908 — le profil de bailleur (`filter[owner_profile_id]`, TCK-2905) : invité compris. */
  readonly owner_profile_id?: string;
  /** TCK-2928 — les biens que ce membre gère (`filter[agent]`, TCK-2926) : saisis ou suivis en collaborateur. */
  readonly agent?: string;
  /** TCK-3958 — `'1'` : les biens dont le lecteur est le bailleur (`filter[as_landlord]`). */
  readonly as_landlord?: string;
}

/**
 * TCK-2638 — les blocs que les modes ajoutent à la ligne : l'occupation (`occupancy`, TCK-2637, mode
 * Gestion seulement : son calcul lit les baux de la page) et « En ligne » (`online` → `is_online`,
 * ADR-0097), que lisent les deux modes ; le motif d'un bien hors ligne (`offlineReasons`, TCK-2678), que
 * lit la carte du mode Annonces ; les gestes du lecteur sur chaque bien (`abilities`, P257.03, ADR-0139).
 */
export type InclusionDeGestion = 'occupancy' | 'online' | 'offlineReasons' | 'stats30d' | 'abilities';

export interface FetchDashboardPropertiesParams {
  readonly page?: number;
  readonly perPage?: number;
  readonly sort?: string;
  readonly filters?: DashboardPropertyFilters;
  readonly inclusions?: readonly InclusionDeGestion[];
}

function buildListParams({
  page,
  perPage,
  sort,
  filters,
  inclusions = [],
}: FetchDashboardPropertiesParams): SpatieQueryParams {
  const filter: Record<string, string> = {};
  if (filters?.status) filter.status = filters.status;
  if (filters?.type) filter.type = filters.type;
  if (filters?.contract_type) filter.contract_type = filters.contract_type;
  if (filters?.visibility) filter.visibility = filters.visibility;
  if (filters?.public) filter.public = filters.public;
  if (filters?.search) filter.search = filters.search;
  if (filters?.city) filter.city = filters.city;
  if (filters?.user_id) filter.user_id = filters.user_id;
  if (filters?.price_min) filter.price_min = filters.price_min;
  if (filters?.price_max) filter.price_max = filters.price_max;
  if (filters?.created_from) filter.created_from = filters.created_from;
  if (filters?.created_to) filter.created_to = filters.created_to;
  if (filters?.occupancy) filter.occupancy = filters.occupancy;
  if (filters?.rent_late) filter.rent_late = filters.rent_late;
  if (filters?.tenant) filter.tenant = filters.tenant;
  if (filters?.listing) filter.listing = filters.listing;
  // TCK-2908 — « Tous les bailleurs » (TCK-2905) : le profil du bailleur, filtré côté serveur.
  if (filters?.owner_profile_id) filter.owner_profile_id = filters.owner_profile_id;
  // TCK-2928 — la liste ouverte depuis la fiche d'un membre de l'équipe.
  if (filters?.agent) filter.agent = filters.agent;
  if (filters?.as_landlord) filter.as_landlord = filters.as_landlord;

  return {
    fields: { properties: DASHBOARD_PROPERTY_FIELDS },
    filter,
    include: ['address', 'owner', 'collaborators', ...inclusions],
    // TCK-662 (P01.01) — pendant une recherche, aucun tri par défaut : un `sort=` explicite
    // effacerait la pertinence que l'API restitue (`defaultSortsWithRelevance`).
    sort: sort ?? (filters?.search ? undefined : '-created_at'),
    page: page ?? 1,
    per_page: perPage ?? 20,
    extra: filters?.include_archived === '1' ? { include_archived: '1' } : undefined,
  };
}

export async function fetchDashboardProperties(
  token: string,
  params: FetchDashboardPropertiesParams = {},
): Promise<PaginatedResponse<PropertyListItem>> {
  const qs = buildQueryString(buildListParams(params));
  return apiRequest<PaginatedResponse<PropertyListItem>>(
    cheminApi`/api/properties${requete(qs)}`,
    { token },
  );
}

/**
 * TCK-2638 — les comptes des tuiles et des pastilles des DEUX modes, en UN appel
 * (`GET /api/properties/portfolio-summary`, TCK-2637) : il a remplacé les listes `per_page=1` de
 * comptage (TCK-1382), et `countDashboardProperties` avec elles.
 * Même portée que la liste : seuls `user_id` (« Mes biens », l'agent choisi), `agent`, `as_landlord` et
 * `include_archived` la changent, si bien que chaque compte égale le `meta.total` du filtre qu'il ouvre.
 */
export async function fetchPortfolioSummary(
  token: string,
  portee: { readonly user_id?: string; readonly agent?: string; readonly as_landlord?: string; readonly include_archived?: string } = {},
): Promise<ResumeDuPortefeuille> {
  // TCK-2928 — la portée « biens d'un membre » (`filter[agent]`) compte aussi les pastilles.
  const portage: Record<string, string> = {};
  if (portee.user_id) portage.user_id = portee.user_id;
  if (portee.agent) portage.agent = portee.agent;
  if (portee.as_landlord) portage.as_landlord = portee.as_landlord;
  const qs = buildQueryString({
    filter: Object.keys(portage).length > 0 ? portage : undefined,
    extra: portee.include_archived === '1' ? { include_archived: '1' } : undefined,
  });
  const res = await apiRequest<ApiResponse<ResumeDuPortefeuille>>(
    cheminApi`/api/properties/portfolio-summary${requete(qs)}`,
    { token },
  );
  return res.data;
}

/**
 * La fiche d'un bien du tableau de bord. TCK-2639 — avec `include=occupancy,online` (TCK-2637) :
 * l'onglet « Location » lit l'occupant, le bail et l'état du mois, l'en-tête « En ligne ». TCK-2678 —
 * et `offlineReasons` : sous « Hors ligne », une phrase par motif.
 */
export async function fetchDashboardProperty(
  token: string,
  idOrSlug: string | number,
): Promise<PropertyDetail> {
  const res = await apiRequest<ApiResponse<PropertyDetail>>(
    // TCK-2908 — `maintenanceSummary` (TCK-2906) : la carte « N interventions en cours » du bureau.
    cheminApi`/api/properties/${idOrSlug}${requete(buildQueryString({ include: ['occupancy', 'online', 'offlineReasons', 'maintenanceSummary'] }))}`,
    { token },
  );
  return res.data;
}

export async function createProperty(
  token: string,
  payload: PropertyCreatePayload,
  activeProfileId?: string | null,
  /** ADR-0072 § 7 — reçue du composant, jamais engendrée ici : elle serait neuve à chaque essai. */
  cleIdempotence?: string,
): Promise<PropertyDetail> {
  const res = await apiRequest<ApiResponse<PropertyDetail>>('/api/properties', {
    method: 'POST',
    body: payload,
    token,
    activeProfileId,
    ...(cleIdempotence ? { headers: { 'Idempotency-Key': cleIdempotence } } : {}),
  });
  return res.data;
}

export async function updateProperty(
  token: string,
  propertyId: number,
  payload: PropertyUpdatePayload,
  activeProfileId?: string | null,
): Promise<PropertyDetail> {
  const res = await apiRequest<ApiResponse<PropertyDetail>>(
    cheminApi`/api/properties/${propertyId}`,
    {
      method: 'PUT',
      body: payload,
      token,
      activeProfileId,
    },
  );
  return res.data;
}

export async function deleteProperty(
  token: string,
  propertyId: number,
  activeProfileId?: string | null,
): Promise<void> {
  await apiRequest<void>(cheminApi`/api/properties/${propertyId}`, {
    method: 'DELETE',
    token,
    activeProfileId,
  });
}

export async function duplicateProperty(
  token: string,
  propertyId: number,
  activeProfileId?: string | null,
): Promise<PropertyDetail> {
  const res = await apiRequest<ApiResponse<PropertyDetail>>(
    cheminApi`/api/properties/${propertyId}/duplicate`,
    {
      method: 'POST',
      body: {},
      token,
      activeProfileId,
    },
  );
  return res.data;
}

export async function updatePropertyStatus(
  token: string,
  propertyId: number,
  status: string,
  activeProfileId?: string | null,
): Promise<PropertyDetail> {
  const res = await apiRequest<ApiResponse<PropertyDetail>>(
    cheminApi`/api/properties/${propertyId}/status`,
    {
      method: 'PUT',
      body: { status },
      token,
      activeProfileId,
    },
  );
  return res.data;
}

export async function updatePropertyVisibility(
  token: string,
  propertyId: number,
  visibility: 'public' | 'private',
  activeProfileId?: string | null,
): Promise<PropertyDetail> {
  const res = await apiRequest<ApiResponse<PropertyDetail>>(
    cheminApi`/api/properties/${propertyId}/visibility`,
    {
      method: 'PUT',
      body: { visibility },
      token,
      activeProfileId,
    },
  );
  return res.data;
}

export async function assignPropertyAgent(
  token: string,
  propertyId: number,
  userId: number,
): Promise<PropertyDetail> {
  const res = await apiRequest<ApiResponse<PropertyDetail>>(
    cheminApi`/api/properties/${propertyId}/assigned-agent`,
    {
      method: 'PUT',
      body: { user_id: userId },
      token,
    },
  );
  return res.data;
}

/**
 * TCK-071 — upload one or more photos to a property's `photos` media
 * collection. The backend route is `POST /api/properties/:id/media`
 * (see `PropertyMediaController::store`), expecting a `photos[]` array.
 *
 * TCK-2370 (P237.03) — rend les médias créés, que l'API renvoie (`201 {data: [...]}`) : la grille
 * les affiche sans relire la liste, dont l'échec laissait une photo « envoyée » invisible.
 */
export async function uploadPropertyPhotos(
  token: string,
  propertyId: number,
  files: File[],
  activeProfileId?: string | null,
): Promise<PropertyMediaUploaded[]> {
  const form = new FormData();
  for (const file of files) {
    form.append('photos[]', file);
  }
  const res = await apiRequest<ApiResponse<PropertyMediaUploaded[]>>(
    cheminApi`/api/properties/${propertyId}/media`,
    {
      method: 'POST',
      body: form,
      token,
      activeProfileId,
      formData: true,
    },
  );
  return res.data;
}

/**
 * TCK-071 — one Media entry as exposed by `PropertyMediaController::index`.
 */
export interface PropertyMediaItem {
  readonly id: number;
  readonly thumbnail: string;
  readonly preview: string;
  /** TCK-356 — même clé que l'API publique : la plus grande conversion servie. */
  readonly full: string;
  readonly original: string;
  readonly order: number | null;
}

/** TCK-2370 (P237.03) — un média tel que `PropertyMediaController::store` le rend : sans `order`. */
export type PropertyMediaUploaded = Omit<PropertyMediaItem, 'order'>;

/**
 * TCK-071 — fetch the current photo list (cover = item at position 0).
 */
export async function fetchPropertyMedia(
  token: string,
  propertyId: number,
): Promise<PropertyMediaItem[]> {
  const res = await apiRequest<ApiResponse<PropertyMediaItem[]>>(
    cheminApi`/api/properties/${propertyId}/media`,
    { token },
  );
  return res.data;
}

/**
 * TCK-071 — delete a single media item. Backend: `DELETE
 * /api/properties/:id/media/:mediaId`.
 */
export async function deletePropertyMedia(
  token: string,
  propertyId: number,
  mediaId: number,
  activeProfileId?: string | null,
): Promise<void> {
  await apiRequest<void>(cheminApi`/api/properties/${propertyId}/media/${mediaId}`, {
    method: 'DELETE',
    token,
    activeProfileId,
  });
}

/** Le déplacement d'une photo : sa nouvelle place, à partir de 1. La première est la couverture. */
export interface DeplacementDePhoto {
  readonly mediaId: number;
  readonly position: number;
}

/**
 * TCK-071, TCK-3822 (P330.09) — le geste part, pas la grille : l'API l'applique à l'ordre enregistré, et la photo
 * qu'un autre vient de mettre en couverture y reste.
 */
export async function reorderPropertyMedia(
  token: string,
  propertyId: number,
  { mediaId, position }: DeplacementDePhoto,
  activeProfileId?: string | null,
): Promise<void> {
  await apiRequest<void>(cheminApi`/api/properties/${propertyId}/media/reorder`, {
    method: 'PUT',
    body: { media_id: mediaId, position },
    token,
    activeProfileId,
  });
}

export async function setPropertyTags(
  token: string,
  propertyId: number,
  tagIds: number[],
  /** TCK-633 — les noms proposés hors catalogue ; omis du corps quand il n'y en a pas. */
  tagNames: string[] = [],
  activeProfileId?: string | null,
): Promise<{ status: string | null }> {
  return ecrireLesEquipements(token, propertyId, tagNames.length > 0 ? { tag_ids: tagIds, tag_names: tagNames } : { tag_ids: tagIds }, activeProfileId);
}

/** P330.05 — ce que la personne a ajouté et retiré ; ce qu'un collègue a changé entre-temps reste. */
export interface GestesSurLesEquipements {
  readonly ajoutes: readonly number[];
  readonly retires: readonly number[];
  /** Les noms proposés hors catalogue (TCK-633). */
  readonly noms: readonly string[];
}

export async function changePropertyTags(
  token: string,
  propertyId: number,
  { ajoutes, retires, noms }: GestesSurLesEquipements,
  activeProfileId?: string | null,
): Promise<{ status: string | null }> {
  return ecrireLesEquipements(token, propertyId, { add_tag_ids: ajoutes, remove_tag_ids: retires, ...(noms.length > 0 ? { tag_names: noms } : {}) }, activeProfileId);
}

async function ecrireLesEquipements(token: string, propertyId: number, corps: object, activeProfileId?: string | null): Promise<{ status: string | null }> {
  // TCK-3361 — changer les équipements d'une annonce en ligne peut la renvoyer en file : l'API rend le statut du bien.
  const reponse = await apiRequest<{ property?: { status?: string | null } } | undefined>(cheminApi`/api/properties/${propertyId}/tags`, {
    method: 'POST',
    body: corps,
    token,
    activeProfileId,
  });
  return { status: reponse?.property?.status ?? null };
}

/** TCK-627 — l'usage du quota d'annonces de l'agence active ; `limit: null` = illimité. */
export type ListingQuota = { limit: number | null; used: number; can_create: boolean };

export async function fetchListingQuota(token: string): Promise<ListingQuota> {
  const res = await apiRequest<ApiResponse<ListingQuota>>('/api/me/quota', { token });
  return res.data;
}
