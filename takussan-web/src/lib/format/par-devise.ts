/**
 * TCK-3192 (P258.03) — un total d'argent par devise : celle de l'agence d'abord, les autres à la suite,
 * sans somme commune ni conversion. L'API garde le montant de la devise de l'agence sous ses clés d'avant
 * et sert le reste dans `other_currencies` (absent quand tout est dans une seule devise).
 */

export interface MontantEnDevise {
  readonly currency: string | null | undefined;
  readonly montant: number;
}

/** Un objet de l'API dont la clé `K` est un montant, avec ses autres devises. */
export type AvecAutresDevises<K extends string = 'amount'> = {
  readonly other_currencies?: readonly ({ readonly currency: string } & Readonly<Partial<Record<K, number>>>)[];
};

/** Sans montant nul, sauf à n'avoir que lui : « 1 000 € », pas « 0 F + 1 000 € ». */
function sansZero(montants: readonly MontantEnDevise[]): readonly MontantEnDevise[] {
  const utiles = montants.filter((m) => m.montant !== 0);
  return utiles.length > 0 ? utiles : montants.slice(0, 1);
}

/** Les montants d'une clé de l'API, la devise de l'agence en tête. */
export function montantsDe<K extends string>(
  source: AvecAutresDevises<K> & Readonly<Partial<Record<K, number>>>,
  cle: K,
  devise: string | null | undefined,
): readonly MontantEnDevise[] {
  return sansZero([
    { currency: devise, montant: source[cle] ?? 0 },
    ...(source.other_currencies ?? []).map((autre) => ({ currency: autre.currency, montant: autre[cle] ?? 0 })),
  ]);
}

/** Un objet de l'API qui dit lui-même la devise de ses montants et ses autres devises (P268.06, P268.07). */
export type EnDevises<K extends string> = AvecAutresDevises<K> & Readonly<Partial<Record<K, number>>> & { readonly currency?: string | null };

/** « 100 000 F + 1 000 € » : la clé `cle` d'un objet qui porte sa `currency` ; absent, il vaut zéro. */
export function direLaCle<K extends string>(source: EnDevises<K> | null | undefined, cle: K, dire: (montant: number, devise?: string | null) => string): string {
  return direLesMontants(montantsDe(source ?? ({} as EnDevises<K>), cle, source?.currency), dire);
}

/** La même clé additionnée sur plusieurs objets, chaque devise de son côté. */
export function sommerLaCle<K extends string>(sources: readonly EnDevises<K>[], cle: K): readonly MontantEnDevise[] {
  return sommerParDevise(sources.flatMap((s) => montantsDe(s, cle, s.currency)), sources[0]?.currency);
}

/** Vrai si la clé porte un montant positif dans une devise au moins. */
export function cleEstPositive<K extends string>(source: EnDevises<K> | null | undefined, cle: K): boolean {
  return source ? unMontantPositif(montantsDe(source, cle, source.currency)) : false;
}

/** La somme d'une liste, devise par devise, `devise` en tête. */
export function sommerParDevise(montants: readonly MontantEnDevise[], devise?: string | null): readonly MontantEnDevise[] {
  const tete = devise ?? 'XOF';
  const sommes = new Map<string, number>([[tete, 0]]);
  for (const m of montants) {
    const code = m.currency ?? tete;
    sommes.set(code, (sommes.get(code) ?? 0) + m.montant);
  }
  return sansZero([...sommes].map(([currency, montant]) => ({ currency, montant })));
}

/** « 100 000 F + 1 000 € », chaque montant dit par `dire` (`montantCourt`, `montantAbrege`…). */
export function direLesMontants(montants: readonly MontantEnDevise[], dire: (montant: number, devise?: string | null) => string): string {
  return montants.map((m) => dire(m.montant, m.currency)).join(' + ');
}

/** Des montants retenus ou versés : « − 10 000 F − 100 € », chaque devise avec son signe ; « 0 F » sans signe. */
export function direLesRetenues(montants: readonly MontantEnDevise[], dire: (montant: number, devise?: string | null) => string): string {
  return montants.map((m) => (m.montant === 0 ? dire(0, m.currency) : `− ${dire(Math.abs(m.montant), m.currency)}`)).join(' ');
}

/** Vrai dès qu'une devise porte un montant positif. */
export function unMontantPositif(montants: readonly MontantEnDevise[]): boolean {
  return montants.some((m) => m.montant > 0);
}

/** Un nombre de l'API, ou sa forme de chaîne décimale ; `null` s'il est absent ou illisible. */
function montantLu(v: unknown): number | null {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

/**
 * TCK-3246 (P268.09) — les montants d'une clé lue dans une réponse qui dit sa `currency` ; `undefined` quand
 * elle ne la dit pas (API d'avant) ou que la clé n'a rien mesuré.
 */
export function montantsLus(bloc: object | null | undefined, cle: string): readonly MontantEnDevise[] | undefined {
  const b = (bloc ?? {}) as Record<string, unknown>;
  const montant = montantLu(b[cle]);
  if (typeof b.currency !== 'string' || montant === null) return undefined;
  const autres = (Array.isArray(b.other_currencies) ? b.other_currencies : []) as readonly Record<string, unknown>[];
  return sansZero([{ currency: b.currency, montant }, ...autres.map((a) => ({ currency: String(a.currency), montant: montantLu(a[cle]) ?? 0 }))]);
}

/** Un chiffre qui porte ses `montants` par devise quand l'API les dit, et sinon sa seule `valeur`. */
export function direLeChiffre(valeur: number, montants: readonly MontantEnDevise[] | undefined, dire: (montant: number, devise?: string | null) => string): string {
  return direLesMontants(montants ?? [{ currency: null, montant: valeur }], dire);
}
