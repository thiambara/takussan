'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Check } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { aujourdhuiADakar } from '@/lib/finances/date-d-encaissement';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { LeaseWithRelations } from '@/lib/queries/leases';
import { cn } from '@/lib/utils';
import type { LeasePayment } from '@/types/lease';

import { AnnulerLEncaissement } from './AnnulerLEncaissement';
import { estLeLocataireDuBail } from './gestes';
import { Carte, Jauge } from './PiecesDuBail';
import { RelancerLeLoyer, type RelanceDeLaFiche } from './RelanceDuLoyer';

/**
 * TCK-2645 — les cartes du dossier : Loyer (avec les charges, décision du porteur du 2026-11-10),
 * Durée, Caution. Chaque montant et chaque état est celui de l'API (le bail, ses échéances) ; seul le
 * nombre de jours de retard se compte ici, depuis l'échéance que l'API dit échue (`is_overdue`).
 */

export { aujourdhuiADakar };

/** Jours entre deux dates `AAAA-MM-JJ` — partagé avec l'échéancier, pour que la carte et la ligne disent le même retard. */
export function joursEntre(debut: string, fin: string): number {
  return Math.round((Date.parse(fin.slice(0, 10)) - Date.parse(debut.slice(0, 10))) / 86_400_000);
}

function moisEntre(debut: string, fin: string): number {
  const [ad, md, jd] = debut.slice(0, 10).split('-').map(Number);
  const [af, mf, jf] = fin.slice(0, 10).split('-').map(Number);
  return (af - ad) * 12 + (mf - md) + (jf >= jd ? 0 : -1);
}

function useMoisDe() {
  const f = useFormatteurs();
  return (date: string) => {
    const mois = f.date(date, { month: 'long' });
    return mois.charAt(0).toLocaleUpperCase(f.locale) + mois.slice(1);
  };
}

/** L'échéance de loyer qui dit « l'état du mois » : la plus ancienne en retard, sinon celle du mois en cours. */
export function echeanceDuMois(paiements: readonly LeasePayment[], aujourdhui: string): LeasePayment | null {
  const loyers = paiements
    .filter((p) => p.payment_type === 'rent' && p.status !== 'cancelled')
    .sort((a, b) => (a.due_date ?? a.period_start).localeCompare(b.due_date ?? b.period_start));
  return loyers.find((p) => p.is_overdue) ?? loyers.find((p) => (p.due_date ?? p.period_start).slice(0, 7) === aujourdhui.slice(0, 7)) ?? null;
}

