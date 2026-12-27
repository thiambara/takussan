'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ChevronRight, Repeat } from 'lucide-react';

import { EtatDeLecture } from '@/components/admin/super/briques';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Pagination } from '@/components/console/Pagination';
import { StatusBadge } from '@/components/console/StatusBadge';
import { EmptyState } from '@/components/feedback';
import { Input } from '@/components/ui/input';
import { LigneDeListe, MontantDeLigne } from '@/components/ui/ligne-de-liste';
import { pageDeLUrl, useVueDansLUrl, valeurBornee } from '@/hooks/useVueDansLUrl';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { fetchAdminSubscriptions } from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';
import type { AdminSubscriptionRow, AdminSubscriptionStatus } from '@/types/super-admin';

/**
 * TCK-3046 — l'onglet « Abonnements des agences » : qui paie quoi. Trois chiffres qui filtrent (Actives · Essais en
 * cours · Impayés, lus sur `meta.counts`, qui ignore `filter[status]`), la recherche d'une agence (côté serveur),
 * la table triée par urgence (l'impayé d'abord) et, au téléphone, les mêmes lignes en liste.
 *
 * L'API ne rend aucun total : la page n'additionne rien (25 lignes par page ne disent pas le revenu).
 */

const ETATS_FILTRES = ['active', 'trialing', 'past_due'] as const satisfies readonly AdminSubscriptionStatus[];
/**
 * La lecture de la liste pour une vue de l'URL — partagée avec le compte de l'onglet (`Abonnements`) : la vue par
 * défaut et le compte lisent la MÊME clé, donc une seule requête quand on est sur l'onglet.
 */
export function requeteDesAbonnements(params: Pick<URLSearchParams, 'get' | 'toString'>) {
  const etat = valeurBornee(params, 'etat', ETATS_FILTRES);
  const recherche = params.get('recherche') ?? '';
  const page = pageDeLUrl(params);
  return {
    queryKey: ['super-admin', 'subscriptions', { etat, recherche, page }] as const,
    queryFn: () => fetchAdminSubscriptions({ status: etat, search: recherche, page }),
  };
}

const CLE_DE_L_ETAT: Record<(typeof ETATS_FILTRES)[number], 'actives' | 'essais' | 'impayes'> = {
  active: 'actives',
  trialing: 'essais',
  past_due: 'impayes',
};

type Etat = AdminSubscriptionStatus | 'gratuit';

const TON: Record<Etat, 'success' | 'attention' | 'danger' | 'neutral'> = {
  active: 'success',
  trialing: 'attention',
  past_due: 'danger',
  suspended: 'neutral',
  gratuit: 'neutral',
};

const POINT_DE_L_ETAT = { success: 'bg-success', attention: 'bg-warning', danger: 'bg-destructive' } as const;

/** « Gratuit » : un abonnement actif à un plan sans prix — l'API ne connaît pas ce statut, la page le lit. */
export function etatDeLAbonnement(ligne: Pick<AdminSubscriptionRow, 'status' | 'monthly_amount'>): Etat {
  return ligne.status === 'active' && Number(ligne.monthly_amount) === 0 ? 'gratuit' : ligne.status;
}

