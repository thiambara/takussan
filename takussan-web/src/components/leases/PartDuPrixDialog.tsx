'use client';

import { useWatch } from 'react-hook-form';
import { useTranslations } from 'next-intl';

import { FormGlobalError, FormInput, FormSelect } from '@/components/forms';
import { FormDatePicker } from '@/components/forms/FormDatePicker';
import { ReferenceDejaUtilisee } from '@/components/payments/ReferenceDejaUtilisee';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useApiForm } from '@/hooks/useApiForm';
import { cheminApi } from '@/lib/chemin-api';
import { dateEnvoyee } from '@/lib/finances/date-d-encaissement';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { useRecordSalePayment } from '@/lib/queries/leases';
import { partDuPrixSchema, type PartDuPrixFormValues } from '@/lib/schemas/lease';

import { aujourdhuiADakar } from './fiche/CartesDuBail';

const MOYENS = ['cash', 'bank_transfer', 'mobile_money', 'check', 'card'] as const;

/** TCK-4062 (ADR-0174) — « Encaisser une part du prix » : le montant reçu, son jour, son moyen, sa référence. */
export function PartDuPrixDialog({
  leaseId,
  recevable,
  devise,
  onFermer,
}: {
  readonly leaseId: number;
  /** Ce que l'API accepte encore : le reste du prix, hors l'acompte attendu. */
  readonly recevable: number;
  readonly devise: string;
  readonly onFermer: () => void;
}) {
  const t = useTranslations('lease.payment');
  const tCommon = useTranslations('common');
  const f = useFormatteurs();
  const recevoir = useRecordSalePayment(leaseId);
  const { form, handleSubmit, isSubmitting, globalError } = useApiForm<PartDuPrixFormValues, unknown>({
    schema: partDuPrixSchema(recevable),
    defaultValues: { amount: recevable, payment_method: 'bank_transfer', paid_at: aujourdhuiADakar(), reference_number: '' },
    onSubmit: async ({ amount, payment_method, paid_at, reference_number }) => {
      await recevoir.mutateAsync({
        amount,
        payment_method,
        ...dateEnvoyee(paid_at, aujourdhuiADakar()),
        ...(reference_number ? { transaction_id: reference_number } : {}),
      });
      return undefined;
    },
    onSuccess: onFermer,
  });
  const reference = useWatch({ control: form.control, name: 'reference_number' });

  return (
    <Dialog open onOpenChange={(o) => (o ? undefined : onFermer())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('partDuPrix.titre')}</DialogTitle>
          <DialogDescription>{t('partDuPrix.reste', { montant: f.montantCourt(recevable, devise) })}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="space-y-4"
        >
          <FormGlobalError>{globalError}</FormGlobalError>
          <FormInput<PartDuPrixFormValues> control={form.control} name="amount" label={t('partDuPrix.montant')} profil="montant" required />
          <FormSelect<PartDuPrixFormValues>
            control={form.control}
            name="payment_method"
            label={t('method')}
            options={MOYENS.map((value) => ({ value, label: t(`methods.${value}`) }))}
          />
          <FormDatePicker<PartDuPrixFormValues> control={form.control} name="paid_at" label={t('effectiveDate')} max={aujourdhuiADakar()} required />
          <div>
            <FormInput<PartDuPrixFormValues> control={form.control} name="reference_number" label={t('reference')} />
            <ReferenceDejaUtilisee chemin={cheminApi`/api/leases/${leaseId}/payment-reference`} reference={reference} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onFermer}>
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? t('saving') : tCommon('actions.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
