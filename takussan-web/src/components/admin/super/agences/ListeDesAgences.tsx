'use client';

import Link from 'next/link';
import { Building2, ChevronRight, SearchX } from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';

import { AgencyOnboardingDialog } from '@/components/admin/super/AgencyOnboardingDialog';
import { EtatDeLecture, PageDeConsole, useAutorisation } from '@/components/admin/super/briques';
import { usePlatformAbilities } from '@/components/admin/super/PlatformAbilitiesProvider';
import { FILTRES_LISTE_AGENCES, requeteBornee, versLeDetail } from '@/components/admin/super/retour-de-liste';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { DebouncedSearchInput } from '@/components/console/DebouncedSearchInput';
import { Pagination } from '@/components/console/Pagination';
import { StatusBadge } from '@/components/console/StatusBadge';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { LigneDeListe } from '@/components/ui/ligne-de-liste';
import { PuceDeFiltre, RangeeDePuces } from '@/components/ui/puce-de-filtre';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useVueDansLUrl, pageDeLUrl } from '@/hooks/useVueDansLUrl';
import { montantsLus } from '@/lib/format/par-devise';
import { useFormatteurs, VALEUR_ABSENTE, type Formatteurs } from '@/lib/format/useFormatteurs';
import { gesteDeLaRoute, type Autorisation } from '@/lib/navigation/inventaire-console';
import { fetchAdminAgencies, TRIS_DES_AGENCES, type TriDesAgences } from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';
import type { AdminAgency, AdminAgencyKyc } from '@/types/super-admin';

/**
 * TCK-3083 (audit 09, chantier A ; décision 1a) — **la table de pilotage des agences** : ce qui attend Takussan (KYC
 * soumis, passage en cours, essai qui finit) se lit dans la colonne KYC et dans les jetons, et la ligne porte UNE
 * action — « Examiner le KYC » quand le dossier attend et que la file KYC est ouverte au niveau, « Ouvrir » sinon.
 * Aucun geste de modération : « Vérifier » et « Dévérifier » n'existent plus (la décision KYC est la seule porte),
 * « Suspendre » et « Lever » vivent dans la fiche.
 *
 * **Tout l'état de la liste est dans l'URL** (jetons, recherche, statut, vérification, dates, tri, page) : un
 * rechargement ou un lien copié la rendent, et le lien vers la fiche la porte (`?liste=`, TCK-1742) pour que
 * « ← Agences » la rende entière.
 *
 * **Le geste avant le lien, et avant la requête** (ADR-0047 § 1, TCK-3080) : un paramètre d'URL réservé à un niveau
 * plus haut (`kyc=to_review|missing` sans `platform.kyc.view`, `upgrade=pending` hors `super_admin`, un tri inconnu)
 * n'est jamais envoyé — l'API le refuserait en 422, et un lien partagé par un `super_admin` rendrait une panne au
 * `viewer`. Il retombe sur « Toutes ».
 */

const PAR_PAGE = 15;
const TRI_PAR_DEFAUT: TriDesAgences = 'attention';
const ESSAI_JOURS = 7;
const ALL = '__all__';

type Jeton = 'all' | 'kycToReview' | 'upgradePending' | 'suspended' | 'trialEnding';

const STATUTS = ['active', 'inactive', 'suspended'] as const;
const VERIFICATIONS = ['1', '0'] as const;

/** Ce que l'URL demande, réduit à ce que le niveau peut demander à l'API. */
interface VueDeLaListe {
  readonly status: (typeof STATUTS)[number] | null;
  readonly isVerified: (typeof VERIFICATIONS)[number] | null;
  readonly kyc: 'to_review' | 'expiring' | 'missing' | null;
  readonly upgrade: 'pending' | null;
  readonly trialEnding: boolean;
  readonly q: string;
  readonly createdFrom: string;
  readonly createdTo: string;
  readonly sort: TriDesAgences;
  readonly page: number;
}

type Lecture = Pick<URLSearchParams, 'get' | 'toString'>;

