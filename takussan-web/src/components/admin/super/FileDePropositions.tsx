'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Check, Inbox, MapPin, Package } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { ConfirmActionDialog } from '@/components/admin/super/ConfirmActionDialog';
import { EtatDeLecture, Geste } from '@/components/admin/super/briques';
import { PageDesReferentiels } from '@/components/admin/super/referentiels/PageDesReferentiels';
import { StatusBadge } from '@/components/console/StatusBadge';
import { Pagination } from '@/components/console/Pagination';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Combobox, type OptionDeListe } from '@/components/ui/combobox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { PuceDeFiltre } from '@/components/ui/puce-de-filtre';
import { Skeleton } from '@/components/ui/skeleton';
import { codeMetierDe } from '@/lib/api';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { CLE_ACCUEIL_CONSOLE } from '@/lib/queries/accueil-console-cles';
import {
  cleDeProposition,
  lienDeLaSource,
  lireLaFile,
  referentielsKeys,
  type GenreDeLaFile,
  type GenreDeProposition,
  type PropositionDeLaFile,
} from '@/lib/queries/referentiels';
import {
  agirSurProposition,
  ciblesDeFusion,
  type GenreDePropositions,
  type GesteDeModeration,
} from '@/lib/queries/super-admin-propositions';
import { cn } from '@/lib/utils';

/** La carte de l'application (celle de la fiche publique d'un bien, Leaflet), chargée à l'ouverture seulement. */
const CarteDuQuartier = dynamic(
  () => import('@/app/[locale]/(public)/properties/[slug]/components/PropertyLocationMapInner').then((m) => m.PropertyLocationMapInner),
  { ssr: false, loading: () => <Skeleton className="h-[350px] w-full rounded-xl" /> },
);

/** La longueur maximale d'un nom, celle des règles de l'API (`GeoRenameRequest`, `TagRenameRequest`). */
const NOM_MAX: Record<GenreDeProposition, number> = { neighborhood: 120, amenity: 100 };

/** Le genre des routes de décision (`agirSurProposition`, `ciblesDeFusion`). */
const ROUTE: Record<GenreDeProposition, GenreDePropositions> = { amenity: 'tags', neighborhood: 'geo' };

/** Rend l'erreur de l'API, ou `null` quand la décision est enregistrée. */
type Agir = (p: PropositionDeLaFile, geste: GesteDeModeration) => Promise<unknown>;

/**
 * TCK-633 (AC5), refait par TCK-3057 (ADR-0142 § 4, décision 12a) — **la file UNIQUE des propositions** des
 * Référentiels : les équipements et les quartiers que les agences ont saisis hors des listes, dans l'ordre de l'API (la
 * plus ancienne d'abord, `GET admin/referentials/proposals`, TCK-3056). Par ligne : l'annonce source en lien (le
 * catalogue de la console filtré sur sa référence), « Proche de : … », la carte pour un quartier ; et les quatre
 * décisions, sur leurs routes, sous le geste du `super_admin`.
 *
 * « Refusées » (TCK-3676) montre les refus, le plus récent d'abord : une proposition refusée par erreur s'y approuve.
 *
 * Une décision invalide la file ET le compte (accueil, colonne, onglet) : les trois baissent ensemble.
 *
 * ⚠ Aucun `useMemo` / `useCallback` : le React Compiler s'en charge (ADR-0015).
 */
