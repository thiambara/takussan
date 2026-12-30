import type { PropertyFormPayload } from '@/lib/schemas/property';

import {
  estConditionnelle,
  isFieldRelevant,
  sanitizeByType,
  type ConditionalFieldKey,
  type RelevanceContext,
  type SanitizeMode,
} from './field-matrix';

/**
 * TCK-464 — la traduction « valeurs du formulaire → corps de requête », et le seul endroit où
 * l'adresse est composée.
 *
 * ⚠ L'adresse part IMBRIQUÉE (`address: {…}`). `StorePropertyRequest` la déclare ainsi et
 * `PropertyController::store()` la crée dans la même transaction que le bien. La version
 * précédente envoyait `city`/`quarter`/`region` au PREMIER niveau — où aucune règle ne les
 * déclare, donc `validated()` les jetait — puis tentait un `PUT …/address` de rattrapage, sous
 * une condition qui ne testait pas la ville. Une création qui ne renseignait que la ville, le
 * chemin nominal, ne produisait donc aucune adresse du tout.
 *
 * ⚠ `quarter` (formulaire) → `neighborhood` (colonne). Le nom diverge des deux côtés depuis
 * l'origine ; c'est ici, et nulle part ailleurs, qu'il se traduit.
 */
export type PropertyAddressBlock = {
  street?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  postal_code?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /** TCK-633 — l'identifiant du référentiel, quand la ville ou le quartier a été CHOISI. */
  geo_city_id?: number | null;
  geo_neighborhood_id?: number | null;
};

const CLES_ADRESSE = [
  'street', 'quarter', 'city', 'region', 'country', 'postal_code', 'latitude', 'longitude',
  'geo_city_id', 'geo_neighborhood_id',
] as const;

/**
 * TCK-633 — ce que le formulaire porte et que le corps du bien ne porte JAMAIS : la région du
 * référentiel (un filtre de la liste des villes, sans colonne) et les équipements proposés (même
 * endpoint que `tag_ids`).
 */
const CLES_HORS_CORPS = ['tag_ids', 'tag_names', 'geo_region_id'] as const;

type CleHorsCorps = (typeof CLES_HORS_CORPS)[number];

type CleAdresseFormulaire = (typeof CLES_ADRESSE)[number];

/**
 * TCK-470 — les clés que le corps ne doit JAMAIS porter au premier niveau, écrites comme un
 * INTERDIT de typage et non comme un commentaire.
 *
 * ⚠ C'est la ligne qui aurait attrapé le défaut central de TCK-464 : `city` partait à plat, où
 * `StorePropertyRequest` ne la déclare pas, donc `validated()` la jetait — une création qui ne
 * renseignait que la ville n'écrivait aucune adresse. Un `as never` au point d'appel avait fait
 * taire le compilateur, et avec lui la seule chose qui pouvait le dire.
 *
 * `tag_ids` y figure pour la même raison : les tags ont leur propre endpoint
 * (`setPropertyTagsAction`), et `UpdatePropertyRequest` ne déclare pas la clé.
 */
type ClesInterditesAuPremierNiveau = {
  [K in CleAdresseFormulaire | CleHorsCorps]?: never;
};

type ChampsDuFormulaireHorsAdresse = Omit<
  PropertyFormPayload,
  CleAdresseFormulaire | CleHorsCorps
>;

type CleConditionnelleDuCorps = Extract<
  keyof ChampsDuFormulaireHorsAdresse,
  ConditionalFieldKey
>;

/**
 * Les champs du bien tels qu'ils partent réellement.
 *
 * Les clés conditionnelles y sont OPTIONNELLES (`sanitizeByType` peut les retirer — chemin de
 * création) et NULLABLES (elle peut les effacer — chemin d'édition, TCK-469). Les autres restent
 * ce que le schéma en dit.
 */
export type PropertyBodyFields = Omit<
  ChampsDuFormulaireHorsAdresse,
  CleConditionnelleDuCorps
> & {
  [K in CleConditionnelleDuCorps]?: ChampsDuFormulaireHorsAdresse[K] | null;
};

