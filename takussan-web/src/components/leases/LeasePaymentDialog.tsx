'use client';

import { useEffect } from 'react';
import { useWatch } from 'react-hook-form';
import { useLocale, useTranslations } from 'next-intl';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EchecDeLecture } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { neufAChaqueOuverture } from '@/components/ui/neuf-a-chaque-ouverture';
import { Skeleton } from '@/components/ui/skeleton';
import { FormInput, FormSelect, FormGlobalError } from '@/components/forms';
import { ReferenceDejaUtilisee } from '@/components/payments/ReferenceDejaUtilisee';
import { FormDatePicker } from '@/components/forms/FormDatePicker';
import { useApiForm } from '@/hooks/useApiForm';
import { useLeasePayments, useMarkLeasePaymentPaid } from '@/lib/queries/leases';
import { leasePaymentSchema, type LeasePaymentFormValues } from '@/lib/schemas/lease';
import { cheminApi } from '@/lib/chemin-api';
import { dateEnvoyee, dateProposee, echeanceAncienne } from '@/lib/finances/date-d-encaissement';
import { lectureManquante } from '@/lib/nature-de-l-erreur';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Locale } from '@/i18n/config';
import { aujourdhuiADakar } from './fiche/CartesDuBail';

interface LeasePaymentDialogProps {
  readonly leaseId: number;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** TCK-2660 — l'échéance présélectionnée (« Encaisser un paiement » depuis le dossier d'un impayé). */
  readonly paiementInitial?: number;
  /** TCK-2660 — appelé après l'encaissement, avec l'échéance réglée. */
  readonly onEncaisse?: (paymentId: number) => void;
  /** P349.07 — le type du bail, quand l'écran qui ouvre le connaît : sur une vente, la caution se lit « Acompte » (ADR-0151). */
  readonly typeDuBail?: string | null;
  /** P349.07 — la personne et le bien, quand l'écran les a déjà ; sans le nom, rien ne s'affiche. */
  readonly personne?: string | null;
  readonly bien?: string | null;
}

/** Les valeurs d'enum du backend ; les libellés vivent sous `lease.payment.methods.*`. */
const PAYMENT_METHODS = ['cash', 'bank_transfer', 'mobile_money', 'check', 'card'] as const;

/**
 * TCK-681 (P13.01) — « Enregistrer un paiement reçu » RÈGLE l'échéance choisie, par `mark-paid`.
 *
 * Le dialogue créait une échéance (`POST /api/leases/{id}/payments`) avec `paid_at` et une
 * référence que la création ne lit pas : le loyer reçu devenait une ligne de plus, en attente, à
 * côté de celle qui restait due. Seules les échéances en attente ou en retard se règlent ici, comme
 * le refuse l'API pour les autres (`lease_payment.cannot_mark_paid`).
 */
export const LeasePaymentDialog = neufAChaqueOuverture(LeasePaymentDialogContenu);