export function AbonnementsDesAgences({ telephone }: { readonly telephone: boolean }) {
  const t = useTranslations('superAdmin.abonnements.agences');
  const fmt = useFormatteurs();
  const { params, remplacer } = useVueDansLUrl();
  const etat = valeurBornee(params, 'etat', ETATS_FILTRES);
  const recherche = params.get('recherche') ?? '';
  const [saisie, setSaisie] = useState(recherche);

  // La recherche part après une courte pause de frappe, dans l'URL (la vue se partage).
  useEffect(() => {
    if (saisie.trim() === recherche) return undefined;
    const minuteur = window.setTimeout(() => remplacer({ recherche: saisie.trim() || null, page: null }), 300);
    return () => window.clearTimeout(minuteur);
  }, [saisie, recherche, remplacer]);

  const liste = useQuery(requeteDesAbonnements(params));
  const counts = liste.data?.meta.counts;
  const lignes = liste.data?.data ?? [];

  const chiffres = (
    <div role="group" aria-label={t('chiffres.aria')} className="grid grid-cols-3 gap-2 md:gap-3" data-testid="abonnements-chiffres">
      {ETATS_FILTRES.map((id) => {
        const cle = CLE_DE_L_ETAT[id];
        return (
          <ChiffreFiltre
            key={id}
            libelle={t(`chiffres.${cle}`)}
            valeur={counts ? fmt.nombre(counts[id]) : VALEUR_ABSENTE}
            detail={telephone ? null : t(`chiffres.${cle}Detail`)}
            ton={id === 'past_due' ? 'danger' : undefined}
            actif={etat === id}
            onClick={() => remplacer({ etat: etat === id ? null : id, page: null })}
            testid={`abonnements-chiffre-${id}`}
          />
        );
      })}
    </div>
  );

  const vide = recherche ? t('vide.recherche', { recherche }) : etat ? t('vide.filtre') : t('vide.tous');

  return (
    <div className="space-y-4" data-testid="abonnements-agences">
      {chiffres}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="w-full md:w-[18rem]">
          <span className="sr-only">{t('recherche')}</span>
          <Input
            profil="recherche"
            placeholder={t('rechercheExemple')}
            aria-label={t('recherche')}
            value={saisie}
            onChange={(e) => setSaisie(e.target.value)}
            data-testid="abonnements-recherche"
          />
        </label>
        {etat ? (
          <button
            type="button"
            onClick={() => remplacer({ etat: null, page: null })}
            className="rounded-sm text-[0.8125rem] font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
          >
            {t('tousLesEtats')}
          </button>
        ) : null}
      </div>

      <EtatDeLecture
        chargement={liste.isPending}
        erreur={liste.error}
        donnee={liste.data}
        onRetry={() => void liste.refetch()}
        quoi="liste"
        lignesDeSquelette={5}
        classeDeLigne="h-10"
        vide={liste.data !== undefined && lignes.length === 0}
        etatVide={
          <div className="rounded-xl bg-card ring-1 ring-border" data-testid="abonnements-vide">
            <EmptyState variant="nue" icon={<Repeat className="size-6" aria-hidden="true" />} title={vide} />
          </div>
        }
      >
        {liste.data ? (
          <>
            {telephone ? <ListeTelephone lignes={lignes} /> : <TableDesAbonnements lignes={lignes} />}
            <p className="text-detail text-muted-foreground">{telephone ? t('noteTelephone') : t('note')}</p>
            <Pagination page={liste.data.meta.current_page} lastPage={liste.data.meta.last_page} onChange={(p) => remplacer({ page: p })} />
          </>
        ) : null}
      </EtatDeLecture>
    </div>
  );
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
  readonly detail: string | null;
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
      <span className="flex items-center gap-1.5 truncate text-detail leading-normal text-muted-foreground md:font-medium">
        {ton ? <span className={cn('size-1.5 flex-none rounded-full', ton === 'danger' ? 'bg-destructive' : 'bg-warning')} aria-hidden="true" /> : null}
        {libelle}
      </span>
      <span className="mt-0.5 block truncate font-display text-[1.125rem] font-semibold leading-normal tabular-nums md:mt-1 md:text-[1.375rem] md:leading-tight md:tracking-titre">
        {valeur}
      </span>
      {detail ? <span className="block truncate text-detail leading-normal md:mt-0.5 text-muted-foreground">{detail}</span> : null}
    </button>
  );
}

function useLibelles() {
  const t = useTranslations('superAdmin.abonnements.agences');
  const fmt = useFormatteurs();
  return {
    agence: (l: AdminSubscriptionRow) => l.agency.name?.trim() || t('agenceSansNom'),
    plan: (l: AdminSubscriptionRow) => l.plan.label?.trim() || t('planSansNom'),
    etat: (l: AdminSubscriptionRow) => {
      const e = etatDeLAbonnement(l);
      if (e === 'trialing') return l.trial_ends_at ? t('etat.trialing', { date: fmt.jourMois(l.trial_ends_at) }) : t('etat.trialingSansDate');
      return t(`etat.${e}`);
    },
    echeance: (l: AdminSubscriptionRow) => {
      const e = etatDeLAbonnement(l);
      if (e === 'gratuit') return VALEUR_ABSENTE;
      if (e === 'trialing' && l.trial_ends_at) return t('echeance.essai', { date: fmt.jourMois(l.trial_ends_at) });
      if (e === 'past_due' && l.current_period_end) return t('echeance.due', { date: fmt.jourMois(l.current_period_end) });
      return fmt.jourMois(l.current_period_end);
    },
  };
}

