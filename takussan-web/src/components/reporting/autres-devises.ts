import { direLesMontants } from '@/lib/format/par-devise';
import type { FluxEnAutreDevise } from '@/types/super-admin';

/**
 * TCK-3246 (P268.09) — un montant de la plateforme, puis le même flux dans chaque autre devise : « 1 240 000 F +
 * 300,00 € ». Le revenu d'une autre devise n'est que ses commissions : les abonnements sont dans celle de la plateforme.
 */
export function avecLesAutresDevises(
  valeur: string | number,
  autres: readonly FluxEnAutreDevise[] | undefined,
  flux: 'collected' | 'commissions',
  dire: (montant: number, devise?: string | null) => string,
): string {
  const suite = (autres ?? []).map((a) => ({ currency: a.currency, montant: Number(a[flux]) })).filter((m) => m.montant !== 0);
  return direLesMontants([{ currency: null, montant: Number(valeur) }, ...suite], dire);
}
