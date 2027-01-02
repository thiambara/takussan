'use client';

import type { ReactNode } from 'react';
import type { Control } from 'react-hook-form';
import { useTranslations } from 'next-intl';

import { FormAmountInput } from '@/components/forms/FormAmountInput';
import { FormInput } from '@/components/forms/FormInput';
import { FormSelect } from '@/components/forms/FormSelect';
import { MOIS_D_ENTREE, type TermesDuBail } from '@/lib/schemas/lease';

interface ChampsDesTermesDeLocationProps {
  readonly control: Control<TermesDuBail>;
  readonly devise: string;
  /** Un champ de plus dans la grille, propre à l'écran. */
  readonly children?: ReactNode;
}

/** L'unité d'un champ, dite à l'œil seul : le libellé porte le sens. */
export function UniteDuTerme({ children }: { readonly children: ReactNode }) {
  return (
    <span aria-hidden="true" className="text-sm">
      {children}
    </span>
  );
}

/** « F » pour le franc CFA, le code sinon. */
export function symboleDuTerme(devise: string): string {
  return ['XOF', 'XAF'].includes(devise.toUpperCase()) ? 'F' : devise;
}

/**
 * TCK-3628 (P304.01) — charges, pénalité, délai, préavis et indemnité d'une location, aux mêmes libellés dans « Modifier les
 * termes » et dans le panneau « Nouveau bail » d'une candidature.
 */
export function ChampsDesTermesDeLocation({ control, devise, children }: ChampsDesTermesDeLocationProps) {
  const t = useTranslations('lease.fiche.termes');
  const tForm = useTranslations('lease.form');
  return (
    <>
      <FormAmountInput<TermesDuBail>
        control={control}
        name="monthly_charges"
        label={tForm('charges')}
        currency={devise}
        unite={tForm('unites.parMois', { symbole: symboleDuTerme(devise) })}
      />
      <div className="grid grid-cols-2 items-end gap-4">
        <FormInput<TermesDuBail> control={control} name="late_fee_percent" profil="decimal" label={t('penalite')} trailing={<UniteDuTerme>%</UniteDuTerme>} />
        <FormInput<TermesDuBail> control={control} name="late_fee_grace_days" profil="entier" label={t('delai')} trailing={<UniteDuTerme>{tForm('unites.jours')}</UniteDuTerme>} />
        <FormInput<TermesDuBail> control={control} name="notice_period_days" profil="entier" label={tForm('preavis.titre')} trailing={<UniteDuTerme>{tForm('unites.jours')}</UniteDuTerme>} />
        <FormInput<TermesDuBail>
          control={control}
          name="early_termination_penalty_months"
          profil="entier"
          label={tForm('indemnite.titre')}
          trailing={<UniteDuTerme>{tForm('unites.mois')}</UniteDuTerme>}
        />
        {children}
      </div>
      <FormSelect<TermesDuBail> control={control} name="entry_month_billing" label={tForm('moisDEntree.titre')} options={MOIS_D_ENTREE.map((value) => ({ value, label: tForm(`moisDEntree.choix.${value}`) }))} />
    </>
  );
}