export function CarteLoyer({
  lease,
  paiements,
  aRegler,
  relance,
  className,
}: {
  readonly lease: LeaseWithRelations;
  readonly paiements: readonly LeasePayment[] | undefined;
  /** Le locataire a une échéance due sans paiement en ligne (décision 14). */
  readonly aRegler?: boolean;
  /** TCK-2818 — la relance de l'échéance en retard, vers l'écran Impayés (au personnel qui l'ouvre). */
  readonly relance?: RelanceDeLaFiche;
  readonly className?: string;
}) {
  const t = useTranslations('lease.fiche.loyer');
  const tReprise = useTranslations('lease.reprise');
  const f = useFormatteurs();
  const moisDe = useMoisDe();
  const vente = lease.type === 'sale';
  const montant = vente ? lease.sale_price : lease.monthly_rent;
  const aujourdhui = aujourdhuiADakar();
  const mois = !vente && paiements ? echeanceDuMois(paiements, aujourdhui) : null;
  const charges = !vente && typeof lease.monthly_charges === 'number' && lease.monthly_charges > 0 ? lease.monthly_charges : null;
  // TCK-2645 (2026-11-14, décision 1 a) — le compte des retards, lu comme la ligne « Échéancier » du dossier
  // (hors caution, sur `is_overdue`) : au bureau, cette ligne est cachée dès `xl`, la carte le dit à sa place.
  const retards = !vente && paiements ? paiements.filter((p) => p.payment_type !== 'deposit' && p.payment_type !== 'deposit_refund' && p.is_overdue).length : 0;

  return (
    <Carte className={cn('p-4', className)} data-testid="carte-loyer">
      <p className="text-ui text-muted-foreground">
        {vente ? t('prix') : lease.payment_day ? t('echeance', { jour: lease.payment_day }) : t('titre')}
      </p>
      <p className="mt-0.5 font-display text-2xl font-semibold tracking-titre tabular-nums">
        {f.montantCourt(montant, lease.currency)}
        {vente ? null : <span className="font-sans text-sm font-normal tracking-normal text-muted-foreground"> {t('parMois')}</span>}
      </p>
      {lease.sale_settlement && (lease.status === 'active' || lease.status === 'terminating') ? (
        <p className="mt-1 text-ui text-muted-foreground tabular-nums" data-testid="argent-de-la-vente">
          {t('venteVersee', { recu: f.montantCourt(lease.sale_settlement.received, lease.currency), reste: f.montantCourt(lease.sale_settlement.remaining, lease.currency) })}
        </p>
      ) : null}
      {charges !== null ? (
        <p className="mt-1 text-ui text-muted-foreground tabular-nums">{t('charges', { montant: f.montantCourt(charges, lease.currency) })}</p>
      ) : null}
      {/* TCK-3578 — un bail sans pénalité le dit ici, avant que le contrat ne l'imprime ; absente d'une lecture, elle se tait. */}
      {!vente && lease.late_fee_percent !== undefined ? (
        <p className="mt-1 text-ui text-muted-foreground tabular-nums" data-testid="penalite-du-bail">
          {(lease.late_fee_percent ?? 0) > 0
            ? t('penalite', { taux: f.nombre(lease.late_fee_percent!, { maximumFractionDigits: 2 }), jours: lease.late_fee_grace_days ?? 0 })
            : t('sansPenalite')}
        </p>
      ) : null}
      {mois ? (
        <EtatDuMois
          echeance={mois}
          mois={moisDe(mois.due_date ?? mois.period_start)}
          aujourdhui={aujourdhui}
          retards={retards}
          geste={relance?.relancable(mois) ? <RelancerLeLoyer relance={relance} echeance={mois} /> : null}
        />
      ) : null}
      {/* TCK-3756 — les mois réglés avant Takussan n'ont pas d'échéance : la carte le dit. */}
      {lease.settlement?.rent_settled_until ? (
        <p className="mt-2 text-ui text-muted-foreground" data-testid="loyers-regles-avant">
          {tReprise('regleJusquA', { mois: f.date(lease.settlement.rent_settled_until, { month: 'long', year: 'numeric' }) })}
        </p>
      ) : null}
      {aRegler ? <p className="mt-2 text-ui text-muted-foreground">{t('aRegler')}</p> : null}
    </Carte>
  );
}

function EtatDuMois({
  echeance,
  mois,
  aujourdhui,
  retards,
  geste,
}: {
  readonly echeance: LeasePayment;
  readonly mois: string;
  readonly aujourdhui: string;
  /** Les échéances en retard du bail ; dites dès `xl` quand il y en a plus d'une (décision 1 a). */
  readonly retards: number;
  /** TCK-2818 — « Relancer » (ou le lien à copier) sous l'état d'un mois en retard. */
  readonly geste?: ReactNode;
}) {
  const t = useTranslations('lease.fiche.loyer');
  const f = useFormatteurs();
  const penalite = echeance.late_fee_outstanding > 0 ? echeance.late_fee_outstanding : null;
  if (echeance.is_overdue || echeance.status === 'late') {
    const jours = echeance.due_date ? joursEntre(echeance.due_date, aujourdhui) : 0;
    return (
      <div className="mt-3 rounded-lg bg-destructive/10 p-3" data-testid="etat-du-mois">
        <p className="flex items-center gap-2 text-sm font-medium text-destructive">
          <AlertTriangle className="size-4 flex-none" strokeWidth={2} aria-hidden="true" />
          {jours > 0 ? t('enRetard', { mois, jours }) : t('enRetardSansJours', { mois })}
        </p>
        {retards > 1 ? (
          <p className="mt-1 pl-6 text-ui font-medium text-destructive max-xl:hidden" data-testid="retards-du-loyer">
            {t('echeancesEnRetard', { n: retards })}
          </p>
        ) : null}
        {penalite !== null ? (
          <p className="mt-1 pl-6 text-ui text-foreground">
            {t.rich('penaliteDue', {
              montant: f.montantCourt(penalite, echeance.currency),
              total: f.montantCourt(totalDuDeLEcheance(echeance), echeance.currency),
              m: (morceau) => <span className="font-medium tabular-nums">{morceau}</span>,
            })}
          </p>
        ) : null}
        {geste ? <div className="pl-6">{geste}</div> : null}
      </div>
    );
  }
  if (echeance.status === 'paid') {
    return (
      <p className="mt-3 flex items-center gap-1.5 text-ui text-success" data-testid="etat-du-mois">
        <Check className="size-3.5" strokeWidth={2.25} aria-hidden="true" />
        {t('paye', { mois, date: f.jourMois(echeance.paid_at) })}
      </p>
    );
  }
  return (
    <p className="mt-3 text-ui text-muted-foreground" data-testid="etat-du-mois">
      {t('aVenir', { mois, date: f.jourMois(echeance.due_date) })}
    </p>
  );
}

