'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ChevronRight, CircleCheckBig, SearchX, X } from 'lucide-react';

import { EtatDeLecture } from '@/components/admin/super/briques';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Pagination } from '@/components/console/Pagination';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { LigneDeListe, MontantDeLigne } from '@/components/ui/ligne-de-liste';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { TableCell, TableRow } from '@/components/ui/table';
import { pageDeLUrl, useVueDansLUrl, valeurBornee } from '@/hooks/useVueDansLUrl';
import { useFormatteurs, VALEUR_ABSENTE, type Formatteurs } from '@/lib/format/useFormatteurs';
import { fetchPaymentSupervision } from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';
import type {
  PaymentMetric,
  PaymentProviderCounts,
  PaymentSummaryResponse,
  PaymentSupervisionRow,
  PaymentSupervisionTotal,
} from '@/types/super-admin';

import type { Jours } from '../payments';
import { DoublonRembourse } from './DoublonRembourse';

/**
 * TCK-3042 — l'onglet « À suivre » de « Paiements » : quatre chiffres-filtres, la barre (motif actif, « Fournisseur :
 * Tous ▾ »), la file nommée et son total, l'état vide qui dit ce qui a été cherché. Au téléphone : chiffres en 2 × 2,
 * lignes de 64 px (agence, montant à droite, « en retard de 28 j » dessous).
 *
 * « Tout » = en retard + en échec (`filter[status]=failed,late`) : les restitutions échues sont la dette de l'agence
 * envers le locataire, comptées à part sous leur propre chiffre. Le total de la page, le compte de l'onglet et la
 * pastille de la colonne ont cette même définition.
 */

const PAR_PAGE = 20;
const MOTIFS = ['late', 'failed', 'refund_due', 'duplicate_refund'] as const;
type Motif = (typeof MOTIFS)[number];
/** Les fournisseurs que la console connaît ; `none` : « sans fournisseur ». */
const FOURNISSEURS = ['wave', 'orange_money', 'lemon_squeezy', 'none'] as const;
type Fournisseur = (typeof FOURNISSEURS)[number];
const TOUS = '__tous__';

type Resume = PaymentSummaryResponse['data'];

interface FileASuivreProps {
  readonly jours: Jours;
  readonly telephone: boolean;
  readonly resume: Resume | undefined;
  readonly resumeEtat: { readonly chargement: boolean; readonly erreur: unknown; readonly donnee: unknown; readonly onRetry: () => void };
  readonly aJourA: string | null;
}

/** Les montants d'un chiffre (par devise) : « 12 640 000 F », plusieurs devises jointes. */
function montantsDe(fmt: Formatteurs, montants: Record<string, string> | undefined): string {
  const entrees = Object.entries(montants ?? {});
  if (entrees.length === 0) return fmt.montantCourt(0, 'XOF');
  return entrees.map(([devise, m]) => fmt.montantCourt(Number(m), devise || 'XOF')).join(' · ');
}

function totalDe(fmt: Formatteurs, totaux: readonly PaymentSupervisionTotal[] | undefined): string {
  if (!totaux || totaux.length === 0) return VALEUR_ABSENTE;
  return totaux.map((x) => fmt.montantCourt(Number(x.amount), x.currency || 'XOF')).join(' · ');
}

function compteDe(totaux: readonly PaymentSupervisionTotal[] | undefined, repli: number): number {
  return totaux ? totaux.reduce((n, x) => n + x.count, 0) : repli;
}

/** « 2 h », « 3 j » : l'âge de l'échec le plus ancien. */
function useAge() {
  const t = useTranslations('superAdmin.paiements.age');
  return (iso: string | null, maintenant: number): string | null => {
    if (!iso) return null;
    const minutes = Math.max(1, Math.floor((maintenant - new Date(iso).getTime()) / 60_000));
    if (Number.isNaN(minutes)) return null;
    if (minutes < 60) return t('minutes', { n: minutes });
    const heures = Math.floor(minutes / 60);
    if (heures < 24) return t('heures', { n: heures });
    return t('jours', { n: Math.floor(heures / 24) });
  };
}