/** L'URL, bornée par {@link FILTRES_LISTE_AGENCES} PUIS par le niveau de l'opérateur. */
export function vueDeLUrl(params: Lecture, litLeKyc: boolean, superAdmin: boolean): VueDeLaListe {
  const p = new URLSearchParams(requeteBornee(params.toString(), FILTRES_LISTE_AGENCES));
  const kyc = p.get('kyc') as VueDeLaListe['kyc'];
  return {
    status: p.get('status') as VueDeLaListe['status'],
    isVerified: p.get('is_verified') as VueDeLaListe['isVerified'],
    kyc: kyc === 'expiring' || litLeKyc ? kyc : null,
    upgrade: superAdmin ? (p.get('upgrade') as VueDeLaListe['upgrade']) : null,
    trialEnding: p.get('trial_ending') !== null,
    q: p.get('q') ?? '',
    createdFrom: p.get('created_from') ?? '',
    createdTo: p.get('created_to') ?? '',
    sort: (TRIS_DES_AGENCES as readonly string[]).includes(p.get('sort') ?? '') ? (p.get('sort') as TriDesAgences) : TRI_PAR_DEFAUT,
    page: pageDeLUrl(p),
  };
}

function jetonActif(vue: VueDeLaListe): Jeton {
  if (vue.kyc === 'to_review') return 'kycToReview';
  if (vue.upgrade === 'pending') return 'upgradePending';
  if (vue.trialEnding) return 'trialEnding';
  if (vue.status === 'suspended' && vue.kyc === null) return 'suspended';
  return 'all';
}

/** Les paramètres d'URL qu'un jeton pose ; les autres jetons sont retirés, la page revient à 1. */
function parametresDuJeton(jeton: Jeton, vue: VueDeLaListe): Record<string, string | null> {
  const base: Record<string, string | null> = { kyc: null, upgrade: null, trial_ending: null, page: null };
  // « Suspendues » est un statut : quitter ce jeton retire le statut qu'il avait posé, pas un autre.
  if (vue.status === 'suspended') base.status = null;
  switch (jeton) {
    case 'kycToReview':
      return { ...base, kyc: 'to_review' };
    case 'upgradePending':
      return { ...base, upgrade: 'pending' };
    case 'suspended':
      return { ...base, status: 'suspended' };
    case 'trialEnding':
      return { ...base, trial_ending: String(ESSAI_JOURS) };
    default:
      return { ...base, status: null };
  }
}

const JOUR = 86_400_000;

/** Jours entiers entre deux instants (arrondis vers le bas, jamais négatifs). */
export function joursEntre(debut: number, fin: number): number {
  return Math.max(0, Math.floor((fin - debut) / JOUR));
}

type Ton = 'neutral' | 'success' | 'attention' | 'danger';

// TCK-3084 — exportées : la fiche d’agence porte la même pastille KYC (un seul ton par état).
export const TON_DU_KYC: Readonly<Record<AdminAgencyKyc['state'], Ton>> = {
  verified: 'success',
  expiring: 'attention',
  submitted: 'attention',
  missing: 'neutral',
  pending: 'neutral',
  rejected: 'danger',
  not_verified: 'neutral',
};

export const POINT: Readonly<Record<Ton, string>> = {
  neutral: 'bg-current',
  success: 'bg-success',
  attention: 'bg-warning',
  danger: 'bg-destructive',
};

/** La pastille KYC : la couleur de l'état, la phrase qui le date. */
interface PastilleKycProps {
  readonly kyc: AdminAgencyKyc | undefined;
  readonly fmt: Formatteurs;
  readonly maintenant: number;
  /** Dans la table : la date seule, l'en-tête « KYC » disant de quoi il s'agit ; la phrase entière reste dite. */
  readonly courte?: boolean;
}

