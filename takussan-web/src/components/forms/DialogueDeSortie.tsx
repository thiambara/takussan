'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { DemandeDeSortie } from '@/hooks/useDemanderAvant';

/**
 * ADR-0154 § 2 — le SEUL dialogue de sortie : une saisie modifiée, et un geste qui la jetterait. « Rester » est le geste
 * par défaut ; Échap et la croix du dialogue restent aussi. Il se branche sur `useDemanderAvant` ou `useGardeDeSortie`.
 */
export function DialogueDeSortie({
  ouvert,
  rester,
  partir,
  nombre,
}: DemandeDeSortie & {
  /** Combien de champs sont modifiés. */
  readonly nombre: number;
}) {
  const t = useTranslations('common.sortie');
  return (
    <Dialog open={ouvert} onOpenChange={(o) => (o ? null : rester())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('titre')}</DialogTitle>
          <DialogDescription>{t('texte', { n: nombre })}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={partir}>
            {t('abandonner')}
          </Button>
          <Button type="button" onClick={rester}>
            {t('rester')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