/**
 * TCK-2912 — le préavis tel que la maquette le dit (« préavis 3 mois ») : en mois quand les jours en
 * font un nombre entier (30 jours le mois, la convention du contrat de TCK-2906 : « 90 jour(s) (3 mois) »),
 * en jours sinon. `null` sans préavis servi.
 */
export function usePreavis() {
  const t = useTranslations('lease.fiche.duree');
  return (jours: number | null | undefined): string | null => {
    if (typeof jours !== 'number' || jours <= 0) return null;
    return jours % 30 === 0 ? t('preavisMois', { n: jours / 30 }) : t('preavisJours', { n: jours });
  };
}

/**
 * TCK-2912 — ce qui reste dû sur une échéance, pénalité comprise : la somme que la carte « Loyer »
 * dit « total » (maquette a-1 : 1 355 000 + 67 750 = « total 1 422 750 F ») et que « Encaisser » nomme.
 */
export function totalDuDeLEcheance(echeance: Pick<LeasePayment, 'remaining_amount' | 'late_fee_outstanding'>): number {
  return echeance.remaining_amount + (echeance.late_fee_outstanding > 0 ? echeance.late_fee_outstanding : 0);
}

export function CarteDuree({ lease, className }: { readonly lease: LeaseWithRelations; readonly className?: string }) {
  const t = useTranslations('lease.fiche.duree');
  const f = useFormatteurs();
  const preavisDe = usePreavis();
  const date = (d: string) => f.date(d, { day: 'numeric', month: 'short', year: 'numeric' });
  const mois = lease.early_termination_penalty_months ?? 0;
  // TCK-3863 — un bail sans date de fin n'a pas d'indemnité : la carte le dit au lieu d'annoncer des mois.
  const sansIndemnite = lease.type !== 'sale' && lease.early_termination_penalty_applies === false;
  const indemnite = sansIndemnite ? t('sansIndemnite') : mois > 0 ? t('indemnite', { mois }) : null;
  const total = lease.end_date ? Math.max(1, moisEntre(lease.start_date, lease.end_date) + 1) : null;
  const aujourdhui = aujourdhuiADakar();
  const ecoules = Math.max(0, moisEntre(lease.start_date, aujourdhui) + 1);
  const enCours = total !== null && lease.status !== 'draft' && lease.status !== 'pending_signature' && ecoules >= 1 && ecoules <= total;
  // TCK-2912 — maquette a-1 : « Durée · préavis 3 mois », puis « 5ᵉ mois sur 36 · révision possible le
  // 1 juil. 2027 ». La date est celle de l'API (TCK-2906 : nulle sans révision possible) ; passée, la
  // révision est ouverte depuis ce jour.
  const preavis = preavisDe(lease.notice_period_days);
  const titre = [t('titre'), preavis, indemnite].filter(Boolean).join(' · ');
  const revisionLe = lease.next_revision_date ? lease.next_revision_date.slice(0, 10) : null;
  const revision = revisionLe
    ? revisionLe > aujourdhui
      ? t('revisionLe', { date: date(revisionLe) })
      : t('revisionDepuis', { date: date(revisionLe) })
    : null;
  const suivi = [enCours && total !== null ? t('avancement', { n: ecoules, total }) : null, revision].filter(Boolean).join(' · ');
  return (
    <Carte className={cn('p-4', className)} data-testid="carte-duree">
      <p className="text-ui text-muted-foreground">{titre}</p>
      <p className="mt-0.5 text-base font-semibold tabular-nums">
        {lease.end_date ? t('periode', { debut: date(lease.start_date), fin: date(lease.end_date) }) : t('sansFin', { debut: date(lease.start_date) })}
      </p>
      {enCours && total !== null ? <Jauge part={ecoules / total} className="mt-3" /> : null}
      {suivi ? (
        <p className="mt-1.5 text-ui text-muted-foreground" data-testid="suivi-de-la-duree">
          {suivi}
        </p>
      ) : null}
    </Carte>
  );
}

