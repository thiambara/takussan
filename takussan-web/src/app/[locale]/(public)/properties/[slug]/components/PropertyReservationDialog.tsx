'use client';
import { useEffect, useMemo, useState } from 'react';
import { LienLocalise } from '@/components/shared/LienLocalise';
import { hrefConnexionPour, type ActionDEntree } from '@/components/auth/lien-connexion';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { useBookingRequest } from '@/hooks/useBookingRequest';
import { usePropertyAvailability } from '@/hooks/usePropertyAvailability';
import { isNightOccupied, isStayFree } from '@/lib/occupancy';
import { submitPurchaseOffer } from '@/app/actions/property';
import { useCleIdempotence } from '@/hooks/useCleIdempotence';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { decalerJour, jourDeLApi } from '@/lib/jour-de-l-api';
import { getPrimaryCtaForProperty } from '@/lib/property-cta';
import { quoteBooking } from '@/lib/booking-quote';
import { ROUTES_LEGALES } from '@/lib/legal-routes';
import {
  cheminIntentionReservation,
  lireIndiceInvitation,
  type IntentionReservation,
} from '@/lib/property/intention-reservation';
import { garderLaSaisie, lireLaSaisie, oublierLaSaisie, texteGarde } from '@/lib/saisie-gardee';
import { useTranslations } from 'next-intl';

import type { PropertyDetail } from '@/types/property';


interface PropertyReservationDialogProps {
  property: PropertyDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
  /**
   * TCK-589 — l'intention rapportée par l'URL (`?action=reserver&debut=&fin=`) après une connexion
   * ou une inscription : elle pré-remplit les dates du formulaire de réservation.
   */
  intention?: IntentionReservation | null;
}

/**
 * TCK-2604 — le geste du bouton principal, dans la liste fermée de la connexion. Une offre d'achat
 * n'y a pas de nom : la connexion montre alors la forme directe.
 */
const ACTION_D_ENTREE: Record<ReturnType<typeof getPrimaryCtaForProperty>['action'], ActionDEntree | null> = {
  reserve: 'reservation',
  apply: 'candidature',
  offer: null,
};

