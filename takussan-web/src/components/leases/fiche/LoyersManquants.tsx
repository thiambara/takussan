'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { useIssueMissingRents } from '@/lib/queries/leases';

interface LoyersManquantsProps {
  readonly leaseId: number;
  /** Les mois signalés (`AAAA-MM`), servis par l'API. */
  readonly mois: readonly string[];
  readonly onFermer: () => void;
}

/** TCK-3758 (ADR-0152 § 5) — l'agence choisit, parmi les mois signalés sans loyer, ceux qui sont dus. Rien n'est coché d'avance. */
export function LoyersManquants({ leaseId, mois, onFermer }: LoyersManquantsProps) {
  const t = useTranslations('lease.fiche.loyersManquants');
  const tCommun = useTranslations('common');
  const f = useFormatteurs();
  const toast = useToast();
  const messageErreur = useMessageErreurApi();
  const emettre = useIssueMissingRents(leaseId);
  const [choisis, setChoisis] = useState<readonly string[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  // Le bail relu après un refus peut avoir perdu un mois déjà coché : il ne part plus.
  const envoi = choisis.filter((m) => mois.includes(m));

  const envoyer = async () => {
    setErreur(null);
    try {
      await emettre.mutateAsync({ months: envoi });
      toast.add({ title: t('emis', { n: envoi.length }), type: 'success' });
      onFermer();
    } catch (e) {
      setErreur(messageErreur(e));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => (o ? undefined : onFermer())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('titre')}</DialogTitle>
          <DialogDescription>{t('aide')}</DialogDescription>
        </DialogHeader>
        <fieldset className="max-h-80 overflow-y-auto">
          <legend className="sr-only">{t('mois')}</legend>
          {mois.map((m) => (
            <label key={m} className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-border text-sm last:border-b-0">
              <Checkbox checked={choisis.includes(m)} onCheckedChange={(coche) => setChoisis((c) => (coche ? [...c, m] : c.filter((x) => x !== m)))} />
              {f.date(`${m}-01`, { month: 'long', year: 'numeric' })}
            </label>
          ))}
        </fieldset>
        {erreur ? (
          <p role="alert" className="text-sm text-destructive">
            {erreur}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onFermer}>
            {tCommun('actions.cancel')}
          </Button>
          <Button type="button" disabled={envoi.length === 0 || emettre.isPending} onClick={() => void envoyer()}>
            {emettre.isPending ? t('enCours') : t('emettre', { n: envoi.length })}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