export function CarteCaution({
  lease,
  paiements,
  className,
}: {
  readonly lease: LeaseWithRelations;
  readonly paiements: readonly LeasePayment[] | undefined;
  readonly className?: string;
}) {
  const t = useTranslations('lease.fiche.caution');
  const f = useFormatteurs();
  const caution = lease.deposit_amount ?? 0;
  const loyer = lease.monthly_rent ?? 0;
  const enMois = loyer > 0 && caution > 0 && Number.isInteger(caution / loyer) ? caution / loyer : null;
  const ligne = paiements?.find((p) => p.payment_type === 'deposit' && p.status !== 'cancelled') ?? null;
  const tType = useTranslations('lease');
  const [annulation, setAnnulation] = useState(false);
  const { user } = useAuth();
  // P351.02 (ADR-0159, point 4) — reçue par le bailleur, il la détient : dit à lui et à l'agence.
  const chezLui = ligne?.received_by_landlord === true && user?.id === lease.landlord_id;

  let etat: { readonly texte: string; readonly ton: 'succes' | 'neutre' } | null = null;
  if (lease.deposit_refunded_at) etat = { texte: t('restituee', { date: f.jourMois(lease.deposit_refunded_at) }), ton: 'neutre' };
  else if (ligne?.status === 'paid' && ligne.paid_at) etat = { texte: t(chezLui ? 'chezVous' : ligne.received_by_landlord && !estLeLocataireDuBail(lease) ? 'chezLeBailleur' : 'encaissee', { date: f.jourMois(ligne.paid_at) }), ton: 'succes' };
  else if (ligne) etat = { texte: t('aEncaisser'), ton: 'neutre' };
  // TCK-3756 (ADR-0152) — déclarée versée avant Takussan : elle est détenue, sans échéance.
  else if (lease.settlement?.deposit_settled && lease.signed_at) etat = { texte: t('verseeAvant'), ton: 'succes' };
  // Décision 7 (b) : un bail renouvelé n'a pas d'échéance de caution, sa caution vit sur le parent.
  else if (paiements && lease.renewed_from_lease_id) etat = { texte: t('reprise'), ton: 'neutre' };

  return (
    <Carte className={cn('p-4', className)} data-testid="carte-caution">
      <p className="text-ui text-muted-foreground">{lease.type === 'sale' ? tType('payment.saleDeposit') : enMois !== null ? t('titreMois', { mois: enMois }) : t('titre')}</p>
      <p className="mt-0.5 text-base font-semibold tabular-nums">{caution > 0 ? f.montantCourt(caution, lease.currency) : '—'}</p>
      {etat ? (
        <p className={cn('mt-1.5 flex items-center gap-1.5 text-ui', etat.ton === 'succes' ? 'text-success' : 'text-muted-foreground')}>
          {etat.ton === 'succes' ? <Check className="size-3.5" strokeWidth={2.25} aria-hidden="true" /> : null}
          {etat.texte}
        </p>
      ) : null}
      {/* P349.01 — la caution n'est pas à l'échéancier : son encaissement s'annule d'ici. */}
      {ligne?.abilities?.annul_payment === true ? (
        <Button type="button" variant="link" size="sm" className="mt-1 h-auto px-0" onClick={() => setAnnulation(true)}>
          {tType('fiche.echeancier.annulation.action')}
        </Button>
      ) : null}
      {annulation && ligne ? (
        <AnnulerLEncaissement
          leaseId={lease.id}
          echeance={ligne}
          periode={lease.type === 'sale' ? tType('payment.saleDeposit') : t('titre')}
          onFermer={() => setAnnulation(false)}
        />
      ) : null}
    </Carte>
  );
}