export function PropertyReservationDialog({
  property,
  open,
  onOpenChange,
  onSuccess,
  intention = null,
}: PropertyReservationDialogProps) {
  const t = useTranslations('propertyReservation');
  const { user } = useAuth();
  const action = getPrimaryCtaForProperty(property).action;
  const isOfferFlow = action === 'offer';

  if (!user) {
    // TCK-589 — la connexion ET l'inscription ramènent à la fiche, boîte rouverte : sans compte, le
    // visiteur n'avait qu'une porte, et l'inscription le perdait en route.
    // TCK-2874 — l'indice d'invitation (`via=invitation`) survit à la connexion.
    const via = typeof window !== 'undefined' ? lireIndiceInvitation(window.location.search) : undefined;
    // TCK-4083 — l'offre d'achat aussi : elle ramenait à une fiche fermée, le geste à refaire.
    const retour = cheminIntentionReservation(property.slug, intention ?? {}, via);
    // TCK-2604 — une seule porte : la connexion par numéro crée le compte au premier code. Les deux
    // liens y mènent, avec l'action interrompue — la connexion montre ce bien et dit ce geste.
    const href = hrefConnexionPour(retour, ACTION_D_ENTREE[action]);
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t(`${action}.loginTitle`)}</DialogTitle>
            <DialogDescription>{t(`${action}.loginBody`)}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('cancel')}
            </Button>
            <LienLocalise
              href={href}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted transition-colors sm:min-h-8"
            >
              {t('createAccount')}
            </LienLocalise>
            <LienLocalise
              href={href}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary text-primary-foreground px-3 text-sm font-medium hover:bg-primary-deep transition-colors sm:min-h-8"
            >
              {t('signIn')}
            </LienLocalise>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {isOfferFlow ? (
          <OfferForm
            property={property}
            onClose={() => onOpenChange(false)}
            onSuccess={onSuccess}
            submitLabel={t(`${action}.submit`)}
            title={t(`${action}.dialogTitle`)}
          />
        ) : (
          <ReservationForm
            property={property}
            intention={intention}
            onClose={() => onOpenChange(false)}
            onSuccess={onSuccess}
            submitLabel={t(`${action}.submit`)}
            title={t(`${action}.dialogTitle`)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * TCK-4083 (P383.03) — la session s'est fermée pendant la saisie : l'API refuse l'envoi (401), et rien n'offrait
 * de se reconnecter. La saisie est gardée dès le refus — si l'écran devient celui du visiteur, elle y est déjà.
 */
function LienDeReconnexion({ property, dates }: { readonly property: PropertyDetail; readonly dates?: Partial<IntentionReservation> }) {
  const t = useTranslations('propertyReservation');
  const retour = cheminIntentionReservation(property.slug, dates ?? {}, lireIndiceInvitation(window.location.search));
  return (
    <LienLocalise
      href={hrefConnexionPour(retour, ACTION_D_ENTREE[getPrimaryCtaForProperty(property).action])}
      className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-2 sm:min-h-8"
    >
      {t('signIn')}
    </LienLocalise>
  );
}

const estUnRefusDeSession = (erreur: unknown): boolean => (erreur as { status?: unknown } | null)?.status === 401;

// ─── Reservation form (rent) — preserves the previous behaviour ─────────────
interface InnerFormProps {
  property: PropertyDetail;
  onClose: () => void;
  onSuccess?: () => void;
  submitLabel: string;
  title: string;
}

function ReservationForm({
  property,
  intention,
  onClose,
  onSuccess,
  submitLabel,
  title,
}: InnerFormProps & { intention: IntentionReservation | null }) {
  const t = useTranslations('propertyReservation');
  // TCK-347 — le montant dans la langue de l'écran (il passait par la locale de la devise).
  const fmt = useFormatteurs();
  const { submit, submitting, error } = useBookingRequest(property.slug);
  // TCK-589 — dates rapportées par l'intention ; une date passée ne se pré-remplit pas.
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(() =>
    intention && intention.debut >= aujourdhui ? intention.debut : '',
  );
  const [endDate, setEndDate] = useState(() =>
    intention && intention.debut >= aujourdhui ? intention.fin : '',
  );
  // TCK-4083 — la saisie gardée avant un détour par la connexion ; les dates, elles, sont dans l'adresse.
  const cle = `reservation:${property.id}`;
  const [gardee] = useState(() => lireLaSaisie(cle));
  useEffect(() => oublierLaSaisie(cle), [cle]);
  const [sessionFermee, setSessionFermee] = useState(false);
  const [guests, setGuests] = useState(() => (typeof gardee?.guests === 'number' ? gardee.guests : 1));
  const [message, setMessage] = useState(() => texteGarde(gardee, 'message'));

  const nights = useMemo(() => {
    if (!startDate || !endDate) return 0;
    const s = new Date(startDate);
    const e = new Date(endDate);
    const diff = Math.round((e.getTime() - s.getTime()) / 86_400_000);
    return Math.max(0, diff);
  }, [startDate, endDate]);

  // TCK-535 — même règle que le tunnel (TCK-530) et que l'API : `daily` × nuits, `weekly` ÷ 7.
  // Cette boîte multipliait le loyer par les nuits quelle que soit sa période.
  const quote = quoteBooking(property, nights);
  // Un loyer au mois ou à l'année n'est pas un séjour : c'est la candidature de « Postuler »
  // (TCK-165), enregistrée au montant d'UN loyer par l'API. La période s'affiche, jamais des nuits.
  const tPeriods = useTranslations('property.rentPeriodsShort');
  const longTermPeriod = property.rent_period === 'yearly' ? 'yearly' : 'monthly';

  // TCK-596 §3B — un séjour court lit les nuits déjà prises (réservées ou bloquées) et les grise.
  // Une arrivée tombe sur une nuit libre ; un départ ne franchit aucune nuit prise.
  const isShortStay = property.rent_period === 'daily' || property.rent_period === 'weekly';
  const occupied = usePropertyAvailability(property.slug, isShortStay);
  const arrivalTaken = (day: string) => isNightOccupied(day, occupied);
  const departureTaken = (day: string) => startDate !== '' && !isStayFree(startDate, day, occupied);

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setSessionFermee(false);
    try {
      await submit({
        start_date: startDate,
        end_date: endDate,
        // TCK-2892 — le nombre de voyageurs n'appartient qu'à un séjour : l'API le refuse à une
        // candidature (422 `booking.field_not_for_kind`).
        ...(isShortStay ? { guests } : {}),
        message: message || undefined,
        // TCK-2874 (ADR-0110 § 6) — ouverte par le lien d'invitation : l'API écrit `source = invitation`.
        via: lireIndiceInvitation(window.location.search),
      });
      onClose();
      onSuccess?.();
    } catch (erreur) {
      // Le message est déjà tenu par `useBookingRequest`.
      if (!estUnRefusDeSession(erreur)) return;
      garderLaSaisie(cle, { guests, message });
      setSessionFermee(true);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{t('booking.description')}</DialogDescription>
      </DialogHeader>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 text-sm">
            <span className="text-foreground">{t('booking.checkIn')}</span>
            <DatePicker
              required
              value={startDate}
              onValueChange={(day) => {
                setStartDate(day);
                // Un départ choisi avant qui franchirait désormais une nuit prise est retiré.
                if (endDate !== '' && day !== '' && !isStayFree(day, endDate, occupied)) setEndDate('');
              }}
              min={new Date().toISOString().slice(0, 10)}
              isDateDisabled={arrivalTaken}
              placeholder={t('booking.checkInPlaceholder')}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-foreground">{t('booking.checkOut')}</span>
            <DatePicker
              required
              value={endDate}
              onValueChange={setEndDate}
              min={startDate || new Date().toISOString().slice(0, 10)}
              isDateDisabled={departureTaken}
              placeholder={t('booking.checkOutPlaceholder')}
            />
          </label>
        </div>
        {isShortStay && (
          <label className="block space-y-1 text-sm">
            <span className="text-foreground">{t('booking.guests')}</span>
            <Input
              profil="entier"
              required
              min={1}
              max={20}
              placeholder={t('booking.guestsPlaceholder')}
              value={guests}
              onChange={(e) => setGuests(Math.min(20, Math.max(1, Math.trunc(Number(e.target.value)) || 1)))}
            />
          </label>
        )}
        <label className="block space-y-1 text-sm">
          <span className="text-foreground">{t('booking.message')}</span>
          <Textarea
            profil="texte-long"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={t('booking.messagePlaceholder')}
            rows={3}
            // TCK-1491 — la borne de l'API (`message`, max:1000).
            maxLength={1000}
          />
        </label>
        {quote.kind === 'stay' && quote.nights > 0 && (
          <div className="rounded-md bg-muted/60 p-3 text-sm space-y-1" data-testid="reservation-quote">
            <div className="flex justify-between gap-3">
              <span className="min-w-0 text-muted-foreground">
                {t(quote.period === 'weekly' ? 'booking.weeklyLine' : 'booking.nightsLine', {
                  price: fmt.montant(property.price, property.currency),
                  count: quote.nights,
                })}
              </span>
              <span className="shrink-0 whitespace-nowrap text-foreground">
                {fmt.montant(quote.total, property.currency)}
              </span>
            </div>
            <div className="flex justify-between gap-3 font-semibold pt-1 border-t border-border">
              <span>{t('booking.estimatedTotal')}</span>
              <span className="shrink-0 whitespace-nowrap">{fmt.montant(quote.total, property.currency)}</span>
            </div>
            <div className="flex justify-between gap-3 text-xs text-muted-foreground">
              <span>{t('booking.deposit')}</span>
              <span className="shrink-0 whitespace-nowrap">{fmt.montant(quote.deposit, property.currency)}</span>
            </div>
          </div>
        )}
        {quote.kind === 'long_term' && (
          <div className="rounded-md bg-muted/60 p-3 text-sm space-y-1" data-testid="reservation-rent">
            <div className="flex justify-between gap-3 font-semibold">
              <span>{t('booking.rentLine')}</span>
              <span className="shrink-0 whitespace-nowrap">
                {fmt.montant(property.price, property.currency)} / {tPeriods(longTermPeriod)}
              </span>
            </div>
            <p className="text-pretty text-xs text-muted-foreground">{t('booking.rentNotice')}</p>
          </div>
        )}
        {isShortStay && occupied.length > 0 && (
          <p className="bg-popover text-pretty text-xs text-muted-foreground" data-testid="reservation-occupied-hint">
            {t('booking.occupiedHint')}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {sessionFermee && <LienDeReconnexion property={property} dates={{ debut: startDate, fin: endDate }} />}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? t('sending') : submitLabel}
          </Button>
        </div>
      </form>
    </>
  );
}

// ─── Offer form (sale) — TCK-176 ────────────────────────────────────────────
function OfferForm({ property, onClose, onSuccess, submitLabel, title }: InnerFormProps) {
  const t = useTranslations('propertyReservation');
  // TCK-347 — le montant dans la langue de l'écran (il passait par la locale de la devise).
  const fmt = useFormatteurs();
  // TCK-4083 — la saisie gardée avant un détour par la connexion ; la case des conditions reste à cocher.
  const cle = `offre:${property.id}`;
  const [gardee] = useState(() => lireLaSaisie(cle));
  useEffect(() => oublierLaSaisie(cle), [cle]);
  const [sessionFermee, setSessionFermee] = useState(false);
  const [offerAmount, setOfferAmount] = useState(() => texteGarde(gardee, 'montant'));
  const [offerExpiresAt, setOfferExpiresAt] = useState(() => texteGarde(gardee, 'validite'));
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [message, setMessage] = useState(() => texteGarde(gardee, 'message'));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // TCK-1406 (ADR-0072) — la même clé d'un essai à l'autre : une offre renvoyée après une
  // réponse perdue n'en crée pas une seconde.
  const idempotence = useCleIdempotence();

  // P230.05 — `offer_expires_at` `after:today` : le lendemain du jour de l'API. `setDate()` local
  // puis `toISOString()` rendait le jour UTC lui-même au passage à l'heure d'été.
  const minExpiry = useMemo(() => decalerJour(jourDeLApi(), 1), []);

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSessionFermee(false);
    try {
      const amount = Number(offerAmount.replace(/\s+/g, ''));
      if (!Number.isFinite(amount) || amount <= 0) {
        setError(t('offerForm.invalidAmount'));
        return;
      }
      const res = await submitPurchaseOffer(
        property.slug,
        {
          offer_amount: amount,
          offer_expires_at: offerExpiresAt,
          terms_accepted: true,
          message: message || undefined,
          // TCK-2874 (ADR-0110 § 6)
          via: lireIndiceInvitation(window.location.search),
        },
        idempotence.cle(),
      );
      idempotence.apres(res);
      if (!res.ok) {
        setError(res.message);
        if (estUnRefusDeSession(res)) {
          garderLaSaisie(cle, { montant: offerAmount, validite: offerExpiresAt, message });
          setSessionFermee(true);
        }
        return;
      }
      onClose();
      onSuccess?.();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {t('offerForm.description', {
            price: fmt.montant(property.price, property.currency),
          })}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block space-y-1 text-sm">
          <span className="text-foreground">
            {t('offerForm.amount', { currency: property.currency ?? 'XOF' })}
          </span>
          <Input
            profil="montant"
            required
            min={1}
            value={offerAmount}
            onChange={(e) => setOfferAmount(e.target.value)}
            placeholder={String(property.price)}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-foreground">{t('offerForm.validity')}</span>
          <DatePicker
            required
            value={offerExpiresAt}
            onValueChange={setOfferExpiresAt}
            min={minExpiry}
            placeholder={t('offerForm.expiryPlaceholder')}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-foreground">{t('offerForm.message')}</span>
          <Textarea
            profil="texte-long"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={t('offerForm.messagePlaceholder')}
            rows={3}
            // TCK-1491 — la borne de l'API (`message`, max:1000).
            maxLength={1000}
          />
        </label>
        <label className="flex items-start gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            required
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
            className="mt-1"
          />
          <span>
            {t('offerForm.termsBefore')}{' '}
            <LienLocalise
              href={ROUTES_LEGALES.terms}
              target="_blank"
              rel="noopener"
              className="text-primary underline"
            >
              {t('offerForm.termsLink')}
            </LienLocalise>
            {' '}{t('offerForm.termsAfter')}
          </span>
        </label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {sessionFermee && <LienDeReconnexion property={property} />}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button type="submit" disabled={submitting || !termsAccepted}>
            {submitting ? t('sending') : submitLabel}
          </Button>
        </div>
      </form>
    </>
  );
}
