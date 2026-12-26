'use client';

import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface DialogueDeLEditionModifieeProps {
  readonly ouvert: boolean;
  /** Le geste demandé pendant que le formulaire du bien est modifié ; il reste lu pendant la fermeture. */
  readonly geste: 'publier' | 'dupliquer';
  readonly enCours: boolean;
  readonly onRester: () => void;
  readonly onEnregistrer: () => void;
  readonly onSansLaCorrection: () => void;
}

/** TCK-3801 (P331.05) — « Publier » enregistre d'abord ou part sans la correction ; « Dupliquer », qui quitte la page, demande. */
export function DialogueDeLEditionModifiee({ ouvert, geste, enCours, onRester, onEnregistrer, onSansLaCorrection }: DialogueDeLEditionModifieeProps) {
  const t = useTranslations('propertyDashboard.actions.editionModifiee');
  return (
    // Fermé pendant l'enregistrement, il laisserait croire que rien ne part.
    <Dialog open={ouvert} onOpenChange={(o) => (o || enCours ? null : onRester())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(`${geste}.titre`)}</DialogTitle>
          <DialogDescription>{t(`${geste}.texte`)}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onSansLaCorrection} disabled={enCours}>
            {t(`${geste}.sansLaCorrection`)}
          </Button>
          {geste === 'publier' ? (
            <Button type="button" onClick={onEnregistrer} enAttente={enCours}>
              {enCours ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              {t('publier.enregistrer')}
            </Button>
          ) : (
            <Button type="button" onClick={onRester}>
              {t('dupliquer.rester')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
