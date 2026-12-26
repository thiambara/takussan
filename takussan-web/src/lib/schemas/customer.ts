import { z } from 'zod';
import { lireNombre } from '@/lib/clavier';
import { requiredStringSchema } from './common';
import { msgValidation } from './messages';
import { customerStatusValues, idTypeValues, pipelineStageValues } from '@/lib/enums/customer';

/**
 * Customer (CRM) Zod schemas — TCK-042. Source of truth:
 * `docs/models-spec.md#7-customer` + `docs/models-spec.md#33-customernote`.
 */

// TCK-1039 — les listes de valeurs vivent dans `@/lib/enums/customer`, sans dépendance ; réexportées
// ici pour les formulaires. Un composant d'affichage les importe de là-bas, jamais d'ici.
export { customerStatusValues, pipelineStageValues, idTypeValues };

/**
 * TCK-921 — la langue des messages d'un client sans compte, celles de l'interface. `default` n'est
 * pas une valeur de l'API : l'option qui l'efface, que `normaliseCustomerForm` rend en `null`
 * (l'API replie alors sur `fr`).
 */
export const customerLocaleValues = ['fr', 'en', 'wo'] as const;
export const CUSTOMER_LOCALE_DEFAULT = 'default';

/** TCK-591 §5 — vocabulaire de `ContractType` et `PropertyType` (API), celui de la recherche publique. */
export const seekingContractTypeValues = ['sale', 'rent'] as const;
export const seekingPropertyTypeValues = [
  'apartment', 'house', 'villa', 'studio', 'room', 'land', 'office', 'shop',
  'warehouse', 'factory', 'farm', 'hotel', 'resort', 'garage', 'parking', 'other',
] as const;

// ADR-0135 — « 150 000 », « 150,000 » (l'anglais) et « 12,50 » se lisent ; au plus deux décimales, jamais négatif.
const montantOuVide = (v: string | undefined) => {
  if (v === undefined || v.trim() === '') return true;
  const n = lireNombre(v);
  return typeof n === 'number' && n >= 0 && Math.round(n * 100) === n * 100;
};
const montant = (v: string | undefined): number | null => {
  if (v === undefined || v.trim() === '') return null;
  const n = lireNombre(v);
  return typeof n === 'number' ? n : Number.NaN;
};

/**
 * Create / edit form. `email` and `phone` are both optional at the schema
 * level (a prospect may exist without them); the cross-field check
 * "au moins un des deux" is enforced in `reglesCroisees`.
 *
 * The schema is intentionally kept as a plain `ZodObject` (no chained
 * transforms) so the hook-form resolver typings stay compatible with
 * `useApiForm`. Raw values may be empty strings; they are normalised at
 * submit time via `normaliseCustomerForm`.
 */
// TCK-1905 (P195.09) — les bornes de longueur sont celles de `StoreCustomerRequest` et
// `UpdateCustomerRequest` (255, et 100 pour le numéro de pièce) : plus étroites ici, elles
// empêchaient de réenregistrer une fiche que l'API avait acceptée.
const champsDuClient = z
  .object({
    first_name: requiredStringSchema(msgValidation('common.firstNameRequired')).max(
      255,
      msgValidation('common.firstNameTooLong'),
    ),
    last_name: requiredStringSchema(msgValidation('common.lastNameRequired')).max(
      255,
      msgValidation('common.lastNameTooLong'),
    ),
    email: z
      .string()
      .max(255, msgValidation('common.emailTooLong'))
      .refine(
        (v) => v.trim() === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()),
        msgValidation('common.emailInvalid'),
      ),
    phone: z
      .string()
      .refine(
        (v) => v.trim() === '' || /^\+?[0-9\s().-]{8,20}$/.test(v.trim()),
        msgValidation('common.phoneInvalid'),
      ),
    occupation: z.string().max(255, msgValidation('customer.occupationTooLong')),
    pipeline_stage: z.enum(pipelineStageValues),
    status: z.enum(customerStatusValues),
    id_type: z.string().refine(
      (v) => v === '' || (idTypeValues as readonly string[]).includes(v),
      msgValidation('customer.idTypeInvalid'),
    ),
    id_number: z.string().max(100, msgValidation('customer.idNumberTooLong')),
    // TCK-953 — le masque du numéro déjà saisi (fiche en édition) : jamais envoyé. Un champ vide
    // veut dire « inchangé », et le numéro n'est exigé que si la fiche n'en porte pas encore.
    id_number_masked: z.string().nullable().optional(),
    locale: z.string().optional().refine(
      (v) => !v || v === CUSTOMER_LOCALE_DEFAULT || (customerLocaleValues as readonly string[]).includes(v),
      msgValidation('customer.localeInvalid'),
    ),
    // TCK-591 §5 — critères du prospect. Facultatifs ici (le formulaire compact ne les montre
    // pas) ; un champ vide part en `null` et EFFACE le critère côté API.
    seeking_contract_type: z.string().optional().refine(
      (v) => !v || v === 'any' || (seekingContractTypeValues as readonly string[]).includes(v),
      msgValidation('agentCrm.criteriaInvalid'),
    ),
    budget_min: z.string().optional().refine(montantOuVide, msgValidation('agentCrm.budgetInvalid')),
    budget_max: z.string().optional().refine(montantOuVide, msgValidation('agentCrm.budgetInvalid')),
    seeking_property_types: z.array(z.string()).optional(),
    seeking_cities: z.string().max(2000).optional(),
    seeking_neighborhoods: z.string().max(3000).optional(),
    min_bedrooms: z.string().optional().refine(
      (v) => v === undefined || v.trim() === '' || (/^\d{1,2}$/.test(v.trim()) && Number(v) <= 50),
      msgValidation('agentCrm.bedroomsInvalid'),
    ),
  });

