'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Controller, useFormState, useWatch, type Control, type FieldPath, type UseFormReturn } from 'react-hook-form';
import { FileSignature, Info } from 'lucide-react';
import { useApiForm } from '@/hooks/useApiForm';
import { useAvertissementDepart } from '@/hooks/useAvertissementDepart';
import { useFinDEnvoi } from '@/hooks/useFinDEnvoi';
import { useWizardDraft } from '@/hooks/useWizardDraft';
import { EchecDuBrouillon } from '@/components/wizard/EchecDuBrouillon';
import { BrouillonEfface, BrouillonRepris, EffacerCeBrouillon } from '@/components/wizard/BrouillonRepris';
import { serialiserEtatBrouillon } from '@/hooks/useAutosaveBrouillon';
import { Button } from '@/components/ui/button';
import { BarreDAction } from '@/components/ui/barre-d-action';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EchecDeLecture, ErreurDeLecture } from '@/components/feedback';
import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  FormAmountInput,
  FormInput,
  FormSelect,
  FormTextarea,
  FormGlobalError,
} from '@/components/forms';
import { CommissionNonReglee } from '@/components/commission/CommissionNonReglee';
import { FormDatePicker } from '@/components/forms/FormDatePicker';
import {
  useBienNommePourUnBail,
  useCreateLease,
  useDemanderLaSignature,
  useLeaseCustomer,
  useLeaseCustomerOptions,
  useLeaseDefaults,
  useLeasePropertyOptions,
} from '@/lib/queries/leases';
import { useBooking } from '@/lib/queries/bookings';
import { createLeaseSchema, createLeaseSchemaDuPersonnel, MOIS_D_ENTREE, type CreateLeaseFormValues } from '@/lib/schemas/lease';
import { messageErreurApi } from '@/lib/api';
import { lectureManquante, natureDeLErreur } from '@/lib/nature-de-l-erreur';
import { commissionDeVente } from '@/lib/commission-de-vente';
import { moisDeLaPremiereEcheance, partDuMoisDEntree, totalALEntreeDuBail } from '@/lib/cout-d-entree';
import { formatCurrency } from '@/lib/format';
import type { FormatDateOptions } from '@/lib/format';
import type { Locale } from '@/i18n/config';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { nomAffichable } from '@/lib/identite';
import type { Booking } from '@/types/booking';
// TCK-2878 — ce que le bail reprend d'une candidature (loyer, caution, terme).
import { candidatureClose, termesDuBailRepris } from '@/lib/reservations/candidature';
import type { CustomerListItem } from '@/types/customer';
import type { DeclarationDeReprise as Declaration, LeaseDefaults, SourceDuDefaut } from '@/types/lease';
import { aujourdhuiADakar } from './fiche/CartesDuBail';
import { DeclarationDeReprise, useDeclarationDeReprise } from './reprise/DeclarationDeReprise';
import { questionALaCreation, SANS_REPONSE } from './reprise/question';
import type { PropertyListItem } from '@/types/property';
import { CreationRapideDuLocataire, type LocataireRetenu } from './creation/CreationRapideDuLocataire';
import { VisitesAvantSignature } from '@/components/demandes/VisitesAvantSignature';
import { PasAPasDeMois } from './creation/PasAPasDeMois';
import { CarteDeRecapitulatif, ReglagesAppliques, VignetteDuBien } from './creation/RecapitulatifDuBail';
import { InitialesDuLocataire, LigneChoisie } from './creation/LigneChoisie';
import { initiales } from '@/lib/fiche-publique';
import { formaterTelephone } from '@/lib/phone';
import { ReperesDEtapes } from './creation/ReperesDEtapes';
import { SectionDuBail, TitreDeBloc } from './creation/SectionDuBail';
import { TotalALEntreeDuBail } from './creation/TotalALEntreeDuBail';
import { ApercuDuContrat } from './creation/ApercuDuContrat';
import { SejoursSousLeBail } from './SejoursSousLeBail';
import { cleDuBrouillonDeBail, usePoserLeBrouillon } from './creation/BrouillonDuBail';
import { lienVersLesReglagesDepuisLeBail, type RetourAuBail } from '@/lib/agence/retour-au-bail';

/**
 * ⚠ Ce formulaire emploie un VOCABULAIRE DIFFÉRENT de `LeaseDetail` pour le même enum
 * (« Location résidentielle » ici, « Bail d'habitation » là-bas). TCK-292 ne change AUCUN rendu :
 * les deux tables sont donc conservées telles quelles, sous `lease.form.typeOptions.*` et
 * `lease.types.*`. Les fusionner est une décision produit, pas un arbitrage de ce ticket.
 * TCK-2643 — le récapitulatif de l'étape « Vérifier » emploie `lease.types.*`, comme la maquette.
 */
const LEASE_TYPES = ['residential_rent', 'commercial_rent', 'seasonal_rent', 'sale'] as const;

const PAYMENT_FREQUENCIES = ['monthly', 'quarterly', 'yearly'] as const;

import { CURRENCY_METADATA } from '@/lib/format/currency';

/**
 * TCK-2643 — les quatre étapes du téléphone, et les champs que « Continuer » valide avant de passer
 * à la suivante. L'étape « Vérifier » ne porte aucun champ : elle relit.
 */
/** « 1 déc. 2026 » : le jour sans zéro, comme la maquette (`DATE_COURTE` écrit « 01 déc. 2026 »). */
const DATE_DU_BAIL: FormatDateOptions = { day: 'numeric', month: 'short', year: 'numeric' };

const ETAPES = ['bien', 'locataire', 'conditions', 'verifier'] as const;
const CHAMPS_DES_ETAPES: readonly (readonly FieldPath<CreateLeaseFormValues>[])[] = [
  ['property_id'],
  ['tenant_id'],
  [
    'type',
    'start_date',
    'end_date',
    'monthly_rent',
    'sale_price',
    'monthly_charges',
    'deposit_amount',
    'payment_frequency',
    'payment_day',
    'entry_month_billing',
    'late_fee_percent',
    'late_fee_grace_days',
    'early_termination_penalty_months',
    'notice_period_days',
    'commission_amount',
    'terms',
    'special_conditions',
  ],
  [],
];
const ETAPE_VERIFIER = 3;

/** Les termes qu'une vente n'a pas : ni loyer, ni charges, ni pénalité de loyer, ni indemnité de départ, ni préavis (TCK-2912), ni fin (ADR-0151 § 2). */
const TERMES_DE_LOCATION = ['monthly_rent', 'monthly_charges', 'late_fee_percent', 'late_fee_grace_days', 'early_termination_penalty_months', 'notice_period_days', 'end_date', 'entry_month_billing'] as const;

/** Le bail tel que la création l'envoie — et que l'aperçu du contrat le reçoit (TCK-2912) : une vente sans terme de location, une location sans prix de vente (TCK-4092). */
function corpsDuBail(values: CreateLeaseFormValues): CreateLeaseFormValues & { readonly commission_amount?: number } {
  const corps = { ...values, commission_amount: values.commission_amount ?? undefined };
  return values.type === 'sale' ? { ...corps, ...Object.fromEntries(TERMES_DE_LOCATION.map((nom) => [nom, undefined])) } : { ...corps, sale_price: undefined };
}

/** TCK-2912 — ce que le brouillon garde : les seuls champs SAISIS (jamais un préremplissage, TCK-566), et l'étape. */
type BrouillonDuBail = { readonly valeurs: Partial<CreateLeaseFormValues> };

interface CreateLeaseFormProps {
  /**
   * P48.03 (TCK-2352) — `/app/leases/new?booking_id=…` : le bail tiré d'une candidature. Le bien,
   * le locataire (le client de la réservation), les dates et le loyer se préremplissent, et
   * `booking_id` part avec le bail : l'API refuse un autre locataire, et passe la réservation à
   * `completed`, ce qui libère ses nuits.
   */
  readonly bookingId?: number;
  /**
   * TCK-2643 — `/app/leases/new?property=…` : venu de la fiche du bien (TCK-2639), le bien est
   * préchoisi. Retenu s'il figure parmi les biens proposés, ou s'il est « Loué » sans bail en cours
   * (TCK-3604) : le sélecteur le montre alors aussi. Sinon le formulaire dit pourquoi il ne l'est pas.
   */
  readonly propertyId?: number;
  /** TCK-2643 — `?customer=…` : le locataire préchoisi (lu par son identifiant, `useLeaseCustomer`). */
  readonly customerId?: number;
  /** Décision 8 — le personnel de l'agence crée un locataire sans quitter le bail. */
  readonly personnel?: boolean;
  /** Où ramène « ✕ » au téléphone (la fiche du bien quand on en vient). */
  readonly retour?: string;
}

export function CreateLeaseForm({ bookingId, propertyId, customerId, personnel = false, retour = '/app/leases' }: CreateLeaseFormProps = {}) {
  const commun = {
    personnel,
    retour,
    cleDuBrouillon: cleDuBrouillonDeBail({ bookingId, propertyId, customerId }),
    // TCK-2921 — l'adresse du bail, en identifiants : « Reprendre le bail » la reconstruit.
    idsDuBail: { bookingId, propertyId, customerId },
  };
  if (bookingId) {
    return <CreateLeaseFormDepuisReservation bookingId={bookingId} {...commun} />;
  }
  if (customerId) {
    return <CreateLeaseFormAvecLocataire customerId={customerId} propertyId={propertyId} {...commun} />;
  }
  return <AiguillageDuBien propertyId={propertyId} {...commun} />;
}

interface Commun {
  readonly personnel: boolean;
  readonly retour: string;
  readonly locatairePrechoisi?: number;
  /** TCK-2912 — la clé du brouillon, dérivée de l'adresse seule (`cleDuBrouillonDeBail`). */
  readonly cleDuBrouillon: string;
  /** TCK-2921 — les identifiants de l'adresse du bail, portés vers les réglages pour y revenir. */
  readonly idsDuBail: RetourAuBail;
}

function AiguillageDuBien({ propertyId, ...commun }: { readonly propertyId?: number } & Commun) {
  if (propertyId) {
    return <CreateLeaseFormDepuisBien propertyId={propertyId} {...commun} />;
  }
  return <FormulaireDuBail reservation={null} {...commun} />;
}

/**
 * TCK-2643 (r4) — `?customer=` n'est retenu que s'il se LIT. Une fiche que l'API ne rend pas (autre
 * agence, supprimée, identifiant inventé) faisait entrer aux conditions sans locataire montré, bouton
 * de signature ouvert, pour un POST voué au 403 : l'étape du locataire reste à faire, rien n'est
 * choisi. Même lecture que le formulaire (`useLeaseCustomer`, même clé) : la fiche lue sert ensuite
 * depuis le cache.
 */
function CreateLeaseFormAvecLocataire({
  customerId,
  propertyId,
  ...commun
}: { readonly customerId: number; readonly propertyId?: number } & Commun) {
  const query = useLeaseCustomer(customerId);
  // P284.10 (TCK-3378) — le refus est un verdict définitif pour ce `?customer=` : la lecture refusée n'a pas de donnée,
  // et chaque retour sur l'onglet la relançait, repassait par le squelette et démontait le formulaire rempli.
  const [refusePour, setRefusePour] = useState<number | null>(null);
  const refuse = refusePour === customerId;
  const refusLu = lectureManquante(query) && ['refus', 'introuvable'].includes(natureDeLErreur(query.error));
  if (refusLu && !refuse) setRefusePour(customerId);
  if (refuse || refusLu) {
    return <AiguillageDuBien propertyId={propertyId} {...commun} />;
  }
  if (query.isLoading) {
    return <Skeleton className="h-48 rounded-xl" />;
  }
  // P269.11 (TCK-3285) — un refus (403) ou une fiche absente (404) abandonnent le `?customer=`, comme voulu ; une panne,
  // non : le locataire demandé se relit au lieu de disparaître sans un mot.
  if (lectureManquante(query)) {
    return <EchecDeLecture lectures={[query]} />;
  }
  const lisible = query.data?.data?.id === customerId;
  return <AiguillageDuBien propertyId={propertyId} {...commun} locatairePrechoisi={lisible ? customerId : undefined} />;
}

