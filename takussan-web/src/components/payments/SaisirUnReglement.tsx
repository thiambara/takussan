'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { z } from 'zod';

import { FormGlobalError, FormSelect } from '@/components/forms';
import { FormDatePicker } from '@/components/forms/FormDatePicker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useApiForm } from '@/hooks/useApiForm';
import { aujourdhuiADakar } from '@/components/leases/fiche/CartesDuBail';
import { dateEnvoyee } from '@/lib/finances/date-d-encaissement';
import { msgValidation } from '@/lib/schemas/messages';

const MOYENS = ['cash', 'bank_transfer', 'mobile_money', 'check', 'card'] as const;

const schema = z.object({
  payment_method: z.enum(MOYENS),
  paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msgValidation('common.dateInvalid')),
});
type Valeurs = z.infer<typeof schema>;

/** Le moyen, et la date sauf si c'est le jour même : l'API horodate alors à l'instant. */
export interface Reglement {
  readonly payment_method: Valeurs['payment_method'];
  readonly paid_at?: string;
}

interface SaisirUnReglementProps {
  readonly titre: string;
  /** Ce que la validation fait. */
  readonly effet: string;
  readonly montant: string;
  readonly confirmer: string;
  /** L'appel de l'API ; l'appelant ferme la feuille. Un rejet se lit dans la feuille, qui reste ouverte. */
  readonly valider: (reglement: Reglement) => Promise<unknown>;
  readonly onFermer: () => void;
}

/**
 * ADR-0158, point 8 — un règlement reçu se saisit avec son moyen et sa date, au plus tard le jour même : rien ne part à
 * l'ouverture. La date range l'argent dans un mois de recettes.
 */
export function SaisirUnReglement({ titre, effet, montant, confirmer, valider, onFermer }: SaisirUnReglementProps) {
  const t = useTranslations('payments.saisie');
  const tMoyens = useTranslations('payments.methods');
  const tCommon = useTranslations('common');
  const formId = useId();
  const { form, handleSubmit, isSubmitting, globalError } = useApiForm<Valeurs, unknown>({
    schema,
    defaultValues: { payment_method: 'cash', paid_at: aujourdhuiADakar() },
    onSubmit: ({ payment_method, paid_at }) => valider({ payment_method, ...dateEnvoyee(paid_at, aujourdhuiADakar()) }),
  });

  return (
    <Dialog open onOpenChange={(ouvert) => !ouvert && !isSubmitting && onFermer()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{titre}</DialogTitle>
          <DialogDescription>{effet}</DialogDescription>
        </DialogHeader>
        <form id={formId} onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <p className="flex justify-between gap-4 text-sm">
            <span className="text-muted-foreground">{t('montant')}</span>
            <span className="font-medium tabular-nums">{montant}</span>
          </p>
          <FormSelect<Valeurs>
            control={form.control}
            name="payment_method"
            label={t('moyen')}
            options={MOYENS.map((value) => ({ value, label: tMoyens(value) }))}
          />
          <FormDatePicker<Valeurs> control={form.control} name="paid_at" label={t('date')} max={aujourdhuiADakar()} required />
          <FormGlobalError>{globalError}</FormGlobalError>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onFermer} disabled={isSubmitting}>
            {tCommon('actions.cancel')}
          </Button>
          <Button type="submit" form={formId} enAttente={isSubmitting}>
            {confirmer}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
