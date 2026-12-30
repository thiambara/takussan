'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ChevronRight, CircleAlert, Download, Loader2, Plus, Scale, X } from 'lucide-react';

import { Geste, PageDeConsole } from '@/components/admin/super/briques';
import { useQui } from '@/components/admin/super/utilisateurs/useQui';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Pagination } from '@/components/console/Pagination';
import { StatusBadge } from '@/components/console/StatusBadge';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { pageDeLUrl, requeteAvec, useVueDansLUrl, valeurBornee } from '@/hooks/useVueDansLUrl';
import type { ApiError } from '@/lib/api';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import {
  exportPrivacyRequests,
  fetchPrivacyRequests,
  privacyRequestKeys,
  type PrivacyRequestFilters,
} from '@/lib/queries/privacy-requests';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import { cn } from '@/lib/utils';
import {
  PRIVACY_REQUEST_STATUSES,
  PRIVACY_REQUEST_TYPES,
  type PrivacyRequest,
  type PrivacyRequestsResponse,
} from '@/types/privacy-request';

import { CLASSE_DU_TON, ECHEANCE_PROCHE_JOURS, STATUTS_OUVERTS, tonDEcheance } from './droits/echeance';
import { PanneauDeDemande, phraseDEcheance, tailleLisible, TON_DU_STATUT } from './droits/PanneauDeDemande';

/**
 * TCK-1198 (P104.03) — le formulaire de création porte le seul `DatePicker` de l'écran, donc
 * react-day-picker et date-fns : il se charge à l'ouverture de son dialogue, où il était déjà
 * monté seulement (`creating`). Garde :
 * `src/app/__tests__/graphe-client-de-la-console.test.ts`.
 */
const CreatePrivacyRequestForm = dynamic(() =>
  import('./CreatePrivacyRequestForm').then((m) => m.CreatePrivacyRequestForm),
);

const PER_PAGE = 25;
const VUES = ['ouvertes', 'retard', 'repondues', 'toutes'] as const;
type Vue = (typeof VUES)[number];
const TOUS = '__tous__';
const JOUR_MOIS = { day: 'numeric', month: 'short' } as const;

/**
 * TCK-601 (G) puis TCK-3089 (audit 09 § 8, chantier G ; décision 6a) — **« Demandes de droits » : une file à
 * échéance**. Une demande n'atteint jamais son échéance légale sans qu'on l'ait vue venir :
 *
 *  · la file se lit par **jours restants** (`days_left` de l'API, LA règle d'échéance) — « dans 4 j » ocre sous
 *    7 jours, « en retard de 2 j » rouge —, triée de la plus proche à la plus lointaine ;
 *  · un bandeau des urgences (`meta.counts`) mène à « Voir les urgentes » (`?echeance=7`, `filter[due_within]=7`), la
 *    même liste que la file « À traiter » de l'accueil et la pastille de la colonne (`PrivacyRequestsQueue`) ;
 *  · onglets Ouvertes · En retard · Répondues · Toutes, et le type ; le statut se choisit dans « Toutes » ;
 *  · une ligne ouvre le **panneau de traitement par type** ({@link PanneauDeDemande}).
 *
 * Page `super_admin` : la garde serveur rend « Réservé » à tout autre niveau avant toute lecture ; les gestes
 * (enregistrer, exporter le registre) passent en plus par `<Geste>`. Au téléphone : la file en lignes, sans saisie.
 */
