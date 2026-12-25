'use client';

import { useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { FormAmountInput } from '@/components/forms/FormAmountInput';
import { FormDatePicker } from '@/components/forms/FormDatePicker';
import { FormInput } from '@/components/forms/FormInput';
import { Button } from '@/components/ui/button';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { useToast } from '@/components/ui/toast';
import { useApiForm } from '@/hooks/useApiForm';
import { useLeaseDefaults, useModifierLesTermes, type LeaseWithRelations } from '@/lib/queries/leases';
import { commissionDeVente } from '@/lib/commission-de-vente';
import { schemaDesTermes, TERMES_MODIFIABLES, type TermesDuBail } from '@/lib/schemas/lease';

/** Les termes tels que la fiche les lit ; l'indemnité et le plafond y sont ceux que le bail exécutera (figés, sinon le réglage). */
export function termesDuBail(lease: LeaseWithRelations): TermesDuBail {
  return {
    monthly_charges: lease.monthly_charges ?? null,
    late_fee_percent: lease.late_fee_percent ?? null,
    late_fee_grace_days: lease.late_fee_grace_days ?? null,
    notice_period_days: lease.notice_period_days ?? null,
    early_termination_penalty_months: lease.early_termination_penalty_months ?? null,
    rent_review_max_pct: lease.rent_review_cap_pct ?? null,
    deposit_amount: lease.deposit_amount ?? null,
    payment_day: lease.payment_day ?? null,
    end_date: lease.end_date ?? null,
    commission_amount: lease.commission_amount ?? null,
  };
}

/** Les seules clés dont la valeur a changé : une valeur venue du réglage de l'agence ne se fige pas sans qu'on y touche. */
export function termesChanges(depart: TermesDuBail, saisis: TermesDuBail): Partial<TermesDuBail> {
  return Object.fromEntries(TERMES_MODIFIABLES.filter((cle) => saisis[cle] !== depart[cle]).map((cle) => [cle, saisis[cle]]));
}

interface FeuilleDesTermesProps {
  readonly lease: LeaseWithRelations;
  readonly onFermer: () => void;
}

/**
 * TCK-3578 (P304.03) — « Modifier les termes » d'un bail en brouillon : les termes imprimés au contrat que
 * `PATCH /api/leases/{id}` admet, caution, jour de paiement et date de fin compris (TCK-3624, décision 184). Une vente n'a que ces trois-là.
 *
 * TCK-3626 — la commission s'y ajoute pour qui la fixe : l'API ne rend le taux de l'agence qu'à celui-là. Sur une vente
 * qui n'en porte aucune, elle se propose à prix × taux ; sur une location, aucun taux ne la dit.
 *
 * ⚠ Montée à l'ouverture : les valeurs de départ sont celles lues à cet instant.
 */
export function FeuilleDesTermes({ lease, onFermer }: FeuilleDesTermesProps) {
  const t = useTranslations('lease.fiche.termes');
  const tForm = useTranslations('lease.form');
  const toast = useToast();
  const idFormulaire = useId();
  const modifier = useModifierLesTermes(lease.id);
  const [depart] = useState(() => termesDuBail(lease));
  const [schema] = useState(() => schemaDesTermes(depart, lease.start_date));

  const { form, handleSubmit, isSubmitting, globalError } = useApiForm<TermesDuBail, boolean>({
    schema,
    defaultValues: depart,
    onSubmit: async (saisis) => {
      const changes = termesChanges(depart, saisis);
      if (Object.keys(changes).length === 0) return false;
      await modifier.mutateAsync(changes);
      return true;
    },
    onSuccess: (ecrit) => {
      if (ecrit) toast.add({ title: t('enregistre'), type: 'success' });
      onFermer();
    },
  });

  const estUneVente = lease.type === 'sale';
  const devise = lease.currency;
  const defauts = useLeaseDefaults(lease.property_id).data?.data;
  const fixeLaCommission = defauts !== undefined && 'agency_commission_rate' in defauts;
  const proposee = estUneVente && depart.commission_amount === null ? commissionDeVente(lease.sale_price, defauts?.agency_commission_rate?.value, devise) : null;
  useEffect(() => {
    if (proposee === null || form.getFieldState('commission_amount').isDirty) return;
    form.setValue('commission_amount', proposee, { shouldDirty: true });
  }, [proposee, form]);
  const symbole = ['XOF', 'XAF'].includes(devise.toUpperCase()) ? 'F' : devise;
  const unite = (texte: string) => (
    <span aria-hidden="true" className="text-sm">
      {texte}
    </span>
  );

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
          <Button type="submit" form={idFormulaire} size="xl" className="w-full font-semibold md:w-auto" disabled={!form.formState.isDirty || isSubmitting}>
            {t('enregistrer')}
          </Button>
        </>
      }
    >
      <form id={idFormulaire} noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4" data-testid="feuille-des-termes">
        {estUneVente ? null : <p className="text-ui text-muted-foreground">{t('aide')}</p>}
        <div className="grid grid-cols-2 items-end gap-4">
          <FormAmountInput<TermesDuBail>
            control={form.control}
            name="deposit_amount"
            label={tForm('deposit')}
            currency={devise}
            unite={symbole}
            containerClassName="col-span-2"
          />
          <FormInput<TermesDuBail> control={form.control} name="payment_day" profil="entier" label={tForm('paymentDay')} />
          <FormDatePicker<TermesDuBail> control={form.control} name="end_date" label={tForm('fin')} min={lease.start_date} formatAffiche="d MMM yyyy" />
        </div>
        {estUneVente ? null : (
          <>
            <FormAmountInput<TermesDuBail>
              control={form.control}
              name="monthly_charges"
              label={tForm('charges')}
              currency={devise}
              unite={tForm('unites.parMois', { symbole })}
            />
            <div className="grid grid-cols-2 items-end gap-4">
              <FormInput<TermesDuBail> control={form.control} name="late_fee_percent" profil="decimal" label={t('penalite')} trailing={unite('%')} />
              <FormInput<TermesDuBail> control={form.control} name="late_fee_grace_days" profil="entier" label={t('delai')} trailing={unite(tForm('unites.jours'))} />
              <FormInput<TermesDuBail> control={form.control} name="notice_period_days" profil="entier" label={tForm('preavis.titre')} trailing={unite(tForm('unites.jours'))} />
              <FormInput<TermesDuBail>
                control={form.control}
                name="early_termination_penalty_months"
                profil="entier"
                label={tForm('indemnite.titre')}
                trailing={unite(tForm('unites.mois'))}
              />
              <FormInput<TermesDuBail> control={form.control} name="rent_review_max_pct" profil="decimal" label={t('plafond')} trailing={unite('%')} />
            </div>
          </>
        )}
        {fixeLaCommission ? (
          <FormAmountInput<TermesDuBail> control={form.control} name="commission_amount" label={tForm('commission.titre')} currency={devise} unite={symbole} />
        ) : null}
        {globalError ? (
          <p role="alert" className="text-sm text-destructive">
            {globalError}
          </p>
        ) : null}
      </form>
    </FeuilleDuBas>
  );
}
