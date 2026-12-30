'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Archive, ArrowRight, Inbox, Pause, Pin, PinOff, Play, SlidersHorizontal } from 'lucide-react';

import { EtatDeLecture } from '@/components/admin/super/briques';
import { Geste } from '@/components/admin/super/briques/Geste';
import { StatusBadge } from '@/components/console';
import { Pagination } from '@/components/console/Pagination';
import { EmptyState, ErrorState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import type { ApiError } from '@/lib/api';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import {
  fetchRadarTarget,
  fetchRadarTargetListings,
  radarKeys,
  retireRadarTarget,
  updateRadarTarget,
} from '@/lib/queries/radar';
import type { PaginatedResponse } from '@/types/api';
import type { RadarTarget, RadarTargetChanges, RadarTargetFunnel, RadarTargetListingRow, RadarTargetResponse } from '@/types/radar';
import { hrefDesAnnonces } from '../annonces/vue';
import { useSourcesDeLaCollecte } from '../collecte/lectures';
import { PageDeLaCollecte } from '../collecte/TeteDeLaCollecte';
import { sitesQuiLisent } from './RadarCibles';
import { CarteAnnonceTrouvee } from './CarteAnnonceTrouvee';
import { morceauxDuResume, SEPARATEUR_DU_RESUME } from './criteres';
import { CHEMIN_DES_REVISIONS } from './EncartDemande';
import { PanneauCible } from './PanneauCible';
import { TON_DE_LA_CIBLE } from './tons';
import { useMessageRefusCible } from './useMessageRefusCible';

const PAR_PAGE = 24;

/**
 * TCK-2470 — ce que l'IA peut faire d'une cible tirée de la demande : la régler, la fusionner, la retirer, tant qu'elle
 * n'est ni épinglée ni en pause ; et le chemin vers l'historique de ses révisions.
 */
function NoteDeLaDemande({ cible }: { readonly cible: RadarTarget }) {
  const t = useTranslations('superAdmin.pages.radar.targets.fromDemand');
  const protegee = cible.pinned || cible.status === 'paused';
  return (
    <p className="max-w-prose text-sm text-pretty text-muted-foreground" data-testid="radar-cible-demande">
      {protegee ? t('protected') : t('active')}{' '}
      <Link
        href={CHEMIN_DES_REVISIONS}
        className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {t('seeRevisions')}
      </Link>
    </p>
  );
}

function Chiffre({ libelle, valeur, testId }: { readonly libelle: string; readonly valeur: string; readonly testId?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-detail text-muted-foreground">{libelle}</dt>
      <dd className="text-sm font-medium text-foreground tabular-nums" data-testid={testId}>{valeur}</dd>
    </div>
  );
}

const MARCHES = ['found', 'reviewed', 'contacted', 'published'] as const;

/** TCK-3067 — l'entonnoir de la cible en grand : Trouvées → Relues → Contactées → Publiées (`include=funnel`). */
function EntonnoirDeLaCible({ entonnoir }: { readonly entonnoir: RadarTargetFunnel }) {
  const t = useTranslations('superAdmin.pages.radar.collecte.targets.funnel');
  const fmt = useFormatteurs();
  return (
    <dl className="grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-card lg:grid-cols-4" data-testid="radar-cible-entonnoir">
      {MARCHES.map((cle, i) => (
        <div key={cle} className={`flex items-center gap-3 px-4 py-3 ${i % 2 === 1 ? 'border-l border-border' : ''} ${i >= 2 ? 'max-lg:border-t' : ''} ${i > 0 ? 'lg:border-l' : ''}`}>
          <div>
            <dt className="text-detail text-muted-foreground">{t(cle)}</dt>
            <dd className="font-display text-[1.375rem] leading-tight font-semibold tabular-nums" data-testid={`radar-cible-entonnoir-${cle}`}>
              {fmt.nombre(entonnoir[cle])}
            </dd>
          </div>
          {i < MARCHES.length - 1 ? <ArrowRight className="ml-auto size-4 text-muted-foreground max-lg:hidden" aria-hidden="true" /> : null}
        </div>
      ))}
    </dl>
  );
}

interface GestesProps {
  readonly cible: RadarTarget;
}

/**
 * Les gestes d'écriture (`platform.radar.publish`) : régler, mettre en pause ou reprendre, épingler une cible de la
 * demande, retirer. Une cible retirée n'en porte aucun.
 */
function GestesDeLaCible({ cible }: GestesProps) {
  const t = useTranslations('superAdmin.pages.radar.targets');
  const queryClient = useQueryClient();
  const messageRefus = useMessageRefusCible();
  const [reglage, setReglage] = useState(false);
  const [retrait, setRetrait] = useState(false);

  const poser = (reponse: RadarTargetResponse) => {
    queryClient.setQueryData(radarKeys.target(cible.id), reponse);
    void queryClient.invalidateQueries({ queryKey: radarKeys.targetLists() });
  };
  const modifier = useMutation<RadarTargetResponse, ApiError, RadarTargetChanges>({
    mutationFn: (changes) => updateRadarTarget(cible.id, changes),
    onSuccess: poser,
  });
  const retirer = useMutation<RadarTargetResponse, ApiError, void>({
    mutationFn: () => retireRadarTarget(cible.id),
    onSuccess: (reponse) => {
      poser(reponse);
      setRetrait(false);
    },
  });
  const occupe = modifier.isPending || retirer.isPending;
  const erreur = modifier.error ?? (retrait ? null : retirer.error);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2" data-testid="radar-cible-gestes">
        <Button type="button" variant="outline" size="sm" onClick={() => setReglage(true)} disabled={occupe} data-testid="radar-cible-regler">
          <SlidersHorizontal className="size-3.5" aria-hidden="true" />
          {t('actions.edit')}
        </Button>
        {cible.status === 'active' ? (
          <Button type="button" variant="outline" size="sm" disabled={occupe} onClick={() => modifier.mutate({ status: 'paused' })} data-testid="radar-cible-pause">
            <Pause className="size-4" aria-hidden="true" />
            {t('actions.pause')}
          </Button>
        ) : (
          <Button type="button" variant="outline" size="sm" disabled={occupe} onClick={() => modifier.mutate({ status: 'active' })} data-testid="radar-cible-reprendre">
            <Play className="size-4" aria-hidden="true" />
            {t('actions.resume')}
          </Button>
        )}
        {cible.origin === 'demand' ? (
          <Button type="button" variant="outline" size="sm" disabled={occupe} onClick={() => modifier.mutate({ pinned: !cible.pinned })} data-testid="radar-cible-epingler">
            {cible.pinned ? <PinOff className="size-4" aria-hidden="true" /> : <Pin className="size-4" aria-hidden="true" />}
            {cible.pinned ? t('actions.unpin') : t('actions.pin')}
          </Button>
        ) : null}
        <Button type="button" variant="ghost" size="sm" className="text-destructive" disabled={occupe} onClick={() => setRetrait(true)} data-testid="radar-cible-retirer">
          <Archive className="size-4" aria-hidden="true" />
          {t('actions.retire')}
        </Button>
      </div>
      {erreur ? <ErrorState message={messageRefus(erreur)} /> : null}

      <PanneauCible open={reglage} onOpenChange={setReglage} cible={cible} />

      <Dialog open={retrait} onOpenChange={(ouvert) => { if (!ouvert && !retirer.isPending) setRetrait(false); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('retire.title', { name: cible.name })}</DialogTitle>
            <DialogDescription>{t('retire.body')}</DialogDescription>
          </DialogHeader>
          {retirer.error ? <ErrorState message={messageRefus(retirer.error)} /> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRetrait(false)} disabled={retirer.isPending}>
              {t('retire.cancel')}
            </Button>
            <Button type="button" variant="destructive" onClick={() => retirer.mutate()} disabled={retirer.isPending} data-testid="radar-cible-retirer-confirmer">
              {t('retire.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * TCK-2469 (ADR-0087 §5) — la page d'une cible : ses critères en clair, ce qu'elle a rapporté, et ses annonces en cartes
 * compactes, paginées, chacune menant à sa fiche. Lecture `platform.radar.operate` ; les gestes, `platform.radar.publish`.
 *
 * TCK-2470 — une cible tirée de la demande porte, sous ses gestes, ce que l'IA peut en faire et le chemin vers l'historique
 * des révisions ({@link NoteDeLaDemande}). Le réglage de la demande, lui, est global : il vit sur la liste des cibles
 * (`EncartDemande`).
 */
export function RadarCibleFiche({ id }: { readonly id: number }) {
  const t = useTranslations('superAdmin.pages.radar.targets');
  const tC = useTranslations('superAdmin.pages.radar.collecte.targets');
  const tTypes = useTranslations('property.types');
  const tSites = useTranslations('superAdmin.pages.radar.sites');
  const tNav = useTranslations('nav.superAdmin.items');
  const tCommon = useTranslations('common');
  const messageErreur = useMessageErreurApi();
  const fmt = useFormatteurs();
  const [page, setPage] = useState(1);
  const sources = useSourcesDeLaCollecte();

  const fiche = useQuery<RadarTargetResponse, ApiError>({
    queryKey: radarKeys.target(id),
    queryFn: () => fetchRadarTarget(id),
    staleTime: 10_000,
  });
  const annonces = useQuery<PaginatedResponse<RadarTargetListingRow>, ApiError>({
    queryKey: radarKeys.targetListings(id, page),
    queryFn: () => fetchRadarTargetListings(id, page, PAR_PAGE),
    staleTime: 10_000,
  });

  // « ← Collecte · Cibles » : le chemin vers l'onglet d'où la fiche vient.
  const fil = {
    label: t('back'),
    etapes: [
      { label: tNav('radarCollecte'), href: '/super-admin/radar/collecte' },
      { label: tNav('radarTargets'), href: '/super-admin/radar/targets' },
    ],
  };

  const cible = fiche.data?.data;
  const resume = cible ? morceauxDuResume(cible.criteria, { t, tTypes, tSites, fmt }) : [];
  const lecteurs = cible && sources.data ? sitesQuiLisent(cible, sources.data.data) : null;
  const origine = cible
    ? [
        t(`origin.${cible.origin}`),
        tC('createdOn', { date: fmt.jourMois(cible.created_at) }),
        lecteurs === null ? null : lecteurs.length === 0 ? tC('readByNone') : tC('readByOn', { sites: lecteurs.map((s) => tSites(s.site)).join(', ') }),
        cible.pinned ? tC('pinnedNote') : null,
      ].filter((m): m is string => m !== null)
    : [];

  return (
    <PageDeLaCollecte
      onglet="targets"
      fil={fil}
      titre={cible ? (
        <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
          {cible.name}
          <StatusBadge tone={TON_DE_LA_CIBLE[cible.status]} label={t(`status.${cible.status}`)} data-testid="radar-cible-statut" />
          {cible.pinned ? (
            <StatusBadge tone="neutral" icon={<Pin className="size-3" aria-hidden="true" />} label={t('pinned')} data-testid="radar-cible-badge-epinglee" />
          ) : null}
        </span>
      ) : t('title')}
      description={cible ? (
        <>
          <span className="block text-encre-douce" data-testid="radar-cible-resume">{resume.join(SEPARATEUR_DU_RESUME) || VALEUR_ABSENTE}</span>
          <span className="mt-0.5 block text-ui" data-testid="radar-cible-origine">{origine.join(' · ')}</span>
        </>
      ) : null}
      actions={cible && cible.status !== 'retired' ? (
        <Geste geste="platform.radar.publish">
          <GestesDeLaCible cible={cible} />
        </Geste>
      ) : undefined}
      lecture={{
        chargement: fiche.isPending,
        // Un 404 se dit par son libellé (« Cette cible n'existe pas. »), sous la tête : pas une panne.
        erreur: fiche.error?.status === 404 ? null : fiche.error,
        donnee: fiche.data,
        onRetry: () => void fiche.refetch(),
        lignesDeSquelette: 3,
        classeDeLigne: 'h-24',
      }}
    >
      {cible ? (
        <div className="space-y-6">
          {cible.status === 'retired' ? (
            <p className="text-sm text-muted-foreground" data-testid="radar-cible-retiree">{t('retiredNote')}</p>
          ) : null}
          {cible.origin === 'demand' && cible.status !== 'retired' ? <NoteDeLaDemande cible={cible} /> : null}

          {cible.funnel ? <EntonnoirDeLaCible entonnoir={cible.funnel} /> : null}

          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            <Chiffre libelle={t('stats.matches')} valeur={fmt.nombre(cible.matches_count)} testId="radar-cible-trouvees" />
            <Chiffre libelle={t('stats.lastMatch')} valeur={cible.last_matched_at ? fmt.dateTime(cible.last_matched_at) : VALEUR_ABSENTE} />
            <Chiffre libelle={t('stats.created')} valeur={fmt.date(cible.created_at)} />
            {cible.origin === 'demand' ? (
              <Chiffre libelle={t('stats.demand')} valeur={cible.demand_count === null ? VALEUR_ABSENTE : fmt.nombre(cible.demand_count)} />
            ) : null}
          </dl>

          <section aria-labelledby="radar-cible-annonces" className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="radar-cible-annonces" className="flex-1 text-detail font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                {t('listings.heading')}
              </h2>
              {cible.matches_count > 0 ? (
                <Link
                  href={hrefDesAnnonces({ filtre: 'all', cible: cible.id })}
                  className="rounded-sm text-ui font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  data-testid="radar-cible-voir-annonces"
                >
                  {tC('seeAll', { count: cible.matches_count })} ›
                </Link>
              ) : null}
            </div>
            <EtatDeLecture
              chargement={annonces.isPending}
              erreur={annonces.error}
              donnee={annonces.data}
              onRetry={() => void annonces.refetch()}
              quoi="liste"
              vide={annonces.isSuccess && annonces.data.data.length === 0}
              lignesDeSquelette={3}
              classeDeLigne="h-24"
              etatVide={(
                <EmptyState
                  icon={<Inbox className="size-8" aria-hidden="true" />}
                  title={t('listings.empty.title')}
                  description={cible.status === 'active' ? t('listings.empty.description') : t('listings.empty.descriptionInactive')}
                />
              )}
            >
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label={t('listings.heading')}>
                {(annonces.data?.data ?? []).map((annonce) => <CarteAnnonceTrouvee key={annonce.id} annonce={annonce} />)}
              </ul>
            </EtatDeLecture>
            {annonces.data && annonces.data.meta.last_page > 1 ? (
              <Pagination page={annonces.data.meta.current_page} lastPage={annonces.data.meta.last_page} onChange={setPage} />
            ) : null}
          </section>
        </div>
      ) : (
        fiche.error?.status === 404 ? (
          <ErrorState message={t('notFound')} />
        ) : (
          <ErrorState message={messageErreur(fiche.error, t('loadError'))} onRetry={() => void fiche.refetch()} retryLabel={tCommon('actions.retry')} />
        )
      )}
    </PageDeLaCollecte>
  );
}
