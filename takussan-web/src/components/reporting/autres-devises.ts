import { direLesMontants } from '@/lib/format/par-devise';

/**
 * TCK-3246 (P268.09) — un montant de la plateforme, puis le même flux dans chaque autre devise : « 1 240 000 F +
 * 300,00 € ». Le revenu d'une autre devise n'est que ses commissions : les abonnements sont dans celle de la plateforme.
 * Lu par les Rapports (`collected`, `commissions`) et par l'accueil de la console : « Ce mois » (`value`, P328.02) et les
 * files « À traiter » (`amount`, P328.04).
 */
export function avecLesAutresDevises<K extends string>(
  valeur: string | number,
  autres: readonly ({ readonly currency: string } & Readonly<Record<K, string>>)[] | undefined,
  flux: K,
  dire: (montant: number, devise?: string | null) => string,
): string {
  const suite = (autres ?? []).map((a) => ({ currency: a.currency, montant: Number(a[flux]) })).filter((m) => m.montant !== 0);
  return direLesMontants([{ currency: null, montant: Number(valeur) }, ...suite], dire);
}
