'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { RefusDansLaSurface } from '@/components/feedback/RefusDansLaSurface';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';

/** La borne des requêtes d'annulation de l'API (`reason`). */
const MOTIF_MAX = 500;

interface GesteMotiveProps {
  readonly titre: string;
  readonly effet: string;
  readonly confirmer: string;
  readonly fait: string;
  readonly echec: string;
  readonly enCours: boolean;
  /** L'appel de l'API ; son refus se lit dans le dialogue, qui reste ouvert. */
  readonly valider: (motif: string) => Promise<unknown>;
  readonly onFermer: () => void;
}

/**
 * ADR-0158 — annuler ce qui a été saisi par erreur : le dialogue dit l'effet et exige un motif, que le journal garde.
 * Monté pour la ligne choisie, sur le droit que l'API rend.
 */
export function GesteMotive({ titre, effet, confirmer, fait, echec, enCours, valider, onFermer }: GesteMotiveProps) {
  const t = useTranslations('payments.saisie');
  const tCommon = useTranslations('common');
  const toast = useToast();
  const messageErreur = useMessageErreurApi();
  const champ = useId();
  const [motif, setMotif] = useState('');
  const [refus, setRefus] = useState<string | null>(null);

  async function envoyer() {
    setRefus(null);
    try {
      await valider(motif.trim());
    } catch (e) {
      setRefus(messageErreur(e, echec));
      return;
    }
    toast.add({ title: fait, type: 'success' });
    onFermer();
  }

  return (
    <Dialog open onOpenChange={(ouvert) => !ouvert && !enCours && onFermer()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{titre}</DialogTitle>
          <DialogDescription>{effet}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor={champ}>{t('motif')}</Label>
          <Textarea
            profil="texte-long"
            id={champ}
            value={motif}
            maxLength={MOTIF_MAX}
            placeholder={t('motifExemple')}
            onChange={(e) => setMotif(e.target.value)}
          />
        </div>
        <RefusDansLaSurface raisons={refus === null ? [] : [refus]} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onFermer} disabled={enCours}>
            {tCommon('actions.close')}
          </Button>
          <Button type="button" variant="destructive" onClick={() => void envoyer()} enAttente={enCours} disabled={motif.trim() === ''}>
            {confirmer}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