export function FileDePropositions() {
  const t = useTranslations('superAdmin.referentiels.propositions');
  const queryClient = useQueryClient();
  const [genre, setGenre] = useState<GenreDeLaFile>('all');
  const [refusees, setRefusees] = useState(false);
  const [page, setPage] = useState(1);
  const [issue, setIssue] = useState<'done' | 'failed' | 'nomPris' | null>(null);

  const file = useQuery({
    queryKey: referentielsKeys.propositions(genre, page, refusees),
    queryFn: () => lireLaFile(genre, page, refusees),
  });

  const geste = useMutation({
    mutationFn: ({ p, g }: { p: PropositionDeLaFile; g: GesteDeModeration }) => agirSurProposition(ROUTE[p.kind], p.id, g),
    onSuccess: () => {
      setIssue('done');
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: referentielsKeys.all }),
        queryClient.invalidateQueries({ queryKey: CLE_ACCUEIL_CONSOLE }),
      ]);
    },
    onError: (e) => setIssue(codeMetierDe(e) === 'geo.name_taken' ? 'nomPris' : 'failed'),
  });

  const agir: Agir = (p, g) => {
    setIssue(null);
    return geste.mutateAsync({ p, g }).then(
      () => null,
      (e: unknown) => e ?? new Error(),
    );
  };

  const lignes = file.data?.data ?? [];
  const meta = file.data?.meta;
  // `meta.counts` compte les propositions en attente : il ne dit rien des refusées.
  const comptes = refusees ? undefined : meta?.counts;
  const vide = (comptes?.total ?? lignes.length) === 0;

  return (
    <PageDesReferentiels onglet="proposals">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2" role="tablist" aria-label={t('filtre')}>
            {(['all', 'amenity', 'neighborhood'] as const).map((g) => {
              const actif = genre === g;
              const n = g === 'all' ? comptes?.total : comptes?.[g];
              return (
                <Button
                  key={g}
                  type="button"
                  role="tab"
                  aria-selected={actif}
                  variant={actif ? 'secondary' : 'outline'}
                  className={cn('h-8 gap-1.5 rounded-full px-3', actif && 'ring-1 ring-foreground/20')}
                  onClick={() => {
                    setGenre(g);
                    setPage(1);
                  }}
                >
                  {t(`genres.${g}`)}
                  {n ? <span className="tabular-nums opacity-70">{n}</span> : null}
                </Button>
              );
            })}
          </div>
          <PuceDeFiltre
            taille="sm"
            active={refusees}
            onClick={() => {
              setRefusees(!refusees);
              setPage(1);
              setIssue(null);
            }}
          >
            {t('refusees')}
          </PuceDeFiltre>
          <p className="text-detail text-muted-foreground sm:ml-auto">{t('aide')}</p>
        </div>

        {issue ? (
          <p role={issue === 'done' ? 'status' : 'alert'} className={issue !== 'done' ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
            {t(issue)}
          </p>
        ) : null}

        <EtatDeLecture
          chargement={file.isPending}
          erreur={file.error}
          donnee={file.data}
          onRetry={() => void file.refetch()}
          quoi="liste"
          vide={lignes.length === 0}
          lignesDeSquelette={5}
          classeDeLigne="h-16"
          etatVide={
            <EmptyState
              data-testid="propositions-vide"
              icon={<Inbox className="size-6" strokeWidth={1.75} aria-hidden="true" />}
              title={t(refusees ? 'videRefuseesTitre' : vide ? 'videTitre' : 'videFiltreTitre')}
              description={t(refusees ? 'videRefuseesDetail' : 'videDetail')}
            />
          }
        >
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" data-component="file-propositions">
            {lignes.map((p) => (
              <LigneDeProposition key={cleDeProposition(p)} proposition={p} refusee={refusees} occupe={geste.isPending} agir={agir} />
            ))}
          </ul>
        </EtatDeLecture>

        {meta && meta.last_page > 1 ? <Pagination page={meta.current_page} lastPage={meta.last_page} onChange={setPage} /> : null}
      </div>
    </PageDesReferentiels>
  );
}

