'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ChevronRight, CircleCheckBig, SearchX } from 'lucide-react';

import { PageDeConsole } from '@/components/admin/super/briques';
import { KycDecisionPanel, ListeDesDossiersKyc } from '@/components/admin/super/kyc-queue';
import { ONGLETS_DE_PAGE } from '@/components/console/PageHeader';
import { Pagination } from '@/components/console/Pagination';
import { EchecDeLecture, EmptyState } from '@/components/feedback';
import { Skeleton } from '@/components/ui/skeleton';
import type { ApiError } from '@/lib/api';
import {
  cleDossierKyc,
  cleFileKyc,
  fetchDossierKyc,
  fetchFileKyc,
  ONGLETS_KYC,
  ongletDepuisUrl,
  type DossierKyc,
  type FileKycResponse,
  type OngletKyc,
} from '@/lib/queries/file-kyc';
import { lectureManquante, natureDeLErreur } from '@/lib/nature-de-l-erreur';
import { queueCountQueryOptions } from '@/lib/queries/super-admin-queues';
import { DUREE_URL_SIGNEE_KYC_MS, rafraichirAvantExpiration } from '@/lib/url-signee';
import { cn } from '@/lib/utils';

/** Les clés des libellés d'onglet (`superAdmin.pages.kyc.onglets.*`). */
const LIBELLE_DE_L_ONGLET: Record<OngletKyc, string> = {
  'a-instruire': 'onglets.aInstruire',
  expirent: 'onglets.expirent',
  'a-completer': 'onglets.aCompleter',
  decides: 'onglets.decides',
};

/**
 * TCK-3085 — la page KYC de la console : onglets de file dans l'URL (`?file=`), page (`?page=`) et dossier ouvert
 * (`?dossier=<id>`, cible de « Examiner le KYC » de la liste des agences et de la fiche).
 *
 * Au bureau (`xl`), la liste et le panneau côte à côte ; le premier dossier de la page est ouvert quand l'URL n'en
 * nomme aucun. Sous `xl`, la liste est l'écran de départ et `?dossier=` ouvre l'écran du dossier, à sa place.
 */