function LeasePaymentDialogContenu({ leaseId, open, onOpenChange, paiementInitial, onEncaisse, typeDuBail, personne, bien }: LeasePaymentDialogProps) {
  const locale = useLocale() as Locale;
  const t = useTranslations('lease.payment');
  const tMethods = useTranslations('lease.payment.methods');
  const tCommon = useTranslations('common');
  const tEcheancier = useTranslations('lease.schedule');
  const tType = useTranslations('lease.payment.types');
  const echeances = useLeasePayments(leaseId);
  const paymentsData = echeances.data;
  const markPaid = useMarkLeasePaymentPaid(leaseId);

  const methodOptions = PAYMENT_METHODS.map((value) => ({ value, label: tMethods(value) }));
  const installmentOptions = (paymentsData?.data ?? [])
    // TCK-3011 (D2) — les échéances que l'API encaisse, dites par chaque LIGNE (`abilities.record_payment` :
    // en attente, en retard ou partielle, jamais une restitution de caution, que son reversement règle).
    .filter((p) => p.abilities?.record_payment === true)
    .map((p) => ({
      value: String(p.id),
      // P349.07 — le type d'abord : la caution et le premier loyer ont souvent le même montant et le même premier jour.
      label: [
        p.payment_type === 'deposit' && typeDuBail === 'sale' ? t('saleDeposit') : tType(tType.has(p.payment_type) ? p.payment_type : 'autre'),
        p.payment_type === 'deposit' ? formatDate(p.period_start, locale) : `${formatDate(p.period_start, locale)} → ${formatDate(p.period_end, locale)}`,
        formatCurrency(p.amount, locale, { currency: p.currency }),
      ].join(' · '),
    }));
  const nothingToSettle = installmentOptions.length === 0;

  const { form, handleSubmit, isSubmitting, globalError } = useApiForm<
    LeasePaymentFormValues,
    unknown
  >({
    schema: leasePaymentSchema,
    defaultValues: {
      payment_id: paiementInitial ? String(paiementInitial) : '',
      payment_method: 'cash',
      // P322.06 — monté ouvert, échéances déjà lues : l'effet plus bas passe avant que le champ existe, et la date restait vide.
      paid_at: dateProposee(paymentsData?.data.find((p) => p.id === paiementInitial)?.due_date, aujourdhuiADakar()),
      reference_number: '',
    },
    onSubmit: async ({ payment_id, payment_method, paid_at, reference_number }) => {
      await markPaid.mutateAsync({
        paymentId: Number(payment_id),
        payment_method,
        ...dateEnvoyee(paid_at, aujourdhuiADakar()),
        ...(reference_number ? { transaction_id: reference_number } : {}),
      });
      onEncaisse?.(Number(payment_id));
      return undefined;
    },
    onSuccess: () => onOpenChange(false),
  });

  // P324.05 (TCK-3760) — la date suit l'échéance choisie tant que l'agence ne l'a pas saisie.
  const choisie = useWatch({ control: form.control, name: 'payment_id' });
  const reference = useWatch({ control: form.control, name: 'reference_number' });
  const dueLe = paymentsData?.data.find((p) => String(p.id) === choisie)?.due_date ?? null;
  const ancienne = echeanceAncienne(dueLe, aujourdhuiADakar());
  useEffect(() => {
    if (!form.getFieldState('paid_at').isDirty) form.resetField('paid_at', { defaultValue: dateProposee(dueLe, aujourdhuiADakar()) });
  }, [form, dueLe, open]);

  // P287.09 — fermé pendant l'envoi, le dialogue rouvert laisserait encaisser deux fois.
  function changerOuverture(suivant: boolean) {
    if (isSubmitting) return;
    onOpenChange(suivant);
  }

  return (
    <Dialog open={open} onOpenChange={changerOuverture}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>
            {t('description')}
          </DialogDescription>
          {personne ? <p className="text-sm font-medium">{[personne, bien].filter(Boolean).join(' · ')}</p> : null}
        </DialogHeader>
        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="space-y-4"
        >
          <FormGlobalError>{globalError}</FormGlobalError>
          {/* P269.09 (TCK-3281) — des échéances non lues ne sont pas « aucune échéance ». */}
          {lectureManquante(echeances) ? (
            <EchecDeLecture lectures={[echeances]} message={tEcheancier('error')} />
          ) : !paymentsData ? (
            <Skeleton className="h-14 rounded-lg" />
          ) : nothingToSettle ? (
            <p className="text-sm text-muted-foreground">{t('noInstallment')}</p>
          ) : (
            <FormSelect<LeasePaymentFormValues>
              control={form.control}
              name="payment_id"
              label={t('installment')}
              options={installmentOptions}
              required
            />
          )}
          <FormSelect<LeasePaymentFormValues>
            control={form.control}
            name="payment_method"
            label={t('method')}
            options={methodOptions}
          />
          <div>
            <FormDatePicker<LeasePaymentFormValues> control={form.control} name="paid_at" label={t('effectiveDate')} max={aujourdhuiADakar()} required />
            {ancienne ? <p className="mt-1 text-xs text-muted-foreground">{t('oldInstallment')}</p> : null}
          </div>
          <div>
            <FormInput<LeasePaymentFormValues>
              control={form.control}
              name="reference_number"
              label={t('reference')}
            />
            <ReferenceDejaUtilisee chemin={cheminApi`/api/leases/${leaseId}/payment-reference`} reference={reference} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => changerOuverture(false)} disabled={isSubmitting}>
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" disabled={isSubmitting || nothingToSettle}>
              {isSubmitting ? t('saving') : tCommon('actions.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
