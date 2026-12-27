'use client';

import Link from 'next/link';
import { BriefcaseBusiness, ChevronRight, CircleCheckBig, SearchX } from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { EtatDeLecture, PageDeConsole, useAutorisation } from '@/components/admin/super/briques';
import { FILTRES_LISTE_DEMANDES_DE_PASSAGE, requeteBornee, versLeDetail } from '@/components/admin/super/retour-de-liste';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { ONGLETS_DE_PAGE } from '@/components/console/PageHeader';
import { Pagination } from '@/components/console/Pagination';
import { StatusBadge, type StatusTone } from '@/components/console/StatusBadge';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { LigneDeListe } from '@/components/ui/ligne-de-liste';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { pageDeLUrl, useVueDansLUrl } from '@/hooks/useVueDansLUrl';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN, gesteDeLaRoute, type Autorisation } from '@/lib/navigation/inventaire-console';
import {
  fetchAdminAgencyUpgradeRequests,
  remindKycAdminAgencyUpgradeRequest,
  type AdminAgencyUpgradeRequestRow,
  type AgencyUpgradeRequestStatus,
} from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';

import { ERREURS_DE_RELANCE, joursDepuis, kycARelancer, kycDecidable, PastilleKyc } from './pieces';

/**
 * TCK-3086 (audit 09, chantier F ; décision 3b) — **la file des passages en agence** : elle dit, AVANT d'ouvrir, si
 * une demande est décidable. La colonne KYC et l'action de la ligne viennent de `kyc_state` (TCK-3080), jamais d'une
 * seconde lecture : « Examiner » (KYC vérifié), « Voir le KYC soumis » (dossier à instruire, vers la file KYC),
 * « Relancer pour le KYC » (rien de soumis, ou un dossier rejeté) — la relance part d'ici, d'un geste.
 *
 * Deux onglets dans l'URL (`?status=` ; sans statut, « À décider », ce que lie l'accueil par `?status=pending`) :
 * « À décider » (plus ancienne d'abord) et « Décidées » (`decided`, ou une issue précise : `approved`, `rejected`,
 * `revoked`). Le lien vers une demande porte la requête de la liste (TCK-1744). « Attend depuis » est `waiting_days`,
 * tel que l'API le sert : vide pour une demande tranchée.
 */

const PAR_PAGE = 20;
const ATTENTE_LONGUE_JOURS = 7;
const TOUTES = '__toutes__';
const ISSUES: readonly AgencyUpgradeRequestStatus[] = ['approved', 'rejected', 'revoked'];

type Onglet = 'aDecider' | 'decidees';

type Lecture = Pick<URLSearchParams, 'get' | 'toString'>;

interface VueDeLaFile {
  readonly onglet: Onglet;
  /** Le statut envoyé à l'API. */
  readonly statut: 'pending' | 'decided' | AgencyUpgradeRequestStatus;
  readonly page: number;
}

/** L'URL, bornée : un statut inconnu retombe sur « À décider ». */
export function vueDeLUrl(params: Lecture): VueDeLaFile {
  const p = new URLSearchParams(requeteBornee(params.toString(), FILTRES_LISTE_DEMANDES_DE_PASSAGE));
  const statut = p.get('status');
  const page = pageDeLUrl(params);
  if (statut === 'decided') return { onglet: 'decidees', statut: 'decided', page };
  if (statut && (ISSUES as readonly string[]).includes(statut)) {
    return { onglet: 'decidees', statut: statut as AgencyUpgradeRequestStatus, page };
  }
  return { onglet: 'aDecider', statut: 'pending', page };
}

const TON_DE_L_ISSUE: Readonly<Record<AgencyUpgradeRequestStatus, StatusTone>> = {
  pending: 'attention',
  approved: 'success',
  rejected: 'danger',
  revoked: 'neutral',
};

type Action = { readonly genre: 'examiner' | 'voirKyc' | 'ouvrir'; readonly href: string } | { readonly genre: 'relancer' };

/** L'action de la ligne, de `kyc_state` seul — et du geste de sa cible (le geste avant le lien). */
function actionDeLaLigne(d: AdminAgencyUpgradeRequestRow, peut: Autorisation, requeteListe: string): Action {
  const fiche = versLeDetail(`/super-admin/agency-upgrade-requests/${d.id}`, requeteListe);
  if (d.status !== 'pending') return { genre: 'ouvrir', href: fiche };
  if (kycDecidable(d.kyc_state)) return { genre: 'examiner', href: fiche };
  if (kycARelancer(d.kyc_state)) return peut(GESTE_SUPER_ADMIN) ? { genre: 'relancer' } : { genre: 'ouvrir', href: fiche };
  // `submitted` : le dossier attend d'être instruit — la file KYC, si le niveau l'ouvre et que l'API nomme le dossier.
  const geste = gesteDeLaRoute('/super-admin/kyc');
  if (d.kyc_dossier_id && geste !== null && peut(geste)) {
    return { genre: 'voirKyc', href: `/super-admin/kyc?dossier=${d.kyc_dossier_id}` };
  }
  return { genre: 'ouvrir', href: fiche };
}

