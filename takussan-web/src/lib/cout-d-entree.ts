/**
 * TCK-633 — le coût d'entrée d'une location mensuelle, pour l'APERÇU du parcours de création, qui
 * l'affiche avant que le bien existe.
 *
 *     total = (loyer + charges) × max(1, mois d'avance) + loyer × mois de caution + loyer × mois de frais
 *
 * TCK-3861 (ADR-0110, amendement du 2026-12-26) — une avance vide se lit « premier mois » : un mois compté.
 *
 * ⚠ Jumelle de `CoutDEntree::pour` (API). Les deux sont jugées par la MÊME fixture,
 * `takussan-api/tests/fixtures/cout-d-entree.json` : un écart d'un franc rougit une des deux
 * suites. La fiche publiée lit le total de l'API, jamais celui-ci.
 *
 * Le calcul est fait en ENTIERS (centièmes × centièmes = dix-millièmes) : en flottants,
 * `333 333 × 1,5` vaut `499 999,49999…` sur certaines entrées, et l'arrondi « demi vers le haut »
 * tombe du mauvais côté. `BigInt(…)` et non `10000n` : la cible TypeScript est ES2017.
 */
export interface EntreeCoutDEntree {
  readonly price: number | string | null | undefined;
  readonly currency: string | null | undefined;
  readonly contract_type: string | null | undefined;
  readonly rent_period: string | null | undefined;
  readonly advance_months: number | string | null | undefined;
  readonly deposit_months: number | string | null | undefined;
  readonly agency_fee_months: number | string | null | undefined;
  readonly monthly_charges: number | string | null | undefined;
}

/** Les devises sans sous-unité : le total s'arrondit au franc (principe n°3). */
const SANS_DECIMALES = new Set(['XOF', 'XAF']);

const ZERO = BigInt(0);
const DEUX = BigInt(2);
const CENT = BigInt(100);
const DIX_MILLE = BigInt(10000);

type Valeur = number | string | null | undefined;

function vide(v: Valeur): v is null | undefined | '' {
  return v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v));
}

/** « 1500.5 », 1500.5, « 0.33 » → un entier de centièmes, sans multiplier un flottant. */
function centiemes(v: Valeur): bigint {
  if (vide(v)) return ZERO;
  const texte = typeof v === 'number' ? v.toFixed(2) : String(v).trim();
  const m = /^(\d+)(?:\.(\d{1,2})\d*)?$/.exec(texte);
  if (!m) return ZERO;
  return BigInt(m[1]) * CENT + BigInt((m[2] ?? '').padEnd(2, '0'));
}

function mois(v: Valeur): bigint {
  return vide(v) ? ZERO : BigInt(Math.trunc(Number(v)) || 0);
}

/** Les mois d'avance comptés : au moins le premier. */
function moisDAvanceComptes(v: Valeur): bigint {
  const saisis = mois(v);
  return saisis > ZERO ? saisis : BigInt(1);
}

/** Le total, arrondi à l'unité de la devise (la moitié vers le haut) ; `null` = aucun bloc. */
export function coutDEntreeTotal(e: EntreeCoutDEntree): number | null {
  // Une location sans période EST mensuelle (`Property::booted()`, côté API).
  if (e.contract_type !== 'rent' || (e.rent_period || 'monthly') !== 'monthly') return null;
  if ([e.advance_months, e.deposit_months, e.agency_fee_months, e.monthly_charges].every(vide)) return null;

  const loyer = centiemes(e.price);
  const charges = centiemes(e.monthly_charges);
  const frais = centiemes(e.agency_fee_months);
  const dixMilliemes = ((loyer + charges) * moisDAvanceComptes(e.advance_months) + loyer * mois(e.deposit_months)) * CENT + loyer * frais;

  const pas = SANS_DECIMALES.has(e.currency || 'XOF') ? DIX_MILLE : CENT;
  const arrondi = (DEUX * dixMilliemes + pas) / (DEUX * pas);
  return Number(arrondi * (pas / CENT)) / 100;
}

/**
 * TCK-2643 — le « Total à l'entrée » d'un bail EN COURS DE SAISIE : la formule de `coutDEntreeTotal`
 * (décision de la session du 2026-11-12 : une seule source), mais sur les valeurs du FORMULAIRE — le
 * loyer et les charges tels que l'agent les a gardés, la caution en MONTANT (elle se saisit librement,
 * un nombre de mois n'en est que le raccourci) —, l'avance et les frais d'agence venant du bien
 * (le bail n'a pas ces colonnes).
 *
 *     total = (loyer + charges) × max(1, mois d'avance, mois de la première échéance) + caution + loyer × mois de frais
 *
 * TCK-4073 — un bail payé au trimestre ou à l'année appelle trois ou douze mois d'un coup : le total qui n'en comptait qu'un
 * annonçait moins que l'échéancier (`EcheanceDuMois::moisParPeriode`).
 *
 * ADR-0176 — un mois d'entrée facturé aux jours habités, ou offert, remplace le premier de ces mois ({@link partDuMoisDEntree}).
 *
 * Chaque part est rendue pour le détail (« Loyer … + charges … + caution … »). `null` sans loyer
 * (une vente, ou un loyer pas encore saisi).
 */
