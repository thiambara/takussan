/**
 * TCK-2650 — ce que la tête de la page « Paiements » du locataire dit du résumé servi par l'API
 * (`GET /api/me/rent-summary`, TCK-2649). Aucune addition de montants ici : le total et ses deux parts
 * viennent de l'API ; ce module ne fait que COMPTER les lignes pour les nommer.
 */
import { montantsDe, unMontantPositif, type MontantEnDevise } from '@/lib/format/par-devise';
import type { AgenceDuDu, LigneDuDu, ResumeDuLoyer } from '@/types/invoice';

export type LieuDuReglement = 'agence' | 'en_ligne' | 'mixte';

export interface CompositionDuDu {
  readonly loyers: number;
  readonly charges: number;
  readonly penalites: number;
  /** TCK-4058 — les lignes posées à la main par l'agence. */
  readonly regularisations: number;
  readonly penalitesPosees: number;
  /** Le début de période des loyers pénalisés, du plus récent au plus ancien (« octobre et juillet »). */
  readonly moisDesPenalites: readonly string[];
  readonly lieu: LieuDuReglement;
}

/** TCK-4065 — un montant du résumé, devise par devise : celle du bail d'abord, les autres à la suite, sans somme commune. */
export function montantsDuResume(
  resume: Pick<ResumeDuLoyer, 'parts' | 'other_currencies'> & Partial<Pick<ResumeDuLoyer, 'currency' | 'total_due'>>,
  cle: 'total_due' | 'payable_online' | 'payable_at_agency',
): readonly MontantEnDevise[] {
  return montantsDe({ ...resume.parts, total_due: resume.total_due, other_currencies: resume.other_currencies }, cle, resume.currency);
}

/** TCK-4065 — ce qui se règle chez UNE agence, dans sa devise. */
export function montantsDeLAgence(agence: AgenceDuDu, devise: string | null): readonly MontantEnDevise[] {
  return montantsDe(agence, 'payable_at_agency', agence.currency ?? devise);
}

export function compositionDuDu(resume: Pick<ResumeDuLoyer, 'items' | 'parts' | 'other_currencies'>): CompositionDuDu {
  const compte = (kind: string) => resume.items.filter((i) => i.kind === kind).length;
  const moisDesPenalites = resume.items
    .filter((i) => i.kind === 'late_fee')
    .map((i) => i.period_start ?? i.due_date)
    .filter((d): d is string => Boolean(d))
    .sort((a, b) => b.localeCompare(a));
  const enLigne = unMontantPositif(montantsDuResume(resume, 'payable_online'));
  const aLAgence = unMontantPositif(montantsDuResume(resume, 'payable_at_agency'));
  return {
    loyers: compte('rent'),
    charges: compte('charges'),
    penalites: compte('late_fee'),
    regularisations: compte('regularization'),
    penalitesPosees: compte('penalty'),
    moisDesPenalites,
    lieu: enLigne && aLAgence ? 'mixte' : enLigne ? 'en_ligne' : 'agence',
  };
}

/** Les lignes du détail, du plus récent au plus ancien, comme la maquette. */
export function lignesDuDetail(items: readonly LigneDuDu[]): readonly LigneDuDu[] {
  return [...items].sort((a, b) => (b.due_date ?? '').localeCompare(a.due_date ?? '') || b.lease_payment_id - a.lease_payment_id);
}

/** Les jours entiers entre aujourd'hui (date de Dakar, `AAAA-MM-JJ`) et une date `AAAA-MM-JJ`. */
export function joursJusquA(date: string, aujourdHui: string): number {
  const jour = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return Math.round((jour(date.slice(0, 10)) - jour(aujourdHui.slice(0, 10))) / 86_400_000);
}

/** La date du jour à Dakar (UTC+0 toute l'année), `AAAA-MM-JJ`. */
export function aujourdHuiADakar(maintenant: Date = new Date()): string {
  return maintenant.toISOString().slice(0, 10);
}

/** « octobre » commence par une voyelle : « d'octobre », « de juillet ». */
export function commenceParUneVoyelle(mot: string): boolean {
  return /^[aeiouyàâäéèêëîïôöùûü]/i.test(mot.trim());
}

export function doitALAgence(agence: AgenceDuDu): boolean {
  return unMontantPositif(montantsDeLAgence(agence, null));
}

/** TCK-4077 — les agences dont « Comment payer » donne les moyens : celles où il reste un dû, et celles d'un bail en cours. */
export function agencesAPayer(resume: ResumeDuLoyer): readonly AgenceDuDu[] {
  return (resume.agencies ?? []).filter((a) => doitALAgence(a) || a.ongoing);
}

/** TCK-4077 — le téléphone de l'agence d'UN bail, `null` si le résumé ne le connaît pas : jamais celui d'une autre. */
export function telephoneDuBail(resume: ResumeDuLoyer | null | undefined, leaseId: number | null | undefined): string | null {
  if (!resume || leaseId == null) return null;
  const agence = resume.agencies?.find((a) => a.lease_ids.includes(leaseId));
  if (agence) return agence.phone ?? agence.offline_payment?.agency_phone ?? null;
  return resume.lease?.id === leaseId ? (resume.lease.agency?.phone ?? resume.offline_payment?.agency_phone ?? null) : null;
}