function Vignette({ p }: { readonly p: PropositionDeLaFile }) {
  const t = useTranslations('superAdmin.referentiels.propositions');
  const [ouverte, setOuverte] = useState(false);
  if (p.kind === 'amenity' || p.location === null) {
    return (
      <span className="inline-flex h-11 w-16 flex-none items-center justify-center rounded-md bg-muted text-muted-foreground" aria-hidden="true">
        {p.kind === 'amenity' ? <Package className="size-4" strokeWidth={1.75} /> : <MapPin className="size-4" strokeWidth={1.75} />}
      </span>
    );
  }
  const position = p.location;
  return (
    <>
      <button
        type="button"
        onClick={() => setOuverte(true)}
        aria-label={t('carte', { name: p.name })}
        className="relative inline-flex h-11 w-16 flex-none items-center justify-center overflow-hidden rounded-md border border-border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        <span className="absolute inset-0 opacity-60 [background-image:linear-gradient(var(--background)_1px,transparent_1px),linear-gradient(90deg,var(--background)_1px,transparent_1px)] [background-size:12px_12px]" aria-hidden="true" />
        <MapPin className="relative size-4 fill-primary text-primary-foreground" aria-hidden="true" />
      </button>
      <Dialog open={ouverte} onOpenChange={setOuverte}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('carteTitre', { name: p.name, ville: p.city?.name ?? '' })}</DialogTitle>
            <DialogDescription>{t('carteDetail')}</DialogDescription>
          </DialogHeader>
          {ouverte ? <CarteDuQuartier latitude={position.lat} longitude={position.lng} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function LigneDeProposition({
  proposition: p,
  refusee,
  occupe,
  agir,
}: {
  readonly proposition: PropositionDeLaFile;
  /** Déjà refusée : « Approuver » est son seul geste. */
  readonly refusee: boolean;
  readonly occupe: boolean;
  readonly agir: Agir;
}) {
  const t = useTranslations('superAdmin.referentiels.propositions');
  const [mode, setMode] = useState<'rename' | 'merge' | 'reject' | null>(null);
  const [erreurDuRefus, setErreurDuRefus] = useState<unknown>(null);
  const [nom, setNom] = useState(p.name);
  const [cible, setCible] = useState<OptionDeListe | null>(null);
  const villeId = p.city?.id ?? null;

  const cibles = useQuery({
    queryKey: ['super-admin', 'propositions', ROUTE[p.kind], 'cibles', villeId],
    queryFn: () => ciblesDeFusion(ROUTE[p.kind], villeId),
    enabled: mode === 'merge',
  });

  const fermer = () => {
    setMode(null);
    setNom(p.name);
    setCible(null);
    setErreurDuRefus(null);
  };
  const executer = async (g: GesteDeModeration) => {
    if ((await agir(p, g)) === null) fermer();
  };
  const refuser = async () => {
    const erreur = await agir(p, { type: 'reject' });
    if (erreur === null) fermer();
    else setErreurDuRefus(erreur);
  };

  const cle = cleDeProposition(p);
  const idNom = `proposition-${cle}-nom`;
  const idCible = `proposition-${cle}-cible`;
  const source = p.sources[0] ?? null;
  const lien = source ? lienDeLaSource(source) : null;
  const proche = p.similar.length > 0;

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5" aria-label={p.name} data-testid={`proposition-${cle}`}>
      <Vignette p={p} />
      <div className="min-w-0 flex-1 basis-64">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[0.9375rem] font-semibold md:text-onglet">{t('mot', { name: p.name })}</span>
          <StatusBadge tone="neutral" label={p.kind === 'neighborhood' ? t('genreQuartier', { ville: p.city?.name ?? '' }) : t('genreEquipement')} />
          {refusee ? null : <span className="text-detail text-muted-foreground">{t('annonces', { count: p.properties_count })}</span>}
        </p>
        {proche ? (
          <p className="mt-1">
            <StatusBadge tone="attention" label={t('proche', { names: p.similar.map((s) => s.name).join(', ') })} />
          </p>
        ) : null}
        <p className="mt-0.5 truncate text-detail text-muted-foreground">
          {p.proposed_by ? t('par', { name: p.proposed_by.name }) : t('parInconnu')}
          {source?.agency ? ` (${source.agency.name})` : null}
          {source ? (
            <>
              {` ${t('dans')} `}
              {lien ? (
                <Link href={lien} className="text-primary underline-offset-2 hover:underline" data-testid="lien-source">
                  {t('source', { title: source.title ?? source.reference ?? '' })}
                  <ArrowUpRight className="ml-0.5 inline size-3" aria-hidden="true" />
                </Link>
              ) : (
                t('source', { title: source.title ?? '' })
              )}
            </>
          ) : null}
        </p>
      </div>
      <Geste geste={GESTE_SUPER_ADMIN}>
        <div className="flex flex-none flex-wrap items-center gap-1">
          <Button type="button" size="sm" className="text-detail" variant={proche ? 'outline' : 'default'} disabled={occupe} onClick={() => void executer({ type: 'approve' })}>
            <Check className="stroke-2" aria-hidden="true" />
            {t('approve')}
          </Button>
          {refusee ? null : (
            <>
              <Button type="button" size="sm" className="text-detail" variant={proche ? 'default' : 'outline'} disabled={occupe} aria-expanded={mode === 'merge'} onClick={() => setMode('merge')}>
                {t('merge')}
              </Button>
              <Button type="button" size="sm" variant="ghost" className="text-detail" disabled={occupe} aria-expanded={mode === 'rename'} onClick={() => setMode('rename')}>
                {t('rename')}
              </Button>
              <Button type="button" size="sm" variant="ghost" className="text-detail text-destructive" disabled={occupe} onClick={() => setMode('reject')}>
                {t('reject')}
              </Button>
            </>
          )}
        </div>

        <ConfirmActionDialog
          open={mode === 'reject'}
          onOpenChange={(ouvert) => (ouvert ? undefined : fermer())}
          title={t('refus.titre', { name: p.name })}
          description={t(`refus.${p.kind}`, { count: p.properties_count })}
          confirmLabel={t('reject')}
          destructive
          pending={occupe}
          error={erreurDuRefus}
          onConfirm={() => void refuser()}
        />

        {mode === 'rename' ? (
          <form
            className="flex w-full flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void executer({ type: 'rename', name: nom.trim() });
            }}
          >
            <div className="min-w-56 flex-1 space-y-1">
              <label htmlFor={idNom} className="text-xs font-medium text-muted-foreground">{t('newName')}</label>
              <Input
                profil={p.kind === 'neighborhood' ? 'lieu' : 'mots'}
                enterKeyHint="done"
                placeholder={p.kind === 'neighborhood' ? t('newNamePlaceholderGeo') : t('newNamePlaceholderTags')}
                id={idNom}
                value={nom}
                maxLength={NOM_MAX[p.kind]}
                onChange={(e) => setNom(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={occupe || nom.trim() === '' || nom.trim() === p.name}>{t('confirm')}</Button>
            <Button type="button" variant="ghost" onClick={fermer}>{t('cancel')}</Button>
          </form>
        ) : null}

        {mode === 'merge' ? (
          <form
            className="flex w-full flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (cible) void executer({ type: 'merge', intoId: Number(cible.value) });
            }}
          >
            <div className="min-w-56 flex-1 space-y-1">
              <label htmlFor={idCible} className="text-xs font-medium text-muted-foreground">{t('mergeInto')}</label>
              <Combobox
                id={idCible}
                options={cibles.data ?? []}
                value={cible?.value ?? null}
                onChange={setCible}
                chargement={cibles.isLoading}
                aucunResultat={t('noTarget')}
              />
            </div>
            <Button type="submit" disabled={occupe || cible === null}>{t('confirm')}</Button>
            <Button type="button" variant="ghost" onClick={fermer}>{t('cancel')}</Button>
          </form>
        ) : null}
      </Geste>
    </li>
  );
}
