import type { CapabilityValue } from '@/types/agency-role';

/**
 * P330.07 (ADR-0153) — ce que la personne a coché et décoché elle-même. La liste affichée est la dernière lecture plus ces
 * gestes : une capacité qu'un autre retire disparaît de l'écran, et ne revient que si la personne la coche.
 */
export interface GestesSurLesCapacites {
  readonly cochees: readonly CapabilityValue[];
  readonly decochees: readonly CapabilityValue[];
}

export const AUCUN_GESTE: GestesSurLesCapacites = { cochees: [], decochees: [] };

const sans = (liste: readonly CapabilityValue[], retirees: readonly CapabilityValue[]) => liste.filter((c) => !retirees.includes(c));

export function capacitesAffichees(lues: readonly CapabilityValue[], gestes: GestesSurLesCapacites): CapabilityValue[] {
  return [...sans(lues, gestes.decochees), ...sans(gestes.cochees, lues)];
}

/** Les gestes qui mènent de la lecture à cette liste : celle que rend la matrice après un clic. */
export function gestesVers(lues: readonly CapabilityValue[], voulues: readonly CapabilityValue[]): GestesSurLesCapacites {
  return { cochees: sans(voulues, lues), decochees: sans(lues, voulues) };
}

/** Après une relecture, un geste déjà fait n'est plus à garder : sans cela, défait ailleurs plus tard, il repartirait seul. */
export function gestesRestants(lues: readonly CapabilityValue[], { cochees, decochees }: GestesSurLesCapacites): GestesSurLesCapacites {
  return { cochees: sans(cochees, lues), decochees: decochees.filter((c) => lues.includes(c)) };
}
