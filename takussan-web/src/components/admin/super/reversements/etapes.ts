import type { StatusTone } from '@/components/console/StatusBadge';
import type { Formatteurs } from '@/lib/format/useFormatteurs';
import type { PlatformPayout, PlatformPayoutNetTotal, PlatformPayoutStage, PlatformPayoutStatus } from '@/types/super-admin';

/**
 * TCK-3044 — les étapes de la chaîne d'ADR-0039 § 4, telles que la console les montre : un onglet par étape, l'URL
 * porte son identifiant (`?etape=a-payer`), l'API son statut (`filter[status]`) et son compte (`summary.stages`).
 *
 * `processing` et `failed` n'ont pas d'onglet (TCK-2078) : aucun geste de l'API ne les pose.
 */
export const ETAPES = ['a-approuver', 'a-payer', 'payes', 'annules', 'tous'] as const;
export type Etape = (typeof ETAPES)[number];

export const STATUT_DE_L_ETAPE: Readonly<Record<Etape, PlatformPayoutStatus | null>> = {
  'a-approuver': 'pending',
  'a-payer': 'approved',
  payes: 'paid',
  annules: 'cancelled',
  tous: null,
};

export const COMPTE_DE_L_ETAPE: Readonly<Record<Etape, PlatformPayoutStage | null>> = {
  'a-approuver': 'to_approve',
  'a-payer': 'to_pay',
  payes: 'paid',
  annules: 'cancelled',
  tous: null,
};

/**
 * L'onglet ouvert sans `?etape=` : le premier qui attend un geste de l'opérateur (`actionable_by_me`), sinon
 * « À approuver ».
 */
export function etapeParDefaut(aMoi: { readonly to_approve: number; readonly to_pay: number } | undefined): Etape {
  if (aMoi && aMoi.to_approve === 0 && aMoi.to_pay > 0) return 'a-payer';
  return 'a-approuver';
}

/** Le ton d'une pastille d'étape : la couleur dit l'avancement, le libellé dit l'étape. */
export const TON_DU_STATUT: Readonly<Record<PlatformPayoutStatus, StatusTone>> = {
  pending: 'attention',
  approved: 'info',
  processing: 'info',
  paid: 'success',
  failed: 'danger',
  cancelled: 'neutral',
};

/** « 1–31 oct. », « 28 sept. – 31 oct. », « → 31 oct. » (premier reversement d'une agence, sans début). */
export function periodeCourte(payout: Pick<PlatformPayout, 'period_start' | 'period_end'>, fmt: Formatteurs): string {
  const fin = fmt.jourMois(payout.period_end);
  if (!payout.period_start) return `→ ${fin}`;
  const debut = new Date(payout.period_start);
  const arrivee = payout.period_end ? new Date(payout.period_end) : null;
  if (arrivee && debut.getUTCFullYear() === arrivee.getUTCFullYear() && debut.getUTCMonth() === arrivee.getUTCMonth()) {
    return `${fmt.date(payout.period_start, { dateStyle: undefined, day: 'numeric' })}–${fin}`;
  }
  return `${fmt.jourMois(payout.period_start)} – ${fin}`;
}

/** « octobre 2026 » : le mois de la fin de période, qui nomme le reversement dans le panneau et les dialogues. */
export function moisDuReversement(payout: Pick<PlatformPayout, 'period_end'>, fmt: Formatteurs): string {
  return fmt.date(payout.period_end, { dateStyle: undefined, month: 'long', year: 'numeric' });
}

/** Un total par devise, joint : « 18 740 000 F » (table) ou « 18 740 000 F CFA » (geste). */
export function totalNet(
  totaux: readonly PlatformPayoutNetTotal[] | undefined,
  fmt: Formatteurs,
  forme: 'court' | 'geste' = 'court',
): string | null {
  if (!totaux || totaux.length === 0) return null;
  return totaux
    .map((x) => (forme === 'geste' ? fmt.montant(Number(x.net), x.currency) : fmt.montantCourt(Number(x.net), x.currency)))
    .join(' · ');
}

