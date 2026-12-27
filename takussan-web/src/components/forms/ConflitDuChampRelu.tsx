'use client';

import { createContext, useContext } from 'react';

import type { RelectureDuFormulaire } from '@/hooks/useFormulaireRelu';

import { ValeurChangeeAilleurs } from './ValeurChangeeAilleurs';

/** Posé par un formulaire qui suit ses relectures (`useFormulaireRelu`) ; absent, les champs ne disent rien. */
export const RelectureDuFormulaireContext = createContext<RelectureDuFormulaire | null>(null);

interface ConflitDuChampReluProps {
  /** Le champ, ou plusieurs qui se disent ensemble (latitude et longitude). */
  readonly name: string | readonly string[];
  readonly champId: string;
  /** La valeur telle que ce champ la montre ; telle quelle sinon. */
  readonly lisible?: (lues: Readonly<Record<string, unknown>>) => string;
}

/** TCK-3633 (P303.04) — sous un champ touché, la valeur qu'il a prise entre-temps et le geste qui la reprend ; rien sinon. */
export function ConflitDuChampRelu({ name, champId, lisible }: ConflitDuChampReluProps) {
  const relecture = useContext(RelectureDuFormulaireContext);
  const noms = typeof name === 'string' ? [name] : name;
  if (!relecture || !noms.some((nom) => relecture.changees.has(nom))) return null;
  const valeur = lisible ? lisible(relecture.lues) : String(relecture.lues[noms[0]] ?? '');
  return <ValeurChangeeAilleurs valeur={valeur} champId={champId} onReprendre={() => relecture.reprendre(noms[0])} />;
}
