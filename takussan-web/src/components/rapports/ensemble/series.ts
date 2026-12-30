import { sommerParDevise, type MontantEnDevise } from '@/lib/format/par-devise';
import type { TimeseriesPayload } from '@/lib/queries/dashboard';

/**
 * Une série nommée de `timeseries` (`GET /api/dashboard/{agent,owner}?include=timeseries`), lue comme des
 * nombres : `null` quand l'API ne la rend pas, ou qu'elle n'a pas un point par mois — le graphique ne se
 * rend pas plutôt que de décaler les mois.
 */
export function serieDe(ts: { readonly months: readonly string[]; readonly [nom: string]: unknown } | undefined, nom: string): (number | null)[] | null {
  const brute = ts?.[nom];
  if (!ts || !Array.isArray(brute) || brute.length !== ts.months.length) return null;
  return brute.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null));
}

type Points = readonly (number | null)[];

/** Une série d'argent dans une autre devise que celle du graphique. */
export interface SerieEnAutreDevise {
  readonly devise: string;
  readonly valeurs: Points;
  readonly attendu?: Points;
}

/**
 * TCK-3246 (P268.09) — la devise d'une série d'argent, et la même série dans chaque autre devise
 * (`timeseries.currency`, `timeseries.other_currencies`) ; `attendu` : le nom de la série posée en repères.
 */
export function devisesDeLaSerie(ts: TimeseriesPayload | undefined, nom: string, attendu?: string): { readonly devise?: string; readonly autresDevises?: readonly SerieEnAutreDevise[] } {
  if (typeof ts?.currency !== 'string') return {};
  const autresDevises = (ts.other_currencies ?? []).flatMap((autre) => {
    const lire = (cle: string) => serieDe({ ...autre, months: ts.months }, cle);
    const valeurs = lire(nom);
    const attendus = attendu ? lire(attendu) : null;
    const muette = [...(valeurs ?? []), ...(attendus ?? [])].every((v) => !v);
    return valeurs && !muette ? [{ devise: autre.currency, valeurs, ...(attendus ? { attendu: attendus } : {}) }] : [];
  });
  return { devise: ts.currency, ...(autresDevises.length > 0 ? { autresDevises } : {}) };
}

const total = (points: Points): number => points.reduce<number>((s, v) => s + (v ?? 0), 0);

/** La somme d'une série de `timeseries`, par devise ; `undefined` si l'API ne dit pas la sienne. */
export function sommeDeLaSerie(ts: TimeseriesPayload | undefined, nom: string): readonly MontantEnDevise[] | undefined {
  const valeurs = serieDe(ts, nom);
  const { devise, autresDevises = [] } = devisesDeLaSerie(ts, nom);
  if (!valeurs || !devise) return undefined;
  return sommerParDevise([{ currency: devise, montant: total(valeurs) }, ...autresDevises.map((a) => ({ currency: a.devise, montant: total(a.valeurs) }))], devise);
}