/** Attend les biens proposés avant de monter le formulaire : ses valeurs initiales ne se rejouent pas. */
function CreateLeaseFormDepuisBien({ propertyId, ...commun }: { readonly propertyId: number } & Commun) {
  const query = useLeasePropertyOptions();
  if (query.isLoading) {
    return <Skeleton className="h-48 rounded-xl" />;
  }
  // P269.01 (TCK-3265) — sans les biens lus, le formulaire ne se monte pas : il lit la même clé, et son montage
  // relançait la lecture en échec, qui le démontait, sans fin.
  if (lectureManquante(query)) {
    return <EchecDeLecture lectures={[query]} />;
  }
  return <BienDemande key={propertyId} propertyId={propertyId} proposes={query.data?.data ?? []} {...commun} />;
}

/** Une fois tranché, le verdict ne bouge plus : une relecture qui le changerait démonterait le formulaire et sa saisie. */
function BienDemande({ propertyId, proposes, ...commun }: { readonly propertyId: number; readonly proposes: readonly PropertyListItem[] } & Commun) {
  const [propose] = useState(() => proposes.some((bien) => bien.id === propertyId));
  return propose ? (
    <FormulaireDuBail reservation={null} bienPrechoisi={propertyId} {...commun} />
  ) : (
    <BienHorsDuSelecteur propertyId={propertyId} {...commun} />
  );
}

type RaisonDuBienNonRetenu = 'introuvable' | 'vendu' | 'archive' | 'bailEnCours';

/** TCK-3604 (P300.02) — ce qui empêche de retenir le bien nommé ; `null` : il est retenu. */
function raisonDeNePasRetenir(bien: PropertyListItem | null): RaisonDuBienNonRetenu | null {
  if (!bien) return 'introuvable';
  if (bien.status === 'sold') return 'vendu';
  if (bien.status === 'archived') return 'archive';
  const etat = bien.occupancy?.state;
  const bailEnCours = etat === 'occupied' || etat === 'notice' || Boolean(bien.occupancy?.lease);
  return bien.status === 'rented' && bailEnCours ? 'bailEnCours' : null;
}

/** TCK-3604 (P300.02) — `?property=` nomme un bien que la liste n'a pas : il se lit seul, et se juge une fois. */
function BienHorsDuSelecteur({ propertyId, ...commun }: { readonly propertyId: number } & Commun) {
  const query = useBienNommePourUnBail(propertyId);
  const [bienLu, setBienLu] = useState<PropertyListItem | null | undefined>(undefined);
  if (bienLu === undefined && query.data) setBienLu(query.data.data.find((bien) => bien.id === propertyId) ?? null);
  if (bienLu === undefined) {
    return lectureManquante(query) ? <EchecDeLecture lectures={[query]} /> : <Skeleton className="h-48 rounded-xl" />;
  }
  const raison = raisonDeNePasRetenir(bienLu);
  if (bienLu && raison === null) {
    return <FormulaireDuBail reservation={null} bienPrechoisi={propertyId} bienEnPlus={bienLu} {...commun} />;
  }
  return <FormulaireDuBail reservation={null} bienNonRetenu={{ raison: raison ?? 'introuvable', titre: bienLu?.title ?? '' }} {...commun} />;
}

/**
 * TCK-3966 (P344.03) — le bien d'un brouillon repris, que la liste n'a plus : lu seul, il se juge comme celui de
 * `?property=`. Une panne se dit et ne juge rien. Un composant, pour ne lire que dans ce cas.
 */
function BienDuBrouillon({ propertyId, surLecture }: { readonly propertyId: number; readonly surLecture: (bien: PropertyListItem | null) => void }) {
  const query = useBienNommePourUnBail(propertyId);
  const lu = query.data ? (query.data.data.find((bien) => bien.id === propertyId) ?? null) : undefined;
  useEffect(() => {
    if (lu !== undefined) surLecture(lu);
  }, [lu, surLecture]);
  return <EchecDeLecture lectures={[query]} />;
}

/** `useBooking` ne s'appelle que sur ce chemin : le formulaire vierge ne lit aucune réservation. */
function CreateLeaseFormDepuisReservation({ bookingId, ...commun }: { readonly bookingId: number } & Commun) {
  const t = useTranslations('lease.form');
  const tCommon = useTranslations('common');
  const query = useBooking(bookingId);
  if (query.isLoading) {
    return <Skeleton className="h-48 rounded-xl" />;
  }
  // TCK-3168 (P262.09) — une réservation déjà lue garde le formulaire, quel que soit l'échec de sa relecture :
  // il porte la saisie, et l'API juge le bail à l'envoi.
  const reservation = query.data?.data;
  if (!reservation) {
    return (
      <ErreurDeLecture
        erreur={query.error}
        message={t('fromBookingError')}
        onRetry={() => void query.refetch()}
        retryLabel={tCommon('actions.retry')}
      />
    );
  }
  return <BailDeLaReservation reservation={reservation} {...commun} />;
}

/**
 * TCK-3373 (P281.09) — un lien gardé ou un brouillon rouvert mène ici après la clôture de la candidature, et
 * l'API refuserait l'envoi : l'écran le dit dès l'ouverture, à la place du formulaire. Close PENDANT la
 * saisie (relecture), l'avis s'ajoute au-dessus : le formulaire porte la saisie, il ne se démonte pas.
 */
function BailDeLaReservation({ reservation, ...commun }: { readonly reservation: Booking } & Commun) {
  const t = useTranslations('lease.form');
  const close = candidatureClose(reservation);
  const [closeALOuverture] = useState(close);
  const sansFormulaire = close && closeALOuverture;
  return (
    <>
      {close ? (
        <div role="alert" data-slot="candidature-close" className="space-y-2 rounded-xl border border-border bg-card p-4 text-sm max-md:mx-4 max-md:mt-4">
          <p className="text-foreground">{t('candidatureClose.message', { reference: reservation.reference_number ?? `#${reservation.id}` })}</p>
          <Link href="/app/leases/new" className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline">
            {t('candidatureClose.sansElle')}
          </Link>
        </div>
      ) : null}
      {sansFormulaire ? <DeclarerEnTete forme="plein-ecran" titre={t('titre')} repli={commun.retour} /> : <FormulaireDuBail reservation={reservation} {...commun} />}
    </>
  );
}

/** Sans son compte (`user_id`), rien n'est retenu : l'absence de compte ferme la signature, elle ne se suppose pas. */
function locataireDeLaReservation(reservation: Booking | null): LocataireRetenu | null {
  const client = reservation?.customer;
  if (!client || client.user_id === undefined) return null;
  return { id: client.id, first_name: client.first_name ?? '', last_name: client.last_name ?? '', phone: client.phone ?? null, email: null, user_id: client.user_id };
}

function valeursDeLaReservation(reservation: Booking): Partial<CreateLeaseFormValues> {
  const bien = reservation.property;
  /**
   * TCK-2878 (ADR-0102 § 3, TCK-2894) — une CANDIDATURE donne au bail SON loyer (le prix du bien à sa
   * création, pas le prix courant), sa caution et la fin de son terme. Le formulaire envoyait toujours
   * le loyer courant du bien et une caution à 0, qui l'emportent sur la reprise de l'API.
   */
  const termes = termesDuBailRepris(reservation);
  return {
    property_id: reservation.property_id,
    tenant_id: reservation.customer_id,
    booking_id: reservation.id,
    start_date: reservation.start_date?.slice(0, 10) ?? '',
    end_date: reservation.end_date?.slice(0, 10) ?? '',
    ...(bien?.contract_type === 'rent' && typeof bien.price === 'number' ? { monthly_rent: bien.price } : {}),
    // TCK-4089 — une offre d'achat ne mène qu'à une vente.
    ...(reservation.kind === 'offer' ? { type: 'sale' as const } : {}),
    ...termes,
  };
}

/**
 * TCK-2643 (r1) — les montants qui tiennent au BIEN : ils suivent le bien choisi, et un autre bien
 * les remplace tous — par les siens, ou par le vide s'il n'en a pas. Une saisie faite pour le bien
 * d'avant ne lui survit pas : la caution et les charges du premier bien partaient avec le bail du
 * second (mesuré au navigateur, 3 750 000 F de caution sur un garage qui n'en demande pas).
 */
const MONTANTS_DU_BIEN = ['monthly_rent', 'monthly_charges', 'deposit_amount', 'sale_price'] as const;

/** Leur valeur VIDE : celle du formulaire vierge (le loyer et la caution sont des nombres requis). */
const MONTANTS_VIDES: Record<(typeof MONTANTS_DU_BIEN)[number], number | undefined> = {
  monthly_rent: 0,
  monthly_charges: undefined,
  deposit_amount: 0,
  sale_price: undefined,
};

/**
 * TCK-2643 — ce que `GET /api/leases/defaults` préremplit, champ par champ. Un montant du bien absent
 * (`null` : un bien sans caution, un bien loué à l'année n'a pas de loyer mensuel) se préremplit VIDE
 * — la valeur du formulaire vierge —, jamais par celle du bien précédent.
 */
function valeursPreremplies(d: LeaseDefaults): [FieldPath<CreateLeaseFormValues>, unknown][] {
  const valeurs: [FieldPath<CreateLeaseFormValues>, unknown][] = [
    ['type', d.type],
    ['monthly_rent', d.monthly_rent?.value ?? MONTANTS_VIDES.monthly_rent],
    ['sale_price', d.sale_price?.value ?? MONTANTS_VIDES.sale_price],
    ['monthly_charges', d.monthly_charges?.value ?? MONTANTS_VIDES.monthly_charges],
    ['deposit_amount', d.deposit_amount?.value ?? MONTANTS_VIDES.deposit_amount],
    ['payment_day', d.payment_day.value],
    ['late_fee_percent', d.late_fee_percent.value],
    ['late_fee_grace_days', d.late_fee_grace_days.value],
    ['early_termination_penalty_months', d.early_termination_penalty_months.value],
  ];
  if (d.entry_month_billing) valeurs.push(['entry_month_billing', d.entry_month_billing.value]);
  // TCK-2912 — le préavis (TCK-2906 : 30 jours de la plateforme, aucun réglage d'agence).
  if (d.notice_period_days) valeurs.push(['notice_period_days', d.notice_period_days.value]);
  return valeurs;
}

/** TCK-2643 (r2) — le nombre de mois que la caution représente, quand elle en est un multiple entier. */
function moisEntiers(caution: unknown, loyer: unknown): number | null {
  if (typeof loyer !== 'number' || loyer <= 0 || typeof caution !== 'number') return null;
  return caution % loyer === 0 ? caution / loyer : null;
}

/** « F » pour le franc CFA dans `/app` (TCK-2685), le symbole sinon. */
function symboleCourt(devise: string): string {
  if (devise === 'XOF' || devise === 'XAF') return 'F';
  return CURRENCY_METADATA[devise as keyof typeof CURRENCY_METADATA]?.symbol ?? devise;
}

/** Les seuls champs SAISIS : ce que le brouillon garde (TCK-566). */
function valeursSaisies(form: UseFormReturn<CreateLeaseFormValues>, modifies: object): Partial<CreateLeaseFormValues> {
  return Object.fromEntries(Object.keys(modifies).map((nom) => [nom, form.getValues(nom as FieldPath<CreateLeaseFormValues>)]));
}

type Envoi = { readonly id: number; readonly echec: string | null };

/** Ce que rend au plus `GET /api/leases/tenant-options` (`LeaseTenantOptionsController::MAX`) : pleine, elle ne prouve aucune absence. */
const LOCATAIRES_DU_BAILLEUR_MAX = 50;