function PastilleKyc({ kyc, fmt, maintenant, courte = false }: PastilleKycProps) {
  const t = useTranslations('superAdmin.pages.agencies.kyc');
  if (!kyc) return <span className="text-muted-foreground">{VALEUR_ABSENTE}</span>;
  const instant = (v: string | null | undefined) => (v ? new Date(v).getTime() : null);
  const expire = instant(kyc.expires_at);
  const soumis = instant(kyc.submitted_at);
  let texte: string;
  switch (kyc.state) {
    case 'submitted':
      texte = soumis === null ? t('submitted', { jours: 0 }) : t('submitted', { jours: joursEntre(soumis, maintenant) });
      break;
    case 'expiring':
      texte = expire === null ? t('verified') : t('expiring', { jours: joursEntre(maintenant, expire) });
      break;
    case 'verified':
      texte = kyc.expires_at
        ? t('verifiedUntil', { date: fmt.date(kyc.expires_at, { day: 'numeric', month: 'long', year: 'numeric' }) })
        : t('verified');
      break;
    case 'missing':
    case 'pending':
      texte = t('missing');
      break;
    case 'rejected':
      texte = t('rejected');
      break;
    default:
      texte = t('notVerified');
  }
  const ton = TON_DU_KYC[kyc.state] ?? 'neutral';
  // Mois abrégé : « Jusqu'au 30 septembre 2027 » dépasse encore la colonne à 1280 px (189 px pour 149, relevé).
  const abrege =
    courte && kyc.state === 'verified' && kyc.expires_at
      ? t('verifiedUntilShort', { date: fmt.date(kyc.expires_at, { day: 'numeric', month: 'short', year: 'numeric' }) })
      : null;
  const pastille = (
    <StatusBadge
      tone={ton}
      label={
        abrege === null ? (
          texte
        ) : (
          <>
            <span aria-hidden="true">{abrege}</span>
            <span className="sr-only">{texte}</span>
          </>
        )
      }
      data-testid="kyc-de-l-agence"
      icon={<span className={cn('inline-block size-1.5 flex-none rounded-full', POINT[ton])} aria-hidden="true" />}
    />
  );
  return abrege === null ? pastille : <span title={texte}>{pastille}</span>;
}

function usePhrases(maintenant: number) {
  const t = useTranslations('superAdmin.pages.agencies');
  const fmt = useFormatteurs();
  const plan = (agence: AdminAgency): string => {
    const p = agence.plan;
    if (!p) return VALEUR_ABSENTE;
    if (p.status === 'trialing') {
      return p.trial_ends_at ? t('plan.trial', { date: fmt.jourMois(p.trial_ends_at) }) : t('plan.trialNoDate');
    }
    return p.label ?? p.code ?? VALEUR_ABSENTE;
  };
  const activite = (iso: string | null): string => {
    if (!iso) return VALEUR_ABSENTE;
    const ecart = maintenant - new Date(iso).getTime();
    if (Number.isNaN(ecart)) return VALEUR_ABSENTE;
    const minutes = Math.max(1, Math.floor(ecart / 60_000));
    if (minutes < 60) return t('activite.minutes', { n: minutes });
    const heures = Math.floor(minutes / 60);
    if (heures < 24) return t('activite.hours', { n: heures });
    const jours = Math.floor(heures / 24);
    if (jours === 1) return t('activite.yesterday');
    if (jours < 30) return t('activite.days', { n: jours });
    return fmt.jourMois(iso);
  };
  return { t, fmt, plan, activite };
}

/** L'action de la ligne : « Examiner le KYC » si le dossier attend ET que la file KYC est ouverte au niveau. */
function actionDeLaLigne(agence: AdminAgency, peut: Autorisation, requeteListe: string) {
  const geste = gesteDeLaRoute('/super-admin/kyc');
  const dossier = agence.kyc?.dossier_id;
  if (agence.kyc?.state === 'submitted' && dossier && geste !== null && peut(geste)) {
    return { examiner: true, href: `/super-admin/kyc?dossier=${dossier}` } as const;
  }
  return { examiner: false, href: versLeDetail(`/super-admin/agencies/${agence.id}`, requeteListe) } as const;
}