const reglesCroisees = (contactExige: boolean) =>
  (data: z.infer<typeof champsDuClient>, ctx: z.RefinementCtx) => {
    if (contactExige && !data.email.trim() && !data.phone.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['email'],
        message: msgValidation('customer.emailOrPhone'),
      });
    }
    const min = montantOuVide(data.budget_min) ? montant(data.budget_min) : null;
    const max = montantOuVide(data.budget_max) ? montant(data.budget_max) : null;
    if (min !== null && max !== null && max < min) {
      ctx.addIssue({
        code: 'custom',
        path: ['budget_max'],
        message: msgValidation('agentCrm.budgetRange'),
      });
    }
    if (data.id_type && !data.id_number.trim() && !data.id_number_masked) {
      ctx.addIssue({
        code: 'custom',
        path: ['id_number'],
        message: msgValidation('customer.idNumberRequired'),
      });
    }
  };

export const customerFormSchema = champsDuClient.superRefine(reglesCroisees(true));

export type CustomerFormValues = z.infer<typeof customerFormSchema>;

/** Ce qu'une fiche lue oblige à garder rempli en édition : ce qui l'était. */
export function exigencesDeLaFiche(lue: Pick<CustomerFormValues, 'first_name' | 'last_name' | 'email' | 'phone'>) {
  return {
    first_name: lue.first_name.trim() !== '',
    last_name: lue.last_name.trim() !== '',
    contact: lue.email.trim() !== '' || lue.phone.trim() !== '',
  };
}

/**
 * P343.02 (TCK-3967) — le schéma de l'ÉDITION. L'application crée elle-même des fiches sans nom ou sans contact
 * (une demande signée d'un seul mot, un compte créé par téléphone) : exiger ce qui manquait déjà bloquait toute
 * autre modification. Vider ce qui était rempli reste refusé, comme à l'API.
 */
export function customerEditSchema(lue: CustomerFormValues): z.ZodType<CustomerFormValues> {
  const nom = (cle: 'first_name' | 'last_name', requis: string, tropLong: string) =>
    z
      .string()
      .refine((v) => v.trim() !== '' || (v === lue[cle] && !exigencesDeLaFiche(lue)[cle]), requis)
      .trim()
      .max(255, tropLong);

  return champsDuClient
    .extend({
      first_name: nom('first_name', msgValidation('common.firstNameRequired'), msgValidation('common.firstNameTooLong')),
      last_name: nom('last_name', msgValidation('common.lastNameRequired'), msgValidation('common.lastNameTooLong')),
    })
    .superRefine(reglesCroisees(exigencesDeLaFiche(lue).contact));
}

export interface CustomerFormPayload {
  first_name: string;
  last_name: string;
  email?: string | null;
  phone?: string | null;
  occupation?: string | null;
  /** Absente de « Modifier » de la fiche (TCK-2589, 8a) : l'étape se change depuis l'en-tête ; l'API la tient pour `sometimes`. */
  pipeline_stage?: (typeof pipelineStageValues)[number];
  /** TCK-1064 — absent à la création : l'API crée toujours un client `active`. */
  status?: (typeof customerStatusValues)[number];
  id_type?: (typeof idTypeValues)[number] | null;
  id_number?: string;
  /** TCK-921 — `null` efface la langue de la fiche. */
  locale?: (typeof customerLocaleValues)[number] | null;
  /** TCK-591 — `true` après un 409 `customer.duplicate` assumé (« Créer quand même »). */
  allow_duplicate?: boolean;
  /** TCK-2716 — la visite d'où naît la fiche : l'API la rattache dans la transaction de création. */
  property_visit_id?: number;
  seeking_contract_type?: (typeof seekingContractTypeValues)[number] | null;
  budget_min?: number | null;
  budget_max?: number | null;
  seeking_property_types?: string[] | null;
  seeking_cities?: string[] | null;
  seeking_neighborhoods?: string[] | null;
  min_bedrooms?: number | null;
}

/**
 * TCK-591 (verif-591 passe 2, N4) — les critères de recherche appartiennent au personnel de l'agence :
 * l'API ne les rend qu'à lui et ignore ceux qu'un autre appelant envoie.
 */