export function FileDesPassages() {
  const t = useTranslations('superAdmin.pages.upgradeRequests');
  const fmt = useFormatteurs();
  const peut = useAutorisation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const messageErreur = useMessageErreurApi({
    tables: [{ t: useTranslations('superAdmin.pages.upgradeRequests.erreurs'), codes: ERREURS_DE_RELANCE }],
  });
  // L'instant des phrases relatives (« Soumis il y a 2 j »), pris une fois au montage : le rendu reste pur.
  const [maintenant] = useState(() => Date.now());
  const [soumiseDepuis, setSoumiseDepuis] = useState('');
  const [soumiseJusqua, setSoumiseJusqua] = useState('');
  const [relancees, setRelancees] = useState<ReadonlySet<number>>(new Set());

  const { params: searchParams, remplacer } = useVueDansLUrl();
  const vue = vueDeLUrl(searchParams);
  const requeteListe = requeteBornee(searchParams.toString(), FILTRES_LISTE_DEMANDES_DE_PASSAGE);
  const datesPosees = soumiseDepuis !== '' || soumiseJusqua !== '';

  const params = {
    status: vue.statut,
    sort: vue.onglet === 'aDecider' ? ('submitted_at' as const) : ('-reviewed_at' as const),
    submittedFrom: soumiseDepuis || undefined,
    submittedTo: soumiseJusqua || undefined,
    page: vue.page,
    perPage: PAR_PAGE,
  };
  const lecture = useQuery({
    queryKey: ['super-admin', 'agency-upgrade-requests', 'file', params],
    queryFn: () => fetchAdminAgencyUpgradeRequests(params),
  });
  const data = lecture.data;
  const comptes = data?.meta.counts;
  const fileVide = vue.onglet === 'aDecider' && !datesPosees && data !== undefined && data.data.length === 0;

  // « Aucun passage à décider » dit la dernière décision : une ligne, lue seulement quand la file est vide.
  const derniere = useQuery({
    queryKey: ['super-admin', 'agency-upgrade-requests', 'derniere-decision'],
    queryFn: () => fetchAdminAgencyUpgradeRequests({ status: 'decided', sort: '-reviewed_at', perPage: 1 }),
    enabled: fileVide,
  });

  const relance = useMutation({
    mutationFn: (d: AdminAgencyUpgradeRequestRow) => remindKycAdminAgencyUpgradeRequest(d.id),
    onSuccess: (_, d) => {
      setRelancees((avant) => new Set(avant).add(d.id));
      toast.add({ title: t('relance.toast'), description: t('relance.toastTexte', { nom: d.submitter?.name ?? '' }), type: 'success' });
      void queryClient.invalidateQueries({ queryKey: ['super-admin', 'agency-upgrade-requests', d.id] });
    },
    onError: (e) => toast.add({ title: messageErreur(e), type: 'error' }),
  });

  const attente = (d: AdminAgencyUpgradeRequestRow) =>
    d.waiting_days === null ? null : (
      <span
        className={cn('tabular-nums', d.waiting_days > ATTENTE_LONGUE_JOURS ? 'font-semibold text-warning' : 'text-muted-foreground')}
        data-testid={`attente-${d.id}`}
      >
        {t('attend', { jours: d.waiting_days })}
      </span>
    );

  const texteKyc = (d: AdminAgencyUpgradeRequestRow): string => {
    if (d.kyc_state === 'submitted') {
      const jours = joursDepuis(d.kyc_submitted_at, maintenant);
      return jours === null ? t('kyc.submittedSansDate') : t('kyc.submitted', { jours });
    }
    return t(`kyc.${d.kyc_state}`);
  };

  const nomDuDemandeur = (d: AdminAgencyUpgradeRequestRow) => d.submitter?.name || VALEUR_ABSENTE;
  const raison = (d: AdminAgencyUpgradeRequestRow) => d.company_legal_name || d.agency?.name || VALEUR_ABSENTE;

  const celluleAction = (d: AdminAgencyUpgradeRequestRow) => {
    const action = actionDeLaLigne(d, peut, requeteListe);
    const classe =
      'inline-flex items-center gap-1 rounded-sm font-medium whitespace-nowrap outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring max-md:min-h-11';
    if (action.genre === 'relancer') {
      const faite = relancees.has(d.id);
      const enCours = relance.isPending && relance.variables?.id === d.id;
      return (
        <button
          type="button"
          className={cn(classe, 'text-primary disabled:cursor-default disabled:text-muted-foreground disabled:no-underline')}
          onClick={() => relance.mutate(d)}
          disabled={faite || enCours}
          data-action="relancer"
        >
          {faite ? t('relance.toast') : t('actions.relancer')}
          {faite ? null : <ChevronRight className="size-4 stroke-2" aria-hidden="true" />}
          <span className="sr-only">{` — ${nomDuDemandeur(d)}`}</span>
        </button>
      );
    }
    return (
      <Link
        href={action.href}
        className={cn(classe, action.genre === 'ouvrir' ? 'text-encre-douce' : 'text-primary')}
        data-action={action.genre}
      >
        {t(`actions.${action.genre}`)}
        <ChevronRight className="size-4 stroke-2" aria-hidden="true" />
        <span className="sr-only">{` — ${nomDuDemandeur(d)}`}</span>
      </Link>
    );
  };

  const colonnes: DataTableColumn<AdminAgencyUpgradeRequestRow>[] = [
    {
      id: 'demandeur',
      header: t('colonnes.demandeur'),
      className: 'w-[20%] truncate',
      cell: (d) => (
        <Link
          href={versLeDetail(`/super-admin/agency-upgrade-requests/${d.id}`, requeteListe)}
          className="rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
        >
          <span className="font-semibold text-foreground">{nomDuDemandeur(d)}</span>
          {d.submitter?.city ? <span className="text-muted-foreground"> · {d.submitter.city}</span> : null}
        </Link>
      ),
    },
    { id: 'raison', header: t('colonnes.raison'), className: 'w-[22%] truncate', cell: raison },
    vue.onglet === 'aDecider'
      ? { id: 'kyc', header: t('colonnes.kyc'), className: 'w-[16%]', cell: (d) => <PastilleKyc etat={d.kyc_state} texte={texteKyc(d)} /> }
      : {
          id: 'decision',
          header: t('colonnes.decision'),
          className: 'w-[16%] truncate',
          cell: (d) => (
            <StatusBadge
              tone={TON_DE_L_ISSUE[d.status]}
              label={d.reviewed_at ? t('decideeLe', { statut: t(`statut.${d.status}`), date: fmt.jourMois(d.reviewed_at) }) : t(`statut.${d.status}`)}
            />
          ),
        },
    { id: 'agents', header: t('colonnes.agents'), kind: 'nombre', valeur: (d) => d.planned_agents_count, className: 'w-[10%]' },
    { id: 'attend', header: t('colonnes.attend'), className: 'w-[11%]', cell: attente },
    { id: 'action', header: t('colonnes.action'), headerSrOnly: true, align: 'end', className: 'w-[21%]', cell: celluleAction },
  ];

  const onglets = (
    <nav
      aria-label={t('onglets.aria')}
      data-testid="onglets-des-passages"
      {...ONGLETS_DE_PAGE}
      className="-mx-4 flex gap-5 overflow-x-auto border-b border-border px-4 [scrollbar-width:none] max-md:bg-background md:mx-0 md:px-0 lg:gap-6"
    >
      {(['aDecider', 'decidees'] as const).map((o) => {
        const actif = o === vue.onglet;
        const compte = o === 'aDecider' ? comptes?.pending : comptes?.decided;
        return (
          <Link
            key={o}
            href={`/super-admin/agency-upgrade-requests?status=${o === 'aDecider' ? 'pending' : 'decided'}`}
            replace
            scroll={false}
            aria-current={actif ? 'page' : undefined}
            data-onglet={o}
            className={cn(
              'relative inline-flex h-11 flex-none items-center gap-1.5 rounded-sm text-onglet font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring lg:h-auto lg:pb-3',
              actif ? 'text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-primary' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t(`onglets.${o}`)}
            {compte !== undefined ? (
              <span
                className={cn(
                  'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-detail font-semibold tabular-nums',
                  actif ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                )}
              >
                <span className="sr-only">· </span>
                {fmt.nombre(compte)}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );

  const derniereDecision = derniere.data?.data[0];
  const etatVide = fileVide ? (
    <EmptyState
      variant="nue"
      icon={<CircleCheckBig className="size-5" aria-hidden="true" />}
      title={t('vide.titre')}
      description={
        derniereDecision?.reviewed_at
          ? t('vide.derniere', {
              decision: derniereDecision.status,
              date: fmt.jourMois(derniereDecision.reviewed_at),
              agence: raison(derniereDecision),
            })
          : undefined
      }
      action={
        <Link href="/super-admin/agency-upgrade-requests?status=decided" replace scroll={false} className="text-sm font-medium text-primary hover:underline">
          {t('vide.voirDecidees')}
        </Link>
      }
    />
  ) : datesPosees ? (
    <EmptyState
      variant="nue"
      icon={<SearchX className="size-5" aria-hidden="true" />}
      title={t('vide.titreFiltre')}
      description={t('vide.texteFiltre')}
      action={
        <Button type="button" variant="link" onClick={() => { setSoumiseDepuis(''); setSoumiseJusqua(''); }}>
          {t('filtres.reinitialiser')}
        </Button>
      }
    />
  ) : (
    <EmptyState variant="nue" icon={<BriefcaseBusiness className="size-5" aria-hidden="true" />} title={t('vide.titreDecidees')} />
  );

  const optionsIssue = [TOUTES, ...ISSUES].map((v) => ({ value: v, label: t(v === TOUTES ? 'filtres.toutes' : `filtres.${v}`) }));

  return (
    <PageDeConsole title={t('title')} description={t('subtitle')} sousNavigation={onglets}>
      <div className="space-y-4" data-testid="file-des-passages">
        <div className="flex flex-wrap items-center gap-2" data-testid="filtres-des-passages">
          {vue.onglet === 'decidees' ? (
            <Select
              value={vue.statut === 'decided' ? TOUTES : vue.statut}
              onValueChange={(next) => remplacer({ status: !next || next === TOUTES ? 'decided' : String(next), page: null })}
              items={optionsIssue}
            >
              <SelectTrigger aria-label={t('filtres.decision')} className="w-auto min-w-[calc(var(--spacing)*36)]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {optionsIssue.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          <DatePicker
            value={soumiseDepuis}
            onValueChange={(value) => { setSoumiseDepuis(value); remplacer({ page: null }); }}
            aria-label={t('filtres.soumiseDepuis')}
            placeholder={t('filtres.soumiseDepuis')}
            buttonClassName="w-[calc(var(--spacing)*42)]"
          />
          <DatePicker
            value={soumiseJusqua}
            onValueChange={(value) => { setSoumiseJusqua(value); remplacer({ page: null }); }}
            aria-label={t('filtres.soumiseJusqua')}
            placeholder={t('filtres.soumiseJusqua')}
            buttonClassName="w-[calc(var(--spacing)*42)]"
          />
          {datesPosees ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => { setSoumiseDepuis(''); setSoumiseJusqua(''); }}>
              {t('filtres.reinitialiser')}
            </Button>
          ) : null}
        </div>

        <EtatDeLecture
          chargement={lecture.isPending}
          erreur={lecture.error}
          donnee={lecture.data}
          onRetry={() => void lecture.refetch()}
          quoi="liste"
          lignesDeSquelette={4}
          classeDeLigne="h-10"
          vide={data !== undefined && data.data.length === 0}
          etatVide={<div className="rounded-xl bg-card ring-1 ring-border">{etatVide}</div>}
        >
          {data ? (
            <div className="space-y-3">
              <DataTable
                caption={t('caption')}
                columns={colonnes}
                rows={data.data}
                rowKey={(d) => d.id}
                rowProps={(d) => ({ 'data-testid': `passage-${d.id}`, className: 'h-[2.5rem] [&>td]:align-middle [&>td]:whitespace-nowrap' })}
                density="compact"
                className="hidden md:block [&_table]:min-w-[58rem] [&_table]:table-fixed [&_thead_tr]:h-[2.25rem]"
                data-testid="table-des-passages"
              />
              <ul aria-label={t('caption')} className="overflow-hidden rounded-xl bg-card ring-1 ring-border md:hidden" data-testid="passages-telephone">
                {data.data.map((d) => (
                  <li key={d.id} className="border-b border-border last:border-b-0">
                    <LigneDeListe
                      href={versLeDetail(`/super-admin/agency-upgrade-requests/${d.id}`, requeteListe)}
                      className="min-h-16"
                      titre={
                        <span className="flex items-baseline gap-2">
                          <span className="min-w-0 flex-1 truncate font-semibold">{nomDuDemandeur(d)}</span>
                          {attente(d)}
                        </span>
                      }
                      detail={
                        <span className="mt-1 flex items-center gap-2">
                          {vue.onglet === 'aDecider' ? (
                            <PastilleKyc etat={d.kyc_state} texte={texteKyc(d)} />
                          ) : (
                            <StatusBadge tone={TON_DE_L_ISSUE[d.status]} label={t(`statut.${d.status}`)} />
                          )}
                          <span className="min-w-0 truncate">{raison(d)}</span>
                        </span>
                      }
                    />
                  </li>
                ))}
              </ul>
              <p className="text-ui text-muted-foreground" data-testid="pied-des-passages">
                {t('pied.compte', { count: data.meta.total })} · {vue.onglet === 'aDecider' ? t('pied.aDecider') : t('pied.decidees')}
              </p>
              <Pagination page={data.meta.current_page} lastPage={data.meta.last_page} onChange={(next) => remplacer({ page: next })} />
            </div>
          ) : null}
        </EtatDeLecture>
      </div>
    </PageDeConsole>
  );
}
