'use client';

import { useId, useState } from 'react';
import { Info } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Controller, useWatch } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { neufAChaqueOuverture } from '@/components/ui/neuf-a-chaque-ouverture';
import { FormAmountInput, FormGlobalError, FormInput, FormTextarea } from '@/components/forms';
import { FormDatePicker } from '@/components/forms/FormDatePicker';
import { PasserOutreDialog } from '@/components/leases/PasserOutreDialog';
import { checkoutEnCours, type CheckoutEnCours } from '@/components/payments/checkout-en-cours';
import { ReferenceDejaUtilisee } from '@/components/payments/ReferenceDejaUtilisee';
import { useApiForm } from '@/hooks/useApiForm';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useCreateBookingPayment, type CreateBookingPaymentPayload } from '@/lib/queries/bookings';
import { cheminApi } from '@/lib/chemin-api';
import { aujourdhuiADakar, dateEnvoyee } from '@/lib/finances/date-d-encaissement';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { bookingPaymentSchema, type BookingPaymentFormValues } from '@/lib/schemas/booking';
import { FeuilleOuPanneau, PastillesDeChoix, useEnPanneau } from './feuilles/pieces-des-feuilles';

interface BookingPaymentDialogProps {
  readonly bookingId: number;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** TCK-2594 — ce qui reste à encaisser : le montant prérempli (« Le solde restant, prérempli »). */
  readonly restant?: number | null;
  /** Le type proposé d'abord : le solde une fois l'acompte réglé, l'acompte sinon. */
  readonly typeParDefaut?: BookingPaymentFormValues['payment_type'];
  readonly devise?: string | null;
}

/** L'ordre de la maquette (le mobile d'abord), puis les moyens qu'elle ne montre pas. */
const MOYENS = ['orange_money', 'wave', 'cash', 'bank_transfer', 'check', 'free_money', 'mobile_money', 'card'] as const;
/** TCK-2877 — l'ordre de la maquette (Acompte, Solde, Caution, Autre), puis « Frais » qu'elle ne montre pas. */
const TYPES = ['deposit', 'advance', 'security_deposit', 'other', 'fee'] as const;
/** Les moyens dont la référence est le numéro d'une transaction : l'aide le nomme. */
const MOYENS_A_TRANSACTION = new Set<string>(['orange_money', 'wave', 'free_money', 'mobile_money', 'card', 'bank_transfer']);

/**
 * TCK-2594 — « Enregistrer un paiement » (maquette `app-reservations` a, écran du même nom) : la
 * feuille du bas au téléphone, le panneau droit dès `xl`. Montant prérempli du reste à encaisser,
 * type et moyen en pastilles (les huit moyens de l'API, en clair), référence, notes ; le bouton dit
 * le montant qu'il enregistre.
 */
export const BookingPaymentDialog = neufAChaqueOuverture(BookingPaymentDialogContenu);