export function ListeDesAgences() {
  // L'instant de référence des phrases relatives (« il y a 3 j »), pris une fois au montage : un rendu reste pur.
  const [maintenant] = useState(() => Date.now());
  const { t, fmt, plan, activite } = usePhrases(maintenant);
  const tStatut = useTranslations('superAdmin.agencyStatus');
  const peut = useAutorisation();
  const { level, can } = usePlatformAbilities();
  const superAdmin = level === 'super_admin';
  const litLeKyc = can('platform.kyc.view');

  const { params: searchParams, remplacer } = useVueDansLUrl();
  const vue = vueDeLUrl(searchParams, litLeKyc, superAdmin);
  const jeton = jetonActif(vue);
  // Le lien vers la fiche porte la vue telle que l'API l'a servie (bornée), pas l'URL brute.
  const requeteListe = requeteBornee(searchParams.toString(), FILTRES_LISTE_AGENCES);

  const params = {
    status: vue.status ?? undefined,
    isVerified: vue.isVerified === null ? undefined : vue.isVerified === '1',
    search: vue.q || undefined,
    createdFrom: vue.createdFrom || undefined,
    createdTo: vue.createdTo || undefined,
    kyc: vue.kyc ?? undefined,
    upgrade: vue.upgrade ?? undefined,
    trialEnding: vue.trialEnding ? ESSAI_JOURS : undefined,
    sort: vue.sort,
    page: vue.page,
    perPage: PAR_PAGE,
  };

  const lecture = useQuery({
    queryKey: ['super-admin', 'agencies', params],
    queryFn: () => fetchAdminAgencies(params),
    staleTime: 15_000,
  });
  const data = lecture.data;
  const comptes = data?.meta.counts;

  const filtresPoses =
    jeton !== 'all' ||
    vue.status !== null ||
    vue.isVerified !== null ||
    vue.q !== '' ||
    vue.createdFrom !== '' ||
    vue.createdTo !== '';

  const reinitialiser = () =>
    remplacer({
      status: null, is_verified: null, kyc: null, upgrade: null, trial_ending: null,
      q: null, created_from: null, created_to: null, sort: null, page: null,
    });

  // Les jetons : ceux que le niveau peut demander, avec le compte que l'API sert (absent → pas de compte).
  const jetons: { id: Jeton; compte: number | undefined }[] = [
    { id: 'all', compte: jeton === 'all' ? data?.meta.total : undefined },
    ...(litLeKyc ? [{ id: 'kycToReview' as const, compte: comptes?.kyc_to_review }] : []),
    ...(superAdmin ? [{ id: 'upgradePending' as const, compte: comptes?.upgrade_pending }] : []),
    { id: 'suspended', compte: comptes?.suspended },
    { id: 'trialEnding', compte: comptes?.trial_ending },
  ];

  const tri = vue.sort === TRI_PAR_DEFAUT ? '' : vue.sort;
  const colonnes: DataTableColumn<AdminAgency>[] = [
    {
      id: 'agence',
      header: t('colonnes.agence'),
      sortKey: 'name',
      sortLabel: t('tri.name'),
      className: 'w-[15.6%] truncate',
      cell: (a) => (
        <Link
          href={versLeDetail(`/super-admin/agencies/${a.id}`, requeteListe)}
          className="rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
        >
          <span className="font-semibold text-foreground">{a.name}</span>
          {a.city ? <span className="text-muted-foreground"> · {a.city}</span> : null}
        </Link>
      ),
    },
    { id: 'kyc', header: t('colonnes.kyc'), className: 'w-[18.1%]', cell: (a) => <PastilleKyc kyc={a.kyc} fmt={fmt} maintenant={maintenant} courte /> },
    { id: 'plan', header: t('colonnes.plan'), className: 'w-[11.3%] truncate', cell: (a) => plan(a) },
    {
      id: 'biens', header: t('colonnes.biens'), kind: 'nombre', valeur: (a) => a.properties_count,
      sortKey: 'properties_count', sortLabel: t('tri.properties'), className: 'w-[6%]',
    },
    {
      id: 'membres', header: t('colonnes.membres'), kind: 'nombre', valeur: (a) => a.members_count,
      sortKey: 'members_count', sortLabel: t('tri.members'), className: 'w-[8.5%]',
    },
    {
      id: 'revenu', header: t('colonnes.revenu'), kind: 'montant', valeur: (a) => a.revenue_30d,
      montants: (a) => montantsLus(a, 'revenue_30d'),
      sortKey: 'revenue_30d', sortLabel: t('tri.revenue'), className: 'w-[10%]',
    },
    {
      id: 'activite', header: t('colonnes.activite'), sortKey: 'last_activity_at', sortLabel: t('tri.activity'),
      className: 'w-[9.7%] truncate text-muted-foreground', cell: (a) => activite(a.last_activity_at),
    },
    {
      id: 'statut', header: t('colonnes.statut'), className: 'w-[8.7%]',
      cell: (a) => (
        <StatusBadge
          tone={a.status === 'active' ? 'success' : a.status === 'suspended' ? 'danger' : 'neutral'}
          label={tStatut(a.status ?? 'inactive')}
        />
      ),
    },
    {
      id: 'action', header: t('colonnes.action'), headerSrOnly: true, align: 'end', className: 'w-[12.1%]',
      cell: (a) => {
        const action = actionDeLaLigne(a, peut, requeteListe);
        return (
          <Link
            href={action.href}
            className={cn(
              'inline-flex items-center gap-1 rounded-sm font-medium whitespace-nowrap outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring',
              action.examiner ? 'text-primary' : 'text-encre-douce',
            )}
          >
            {action.examiner ? t('actions.examiner') : t('actions.ouvrir')}
            {action.examiner ? null : <ChevronRight className="size-4 stroke-2 text-muted-foreground" aria-hidden="true" />}
            <span className="sr-only">{` — ${a.name}`}</span>
          </Link>
        );
      },
    },
  ];

  const titreDuVide =
    jeton === 'suspended' ? t('vide.titreSuspended')
      : jeton === 'kycToReview' ? t('vide.titreKycToReview')
        : jeton === 'upgradePending' ? t('vide.titreUpgradePending')
          : jeton === 'trialEnding' ? t('vide.titreTrialEnding')
            : t('vide.titre');
  const etatVide = filtresPoses ? (
    <EmptyState
      variant="nue"
      icon={<SearchX className="size-6" strokeWidth={1.6} aria-hidden="true" />}
      title={titreDuVide}
      description={t('vide.texte')}
      action={
        <Button type="button" variant="link" onClick={reinitialiser}>
          {t('vide.toutes')}
        </Button>
      }
    />
  ) : (
    <EmptyState variant="nue" icon={<Building2 className="size-5" strokeWidth={1.6} aria-hidden="true" />} title={t('vide.titre')} description={t('vide.sansFiltre')} />
  );

  const pied = data
    ? [
        t('pied.compte', { count: data.meta.total }),
        ...(vue.sort === TRI_PAR_DEFAUT ? [t('pied.attention')] : []),
        t('pied.revenu'),
        ...(superAdmin ? [] : [t('pied.lecture')]),
      ].join(' · ') + '.'
    : null;

  const statutOptions = [ALL, ...STATUTS].map((v) => ({ value: v, label: t(v === ALL ? 'statuses.all' : `statuses.${v}`) }));
  const verifOptions = [ALL, ...VERIFICATIONS].map((v) => ({
    value: v,
    label: t(v === ALL ? 'verifications.all' : v === '1' ? 'verifications.yes' : 'verifications.no'),
  }));

  return (
    <PageDeConsole
      title={t('title')}
      description={t('subtitle')}
      // « Nouvelle agence » : `<Geste geste="super_admin">` dans le dialogue (TCK-3037).
      actions={<AgencyOnboardingDialog />}
    >
      <div className="space-y-3 md:space-y-4" data-testid="liste-des-agences">
        {/* Maquette : les jetons et la barre de filtres à 12 px l'un de l'autre (`space-y-3`), la rangée sans marge au bureau. */}
        <div className="md:space-y-3">
          <RangeeDePuces aria-label={t('jetonsAria')} className="-mx-4 items-center px-4 pb-1 pt-3 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:py-0">
            {jetons.map((j) => (
              <PuceDeFiltre
                key={j.id}
                // Maquette : 36 px et 14 px au téléphone (« TelAgences »), la taille `sm` au bureau — 30 px et 13 px sur un
                // interligne de 19,5 (`Puce` de `f10-pieces`) : les jetons de la petite puce (coque gelée, 2026-12-04).
                className="md:h-puce-petite md:px-3 md:text-ui md:leading-puce-petite"
                active={jeton === j.id}
                compte={j.compte}
                onClick={() => remplacer(parametresDuJeton(j.id, vue))}
                data-jeton={j.id}
              >
                {j.id !== 'all' ? (
                  <span
                    className={cn('size-1.5 rounded-full', j.id === 'suspended' ? 'bg-destructive' : 'bg-warning')}
                    aria-hidden="true"
                  />
                ) : null}
                {t(`jetons.${j.id}`)}
              </PuceDeFiltre>
            ))}
          </RangeeDePuces>

          <div className="hidden flex-wrap items-center gap-2 md:flex" data-testid="filtres-des-agences">
            <DebouncedSearchInput
              value={vue.q}
              onCommit={(next) => remplacer({ q: next || null, page: null })}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchAria')}
              busy={lecture.isFetching}
              className="w-[calc(var(--spacing)*83.5)]"
            />
            <Select
              value={vue.status ?? ALL}
              onValueChange={(next) => remplacer({ status: !next || next === ALL ? null : String(next), page: null })}
              items={statutOptions}
            >
              <SelectTrigger aria-label={t('statusAria')} className="w-auto min-w-[calc(var(--spacing)*32)]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statutOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={vue.isVerified ?? ALL}
              onValueChange={(next) => remplacer({ is_verified: !next || next === ALL ? null : String(next), page: null })}
              items={verifOptions}
            >
              <SelectTrigger aria-label={t('verificationAria')} className="w-auto min-w-[calc(var(--spacing)*36)]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {verifOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <DatePicker
              value={vue.createdFrom}
              onValueChange={(value) => remplacer({ created_from: value || null, page: null })}
              aria-label={t('createdFromAria')}
              placeholder={t('createdFromAria')}
              buttonClassName="w-[calc(var(--spacing)*38)]"
            />
            <DatePicker
              value={vue.createdTo}
              onValueChange={(value) => remplacer({ created_to: value || null, page: null })}
              aria-label={t('createdToAria')}
              placeholder={t('createdToAria')}
              buttonClassName="w-[calc(var(--spacing)*38)]"
            />
            <Button type="button" variant="ghost" size="sm" onClick={reinitialiser} disabled={!filtresPoses}>
              {t('reset')}
            </Button>
          </div>
        </div>

        <EtatDeLecture
          chargement={lecture.isPending}
          erreur={lecture.error}
          donnee={lecture.data}
          onRetry={() => void lecture.refetch()}
          quoi="liste"
          lignesDeSquelette={6}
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
                rowKey={(a) => a.id}
                rowProps={(a) => ({
                  'data-testid': `agence-${a.id}`,
                  className: cn('h-[2.5rem] [&>td]:align-middle [&>td]:whitespace-nowrap', a.status === 'suspended' && 'text-muted-foreground'),
                })}
                sort={{ value: tri, onChange: (next) => remplacer({ sort: next, page: null }) }}
                density="compact"
                // Maquette : lignes de 40 px, en-tête de 36 px, colonnes à largeur fixe (neuf colonnes tiennent à 1280 :
                // la table y a 940 px). En dessous de 58 rem, elle défile dans son conteneur (P338.06, ADR-0106 § 4).
                // Un en-tête chiffré plus large que sa colonne déborde à GAUCHE (`float-right`), où la place est vide : à
                // droite, « Properties » couvrait « Members » en anglais.
                className="hidden md:block [&_table]:min-w-[58rem] [&_th.text-right_button]:float-right [&_table]:table-fixed [&_thead_tr]:h-[2.25rem]"
                data-testid="table-des-agences"
              />
              <ul aria-label={t('caption')} className="-mx-4 border-t border-border bg-card md:hidden" data-testid="agences-telephone">
                {data.data.map((a) => (
                  <li key={a.id}>
                    <LigneDeListe
                      href={versLeDetail(`/super-admin/agencies/${a.id}`, requeteListe)}
                      className={cn('min-h-16 py-2', a.status === 'suspended' && 'opacity-70')}
                      debut={<Building2 className="size-5 flex-none text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />}
                      titre={
                        <span className="flex items-baseline gap-2">
                          <span className="min-w-0 flex-1 truncate font-semibold">{a.name}</span>
                          {a.city ? <span className="flex-none text-ui font-normal text-muted-foreground">{a.city}</span> : null}
                        </span>
                      }
                      detail={
                        <span className="mt-1 flex items-center gap-2">
                          {a.status === 'suspended' ? (
                            <StatusBadge tone="danger" label={tStatut('suspended')} />
                          ) : (
                            <PastilleKyc kyc={a.kyc} fmt={fmt} maintenant={maintenant} />
                          )}
                          <span className="min-w-0 truncate">{plan(a)}</span>
                        </span>
                      }
                    />
                  </li>
                ))}
              </ul>
              {pied ? <p className="hidden text-ui text-muted-foreground md:block" data-testid="pied-des-agences">{pied}</p> : null}
              <Pagination page={data.meta.current_page} lastPage={data.meta.last_page} onChange={(next) => remplacer({ page: next })} />
            </div>
          ) : null}
        </EtatDeLecture>
      </div>
    </PageDeConsole>
  );
}