export function FileKyc() {
  const t = useTranslations('superAdmin.pages.kyc');
  const router = useRouter();
  const searchParams = useSearchParams();

  const onglet = ongletDepuisUrl(searchParams?.get('file'));
  const page = Number.parseInt(searchParams?.get('page') ?? '1', 10) || 1;
  const dossierId = Number.parseInt(searchParams?.get('dossier') ?? '', 10) || null;
  /*
   * Un dossier décidé ailleurs pendant la lecture est ÉPINGLÉ ici, dans son état relu : la file relue ne l'a plus, et
   * le panneau (monté par `key`) ne doit ni basculer sur le dossier suivant ni perdre l'avis.
   */
  const [ailleurs, setAilleurs] = useState<DossierKyc | null>(null);

  const signees = rafraichirAvantExpiration(DUREE_URL_SIGNEE_KYC_MS);
  const file = useQuery<FileKycResponse, ApiError>({
    queryKey: cleFileKyc(onglet, page),
    queryFn: () => fetchFileKyc(onglet, page),
    // TCK-1024 — les pièces portent un lien signé de 15 min : la file se relit avant qu'il n'expire.
    staleTime: 15_000,
    refetchInterval: signees.refetchInterval,
  });

  /*
   * Le compte « À instruire » est celui de la coque (`queueCountQueryOptions('kyc-pending')`) : la même entrée de cache
   * que l'accueil et la colonne, donc le même nombre aux trois endroits. Les autres onglets lisent `meta.counts`.
   */
  const aInstruire = useQuery<number, ApiError>(queueCountQueryOptions('kyc-pending'));

  const dossiers = file.data?.data ?? [];
  const comptes = file.data?.meta.counts;
  const dansLaPage = dossierId !== null ? dossiers.find((d) => d.id === dossierId) : undefined;

  // AC7 — un dossier nommé par l'URL hors de la page courante se lit par lui-même (`show`), une fois la file lue.
  const horsPage = useQuery({
    queryKey: cleDossierKyc(dossierId ?? 0),
    queryFn: () => fetchDossierKyc(dossierId as number),
    enabled: dossierId !== null && file.isSuccess && dansLaPage === undefined,
    staleTime: signees.staleTime,
    refetchInterval: signees.refetchInterval,
  });

  const epingle = ailleurs !== null && (dossierId === null || ailleurs.id === dossierId) ? ailleurs : null;
  const dossierChoisi = epingle ?? dansLaPage ?? (dossierId !== null ? (horsPage.data?.data ?? null) : null);
  // Un dossier nommé par l'URL ne retombe JAMAIS sur un autre : pendant sa lecture, un squelette ; introuvable, il le dit.
  const dossierAffiche = dossierId !== null ? dossierChoisi : (dossierChoisi ?? dossiers[0] ?? null);
  const dossierEnLecture = dossierId !== null && dossierChoisi === null && (file.isPending || horsPage.isPending);
  // P269.11 (TCK-3285) — seul un 404 dit « introuvable » ; toute autre erreur dit que le dossier n'a pas été lu.
  const dossierNonLu = dossierId !== null && dossierChoisi === null && lectureManquante(horsPage) && natureDeLErreur(horsPage.error) !== 'introuvable';
  const ecranDuDossier = dossierId !== null;

  const versUrl = (mutation: (p: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams?.toString() ?? '');
    mutation(next);
    const qs = next.toString();
    return qs ? `?${qs}` : '?';
  };
  const hrefDeLOnglet = (o: OngletKyc) => (o === 'a-instruire' ? '?' : `?file=${o}`);

  const ouvrir = (id: number) => {
    setAilleurs(null);
    router.push(versUrl((p) => p.set('dossier', String(id))), { scroll: false });
  };
  const fermer = () => {
    setAilleurs(null);
    router.replace(versUrl((p) => p.delete('dossier')), { scroll: false });
  };
  const changerDePage = (n: number) =>
    router.replace(
      versUrl((p) => {
        p.set('page', String(n));
        p.delete('dossier');
      }),
    );

  const compteDe = (o: OngletKyc): number | undefined =>
    o === 'a-instruire' ? aInstruire.data : o === 'expirent' ? comptes?.expiring_30 : o === 'a-completer' ? comptes?.pending : undefined;

  const onglets = (
    <nav
      aria-label={t('ongletsAria')}
      data-testid="kyc-onglets"
      {...ONGLETS_DE_PAGE}
      className="-mx-4 flex gap-5 overflow-x-auto border-b border-border px-4 [scrollbar-width:none] max-md:gap-2 max-md:border-b-0 max-md:bg-background md:mx-0 md:px-0 lg:gap-6"
    >
      {ONGLETS_KYC.map((o) => {
        const actif = o === onglet;
        const n = compteDe(o);
        return (
          <Link
            key={o}
            href={hrefDeLOnglet(o)}
            aria-current={actif ? 'page' : undefined}
            data-onglet={o}
            className={cn(
              'relative inline-flex h-11 flex-none items-center gap-1.5 rounded-sm text-onglet font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring lg:h-auto lg:pb-3',
              // Fidélité TCK-3085 (téléphone) : des puces de 36 px, pleines sur la file active, le compte en clair.
              'max-md:h-9 max-md:rounded-full max-md:border max-md:px-3.5 max-md:after:hidden',
              actif ? 'text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-primary' : 'text-muted-foreground hover:text-foreground',
              actif ? 'max-md:border-foreground max-md:bg-foreground max-md:text-background' : 'max-md:border-border max-md:bg-card max-md:text-foreground',
            )}
          >
            {t(LIBELLE_DE_L_ONGLET[o])}
            {n !== undefined ? (
              <span
                className={cn(
                  'inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1.5 text-[0.6875rem] font-semibold tabular-nums leading-none',
                  actif ? 'bg-primary text-primary-foreground' : 'bg-foreground/[0.07] text-encre-douce',
                  'max-md:h-auto max-md:min-w-0 max-md:bg-transparent max-md:px-0 max-md:text-onglet max-md:font-medium max-md:text-current',
                )}
                data-testid={`kyc-compte-${o}`}
              >
                {n}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );

  const expirent = comptes?.expiring_30 ?? 0;
  const etatVide = (
    <EmptyState
      icon={<CircleCheckBig className="size-8 text-success" aria-hidden="true" />}
      title={t(onglet === 'a-instruire' ? 'emptyTitle' : 'videOnglet')}
      description={onglet === 'a-instruire' ? t('emptyDescription') : undefined}
      action={
        onglet === 'a-instruire' && expirent > 0 ? (
          <Link href="?file=expirent" className="inline-flex h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">
            {t('expirentLien', { n: expirent })}
            <ChevronRight className="size-4 stroke-2" aria-hidden="true" />
          </Link>
        ) : undefined
      }
    />
  );

  return (
    <PageDeConsole
      title={t('title')}
      description={t('subtitle')}
      sousNavigation={onglets}
      // Sous `xl`, l'écran du dossier remplace l'en-tête de la page par le sien (« ← Keur Immo Mbour »).
      className={cn(ecranDuDossier && 'max-xl:[&>*:first-child]:hidden max-xl:space-y-0')}
      lecture={{
        chargement: file.isPending,
        erreur: file.error,
        donnee: file.data,
        onRetry: () => void file.refetch(),
        quoi: 'liste',
        vide: dossiers.length === 0 && dossierChoisi === null && !(dossierId !== null && horsPage.isPending) && !dossierNonLu,
        etatVide,
        lignesDeSquelette: 4,
        classeDeLigne: 'h-16',
      }}
    >
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[18rem_minmax(0,1fr)]">
        <div className={cn('min-w-0 space-y-4', ecranDuDossier && 'max-xl:hidden')}>
          {dossiers.length > 0 ? (
            <ListeDesDossiersKyc dossiers={dossiers} onglet={onglet} selectedId={dossierChoisi?.id ?? null} ouvertAuBureau={dossierAffiche?.id ?? null} onSelect={(d) => ouvrir(d.id)} />
          ) : (
            <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">{t('videOnglet')}</p>
          )}
          <Pagination page={file.data?.meta.current_page ?? page} lastPage={file.data?.meta.last_page ?? 1} onChange={changerDePage} />
        </div>
        <div className={cn('min-w-0', !ecranDuDossier && 'max-xl:hidden')}>
          {/*
            `key` — et pas un effet de remise à zéro : changer de dossier remonte le panneau et VIDE le motif saisi. Sans
            elle, un motif saisi pour un dossier partirait avec la décision d'un AUTRE (gardé par « changer de dossier
            vide le motif »).
          */}
          {dossierAffiche ? (
            <KycDecisionPanel
              key={dossierAffiche.id}
              dossier={dossierAffiche}
              onDone={fermer}
              // Le retour (et, au téléphone, l'en-tête « ← <agence> » déclaré à la coque) n'existe que sur l'écran du
              // dossier : sans `?dossier=`, le panneau du premier dossier est monté pour le bureau, caché sous `xl`, et
              // ne doit pas remplacer la barre « KYC » de la liste (clôture finale du 2026-12-04, a-0 téléphone).
              onRetour={ecranDuDossier ? fermer : undefined}
              repli={`/super-admin/kyc${versUrl((p) => p.delete('dossier'))}`}
              decideAilleurs={epingle !== null}
              onDecideAilleurs={setAilleurs}
            />
          ) : dossierEnLecture ? (
            <Skeleton className="h-[35rem] rounded-xl" data-testid="kyc-dossier-en-lecture" aria-hidden="true" />
          ) : dossierNonLu ? (
            <EchecDeLecture lectures={[horsPage]} />
          ) : dossierId !== null ? (
            <EmptyState icon={<SearchX className="size-8" aria-hidden="true" />} title={t('introuvable')}
              data-testid="kyc-dossier-introuvable"
              action={
                <button type="button" onClick={fermer} className="inline-flex h-11 items-center text-sm font-medium text-primary hover:underline">
                  {t('retourALaFile')}
                </button>
              }
            />
          ) : (
            <KycDecisionPanel key="aucun" dossier={null} onDone={fermer} />
          )}
        </div>
      </div>
    </PageDeConsole>
  );
}
