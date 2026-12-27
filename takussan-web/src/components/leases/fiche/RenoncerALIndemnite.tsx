'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { RefusDansLaSurface } from '@/components/feedback/RefusDansLaSurface';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { useWaiveExitPenalty } from '@/lib/queries/leases';
import type { Lease } from '@/types/lease';

/** `WaiveExitPenaltyRequest`. */
const MOTIF_MAX = 500;

/**
 * P355.02 (ADR-0039) — l'agence renonce à l'indemnité de départ. Le geste ne se défait pas : le dialogue dit son effet et
 * exige un motif, que le journal garde. Monté sur `abilities.waive_exit_penalty`.
 */
export function RenoncerALIndemnite({
  lease,
  onFermer,
}: {
  readonly lease: Lease;
  readonly onFermer: () => void;
}) {
  const t = useTranslations('lease.early_termination.waive');
  const f = useFormatteurs();
  const toast = useToast();
  const messageErreur = useMessageErreurApi();
  const renoncer = useWaiveExitPenalty(lease.id);
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);

  async function valider() {
    setRefus(null);
    try {
      await renoncer.mutateAsync({ reason: motif.trim() });
    } catch (e) {
      setRefus(messageErreur(e, t('echec')));
      return;
    }
    toast.add({ title: t('fait'), type: 'success' });
    onFermer();
  }

  return (
    <Dialog open onOpenChange={(ouvert) => !ouvert && !renoncer.isPending && onFermer()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('titre')}</DialogTitle>
          <DialogDescription>
            {t('effet', { montant: f.montantCourt(lease.early_termination_penalty_amount ?? 0, lease.currency) })}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="renoncer-indemnite-motif">{t('motif')}</Label>
          <Textarea
            profil="texte-long"
            id="renoncer-indemnite-motif"
            value={motif}
            maxLength={MOTIF_MAX}
            placeholder={t('motifExemple')}
            onChange={(e) => setMotif(e.target.value)}
          />
        </div>
        <RefusDansLaSurface raisons={refus === null ? [] : [refus]} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onFermer} disabled={renoncer.isPending}>
            {t('annuler')}
          </Button>
          <Button type="button" variant="destructive" onClick={() => void valider()} enAttente={renoncer.isPending} disabled={motif.trim() === ''}>
            {t('confirmer')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
