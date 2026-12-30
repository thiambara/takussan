'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Check, ChevronRight, Info, XIcon } from 'lucide-react';

import { EtatDeLecture, Geste, RecapitulatifDuGeste, SecondFacteur } from '@/components/admin/super/briques';
import { StatusBadge, type StatusTone } from '@/components/console/StatusBadge';
import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { useAuth } from '@/context/AuthContext';
import { commenceParUneVoyelle } from '@/lib/audit-events';
import { aujourdhuiADakar } from '@/lib/finances/date-d-encaissement';
import { useFormatteurs, VALEUR_ABSENTE, type Formatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import {
  approveAdminPlatformPayout,
  cancelAdminPlatformPayout,
  fetchAdminPlatformPayout,
  markAdminPlatformPayoutPaid,
} from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';
import type { PlatformPayout, PlatformPayoutBreakdownGroup } from '@/types/super-admin';

import { moisDuReversement, TON_DU_STATUT } from './etapes';

/**
 * TCK-3044 (audit 10, chantier B, décision 4a) — **le panneau d'un reversement** : la chaîne nommée (clôturé par…,
 * approuvé par…, payé par…), brut / commission / net, les paiements qui le composent, la ventilation, et UN geste :
 * celui de l'étape.
 *
 *  · Quatre yeux lisibles : à qui a clôturé, « Approuver » n'est pas rendu ; à qui a approuvé, « Marquer payé » non
 *    plus — la phrase de la chaîne les remplace. Le serveur reste juge (`segregation.*`, l'agence bénéficiaire).
 *  · Quand aucun super-admin ne peut approuver (`no_approver_left`, TCK-3455), la phrase cite la sortie.
 *  · Chaque geste passe par `<Geste>` puis par `RecapitulatifDuGeste` (l'effet, puis le second facteur).
 *  · Au téléphone (`lecture`), le détail se lit, aucun geste n'est rendu.
 *
 * Les montants sont ceux de l'API (principe 3) : le panneau n'en calcule aucun.
 */

interface PanneauDuReversementProps {
  readonly payoutId: number;
  /** Au téléphone : le détail en lecture, sans geste, en écran à part. */
  readonly lecture?: boolean;
  /** Au téléphone : la liste quittée, repli de la flèche que la barre de la coque porte. */
  readonly retour?: string;
  readonly surFermer: () => void;
  readonly className?: string;
}

type GesteOuvert = 'approuver' | 'payer' | 'annuler' | null;

export function PanneauDuReversement({ payoutId, lecture = false, retour, surFermer, className }: PanneauDuReversementProps) {
  const t = useTranslations('superAdmin.reversements.panneau');
  const query = useQuery({
    queryKey: ['super-admin', 'payouts', 'detail', payoutId],
    queryFn: () => fetchAdminPlatformPayout(payoutId),
  });
  const titre = useRef<HTMLHeadingElement>(null);

  // Le focus entre dans le panneau à l'ouverture (AC6) ; `Échap` le ferme, l'appelant rend le focus à la ligne.
  useEffect(() => {
    titre.current?.focus();
  }, [payoutId]);
  useEffect(() => {
    if (lecture) return undefined;
    const surTouche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Un dialogue ouvert (récapitulatif, calendrier) consomme sa propre touche.
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      surFermer();
    };
    document.addEventListener('keydown', surTouche);
    return () => document.removeEventListener('keydown', surTouche);
  }, [lecture, surFermer]);

  const payout = query.data?.data;

  if (lecture) return <EcranDuReversement payoutId={payoutId} payout={payout} query={query} titre={titre} retour={retour ?? '/super-admin/payouts'} className={className} />;

  return (
    <aside
      aria-labelledby={`reversement-${payoutId}-titre`}
      data-testid="panneau-reversement"
      className={cn(
        'flex min-w-0 flex-col bg-card',
        lecture
          ? ''
          : 'w-full rounded-xl border border-border max-xl:mt-4 xl:sticky xl:top-4 xl:max-h-[calc(100dvh-8rem)] xl:w-[22.5rem] xl:flex-none xl:self-start',
        className,
      )}
    >
      <div className={cn('flex-none', lecture ? 'pb-3' : 'border-b border-border px-4 py-3')}>
        <div className="flex items-center gap-2">
          <h2
            ref={titre}
            id={`reversement-${payoutId}-titre`}
            tabIndex={-1}
            className="min-w-0 flex-1 truncate rounded-sm text-[0.9375rem] font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring"
          >
            {payout ? <TitreDuReversement payout={payout} /> : t('chargement')}
          </h2>
          {payout ? <PastilleDEtape payout={payout} point /> : null}
          {lecture ? null : (
            <Button type="button" variant="ghost" size="icon" className="-mr-2 size-8 flex-none" onClick={surFermer}>
              <XIcon className="size-4" aria-hidden="true" />
              <span className="sr-only">{t('fermer')}</span>
            </Button>
          )}
        </div>
        {payout?.agency ? (
          <Link
            href={`/super-admin/agencies/${payout.agency.id}`}
            className="mt-1 inline-flex items-center gap-1 rounded-sm text-detail font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
          >
            {t('ficheDeLAgence')} <ChevronRight className="size-3.5" aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      <EtatDeLecture
        chargement={query.isPending}
        erreur={query.error}
        donnee={query.data}
        onRetry={() => void query.refetch()}
        lignesDeSquelette={4}
        className={lecture ? '' : 'p-4'}
      >
        {payout ? (
          <>
            <div className={cn('min-h-0 flex-1 space-y-5', lecture ? '' : 'overflow-y-auto px-4 py-4')}>
              <Corps payout={payout} />
            </div>
            {lecture ? (
              <p className="pt-4 text-[0.8125rem] text-muted-foreground" data-testid="reversement-lecture-seule">
                {t('lectureSeule')}
              </p>
            ) : (
              <GesteDeLEtape payout={payout} />
            )}
          </>
        ) : null}
      </EtatDeLecture>
    </aside>
  );
}

/**
 * Fidélité TCK-3044 (a-1, a-2, a-4 au téléphone) — le détail est un ÉCRAN À PART (maquette `DetailTelephone`) : la liste
 * n'est plus rendue dessous (`Reversements`), et la barre du haut porte la flèche de retour et « Dakar Immo · oct. ».
 * Cette barre est celle de la COQUE : l'écran la DÉCLARE (`DeclarerEnTete`, forme `detail`, repli vers la liste quittée),
 * comme une page `/app` ; il ne la dessine pas. Puis la pastille de l'étape et le net, la chaîne, les chiffres, les
 * paiements, le lien vers la fiche de l'agence, la phrase de lecture. Aucun geste (AC8).
 */
function EcranDuReversement({
  payoutId,
  payout,
  query,
  titre,
  retour,
  className,
}: {
  readonly payoutId: number;
  readonly payout: PlatformPayout | undefined;
  readonly query: { readonly isPending: boolean; readonly error: unknown; readonly refetch: () => unknown };
  readonly titre: RefObject<HTMLHeadingElement | null>;
  readonly retour: string;
  readonly className?: string;
}) {
  const t = useTranslations('superAdmin.reversements');
  const fmt = useFormatteurs();
  const titreCourt = payout
    ? t('titreDuReversement', {
        agence: nomDeLAgence(payout, t('agenceSansNom')),
        mois: fmt.date(payout.period_end, { dateStyle: undefined, month: 'short' }),
      })
    : t('panneau.chargement');
  return (
    <section aria-labelledby={`reversement-${payoutId}-titre`} data-testid="panneau-reversement" className={cn('min-w-0 space-y-5', className)}>
      <DeclarerEnTete forme="detail" titre={titreCourt} repli={retour} gardeLesOnglets />
      {/* Le nom de l'écran pour les lecteurs d'écran ; la barre de la coque le montre. */}
      <h2 ref={titre} id={`reversement-${payoutId}-titre`} tabIndex={-1} className="sr-only">
        {titreCourt}
      </h2>
      <EtatDeLecture chargement={query.isPending} erreur={query.error} donnee={payout} onRetry={() => void query.refetch()} lignesDeSquelette={4}>
        {payout ? (
          <div className="space-y-5">
            <div className="flex items-center gap-2" data-testid="reversement-tete-telephone">
              <PastilleDEtape payout={payout} point />
              <span className="text-onglet font-semibold tabular-nums">
                {t('panneau.netEnTete', { montant: fmt.montantCourt(Number(payout.net_amount), payout.currency) })}
              </span>
            </div>
            <Corps payout={payout} />
            {payout.no_approver_left ? <Phrase>{t('gestes.personneNePeutApprouver')}</Phrase> : null}
            {payout.agency ? (
              <Link
                href={`/super-admin/agencies/${payout.agency.id}`}
                className="inline-flex items-center gap-1 rounded-sm text-ui font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
              >
                {t('panneau.ficheDeLAgence')} <ChevronRight className="size-3.5" aria-hidden="true" />
              </Link>
            ) : null}
            <p className="text-ui text-muted-foreground" data-testid="reversement-lecture-seule">
              {t('panneau.lectureSeule')}
            </p>
          </div>
        ) : null}
      </EtatDeLecture>
    </section>
  );
}

/** « Dakar Immo · octobre 2026 ». L'agence est toujours nommée, jamais « Agence #3 ». */
function TitreDuReversement({ payout }: { readonly payout: PlatformPayout }) {
  const t = useTranslations('superAdmin.reversements');
  const fmt = useFormatteurs();
  return <>{t('titreDuReversement', { agence: nomDeLAgence(payout, t('agenceSansNom')), mois: moisDuReversement(payout, fmt) })}</>;
}

export function nomDeLAgence(payout: Pick<PlatformPayout, 'agency'>, repli: string): string {
  return payout.agency?.name?.trim() || repli;
}

/** Le point de la pastille, à la couleur du ton (la portée de la console passe le texte de `attention` à l'encre principale). */
const POINT_DU_TON: Readonly<Record<StatusTone, string | null>> = {
  neutral: null,
  success: 'bg-success',
  attention: 'bg-warning',
  danger: 'bg-destructive',
  info: 'bg-info',
  primary: 'bg-primary',
};

/** `point` : la pastille du panneau porte un point de sa couleur (maquette `console-f10-reversements`) ; celle de la table, non. */
export function PastilleDEtape({ payout, point = false }: { readonly payout: Pick<PlatformPayout, 'status'>; readonly point?: boolean }) {
  const t = useTranslations('superAdmin.reversements.statut');
  const ton = TON_DU_STATUT[payout.status];
  const couleur = point ? POINT_DU_TON[ton] : null;
  return (
    <StatusBadge
      label={t(payout.status)}
      tone={ton}
      icon={couleur ? <span className={cn('inline-block size-1.5 flex-none rounded-full', couleur)} aria-hidden="true" /> : undefined}
      data-testid={`reversement-statut-${payout.status}`}
    />
  );
}

/** « que Mariama Diallo », « qu'Ibrahima Fall ». */
function useAutreQue() {
  const t = useTranslations('superAdmin.reversements.chaine');
  return (nom: string | null | undefined) =>
    nom ? t('autreQue', { nom, elide: commenceParUneVoyelle(nom) ? 'oui' : 'non' }) : t('autreSansNom');
}

function quand(iso: string | null | undefined, fmt: Formatteurs): string {
  if (!iso) return VALEUR_ABSENTE;
  return `${fmt.jourMois(iso)}, ${fmt.heure(iso)}`;
}

type EtatDuPas = 'fait' | 'courant' | 'a-venir';

/** Le rond d'une étape de la chaîne : sa couleur se décide par les tons de `StatusBadge` (check-status-badge-unique). */
const TON_DU_PAS: Record<EtatDuPas, StatusTone> = { fait: 'success', courant: 'primary', 'a-venir': 'neutral' };

type Pas = { readonly cle: string; readonly titre: ReactNode; readonly detail: ReactNode; readonly etat: EtatDuPas };

function useChaine(payout: PlatformPayout): Pas[] {
  const t = useTranslations('superAdmin.reversements.chaine');
  const fmt = useFormatteurs();
  const autreQue = useAutreQue();
  const cloture: Pas = {
    cle: 'cloture',
    titre: payout.closed_by?.name ? t('cloturePar', { nom: payout.closed_by.name }) : t('cloture'),
    detail: t('clotureDetail', { quand: quand(payout.created_at, fmt) }),
    etat: 'fait',
  };
  if (payout.status === 'cancelled') {
    return [
      cloture,
      {
        cle: 'annulation',
        titre: t('annule'),
        detail: payout.failure_reason ? t('motif', { motif: payout.failure_reason }) : VALEUR_ABSENTE,
        etat: 'fait',
      },
    ];
  }
  const approuve = payout.status === 'approved' || payout.status === 'processing' || payout.status === 'paid';
  const approbation: Pas = approuve
    ? {
        cle: 'approbation',
        titre: payout.approver?.name ? t('approuvePar', { nom: payout.approver.name }) : t('approuve'),
        detail: quand(payout.approved_at, fmt),
        etat: 'fait',
      }
    : { cle: 'approbation', titre: t('approbation'), detail: autreQue(payout.closed_by?.name), etat: 'courant' };
  const paiement: Pas =
    payout.status === 'paid'
      ? {
          cle: 'paiement',
          titre: payout.paid_by?.name ? t('payePar', { nom: payout.paid_by.name }) : t('paye'),
          detail: t('payeDetail', { quand: fmt.jourMois(payout.processed_at), reference: payout.payment_reference ?? VALEUR_ABSENTE }),
          etat: 'fait',
        }
      : approuve
        ? { cle: 'paiement', titre: t('paiement'), detail: autreQue(payout.approver?.name), etat: 'courant' }
        : { cle: 'paiement', titre: t('paiement'), detail: t('paiementApres'), etat: 'a-venir' };
  return [cloture, approbation, paiement];
}

function Chaine({ payout }: { readonly payout: PlatformPayout }) {
  const t = useTranslations('superAdmin.reversements.chaine');
  const pas = useChaine(payout);
  return (
    <ol aria-label={t('aria')} data-testid="reversement-chaine">
      {pas.map((p, i) => (
        <li key={p.cle} className="relative flex gap-3 pb-3 last:pb-0">
          {i < pas.length - 1 ? (
            <span className="absolute top-[1.375rem] left-[0.5625rem] h-[calc(100%-1.125rem)] w-px bg-border" aria-hidden="true" />
          ) : null}
          <span className="relative z-[1] mt-0.5 flex-none" aria-hidden="true">
            <StatusBadge
              tone={TON_DU_PAS[p.etat]}
              label={p.etat === 'fait' ? <Check className="size-3" strokeWidth={3} /> : p.etat === 'courant' ? <span className="size-[0.4375rem] rounded-full bg-current" /> : null}
              className="size-[1.1875rem] rounded-full p-0"
            />
          </span>
          <span className="min-w-0">
            <span className={cn('block text-[0.8125rem] font-semibold', p.etat === 'a-venir' && 'text-muted-foreground')}>{p.titre}</span>
            <span className="block text-detail text-muted-foreground">{p.detail}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Corps({ payout }: { readonly payout: PlatformPayout }) {
  const t = useTranslations('superAdmin.reversements.panneau');
  const fmt = useFormatteurs();
  const refunded = payout.refunded_since_paid ?? [];
  const lignes = payout.payments ?? [];
  const total = payout.payments_count ?? lignes.length;
  const ventilation = payout.breakdown ?? null;
  // TCK-4098 — les factures payées en ligne à la plateforme : dites seulement quand il y en a.
  const factures = ventilation?.invoice && ventilation.invoice.count > 0 ? ventilation.invoice : null;
  return (
    <>
      <Chaine payout={payout} />

      <dl className="grid grid-cols-3 divide-x divide-border rounded-lg border border-border text-detail" data-testid="reversement-chiffres">
        {(
          [
            ['brut', fmt.montantCourt(payout.gross_amount, payout.currency), ''],
            ['commission', `−${fmt.montantCourt(payout.platform_fee_amount, payout.currency)}`, 'text-muted-foreground'],
            ['net', fmt.montantCourt(payout.net_amount, payout.currency), 'font-semibold'],
          ] as const
        ).map(([cle, valeur, classe]) => (
          <div key={cle} className="min-w-0 px-2.5 py-2">
            <dt className="truncate text-muted-foreground">{t(`chiffres.${cle}`)}</dt>
            <dd className={cn('mt-0.5 truncate text-[0.8125rem] tabular-nums', classe)}>{valeur}</dd>
          </div>
        ))}
      </dl>

      {/* TCK-2320 (P39.07) — les lignes remboursées depuis le versement, sans montant. */}
      {refunded.length > 0 ? (
        <p role="status" className="rounded-lg border border-border bg-muted/40 p-3 text-[0.8125rem]" data-testid="reversement-rembourse">
          {t('rembourseDepuis', { count: refunded.length, references: refunded.map((l) => l.reference_number).join(', ') })}
        </p>
      ) : null}

      <div data-testid="reversement-paiements">
        <p className="mb-1.5 flex items-baseline gap-2 text-detail font-semibold tracking-[0.05em] text-muted-foreground uppercase">
          <span className="flex-1">{lignes.length < total ? t('paiementsPremiers', { n: lignes.length, total }) : t('paiements', { count: total })}</span>
          {ventilation ? (
            <span className="font-normal tracking-normal normal-case">
              {[
                ventilation.lease.count > 0 ? t('loyers', { count: ventilation.lease.count }) : null,
                ventilation.booking.count > 0 ? t('sejours', { count: ventilation.booking.count }) : null,
                factures ? t('nombreDeFactures', { count: factures.count }) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          ) : null}
        </p>
        {lignes.length > 0 ? (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {lignes.map((l) => (
              <li key={`${l.type}-${l.id}-${l.late_fee_only ? 'p' : 'l'}`} className="flex min-h-[1.875rem] items-center gap-2 px-2.5 py-1 text-detail max-md:min-h-11 max-md:text-[0.8125rem]">
                <span className="w-[4.875rem] flex-none truncate font-mono text-[0.6875rem] text-muted-foreground">{l.reference_number ?? VALEUR_ABSENTE}</span>
                <span className="min-w-0 flex-1 truncate">
                  {l.property?.title ?? t(l.type === 'invoice' ? 'factureSansBien' : 'bienSansNom')}
                  {l.type === 'invoice' && l.property ? <span className="text-muted-foreground"> · {t('facture')}</span> : null}
                  {l.late_fee_only ? <span className="text-muted-foreground"> · {t('penaliteSeule')}</span> : null}
                </span>
                <span className="flex-none tabular-nums">{fmt.montantCourt(Number(l.gross), l.currency)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {ventilation ? (
        <div data-testid="reversement-ventilation">
          <p className="mb-1.5 text-detail font-semibold tracking-[0.05em] text-muted-foreground uppercase">{t('ventilation')}</p>
          <dl className="grid grid-cols-2 gap-2">
            <LigneDeVentilation libelle={t('reservations')} groupe={ventilation.booking} devise={payout.currency} />
            <LigneDeVentilation libelle={t('baux')} groupe={ventilation.lease} devise={payout.currency} />
            {factures ? <LigneDeVentilation libelle={t('factures')} groupe={factures} devise={payout.currency} /> : null}
          </dl>
        </div>
      ) : null}
    </>
  );
}

function LigneDeVentilation({ libelle, groupe, devise }: { readonly libelle: string; readonly groupe: PlatformPayoutBreakdownGroup; readonly devise: string }) {
  const t = useTranslations('superAdmin.reversements.panneau');
  const fmt = useFormatteurs();
  return (
    <div className="rounded-md border border-border px-2.5 py-2 text-detail">
      <dt className="text-muted-foreground">{libelle}</dt>
      <dd className="mt-0.5 tabular-nums">
        {t('ventilationLigne', {
          count: groupe.count,
          brut: fmt.montantCourt(groupe.gross, devise),
          commission: fmt.montantCourt(groupe.fees, devise),
        })}
      </dd>
    </div>
  );
}

/** Le seul geste de l'étape, ou la phrase qui dit qui peut le faire. */
function GesteDeLEtape({ payout }: { readonly payout: PlatformPayout }) {
  const t = useTranslations('superAdmin.reversements.gestes');
  const fmt = useFormatteurs();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [ouvert, setOuvert] = useState<GesteOuvert>(null);
  const [reference, setReference] = useState('');
  const [dateDuVirement, setDateDuVirement] = useState(() => aujourdhuiADakar());
  const [motif, setMotif] = useState('');

  if (payout.status !== 'pending' && payout.status !== 'approved') return null;

  // TCK-594 (ADR-0039 § 4) — qui clôture n'approuve pas, qui approuve ne paie pas : le bouton n'est pas RENDU.
  const aCloture = user?.id != null && payout.closed_by_id === user.id;
  const aApprouve = user?.id != null && payout.approved_by === user.id;
  const agence = nomDeLAgence(payout, t('agenceSansNom'));
  const mois = moisDuReversement(payout, fmt);
  const net = fmt.montant(payout.net_amount, payout.currency);
  const nombre = payout.payments_count ?? payout.payments?.length ?? 0;
  const invalider = () => queryClient.invalidateQueries({ queryKey: ['super-admin', 'payouts'] });
  const reussi = (titre: string) => {
    toast.add({ title: titre, type: 'success' });
    return invalider();
  };

  const annulerLien = (
    <Geste geste={GESTE_SUPER_ADMIN}>
      <button
        type="button"
        onClick={() => setOuvert('annuler')}
        className="flex-none rounded-sm text-detail font-medium whitespace-nowrap text-muted-foreground underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring"
      >
        {t('annulerLien')}
      </button>
    </Geste>
  );

  let contenu: ReactNode;
  if (payout.status === 'pending') {
    contenu = aCloture || payout.no_approver_left ? (
      <div className="space-y-3">
        <Phrase>{payout.no_approver_left ? t('personneNePeutApprouver') : t('vousAvezCloture')}</Phrase>
        {annulerLien}
      </div>
    ) : (
      <div className="space-y-2.5">
        <Geste geste={GESTE_SUPER_ADMIN}>
          <Button type="button" className="w-full" onClick={() => setOuvert('approuver')}>
            {t('approuverBouton', { net })}
          </Button>
        </Geste>
        <div className="flex items-center gap-3">
          <SecondFacteur className="flex-1" />
          {annulerLien}
        </div>
      </div>
    );
  } else {
    contenu = aApprouve ? (
      <div className="space-y-3">
        <Phrase>{t('vousAvezApprouve')}</Phrase>
        {annulerLien}
      </div>
    ) : (
      <div className="space-y-3">
        <p className="text-detail text-muted-foreground">
          {payout.approver?.name ? t('aApprouveVousPouvez', { nom: payout.approver.name }) : t('approuveVousPouvez')}
        </p>
        <Geste geste={GESTE_SUPER_ADMIN}>
          <label className="block space-y-1">
            <span className="text-detail font-medium">{t('reference')}</span>
            <Input
              profil="reference"
              required
              placeholder={t('referenceExemple')}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </label>
          <div className="space-y-1">
            <span className="block text-detail font-medium">{t('dateDuVirement')}</span>
            <DatePicker
              value={dateDuVirement}
              onValueChange={setDateDuVirement}
              max={aujourdhuiADakar()}
              aria-label={t('dateDuVirement')}
              buttonClassName="h-9 w-full"
            />
          </div>
          <Button type="button" className="w-full" disabled={reference.trim() === ''} onClick={() => setOuvert('payer')}>
            {t('payerBouton', { net })}
          </Button>
        </Geste>
        <div className="flex items-center gap-3">
          <SecondFacteur className="flex-1" />
          {annulerLien}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-none border-t border-border px-4 py-3" data-testid="reversement-geste">
      {contenu}

      <RecapitulatifDuGeste
        ouvert={ouvert === 'approuver'}
        surChangementOuvert={(o) => setOuvert(o ? 'approuver' : null)}
        titre={t('approuver.titre', { agence })}
        sousTitre={t('sousTitre', { mois, net, count: nombre })}
        effet={<p>{t('approuver.effet', { agence, net })}</p>}
        libelleConfirmer={t('approuver.verbe')}
        ton="primary"
        surConfirmer={() => approveAdminPlatformPayout(payout.id)}
        surSucces={() => reussi(t('approuver.succes', { agence }))}
      />
      <RecapitulatifDuGeste
        ouvert={ouvert === 'payer'}
        surChangementOuvert={(o) => setOuvert(o ? 'payer' : null)}
        titre={t('payer.titre', { agence })}
        sousTitre={t('sousTitre', { mois, net, count: nombre })}
        effet={<p>{t('payer.effet', { agence, net, date: fmt.jourMois(dateDuVirement), reference: reference.trim() })}</p>}
        libelleConfirmer={t('payer.verbe')}
        ton="primary"
        confirmerInactif={reference.trim() === ''}
        surConfirmer={() =>
          markAdminPlatformPayoutPaid(payout.id, {
            processed_at: new Date(dateDuVirement).toISOString(),
            payment_reference: reference.trim(),
          })
        }
        surSucces={() => reussi(t('payer.succes', { agence }))}
      />
      <RecapitulatifDuGeste
        ouvert={ouvert === 'annuler'}
        surChangementOuvert={(o) => setOuvert(o ? 'annuler' : null)}
        titre={t('annuler.titre', { agence })}
        sousTitre={t('sousTitre', { mois, net, count: nombre })}
        effet={<p>{t('annuler.effet', { count: nombre })}</p>}
        apres={
          <label className="block space-y-1">
            <span className="text-[0.8125rem] font-medium">{t('annuler.motif')}</span>
            <Input
              profil="phrase"
              placeholder={t('annuler.motifExemple')}
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
              data-testid="reversement-motif"
            />
            <span className="block text-detail text-muted-foreground">{t('annuler.motifAide')}</span>
          </label>
        }
        libelleConfirmer={t('annuler.verbe')}
        libelleRenoncer={t('annuler.renoncer')}
        ton="destructive"
        // TCK-1370 (P114.03) — la borne de l'API (`min:3`, après le trim de Laravel).
        confirmerInactif={motif.trim().length < 3}
        surConfirmer={() => cancelAdminPlatformPayout(payout.id, motif.trim())}
        surSucces={() => reussi(t('annuler.succes', { agence }))}
      />
    </div>
  );
}

function Phrase({ children }: { readonly children: ReactNode }) {
  return (
    <p className="flex gap-2 rounded-lg bg-muted/70 px-3 py-2.5 text-[0.8125rem] leading-snug" data-testid="reversement-quatre-yeux">
      <Info className="mt-0.5 size-4 flex-none text-muted-foreground" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
