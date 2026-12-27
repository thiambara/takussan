'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';

import { FormAmountInput } from '@/components/forms/FormAmountInput';
import { FormSelect } from '@/components/forms/FormSelect';
import { Button } from '@/components/ui/button';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { useToast } from '@/components/ui/toast';
import { useApiForm } from '@/hooks/useApiForm';
import { useCompleterLaCommission, type LeaseWithRelations } from '@/lib/queries/leases';
import { useAgentsDeLAgence } from '@/lib/queries/leases-file';
import { schemaDeLaCommission, type CommissionDuBail } from '@/lib/schemas/lease';

import { symboleDuTerme } from './ChampsDesTermesDeLocation';

/** Valeur repère de « aucun agent » : une valeur vide n'est pas une option du Select. */
const SANS_AGENT = 'aucun';

/**
 * P351.07 (ADR-0049, amendement du 2026-12-26) — le bailleur a activé ce bail sans commission, que lui ne fixe pas :
 * l'administrateur de l'agence saisit l'agent et la commission, une seule fois. L'agent est facultatif.
 */
export function FeuilleDeLaCommission({ lease, onFermer }: { readonly lease: LeaseWithRelations; readonly onFermer: () => void }) {
  const t = useTranslations('lease.fiche.commission');
  const tForm = useTranslations('lease.form.commission');
  const toast = useToast();
  const idFormulaire = useId();
  const completer = useCompleterLaCommission(lease.id);
  const { agents } = useAgentsDeLAgence(lease.agency_id ?? null);
  const { form, handleSubmit, isSubmitting, globalError } = useApiForm<CommissionDuBail, unknown>({
    schema: schemaDeLaCommission,
    defaultValues: { commission_amount: undefined, agent_id: SANS_AGENT },
    onSubmit: ({ commission_amount, agent_id }) =>
      completer.mutateAsync({ commission_amount, ...(agent_id === SANS_AGENT ? {} : { agent_id: Number(agent_id) }) }),
    onSuccess: () => {
      toast.add({ title: t('enregistree'), type: 'success' });
      onFermer();
    },
  });

  return (
    <FeuilleDuBas
      open
      onOpenChange={(o) => {
        if (!o && !isSubmitting) onFermer();
      }}
      titre={t('titre')}
      bureau="dialogue"
      pied={
        <>
          <Button type="button" variant="outline" className="max-md:hidden" disabled={isSubmitting} onClick={onFermer}>
            {t('annuler')}
          </Button>
          <Button type="submit" form={idFormulaire} size="xl" className="w-full font-semibold md:w-auto" disabled={isSubmitting}>
            {t('enregistrer')}
          </Button>
        </>
      }
    >
      <form id={idFormulaire} noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4" data-testid="feuille-de-la-commission">
        <p className="text-ui text-muted-foreground">{t('aide')}</p>
        <div>
          <FormAmountInput<CommissionDuBail>
            control={form.control}
            name="commission_amount"
            label={tForm('titre')}
            currency={lease.currency}
            unite={symboleDuTerme(lease.currency)}
            required
          />
          <p className="mt-1 text-xs text-muted-foreground">{tForm('aideLocation')}</p>
        </div>
        <FormSelect<CommissionDuBail>
          control={form.control}
          name="agent_id"
          label={t('agent')}
          options={[{ value: SANS_AGENT, label: t('sansAgent') }, ...(agents ?? []).map((a) => ({ value: String(a.id), label: a.nom }))]}
        />
        {globalError ? (
          <p role="alert" className="text-sm text-destructive">
            {globalError}
          </p>
        ) : null}
      </form>
    </FeuilleDuBas>
  );
}