export interface EntreeDuBail {
  readonly loyer: number | null | undefined;
  readonly charges: number | null | undefined;
  readonly caution: number | null | undefined;
  readonly moisDAvance: number | null | undefined;
  readonly moisDeFrais: number | null | undefined;
  readonly devise: string | null | undefined;
  /** Les mois de la première échéance ({@link moisDeLaPremiereEcheance}) ; absent : un. */
  readonly moisParEcheance?: number;
  /** La part du mois d'entrée qui est due ({@link partDuMoisDEntree}) ; absente : le mois entier. */
  readonly partDEntree?: PartDuMois | null;
}

/** `jours` sur `sur` : 12 jours sur 31. */
export interface PartDuMois {
  readonly jours: number;
  readonly sur: number;
}

/**
 * ADR-0176 (TCK-4103) — ce que `EcheanceDuMois::partDuMoisDEntree` (API) facturera du mois d'entrée ; `null` : le mois entier, qui
 * ouvre alors la première période. Jours habités : du jour d'entrée à la fin du mois, ou du bail s'il finit avant.
 */
export function partDuMoisDEntree(choix: string | null | undefined, debut: string | null | undefined, fin?: string | null): PartDuMois | null {
  if (choix === 'free') return { jours: 0, sur: 1 };
  if (choix !== 'prorated' || !debut || !/^\d{4}-\d{2}-\d{2}$/.test(debut)) return null;
  const [annee, mois, jour] = debut.split('-').map(Number);
  if (jour === 1) return null;
  const sur = new Date(Date.UTC(annee, mois, 0)).getUTCDate();
  const dernier = fin && fin.slice(0, 7) === debut.slice(0, 7) ? Number(fin.slice(8, 10)) : sur;
  return dernier >= jour ? { jours: dernier - jour + 1, sur } : null;
}

const MOIS_PAR_FREQUENCE: Readonly<Record<string, number>> = { monthly: 1, quarterly: 3, yearly: 12 };

/** Les mois que couvre la première échéance : ceux de la fréquence, sans passer le mois de fin du bail, comme l'échéancier. */
export function moisDeLaPremiereEcheance(frequence: string | null | undefined, debut?: string | null, fin?: string | null): number {
  const periode = MOIS_PAR_FREQUENCE[frequence ?? 'monthly'] ?? 1;
  if (!debut || !fin) return periode;
  const rang = (jour: string) => Number(jour.slice(0, 4)) * 12 + Number(jour.slice(5, 7));
  const duree = rang(fin) - rang(debut) + 1;
  return Number.isFinite(duree) && duree >= 1 ? Math.min(periode, duree) : periode;
}

export interface TotalALEntree {
  readonly total: number;
  /** Les parts, chacune arrondie comme le total : loyer et charges × mois d'avance, caution, frais. */
  readonly loyer: number;
  readonly charges: number;
  readonly caution: number;
  readonly frais: number;
  readonly moisDAvance: number;
}

export function totalALEntreeDuBail(e: EntreeDuBail): TotalALEntree | null {
  if (vide(e.loyer) || !(Number(e.loyer) > 0)) return null;
  const pas = SANS_DECIMALES.has(e.devise || 'XOF') ? DIX_MILLE : CENT;
  // Des dix-millièmes, arrondis à l'unité de la devise (la moitié vers le haut), rendus en unités.
  const arrondir = (dixMilliemes: bigint) => Number(((DEUX * dixMilliemes + pas) / (DEUX * pas)) * (pas / CENT)) / 100;

  const saisie = moisDAvanceComptes(e.moisDAvance);
  const echeance = BigInt(e.moisParEcheance ?? 1);
  // ADR-0176 — un mois d'entrée facturé en partie a sa propre échéance : le premier mois d'avance, c'est lui.
  const part = e.partDEntree ?? null;
  const avance = part ? saisie - BigInt(1) : saisie > echeance ? saisie : echeance;
  const prorata = (montant: bigint) => {
    if (!part) return ZERO;
    const diviseur = BigInt(part.sur) * pas;
    return ((DEUX * montant * BigInt(part.jours) + diviseur) / (DEUX * diviseur)) * pas;
  };
  const surLesMois = (mensuel: bigint) => mensuel * avance + prorata(mensuel);
  const loyer = surLesMois(centiemes(e.loyer) * CENT);
  const charges = surLesMois(centiemes(e.charges) * CENT);
  const caution = centiemes(e.caution) * CENT;
  const frais = centiemes(e.loyer) * centiemes(e.moisDeFrais);

  return {
    total: arrondir(loyer + charges + caution + frais),
    loyer: arrondir(loyer),
    charges: arrondir(charges),
    caution: arrondir(caution),
    frais: arrondir(frais),
    moisDAvance: Number(avance),
  };
}
