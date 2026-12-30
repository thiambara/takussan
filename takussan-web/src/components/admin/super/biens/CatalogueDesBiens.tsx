'use client';

import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Archive, SearchX } from 'lucide-react';

import { EtatDeLecture, Geste, PageDeConsole } from '@/components/admin/super/briques';
import { SuperAdminPropertiesFilters } from '@/components/admin/super/SuperAdminPropertiesFilters';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Pagination } from '@/components/console/Pagination';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { ApiError } from '@/lib/api';
import { useFocusFinal } from '@/hooks/useFocusFinal';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { cibleDeLigne } from '@/lib/focus-de-ligne';
import { DATE_COURTE, useFormatteurs } from '@/lib/format/useFormatteurs';

/** CLO-11 — « 2 nov. » dans l'année en cours, « 9 oct. 2024 » au-delà (maquette `console-biens`). */
function dateDuTableau(valeur: string) {
  return new Date(valeur).getFullYear() === new Date().getFullYear() ? ({ day: 'numeric', month: 'short' } as const) : { ...DATE_COURTE, day: 'numeric' as const };
}
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import {
  cleDuCatalogue,
  fetchCatalogueDesBiens,
  filtresDuCatalogueDepuisUrl,
  PAR_PAGE_DU_CATALOGUE,
  type BienDuCatalogue,
  type CatalogueDesBiens as Reponse,
  type FicheDuBien as Fiche,
  type ResultatDArchivage,
} from '@/lib/queries/catalogue-des-biens';
import { cn } from '@/lib/utils';

import { ArchivageDialog, type BienAArchiver } from './ArchivageDialog';
import { FicheDuBien } from './FicheDuBien';
import { PastilleDeStatut, PastillesDeConfiance } from './pieces';
import { RetraitDuSiteDialog } from './RetraitDuSiteDialog';

/** Le nom de la liste, pour le focus (P306.02). */
const LISTE = 'catalogue-des-biens';

/**
 * TCK-3053 (audit 11 § 2, chantier B ; décision 3a) — **la page Biens de la console** : tous les biens de toutes les
 * agences, lus par l'espace de la console (`/api/admin/properties`, `super_admin` seul — la page est gardée avant
 * toute lecture par `garderPageDeConsole`) ; la colonne et le filtre « Confiance » ; la fiche latérale (`?bien=<id>`,
 * 420 px dès 1280, panneau superposé en dessous) ; « Retirer du site… », l'unique geste de retrait ; l'archivage en
 * lot, motivé, avec un résultat par bien. Ni « Publier », ni « Dépublier », ni « Supprimer » seul, ni lien vers `/app`.
 */
