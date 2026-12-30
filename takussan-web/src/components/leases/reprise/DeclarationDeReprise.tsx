'use client';

import { useEffect, useId } from 'react';
import { useTranslations } from 'next-intl';
import { Controller, useForm, useWatch, type UseFormReturn } from 'react-hook-form';

import { FormAmountInput, FormError, FormSelect } from '@/components/forms';
import { Radio, RadioGroup } from '@/components/ui/radio-group';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { DeclarationDeReprise as Declaration, QuestionDeReprise } from '@/types/lease';

import { aujourdhuiADakar } from '../fiche/CartesDuBail';
import { AUCUN_MOIS, lireLaReponse, moisAProposer, moisDArriere, type SaisieDeReprise } from './question';

/**
 * ADR-0152 (TCK-3756) — la réponse, partagée par l'envoi en signature et l'activation sur papier. `lire()` rend le corps à
 * envoyer, `{}` quand rien n'est demandé, `null` quand une réponse manque (l'erreur est alors sous son champ).
 */
export function useDeclarationDeReprise(question: QuestionDeReprise | null, initiale: SaisieDeReprise) {
  const t = useTranslations('lease.reprise');
  const form = useForm<SaisieDeReprise>({ defaultValues: initiale });

  const lire = (): Declaration | { readonly rent_settled_until?: undefined } | null => {
    form.clearErrors();
    if (!question) return {};
    const lue = lireLaReponse(question, form.getValues(), aujourdhuiADakar().slice(0, 7));
    if ('declaration' in lue) return lue.declaration;
    for (const champ of lue.manquants) {
      form.setError(champ, { message: champ === 'arrears_rent' ? t('montantRequis') : t('requis') });
    }
    return null;
  };

  return { form, lire };
}

/** Les champs de la déclaration ; rien quand le bail ne commence pas dans le passé. */
export function DeclarationDeReprise({
  question,
  form,
  currency,
  loyer,
}: {
  readonly question: QuestionDeReprise | null;
  readonly form: UseFormReturn<SaisieDeReprise>;
  readonly currency: string;
  /** À la création, où le loyer se saisit encore : proposé pour les mois en retard tant que ce champ n'est pas corrigé. */
  readonly loyer?: number | null;
}) {
  const t = useTranslations('lease.reprise');
  const f = useFormatteurs();
  const id = useId();
  const reponse = useWatch({ control: form.control, name: 'rent_settled_until' });

  useEffect(() => {
    if (loyer !== undefined && !form.getFieldState('arrears_rent').isDirty) form.setValue('arrears_rent', loyer);
  }, [form, loyer]);

  if (!question) return null;

  const moisCourant = aujourdhuiADakar().slice(0, 7);
  const nomDuMois = (mois: string) => f.date(`${mois}-01`, { month: 'long', year: 'numeric' });
  const options = [
    { value: AUCUN_MOIS, label: t('aucun') },
    ...moisAProposer(question, moisCourant).map(({ mois, dAvance }) => ({
      value: mois,
      label: dAvance ? t('dAvance', { mois: nomDuMois(mois) }) : nomDuMois(mois),
    })),
  ];
  const arriere = moisDArriere(question, reponse, moisCourant);

  return (
    <section aria-labelledby={`${id}-titre`} className="space-y-3 rounded-xl border border-border bg-muted/40 p-4" data-testid="declaration-de-reprise">
      <div className="space-y-1">
        <h3 id={`${id}-titre`} className="text-sm font-semibold text-foreground">
          {t('titre')}
        </h3>
        <p className="max-w-prose text-pretty text-ui text-muted-foreground">{t('aide')}</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <FormSelect<SaisieDeReprise> control={form.control} name="rent_settled_until" label={t('loyers')} placeholder={t('choisir')} options={options} required />
        {question.deposit ? (
          <Controller
            control={form.control}
            name="deposit_settled"
            render={({ field, fieldState }) => (
              <div>
                <p id={`${id}-caution`} className="mb-1.5 text-sm font-medium">
                  {t('caution')}
                  <span aria-hidden="true" className="ml-0.5 text-destructive">*</span>
                </p>
                <RadioGroup aria-labelledby={`${id}-caution`} value={field.value} onValueChange={(v) => field.onChange(v)} className="gap-2">
                  {(['oui', 'non'] as const).map((choix) => (
                    <label key={choix} className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm">
                      <Radio
                        value={choix}
                        aria-invalid={fieldState.error ? true : undefined}
                        aria-describedby={fieldState.error ? `${id}-caution-erreur` : undefined}
                      />
                      {choix === 'oui' ? t('cautionOui') : t('cautionNon')}
                    </label>
                  ))}
                </RadioGroup>
                <FormError id={`${id}-caution-erreur`}>{fieldState.error?.message}</FormError>
              </div>
            )}
          />
        ) : null}
        {arriere > 0 ? (
          <div className="lg:col-span-2">
            <FormAmountInput<SaisieDeReprise> control={form.control} name="arrears_rent" label={t('loyerDAlors')} currency={currency} required />
            <p className="mt-1 text-xs text-muted-foreground">{t('loyerDAlorsAide', { mois: arriere })}</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