function BookingPaymentDialogContenu({ bookingId, open, onOpenChange, restant = null, typeParDefaut = 'deposit', devise = 'XOF' }: BookingPaymentDialogProps) {
  const t = useTranslations('bookings.feuilles.paiement');
  const tTypes = useTranslations('bookings.paymentType');
  const tMoyens = useTranslations('payments.methods');
  const f = useFormatteurs();
  const panneau = useEnPanneau();
  const formId = useId();
  const createPayment = useCreateBookingPayment(bookingId);
  const prerempli = restant !== null && restant > 0 ? restant : undefined;

  // ADR-0160, point 4 — le client paie en ligne pendant que le personnel encaisse : le paiement se saisit avec un motif, ou pas.
  const [bloque, setBloque] = useState<{ checkout: CheckoutEnCours; paiement: CreateBookingPaymentPayload } | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const messageErreur = useMessageErreurApi();

  const { form, handleSubmit, isSubmitting, globalError } = useApiForm<BookingPaymentFormValues, boolean>({
    schema: bookingPaymentSchema,
    defaultValues: {
      amount: prerempli,
      payment_method: 'cash',
      payment_type: typeParDefaut,
      paid_at: aujourdhuiADakar(),
      transaction_id: '',
      notes: '',
    },
    onSubmit: async ({ paid_at, ...values }) => {
      const paiement = { ...values, ...dateEnvoyee(paid_at, aujourdhuiADakar()) };
      try {
        await createPayment.mutateAsync(paiement);
      } catch (erreur) {
        const checkout = checkoutEnCours(erreur);
        if (checkout === null) throw erreur;
        setBloque({ checkout, paiement });
        return false;
      }
      return true;
    },
    onSuccess: (enregistre) => {
      if (enregistre) onOpenChange(false);
    },
  });

  // P287.09 — fermée pendant l'envoi, la feuille rouverte laisserait enregistrer le même paiement deux fois.
  function changerOuverture(suivant: boolean) {
    if (isSubmitting) return;
    onOpenChange(suivant);
  }

  async function passerOutre(paiement: CreateBookingPaymentPayload, motif: string) {
    setRefus(null);
    try {
      await createPayment.mutateAsync({ ...paiement, override_open_checkout: true, override_reason: motif });
    } catch (erreur) {
      setRefus(messageErreur(erreur));
      return;
    }
    onOpenChange(false);
  }

  const montant = useWatch({ control: form.control, name: 'amount' });
  const moyen = useWatch({ control: form.control, name: 'payment_method' });
  const reference = useWatch({ control: form.control, name: 'transaction_id' });
  const type = useWatch({ control: form.control, name: 'payment_type' });

  const pied = (
    <Button type="submit" form={formId} size={panneau ? 'default' : 'xl'} className={panneau ? undefined : 'w-full'} disabled={isSubmitting}>
      {isSubmitting
        ? t('enregistrement')
        : typeof montant === 'number' && montant > 0
          ? t('enregistrerMontant', { montant: f.montantCourt(montant, devise) })
          : t('enregistrer')}
    </Button>
  );

  if (open && bloque !== null) {
    return (
      <PasserOutreDialog
        textes={{
          titre: t('passerOutre.titre'),
          description: (montantEnLigne) => t('passerOutre.description', { montant: montantEnLigne }),
          confirmer: t('passerOutre.confirmer'),
          motif: t('passerOutre.motif'),
          motifExemple: t('passerOutre.motifExemple'),
          enregistrer: t('passerOutre.enregistrer'),
          annuler: t('passerOutre.annuler'),
        }}
        checkout={bloque.checkout}
        occupe={createPayment.isPending}
        refus={refus}
        onAnnuler={() => {
          setRefus(null);
          setBloque(null);
        }}
        onConfirmer={(motif) => void passerOutre(bloque.paiement, motif)}
      />
    );
  }

  return (
    <FeuilleOuPanneau open={open} onOpenChange={changerOuverture} titre={t('titre')} pied={pied}>
      <form
        id={formId}
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        className="space-y-4 pt-1"
      >
        <FormGlobalError>{globalError}</FormGlobalError>
        <div>
          <FormAmountInput<BookingPaymentFormValues> control={form.control} name="amount" label={t('montant')} currency={devise} unite="F" required />
          {prerempli !== undefined ? <p className="mt-1 text-xs text-muted-foreground">{t('montantAide')}</p> : null}
        </div>
        <Controller
          control={form.control}
          name="payment_type"
          render={({ field }) => (
            <PastillesDeChoix
              libelle={t('type')}
              options={TYPES.map((v) => ({ valeur: v, libelle: tTypes(v) }))}
              valeur={field.value}
              onChange={field.onChange}
            />
          )}
        />
        <Controller
          control={form.control}
          name="payment_method"
          render={({ field }) => (
            <PastillesDeChoix
              libelle={t('moyen')}
              options={MOYENS.map((v) => ({ valeur: v, libelle: tMoyens(v) }))}
              valeur={field.value}
              onChange={field.onChange}
            />
          )}
        />
        {/* P349.08 — la date range l'argent dans un mois de recettes : visible, au jour même, jamais au-delà. */}
        <FormDatePicker<BookingPaymentFormValues> control={form.control} name="paid_at" label={t('date')} max={aujourdhuiADakar()} required />
        <div>
          <FormInput<BookingPaymentFormValues> control={form.control} name="transaction_id" label={t('reference')} />
          <ReferenceDejaUtilisee chemin={cheminApi`/api/bookings/${bookingId}/payment-reference`} reference={reference} />
          <p className="mt-1 text-xs text-muted-foreground">
            {MOYENS_A_TRANSACTION.has(moyen) ? t('referenceAide', { moyen: tMoyens(moyen) }) : moyen === 'check' ? t('referenceCheque') : t('referenceFacultative')}
          </p>
        </div>
        {/* TCK-2877 — « Autre » dit ce qu'il règle : la note est exigée (l'API aussi, `required_if`). */}
        <FormTextarea<BookingPaymentFormValues>
          control={form.control}
          name="notes"
          label={t('notes')}
          placeholder={type === 'other' ? t('notesAutre') : t('notesPlaceholder')}
          required={type === 'other'}
          rows={2}
        />
        <p className="flex gap-2 text-ui leading-snug text-muted-foreground">
          <Info className="mt-0.5 size-4 flex-none" strokeWidth={1.75} aria-hidden="true" />
          {t('recu')}
        </p>
      </form>
    </FeuilleOuPanneau>
  );
}