function ChiffreFiltre({
  libelle,
  valeur,
  detail,
  ton,
  actif,
  onClick,
  testid,
}: {
  readonly libelle: string;
  readonly valeur: string;
  readonly detail: string;
  readonly ton?: 'alerte' | 'danger';
  readonly actif: boolean;
  readonly onClick: () => void;
  readonly testid: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={actif}
      onClick={onClick}
      data-testid={testid}
      className={cn(
        'min-w-0 rounded-xl border bg-card px-3 py-2.5 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring md:px-4 md:py-3',
        actif ? 'border-primary ring-2 ring-primary/12' : 'border-border',
      )}
    >
      {/* Maquette : libellé et détail à 12 px à toute largeur (interligne hérité, 18 px), libellé en 500 au bureau seulement. */}
      <span className="flex items-center gap-1.5 truncate text-detail leading-normal text-muted-foreground md:font-medium">
        {ton ? <span className={cn('size-1.5 flex-none rounded-full', ton === 'danger' ? 'bg-destructive' : 'bg-warning')} aria-hidden="true" /> : null}
        {libelle}
      </span>
      <span className="mt-0.5 block truncate font-display text-[1.125rem] font-semibold leading-normal tabular-nums md:mt-1 md:text-[1.375rem] md:leading-tight md:tracking-titre">
        {valeur}
      </span>
      <span className="block truncate text-detail leading-normal tabular-nums text-muted-foreground md:mt-0.5">{detail}</span>
    </button>
  );
}