export function PrivacyRequestsConsole() {
  const t = useTranslations('superAdmin.privacyRequests');
  const tPage = useTranslations('superAdmin.pages.privacyRequests');
  const fmt = useFormatteurs();
  const qui = useQui();
  const messageErreur = useMessageErreurApi();
  const toast = useToast();
  const garde = useGardeDoubleFacteur();
  const { params, remplacer } = useVueDansLUrl();
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  const large = useMatchesMedia('(width >= 80rem)');

  const urgentes = params.get('echeance') === String(ECHEANCE_PROCHE_JOURS);
  const vue: Vue = urgentes ? 'ouvertes' : (valeurBornee(params, 'vue', VUES) ?? 'ouvertes');
  const type = valeurBornee(params, 'type', PRIVACY_REQUEST_TYPES);
  const statut = vue === 'toutes' ? valeurBornee(params, 'statut', PRIVACY_REQUEST_STATUSES) : null;
  const page = pageDeLUrl(params);

  const filters: PrivacyRequestFilters = {
    status: vue === 'ouvertes' ? STATUTS_OUVERTS : vue === 'repondues' ? 'answered' : (statut ?? undefined),
    overdue: vue === 'retard' || undefined,
    dueWithin: urgentes ? ECHEANCE_PROCHE_JOURS : undefined,
    type: type ?? undefined,
    page,
    perPage: PER_PAGE,
  };

  const lecture = useQuery<PrivacyRequestsResponse, ApiError>({
    queryKey: privacyRequestKeys.list(filters),
    queryFn: () => fetchPrivacyRequests(filters),
    staleTime: 10_000,
  });
  const meta = lecture.data?.meta;
  const comptes = meta?.counts;
  const lignes = lecture.data?.data ?? [];

  // La demande ouverte au panneau : la ligne de la page si elle y est, sinon la dernière que l'API a rendue (elle
  // peut quitter l'onglet après « Marquer répondue » sans que le panneau se ferme).
  const [retenue, setRetenue] = useState<PrivacyRequest | null>(null);
  const ouverte = retenue ? (lignes.find((l) => l.id === retenue.id) ?? retenue) : null;
  const etroite = ouverte !== null && large;

  const [creating, setCreating] = useState(false);

  const exportMutation = useMutation<{ blob: Blob; fileName: string }, ApiError>({
    mutationFn: () => avecGardeDoubleFacteur(() => exportPrivacyRequests(), garde),
    onSuccess: ({ blob, fileName }) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },
    onError: (err) => {
      toast.add({ title: t('export.error'), description: messageErreur(err), type: 'error' });
    },
  });

  // Au téléphone, aucune écriture n'est RENDUE (ni enregistrer, ni exporter, ni panneau).
  const actions = telephone ? undefined : (
    <Geste geste={GESTE_SUPER_ADMIN}>
      <Button type="button" variant="outline" size="sm" disabled={exportMutation.isPending} onClick={() => exportMutation.mutate()}>
        {exportMutation.isPending ? <Loader2 className="size-4 animate-spin stroke-2" aria-hidden="true" /> : <Download className="size-3.5 stroke-2" aria-hidden="true" />}
        {t('export.label')}
      </Button>
      <Button type="button" size="sm" onClick={() => setCreating(true)}>
        <Plus className="size-3.5 stroke-2" aria-hidden="true" />
        {t('create.open')}
      </Button>
    </Geste>
  );

  // Les vues du registre, en jetons au-dessus de la table (maquette `console-f09-droits` a) : chacune une URL.
  const jetons = (
    <nav aria-label={t('onglets.aria')} data-testid="droits-onglets" className="flex flex-wrap items-center gap-2">
      {(
        [
          ['ouvertes', t('onglets.ouvertes'), comptes?.open],
          ['retard', t('onglets.retard'), comptes?.overdue],
          ['repondues', t('onglets.repondues'), undefined],
          ['toutes', t('onglets.toutes'), undefined],
        ] as const
      ).map(([id, libelle, compte]) => {
        const actif = id === vue && !urgentes;
        return (
          <Link
            key={id}
            href={requeteAvec(params, { vue: id === 'ouvertes' ? null : id, echeance: null, statut: null, page: null })}
            aria-current={actif ? 'page' : undefined}
            data-onglet={id}
            className={cn(
              // Clôture finale (2026-12-04) — les jetons de la petite puce (ADR-0142, « La coque gelée ») : 30 px, 13 px, interligne 1,5.
              'inline-flex h-puce-petite flex-none items-center rounded-full border px-3 text-ui leading-puce-petite font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring',
              actif ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-foreground hover:bg-muted',
            )}
          >
            {libelle}
            {compte ? <span data-testid={`droits-compte-${id}`} className="tabular-nums">{`\u00a0·\u00a0${fmt.nombre(compte)}`}</span> : null}
          </Link>
        );
      })}
    </nav>
  );

  const proches = comptes ? Math.max(0, comptes.urgent_7 - comptes.overdue) : 0;
  // Clôture finale (2026-12-04, maquette `console-f09-droits` a-0) — sous le compte, QUI est en retard ou proche :
  // « Rectification de Coumba Diouf, échue depuis 2 jours ; effacement d'Aminata Ba, échéance le 27 nov. ». Lu des
  // lignes de la page (triées par échéance), jamais d'une requête de plus.
  const elision = (nom: string) => (/^[aeiouàâäéèêëîïôöûü]/i.test(nom) ? 'oui' : 'non');
  const lignesUrgentes = (lecture.data?.data ?? []).filter(
    (d) => STATUTS_OUVERTS.includes(d.status) && d.days_left !== null && d.days_left !== undefined && d.days_left <= ECHEANCE_PROCHE_JOURS,
  );
  // Seulement quand la page les porte TOUTES (filtre de type, « Répondues », page 2 : le compte ne serait pas nommé en entier).
  const detailDesUrgences = (comptes && lignesUrgentes.length === comptes.urgent_7 ? lignesUrgentes : [])
    .map((d, i) => {
      const type = t(`type.${d.type}`);
      const valeurs = { type: i === 0 ? type : type.toLocaleLowerCase(), nom: d.requester_name, elision: elision(d.requester_name) };
      return (d.days_left ?? 0) < 0
        ? t('urgences.detailRetard', { ...valeurs, jours: -(d.days_left ?? 0) })
        : t('urgences.detailProche', { ...valeurs, date: fmt.date(d.due_at, JOUR_MOIS) });
    })
    .join(' ; ');
  const bandeau = comptes && comptes.urgent_7 > 0 ? (
    <div
      role="status"
      data-testid="droits-urgences"
      className={cn('flex flex-wrap gap-x-4 gap-y-2 rounded-xl border border-destructive/30 bg-destructive/4 px-4 py-3 text-sm', detailDesUrgences ? 'items-center md:items-start' : 'items-center')}
    >
      <CircleAlert className={cn('size-4 flex-none text-destructive stroke-2', detailDesUrgences && 'md:mt-0.5')} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">
          {[
            comptes.overdue > 0 ? t('urgences.retard', { n: comptes.overdue }) : null,
            proches > 0 ? t('urgences.proches', { n: proches, jours: ECHEANCE_PROCHE_JOURS }) : null,
          ].filter(Boolean).join(' · ')}
        </span>
        {detailDesUrgences ? (
          <span className="block text-ui text-encre-douce max-md:hidden" data-testid="droits-urgences-detail">
            {detailDesUrgences}
          </span>
        ) : null}
      </span>
      {!urgentes && !telephone ? (
        <Link href={requeteAvec(params, { echeance: String(ECHEANCE_PROCHE_JOURS), vue: null, statut: null, page: null })} className="text-ui leading-normal font-medium text-primary underline-offset-4 hover:underline">
          {t('urgences.voir')}
        </Link>
      ) : null}
    </div>
  ) : null;

  const typeOptions = [{ value: TOUS, label: t('filters.anyType') }, ...PRIVACY_REQUEST_TYPES.map((v) => ({ value: v, label: t(`type.${v}`) }))];
  const statutOptions = [{ value: TOUS, label: t('filters.anyStatus') }, ...PRIVACY_REQUEST_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))];

  const barre = telephone ? null : (
    <div className="flex flex-wrap items-center gap-2" data-testid="droits-filtres">
      {jetons}
      {urgentes ? (
        <span className="inline-flex h-8 items-center gap-1 rounded-full border border-primary/40 bg-primary/[0.06] pr-1 pl-3 text-sm font-medium text-primary">
          {t('filters.urgentes', { jours: ECHEANCE_PROCHE_JOURS })}
          <Link
            href={requeteAvec(params, { echeance: null, page: null })}
            aria-label={t('filters.retirerUrgentes')}
            className="inline-flex size-6 items-center justify-center rounded-full hover:bg-primary/10"
          >
            <X className="size-3.5 stroke-2" aria-hidden="true" />
          </Link>
        </span>
      ) : null}
      <Select value={type ?? TOUS} onValueChange={(v) => remplacer({ type: !v || v === TOUS ? null : v, page: null })} items={typeOptions}>
        <SelectTrigger className="w-44 max-md:data-[size=default]:h-8" aria-label={t('filters.typeAria')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {typeOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
      {vue === 'toutes' ? (
        <Select value={statut ?? TOUS} onValueChange={(v) => remplacer({ statut: !v || v === TOUS ? null : v, page: null })} items={statutOptions}>
          <SelectTrigger className="w-44 max-md:data-[size=default]:h-8" aria-label={t('filters.statusAria')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {statutOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      ) : null}
      <span className="ml-auto text-detail text-muted-foreground">{t('tri')}</span>
    </div>
  );

  const echeance = (d: PrivacyRequest) => {
    const ton = tonDEcheance(d);
    if (ton === 'close') {
      return <span className="text-muted-foreground">—</span>;
    }
    return (
      <span className="flex flex-col">
        <span className={cn('font-semibold tabular-nums', CLASSE_DU_TON[ton])} data-ton={ton}>{phraseDEcheance(t, d.days_left ?? 0)}</span>
        <span className="text-detail tabular-nums text-muted-foreground">{fmt.date(d.due_at, JOUR_MOIS)}</span>
      </span>
    );
  };

  const ouvrir = (d: PrivacyRequest) => setRetenue(d);

  const colonnes: DataTableColumn<PrivacyRequest>[] = [
    { id: 'due', header: t('columns.due'), className: cn('whitespace-nowrap', etroite ? 'w-[30%]' : 'w-[13%]'), cell: (d) => echeance(d) },
    { id: 'type', header: t('columns.type'), className: cn('font-semibold text-foreground', etroite ? 'w-[30%]' : 'w-[13%]'), cell: (d) => t(`type.${d.type}`) },
    {
      id: 'requester',
      header: t('columns.requester'),
      className: etroite ? 'w-[40%]' : 'w-[23%]',
      cell: (d) => (
        <span className="block min-w-0">
          <button
            type="button"
            className="text-left font-medium text-primary underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
            onClick={(e) => { e.stopPropagation(); ouvrir(d); }}
            aria-label={t('ouvrirAria', { type: t(`type.${d.type}`), nom: d.requester_name })}
          >
            {d.requester_name}
          </button>
          {etroite ? null : (
            <span className="block truncate text-detail text-muted-foreground">
              {[d.requester_contact, d.user ? qui(d.user.who, 'liste') : null].filter(Boolean).join(' · ')}
            </span>
          )}
        </span>
      ),
    },
    ...(etroite
      ? []
      : ([
          {
            id: 'received',
            header: t('columns.received'),
            className: 'w-[17%] max-w-0 text-muted-foreground',
            cell: (d) => (
              <span className="block truncate">
                <span className="tabular-nums">{fmt.date(d.received_at, JOUR_MOIS)}</span> · {t(`channel.${d.channel}`)}
              </span>
            ),
          },
          {
            id: 'status',
            header: t('columns.status'),
            className: 'w-[16%]',
            cell: (d) => (
              <StatusBadge
                tone={TON_DU_STATUT[d.status]}
                label={d.status === 'answered' && d.answered_at ? t('echeance.reponduLe', { date: fmt.date(d.answered_at, JOUR_MOIS) }) : t(`status.${d.status}`)}
                className="whitespace-nowrap"
              />
            ),
          },
          {
            id: 'proof',
            header: t('columns.proof'),
            className: 'w-[13%] text-muted-foreground',
            cell: (d) => (d.proof ? (
              <span className="block min-w-0 truncate text-foreground">
                {d.proof.file_name}
                <span className="sr-only"> · {tailleLisible(d.proof.size, fmt)}</span>
              </span>
            ) : '—'),
          },
          {
            id: 'ouvrir',
            header: t('columns.actions'),
            headerSrOnly: true,
            align: 'end',
            className: 'w-[5%]',
            cell: () => <ChevronRight className="ml-auto size-4 text-muted-foreground stroke-2" aria-hidden="true" />,
          },
        ] satisfies DataTableColumn<PrivacyRequest>[])),
  ];

  const filtresPoses = type !== null || statut !== null || urgentes;
  const vide = (
    <EmptyState
      icon={<Scale className="size-8" aria-hidden="true" />}
      title={filtresPoses ? t('emptyFiltered_title') : t(`vide.${vue}`)}
      description={filtresPoses ? t('emptyFiltered_description') : t('empty_description')}
    />
  );

  const entete = {
    title: tPage('title'),
    description: meta?.deadline_days ? tPage('subtitle', { jours: meta.deadline_days }) : tPage('subtitleSansDelai'),
    actions,
  };

  return (
    <>
    <PageDeConsole
      {...entete}
      lecture={{
        chargement: lecture.isPending,
        erreur: lecture.error,
        donnee: lecture.data,
        onRetry: () => void lecture.refetch(),
        vide: lignes.length === 0,
        etatVide: (
          <div className="space-y-4">
            {bandeau}
            {barre}
            {vide}
          </div>
        ),
        quoi: 'liste',
      }}
    >
      <div className={cn('space-y-4', etroite && 'mr-[calc(30rem-1.5rem)]')} data-testid="droits-file">
        {bandeau}
        {barre}
        {telephone ? (
          <div className="-mx-4 border-y border-border bg-card" data-testid="droits-telephone">
            <p className="px-4 pt-3 pb-1 text-detail font-semibold tracking-[0.06em] text-muted-foreground uppercase">{t('tri')}</p>
            <ul>
              {lignes.map((d) => {
                const ton = tonDEcheance(d);
                return (
                  <li key={d.id} className={cn('flex min-h-16 flex-col justify-center border-t border-border px-4 py-2', ton === 'close' && 'opacity-60')}>
                    <span className="truncate text-[0.9375rem] font-semibold">{t('ligne', { type: t(`type.${d.type}`), nom: d.requester_name })}</span>
                    <span className="mt-0.5 truncate text-sm">
                      {ton === 'close' ? (
                        <span className="text-muted-foreground">
                          {d.status === 'answered' && d.answered_at ? t('echeance.reponduLe', { date: fmt.date(d.answered_at, JOUR_MOIS) }) : t(`status.${d.status}`)}
                        </span>
                      ) : (
                        <span className={cn('font-semibold', CLASSE_DU_TON[ton])}>{phraseDEcheance(t, d.days_left ?? 0)}</span>
                      )}
                      <span className="text-muted-foreground"> · {t('recueLe', { date: fmt.date(d.received_at, JOUR_MOIS) })}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <DataTable
            caption={t('tableCaption')}
            columns={colonnes}
            rows={lignes}
            rowKey={(d) => d.id}
            rowProps={(d) => ({
              'data-testid': `privacy-request-${d.id}`,
              'data-active': ouverte?.id === d.id || undefined,
              onClick: () => ouvrir(d),
              className: cn('cursor-pointer', ouverte?.id === d.id && 'bg-primary/[0.05]', tonDEcheance(d) === 'close' && 'text-muted-foreground'),
            })}
          />
        )}
        {meta && meta.last_page > 1 ? <Pagination page={meta.current_page} lastPage={meta.last_page} onChange={(p) => remplacer({ page: p })} /> : null}
      </div>
    </PageDeConsole>

      {telephone ? null : <PanneauDeDemande demande={ouverte} onFermer={() => setRetenue(null)} onMiseAJour={setRetenue} />}
      <Dialog open={creating} onOpenChange={setCreating}>
        {creating ? <CreatePrivacyRequestForm onDone={() => setCreating(false)} deadlineDays={meta?.deadline_days ?? null} /> : null}
      </Dialog>
    </>
  );
}
