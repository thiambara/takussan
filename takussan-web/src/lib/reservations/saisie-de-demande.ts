import { ApiError, codeMetierDe } from '@/lib/api';

/**
 * TCK-2580 (ADR-0102) — la saisie d'une candidature ou d'une offre au nom d'un client : ce qui se
 * décide sans écran. Le pendant, côté front, de `BookingKind::forProperty` et des règles de
 * `StoreBookingRequest` (TCK-2579).
 */

/** Les trois natures que le personnel saisit pour un client (ADR-0102 § 2). */
export type NatureSaisie = 'application' | 'offer' | 'stay';

/** Ce qui suffit d'un bien pour décider de la nature et du montant par défaut. */
export interface BienPourLaNature {
  readonly contract_type?: string | null;
  readonly rent_period?: string | null;
}

/**
 * La nature que le bien donne — la règle de `BookingKind::forProperty`, à l'identique : vente →
 * offre ; location à la nuit ou à la semaine → séjour ; toute autre location (au mois, à l'année,
 * période absente) → candidature.
 */
export function natureDuBien(bien: BienPourLaNature): NatureSaisie {
  if (bien.contract_type === 'sale') return 'offer';
  return bien.rent_period === 'daily' || bien.rent_period === 'weekly' ? 'stay' : 'application';
}

/**
 * L'écart du montant offert au prix affiché, en FRACTION (−0,105 pour 85 M sur 95 M). `null` quand
 * l'un manque ou que le prix affiché est nul : il n'y a rien à comparer.
 */
export function ecartAuPrix(offert: number | null | undefined, affiche: number | null | undefined): number | null {
  if (offert === null || offert === undefined || affiche === null || affiche === undefined) return null;
  if (!Number.isFinite(offert) || !Number.isFinite(affiche) || affiche <= 0) return null;
  return (offert - affiche) / affiche;
}

/** Les valeurs du formulaire, telles que la feuille les tient. */
export interface ValeursDeLaDemande {
  readonly nature: NatureSaisie;
  readonly propertyId: number;
  readonly customerId: number;
  /** La visite qui porte ce client (TCK-3697), quand la saisie en vient. */
  readonly visiteSource?: number;
  /** Le loyer proposé (candidature) ou le montant offert (offre) : un nombre, jamais un texte groupé. */
  readonly montant: number | null;
  /** Candidature : la date d'entrée, `YYYY-MM-DD`. */
  readonly dateEntree?: string | null;
  /** Candidature (TCK-3892) : la durée proposée en mois, son renouvellement, et le revenu mensuel déclaré, facultatif. */
  readonly dureeMois?: number | null;
  readonly renouvelable?: boolean;
  readonly revenuMensuel?: number | null;
  /** Offre : « Valable jusqu'au », `YYYY-MM-DD`, facultatif. */
  readonly validite?: string | null;
  /** Séjour (TCK-3951) : arrivée, départ, `YYYY-MM-DD`, et personnes. Aucun montant : l'API le calcule. */
  readonly arrivee?: string | null;
  readonly depart?: string | null;
  readonly personnes?: number | null;
  readonly message?: string | null;
}

/** Le corps de `POST /api/bookings` en mode personnel (TCK-2579). */
export interface CorpsDeLaDemande {
  readonly kind: NatureSaisie;
  readonly property_id: number;
  readonly customer_id: number;
  readonly from_visit_id?: number;
  readonly total_amount?: number;
  readonly start_date?: string;
  readonly end_date?: string;
  readonly guests?: number;
  readonly term_months?: number;
  readonly renewable?: boolean;
  readonly declared_monthly_income?: number;
  readonly offer_expires_at?: string;
  readonly notes?: string;
}

/**
 * Le corps envoyé : SEULEMENT ce que la nature admet. L'API interdit `end_date`, `guests` et
 * `deposit_amount` aux deux natures, `start_date` à l'offre et `offer_expires_at` à la candidature
 * (`StoreBookingRequest`, `prohibited_if`) : un champ de trop est un 422, pas un champ ignoré. Le
 * séjour n'envoie AUCUN montant : `BookingQuote` le calcule, comme pour le tunnel.
 */