function TableDesAbonnements({ lignes }: { readonly lignes: readonly AdminSubscriptionRow[] }) {
  const t = useTranslations('superAdmin.abonnements.agences');
  const fmt = useFormatteurs();
  const libelles = useLibelles();

  const colonnes: DataTableColumn<AdminSubscriptionRow>[] = [
    {
      id: 'agence',
      header: t('colonnes.agence'),
      className: 'truncate',
      cell: (l) => (
        <Link
          href={`/super-admin/agencies/${l.agency.id}`}
          className="block min-w-0 truncate rounded-sm font-semibold text-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
        >
          {libelles.agence(l)}
        </Link>
      ),
    },
    { id: 'plan', header: t('colonnes.plan'), className: 'w-[6.875rem] truncate', cell: (l) => libelles.plan(l) },
    { id: 'depuis', header: t('colonnes.depuis'), className: 'w-[7.5rem] truncate tabular-nums text-muted-foreground', cell: (l) => fmt.jourMois(l.started_at) },
    {
      id: 'echeance',
      header: t('colonnes.echeance'),
      className: 'w-[11.25rem] truncate tabular-nums',
      cell: (l) => <span className={cn(etatDeLAbonnement(l) === 'past_due' && 'font-medium text-destructive')}>{libelles.echeance(l)}</span>,
    },
    {
      id: 'etat',
      header: t('colonnes.etat'),
      className: 'w-[12.5rem]',
      // Maquette : un point de la couleur de l'état devant le libellé, sauf « Gratuit » (neutre, sans point).
      cell: (l) => {
        const ton = TON[etatDeLAbonnement(l)];
        return (
          <StatusBadge
            label={libelles.etat(l)}
            tone={ton}
            icon={ton === 'neutral' ? undefined : <span className={cn('inline-block size-1.5 flex-none rounded-full', POINT_DE_L_ETAT[ton])} aria-hidden="true" />}
            data-testid={`abonnement-etat-${l.id}`}
          />
        );
      },
    },
    { id: 'parMois', header: t('colonnes.parMois'), kind: 'montant', className: 'w-[6.875rem]', valeur: (l) => l.monthly_amount, devise: (l) => l.currency },
    {
      id: 'ouvrir',
      header: t('colonnes.ouvrir'),
      headerSrOnly: true,
      align: 'end',
      className: 'w-[2.5rem]',
      cell: (l) => (
        <Link
          href={`/super-admin/agencies/${l.agency.id}`}
          tabIndex={-1}
          aria-hidden="true"
          className="ml-auto flex size-6 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronRight className="size-4" />
        </Link>
      ),
    },
  ];

  return (
    <DataTable
      caption={t('caption')}
      columns={colonnes}
      rows={lignes}
      rowKey={(l) => l.id}
      rowProps={(l) => ({ 'data-testid': `abonnement-${l.id}`, className: 'h-[2.5rem] [&>td]:align-middle [&>td]:whitespace-nowrap' })}
      density="compact"
      // La largeur de la maquette (860) : la table défile dans son cadre, la colonne de l'agence ne s'écrase pas.
      className="[&_table]:table-fixed [&_table]:min-w-[53.75rem] [&_thead_tr]:h-[2.25rem] [&_thead]:bg-transparent [&_th]:text-[0.6875rem] [&_th]:font-semibold [&_th]:tracking-[0.05em] [&_th]:uppercase [&_th]:leading-normal [&_tbody_td]:text-ui [&_td]:leading-normal [&_td:first-child]:pl-4 [&_th:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:last-child]:pr-4"
      data-testid="abonnements-table"
    />
  );
}

function ListeTelephone({ lignes }: { readonly lignes: readonly AdminSubscriptionRow[] }) {
  const t = useTranslations('superAdmin.abonnements.agences');
  const fmt = useFormatteurs();
  const libelles = useLibelles();
  return (
    <ul className="-mx-4 border-y border-border bg-card" aria-label={t('caption')} data-testid="abonnements-telephone">
      {lignes.map((l) => (
        <li key={l.id}>
          <LigneDeListe
            chevron
            href={`/super-admin/agencies/${l.agency.id}`}
            className="min-h-16"
            titre={libelles.agence(l)}
            detail={`${libelles.plan(l)} · ${libelles.etat(l).toLocaleLowerCase(fmt.locale)}`}
            fin={<MontantDeLigne>{fmt.montantCourt(Number(l.monthly_amount), l.currency)}</MontantDeLigne>}
          />
        </li>
      ))}
    </ul>
  );
}