interface FormulaireDuBailProps extends Commun {
  readonly reservation: Booking | null;
  readonly bienPrechoisi?: number;
  /** TCK-3604 — le bien « Loué » que `?property=` nomme, ajouté aux biens proposés. */
  readonly bienEnPlus?: PropertyListItem;
  /** TCK-3604 — le bien que `?property=` nomme et que le formulaire ne retient pas. */
  readonly bienNonRetenu?: { readonly raison: RaisonDuBienNonRetenu; readonly titre: string };
}

/** TCK-3976 (P344.08) — un brouillon effacé remonte le formulaire : il repart de l'adresse seule. */
function FormulaireDuBail(props: FormulaireDuBailProps) {
  const [effacements, setEffacements] = useState(0);
  return <SaisieDuBail key={effacements} {...props} vientDEffacer={effacements > 0} onEfface={() => setEffacements((n) => n + 1)} />;
}

function SaisieDuBail({
  reservation,
  bienPrechoisi,
  bienEnPlus,
  bienNonRetenu,
  locatairePrechoisi,
  personnel,
  retour,
  cleDuBrouillon,
  idsDuBail,
  vientDEffacer,
  onEfface,
}: FormulaireDuBailProps & { readonly vientDEffacer: boolean; readonly onEfface: () => void }) {
  const t = useTranslations('lease.form');
  const tLease = useTranslations('lease');
  const tRacine = useTranslations();
  const f = useFormatteurs();
  const router = useRouter();
  const finDEnvoi = useFinDEnvoi();
  const idFormulaire = `nouveau-bail-${useId().replace(/:/g, '')}`;
  const createLease = useCreateLease();
  const demanderLaSignature = useDemanderLaSignature();
  const [customerSearch, setCustomerSearch] = useState('');
  const propertiesQuery = useLeasePropertyOptions();
  // TCK-3695 — le client de la réservation se lit sur elle : le bailleur ne lit pas sa fiche.
  const [locataireConnu, setLocataireConnu] = useState<LocataireRetenu | null>(() => locataireDeLaReservation(reservation));
  // TCK-2643 — un bien ou un locataire choisi se montre en une ligne ; « Changer » rend le sélecteur.
  const [changerLeBien, setChangerLeBien] = useState(false);
  const [changerLeLocataire, setChangerLeLocataire] = useState(false);
  // La REF décide de l'envoi (le clic précède l'envoi dans le même évènement : un état n'y serait pas
  // encore lu) ; l'ÉTAT nomme le bouton qui attend.
  const intention = useRef<'brouillon' | 'signature'>('brouillon');
  const [intentionAffichee, setIntentionAffichee] = useState<'brouillon' | 'signature'>('brouillon');
  const [bailCree, setBailCree] = useState<{ readonly id: number; readonly message: string } | null>(null);
  // Au téléphone, on entre à la première étape qui reste à faire : un bien venu de sa fiche saute
  // « Bien », une réservation (bien ET locataire) va droit aux conditions.
  const [etape, setEtape] = useState(
    reservation ? 2 : bienPrechoisi ? (locatairePrechoisi ? 2 : 1) : 0,
  );
  // TCK-2912 — le brouillon enregistré (`PUT /api/me/wizard-drafts/{key}`, maquette e2 : « Brouillon » à
  // l'en-tête du téléphone, « brouillon enregistré à 10:42 » au bureau). Clos dès que le bail existe.
  const brouillon = useWizardDraft<BrouillonDuBail>(cleDuBrouillon);
  const brouillonClos = useRef(false);
  const [repriseAnnoncee, setRepriseAnnoncee] = useState(false);
  const [effacementAnnonce, setEffacementAnnonce] = useState(vientDEffacer);
  const poserLeBrouillon = usePoserLeBrouillon();
  // TCK-3626 — l'API ne rend le taux qu'à qui fixe la commission du bail (`LeaseService::maySetCommissionTerms`).
  const [fixeLaCommission, setFixeLaCommission] = useState(false);

  // TCK-3756 (ADR-0152) — ce qui était réglé avant Takussan, lu à l'envoi ; seul l'envoi en signature l'exige.
  const declaration = useRef<Declaration | null>(null);

  const { form, handleSubmit, isSubmitting, globalError } = useApiForm<CreateLeaseFormValues, Envoi>({
    schema: fixeLaCommission ? createLeaseSchemaDuPersonnel : createLeaseSchema,
    defaultValues: {
      property_id: 0,
      tenant_id: 0,
      type: 'residential_rent',
      start_date: '',
      end_date: '',
      monthly_rent: 0,
      deposit_amount: 0,
      payment_frequency: 'monthly',
      payment_day: 1,
      entry_month_billing: 'prorated',
      terms: '',
      special_conditions: '',
      ...(bienPrechoisi ? { property_id: bienPrechoisi } : {}),
      ...(locatairePrechoisi ? { tenant_id: locatairePrechoisi } : {}),
      ...(reservation ? valeursDeLaReservation(reservation) : {}),
    },
    onSubmit: async (values) => {
      // Une vente n'emporte aucun terme de location, même prérempli.
      const cree = await createLease.mutateAsync(corpsDuBail(values));
      const id = cree.data.id;
      // TCK-2912 — le bail existe : son brouillon n'a plus rien à reprendre, et plus rien ne s'y écrit
      // (le formulaire reste modifié jusqu'à la navigation). Aussi quand la signature échoue ensuite.
      brouillonClos.current = true;
      // TCK-3381 — un brouillon qu'on n'a pas pu lire n'est pas forcément celui de ce bail : il reste.
      if (!brouillon.lectureEnEchec) void brouillon.clear();
      if (intention.current !== 'signature') return { id, echec: null };
      // « Envoyer à la signature » = le brouillon, PUIS la demande de signature. Un échec de la
      // seconde laisse le brouillon : il ne se recrée jamais (aucun second POST).
      try {
        await demanderLaSignature.mutateAsync({ leaseId: id, ...(declaration.current ? { reprise: declaration.current } : {}) });
        return { id, echec: null };
      } catch (erreur) {
        return { id, echec: messageErreurApi(erreur, tRacine, t('signature.echecInconnu')) };
      }
    },
    onSuccess: (envoi) => {
      if (envoi.echec !== null) {
        setBailCree({ id: envoi.id, message: envoi.echec });
        return;
      }
      finDEnvoi(`/app/leases/${envoi.id}`);
    },
  });

  // P08.06 (TCK-755) — avertir avant de quitter la page, seulement quand le formulaire est modifié.
  // `useFormState` et non `form.formState` lu au rendu : compilé, la lecture resterait figée (TCK-571).
  // Le brouillon créé (signature en échec), il n'y a plus rien à perdre.
  const { isDirty, dirtyFields, errors } = useFormState({ control: form.control });
  useAvertissementDepart(isDirty && bailCree === null);

  const enregistreLe = brouillon.draft?.updated_at ?? null;
  useEffect(() => {
    poserLeBrouillon(enregistreLe);
  }, [enregistreLe, poserLeBrouillon]);

  /**
   * TCK-2921 — « Modifier » les réglages de l'agence, dans le MÊME onglet : la saisie est d'abord
   * écrite en brouillon (`flush` : la dernière frappe est encore dans l'attente de 800 ms), puis la
   * page part, avec les identifiants du bail et du locataire choisi. Un brouillon qui n'a pas pu
   * s'écrire retient la page : partir perdrait la saisie sans un mot.
   */
  const [brouillonEnEchec, setBrouillonEnEchec] = useState(false);
  const lienDesReglages = (locataire: number) =>
    lienVersLesReglagesDepuisLeBail({ ...idsDuBail, locataireId: locataire > 0 ? locataire : undefined });
  const versLesReglages = async (evenement: React.MouseEvent<HTMLAnchorElement>) => {
    // Un clic modifié (nouvel onglet, fenêtre) reste au navigateur : la page en cours ne part pas.
    if (evenement.metaKey || evenement.ctrlKey || evenement.shiftKey || evenement.altKey || evenement.button !== 0) return;
    evenement.preventDefault();
    // L'adresse du lien rendu : celle du locataire choisi à cet instant.
    const destination = evenement.currentTarget.getAttribute('href');
    setBrouillonEnEchec(false);
    const ecriture = await brouillon.flush();
    if (!ecriture.ok) {
      setBrouillonEnEchec(true);
      return;
    }
    if (destination) router.push(destination);
  };

  const customerLabel = (customer: CustomerListItem | LocataireRetenu) =>
    formatCustomerLabel(customer, (id) => t('customerFallback', { id: String(id) }));

  const leaseTypeOptions = LEASE_TYPES.map((value) => ({
    value,
    label: t(`typeOptions.${value}`),
  }));
  const paymentFrequencyOptions = PAYMENT_FREQUENCIES.map((value) => ({
    value,
    label: t(`frequencyOptions.${value}`),
  }));

  // TCK-571 — `useWatch`, jamais `form.watch()` lu pendant le rendu. Compilé, `form.watch('type')`
  // était mis en cache sur l'identité — stable — de `form` : un bail passé en « Vente » gardait le
  // champ « Loyer mensuel », et le récapitulatif ne nommait jamais le bien choisi (TCK-564).
  const [
    type,
    selectedPropertyId,
    selectedTenantId,
    loyer,
    charges,
    caution,
    jour,
    taux,
    delai,
    indemnite,
    debut,
    fin,
    prixDeVente,
    preavis,
    commissionSaisie,
  ] = useWatch({
    control: form.control,
    name: [
      'type',
      'property_id',
      'tenant_id',
      'monthly_rent',
      'monthly_charges',
      'deposit_amount',
      'payment_day',
      'late_fee_percent',
      'late_fee_grace_days',
      'early_termination_penalty_months',
      'start_date',
      'end_date',
      'sale_price',
      'notice_period_days',
      'commission_amount',
    ],
  });
  const isSale = type === 'sale';
  const saisonnier = type === 'seasonal_rent';
  const questionDeReprise = questionALaCreation({ debut, fin, caution, vente: isSale, aujourdhui: aujourdhuiADakar() });
  const reprise = useDeclarationDeReprise(questionDeReprise, SANS_REPONSE);

  // TCK-3966 — le bien du brouillon repris, hors de la liste : retenu (`bien`), ou écarté avec sa raison.
  const [bienDuBrouillon, setBienDuBrouillon] = useState<{ readonly bien: PropertyListItem } | { readonly raison: RaisonDuBienNonRetenu; readonly titre: string } | null>(null);
  const bienRetenu = bienDuBrouillon && 'bien' in bienDuBrouillon ? bienDuBrouillon.bien : null;
  const bienEcarte = bienDuBrouillon && 'raison' in bienDuBrouillon ? bienDuBrouillon : bienNonRetenu;
  const properties = useMemo(() => {
    // TCK-2643 — les biens VACANTS d'abord (TCK-2637), dans l'ordre du titre.
    const lus = propertiesQuery.data?.data ?? [];
    const biens = [...lus];
    for (const enPlus of [bienEnPlus, bienRetenu]) {
      if (enPlus && !biens.some((bien) => bien.id === enPlus.id)) biens.push(enPlus);
    }
    return biens.sort((a, b) => Number(b.occupancy?.state === 'vacant') - Number(a.occupancy?.state === 'vacant'));
  }, [propertiesQuery.data, bienEnPlus, bienRetenu]);
  // TCK-3699 — au bailleur, les seuls clients de ses réservations et de ses baux, pour le bien choisi.
  const customersQuery = useLeaseCustomerOptions(customerSearch, personnel ? undefined : selectedPropertyId);
  const customers = useMemo(() => customersQuery.data?.data ?? [], [customersQuery.data]);
  const aucunBien = propertiesQuery.data !== undefined && properties.length === 0;
  const aucunLocataire = customersQuery.data !== undefined && customers.length === 0;
  const selectedProperty = properties.find((p) => p.id === selectedPropertyId) ?? null;

  // Le locataire retenu : dans la liste proposée, créé ou choisi ici, sinon lu par son identifiant
  // (`?customer=`, la réservation, une fiche proposée au doublon).
  const dansLaListe = customers.find((c) => c.id === selectedTenantId) ?? null;
  const connu = locataireConnu?.id === selectedTenantId ? locataireConnu : null;
  const locataireQuery = useLeaseCustomer(selectedTenantId > 0 && !dansLaListe && !connu ? selectedTenantId : 0);
  const lu = locataireQuery.data?.data?.id === selectedTenantId ? locataireQuery.data.data : null;
  const selectedCustomer: CustomerListItem | LocataireRetenu | null = dansLaListe ?? connu ?? lu;
  const optionsDeLocataire = [
    ...customers,
    ...(selectedCustomer && !dansLaListe ? [selectedCustomer] : []),
  ];
  // Décision 8 — sans compte, le locataire ne peut pas signer en ligne : l'API refuserait (422).
  const sansCompte = selectedCustomer !== null && typeof selectedCustomer.user_id !== 'number';

  // TCK-2643 — le préremplissage : à l'arrivée des défauts du bien, ils deviennent les valeurs PAR
  // DÉFAUT du formulaire, et chaque champ que l'agent n'a pas touché les prend (`keepDirtyValues`) ;
  // une valeur saisie ne se réécrit jamais, celles de la réservation non plus. `reset` et non
  // `resetField` : ce dernier ignore un champ pas encore monté (le prix d'une vente, monté par le
  // type « Vente » prérempli au même passage). `keepDirty` : une saisie antérieure garde l'avertissement
  // de départ ; un formulaire intact reste intact.
  //
  // TCK-2643 (r1) — un AUTRE bien (pas le premier choisi, pas un rechargement des défauts du même) :
  // ses montants remplacent aussi ceux que l'agent avait saisis pour le bien d'avant.
  //
  // TCK-2643 (r2) — `moisDeCautionSuivis` : tant que l'agent n'a pas SAISI la caution, elle suit le
  // loyer (mois × loyer) ; le nombre de mois vient du préremplissage ou du pas-à-pas. Une saisie dans
  // le champ de la caution le lâche (`null`) : elle ne bouge plus. Une ref et non un état : aucun
  // rendu n'en dépend, le pas-à-pas relit les mois sur les montants.
  const defaultsQuery = useLeaseDefaults(selectedPropertyId);
  const defauts = defaultsQuery.data?.data?.property_id === selectedPropertyId ? defaultsQuery.data.data : null;
  const duPersonnel = defauts !== null && 'agency_commission_rate' in defauts;
  if (duPersonnel !== fixeLaCommission) setFixeLaCommission(duPersonnel);
  // TCK-3491 (P285.03) — sans les réglages du bien choisi, un bail partirait avec une caution à 0 et des termes que
  // l'agent n'a pas vus. Elle reste donc fermée, lecture en cours comprise.
  const reglagesALire = selectedPropertyId > 0 && defauts === null;
  // P268.03 (TCK-3238) — la devise du bail est celle de l'agence : l'API la dit et l'écrit, le formulaire ne
  // la propose ni ne l'envoie.
  const devise = defauts?.currency ?? selectedProperty?.currency ?? 'XOF';
  const symbole = symboleCourt(devise);
  const bienDesDefauts = useRef<number | null>(null);
  // TCK-2643 (r1-bis) — le bien CHOISI, pas celui dont les défauts sont arrivés : si ceux du premier
  // bien n'arrivent jamais (lecture en échec, réseau lent), la caution tapée pour lui ne part pas avec
  // le bail du suivant.
  const bienChoisi = useRef<number | null>(reservation?.property_id ?? bienPrechoisi ?? null);
  const moisDeCautionSuivis = useRef<number | null>(null);
  useEffect(() => {
    if (!defauts) return;
    const autreBien = bienDesDefauts.current !== null && bienDesDefauts.current !== defauts.property_id;
    bienDesDefauts.current = defauts.property_id;
    const deLaReservation = new Set(reservation ? Object.keys(valeursDeLaReservation(reservation)) : []);
    const preremplies = Object.fromEntries(valeursPreremplies(defauts).filter(([nom]) => !deLaReservation.has(nom)));
    form.reset({ ...form.formState.defaultValues, ...preremplies } as CreateLeaseFormValues, {
      keepDirtyValues: true,
      keepDirty: true,
      keepErrors: true,
      keepTouched: true,
      keepIsSubmitted: true,
      keepSubmitCount: true,
    });
    if (autreBien) {
      for (const nom of MONTANTS_DU_BIEN) {
        // Égale à sa nouvelle valeur par défaut, la valeur cesse d'être « modifiée » (`shouldDirty`).
        if (nom in preremplies) form.setValue(nom, preremplies[nom] as never, { shouldDirty: true });
      }
    }
    // Une caution que l'agent n'a pas saisie vaut les mois du bien × le loyer DU FORMULAIRE : celui
    // du bien, ou celui que l'agent a tapé avant de le choisir, ou celui de la réservation.
    // TCK-2878 — une caution reprise de la candidature reste la sienne : elle ne suit pas les mois du bien.
    if (!form.getFieldState('deposit_amount').isDirty && !deLaReservation.has('deposit_amount')) {
      const loyerCourant = form.getValues('monthly_rent');
      const mois = defauts.deposit_months?.value ?? moisEntiers(form.getValues('deposit_amount'), loyerCourant);
      moisDeCautionSuivis.current = mois;
      if (mois !== null && typeof loyerCourant === 'number' && loyerCourant > 0) {
        form.setValue('deposit_amount', mois * loyerCourant);
      }
    }
  }, [defauts, form, reservation]);

  /**
   * TCK-3626 (P304.04) — la commission d'une vente suit le prix au taux de l'agence tant que l'agent ne l'a pas saisie ;
   * celle d'une location reste vide : aucun taux ne la dit. `resetField` en fait la valeur PAR DÉFAUT : un simple
   * `setValue` la laissait passer pour saisie dès qu'un autre champ changeait, et elle ne suivait plus le prix.
   */
  const commissionAuTaux = isSale ? commissionDeVente(prixDeVente, defauts?.agency_commission_rate?.value, devise) : null;
  useEffect(() => {
    if (!defauts || form.getFieldState('commission_amount').isDirty) return;
    form.resetField('commission_amount', { defaultValue: commissionAuTaux });
  }, [defauts, commissionAuTaux, form]);

  /**
   * TCK-2643 (r1) — un AUTRE bien choisi vide tout de suite ses montants : jusqu'à l'arrivée de ses
   * défauts (réseau lent, lecture en échec), le formulaire ne porte plus ceux du bien d'avant.
   */
  const viderLesMontantsDuBienPrecedent = (id: number) => {
    // Une saisie faite AVANT tout choix de bien reste : il n'y a pas de bien précédent.
    const precedent = bienChoisi.current ?? bienDesDefauts.current;
    bienChoisi.current = id;
    if (precedent === null || precedent === id) return;
    for (const nom of MONTANTS_DU_BIEN) {
      form.setValue(nom, MONTANTS_VIDES[nom] as never, { shouldDirty: true });
    }
    form.resetField('commission_amount', { defaultValue: null });
    moisDeCautionSuivis.current = null;
  };

  /**
   * TCK-2912 (AC6) — la reprise : le brouillon relu, ses champs saisis reviennent COMME SAISIS
   * (`shouldDirty`) — le préremplissage des défauts du bien (`keepDirtyValues`) ne les réécrit donc pas —
   * et l'étape avec eux. Une saisie faite avant que le brouillon ne soit relu l'emporte : rien n'est repris.
   * Puis l'enregistrement : à chaque modification, les SEULS champs saisis (un formulaire intact ou
   * seulement prérempli n'écrit rien, TCK-566), débouncé par `useWizardDraft` ; jamais deux fois le même état.
   * Relu pendant le rendu (l'étape et la reprise sont des états), posé dans le formulaire par un effet.
   */
  const toutesLesValeurs = useWatch({ control: form.control });
  const [brouillonRelu, setBrouillonRelu] = useState(false);
  const [aReprendre, setAReprendre] = useState<{ readonly etape: number; readonly valeurs: Partial<CreateLeaseFormValues> } | null>(null);
  if (!brouillonRelu && !brouillon.isLoading && !brouillon.lectureEnEchec) {
    setBrouillonRelu(true);
    const repris = brouillon.draft?.data?.valeurs ?? null;
    if (repris && !isDirty) {
      const etapeReprise = Math.min(ETAPE_VERIFIER, Math.max(0, brouillon.draft?.step ?? 0));
      setAReprendre({ etape: etapeReprise, valeurs: repris });
      setEtape(etapeReprise);
      setRepriseAnnoncee(true);
    }
  }
  /**
   * TCK-3381 (P285.01) — le brouillon ne se lit pas : l'échec prend la place du formulaire vierge. Une saisie faite avant
   * lui reste à l'écran (une panne n'efface pas une saisie, TCK-3160), sans s'enregistrer. Un cran : vider le champ ne
   * retire pas le formulaire sous les doigts.
   */
  const [saisieAvantLEchec, setSaisieAvantLEchec] = useState(false);
  if (brouillon.lectureEnEchec && isDirty && !saisieAvantLEchec) setSaisieAvantLEchec(true);
  const dernierEnregistre = useRef<string | null>(null);
  useEffect(() => {
    if (!aReprendre) return;
    const bien = aReprendre.valeurs.property_id;
    if (typeof bien === 'number' && bien > 0) bienChoisi.current = bien;
    for (const [nom, valeur] of Object.entries(aReprendre.valeurs)) {
      if (nom === 'currency') continue; // Un brouillon d'avant TCK-3238 la portait encore.
      form.setValue(nom as FieldPath<CreateLeaseFormValues>, valeur as never, { shouldDirty: true });
    }
    dernierEnregistre.current = serialiserEtatBrouillon(aReprendre.etape, { valeurs: aReprendre.valeurs });
  }, [aReprendre, form]);

  /**
   * TCK-3966 (P344.03) — ce que le brouillon repris nomme peut ne plus valoir : le bien est sorti de la liste, le locataire
   * ne se lit plus. Écarté, il quitte le formulaire et l'on rouvre à son étape ; sans nom à l'écran, rien ne part.
   */
  const repris = reservation ? null : (aReprendre?.valeurs ?? null);
  const bienSansNom = repris !== null && selectedPropertyId > 0 && !selectedProperty;
  const jugerLeBienRepris = (lu: PropertyListItem | null) => {
    const raison = raisonDeNePasRetenir(lu);
    if (lu && raison === null) {
      setBienDuBrouillon({ bien: lu });
      return;
    }
    setBienDuBrouillon({ raison: raison ?? 'introuvable', titre: lu?.title ?? '' });
    viderLesMontantsDuBienPrecedent(0);
    bienChoisi.current = null;
    form.setValue('property_id', 0, { shouldDirty: true });
    setEtape(0);
  };
  // Au bailleur, l'API ferme la fiche (TCK-3695) : son refus ne juge rien, la liste des clients de ses dossiers le fait.
  const listeDuBailleurLue = selectedPropertyId <= 0 || (customersQuery.data !== undefined && customers.length < LOCATAIRES_DU_BAILLEUR_MAX);
  const locataireSansNom = repris !== null && selectedTenantId > 0 && !selectedCustomer;
  const ficheRefusee = lectureManquante(locataireQuery) && ['refus', 'introuvable'].includes(natureDeLErreur(locataireQuery.error));
  const [locataireRetire, setLocataireRetire] = useState(false);
  if (locataireSansNom && !locataireRetire && selectedTenantId === repris?.tenant_id && ficheRefusee && (personnel || listeDuBailleurLue)) {
    setLocataireRetire(true);
    setEtape((e) => Math.min(e, 1));
  }
  useEffect(() => {
    if (locataireRetire) form.setValue('tenant_id', 0, { shouldDirty: true });
  }, [locataireRetire, form]);
  // Nommé une fois, il le reste : une recherche le ferait sortir de la liste.
  if (dansLaListe && !connu && selectedTenantId === repris?.tenant_id) setLocataireConnu(dansLaListe);
  const repriseSansNom = bienSansNom || (locataireSansNom && (personnel || customersQuery.isLoading));

  const enregistrer = brouillon.save;
  useEffect(() => {
    if (!brouillonRelu || brouillonClos.current || !isDirty) return;
    const valeurs = valeursSaisies(form, dirtyFields);
    const etat = serialiserEtatBrouillon(etape, { valeurs });
    if (etat === dernierEnregistre.current) return;
    dernierEnregistre.current = etat;
    enregistrer(etape, { valeurs });
  }, [brouillonRelu, isDirty, dirtyFields, toutesLesValeurs, etape, form, enregistrer]);

  /** TCK-3976 — refusé, le brouillon reste, et la saisie que `clear` a retirée de l'attente repart. */
  const effacerCeBrouillon = async () => {
    brouillonClos.current = true;
    if (await brouillon.clear()) {
      onEfface();
      return true;
    }
    brouillonClos.current = false;
    if (isDirty) enregistrer(etape, { valeurs: valeursSaisies(form, dirtyFields) });
    return false;
  };
  const gesteDEffacer = brouillon.draft && bailCree === null ? <EffacerCeBrouillon desactive={isSubmitting} onEffacer={effacerCeBrouillon} /> : null;

  // TCK-2912 (AC7) — l'aperçu du contrat reçoit le bail que la création enverrait, et rien tant que ce
  // que l'API exige n'est pas saisi (bien, locataire, début, loyer ou prix) : elle refuserait l'aperçu
  // comme la création. Le reste, l'API le juge (un refus se dit « Aperçu indisponible »).
  const corpsDeLApercu = useMemo(() => {
    const v = toutesLesValeurs as CreateLeaseFormValues;
    const montant = v.type === 'sale' ? v.sale_price : v.monthly_rent;
    const complet =
      (v.property_id ?? 0) > 0 &&
      (v.tenant_id ?? 0) > 0 &&
      /^\d{4}-\d{2}-\d{2}$/.test(v.start_date ?? '') &&
      typeof montant === 'number' &&
      montant > 0 &&
      typeof v.deposit_amount === 'number';
    return complet ? (corpsDuBail(v) as Record<string, unknown>) : null;
  }, [toutesLesValeurs]);


  // TCK-2643 (r2) — `type === 'change'` : une saisie de l'agent, jamais un `setValue` du formulaire.
  useEffect(
    () =>
      form.subscribe({
        name: ['monthly_rent', 'deposit_amount'],
        formState: { values: true },
        callback: ({ name, type, values }) => {
          if (type !== 'change') return;
          if (name === 'deposit_amount') {
            moisDeCautionSuivis.current = null;
            return;
          }
          const mois = moisDeCautionSuivis.current;
          const nouveauLoyer = values.monthly_rent;
          if (name === 'monthly_rent' && mois !== null && typeof nouveauLoyer === 'number' && nouveauLoyer > 0) {
            // Hors de la notification en cours : un `setValue` imbriqué y laissait `useWatch` sur
            // la caution d'avant (le pas-à-pas et le total la lisaient, le champ montrait la neuve).
            queueMicrotask(() => form.setValue('deposit_amount', mois * nouveauLoyer, { shouldDirty: true }));
          }
        },
      }),
    [form],
  );

  /** La source d'une valeur, tant qu'elle est celle qui a été préremplie. */
  const sourceDe = (
    nom: 'monthly_rent' | 'monthly_charges' | 'deposit_amount' | 'payment_day' | 'late_fee_percent' | 'early_termination_penalty_months' | 'notice_period_days',
    valeur: unknown,
  ): SourceDuDefaut | null => {
    const defaut = defauts?.[nom];
    return defaut && defaut.value === valeur ? defaut.source : null;
  };
  const aideDeSource = (source: SourceDuDefaut | null) => (source ? t(`source.${source}`) : undefined);

  const loyerSaisi = typeof loyer === 'number' && loyer > 0 ? loyer : null;
  const cautionSaisie = typeof caution === 'number' ? caution : null;
  const moisDeCaution =
    loyerSaisi !== null && cautionSaisie !== null && cautionSaisie % loyerSaisi === 0 ? cautionSaisie / loyerSaisi : null;
  const plancherDeCaution = loyerSaisi !== null && cautionSaisie !== null ? Math.floor(cautionSaisie / loyerSaisi) : 0;

  // ADR-0176 — le mois d'entrée, aux jours habités, entier ou offert : le total et la phrase du choix le lisent.
  const partDEntree = partDuMoisDEntree(toutesLesValeurs.entry_month_billing, toutesLesValeurs.start_date, toutesLesValeurs.end_date);

  const total = isSale
    ? null
    : totalALEntreeDuBail({
        loyer: loyerSaisi,
        charges: typeof charges === 'number' ? charges : null,
        caution: cautionSaisie,
        moisDAvance: defauts?.advance_months?.value,
        moisDeFrais: defauts?.agency_fee_months?.value,
        devise,
        moisParEcheance: moisDeLaPremiereEcheance(toutesLesValeurs.payment_frequency, toutesLesValeurs.start_date, toutesLesValeurs.end_date),
        partDEntree,
      });

  // Le taux des reversements : une information sur les loyers, donc sur une location seulement (TCK-3626).
  const commission = isSale ? null : (defauts?.agency_commission_rate?.value ?? null);
  // TCK-3867 — l'agence n'a pas de taux : 0 % s'applique, et le formulaire le dit à qui lit ce taux.
  const commissionNonReglee =
    !isSale && defauts?.agency_commission_rate === null ? (
      <CommissionNonReglee reglable={defauts.can_edit_commission_rate === true} onClick={(e) => void versLesReglages(e)} />
    ) : null;
  const reglagesDeLAgence = [defauts?.late_fee_percent, defauts?.late_fee_grace_days, defauts?.early_termination_penalty_months].some(
    (d) => d?.source === 'agency',
  );
  const candidatures = (defauts?.open_applications ?? []).filter((a) => a.customer_id !== selectedTenantId).length;

  // ADR-0148 (TCK-3479) — un bien n'a qu'un bail en cours à la fois : on PRÉVIENT ici, sans bloquer le brouillon ;
  // l'activation refuse. Un jour partagé suffit, une vente ne loue pas le logement (`BauxEnCours`).
  const { start_date: debutSaisi, end_date: finSaisie } = toutesLesValeurs;
  const bauxQuiOccupent = isSale || !debutSaisi
    ? []
    : (defauts?.ongoing_leases ?? []).filter((b) => (!finSaisie || b.start_date <= finSaisie) && (b.end_date === null || b.end_date >= debutSaisi));
  // Amendement du 2026-12-25 (TCK-3610) — et une vente ne prend pas effet tant qu'une autre est signée, quelles que soient les dates.
  const ventesSignees = isSale ? (defauts?.active_sales ?? []) : [];
  // TCK-3606 (P300.03) — des séjours confirmés sur ces dates : dit, sans bloquer. Le jour du départ n'est pas une nuit.
  const sejoursSousLeBail = isSale || !debutSaisi
    ? []
    : (defauts?.confirmed_stays ?? []).filter((s) => s.end_date > debutSaisi && (!finSaisie || s.start_date <= finSaisie));

  const nomDuBailleur = (() => {
    const titulaire = selectedProperty?.owner ?? null;
    return titulaire ? nomAffichable({ id: titulaire.id }, titulaire.name) : null;
  })();
  const nomDuLocataire = selectedCustomer ? nomDuClient(selectedCustomer, (id) => t('customerFallback', { id: String(id) })) : null;
  const titreDuBien = selectedProperty?.title ?? reservation?.property?.title ?? null;
  // TCK-2643 — « TK-52086 · bailleur Khady Faye · loyer annoncé 670 000 F / mois » (maquette) : le bail
  // naît au nom du TITULAIRE du bien (TCK-997), la ligne le nomme ; sans titulaire connu, elle se tait.
  const annonce = defauts?.property_price ?? null;
  const ligneDuBien = selectedProperty
    ? [
        selectedProperty.reference_number ?? `#${selectedProperty.id}`,
        nomDuBailleur ? t('ligne.bailleur', { nom: nomDuBailleur }) : null,
        annonce
          ? annonce.contract_type === 'rent'
            ? annonce.period && annonce.period !== 'monthly'
              ? t('ligne.loyerAnnoncePeriode', {
                  montant: f.montantCourt(annonce.amount, devise),
                  periode: t(`periodes.${annonce.period as 'daily' | 'weekly' | 'yearly'}`),
                })
              : t('ligne.loyerAnnonceMensuel', { montant: f.montantCourt(annonce.amount, devise) })
            : t('ligne.prixAnnonce', { montant: f.montantCourt(annonce.amount, devise) })
          : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;

  const valeurDePenalite =
    typeof taux === 'number' && taux > 0
      ? t('valeurs.penalite', { taux: f.nombre(taux), jours: typeof delai === 'number' ? delai : 0 })
      : t('valeurs.sansPenalite');

  // TCK-2912 — « 3 mois » sous un préavis de 90 jours (maquette : « Préavis 3 mois ») ; en jours, il se lit tel quel.
  const equivalentDuPreavis = (jours: unknown): string | undefined =>
    typeof jours === 'number' && Number.isInteger(jours) && jours > 0 && jours % 30 === 0 ? t('preavis.equivalent', { mois: jours / 30 }) : undefined;
  const valeurDuPreavis =
    typeof preavis === 'number' && preavis > 0
      ? (equivalentDuPreavis(preavis) ?? t('preavis.jours', { jours: preavis }))
      : '—';

  const nomsDesEtapes = ETAPES.map((cle) => t(`etapes.${cle}`));
  // « 670 000 F / mois », « / mois » en encre secondaire (maquette `ParMois`).
  const parMois = (montant: string) =>
    t.rich('valeurs.parMois', {
      montant,
      suffixe: (morceau) => <span className="font-normal text-muted-foreground">{morceau}</span>,
    });
  const etapeMin = 0;
  /** Au premier pas, ni la reprise ni l'effacement ne s'annoncent plus. */
  const taireLeBrouillon = () => {
    setRepriseAnnoncee(false);
    setEffacementAnnonce(false);
  };

  const continuer = async () => {
    const valide = await form.trigger([...CHAMPS_DES_ETAPES[etape]]);
    if (!valide) return;
    taireLeBrouillon();
    // Une réservation porte le bien ET le locataire : l'étape « Locataire » n'a rien à montrer.
    setEtape((e) => (reservation && e === 0 ? 2 : Math.min(ETAPE_VERIFIER, e + 1)));
    window.scrollTo?.({ top: 0 });
  };
  const revenir = () => {
    taireLeBrouillon();
    setEtape((e) => (reservation && e === 2 ? 0 : Math.max(etapeMin, e - 1)));
    window.scrollTo?.({ top: 0 });
  };

  const envoyer = async (event: React.FormEvent<HTMLFormElement>) => {
    declaration.current = null;
    if (intention.current === 'signature') {
      const lue = reprise.lire();
      if (!lue) {
        event.preventDefault();
        setEtape(2);
        return;
      }
      if (lue.rent_settled_until !== undefined) declaration.current = lue;
    }
    await handleSubmit(event);
    // Une erreur (du schéma ou d'un 422) ramène, au téléphone, à l'étape qui porte le champ.
    const erreurs = form.formState.errors;
    const premiere = CHAMPS_DES_ETAPES.findIndex((champs) => champs.some((nom) => erreurs[nom]));
    if (premiere >= 0) setEtape(premiere);
  };

  const boutonsDEnvoi = (dansLaBarre: boolean) => (
    <>
      <Button
        type="submit"
        form={idFormulaire}
        size={dansLaBarre ? 'xl' : 'default'}
        className={dansLaBarre ? 'w-full font-semibold' : 'h-11 w-full gap-2'}
        disabled={isSubmitting || reglagesALire || repriseSansNom || sansCompte || bailCree !== null}
        onClick={() => {
          intention.current = 'signature';
          setIntentionAffichee('signature');
        }}
      >
        <FileSignature className={dansLaBarre ? 'size-icone' : 'size-4'} strokeWidth={1.75} aria-hidden="true" />
        {isSubmitting && intentionAffichee === 'signature' ? t('envoiEnCours') : t('envoyerALaSignature')}
      </Button>
      <Button
        type="submit"
        form={idFormulaire}
        variant="outline"
        size={dansLaBarre ? 'xl' : 'default'}
        className={dansLaBarre ? 'w-full' : 'h-11 w-full'}
        disabled={isSubmitting || reglagesALire || repriseSansNom || bailCree !== null}
        onClick={() => {
          intention.current = 'brouillon';
          setIntentionAffichee('brouillon');
        }}
      >
        {isSubmitting && intentionAffichee === 'brouillon' ? t('creating') : t('creerLeBrouillon')}
      </Button>
    </>
  );

  const avisDEnvoi = (
    <div className="space-y-2">
      <EchecDeLecture lectures={[defaultsQuery]} />
      {!isSale && !sansCompte && bailCree === null && defauts?.upcoming_visits?.length ? (
        <VisitesAvantSignature visites={defauts.upcoming_visits} />
      ) : null}
      {/* TCK-2734, décision 7b — les autres candidatures se closent à l’ENVOI en signature, plus à la création
          du brouillon : l’avis ne se dit que si l’envoi est ouvert (un locataire sans compte le ferme, et
          un brouillon déjà créé dont l’envoi a échoué aussi : « Envoyer à la signature » est alors désactivé,
          l’envoi se reprend depuis la fiche du brouillon). */}
      {candidatures > 0 && !sansCompte && bailCree === null ? (
        <p className="flex gap-2.5 text-ui leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-4 flex-none" strokeWidth={1.75} aria-hidden="true" />
          {t('candidatures', { count: candidatures })}
        </p>
      ) : null}
      {sansCompte && nomDuLocataire ? (
        <p className="flex gap-2.5 text-ui leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-4 flex-none" strokeWidth={1.75} aria-hidden="true" />
          {t('signature.sansCompte', { nom: nomDuLocataire })}
        </p>
      ) : (
        <p className="flex gap-2.5 text-ui leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-4 flex-none" strokeWidth={1.75} aria-hidden="true" />
          {t('signature.aide')}
        </p>
      )}
      {/* Décision 11 — les garants s'ajoutent sur la fiche, une fois le bail créé : dit avec l'envoi. */}
      <p className="flex gap-2.5 text-ui leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 size-4 flex-none" strokeWidth={1.75} aria-hidden="true" />
        {t('guarantorsHint')}
      </p>
    </div>
  );

  const echecDuBrouillon = brouillon.lectureEnEchec ? (
    <EchecDuBrouillon erreur={brouillon.lectureEnEchec} onRelire={brouillon.relire} />
  ) : null;
  if (echecDuBrouillon && !saisieAvantLEchec) {
    return (
      <>
        <DeclarerEnTete forme="plein-ecran" titre={t('titre')} repli={retour} />
        <div className="max-md:px-4 max-md:pt-4">{echecDuBrouillon}</div>
      </>
    );
  }

  return (
    <>
      <DeclarerEnTete
        forme="plein-ecran"
        titre={t('titre')}
        sousTitre={t('etapes.sousTitre', { n: etape + 1, total: ETAPES.length, nom: nomsDesEtapes[etape] })}
        repli={retour}
        // TCK-2912 — maquette e2 : « Brouillon » à droite, une fois la saisie enregistrée (traduit ici : la
        // coque le monte hors de la frontière des baux).
        droite={enregistreLe ? <span data-testid="brouillon-de-l-en-tete">{t('brouillon.libelle')}</span> : undefined}
      />
      <form
        id={idFormulaire}
        noValidate
        onSubmit={(e) => {
          void envoyer(e);
        }}
        className="grid items-start gap-6 max-md:px-4 max-md:pt-4 max-md:pb-6 xl:grid-cols-[minmax(0,1fr)_min(25rem,36.5%)]"
      >
        {/* « Entrée » dans un champ n'envoie pas le bail (il partirait d'une étape, ou à la signature) :
            l'envoi implicite passe par le PREMIER bouton d'envoi du formulaire, et celui-ci, désactivé,
            l'annule (HTML, « implicit submission »). */}
        <button type="submit" disabled hidden aria-hidden="true" tabIndex={-1} />
        <div className="min-w-0 space-y-4">
          <ReperesDEtapes etapes={nomsDesEtapes} courante={etape} libelle={t('etapes.libelle')} className="md:hidden" />

          {echecDuBrouillon}
          {repriseAnnoncee ? <BrouillonRepris enregistreLe={enregistreLe} classeDuMoment="md:hidden" geste={gesteDEffacer} /> : null}
          {effacementAnnonce ? <BrouillonEfface /> : null}

          {/* TCK-3966 — au-dessus des étapes : au téléphone, une seule se montre. */}
          {bienSansNom && !propertiesQuery.isLoading ? <BienDuBrouillon propertyId={selectedPropertyId} surLecture={jugerLeBienRepris} /> : null}
          {locataireSansNom && !ficheRefusee ? <EchecDeLecture lectures={[locataireQuery]} /> : null}

          {/* TCK-3373 — `booking_id` part avec le bail sans champ à l'écran : son refus se dit ici. */}
          <FormGlobalError>{globalError ?? errors.booking_id?.message}</FormGlobalError>

          {bailCree ? (
            <div role="alert" className="space-y-2 rounded-xl border border-border bg-card p-4 text-sm">
              <p className="text-foreground">{t('signature.echec', { message: bailCree.message })}</p>
              <Link href={`/app/leases/${bailCree.id}`} className="font-medium text-primary underline-offset-4 hover:underline">
                {t('signature.ouvrirLeBrouillon')}
              </Link>
            </div>
          ) : null}

          {/* ── 1. Le bien ─────────────────────────────────────────────────────────────────── */}
          <SectionDuBail n={1} titre={t('sections.bien')} faite={selectedPropertyId > 0} cachee={etape !== 0}>
            {reservation ? (
              <PartiesDeLaReservation
                reservation={reservation}
                titulaire={properties.find((p) => p.id === reservation.property_id)?.owner ?? null}
              />
            ) : (
              <div className="space-y-4">
                {bienEcarte && !selectedProperty ? (
                  <p role="status" data-testid="bien-non-retenu" className="rounded-xl border border-border bg-card p-3 text-sm text-foreground">
                    {t(`bienNonRetenu.${bienEcarte.raison}`, { bien: bienEcarte.titre })}
                  </p>
                ) : null}
                {selectedProperty && !changerLeBien ? (
                  <LigneChoisie
                    visuel={<VignetteDuBien src={selectedProperty.main_photo_url} className="size-12" />}
                    titre={selectedProperty.title}
                    detail={ligneDuBien}
                    libelleChanger={t('ligne.changer')}
                    nomDuGeste={t('ligne.changerLeBien')}
                    onChanger={() => setChangerLeBien(true)}
                  />
                ) : (
                  <EntitySelect
                    control={form.control}
                    name="property_id"
                    label={t('property')}
                    placeholder={propertiesQuery.isLoading ? t('loadingProperties') : t('selectProperty')}
                    options={properties.map((property) => ({
                      value: property.id,
                      label: formatPropertyLabel(property, f.locale),
                    }))}
                    onChoisi={(id) => {
                      setChangerLeBien(false);
                      viderLesMontantsDuBienPrecedent(id);
                    }}
                    required
                  />
                )}
                {/* P269.11 (TCK-3285) — des biens non lus ne sont pas « aucun bien » : ne pas inviter à en recréer. */}
                <EchecDeLecture lectures={[propertiesQuery]} />
                {aucunBien ? (
                  // TCK-776 (P15.09) — une liste vide se dit, et mène à ce qui la remplit.
                  <div className="space-y-2 rounded-lg border border-dashed border-border p-4 text-sm">
                    <p className="text-muted-foreground">{t('emptyProperties')}</p>
                    <Link href="/app/properties/new" className="font-medium text-primary underline-offset-4 hover:underline">
                      {t('createProperty')}
                    </Link>
                  </div>
                ) : null}
              </div>
            )}
          </SectionDuBail>

          {/* ── 2. Le locataire ────────────────────────────────────────────────────────────── */}
          {reservation ? null : (
            <SectionDuBail n={2} titre={t('sections.locataire')} faite={selectedTenantId > 0} cachee={etape !== 1}>
              <div className="space-y-4">
                {selectedCustomer && nomDuLocataire && !changerLeLocataire ? (
                  <LigneChoisie
                    visuel={<InitialesDuLocataire texte={initiales(nomDuLocataire)} />}
                    titre={nomDuLocataire}
                    detail={selectedCustomer.phone ? formaterTelephone(selectedCustomer.phone) : (selectedCustomer.email ?? null)}
                    libelleChanger={t('ligne.changer')}
                    nomDuGeste={t('ligne.changerLeLocataire')}
                    onChanger={() => setChangerLeLocataire(true)}
                  />
                ) : (
                  <>
                    <div className="space-y-2">
                      <label htmlFor="tenant-search" className="block text-sm font-medium">
                        {t('tenant')}
                        <span aria-hidden="true" className="ml-0.5 text-destructive">*</span>
                      </label>
                      <Input
                        id="tenant-search"
                        profil="recherche"
                        value={customerSearch}
                        onChange={(event) => setCustomerSearch(event.target.value)}
                        placeholder={personnel ? t('tenantSearchPlaceholder') : t('ownerTenantSearch')}
                      />
                      <EntitySelect
                        control={form.control}
                        name="tenant_id"
                        label={null}
                        ariaLabel={t('tenant')}
                        placeholder={customersQuery.isLoading ? t('searching') : t('selectTenant')}
                        options={optionsDeLocataire.map((customer) => ({
                          value: customer.id,
                          label: customerLabel(customer),
                        }))}
                        onChoisi={(id) => {
                          setLocataireConnu(customers.find((c) => c.id === id) ?? null);
                          setChangerLeLocataire(false);
                        }}
                        required
                      />
                    </div>
                    <EchecDeLecture lectures={[customersQuery]} />
                    {personnel ? (
                      <CreationRapideDuLocataire
                        onCree={(locataire) => {
                          setLocataireConnu(locataire);
                          setChangerLeLocataire(false);
                          form.setValue('tenant_id', locataire.id, { shouldDirty: true, shouldValidate: true });
                        }}
                        onChoisi={(id) => {
                          setLocataireConnu(null);
                          setChangerLeLocataire(false);
                          form.setValue('tenant_id', id, { shouldDirty: true, shouldValidate: true });
                        }}
                      />
                    ) : null}
                    {!personnel && (aucunLocataire || selectedPropertyId <= 0) ? (
                      <p role="status" className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                        {selectedPropertyId <= 0 ? t('ownerTenantsAfterProperty') : customerSearch ? t('emptyTenants') : t('ownerNoTenants')}
                      </p>
                    ) : null}
                  </>
                )}
              </div>
            </SectionDuBail>
          )}

          {/* ── 3. Les conditions ──────────────────────────────────────────────────────────── */}
          <SectionDuBail n={reservation ? 2 : 3} titre={t('sections.conditions')} cachee={etape !== 2}>
            {/* `flex` + `gap` et non `space-y` : la marge haute d'un titre de bloc (`mt-1`, 20 px au-dessus
                comme la maquette) ne se fond pas dans celle du bloc d'avant. */}
            <div className="flex flex-col gap-4">
              {etape === 2 && titreDuBien ? (
                // Au téléphone, le rappel du bail en cours (maquette `ContexteBail`).
                <div className="flex items-center gap-3 rounded-xl bg-muted/60 p-3 leading-snug md:hidden">
                  <VignetteDuBien src={selectedProperty?.main_photo_url} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {titreDuBien}
                      {' · '}
                      {selectedProperty?.reference_number ?? `#${selectedPropertyId}`}
                    </p>
                    <p className="truncate text-ui text-muted-foreground">
                      {t('contexte', { locataire: nomDuLocataire ?? '—', bailleur: nomDuBailleur ?? '—' })}
                    </p>
                  </div>
                </div>
              ) : null}
              {/* TCK-3491 — au téléphone, dit dès les conditions que ces réglages auraient remplies ; ailleurs, au-dessus des
                  boutons d'envoi (`avisDEnvoi`). */}
              {etape === 2 ? <EchecDeLecture lectures={[defaultsQuery]} className="md:hidden" /> : null}

              {/* Maquette : 12 px entre le type et les dates au téléphone, 16 au bureau (×0,9). */}
              <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-3">
                <FormSelect<CreateLeaseFormValues>
                  control={form.control}
                  name="type"
                  label={t('typeDeBail')}
                  options={leaseTypeOptions}
                  required
                  containerClassName="max-lg:col-span-2"
                />
                <FormDatePicker<CreateLeaseFormValues> control={form.control} name="start_date" label={t('debut')} formatAffiche="d MMM yyyy" required />
                {isSale ? null : (
                  <div>
                    <FormDatePicker<CreateLeaseFormValues> control={form.control} name="end_date" label={t('fin')} formatAffiche="d MMM yyyy" required={saisonnier} />
                    {saisonnier ? null : <p className="mt-1 text-xs text-muted-foreground">{t('finAide')}</p>}
                  </div>
                )}
              </div>
              <DeclarationDeReprise question={questionDeReprise} form={reprise.form} currency={devise} loyer={loyer || null} />
              {bauxQuiOccupent.length > 0 ? (
                <div role="status" className="space-y-1 rounded-xl border border-border bg-card p-3 text-sm text-foreground">
                  {bauxQuiOccupent.map((b) => (
                    <p key={b.id}>
                      {b.end_date
                        ? t('dejaLoue', { reference: b.reference_number ?? `#${b.id}`, fin: f.date(b.end_date, DATE_DU_BAIL) })
                        : t('dejaLoueSansFin', { reference: b.reference_number ?? `#${b.id}` })}
                    </p>
                  ))}
                  <p className="text-xs text-muted-foreground">{t('dejaLoueAide')}</p>
                </div>
              ) : null}
              {ventesSignees.length > 0 ? (
                <div role="status" className="space-y-1 rounded-xl border border-border bg-card p-3 text-sm text-foreground">
                  {ventesSignees.map((v) => (
                    <p key={v.id}>{t('dejaVendu', { reference: v.reference_number ?? `#${v.id}` })}</p>
                  ))}
                  <p className="text-xs text-muted-foreground">{t('dejaVenduAide')}</p>
                </div>
              ) : null}
              <SejoursSousLeBail sejours={sejoursSousLeBail} />

              <TitreDeBloc className="mt-1 md:sr-only">{t('loyerEtCharges')}</TitreDeBloc>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {isSale ? (
                  <FormAmountInput<CreateLeaseFormValues>
                    control={form.control}
                    name="sale_price"
                    label={t('salePrice')}
                    currency={devise}
                    unite={symbole}
                    required
                  />
                ) : (
                  <div>
                    <FormAmountInput<CreateLeaseFormValues>
                      control={form.control}
                      name="monthly_rent"
                      label={t('loyer')}
                      currency={devise}
                      unite={t('unites.parMois', { symbole })}
                      required
                    />
                    <AideDuLoyer
                      source={sourceDe('monthly_rent', loyer)}
                      prix={defauts?.monthly_rent ? null : defauts?.property_price ?? null}
                      devise={devise}
                    />
                  </div>
                )}
                {isSale ? null : (
                  <div>
                    <FormAmountInput<CreateLeaseFormValues>
                      control={form.control}
                      name="monthly_charges"
                      label={t('charges')}
                      currency={devise}
                      unite={t('unites.parMois', { symbole })}
                    />
                    <Aide>{aideDeSource(sourceDe('monthly_charges', charges))}</Aide>
                  </div>
                )}
                <div className={isSale ? undefined : 'md:col-span-2 lg:col-span-1'}>
                  <label htmlFor="field-deposit_amount" className="mb-1.5 block text-sm font-medium">
                    {t('deposit')}
                    <span aria-hidden="true" className="ml-0.5 text-destructive">*</span>
                  </label>
                  <div className={isSale ? undefined : 'grid grid-cols-[calc(var(--spacing)*35)_minmax(0,1fr)] items-start gap-3 lg:grid-cols-1 lg:gap-1.5'}>
                    {isSale ? null : (
                      <PasAPasDeMois
                        mois={moisDeCaution}
                        plancher={plancherDeCaution}
                        libelleMois={moisDeCaution === null ? null : t('valeurs.mois', { count: moisDeCaution })}
                        libelleMoins={t('caution.moins')}
                        libellePlus={t('caution.plus')}
                        desactive={loyerSaisi === null}
                        onChange={(mois) => {
                          if (loyerSaisi === null) return;
                          // Réglée en mois, la caution suit le loyer (r2).
                          moisDeCautionSuivis.current = mois;
                          form.setValue('deposit_amount', mois * loyerSaisi, { shouldDirty: true, shouldValidate: true });
                        }}
                      />
                    )}
                    <div className="flex items-start gap-2">
                      {isSale ? null : (
                        <span aria-hidden="true" className="flex h-11 items-center text-corps">
                          =
                        </span>
                      )}
                      <FormAmountInput<CreateLeaseFormValues>
                        control={form.control}
                        name="deposit_amount"
                        currency={devise}
                        unite={symbole}
                        required
                      />
                    </div>
                  </div>
                  <Aide>{aideDeSource(sourceDe('deposit_amount', caution))}</Aide>
                </div>
              </div>

              <TitreDeBloc className="mt-1 md:sr-only">{t('reglesDuBail')}</TitreDeBloc>
              {defauts && !isSale ? (
                <ReglagesAppliques
                  titre={reglagesDeLAgence ? t('reglages.agence') : t('reglages.plateforme')}
                  detail={commission !== null ? t('reglages.detailAvecCommission') : t('reglages.detail')}
                  modifier={
                    defauts.can_edit_agency_settings
                      ? {
                          libelle: t('reglages.modifier'),
                          cible: t('reglages.cible'),
                          href: lienDesReglages(selectedTenantId),
                          onClick: (e) => void versLesReglages(e),
                          erreur: brouillonEnEchec ? t('reglages.brouillonEchec') : null,
                        }
                      : undefined
                  }
                  className="md:mt-1"
                />
              ) : null}
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div>
                  <FormInput<CreateLeaseFormValues>
                    control={form.control}
                    name="payment_day"
                    type="number"
                    inputMode="numeric"
                    label={t('echeance')}
                    min={1}
                    max={28}
                  />
                  <Aide>{aideDeSource(sourceDe('payment_day', jour)) ?? t('echeanceAide')}</Aide>
                </div>
                {/* TCK-2912 (AC8) — maquette e2 : « Préavis », après l'échéance au téléphone, en dernier au bureau. */}
                {isSale ? null : (
                  <div className="lg:order-1" data-testid="champ-preavis">
                    <FormInput<CreateLeaseFormValues>
                      control={form.control}
                      name="notice_period_days"
                      type="number"
                      inputMode="numeric"
                      label={t('preavis.titre')}
                      min={1}
                      max={365}
                      trailing={<span aria-hidden="true" className="text-sm">{t('unites.jours')}</span>}
                    />
                    <Aide>{aideDeSource(sourceDe('notice_period_days', preavis)) ?? equivalentDuPreavis(preavis)}</Aide>
                  </div>
                )}
                {isSale ? null : (
                  <div role="group" aria-labelledby={`${idFormulaire}-penalite`}>
                    <p id={`${idFormulaire}-penalite`} className="mb-1.5 text-sm font-medium">
                      {t('penalite.titre')}
                    </p>
                    <div className="flex items-start gap-1.5">
                      <FormInput<CreateLeaseFormValues>
                        control={form.control}
                        name="late_fee_percent"
                        type="number"
                        inputMode="decimal"
                        aria-label={t('penalite.taux')}
                        min={0}
                        max={50}
                        trailing={<span aria-hidden="true" className="text-sm">%</span>}
                      />
                      <FormInput<CreateLeaseFormValues>
                        control={form.control}
                        name="late_fee_grace_days"
                        type="number"
                        inputMode="numeric"
                        aria-label={t('penalite.delai')}
                        min={0}
                        max={30}
                        trailing={<span aria-hidden="true" className="text-sm">{t('unites.jours')}</span>}
                      />
                    </div>
                    <Aide>{aideDeSource(sourceDe('late_fee_percent', taux))}</Aide>
                  </div>
                )}
                {commission !== null ? (
                  <div>
                    <p className="mb-1.5 text-sm font-medium">{t('commission.gestion')}</p>
                    <p className="flex h-11 items-center rounded-lg border border-border bg-muted/40 px-3 text-corps tabular-nums">
                      {f.pourcentage(commission / 100, { maximumFractionDigits: 2 })}
                    </p>
                    <Aide>{t('commission.aide')}</Aide>
                  </div>
                ) : commissionNonReglee ? (
                  <div data-testid="commission-de-gestion">
                    <p className="mb-1.5 text-sm font-medium">{t('commission.gestion')}</p>
                    <p className="flex min-h-11 items-center rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">{commissionNonReglee}</p>
                    <Aide>{brouillonEnEchec ? t('reglages.brouillonEchec') : t('commission.aide')}</Aide>
                  </div>
                ) : null}
                {isSale ? null : (
                  <div className="lg:order-2">
                    <FormInput<CreateLeaseFormValues>
                      control={form.control}
                      name="early_termination_penalty_months"
                      type="number"
                      inputMode="numeric"
                      label={t('indemnite.titre')}
                      min={0}
                      max={12}
                      trailing={<span aria-hidden="true" className="text-sm">{t('unites.mois')}</span>}
                    />
                    <Aide>{aideDeSource(sourceDe('early_termination_penalty_months', indemnite)) ?? t('indemnite.aide')}</Aide>
                  </div>
                )}
              </div>
              {/* La fréquence après les règles du bail : ce que la maquette montre garde sa place à l'écran. */}
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
                <FormSelect<CreateLeaseFormValues>
                  control={form.control}
                  name="payment_frequency"
                  label={t('frequency')}
                  options={paymentFrequencyOptions}
                />
                {isSale ? null : (
                  <div data-testid="champ-mois-d-entree">
                    <FormSelect<CreateLeaseFormValues>
                      control={form.control}
                      name="entry_month_billing"
                      label={t('moisDEntree.titre')}
                      options={MOIS_D_ENTREE.map((value) => ({ value, label: t(`moisDEntree.choix.${value}`) }))}
                    />
                    <Aide>{partDEntree && partDEntree.jours > 0 ? t('moisDEntree.jours', { jours: partDEntree.jours, sur: partDEntree.sur }) : undefined}</Aide>
                  </div>
                )}
                {fixeLaCommission ? (
                  <div>
                    <FormAmountInput<CreateLeaseFormValues>
                      control={form.control}
                      name="commission_amount"
                      label={t('commission.titre')}
                      currency={devise}
                      unite={symbole}
                      required
                    />
                    <Aide>
                      {commissionAuTaux !== null && commissionSaisie === commissionAuTaux
                        ? t('commission.aideVente', { taux: f.pourcentage((defauts?.agency_commission_rate?.value ?? 0) / 100, { maximumFractionDigits: 2 }) })
                        : t('commission.aideLocation')}
                    </Aide>
                  </div>
                ) : null}
              </div>
            </div>
          </SectionDuBail>

          {/* ── 4. Les clauses (au téléphone, avec les conditions) ────────────────────────── */}
          <SectionDuBail n={reservation ? 3 : 4} titre={t('sections.clauses')} cachee={etape !== 2}>
            <div className="space-y-4">
              <FormTextarea<CreateLeaseFormValues> control={form.control} name="terms" label={tLease('terms')} rows={4} />
              <FormTextarea<CreateLeaseFormValues>
                control={form.control}
                name="special_conditions"
                label={tLease('specialConditions')}
                placeholder={t('clausesParticulieresAide')}
                rows={3}
              />
            </div>
          </SectionDuBail>

          {/* ── Téléphone : 4. Vérifier ────────────────────────────────────────────────────── */}
          {etape === ETAPE_VERIFIER ? (
            <div className="space-y-3 md:hidden">
              <TotalALEntreeDuBail total={total} prixDeVente={isSale ? (prixDeVente ?? null) : undefined} devise={devise} />
              <CarteDeRecapitulatif
                titre={t('recap.parties')}
                modifier={t('recap.modifier')}
                onModifier={() => setEtape(0)}
                lignes={[
                  { cle: t('recap.bien'), valeur: titreDuBien ?? '—' },
                  { cle: t('recap.locataire'), valeur: nomDuLocataire ?? '—' },
                  { cle: t('recap.bailleur'), valeur: nomDuBailleur ?? '—' },
                ]}
              />
              <CarteDeRecapitulatif
                titre={t('recap.conditions')}
                modifier={t('recap.modifier')}
                onModifier={() => setEtape(2)}
                lignes={[
                  { cle: t('recap.type'), valeur: tLease(`types.${type}`) },
                  {
                    cle: t('recap.duree'),
                    valeur: fin
                      ? t('valeurs.duree', { debut: f.date(debut, DATE_DU_BAIL), fin: f.date(fin, DATE_DU_BAIL) })
                      : t('valeurs.dureeSansFin', { debut: f.date(debut, DATE_DU_BAIL) }),
                  },
                  ...(isSale
                    ? [{ cle: t('recap.prixDeVente'), valeur: f.montantCourt(prixDeVente ?? null, devise) }]
                    : [
                        { cle: t('recap.loyer'), valeur: parMois(f.montantCourt(loyerSaisi, devise)) },
                        { cle: t('recap.charges'), valeur: parMois(f.montantCourt(typeof charges === 'number' ? charges : 0, devise)) },
                      ]),
                  {
                    cle: t('recap.caution'),
                    valeur:
                      moisDeCaution !== null && moisDeCaution > 0
                        ? t('valeurs.caution', { mois: t('valeurs.mois', { count: moisDeCaution }), montant: f.montantCourt(cautionSaisie, devise) })
                        : f.montantCourt(cautionSaisie ?? 0, devise),
                  },
                  { cle: t('recap.echeance'), valeur: t('valeurs.echeance', { jour: typeof jour === 'number' ? jour : 1 }) },
                  ...(isSale
                    ? []
                    : [
                        { cle: t('recap.penalite'), valeur: valeurDePenalite },
                        ...(commission !== null ? [{ cle: t('recap.gestion'), valeur: f.pourcentage(commission / 100, { maximumFractionDigits: 2 }) }] : []),
                        ...(commissionNonReglee ? [{ cle: t('recap.gestion'), valeur: commissionNonReglee }] : []),
                        // TCK-2912 — maquette e3 (« Vérifier ») : « Préavis 3 mois ».
                        { cle: t('recap.preavis'), valeur: valeurDuPreavis },
                        { cle: t('recap.indemnite'), valeur: t('valeurs.mois', { count: typeof indemnite === 'number' ? indemnite : 0 }) },
                      ]),
                  ...(fixeLaCommission && typeof commissionSaisie === 'number'
                    ? [{ cle: t('recap.commission'), valeur: f.montantCourt(commissionSaisie, devise) }]
                    : []),
                ]}
              />
              <div className="px-1">{avisDEnvoi}</div>
            </div>
          ) : null}
          {repriseAnnoncee ? null : gesteDEffacer}
        </div>

        {/* ── Bureau : la colonne du total et des deux envois (collante dès `xl`) ──────────── */}
        <aside className="space-y-4 max-md:hidden xl:sticky xl:top-6">
          <TotalALEntreeDuBail total={total} prixDeVente={isSale ? (prixDeVente ?? null) : undefined} devise={devise} />
          {/* TCK-2912 (AC7) — maquette e2 bureau : « Aperçu du contrat », sous le total. */}
          <ApercuDuContrat corps={corpsDeLApercu} />
          {avisDEnvoi}
          <div className="space-y-2">{boutonsDEnvoi(false)}</div>
        </aside>
      </form>

      {/* ── Téléphone : « Retour » / « Continuer », puis les deux envois ────────────────────── */}
      {etape < ETAPE_VERIFIER ? (
        // Maquette : des boutons de 48 px (`taille="action"`, comme la fiche d'une visite, TCK-2587).
        <BarreDAction secondaire={etape > etapeMin ? 'premier' : undefined} taille="action">
          {etape > etapeMin ? (
            <Button type="button" variant="outline" size="xl" className="px-4" onClick={revenir}>
              {t('retour')}
            </Button>
          ) : null}
          <Button type="button" size="xl" className="font-semibold" onClick={() => void continuer()}>
            {t('continuer')}
          </Button>
        </BarreDAction>
      ) : (
        // En colonne, `flex-1` écraserait la hauteur des boutons : chacun garde la sienne.
        <BarreDAction className="flex-col *:flex-none" taille="action">
          {boutonsDEnvoi(true)}
        </BarreDAction>
      )}
    </>
  );
}

/** Une ligne d'aide sous un champ (sa source, ou ce qu'il attend). */
function Aide({ children }: { readonly children?: string }) {
  return children ? <p className="mt-1 text-xs text-muted-foreground">{children}</p> : null;
}

/**
 * Sous le loyer : « Loyer annoncé sur la fiche du bien » tant qu'il est repris, ou — un bien loué à
 * une autre période que le mois ne préremplit rien (décision 9) — le prix annoncé et sa période.
 */
function AideDuLoyer({
  source,
  prix,
  devise,
}: {
  readonly source: SourceDuDefaut | null;
  readonly prix: LeaseDefaults['property_price'];
  readonly devise: string;
}) {
  const t = useTranslations('lease.form');
  const { montantCourt } = useFormatteurs();
  if (source === 'property') return <Aide>{t('loyerAnnonce')}</Aide>;
  if (prix && prix.contract_type === 'rent' && prix.period && prix.period !== 'monthly') {
    return (
      <Aide>
        {t('prixAnnonce', { montant: montantCourt(prix.amount, devise), periode: t(`periodes.${prix.period as 'daily' | 'weekly' | 'yearly'}`) })}
      </Aide>
    );
  }
  return null;
}

/**
 * `titulaire` vient des options de bien du formulaire (`include=owner`, TCK-997) : la lecture de la
 * réservation ne charge pas le titulaire du bien, et le bail naît à son nom, pas à celui de qui le
 * saisit. Un bien hors de ces options laisse la ligne en attente, comme le formulaire vierge.
 */
function PartiesDeLaReservation({
  reservation,
  titulaire,
}: {
  readonly reservation: Booking;
  readonly titulaire: PropertyListItem['owner'] | null;
}) {
  const t = useTranslations('lease.form');
  const f = useFormatteurs();
  const bien = reservation.property;
  const client = reservation.customer;
  return (
    <div className="space-y-4">
      <p className="text-sm text-foreground">
        {t('fromBooking', { reference: reservation.reference_number ?? `#${reservation.id}` })}
      </p>
      <div className="grid gap-3 rounded-lg bg-muted/50 p-4 text-sm sm:grid-cols-2">
        <SummaryBlock
          label={t('selectedProperty')}
          value={bien?.title ?? `#${reservation.property_id}`}
          detail={
            bien && typeof bien.price === 'number'
              ? f.montant(bien.price, bien.currency ?? 'XOF')
              : undefined
          }
        />
        <SummaryBlock
          label={t('selectedTenant')}
          value={nomAffichable(
            { id: reservation.customer_id, first_name: client?.first_name, last_name: client?.last_name },
            t('customerFallback', { id: String(reservation.customer_id) }),
          )}
          detail={
            titulaire
              ? t('landlordOfProperty', { name: nomAffichable({ id: titulaire.id }, titulaire.name) })
              : t('landlordPending')
          }
        />
      </div>
      <p className="text-xs text-muted-foreground">{t('fromBookingHint')}</p>
      <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">{t('guarantorsHint')}</p>
    </div>
  );
}

type EntityOption = { value: number; label: string };

function EntitySelect({
  control,
  name,
  label,
  ariaLabel,
  placeholder,
  options,
  onChoisi,
  required,
}: {
  control: Control<CreateLeaseFormValues>;
  name: 'property_id' | 'tenant_id';
  label: string | null;
  /**
   * Nom accessible du déclencheur quand `label` est `null` : sans lui, le choix n'a aucun nom
   * (TCK-1030, axe `button-name`).
   */
  ariaLabel?: string;
  placeholder: string;
  options: readonly EntityOption[];
  /** Après un choix : le formulaire garde l'élément choisi, même sorti de la liste (recherche). */
  onChoisi?: (id: number) => void;
  required?: boolean;
}) {
  const id = `field-${name}`;
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <div className="w-full">
          {label ? (
            <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
              {label}
              {required ? <span aria-hidden="true" className="ml-0.5 text-destructive">*</span> : null}
            </label>
          ) : null}
          <Select
            // TCK-3966 — hors des options, la primitive écrirait l'identifiant nu.
            value={options.some((option) => option.value === field.value) ? String(field.value) : ''}
            onValueChange={(value) => {
              field.onChange(Number(value));
              onChoisi?.(Number(value));
            }}
            items={options.map((option) => ({
              value: String(option.value),
              label: option.label,
            }))}
          >
            <SelectTrigger
              id={id}
              className="w-full"
              aria-label={label ? undefined : ariaLabel}
              aria-invalid={Boolean(fieldState.error) || undefined}
              aria-describedby={fieldState.error ? `${id}-error` : undefined}
            >
              <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option.value} value={String(option.value)}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {fieldState.error ? (
            <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-destructive">
              {fieldState.error.message}
            </p>
          ) : null}
        </div>
      )}
    />
  );
}

