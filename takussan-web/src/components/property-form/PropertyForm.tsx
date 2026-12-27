'use client';

// TCK-256 — « Inviter un nouveau propriétaire » vit dans le choix du bailleur de l'assistant de
// création (`ChoixDuBailleur`, TCK-1000), qui monte le `<InviteOwnerSheet>` partagé et lie le bien
// au profil invité par le second argument d'`onInvited`. Ce formulaire est celui de l'ÉDITION : il
// ne change jamais le titulaire (ADR-0036, amendement du 2026-10-19), et n'a pas de choix du bailleur.

import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { useFormState, useWatch } from 'react-hook-form';

import type { ContactsAEnregistrer } from '@/components/contact/ContactsSurPlaceDuBien';
import { useFloatingDockSlot } from '@/components/floating-dock';
import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { REQUETE_DE_LA_BARRE } from '@/components/layout/plein-ecran';
import { BarreDAction } from '@/components/ui/barre-d-action';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { fieldDensityScope } from '@/components/ui/field-density';
import {
  FormAmountInput,
  FormCheckbox,
  FormGlobalError,
  FormInput,
  FormSelect,
  FormTextarea,
  RelectureDuFormulaireContext,
} from '@/components/forms';
import { FormDatePicker } from '@/components/forms/FormDatePicker';
import { useApiForm } from '@/hooks/useApiForm';
import { useFormulaireRelu } from '@/hooks/useFormulaireRelu';
import { useAvertissementDepart } from '@/hooks/useAvertissementDepart';
import { useEcriture } from '@/hooks/useEcriture';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useDeclarerLEdition } from '@/lib/biens/edition-en-cours';
import { espaceDeLOnglet, type EspaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { retapesPendantLEnvoi } from '@/lib/saisie-relue';
import { ApiError } from '@/lib/api';
import {
  conditionValues,
  propertyFormSchema,
  titleTypeValues,
  type PropertyFormPayload,
  type PropertyFormValues,
} from '@/lib/schemas/property';
import {
  changePropertyTagsAction,
  updatePropertyAction,
} from '@/app/actions/dashboard-properties';
import type { PropertyDetail } from '@/types/property';
import type { Tag } from '@/types/tag';

import { areaLabelKey, isFieldRelevant, type RelevanceContext } from './field-matrix';
import {
  PROPERTY_ENUM_NAMESPACES,
  contractTypeOptions as fabriqueContractTypeOptions,
  propertyTypeOptions as fabriquePropertyTypeOptions,
  rentPeriodOptions as fabriqueRentPeriodOptions,
} from './options';
import {
  corpsDesChampsModifies,
  withClearedFields,
  type PropertyAddressBlock,
  type PropertyUpdatePayload,
} from './payload';
import { EntryCostFields } from './wizard/steps/StepPrix';
import { VirtualTourField } from './wizard/steps/StepFinition';
import { NombreEnListe } from './wizard/NombreEnListe';
import { ChampEquipements } from './ChampEquipements';
import { ChampsLieu } from './ChampsLieu';
import { ChampsPosition } from './ChampsPosition';

interface PropertyFormProps {
  readonly mode: 'edit';
  readonly property: PropertyDetail;
  /** Le catalogue d'équipements ; `null` : il n'a pas pu être lu (TCK-3382). */
  readonly tags?: Tag[] | null;
  /** Faux : la section qui le porte est montée mais cachée (TCK-3799). Sa barre d'enregistrement s'efface, sa saisie reste. */
  readonly affiche?: boolean;
  /** Rouvre la section qui le porte : un enregistrement lancé d'ailleurs a été refusé (TCK-3801). */
  readonly onMontrer?: () => void;
  /** Les contacts sur place de la même section : modifiés, ils partent après le bien (P331.04). */
  readonly contactsSurPlace?: RefObject<ContactsAEnregistrer | null>;
}

function toDefaults(property: PropertyDetail): PropertyFormValues {
  return {
    title: property.title ?? '',
    type: (property.type as PropertyFormValues['type']) ?? 'apartment',
    contract_type:
      (property.contract_type as PropertyFormValues['contract_type']) ?? 'rent',
    price: property.price,
    currency:
      (property.currency as PropertyFormValues['currency']) ?? 'XOF',
    rent_period:
      (property.rent_period as PropertyFormValues['rent_period']) ?? undefined,
    title_type:
      (property.title_type as PropertyFormValues['title_type']) ?? undefined,
    // TCK-508 — `''` = « Non précisé », qui part en `null` et efface. Une clé ABSENTE de la
    // lecture (hors `fields[properties]`) reste `undefined` : elle est alors omise du corps, et
    // n'efface pas en base un état que l'écran n'a jamais lu.
    condition: property.condition === undefined ? undefined : (property.condition ?? ''),
    available_from: property.available_from ?? undefined,
    city: property.location?.city ?? '',
    quarter: property.location?.quarter ?? '',
    region: property.location?.region ?? '',
    street: property.location?.street ?? '',
    postal_code: property.location?.postal_code ?? '',
    country: property.location?.country ?? '',
    latitude: property.location?.latitude ?? undefined,
    longitude: property.location?.longitude ?? undefined,
    // TCK-633 — les identifiants du référentiel lus sur le bien (`PropertyResource`, tâche 13). La
    // région n'en a pas côté bien : `ChampsLieu` la rapproche de son nom.
    geo_region_id: null,
    geo_city_id: property.location?.geo_city_id ?? null,
    geo_neighborhood_id: property.location?.geo_neighborhood_id ?? null,
    area: property.area ?? undefined,
    bedrooms: property.bedrooms ?? undefined,
    bathrooms: property.bathrooms ?? undefined,
    furnished: Boolean(property.furnished),
    year_built: property.year_built ?? undefined,
    parking_spaces: property.parking_spaces ?? undefined,
    floor_number: property.floor_number ?? undefined,
    total_floors: property.total_floors ?? undefined,
    description: property.description ?? '',
    // TCK-488 — les SEULS tags d'équipement. L'écran n'affiche que ceux-là
    // (`fetchTagsAction({ type: 'amenity' })`), et `SyncPropertyTagRequest` n'accepte que ceux-là :
    // composer la liste à partir de TOUS les tags du bien faisait 422 — avalé — à chaque
    // enregistrement d'un bien porteur d'un tag `feature`, ce que le seeder produit couramment.
    tag_ids: Array.isArray(property.tags)
      ? property.tags.filter((t) => t.type === 'amenity').map((t) => t.id)
      : [],
    // TCK-633 — les équipements proposés pendant CETTE édition ; ceux du bien sont dans `tag_ids`.
    tag_names: [],
    // TCK-598 — relus depuis le bloc calculé `entry_cost` : la ressource n'émet pas les quatre
    // colonnes au premier niveau. Un bloc `null` (rien de renseigné, ou pas une location
    // mensuelle) laisse les quatre champs vides.
    deposit_months: property.entry_cost?.deposit_months ?? undefined,
    advance_months: property.entry_cost?.advance_months ?? undefined,
    agency_fee_months: property.entry_cost?.agency_fee_months ?? undefined,
    monthly_charges: property.entry_cost?.monthly_charges ?? undefined,
    virtual_tour_url: property.virtual_tour_url ?? '',
  };
}

/**
 * TCK-464 — les cinq champs d'adresse TEXTE qu'on peut vider depuis cet écran, et la traduction
 * de leur clé de formulaire vers la clé du bloc `address` (cf. `payload.ts`).
 *
 * `city` en est délibérément absente : le schéma la rend requise, elle ne peut donc jamais
 * atteindre cette fonction vide. `latitude`/`longitude` aussi : aucune affordance de cet écran ne
 * les remet à vide (seul le clic sur la carte les modifie), donc aucun champ à couvrir ici.
 */
const CHAMPS_ADRESSE_EFFACABLES = [
  { formulaire: 'street', bloc: 'street' },
  { formulaire: 'quarter', bloc: 'neighborhood' },
  { formulaire: 'region', bloc: 'region' },
  { formulaire: 'postal_code', bloc: 'postal_code' },
  { formulaire: 'country', bloc: 'country' },
] as const satisfies readonly {
  formulaire: keyof PropertyFormPayload;
  bloc: keyof PropertyAddressBlock;
}[];

/**
 * `corpsDesChampsModifies` (payload.ts) OMET toute clé d'adresse vide — juste pour un champ jamais
 * rempli, faux pour un champ qu'on vient de VIDER : la clé omise ne dit rien au backend, qui
 * laisse alors l'ancienne valeur en base (charge héritée de TCK-464, reportée deux fois).
 *
 * `dirtyFields` (react-hook-form) est la SEULE source qui distingue les deux cas : un champ
 * revenu à vide APRÈS avoir été modifié est marqué `dirty`, un champ jamais touché ne l'est
 * jamais — alors que les deux valident au même résultat (`undefined`, après le `transform` du
 * schéma). Le backend accepte `null` sur ces colonnes : c'est ce qui efface réellement la valeur.
 *
 * ⚠ Cette fonction n'AJOUTE que des clés, jamais n'en retire : un champ déjà présent dans `address`
 * (rempli ou modifié vers une nouvelle valeur) traverse intact.
 */
function withAddressErasures(
  address: PropertyAddressBlock | undefined,
  values: PropertyFormPayload,
  dirtyFields: Partial<Record<string, unknown>>,
): PropertyAddressBlock | undefined {
  let bloc = address;
  for (const { formulaire, bloc: cleBloc } of CHAMPS_ADRESSE_EFFACABLES) {
    const toucheParUtilisateur = Boolean(dirtyFields[formulaire]);
    const estVide = !values[formulaire];
    if (toucheParUtilisateur && estVide) {
      bloc = { ...(bloc ?? {}), [cleBloc]: null };
    }
  }
  return bloc;
}

/**
 * TCK-633 — les équipements du bien, en `Tag` : ceux que le catalogue ne sert pas (une proposition
 * d'un autre utilisateur, en attente) gardent ainsi leur NOM dans la liste à puces au lieu de
 * disparaître de l'écran — et d'être détachés au prochain enregistrement.
 */
function equipementsDuBien(property: PropertyDetail): Tag[] {
  return (Array.isArray(property.tags) ? property.tags : [])
    .filter((t) => t.type === 'amenity')
    .map((t) => ({
      id: t.id, name: t.name, slug: t.slug, type: 'amenity', icon: t.icon ?? null, color: t.color ?? null,
      description: null, status: t.status,
    }));
}

/** Un lieu et son identifiant, une position : gardés ou suivis ensemble quand le bien se relit (TCK-3633). */
const CHAMPS_SOLIDAIRES = [
  ['region', 'geo_region_id'],
  ['city', 'geo_city_id'],
  ['quarter', 'geo_neighborhood_id'],
  ['latitude', 'longitude'],
] as const satisfies readonly (readonly (keyof PropertyFormValues)[])[];

/** Hauteur de la barre d'enregistrement (bordure + `pt-4` + bouton `lg` + `pb-4`), mesurée. */
const SAVE_BAR_HEIGHT_PX = 73;

export function PropertyForm({ property, tags = [], affiche = true, onMontrer, contactsSurPlace }: PropertyFormProps) {
  const t = useTranslations('property.form');
  // TCK-292 — les six vocabulaires d'enum viennent du dictionnaire ; `./options` ne porte plus que
  // l'espace de noms et la fabrique. Les hooks sont posés AVANT toute sortie anticipée.
  const tType = useTranslations(PROPERTY_ENUM_NAMESPACES.type);
  const tContractType = useTranslations(PROPERTY_ENUM_NAMESPACES.contractType);
  const tRentPeriod = useTranslations(PROPERTY_ENUM_NAMESPACES.rentPeriod);
  const tTitleType = useTranslations(PROPERTY_ENUM_NAMESPACES.titleType);
  const tCondition = useTranslations(PROPERTY_ENUM_NAMESPACES.condition);
  const router = useRouter();
  const ecrire = useEcriture('bien');
  const toast = useToast();
  const propertyTypeOptions = fabriquePropertyTypeOptions(tType);
  const contractTypeOptions = fabriqueContractTypeOptions(tContractType);
  const rentPeriodOptions = fabriqueRentPeriodOptions(tRentPeriod);
  const titleTypeOptions = titleTypeValues.map((v) => ({ value: v, label: tTitleType(v) }));
  const conditionOptions = [
    { value: '', label: t('fields.conditionUnset') },
    ...conditionValues.map((v) => ({ value: v, label: tCondition(v) })),
  ];
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  // Le bien est enregistré, et ce qui devait le suivre a été refusé : ses équipements, ou ses contacts sur place.
  const [resteARefaire, setResteARefaire] = useState<string | null>(null);
  // La barre d'enregistrement colle au bas de l'écran : elle revendique le bord bas auprès du
  // dock, sans quoi la bulle de messagerie recouvrait « Enregistrer les modifications » à 390
  // comme à 1366 px (mesuré le 2026-09-16). Sous `md`, rien ne colle ici (TCK-3145) : le bord bas est à la coque.
  const telephone = useMatchesMedia(REQUETE_DE_LA_BARRE);
  const saveBar = useFloatingDockSlot({
    id: 'property-form-save-bar',
    corner: 'bottom-full',
    height: SAVE_BAR_HEIGHT_PX,
    enabled: !telephone && affiche,
    safeAreaInset: 'calc(var(--spacing) * 4 + env(safe-area-inset-bottom))',
  });

  // TCK-3724 — l'espace de l'enregistrement en cours : le bien et ses équipements partent sous le même, reprise comprise.
  const espaceDeLEnvoi = useRef<EspaceDeLOnglet>(null);
  // TCK-3801 (P331.05) — un enregistrement demandé par un geste de l'en-tête (« Enregistrer et publier ») reste sur la page.
  const surPlace = useRef({ demande: false, abouti: false });
  const lues = toDefaults(property);
  const departDesEquipements = useRef<readonly number[]>(lues.tag_ids ?? []);
  // P378.01 (TCK-4078) — la saisie telle qu'elle est partie : ce qui a été tapé depuis n'est pas enregistré.
  const partie = useRef<PropertyFormValues>(lues);
  const { form, isSubmitting, globalError, handleSubmit, clearGlobalError } =
    useApiForm<PropertyFormValues, PropertyDetail>({
      schema: propertyFormSchema,
      defaultValues: lues,
      onSubmit: async (values) => {
        setSuccessMessage(null);
        setResteARefaire(null);
        partie.current = structuredClone(form.getValues());
        const payload = values as unknown as PropertyFormPayload;
        const basePayload = corpsDesChampsModifies(payload, form.formState.dirtyFields);
        const address = withAddressErasures(
          basePayload.address,
          payload,
          form.formState.dirtyFields,
        );
        const finalPayload: PropertyUpdatePayload = withClearedFields(
          { ...basePayload, ...(address ? { address } : {}) },
          payload,
          form.formState.dirtyFields as Partial<Record<string, unknown>>,
        );
        const espace = espaceDeLEnvoi.current ?? espaceDeLOnglet();
        const result = await ecrire(() => updatePropertyAction(property.id, finalPayload, espace), { ids: [property.id], relirePage: false });
        if (!result.ok) {
          throw new ApiError(result.status ?? 500, {
            message: result.message,
            errors: result.errors,
          });
        }
        espaceDeLEnvoi.current = espace;
        return result.data as PropertyDetail;
      },
      onSuccess: async (result) => {
        if (!result?.id) {
          if (!surPlace.current.demande) router.push('/app/properties');
          surPlace.current.abouti = true;
          router.refresh();
          return;
        }
        const pid = result.id;
        const values = form.getValues() as unknown as PropertyFormPayload;

        // TCK-488 — les équipements, quand la matrice leur reconnaît un objet pour ce type.
        //
        // Trois écarts fermés d'un coup, et ils se tenaient : la liste ne partait QUE non vide
        // (décocher le dernier équipement ne l'enlevait donc jamais), son résultat n'était PAS lu
        // (contrainte 3 de TCK-464 : « leur échec doit être affiché »), et le parcours de création,
        // lui, testait déjà `r.ok` — deux écrans, deux comportements pour le même geste.
        //
        // ⚠ La liste ne part pas du tout quand la section n'est pas rendue : `tag_ids` est
        // délibérément absent de la table d'effacement de TCK-469, il reste omis dans les deux
        // modes. Un changement de type ne détache donc rien.
        const contexteCourant: RelevanceContext = {
          type: values.type,
          contract: values.contract_type,
        };
        let statutRendu = result.status;
        // P330.05 — les ajouts et les retraits, comptés depuis la liste d'où la personne est partie, même si le bien a été
        // relu depuis : ce qu'un collègue a ajouté ou retiré entre-temps reste.
        const depart = departDesEquipements.current;
        const choisis = values.tag_ids ?? [];
        const gestes = {
          ajoutes: choisis.filter((x) => !depart.includes(x)),
          retires: depart.filter((x) => !choisis.includes(x)),
          noms: values.tag_names ?? [],
        };
        const equipementsModifies = gestes.ajoutes.length + gestes.retires.length + gestes.noms.length > 0;
        if (equipementsModifies && isFieldRelevant('tag_ids', contexteCourant)) {
          const resultatTags = await ecrire(() => changePropertyTagsAction(pid, gestes, espaceDeLEnvoi.current), { ids: [pid], relirePage: false });
          if (!resultatTags.ok) {
            // Le bien EST enregistré : quitter la page ou parler d'échec enverrait ressaisir des
            // modifications déjà en base. On reste ici, c'est d'ici qu'on réessaie.
            setResteARefaire(t('amenities.saveFailed'));
            return;
          }
          statutRendu = resultatTags.data?.status ?? statutRendu;
        }
        const contactsEnregistres = (await contactsSurPlace?.current?.enregistrer(espaceDeLEnvoi.current)) ?? true;
        espaceDeLEnvoi.current = null;

        if (property.status !== 'pending_review' && statutRendu === 'pending_review') {
          // TCK-3361 (P279.07) — l'agence modère : la retouche a retiré l'annonce du site (ADR-0043). Dit par un toast, que
          // porte la coque : le message sur place partirait avec la page.
          toast.add({ title: t('updatedOffline'), type: 'success', timeout: 10000 });
        } else if (contactsEnregistres) {
          setSuccessMessage(t('updated'));
        }
        // Sur place, ce qui vient de partir n'est plus une modification : la base des champs suit.
        // P330.05 — le départ des équipements aussi, sans attendre que le bien soit relu.
        // P378.01 — un champ retapé pendant l'envoi reste une modification, et la page reste pour lui.
        const envoyee = { ...partie.current, tag_ids: values.tag_ids, tag_names: values.tag_names } as PropertyFormValues;
        const retapes = retapesPendantLEnvoi(form.getValues(), envoyee);
        if (surPlace.current.demande || !contactsEnregistres || Object.keys(retapes).length > 0) {
          form.reset(envoyee, { keepFieldsRef: true });
          for (const [cle, valeur] of Object.entries(retapes)) {
            form.setValue(cle as keyof PropertyFormValues, valeur as never, { shouldDirty: true });
          }
          departDesEquipements.current = choisis;
        } else router.push('/app/properties');
        // P331.04 — contacts refusés : la page reste, leur saisie aussi, et leur bloc en dit la raison.
        if (!contactsEnregistres) setResteARefaire(t('contactsSaveFailed'));
        surPlace.current.abouti = contactsEnregistres;
        router.refresh();
      },
    });

  const { control, formState } = form;
  // TCK-3633 (P303.04) — un champ non touché suit le bien relu ; touché et changé ailleurs, il le dit sous lui.
  const relecture = useFormulaireRelu({ form, lues, identite: property.id, solidaires: CHAMPS_SOLIDAIRES });
  // Par son contenu : un simple rendu ne doit pas ramener le départ d'avant un enregistrement sur place.
  const departRelu = JSON.stringify(relecture.departDe('tag_ids') ?? []);
  useEffect(() => {
    departDesEquipements.current = JSON.parse(departRelu) as readonly number[];
  }, [departRelu]);
  const dirtyCount = Object.keys(formState.dirtyFields).length;
  // P08.06 (TCK-755) — avertir avant de quitter la page, seulement quand le formulaire est modifié.
  // `useFormState` et non `form.formState` lu au rendu : compilé, la lecture resterait figée (TCK-571).
  const { isDirty } = useFormState({ control: form.control });
  useAvertissementDepart(isDirty);
  useDeclarerLEdition(property.id, isDirty, {
    enregistrer: async () => {
      surPlace.current = { demande: true, abouti: false };
      await handleSubmit();
      const { abouti } = surPlace.current;
      surPlace.current = { demande: false, abouti: false };
      return abouti;
    },
    montrer: () => onMontrer?.(),
  });
  // TCK-3145 (P259.01) — la règle de `PiedDEnregistrement` (TCK-2635) : au téléphone, tant qu'il y a des modifications,
  // « Enregistrer » est dans la barre d'action de la coque, à la place des onglets et des gestes du bien.
  const idFormulaire = useId();
  const enBarre = telephone && isDirty && affiche;
  // TCK-564 — `useWatch`, jamais `watch()` lu pendant le rendu (cf. `wizard/steps/StepBien.tsx`).
  // Dans les étapes du parcours, une lecture `watch()` restait figée une fois compilée. Ici, dans
  // l'HÔTE du formulaire, elle ne l'est pas aujourd'hui — mais seulement parce que la sortie du
  // compilateur la laisse hors de tout bloc mémoïsé, ce qui n'est pas un contrat : dans
  // `AgencyConfigForm`, la même lecture d'hôte tombe dans un bloc mis en cache, et l'avertissement
  // de changement de devise n'y apparaît jamais (mesuré par exécution, compilateur actif, le
  // 2026-09-23). La devise, elle, décide des décimales du prix. TCK-633 — la position et les
  // équipements sont lus par leurs propres champs (`ChampsPosition`, `ChampEquipements`).
  const [typeDuBien, contractType, descriptionSaisie, devise, periode] = useWatch({
    control,
    name: ['type', 'contract_type', 'description', 'currency', 'rent_period'],
  });
  const description = descriptionSaisie ?? '';
  const ctx: RelevanceContext = { type: typeDuBien, contract: contractType, rentPeriod: periode };

  // En portail dans la coque, la barre est hors du `<form>` : le bouton le nomme.
  const enregistrer = (
    <Button type="submit" form={idFormulaire} disabled={isSubmitting} size={enBarre ? 'default' : 'lg'}>
      {isSubmitting ? (
        <>
          <Loader2 className="animate-spin" aria-hidden="true" />
          <span>{t('footer.saving')}</span>
        </>
      ) : (
        <span>{t('footer.saveChanges')}</span>
      )}
    </Button>
  );

  return (
    /* TCK-468 — même portée de densité que le parcours de publication : les deux écrans qui
       portent des champs ET des pastilles répondent au même régime (44 px). */
    <RelectureDuFormulaireContext.Provider value={relecture}>
    <form id={idFormulaire} onSubmit={handleSubmit} className="space-y-8" noValidate {...fieldDensityScope()}>
      <FormGlobalError>
        {globalError ? (
          <span className="flex items-center justify-between gap-4">
            <span>{globalError}</span>
            <button
              type="button"
              onClick={clearGlobalError}
              className="text-xs underline"
            >
              {t('close')}
            </button>
          </span>
        ) : null}
      </FormGlobalError>
      {successMessage ? (
        <p
          role="status"
          className="rounded-md border border-success/30 bg-success/10 px-4 py-3 text-sm font-medium text-success"
        >
          {successMessage}
        </p>
      ) : null}
      {resteARefaire ? (
        <p
          role="status"
          className="rounded-md border border-warning/30 bg-warning/10 px-4 py-3 text-sm font-medium text-warning-foreground"
        >
          {resteARefaire}
        </p>
      ) : null}

      {/* ── Section 1 : Informations générales ── */}
      <section className="rounded-xl bg-card p-6 space-y-4">
        <header>
          <h2 className="text-base font-semibold text-foreground">{t('general.title')}</h2>
          <p className="text-xs text-muted-foreground">{t('general.hint')}</p>
        </header>
        <FormInput
          control={control}
          name="title"
          label={t('fields.title')}
          required
          profil="phrase"
          placeholder={t('fields.titlePlaceholder')}
          maxLength={255}
        />
        <div className="grid gap-4 md:grid-cols-2">
          <FormSelect
            control={control}
            name="type"
            label={t('fields.type')}
            required
            options={propertyTypeOptions}
          />
          <FormSelect
            control={control}
            name="contract_type"
            label={t('fields.contract')}
            required
            options={contractTypeOptions}
          />
        </div>
      </section>

      {/* ── Section 2 : Prix ── */}
      <section className="rounded-xl bg-card p-6 space-y-4">
        <header>
          <h2 className="text-base font-semibold text-foreground">{t('price.title')}</h2>
          <p className="text-xs text-muted-foreground">
            {t(contractType === 'rent' ? 'price.hintRent' : 'price.hintSale')}
          </p>
        </header>
        {/* TCK-633 — la devise ne se choisit plus : le prix se publie en francs CFA (ADR-0061). */}
        <div className="grid gap-4 md:grid-cols-2">
          <FormAmountInput
            control={control}
            name="price"
            label={t('fields.price')}
            required
            currency={devise}
            example={150_000}
          />
          {contractType === 'rent' ? (
            <FormSelect
              control={control}
              name="rent_period"
              label={t('fields.period')}
              options={rentPeriodOptions}
              placeholder={t('fields.periodPlaceholder')}
            />
          ) : (
            <div />
          )}
        </div>
        {/* TCK-598 (V9) — d'une location mensuelle seulement : la matrice décide, ici comme à
            l'envoi (où elle efface ces champs hors contexte). */}
        {isFieldRelevant('deposit_months', ctx) ? (
          <EntryCostFields form={form} devise={devise} fraisDAgence={property.agency?.kind !== 'individual'} />
        ) : null}
      </section>

      {/* ── Section 3 : Localisation / Adresse ── */}
      <section className="rounded-xl bg-card p-6 space-y-4">
        <header>
          <h2 className="text-base font-semibold text-foreground">{t('location.title')}</h2>
          <p className="text-xs text-muted-foreground">{t('location.hintFull')}</p>
        </header>
        {/* TCK-633 (AC9) — région, ville et quartier choisis dans le référentiel, comme au parcours. */}
        <div className="grid gap-4 md:grid-cols-3">
          <ChampsLieu form={form} />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <FormInput
            control={control}
            name="street"
            label={t('fields.street')}
            profil="lieu"
            placeholder={t('fields.streetPlaceholder')}
          />
          <FormInput
            control={control}
            name="postal_code"
            label={t('fields.postalCode')}
            profil="mots"
            placeholder="10700"
          />
          <FormInput
            control={control}
            name="country"
            label={t('fields.country')}
            profil="mots"
            placeholder={t('fields.countryPlaceholder')}
            maxLength={2}
          />
        </div>
        {/* TCK-633 (AC9) — position collée, latitude et longitude visibles et modifiables. */}
        <ChampsPosition form={form} indiceCarte={t('location.mapHint')} />
      </section>

      {/*
        ── Section 4 : Caractéristiques ──
        TCK-464 — chaque champ conditionnel demande à `isFieldRelevant` (field-matrix.ts), la
        SEULE source de vérité, partagée avec le parcours de création et la sérialisation du
        payload. Aucune condition sur `type`/`contract_type` ne s'écrit ici en clair : une
        deuxième version de la règle est celle qui finit par diverger (cf. l'en-tête de la
        matrice).
      */}
      <section className="rounded-xl bg-card p-6 space-y-4">
        <header>
          <h2 className="text-base font-semibold text-foreground">{t('features.title')}</h2>
          <p className="text-xs text-muted-foreground">{t('features.hintFull')}</p>
        </header>
        <div className="grid gap-4 md:grid-cols-3">
          {isFieldRelevant('area', ctx) ? (
            <FormInput
              control={control}
              name="area"
              // TCK-488 — un terrain se mesure en surface de PARCELLE, un logement en surface
              // HABITABLE : `areaLabelKey` porte la distinction, et le parcours l'appliquait déjà.
              label={t(areaLabelKey(ctx.type))}
              profil="entier"
              placeholder={t('fields.areaPlaceholder')}
              min={0}
            />
          ) : null}
          {isFieldRelevant('bedrooms', ctx) ? (
            <NombreEnListe form={form} name="bedrooms" label={t('fields.bedrooms')} />
          ) : null}
          {isFieldRelevant('bathrooms', ctx) ? (
            <NombreEnListe form={form} name="bathrooms" label={t('fields.bathrooms')} />
          ) : null}
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {isFieldRelevant('floor_number', ctx) ? (
            <NombreEnListe form={form} name="floor_number" label={t('fields.floorNumber')} />
          ) : null}
          {isFieldRelevant('total_floors', ctx) ? (
            <NombreEnListe form={form} name="total_floors" label={t('fields.totalFloors')} />
          ) : null}
          {isFieldRelevant('year_built', ctx) ? (
            <NombreEnListe form={form} name="year_built" label={t('fields.yearBuilt')} />
          ) : null}
          {isFieldRelevant('parking_spaces', ctx) ? (
            <NombreEnListe form={form} name="parking_spaces" label={t('fields.parking')} />
          ) : null}
        </div>
        {isFieldRelevant('furnished', ctx) ? (
          <FormCheckbox control={control} name="furnished" label={t('fields.furnished')} />
        ) : null}
        {isFieldRelevant('title_type', ctx) ? (
          <FormSelect
            control={control}
            name="title_type"
            label={t('fields.titleType')}
            options={titleTypeOptions}
          />
        ) : null}
        {isFieldRelevant('condition', ctx) ? (
          <FormSelect
            control={control}
            name="condition"
            label={t('fields.condition')}
            options={conditionOptions}
          />
        ) : null}
        {isFieldRelevant('available_from', ctx) ? (
          <FormDatePicker
            control={control}
            name="available_from"
            label={t('fields.availableFrom')}
          />
        ) : null}
      </section>

      {/* ── Section 5 : Description ── */}
      <section className="rounded-xl bg-card p-6 space-y-4">
        <header>
          <h2 className="text-base font-semibold text-foreground">{t('description.title')}</h2>
          <p className="text-xs text-muted-foreground">{t('description.hint')}</p>
        </header>
        <FormTextarea
          control={control}
          name="description"
          label={t('fields.description')}
          profil="texte-long"
          rows={6}
          placeholder={t('fields.descriptionPlaceholder')}
        />
        <p className="text-right text-xs text-muted-foreground">
          {t('description.counter', { count: description.length })}
        </p>
        <VirtualTourField form={form} />
      </section>

      {/* ── Section 6 : Équipements / Tags ──
        TCK-488 — les équipements seedés sont domestiques : les proposer sur un terrain, un garage
        ou un parking n'offre aucun choix pertinent. Le parcours de publication le gardait déjà
        (`StepCaracteristiques`), l'édition ne le gardait pas — alors que l'AC2 de TCK-464 exigeait
        la vérification « à la création ET à l'édition ».
        TCK-633 (AC10) — une liste à puces, rendue même sans catalogue : un équipement inconnu se
        propose (`tag_names`). Le libellé du champ est la consigne : le titre de section le nomme. */}
      {isFieldRelevant('tag_ids', ctx) ? (
        <section className="rounded-xl bg-card p-6 space-y-4">
          <header>
            <h2 className="text-base font-semibold text-foreground">{t('amenities.title')}</h2>
          </header>
          <ChampEquipements
            form={form}
            tags={tags}
            attaches={equipementsDuBien(property)}
            label={t('amenities.hint')}
          />
        </section>
      ) : null}

      <div
        data-slot="pied-du-formulaire"
        style={telephone ? undefined : { paddingBottom: saveBar.paddingBottom }}
        className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 md:sticky md:bottom-0 md:z-10 md:bg-background/95 md:backdrop-blur md:supports-[backdrop-filter]:bg-background/80"
      >
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {dirtyCount > 0 ? t('footer.dirty', { count: dirtyCount }) : t('footer.noChanges')}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={() => router.back()}
            disabled={isSubmitting}
          >
            {t('footer.cancel')}
          </Button>
          {enBarre ? null : enregistrer}
        </div>
      </div>
      {enBarre ? (
        <>
          <DeclarerEnTete formulaire />
          <BarreDAction>{enregistrer}</BarreDAction>
        </>
      ) : null}
    </form>
    </RelectureDuFormulaireContext.Provider>
  );
}
