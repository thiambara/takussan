import type { PropertyDetail } from '@/types/property';

/**
 * TCK-3850 — l'étage tel qu'il se dit, au bandeau, sous le titre et dans les caractéristiques.
 *
 * L'étage et le nombre d'étages connus : « 3 / 5 ». Un seul des deux garde SON mot : cinq étages, ce
 * n'est pas « Étage 5 ». Zéro est le rez-de-chaussée, pas une absence.
 */
export function etageDuBien(
  bien: Pick<PropertyDetail, 'floor_number' | 'total_floors'>,
): { readonly cle: 'floor' | 'floors'; readonly valeur: string } | null {
  if (bien.floor_number != null) {
    return { cle: 'floor', valeur: bien.total_floors ? `${bien.floor_number} / ${bien.total_floors}` : String(bien.floor_number) };
  }
  return bien.total_floors ? { cle: 'floors', valeur: String(bien.total_floors) } : null;
}