function SummaryBlock({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 font-medium text-foreground">{value}</p>
      {detail ? <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

function formatPropertyLabel(property: PropertyListItem, locale: Locale): string {
  const ref = property.reference_number ? `${property.reference_number} · ` : '';
  const price =
    typeof property.price === 'number'
      ? ` · ${formatCurrency(property.price, locale, { currency: property.currency ?? 'XOF' })}`
      : '';
  return `${ref}${property.title}${price}`;
}

/** Le nom seul d'un client (repli « Client #<id> »). */
function nomDuClient(
  customer: CustomerListItem | LocataireRetenu,
  fallback: (id: number) => string,
): string {
  return nomAffichable({ id: customer.id, first_name: customer.first_name, last_name: customer.last_name }, fallback(customer.id));
}

/**
 * Le repli d'un locataire sans nom : « Client #<id> » en français depuis P06.06 (TCK-2336).
 * TCK-292 avait gardé au dictionnaire l'anglais `Customer #<id>` qui était en dur ; la valeur `wo`
 * le porte encore, le wolof étant en pause.
 */
function formatCustomerLabel(
  customer: CustomerListItem | LocataireRetenu,
  fallback: (id: number) => string,
): string {
  // P220.03 (TCK-2281) — le nom seul : le contact suit déjà, il ne se répète pas en repli.
  const name = nomDuClient(customer, fallback);
  const contact = [customer.email, customer.phone].filter(Boolean).join(' · ');
  return contact ? `${name} · ${contact}` : name;
}
