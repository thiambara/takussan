'use client';

import { useTranslations } from 'next-intl';

import { ValeurChangeeAilleurs } from '@/components/forms/ValeurChangeeAilleurs';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { InventoryElement, InventoryRoom } from '@/types/inventory';

import { montant } from './parcours';
import { CLE_D_ETAT } from './Pastilles';

const CHAMP_ID = 'piece-changee-ailleurs';

/**
 * TCK-3864 (P330.01) — la ligne de P303.09 pour une pièce entière : ce qu'un collègue y a changé pendant la saisie, élément
 * par élément, et le moyen de le reprendre. Enregistrer n'est pas bloqué, et garde la saisie.
 */
export function PieceChangeeAilleurs({
  depart,
  enregistree,
  onReprendre,
}: {
  readonly depart: InventoryRoom;
  readonly enregistree: InventoryRoom | undefined;
  readonly onReprendre: () => void;
}) {
  const t = useTranslations('inventory.terrain');
  const tConditions = useTranslations('inventory.conditions');
  const f = useFormatteurs();

  const champ = (nom: string, valeur: string) => t('relecture.champ', { champ: nom, valeur });
  const element = (e: InventoryElement) => {
    const retenue = montant(e.retention_amount);
    return [e.state ? t(`etats.${CLE_D_ETAT[e.state]}`) : t('relecture.nonQualifie'), e.notes, retenue ? t('relecture.retenue', { montant: f.montantCourt(retenue) }) : null, e.retention_reason]
      .filter(Boolean)
      .join(', ');
  };
  const nomme = (e: InventoryElement) => champ(e.label, element(e));

  const changes = (): string[] => {
    if (!enregistree) return [t('relecture.pieceRetiree')];
    const avant = new Map((depart.elements ?? []).map((e) => [e.id ?? e.label, e]));
    const apres = enregistree.elements ?? [];
    const restent = new Set(apres.map((e) => e.id ?? e.label));
    return [
      ...(enregistree.name !== depart.name ? [champ(t('feuillePiece.nom'), enregistree.name)] : []),
      ...(enregistree.condition !== depart.condition ? [champ(t('feuillePiece.etat'), tConditions(enregistree.condition))] : []),
      ...apres.filter((e) => nomme(e) !== nomme(avant.get(e.id ?? e.label) ?? { label: '', state: null })).map(nomme),
      ...[...avant].filter(([cle]) => !restent.has(cle)).map(([, e]) => champ(e.label, t('relecture.elementRetire'))),
      ...((enregistree.notes ?? '') !== (depart.notes ?? '') ? [champ(t('piece.note'), enregistree.notes || t('relecture.effacee'))] : []),
    ];
  };

  return (
    <div id={CHAMP_ID} tabIndex={-1} className="outline-none">
      <ValeurChangeeAilleurs valeur={changes().join(' · ')} champId={CHAMP_ID} onReprendre={onReprendre} />
    </div>
  );
}
