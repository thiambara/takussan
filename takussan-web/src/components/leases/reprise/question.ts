import type { DeclarationDeReprise, Lease, QuestionDeReprise } from '@/types/lease';

/**
 * ADR-0152 (TCK-3756) — ce qu'un bail déjà commencé doit déclarer réglé avant Takussan. Sur la fiche, l'API pose la question
 * (`settlement_question`) ; à la création, le bail n'existe pas encore et la même règle se lit sur la saisie.
 */
export type SaisieDeReprise = {
  /** `''` : pas de réponse ; `none` : aucun mois ; sinon le dernier mois réglé, `AAAA-MM`. */
  readonly rent_settled_until: string;
  readonly deposit_settled: '' | 'oui' | 'non';
  readonly arrears_rent: number | null;
};

export const SANS_REPONSE: SaisieDeReprise = { rent_settled_until: '', deposit_settled: '', arrears_rent: null };

export const AUCUN_MOIS = 'none';

/** Le nombre de mois payables d'avance après le mois courant (`RepriseDuBail::MOIS_D_AVANCE`). */
const MOIS_D_AVANCE = 11;

export function decalerLeMois(mois: string, n: number): string {
  const [annee, m] = mois.split('-').map(Number);
  const total = annee * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

export function questionALaCreation({
  debut,
  fin,
  caution,
  vente,
  aujourdhui,
}: {
  readonly debut: string | undefined;
  readonly fin: string | null | undefined;
  readonly caution: number | null;
  readonly vente: boolean;
  readonly aujourdhui: string;
}): QuestionDeReprise | null {
  if (vente || !debut || !/^\d{4}-\d{2}-\d{2}$/.test(debut) || debut >= aujourdhui) return null;
  const avance = decalerLeMois(aujourdhui.slice(0, 7), MOIS_D_AVANCE);
  const moisDeFin = fin ? fin.slice(0, 7) : null;
  return {
    months: { from: debut.slice(0, 7), to: moisDeFin && moisDeFin < avance ? moisDeFin : avance },
    deposit: (caution ?? 0) > 0,
    declared: false,
  };
}

/** Les mois à proposer : le mois courant et les passés, du plus récent au plus ancien, puis les mois payés d'avance. */
export function moisAProposer(question: QuestionDeReprise, moisCourant: string): { readonly mois: string; readonly dAvance: boolean }[] {
  const { from, to } = question.months;
  const passes: string[] = [];
  for (let m = to < moisCourant ? to : moisCourant; m >= from; m = decalerLeMois(m, -1)) passes.push(m);
  const avance: string[] = [];
  for (let m = decalerLeMois(moisCourant, 1); m <= to; m = decalerLeMois(m, 1)) avance.push(m);
  return [...passes.map((mois) => ({ mois, dAvance: false })), ...avance.map((mois) => ({ mois, dAvance: true }))];
}

/** Les mois d'arriéré, antérieurs au mois courant, que la réponse laisse dus. */
export function moisDArriere(question: QuestionDeReprise, reponse: string, moisCourant: string): number {
  if (reponse === '') return 0;
  const premier = reponse === AUCUN_MOIS ? question.months.from : decalerLeMois(reponse, 1);
  const [a, m] = premier.split('-').map(Number);
  const [ac, mc] = moisCourant.split('-').map(Number);
  return Math.max(0, ac * 12 + mc - (a * 12 + m));
}

/** La réponse déjà donnée à l'envoi en signature, relue du bail. */
export function saisieDuBail(lease: Pick<Lease, 'settlement' | 'settlement_question' | 'monthly_rent'>): SaisieDeReprise {
  const loyer = lease.monthly_rent;
  const deja = lease.settlement_question?.declared ? lease.settlement : null;
  if (!deja) return { ...SANS_REPONSE, arrears_rent: loyer };
  return {
    rent_settled_until: deja.rent_settled_until?.slice(0, 7) ?? AUCUN_MOIS,
    deposit_settled: deja.deposit_settled ? 'oui' : 'non',
    arrears_rent: deja.arrears_rent ?? loyer,
  };
}

/** Le corps à envoyer ; les champs sans réponse sont nommés dans `manquants`. */
export function lireLaReponse(
  question: QuestionDeReprise,
  saisie: SaisieDeReprise,
  moisCourant: string,
): { readonly declaration: DeclarationDeReprise } | { readonly manquants: (keyof SaisieDeReprise)[] } {
  const manquants: (keyof SaisieDeReprise)[] = [];
  const { from, to } = question.months;
  const mois = saisie.rent_settled_until;
  if (mois !== AUCUN_MOIS && !(mois >= from && mois <= to)) manquants.push('rent_settled_until');
  if (question.deposit && saisie.deposit_settled === '') manquants.push('deposit_settled');
  const arriere = manquants.includes('rent_settled_until') ? 0 : moisDArriere(question, mois, moisCourant);
  if (arriere > 0 && !(typeof saisie.arrears_rent === 'number' && saisie.arrears_rent > 0)) manquants.push('arrears_rent');
  if (manquants.length > 0) return { manquants };
  return {
    declaration: {
      rent_settled_until: mois,
      ...(question.deposit ? { deposit_settled: saisie.deposit_settled === 'oui' } : {}),
      ...(arriere > 0 ? { arrears_rent: saisie.arrears_rent as number } : {}),
    },
  };
}
