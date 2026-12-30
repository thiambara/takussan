'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';

import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { neufAChaqueOuverture } from '@/components/ui/neuf-a-chaque-ouverture';
import { FormTextarea, FormGlobalError } from '@/components/forms';
import { useApiForm } from '@/hooks/useApiForm';
import { useRejectMaintenanceQuote } from '@/lib/queries/maintenance';
import { z } from 'zod';

/**
 * Le message de validation vient du dictionnaire — donc d'un traducteur, donc d'un hook. Le
 * schéma est bâti DANS le composant (TCK-292, lot I) plutôt qu'au module : c'est le seul endroit
 * où `t` existe. Le patron « clé portée par le schéma » du lot J vise `src/lib/schemas/`, partagé
 * entre serveur et client ; ce schéma-ci est local à un composant client, et n'en a pas besoin.
 */
// TCK-1370 (P114.03) — 10 caractères, la borne de l'API (`RejectQuoteRequest`, TCK-095) : le
// formulaire en acceptait 5, et un motif de 5 à 9 caractères revenait en 422.
const MOTIF_MIN = 10;

function construireSchema(t: (cle: string) => string) {
  return z.object({
    reason: z.string().min(MOTIF_MIN, t('reason_min_length')).max(1000),
  });
}

type FormValues = z.infer<ReturnType<typeof construireSchema>>;

export const QuoteRejectionModal = neufAChaqueOuverture(QuoteRejectionModalContenu);

function QuoteRejectionModalContenu({ 
  id, 
  open, 
  onClose,
  onRejected,
  montant,
  version,
}: { 
  readonly id: number;
  readonly open: boolean;
  readonly onClose: () => void;
  /** TCK-2654 — le refus est envoyé (et non la boîte fermée sans rien envoyer). */
  readonly onRejected?: () => void;
  /** TCK-3712 — le montant du devis refusé, redit avant l'envoi. */
  readonly montant?: string;
  /** P367.02 — le devis lu (`quote_version`). */
  readonly version?: string | null;
}) {
  const t = useTranslations('maintenance.quote.reject');
  const tCommon = useTranslations('common');
  const mutation = useRejectMaintenanceQuote(id);
  const schema = useMemo(() => construireSchema(t), [t]);

  const { form, handleSubmit, isSubmitting, globalError } = useApiForm<FormValues, unknown>({
    schema,
    defaultValues: {
      reason: '',
    },
    onSubmit: async (values) => {
      return mutation.mutateAsync({ reason: values.reason, expected_version: version ?? undefined });
    },
    onSuccess: () => {
      onRejected?.();
      onClose();
    },
  });

  return (
    // P287.09 — fermé pendant l'envoi, le dialogue emporterait le refus : « Annuler » y est déjà inerte.
    <Dialog open={open} onOpenChange={(val) => !val && !isSubmitting && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
        </DialogHeader>
        {montant ? <p className="text-sm text-muted-foreground">{t('amount', { montant })}</p> : null}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <FormGlobalError>{globalError}</FormGlobalError>
          
          <FormTextarea
            profil="texte-long"
            name="reason"
            control={form.control}
            label={t('reason_label')}
            placeholder={t('reason_placeholder')}
            rows={4}
          />

          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" variant="destructive" disabled={isSubmitting}>
              {t('confirm')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
