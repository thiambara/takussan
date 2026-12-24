'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import { updatePropertyStatusAction } from '@/app/actions/dashboard-properties';
import { RefusDansLaSurface } from '@/components/feedback/RefusDansLaSurface';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { pendantLeGeste, useGesteEnVol } from '@/lib/biens/gestes-en-vol';

interface PasserLeBienDialogProps {
  readonly propertyId: number;
  readonly title: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Après le changement : la fiche du bail relit ses gestes, que `router.refresh()` ne relit pas. */
  readonly onFait?: () => void;
}

/**
 * TCK-3536 (P300.01) — « Passer le bien en « Loué » » se confirme : le texte dit ce qu'il entraîne. Rien ne change
 * sans ce geste. L'échec se dit dans le dialogue, qui ne se ferme qu'au succès (ADR-0133 § 14).
 */
export function PasserLeBienDialog({ propertyId, title, open, onOpenChange, onFait }: PasserLeBienDialogProps) {
  const t = useTranslations('bienLoue');
  const router = useRouter();
  const toast = useToast();
  const messageErreur = useMessageErreurApi();
  const [pending, startTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const enVol = useGesteEnVol(propertyId) || pending;

  const changerLOuverture = (ouvert: boolean) => {
    // Fermé pendant l'envoi, le dialogue emporterait l'échec.
    if (pending) return;
    setErreur(null);
    onOpenChange(ouvert);
  };

  const confirmer = () => {
    setErreur(null);
    startTransition(async () => {
      try {
        const resultat = await pendantLeGeste(propertyId, () => updatePropertyStatusAction(propertyId, 'rented'));
        if (!resultat.ok) {
          setErreur(resultat.message ?? t('echec'));
          return;
        }
        toast.add({ title: t('fait'), type: 'success' });
        onOpenChange(false);
        onFait?.();
        router.refresh();
      } catch (e) {
        setErreur(messageErreur(e, t('echec')));
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={changerLOuverture}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('titre')}</DialogTitle>
          <DialogDescription>{t.rich('corps', { title, b: (morceaux) => <strong>{morceaux}</strong> })}</DialogDescription>
        </DialogHeader>
        <RefusDansLaSurface raisons={erreur === null ? [] : [erreur]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => changerLOuverture(false)} disabled={enVol}>
            {t('plusTard')}
          </Button>
          <Button onClick={confirmer} disabled={enVol}>
            {enVol ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {t('passer')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