export type PropertyCreatePayload = PropertyBodyFields &
  ClesInterditesAuPremierNiveau & {
    status: 'draft';
    visibility: 'private';
    address?: PropertyAddressBlock;
    /**
     * TCK-997 (P15.06, P50.01) — le COMPTE du bailleur au nom duquel le personnel saisit le bien.
     * Absent, le bien est celui de l'agence (Q1). Hors du schéma du formulaire : l'édition ne
     * change jamais le titulaire (ADR-0036, amendement du 2026-10-19).
     */
    owner_id?: number;
    /**
     * TCK-1000 (P15.06, Q2) — ou le profil `draft` du bailleur INVITÉ, jamais avec `owner_id` : le
     * bien naît au nom de l'auteur et passe au bailleur quand il accepte l'invitation.
     */
    pending_owner_profile_id?: number;
  };

/** TCK-3633 — chaque clé est facultative : seules partent celles que la personne a modifiées. */
export type PropertyUpdatePayload = Partial<PropertyBodyFields> &
  ClesInterditesAuPremierNiveau & {
    address?: PropertyAddressBlock;
  };

function contexte(values: PropertyFormPayload): RelevanceContext {
  return { type: values.type, contract: values.contract_type, rentPeriod: values.rent_period };
}

/** Compose le bloc adresse. Rend `undefined` — et non un objet vide — si rien n'est renseigné. */
function blocAdresse(values: PropertyFormPayload): PropertyAddressBlock | undefined {
  const bloc: PropertyAddressBlock = {};
  const source = values as unknown as Record<string, unknown>;

  for (const cle of CLES_ADRESSE) {
    const valeur = source[cle];
    if (valeur === undefined || valeur === null || valeur === '') continue;
    if (cle === 'quarter') bloc.neighborhood = valeur as string;
    else (bloc as Record<string, unknown>)[cle] = valeur;
  }

  return Object.keys(bloc).length > 0 ? bloc : undefined;
}

/** Retire du corps les clés d'adresse et les tags — les deux ont leur propre chemin. */
function corpsDuBien(
  values: PropertyFormPayload,
  mode: SanitizeMode,
): PropertyBodyFields {
  const corps = sanitizeByType(
    { ...(values as unknown as Record<string, unknown>) },
    contexte(values),
    mode,
  );
  for (const cle of CLES_ADRESSE) delete corps[cle];
  for (const cle of CLES_HORS_CORPS) delete corps[cle];
  return corps as PropertyBodyFields;
}

/**
 * TCK-469 — la CRÉATION omet : on n'envoie pas ce qu'on n'a pas, et il n'existe aucune valeur
 * antérieure en base à effacer. Contrat inchangé, éprouvé par les tests d'AC4 de TCK-464.
 */
export function toCreatePayload(values: PropertyFormPayload): PropertyCreatePayload {
  const adresse = blocAdresse(values);

  return {
    ...corpsDuBien(values, 'omit'),
    // TCK-627 — TOUJOURS un brouillon privé. Publier est une seconde écriture
    // (`PUT …/visibility` → `PropertyController::publish`), qui décide seule du statut rendu :
    // `available` quand l'agence ne modère pas, `pending_review` quand elle modère. L'ancien
    // `pending_review` + `private` écrit ici ne publiait jamais rien chez un hôte solo.
    status: 'draft',
    visibility: 'private',
    ...(adresse ? { address: adresse } : {}),
  };
}

/**
 * TCK-997 — le bailleur choisi part en `owner_id` ; sans choix, la clé est ABSENTE du corps, et
 * l'API garde le bien au nom de son auteur. TCK-1000 — le bailleur invité part en
 * `pending_owner_profile_id`, et seulement sans `owner_id` (l'API refuse les deux ensemble).
 */
export function avecBailleur(
  payload: PropertyCreatePayload,
  ownerId: number | null,
  pendingOwnerProfileId: number | null = null,
): PropertyCreatePayload {
  if (ownerId !== null) return { ...payload, owner_id: ownerId };
  return pendingOwnerProfileId === null ? payload : { ...payload, pending_owner_profile_id: pendingOwnerProfileId };
}

/**
 * TCK-598 — les champs facultatifs du coût d'entrée et de la visite virtuelle qu'on peut VIDER
 * depuis la page d'édition. Même défaut que l'adresse (`withAddressErasures`) : un champ vidé sort
 * du schéma en `undefined`, donc OMIS du corps, et l'API garde l'ancienne valeur.
 */
export const CHAMPS_EFFACABLES_TCK598 = [
  'deposit_months',
  'advance_months',
  'agency_fee_months',
  'monthly_charges',
  'virtual_tour_url',
] as const;