export function FileASuivre({ jours, telephone, resume, resumeEtat, aJourA }: FileASuivreProps) {
  const t = useTranslations('superAdmin.paiements');
  const fmt = useFormatteurs();
  const age = useAge();
  // L'instant de référence de « plus ancien : 2 h », pris une fois au montage : un rendu reste pur.
  const [maintenant] = useState(() => Date.now());
  const { params, remplacer } = useVueDansLUrl();
  // Bornés AVANT d'être envoyés : un motif ou un fournisseur inconnu retombe sur « Tout » / « Tous », jamais un 422.
  const motif = valeurBornee<Motif>(params, 'motif', MOTIFS);
  const fournisseur = valeurBornee<Fournisseur>(params, 'fournisseur', FOURNISSEURS);
  const page = pageDeLUrl(params);
  const fenetre = jours === 7 ? 'last_7_days' : 'last_30_days';
  const totaux = resume?.totals?.[fenetre];
  const parFournisseur: Record<string, PaymentProviderCounts> | undefined = resume?.[fenetre];

  const filtres = {
    status: motif ?? ('failed,late' as const),
    provider: fournisseur ?? undefined,
    days: jours,
    sort: '-days_late' as const,
    page,
    perPage: PAR_PAGE,
  };
  const liste = useQuery({
    queryKey: ['super-admin', 'payments', 'list', filtres],
    queryFn: () => fetchPaymentSupervision(filtres),
    staleTime: 15_000,
  });
  const data = liste.data;

  const basculer = (cible: Motif) => remplacer({ motif: motif === cible ? null : cible, page: null });

  const libelleFournisseur = (p: string | null) =>
    p === null || p === 'none' ? t('fournisseur.none') : (FOURNISSEURS as readonly string[]).includes(p) ? t(`fournisseur.${p}`) : p;

  // Le compte d'un fournisseur pour le motif courant (le résumé ne ventile ni les restitutions ni les trop-payés).
  const ventile = motif !== 'refund_due' && motif !== 'duplicate_refund';
  const compteDuFournisseur = (p: string): number | null => {
    const c = parFournisseur?.[p];
    if (!c || !ventile) return null;
    return motif === 'late' ? c.late : motif === 'failed' ? c.failed : c.late + c.failed;
  };
  const compteTous =
    totaux && ventile
      ? motif === 'late' ? totaux.late.count : motif === 'failed' ? totaux.failed.count : totaux.late.count + totaux.failed.count
      : null;

  const metrique = (m: PaymentMetric | undefined) => m?.count ?? 0;
  // Le chiffre des trop-payés ne paraît que s'il y en a : la grille garde ses quatre chiffres le reste du temps.
  const avecTropPayes = motif === 'duplicate_refund' || metrique(totaux?.duplicate_refund) > 0;
  const chiffres = (
    <EtatDeLecture
      chargement={resumeEtat.chargement}
      erreur={resumeEtat.erreur}
      donnee={resumeEtat.donnee}
      onRetry={resumeEtat.onRetry}
      quoi="compte"
      lignesDeSquelette={0}
    >
      <div className={cn('grid grid-cols-2 gap-2 md:gap-3', avecTropPayes ? 'md:grid-cols-5' : 'md:grid-cols-4')} role="group" aria-label={t('chiffres.aria')} data-testid="paiements-chiffres">
        <ChiffreFiltre
          testid="chiffre-late"
          libelle={t('chiffres.late')}
          ton={metrique(totaux?.late) > 0 ? 'alerte' : undefined}
          actif={motif === 'late'}
          onClick={() => basculer('late')}
          valeur={fmt.nombre(metrique(totaux?.late))}
          detail={metrique(totaux?.late) > 0 ? montantsDe(fmt, totaux?.late.amount) : t('chiffres.aucunRetard')}
        />
        <ChiffreFiltre
          testid="chiffre-failed"
          libelle={t('chiffres.failed')}
          ton={metrique(totaux?.failed) > 0 ? 'danger' : undefined}
          actif={motif === 'failed'}
          onClick={() => basculer('failed')}
          valeur={fmt.nombre(metrique(totaux?.failed))}
          detail={
            metrique(totaux?.failed) > 0
              ? telephone
                ? montantsDe(fmt, totaux?.failed.amount)
                : t('chiffres.plusAncien', { montant: montantsDe(fmt, totaux?.failed.amount), age: age(totaux?.failed.oldest_at ?? null, maintenant) ?? VALEUR_ABSENTE })
              : t('chiffres.aucunEchec')
          }
        />
        <ChiffreFiltre
          testid="chiffre-refund_due"
          libelle={t('chiffres.refund_due')}
          actif={motif === 'refund_due'}
          onClick={() => basculer('refund_due')}
          valeur={fmt.nombre(metrique(totaux?.refund_due))}
          detail={metrique(totaux?.refund_due) > 0 ? montantsDe(fmt, totaux?.refund_due.amount) : t('chiffres.aucuneRestitution')}
        />
        {avecTropPayes ? (
          <ChiffreFiltre
            testid="chiffre-duplicate_refund"
            libelle={t('chiffres.duplicate_refund')}
            ton={metrique(totaux?.duplicate_refund) > 0 ? 'danger' : undefined}
            actif={motif === 'duplicate_refund'}
            onClick={() => basculer('duplicate_refund')}
            valeur={fmt.nombre(metrique(totaux?.duplicate_refund))}
            detail={metrique(totaux?.duplicate_refund) > 0 ? montantsDe(fmt, totaux?.duplicate_refund?.amount) : t('chiffres.aucunTropPaye')}
          />
        ) : null}
        <ChiffreFiltre
          testid="chiffre-unmatched"
          libelle={t('chiffres.unmatched')}
          actif={false}
          // Les non appariés se lisent dans l'onglet des notifications (au bureau seulement).
          onClick={() => (telephone ? undefined : remplacer({ onglet: 'notifications', non_appariees: '1', motif: null, fournisseur: null, page: null }))}
          valeur={fmt.nombre(totaux?.unmatched.count ?? 0)}
          detail={
            (totaux?.unmatched.count ?? 0) === 0
              ? t('chiffres.toutesRattachees')
              : totaux?.unmatched.latest_at
                ? telephone
                  ? fmt.heure(totaux.unmatched.latest_at)
                  : t('chiffres.recuA', { heure: fmt.heure(totaux.unmatched.latest_at) })
                : t('chiffres.voirLOnglet')
          }
        />
      </div>
    </EtatDeLecture>
  );

  const nombreDeLignes = compteDe(data?.meta.totals, data?.meta.total ?? 0);
  const barre = (
    <div className="hidden items-center gap-3 md:mb-3 md:flex" data-testid="paiements-barre">
      <span className="flex min-w-0 flex-1 items-center gap-2 text-ui text-muted-foreground">
        {motif ? (
          <>
            <button
              type="button"
              onClick={() => remplacer({ motif: null, page: null })}
              className="inline-flex h-[1.875rem] flex-none items-center gap-1.5 rounded-full border border-foreground bg-foreground px-3 text-[0.8125rem] font-medium whitespace-nowrap text-background outline-none focus-visible:ring-3 focus-visible:ring-ring"
              aria-label={t('barre.retirer', { motif: t(`chiffres.${motif}`) })}
            >
              {t(`chiffres.${motif}`)}
              <X className="size-3.5" aria-hidden="true" />
            </button>
            {data ? <span className="truncate">{t(`barre.detail.${motif}`, { count: nombreDeLignes })}</span> : null}
          </>
        ) : (
          <span className="truncate">
            <strong className="font-semibold text-foreground">{t('barre.tout')}</strong>
            {data ? ` · ${t('barre.toutDetail', { count: nombreDeLignes })}` : null}
          </span>
        )}
      </span>
      <Select
        value={fournisseur ?? TOUS}
        onValueChange={(v) => remplacer({ fournisseur: !v || v === TOUS ? null : String(v), page: null })}
        items={[TOUS, ...FOURNISSEURS].map((p) => ({ value: p, label: p === TOUS ? t('fournisseur.tous') : libelleFournisseur(p) }))}
      >
        <SelectTrigger aria-label={t('fournisseur.libelle')} className="max-md:data-[size=default]:h-8" data-testid="paiements-fournisseur">
          <span className="text-muted-foreground">{t('fournisseur.libelle')} :</span>
          <SelectValue className="font-medium" />
        </SelectTrigger>
        <SelectContent className="w-[15rem]">
          {[TOUS, ...FOURNISSEURS].map((p) => {
            const n = p === TOUS ? compteTous : compteDuFournisseur(p);
            return (
              <SelectItem key={p} value={p}>
                <span className={cn('flex-1', p === 'none' && 'italic')}>{p === TOUS ? t('fournisseur.tous') : libelleFournisseur(p)}</span>
                {n !== null ? <span className="ml-auto pl-3 tabular-nums text-muted-foreground">{fmt.nombre(n)}</span> : null}
              </SelectItem>
            );
          })}
          <p className="mt-1 border-t border-border px-2 py-2 text-detail leading-snug text-muted-foreground">{t('fournisseur.aide')}</p>
        </SelectContent>
      </Select>
    </div>
  );

  const typeDe = (r: PaymentSupervisionRow) => (r.reason === 'refund_due' ? t('types.refund') : t(`types.${r.type}`));
  const echeanceDe = (r: PaymentSupervisionRow) =>
    r.due_date ? fmt.jourMois(r.due_date) : r.event_at ? `${fmt.jourMois(r.event_at)} ${fmt.heure(r.event_at)}` : VALEUR_ABSENTE;
  const ficheDe = (r: PaymentSupervisionRow) => (r.agency ? `/super-admin/agencies/${r.agency.id}` : null);

  const colonnes: DataTableColumn<PaymentSupervisionRow>[] = [
    {
      id: 'agence',
      header: t('colonnes.agence'),
      className: 'w-[10rem] truncate',
      cell: (r) => {
        const fiche = ficheDe(r);
        const nom = r.agency?.name ?? VALEUR_ABSENTE;
        return fiche ? (
          <Link href={fiche} className="rounded-sm font-semibold text-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring">
            {nom}
          </Link>
        ) : (
          <span className="font-semibold">{nom}</span>
        );
      },
    },
    {
      id: 'bien',
      header: t('colonnes.bien'),
      className: 'truncate',
      cell: (r) => (
        <>
          {r.property?.title ?? VALEUR_ABSENTE}
          {r.counterparty ? <span className="text-muted-foreground"> · {r.counterparty.name}</span> : null}
        </>
      ),
    },
    { id: 'type', header: t('colonnes.type'), className: 'w-[6.75rem] truncate text-muted-foreground', cell: typeDe },
    { id: 'echeance', header: t('colonnes.echeance'), className: 'w-[7rem] truncate tabular-nums', cell: echeanceDe },
    ...(motif === 'duplicate_refund'
      ? [{ id: 'rembourse', header: t('colonnes.rembourse'), headerSrOnly: true, className: 'w-[11rem]', cell: (r: PaymentSupervisionRow) => <DoublonRembourse ligne={r} /> }]
      : [{
      id: 'retard',
      header: t('colonnes.retard'),
      align: 'end',
      className: 'w-[4.5rem] tabular-nums',
      cell: (r: PaymentSupervisionRow) =>
        r.days_late ? (
          <span className="font-semibold text-warning">{t('retard', { jours: r.days_late })}</span>
        ) : (
          <span className="text-muted-foreground">{VALEUR_ABSENTE}</span>
        ),
    }] satisfies DataTableColumn<PaymentSupervisionRow>[]),
    {
      id: 'fournisseur',
      header: t('colonnes.fournisseur'),
      className: 'w-[9.375rem] truncate',
      cell: (r) =>
        r.provider === null ? (
          <span className="italic text-muted-foreground">{t('fournisseur.none')}</span>
        ) : (
          <span className="flex items-center gap-1.5">
            {libelleFournisseur(r.provider)}
            {r.reason === 'failed' ? (
              <span className="inline-flex h-[1.375rem] flex-none items-center rounded-full bg-destructive/10 px-2 text-detail font-medium text-destructive">
                {t('echec')}
              </span>
            ) : null}
          </span>
        ),
    },
    {
      id: 'montant',
      header: t('colonnes.montant'),
      kind: 'montant',
      className: 'w-[7.75rem]',
      valeur: (r) => r.amount,
      devise: (r) => r.currency,
    },
    {
      id: 'ouvrir',
      header: t('colonnes.ouvrir'),
      headerSrOnly: true,
      align: 'end',
      className: 'w-[2.5rem]',
      cell: (r) => {
        const fiche = ficheDe(r);
        return fiche ? (
          <Link href={fiche} className="inline-flex align-middle rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring">
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
            <span className="sr-only">{t('colonnes.ouvrirLaFiche', { agence: r.agency?.name ?? '' })}</span>
          </Link>
        ) : null;
      },
    },
  ];

  const total = totalDe(fmt, data?.meta.totals);
  const pied = (
    <TableRow className="h-[2.75rem] bg-muted/40 hover:bg-muted/40">
      <TableCell colSpan={6} className="px-3 text-right text-[0.8125rem] text-muted-foreground">
        {t('total', { count: nombreDeLignes })}
      </TableCell>
      <TableCell className="px-3 text-right text-onglet font-semibold whitespace-nowrap tabular-nums" data-testid="paiements-total">
        {total}
      </TableCell>
      <TableCell />
    </TableRow>
  );

  // L'état vide dit ce qui a été cherché : « Rien à suivre » sous « Tout » seulement.
  const sousTout = motif === null && fournisseur === null;
  const restes = (totaux?.refund_due.count ?? 0) + (totaux?.unmatched.count ?? 0) + metrique(totaux?.duplicate_refund);
  const etatVide = sousTout ? (
    <EmptyState
      variant="nue"
      icon={<CircleCheckBig className="size-6" aria-hidden="true" />}
      title={t('vide.tout', { jours })}
      description={restes === 0 && totaux ? t('vide.toutTexte') : undefined}
    />
  ) : (
    <EmptyState
      variant="nue"
      icon={<SearchX className="size-6" aria-hidden="true" />}
      title={fournisseur && !motif ? t('vide.fournisseur', { jours, fournisseur: libelleFournisseur(fournisseur) }) : t(`vide.${motif ?? 'tout'}`, { jours })}
      action={
        <Button type="button" variant="link" onClick={() => remplacer({ motif: null, fournisseur: null, page: null })}>
          {t('vide.revenir')}
        </Button>
      }
    />
  );

  const sousLigne = (r: PaymentSupervisionRow) => {
    const f = r.provider === null ? t('fournisseur.noneMinuscule') : libelleFournisseur(r.provider);
    if (r.reason === 'failed') return t('tel.echec', { type: typeDe(r), fournisseur: f, quand: r.event_at ? fmt.heure(r.event_at) : VALEUR_ABSENTE });
    if (r.days_late) return t('tel.retard', { type: typeDe(r), jours: r.days_late, fournisseur: f });
    return `${typeDe(r)} · ${f}`;
  };

  return (
    <div className="space-y-5" data-testid="paiements-a-suivre">
      {telephone && aJourA ? <p className="mb-2 text-ui text-muted-foreground">{t('tel.aJour', { jours, heure: aJourA })}</p> : null}
      {resumeEtat.chargement ? (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3" aria-hidden="true" data-testid="paiements-chiffres-squelette">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-[5.25rem] rounded-xl" />
          ))}
        </div>
      ) : (
        chiffres
      )}
      {barre}

      <EtatDeLecture
        chargement={liste.isPending}
        erreur={liste.error}
        donnee={liste.data}
        onRetry={() => void liste.refetch()}
        quoi="liste"
        lignesDeSquelette={5}
        classeDeLigne="h-10"
        vide={data !== undefined && data.data.length === 0}
        etatVide={<div className="rounded-xl bg-card ring-1 ring-border" data-testid="paiements-vide">{etatVide}</div>}
      >
        {data ? (
          <div className="space-y-3">
            <DataTable
              caption={t('caption', { jours })}
              columns={colonnes}
              rows={data.data}
              rowKey={(r) => `${r.type}-${r.reason}-${r.id}`}
              rowProps={(r) => ({
                'data-testid': `paiement-${r.type}-${r.id}`,
                className: 'h-[2.5rem] [&>td]:align-middle [&>td]:whitespace-nowrap',
              })}
              density="compact"
              pied={pied}
              // Maquette : lignes de 40 px, en-tête de 36 px, colonnes à largeur fixe ; « Bien · locataire » tronque.
              colonneLibre={10.5}
              className="hidden md:block [&_table]:table-fixed [&_thead_tr]:h-[2.25rem] [&_thead]:bg-transparent [&_th]:text-[0.6875rem] [&_th]:font-semibold [&_th]:tracking-[0.05em] [&_th]:uppercase [&_th]:leading-normal [&_tbody_td]:text-ui [&_td]:leading-normal [&_td:first-child]:pl-4 [&_th:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:last-child]:pr-4"
              data-testid="paiements-table"
            />
            {telephone ? (
              <div className="md:hidden" data-testid="paiements-telephone">
                <p className="flex items-baseline pb-1 text-[0.8125rem] font-medium text-muted-foreground">
                  <span className="flex-1">{t('tel.aSuivre', { count: nombreDeLignes })}</span>
                  <span className="tabular-nums">{total}</span>
                </p>
                <ul className="-mx-4 border-y border-border bg-card" aria-label={t('caption', { jours })}>
                  {data.data.map((r) => (
                    <li key={`${r.type}-${r.reason}-${r.id}`}>
                      <LigneDeListe
                        href={ficheDe(r) ?? undefined}
                        className="min-h-16"
                        chevron={ficheDe(r) !== null}
                        titre={r.agency?.name ?? VALEUR_ABSENTE}
                        detail={sousLigne(r)}
                        fin={<MontantDeLigne>{fmt.montantCourt(r.amount, r.currency)}</MontantDeLigne>}
                      />
                      {r.reason === 'duplicate_refund' ? <div className="px-4 pb-3"><DoublonRembourse ligne={r} /></div> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <p className="text-detail text-muted-foreground">{telephone ? t('tel.note') : t('note')}</p>
            <Pagination page={data.meta.current_page} lastPage={data.meta.last_page} onChange={(next) => remplacer({ page: next })} />
          </div>
        ) : null}
      </EtatDeLecture>
    </div>
  );
}