export const CRITERIA_KEYS = [
  'seeking_contract_type',
  'budget_min',
  'budget_max',
  'seeking_property_types',
  'seeking_cities',
  'seeking_neighborhoods',
  'min_bedrooms',
] as const;

/** TCK-1064 (P80.01) — le corps de création : `StoreCustomerRequest` n'a pas de règle `status`. */
export function sansStatut(payload: CustomerFormPayload): CustomerFormPayload {
  const { status: _status, ...reste } = payload;
  return reste;
}

/** Le corps sans les critères : pour qui ne les a pas lus, les envoyer vides les effacerait. */
export function sansCriteres<P extends Partial<CustomerFormPayload>>(payload: P): P {
  const copie: Partial<Record<keyof CustomerFormPayload, unknown>> = { ...payload };
  for (const cle of CRITERIA_KEYS) delete copie[cle];
  return copie as P;
}

/** « Dakar, Thiès » → `['Dakar', 'Thiès']` ; vide → `null` (le critère est effacé). */
function liste(v: string | undefined): string[] | null {
  const items = (v ?? '').split(',').map((s) => s.trim()).filter((s) => s.length > 0);
  return items.length > 0 ? Array.from(new Set(items)) : null;
}

/**
 * Normalise the UI-friendly form values (empty strings allowed) into the
 * backend payload (empty strings → undefined, email lower-cased).
 *
 * TCK-1347 (P149.02) — en édition, `initial` porte les valeurs de la fiche : `email`, `phone`,
 * `occupation` et `id_type` vidés alors qu'ils avaient une valeur partent à `null`, que l'API
 * écrit (`undefined` disparaît du JSON, et la fiche gardait l'ancienne valeur). `id_number` reste
 * omis tant qu'il est vide : le numéro masqué est gardé exprès.
 */
export function normaliseCustomerForm(
  values: CustomerFormValues,
  initial?: CustomerFormValues,
): CustomerFormPayload {
  const blank = (v: string | undefined) => {
    const t = (v ?? '').trim();
    return t.length === 0 ? undefined : t;
  };
  const efface = (cle: 'email' | 'phone' | 'occupation' | 'id_type'): null | undefined =>
    initial && blank(initial[cle]) !== undefined ? null : undefined;
  const idType =
    values.id_type && (idTypeValues as readonly string[]).includes(values.id_type)
      ? (values.id_type as (typeof idTypeValues)[number])
      : undefined;
  return {
    first_name: values.first_name.trim(),
    last_name: values.last_name.trim(),
    email: blank(values.email)?.toLowerCase() ?? efface('email'),
    phone: blank(values.phone) ?? efface('phone'),
    occupation: blank(values.occupation) ?? efface('occupation'),
    pipeline_stage: values.pipeline_stage,
    status: values.status,
    id_type: idType ?? efface('id_type'),
    id_number: blank(values.id_number),
    locale:
      values.locale && (customerLocaleValues as readonly string[]).includes(values.locale)
        ? (values.locale as (typeof customerLocaleValues)[number])
        : null,
    seeking_contract_type:
      values.seeking_contract_type
      && (seekingContractTypeValues as readonly string[]).includes(values.seeking_contract_type)
        ? (values.seeking_contract_type as (typeof seekingContractTypeValues)[number])
        : null,
    budget_min: montant(values.budget_min),
    budget_max: montant(values.budget_max),
    seeking_property_types:
      values.seeking_property_types && values.seeking_property_types.length > 0
        ? values.seeking_property_types
        : null,
    seeking_cities: liste(values.seeking_cities),
    seeking_neighborhoods: liste(values.seeking_neighborhoods),
    min_bedrooms: blank(values.min_bedrooms) === undefined ? null : Number(values.min_bedrooms),
  };
}

/**
 * TCK-3633 (P303.04) — le corps de l'édition, réduit à ce qui diffère de la fiche lue : renvoyé sans avoir été touché, un
 * budget changé entre-temps par un collègue reprenait son ancienne valeur. Les deux côtés passent par la même mise en
 * forme : une espace de trop dans la fiche n'est pas une modification.
 */
export function champsModifiesDuClient(values: CustomerFormValues, lues: CustomerFormValues): Partial<CustomerFormPayload> {
  const avant: Readonly<Record<string, unknown>> = { ...normaliseCustomerForm(lues, lues) };
  return Object.fromEntries(
    Object.entries(normaliseCustomerForm(values, lues)).filter(([cle, valeur]) => JSON.stringify(valeur) !== JSON.stringify(avant[cle])),
  );
}

/**
 * Timeline note (CustomerNote) — TCK-042 AC: notes horodatées et non
 * modifiables après création. The form only captures the body.
 */
export const customerNoteSchema = z.object({
  body: requiredStringSchema(msgValidation('customer.noteRequired')).max(
    5_000,
    msgValidation('customer.noteTooLong'),
  ),
});

export type CustomerNoteValues = z.infer<typeof customerNoteSchema>;