export function corpsDeLaDemande(v: ValeursDeLaDemande): CorpsDeLaDemande {
  const message = v.message?.trim();
  const commun = {
    kind: v.nature,
    property_id: v.propertyId,
    customer_id: v.customerId,
    ...(v.visiteSource === undefined ? {} : { from_visit_id: v.visiteSource }),
    ...(v.nature !== 'stay' && v.montant !== null && v.montant !== undefined ? { total_amount: v.montant } : {}),
    ...(message ? { notes: message } : {}),
  };
  if (v.nature === 'stay') {
    return {
      ...commun,
      ...(v.arrivee ? { start_date: v.arrivee } : {}),
      ...(v.depart ? { end_date: v.depart } : {}),
      ...(typeof v.personnes === 'number' ? { guests: v.personnes } : {}),
    };
  }
  if (v.nature === 'application') {
    return {
      ...commun,
      ...(v.dateEntree ? { start_date: v.dateEntree } : {}),
      ...(typeof v.dureeMois === 'number' ? { term_months: v.dureeMois } : {}),
      ...(v.renouvelable === undefined ? {} : { renewable: v.renouvelable }),
      ...(typeof v.revenuMensuel === 'number' ? { declared_monthly_income: v.revenuMensuel } : {}),
    };
  }
  return { ...commun, ...(v.validite ? { offer_expires_at: v.validite } : {}) };
}

/** ADR-0110 § 1 — la durée proposée d'une candidature : 12 mois par défaut, de 1 à 120 (`StoreBookingRequest`). */
export const DUREE_PAR_DEFAUT = 12;
export function dureeAdmise(mois: unknown): mois is number {
  return typeof mois === 'number' && Number.isInteger(mois) && mois >= 1 && mois <= 120;
}

/** Les champs de la feuille, ceux sur lesquels une erreur se pose. */
export type ChampDeLaDemande = 'client' | 'bien' | 'nature' | 'montant' | 'dateEntree' | 'duree' | 'renouvelable' | 'revenu' | 'validite' | 'depart' | 'personnes' | 'message';

/**
 * Deux formes de 422, et c'est pourquoi cette table existe. Les erreurs de VALIDATION arrivent dans
 * `errors.<champ de l'API>` ; mais `booking.customer_required` et `booking.kind_mismatch` sont
 * levées par `abort_code_if` dans `BookingService` : un corps `{code, message}`, sans `errors`, que
 * `useApiForm` ne saurait poser sur aucun champ.
 */
const CHAMP_DE_L_API: Readonly<Record<string, ChampDeLaDemande>> = {
  customer_id: 'client',
  property_id: 'bien',
  kind: 'nature',
  total_amount: 'montant',
  start_date: 'dateEntree',
  end_date: 'depart',
  guests: 'personnes',
  term_months: 'duree',
  renewable: 'renouvelable',
  declared_monthly_income: 'revenu',
  offer_expires_at: 'validite',
  notes: 'message',
};

export const CHAMP_DU_CODE: Readonly<Record<string, ChampDeLaDemande>> = {
  'booking.customer_required': 'client',
  'booking.kind_mismatch': 'nature',
  // TCK-2875 — TCK-2870 : un champ que la nature n'admet pas (une caution sur une offre, un
  // financement sur une candidature) ; l'erreur se pose sur la nature choisie.
  'booking.field_not_for_kind': 'nature',
  // TCK-3951 — des nuits prises (TCK-596) : le refus se lit sous les dates du séjour.
  'booking.dates_overlap': 'depart',
  'booking.dates_unavailable': 'depart',
};

/**
 * Les erreurs d'un envoi refusé, champ par champ. Un code connu (`CHAMP_DU_CODE`) donne sa CLÉ de
 * traduction (`codes.<code>`, le front possède le texte) ; une erreur de validation, la prose déjà
 * localisée de Laravel. Ce qui ne se pose sur aucun champ revient vide : l'appelant l'affiche en tête.
 */
export function erreursDeLaDemande(
  erreur: unknown,
): { readonly champs: Partial<Record<ChampDeLaDemande, { readonly cle?: string; readonly texte?: string }>>; readonly pose: boolean } {
  const champs: Partial<Record<ChampDeLaDemande, { readonly cle?: string; readonly texte?: string }>> = {};
  const code = codeMetierDe(erreur);
  if (code && CHAMP_DU_CODE[code]) champs[CHAMP_DU_CODE[code]] = { cle: code };
  if (erreur instanceof ApiError) {
    for (const [cle, messages] of Object.entries(erreur.validationErrors ?? {})) {
      const champ = CHAMP_DE_L_API[cle];
      if (champ && !champs[champ] && messages[0]) champs[champ] = { texte: messages[0] };
    }
  }
  return { champs, pose: Object.keys(champs).length > 0 };
}