export function CatalogueDesBiens() {
  const t = useTranslations('superAdmin.biens');
  const tPage = useTranslations('superAdmin.pages.properties');
  const tTypes = useTranslations('property.types');
  const tPeriodes = useTranslations('property.rentPeriodsShort');
  const fmt = useFormatteurs();
  const router = useRouter();
  const chemin = usePathname();
  const searchParams = useSearchParams();
  const url = searchParams ?? new URLSearchParams();
  const filtres = filtresDuCatalogueDepuisUrl(url);
  const bienOuvert = Number.parseInt(url.get('bien') ?? '', 10) || null;

  const [cochees, setCochees] = useState<ReadonlySet<number>>(new Set());
  const [retrait, setRetrait] = useState<Fiche | null>(null);
  const [archivage, setArchivage] = useState<readonly BienAArchiver[] | null>(null);
  const [resultats, setResultats] = useState<{ readonly liste: readonly ResultatDArchivage[]; readonly titres: ReadonlyMap<number, string> } | null>(null);
  const [annonce, setAnnonce] = useState<string | null>(null);

  // Au téléphone la table cède la place aux cartes : le repère du focus va au contrôle affiché, jamais aux deux.
  const telephone = useMatchesMedia('(width < 48rem)');
  const focus = useFocusFinal(LISTE, 'declencheur');

  const lecture = useQuery<Reponse, ApiError>({
    queryKey: cleDuCatalogue(filtres),
    queryFn: () => fetchCatalogueDesBiens(filtres),
    staleTime: 15_000,
  });
  const biens = lecture.data?.data ?? [];
  const meta = lecture.data?.meta;

  const versUrl = (changer: (p: URLSearchParams) => void) => {
    const suite = new URLSearchParams(url.toString());
    changer(suite);
    const qs = suite.toString();
    return qs ? `?${qs}` : '?';
  };
  // Ouvrir la fiche ne relit pas la page sur le serveur : l'historique natif, comme la file de modération.
  const remplacer = (requete: string) => window.history.replaceState(null, '', `${chemin}${requete === '?' ? '' : requete}`);
  const ouvrir = (id: number) => remplacer(versUrl((p) => p.set('bien', String(id))));
  const fermer = () => remplacer(versUrl((p) => p.delete('bien')));
  const trier = (tri: string) => router.replace(versUrl((p) => { p.set('sort', tri); p.delete('page'); }));
  const changerDePage = (page: number) => router.replace(versUrl((p) => { p.set('page', String(page)); p.delete('bien'); }));
  const effacer = () => router.replace('?');

  const cochesDeLaPage = biens.filter((b) => cochees.has(b.id));
  const toutCoche = biens.length > 0 && cochesDeLaPage.length === biens.length;
  const cocher = (ids: readonly number[], valeur: boolean) =>
    setCochees((avant) => {
      const suite = new Set(avant);
      for (const id of ids) {
        if (valeur) suite.add(id);
        else suite.delete(id);
      }
      return suite;
    });

  const libelleDeType = (type: string | null) => (type ? (tTypes.has(type) ? tTypes(type) : type) : '—');
  const prix = (b: Pick<BienDuCatalogue, 'price' | 'currency' | 'contract_type' | 'rent_period'>) => (
    <>
      {/* CLO-11 — « 350 000 F CFA/mois » d'un seul tenant, comme la maquette `console-biens`. */}
      {`${fmt.montant(b.price, b.currency)}${b.contract_type === 'rent' && b.rent_period ? `/${tPeriodes(b.rent_period)}` : ''}`}
    </>
  );

  // CLO-11 — fiche ouverte côte à côte (xl), la table ne garde que bien, agence, prix et confiance (maquette `console-biens` a-1).
  const fichePleine = bienOuvert !== null ? 'xl:hidden' : undefined;
  const colonnes: DataTableColumn<BienDuCatalogue>[] = [
    {
      id: 'select',
      header: (
        <Geste geste={GESTE_SUPER_ADMIN}>
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={toutCoche}
            ref={(el) => {
              if (el) el.indeterminate = !toutCoche && cochesDeLaPage.length > 0;
            }}
            onChange={() => cocher(biens.map((b) => b.id), !toutCoche)}
            aria-label={t('table.toutCocher')}
          />
        </Geste>
      ),
      className: 'w-8',
      cell: (b) => (
        <Geste geste={GESTE_SUPER_ADMIN}>
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={cochees.has(b.id)}
            onChange={(e) => cocher([b.id], e.target.checked)}
            onClick={(e) => e.stopPropagation()}
            aria-label={t('table.cocher', { titre: b.title })}
          />
        </Geste>
      ),
    },
    {
      id: 'bien',
      header: t('table.bien'),
      // `max-w-0` + `w-full` : la colonne prend le reste et le titre se tronque au lieu d'élargir la table.
      className: 'w-full max-w-0 min-w-48',
      cell: (b) => (
        <button
          {...(telephone ? {} : cibleDeLigne(LISTE, b.id))}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            ouvrir(b.id);
          }}
          className="block w-full min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          aria-label={t('table.ouvrir', { titre: b.title })}
        >
          <span className="flex min-w-0 items-baseline gap-2">
            <span className={cn('min-w-0 truncate', b.id === bienOuvert ? 'font-semibold' : 'font-medium')}>{b.title}</span>
            <span className={cn('flex-none text-[0.6875rem] text-muted-foreground', fichePleine)}>{b.reference_number}</span>
          </span>
        </button>
      ),
    },
    { id: 'agence', header: t('table.agence'), className: 'w-[7.5rem] max-w-[7.5rem] truncate whitespace-nowrap text-encre-douce', cell: (b) => b.agency?.name ?? '—' },
    { id: 'ville', header: t('table.ville'), className: cn(fichePleine, 'w-[4.5rem] max-w-[4.5rem] truncate whitespace-nowrap text-encre-douce'), cell: (b) => b.location.city ?? '—' },
    { id: 'type', header: t('table.type'), className: cn(fichePleine, 'w-[5.5rem] max-w-[5.5rem] truncate whitespace-nowrap text-encre-douce'), cell: (b) => libelleDeType(b.type) },
    {
      id: 'prix',
      header: t('table.prix'),
      sortKey: 'price',
      sortLabel: t('table.trierPar', { colonne: t('table.prix') }),
      align: 'end',
      className: 'w-[7.75rem] whitespace-nowrap tabular-nums',
      cell: prix,
    },
    { id: 'statut', header: t('table.statut'), className: cn(fichePleine, 'w-[5.25rem] whitespace-nowrap'), cell: (b) => <PastilleDeStatut statut={b.status} /> },
    { id: 'confiance', header: t('table.confiance'), className: 'w-[8rem] whitespace-nowrap', cell: (b) => <PastillesDeConfiance trust={b.trust} /> },
    {
      id: 'publie',
      header: t('table.publieLe'),
      sortKey: 'published_at',
      sortLabel: t('table.trierPar', { colonne: t('table.publieLe') }),
      className: cn(fichePleine, 'w-[4rem] whitespace-nowrap tabular-nums text-muted-foreground'),
      cell: (b) => (b.published_at ? fmt.date(b.published_at, dateDuTableau(b.published_at)) : '—'),
    },
    {
      id: 'maj',
      header: t('table.misAJour'),
      sortKey: 'updated_at',
      sortLabel: t('table.trierPar', { colonne: t('table.misAJour') }),
      className: cn(fichePleine, 'w-[4.5rem] whitespace-nowrap tabular-nums text-muted-foreground'),
      cell: (b) => (b.updated_at ? fmt.date(b.updated_at, dateDuTableau(b.updated_at)) : '—'),
    },
  ];

  const carte = (b: BienDuCatalogue) => (
    <button {...(telephone ? cibleDeLigne(LISTE, b.id) : {})} type="button" onClick={() => ouvrir(b.id)} className="flex w-full min-w-0 items-start gap-3 text-left" aria-label={t('table.ouvrir', { titre: b.title })}>
      {/* TCK-3053 — la vignette de 64 px de la maquette (`console-biens`, téléphone) ; un fond seul sans photo. */}
      <span className="block size-16 flex-none overflow-hidden rounded-lg bg-muted" data-testid="catalogue-vignette">
        {b.main_photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- conversion publique déjà dimensionnée par l'API (`thumbnail`).
          <img src={b.main_photo_url} alt="" loading="lazy" className="size-full object-cover" />
        ) : null}
      </span>
      <span className="block min-w-0 flex-1">
        <span className="block truncate text-[0.9375rem] font-semibold">{b.title}</span>
        <span className="block truncate text-[0.8125rem] text-muted-foreground">
          {b.agency?.name ?? '—'} · {prix(b)}
        </span>
        <span className="mt-1 flex flex-wrap gap-1.5">
          <PastilleDeStatut statut={b.status} />
          <PastillesDeConfiance trust={b.trust} />
        </span>
      </span>
    </button>
  );

  const filtresPoses = ['filter[search]', 'filter[agency_id]', 'filter[status]', 'filter[type]', 'filter[visibility]', 'filter[public]', 'filter[trust]'].some(
    (cle) => (url.get(cle) ?? '') !== '',
  );
  const etatVide = (
    <EmptyState
      data-testid="catalogue-vide"
      icon={<SearchX className="size-6 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />}
      title={filtresPoses ? t('vide.titreFiltre') : t('vide.titre')}
      description={filtresPoses ? t('vide.detailFiltre') : undefined}
      action={
        filtresPoses ? (
          <Button variant="outline" onClick={effacer}>
            {t('filtres.effacer')}
          </Button>
        ) : undefined
      }
    />
  );

  const titresDeLaPage = new Map(biens.map((b) => [b.id, b.title]));
  const refus = resultats?.liste.filter((r) => !r.ok) ?? [];
  const page = meta?.current_page ?? filtres.page;
  const debut = (page - 1) * PAR_PAGE_DU_CATALOGUE + 1;

  return (
    <PageDeConsole
      title={tPage('title')}
      description={tPage('subtitle')}
      actions={
        <span className="text-[0.8125rem] text-muted-foreground tabular-nums max-md:hidden" data-testid="catalogue-compte">
          {meta ? t('compte', { count: meta.total }) : '…'}
        </span>
      }
      className="space-y-4"
    >
      {cochesDeLaPage.length > 0 ? (
        <Geste geste={GESTE_SUPER_ADMIN}>
          <div
            data-testid="barre-du-lot"
            className="flex min-h-11 flex-wrap items-center gap-3 rounded-lg bg-foreground px-4 py-1.5 text-[0.8125rem] text-background"
          >
            <span className="font-semibold">{t('lot.selection', { count: cochesDeLaPage.length })}</span>
            <button type="button" className="text-background/70 underline underline-offset-2" onClick={() => setCochees(new Set())}>
              {t('lot.toutDeselectionner')}
            </button>
            <Button
              size="sm"
              variant="secondary"
              className="ml-auto"
              onClick={() => {
                focus.retenir(cochesDeLaPage[0]!.id);
                setArchivage(cochesDeLaPage.map((b) => ({ id: b.id, title: b.title, agence: b.agency?.name ?? null })));
              }}
            >
              <Archive className="size-3.5 stroke-2" aria-hidden="true" />
              {t('lot.archiver', { count: cochesDeLaPage.length })}
            </Button>
          </div>
        </Geste>
      ) : (
        <SuperAdminPropertiesFilters busy={lecture.isFetching} sansEffacer={lecture.isSuccess && biens.length === 0 && filtresPoses} />
      )}
      {/* CLO-11 — au téléphone, le compte sous les filtres (maquette `console-biens`). */}
      {meta && biens.length > 0 ? (
        <p className="text-[0.8125rem] text-muted-foreground tabular-nums md:hidden">{t('compte', { count: meta.total })}</p>
      ) : null}

      {annonce ? (
        <p role="status" className="text-[0.8125rem]" data-testid="catalogue-annonce">
          {annonce}
        </p>
      ) : null}

      {lecture.isPending ? (
        <div data-testid="catalogue-chargement">
          {/* CLO-11 — au bureau, la table elle-même en squelette : son cadre, sa tête et dix lignes de barres alignées sur
              les colonnes (maquette `console-biens`, « Chargement ») ; au téléphone, dix cartes. */}
          <div className="overflow-hidden rounded-xl border border-border bg-card max-md:hidden" aria-hidden="true">
            {Array.from({ length: 11 }).map((_, i) => (
              <div key={i} className={cn('flex h-[2.5rem] items-center gap-4 px-3', i > 0 && 'border-t border-border')}>
                <Skeleton className="size-[0.75rem] flex-none rounded-sm" />
                {(i === 0 ? ['w-[3.5rem]', 'w-[3.5rem]', 'w-[3rem]', 'w-[3.5rem]', 'w-[3.5rem]', 'w-[3.5rem]', 'w-[3rem]', 'w-[3.5rem]'] : ['flex-1', 'w-[5rem]', 'w-[3.5rem]', 'w-[4rem]', 'w-[5rem]', 'w-[3.5rem]', 'w-[4.5rem]', 'w-[4.5rem]']).map((l, j) => (
                  <Skeleton key={j} className={cn('h-[0.375rem] rounded-full', l)} />
                ))}
              </div>
            ))}
          </div>
          <div className="space-y-2 md:hidden">
            {Array.from({ length: 10 }).map((_, i) => (
              <Skeleton key={i} className="h-[5.5rem] rounded-xl" aria-hidden="true" />
            ))}
          </div>
        </div>
      ) : (
        <EtatDeLecture chargement={false} erreur={lecture.error} donnee={lecture.data} onRetry={() => void lecture.refetch()} quoi="liste" vide={biens.length === 0} etatVide={etatVide}>
          <div className="xl:flex xl:items-start xl:gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <DataTable
                data-testid="catalogue-des-biens"
                caption={t('table.legende')}
                columns={colonnes}
                rows={biens}
                rowKey={(b) => b.id}
                density="compact"
                rowProps={(b) => ({
                  'data-testid': `catalogue-bien-${b.id}`,
                  onClick: () => ouvrir(b.id),
                  className: cn('h-[2.5rem] cursor-pointer', b.id === bienOuvert && 'bg-primary/[0.07] shadow-[inset_3px_0_0_var(--primary)]', cochees.has(b.id) && b.id !== bienOuvert && 'bg-primary/[0.04]'),
                })}
                sort={{ value: filtres.tri, onChange: trier }}
                carteMobile={carte}
              />
              {refus.length > 0 ? (
                <div role="alert" className="rounded-lg bg-muted/70 px-3 py-2 text-[0.8125rem]" data-testid="catalogue-refus">
                  <p className="font-medium">{t('lot.refus', { count: refus.length })}</p>
                  <ul className="mt-1 list-disc pl-5">
                    {refus.map((r) => (
                      <li key={r.id}>
                        {resultats?.titres.get(r.id) ?? `#${r.id}`} — {t.has(`lot.codes.${r.code}`) ? t(`lot.codes.${r.code}`) : t('lot.codes.autre')}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-detail text-muted-foreground tabular-nums">
                  {meta ? t('table.pagination', { debut, fin: debut + biens.length - 1, total: meta.total }) : null}
                </p>
                <Pagination page={page} lastPage={meta?.last_page ?? 1} onChange={changerDePage} />
              </div>
            </div>
            {bienOuvert !== null ? (
              <aside
                aria-label={t('fiche.aria')}
                className={cn(
                  'fixed inset-0 z-50 flex flex-col bg-card md:left-auto md:w-[26.25rem] md:border-l md:border-border md:shadow-panneau',
                  'xl:sticky xl:top-4 xl:z-auto xl:max-h-[calc(100dvh-2rem)] xl:flex-none xl:self-start xl:overflow-clip xl:rounded-xl xl:border-0 xl:shadow-none xl:ring-1 xl:ring-border',
                )}
              >
                <FicheDuBien
                  key={bienOuvert}
                  id={bienOuvert}
                  onFermer={fermer}
                  onRetirer={(fiche) => {
                    focus.retenir(fiche.id);
                    setRetrait(fiche);
                  }}
                  onArchiver={(fiche) => {
                    focus.retenir(fiche.id);
                    setArchivage([{ id: fiche.id, title: fiche.title, agence: fiche.agency?.name ?? null }]);
                  }}
                />
              </aside>
            ) : null}
          </div>
        </EtatDeLecture>
      )}

      {retrait ? (
        <RetraitDuSiteDialog
          ouvert
          surChangementOuvert={(o) => !o && setRetrait(null)}
          bien={{ id: retrait.id, title: retrait.title, agence: retrait.agency?.name ?? null }}
          finalFocus={focus.finalFocus}
          surRetire={(decision) => {
            focus.marquerPartie();
            setAnnonce(t(decision === 'hide' ? 'retrait.annonceMasque' : 'retrait.annonceSupprime', { titre: retrait.title }));
            if (decision === 'remove') fermer();
          }}
        />
      ) : null}
      {archivage ? (
        <ArchivageDialog
          ouvert
          surChangementOuvert={(o) => !o && setArchivage(null)}
          biens={archivage}
          finalFocus={focus.finalFocus}
          surTermine={(liste) => {
            if (liste.some((r) => r.ok)) focus.marquerPartie();
            setResultats({ liste, titres: new Map([...titresDeLaPage, ...archivage.map((b) => [b.id, b.title] as const)]) });
            const ok = liste.filter((r) => r.ok).length;
            setAnnonce(t('lot.archives', { count: ok }));
            setCochees(new Set());
          }}
        />
      ) : null}
    </PageDeConsole>
  );
}
