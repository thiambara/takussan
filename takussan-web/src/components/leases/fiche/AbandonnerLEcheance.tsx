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
import { useWriteOffLeasePayment } from '@/lib/queries/leases';
import type { LeasePayment } from '@/types/lease';

/** `WriteOffLeasePaymentRequest`. */
const MOTIF_MAX = 500;

/**
 * P345.04 — l'agence renonce à une échéance de loyer jamais encaissée. Le geste ne se défait pas : le dialogue dit son
 * effet et exige un motif, que le journal garde. Monté pour l'échéance choisie, sur `abilities.write_off`.
 */
export function AbandonnerLEcheance({
  leaseId,
  echeance,
  periode,
  onFermer,
}: {
  readonly leaseId: number;
  readonly echeance: LeasePayment;
  readonly periode: string;
  readonly onFermer: () => void;
}) {
  const t = useTranslations('lease.fiche.echeancier.abandon');
  const f = useFormatteurs();
  const toast = useToast();
  const messageErreur = useMessageErreurApi();
  const abandonner = useWriteOffLeasePayment(leaseId);
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);

  async function valider() {
    setRefus(null);
    try {
      await abandonner.mutateAsync({ paymentId: echeance.id, reason: motif.trim() });
    } catch (e) {
      setRefus(messageErreur(e, t('echec')));
      return;
    }
    toast.add({ title: t('fait'), type: 'success' });
    onFermer();
  }

  return (
    <Dialog open onOpenChange={(ouvert) => !ouvert && !abandonner.isPending && onFermer()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('titre')}</DialogTitle>
          <DialogDescription>
            {t('effet', { periode, montant: f.montantCourt(echeance.amount, echeance.currency) })}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="abandon-echeance-motif">{t('motif')}</Label>
          <Textarea
            profil="texte-long"
            id="abandon-echeance-motif"
            value={motif}
            maxLength={MOTIF_MAX}
            placeholder={t('motifExemple')}
            onChange={(e) => setMotif(e.target.value)}
          />
        </div>
        <RefusDansLaSurface raisons={refus === null ? [] : [refus]} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onFermer} disabled={abandonner.isPending}>
            {t('annuler')}
          </Button>
          <Button type="button" variant="destructive" onClick={() => void valider()} enAttente={abandonner.isPending} disabled={motif.trim() === ''}>
            {t('confirmer')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
