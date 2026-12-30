'use client';

import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';

/**
 * TCK-3712 (P314.07) — un geste sur la décision d'un devis (l'approuver, la reprendre) se confirme : la feuille
 * redit le montant, et rien ne part avant son bouton. Elle ne porte aucun texte : la carte du fil la monte aussi,
 * là où l'espace `maintenance` n'est pas servi.
 */
export function ConfirmerLeDevis({
  open,
  onOpenChange,
  titre,
  montant,
  children,
  action,
  enCours,
  erreur,
  onConfirmer,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly titre: string;
  readonly montant: string;
  readonly children: ReactNode;
  readonly action: string;
  readonly enCours: boolean;
  readonly erreur?: ReactNode;
  readonly onConfirmer: () => void;
}) {
  return (
    <FeuilleDuBas
      open={open}
      onOpenChange={onOpenChange}
      titre={titre}
      pied={
        <Button type="button" size="lg" className="w-full" disabled={enCours} aria-busy={enCours || undefined} onClick={onConfirmer}>
          {action}
        </Button>
      }
    >
      <p className="font-display text-affiche-22 leading-tight font-semibold tabular-nums" data-slot="montant-a-confirmer">
        {montant}
      </p>
      <p className="mt-2 text-sm text-muted-foreground">{children}</p>
      {erreur ? (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {erreur}
        </p>
      ) : null}
    </FeuilleDuBas>
  );
}