/**
 * TCK-1353 (P149.01) — même défaut sur les nombres en liste (« Non précisé » rend `undefined`), la
 * description et la date de disponibilité. La liste complète est tenue face au schéma par
 * `champs-effaces.tck-1353.test.ts` : tout champ facultatif y est classé.
 */
export const CHAMPS_EFFACABLES = [
  ...CHAMPS_EFFACABLES_TCK598,
  'bedrooms',
  'bathrooms',
  'year_built',
  'floor_number',
  'parking_spaces',
  'total_floors',
  'description',
  'available_from',
  // TCK-1485 (P149.04) — la surface, depuis qu'un champ vidé sort du schéma sans valeur.
  'area',
] as const;

/**
 * Pose `null` sur chacun de ces champs que l'utilisateur a MODIFIÉ (`dirtyFields`) et laissé vide.
 * Un champ jamais touché reste omis : un enregistrement n'efface rien de ce que l'écran n'a pas
 * changé. Un `null` déjà posé par la matrice (contexte non pertinent) traverse intact.
 */
export function withClearedFields(
  corps: PropertyUpdatePayload,
  values: PropertyFormPayload,
  dirtyFields: Partial<Record<string, unknown>>,
): PropertyUpdatePayload {
  const sortie: Record<string, unknown> = { ...corps };
  const source = values as unknown as Record<string, unknown>;
  for (const cle of CHAMPS_EFFACABLES) {
    if (!dirtyFields[cle]) continue;
    if (source[cle] !== undefined && source[cle] !== '') continue;
    if (sortie[cle] === undefined) sortie[cle] = null;
  }
  return sortie as PropertyUpdatePayload;
}

/**
 * TCK-469 — l'ÉDITION efface : une valeur que le nouveau type ne justifie plus survivrait en base
 * sans plus aucune affordance pour la corriger depuis cet écran, le champ n'y étant plus rendu.
 * Le raisonnement complet est dans `field-matrix.ts`, au-dessus de `VALEUR_D_EFFACEMENT`.
 */
export function toUpdatePayload(values: PropertyFormPayload): PropertyUpdatePayload {
  const adresse = blocAdresse(values);

  return {
    ...corpsDuBien(values, 'erase'),
    ...(adresse ? { address: adresse } : {}),
  };
}

/** Les champs qui décident des autres : en changer un efface ceux qui n'ont plus lieu d'être (TCK-469). */
const CLES_DU_CONTEXTE = ['type', 'contract_type', 'rent_period'] as const;

/**
 * TCK-3633 (P303.04) — le corps de l'édition, réduit aux champs MODIFIÉS (`dirtyFields`) : renvoyé sans avoir été touché,
 * un prix changé entre-temps par un collègue reprenait son ancienne valeur.
 *
 * Changer le type, le contrat ou la période efface encore ce que le nouveau contexte ne justifie plus, touché ou non.
 * Un lieu et son identifiant ne disent qu'une chose, une position aussi : ils partent ensemble.
 */
export function corpsDesChampsModifies(
  values: PropertyFormPayload,
  dirtyFields: Readonly<Partial<Record<string, unknown>>>,
): PropertyUpdatePayload {
  const { address, ...bien } = toUpdatePayload(values);
  const modifie = (...cles: readonly string[]) => cles.some((cle) => Boolean(dirtyFields[cle]));
  const ctx = contexte(values);
  const contexteModifie = modifie(...CLES_DU_CONTEXTE);

  const corps = Object.fromEntries(
    Object.entries(bien).filter(([cle]) => modifie(cle) || (contexteModifie && estConditionnelle(cle) && !isFieldRelevant(cle, ctx))),
  );

  const partDeLAdresse: Record<keyof PropertyAddressBlock, boolean> = {
    street: modifie('street'),
    neighborhood: modifie('quarter'),
    city: modifie('city'),
    region: modifie('region'),
    country: modifie('country'),
    postal_code: modifie('postal_code'),
    latitude: modifie('latitude', 'longitude'),
    longitude: modifie('latitude', 'longitude'),
    geo_city_id: modifie('city', 'geo_city_id'),
    geo_neighborhood_id: modifie('quarter', 'geo_neighborhood_id'),
  };
  const adresse = Object.fromEntries(
    Object.entries(address ?? {}).filter(([cle]) => partDeLAdresse[cle as keyof PropertyAddressBlock]),
  ) as PropertyAddressBlock;

  return { ...(corps as Partial<PropertyBodyFields>), ...(Object.keys(adresse).length > 0 ? { address: adresse } : {}) };
}
