'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { FormInput } from '@/components/forms/FormInput';
import { ChampsDesTermesDeLocation } from '@/components/leases/fiche/ChampsDesTermesDeLocation';
import { useApiForm } from '@/hooks/useApiForm';
import type { TermesReprisDuBien } from '@/lib/queries/candidature-et-bail';
import { schemaDesTermes, type TermesDuBail } from '@/lib/schemas/lease';
import type { LeaseDefaults } from '@/types/lease';

const REPRIS_DU_BIEN = ['monthly_charges', 'payment_day', 'entry_month_billing', 'late_fee_percent', 'late_fee_grace_days', 'early_termination_penalty_months', 'notice_period_days'] as const;

interface TermesDuBailReprisProps {
  /** L'identifiant du formulaire : le bouton « Créer le bail » du pied y est relié. */
  readonly id: string;
  readonly defauts: LeaseDefaults;
  readonly debut: string;
  readonly devise: string;
  readonly onValide: (termes: TermesReprisDuBien) => Promise<void>;
}

/**
 * TCK-3628 (P304.01) — ce que la candidature ne dit pas : charges, jour de paiement, pénalité, délai, indemnité et préavis,
 * repris du bien et de l'agence, montrés avant la création et corrigeables. Un terme absent partout reste vide et ne part pas.
 *
 * ⚠ Monté une fois les réglages lus : ce sont ses valeurs de départ, qu'une relecture ne réécrit pas sous la saisie.
 */
export function TermesDuBailRepris({ id, defauts, debut, devise, onValide }: TermesDuBailReprisProps) {
  const t = useTranslations('bookings.fiche.bailRepris');
  const tForm = useTranslations('lease.form');
  const [depart] = useState<TermesDuBail>(() => ({
    monthly_charges: defauts.monthly_charges?.value ?? null,
    payment_day: defauts.payment_day.value,
    entry_month_billing: defauts.entry_month_billing?.value ?? null,
    late_fee_percent: defauts.late_fee_percent.value,
    late_fee_grace_days: defauts.late_fee_grace_days.value,
    early_termination_penalty_months: defauts.early_termination_penalty_months.value,
    notice_period_days: defauts.notice_period_days?.value ?? null,
    // Hors du panneau : la candidature dit la caution et la fin ; le plafond et la commission se règlent sur le brouillon.
    rent_review_max_pct: null,
    deposit_amount: null,
    end_date: null,
    commission_amount: null,
  }));
  const [schema] = useState(() => schemaDesTermes(depart, debut));
  const { form, handleSubmit } = useApiForm<TermesDuBail, void>({
    schema,
    defaultValues: depart,
    onSubmit: (saisis) =>
      onValide(Object.fromEntries(REPRIS_DU_BIEN.filter((cle) => saisis[cle] !== null).map((cle) => [cle, saisis[cle]])) as TermesReprisDuBien),
  });

  return (
    <form id={id} noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4" data-slot="termes-du-bail-repris">
      <div>
        <h3 className="text-sm font-medium">{t('termes')}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{t('termesAide')}</p>
      </div>
      <ChampsDesTermesDeLocation control={form.control} devise={devise}>
        <FormInput<TermesDuBail> control={form.control} name="payment_day" profil="entier" label={tForm('paymentDay')} />
      </ChampsDesTermesDeLocation>
    </form>
  );
}
