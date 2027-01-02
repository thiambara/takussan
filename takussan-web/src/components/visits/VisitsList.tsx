'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CalendarClock, ChevronRight } from 'lucide-react';
import { useVisits } from '@/lib/queries/visits';
import { useAuth } from '@/context/AuthContext';
import { useVueDansLUrl } from '@/hooks/useVueDansLUrl';
import { isAdmin, isAgent } from '@/lib/roles';
import { dureeAppliquee } from '@/lib/visites/duree';
import { formatDateTime } from '@/lib/format';
import { EmptyState } from '@/components/feedback';
import { QueryBoundary } from '@/components/shared/QueryBoundary';
import { StatusBadge } from '@/components/console';
import { Pagination } from '@/components/console/Pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { valeurBornee } from '@/hooks/useVueDansLUrl';
import type { PropertyVisit, VisitType } from '@/types/visit';
import { Filtre, Option } from './par-le-temps/filtres';
import type { Locale } from '@/i18n/config';
import { useAttendreLesLectures, useInstantDArrivee, useLecturesDuServeur } from '@/lib/lectures-du-serveur';
import { VISIT_STATUS_LABEL_KEY, VISIT_STATUS_TONE, VISIT_TYPE_LABEL_KEY } from './visit-status';
import {
  bornesDeLOnglet,
  debutDeLaMinute,
  ongletDesVisites,
  type OngletDesVisites as TabKey,
} from './onglet-des-visites';

/**
 * TCK-171 — 4 tabs: Demandées / Confirmées / Passées / Annulées (+ « Toutes » en tête, TCK-2587).
 * Filtering is server-side via spatie filters.
 *
 * TCK-590 — un cinquième onglet, « Non attribuées », pour le personnel de l'agence : une demande
 * déposée sur le site n'a pas d'agent, et rien ne la montrait à qui pouvait la prendre en charge.
 */
export function VisitsList() {
  const locale = useLocale() as Locale;
  const t = useTranslations('visits');
  const tPlanning = useTranslations('visitPlanning');
  const { user } = useAuth();
  const personnel = user ? isAgent(user.roles) || isAdmin(user.roles) : false;
  // TCK-1736 (P168.03) — l'onglet dans `?tab=` : il survit au retour de la fiche, au rechargement
  // et au lien copié. « Non attribuées » n'est lu que pour le personnel, qui seul le voit.
  const { params, remplacer } = useVueDansLUrl();
  // TCK-2479 — le lecteur est partagé avec la garde de la pastille « À traiter » du menu.
  const tab: TabKey = ongletDesVisites(params, personnel);
  const setTab = (next: TabKey) => remplacer({ tab: next === 'requested' ? null : next });
  // TCK-2882 (AC2) — le filtre « Type » du bureau (maquette `BureauListe`, mode par statut), dans
  // `?type=` : chaque onglet le passe en `filter[type]`, et ses comptes le suivent.
  const large = useMatchesMedia('(width >= 64rem)');
  // Au téléphone, aucun contrôle ne le montre : il ne filtre pas (un lien du bureau ouvert au téléphone).
  const type = large ? typeDeLUrl(params) : null;

  // TCK-867 (P02.10) — arrondi à la minute (vers le bas) : l'instant entre dans la clé de cache
  // des `useVisits` (cinq alors), et à la milliseconde chaque montage en faisait autant de clés neuves.
  const nowIso = debutDeLaMinute(useInstantDArrivee());

  // TCK-2005 (P171.03) — une page par onglet, dans l'état de la liste : une page de 30 sans page
  // suivante taisait la 31ᵉ visite, sous un compteur d'onglet qui annonçait le total.
  const [pages, setPages] = useState<Record<TabKey, number>>({
    all: 1,
    unassigned: 1,
    requested: 1,
    confirmed: 1,
    past: 1,
    cancelled: 1,
  });
  const allerA = (onglet: TabKey) => (page: number) => setPages((avant) => ({ ...avant, [onglet]: page }));

  // TCK-2587 — « Toutes » : la portée entière, celle que compte la pastille « Toutes N » du bureau.
  useLecturesDuServeur();
  const all = useVisits({
    ...bornesDeLOnglet('all', nowIso),
    ...(type ? { type } : {}),
    sort: '-scheduled_at',
    per_page: 30,
    page: pages.all,
  });

  // TCK-2479 (revue, I2) — le périmètre de chaque onglet est celui que le compteur du menu reprend.
  const unassigned = useVisits({
    ...bornesDeLOnglet('unassigned', nowIso),
    ...(type ? { type } : {}),
    sort: 'scheduled_at',
    per_page: 30,
    page: pages.unassigned,
  });

  const requested = useVisits({
    ...bornesDeLOnglet('requested', nowIso),
    ...(type ? { type } : {}),
    sort: 'scheduled_at',
    per_page: 30,
    page: pages.requested,
  });

  const confirmed = useVisits({
    ...bornesDeLOnglet('confirmed', nowIso),
    ...(type ? { type } : {}),
    sort: 'scheduled_at',
    per_page: 30,
    page: pages.confirmed,
  });

  const past = useVisits({
    ...bornesDeLOnglet('past', nowIso),
    ...(type ? { type } : {}),
    sort: '-scheduled_at',
    per_page: 30,
    page: pages.past,
  });

  const cancelled = useVisits({
    ...bornesDeLOnglet('cancelled', nowIso),
    ...(type ? { type } : {}),
    sort: '-scheduled_at',
    per_page: 30,
    page: pages.cancelled,
  });
  useAttendreLesLectures();

  const tabs: ReadonlyArray<{ value: TabKey; label: string; query: ReturnType<typeof useVisits> }> = [
    { value: 'all', label: t('list.tabs.all'), query: all },
    ...(personnel
      ? [{ value: 'unassigned' as const, label: tPlanning('unassigned'), query: unassigned }]
      : []),
    { value: 'requested', label: t('list.tabs.requested'), query: requested },
    { value: 'confirmed', label: t('list.tabs.confirmed'), query: confirmed },
    { value: 'past', label: t('list.tabs.past'), query: past },
    { value: 'cancelled', label: t('list.tabs.cancelled'), query: cancelled },
  ];

  const choisirLeType = (suite: VisitType | null) => {
    // Un autre type, une autre liste : chaque onglet repart de sa première page.
    setPages({ all: 1, unassigned: 1, requested: 1, confirmed: 1, past: 1, cancelled: 1 });
    remplacer({ type: suite });
  };

  return (
    <Tabs value={tab} onValueChange={(v) => setTab((v as TabKey) ?? 'requested')}>
      {large ? (
        <div data-slot="filtres-par-statut" className="mb-4 flex flex-wrap items-center gap-2">
          <Filtre libelle={t('list.filtreType')} valeur={type ? t(VISIT_TYPE_LABEL_KEY[type]) : t('list.typesTous')} actif={type !== null}>
            {(fermer) => (
              <>
                <Option choisie={type === null} onClick={() => (choisirLeType(null), fermer())}>
                  {t('list.typesTous')}
                </Option>
                {TYPES_DE_VISITE.map((ty) => (
                  <Option key={ty} choisie={type === ty} onClick={() => (choisirLeType(ty), fermer())}>
                    {t(VISIT_TYPE_LABEL_KEY[ty])}
                  </Option>
                ))}
              </>
            )}
          </Filtre>
        </div>
      ) : null}
      {/* Quatre onglets ne tiennent pas à 360 : la rangée défile au lieu de couper « Annulées ». */}
      <div className="-mx-4 overflow-x-auto overscroll-x-contain px-4 sm:mx-0 sm:px-0">
        <TabsList className="w-max">
          {tabs.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
              {typeof t.query.data?.meta?.total === 'number' && (
                <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">
                  {t.query.data.meta.total}
                </span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      {tabs.map((t) => (
        <TabsContent key={t.value} value={t.value} className="mt-4">
          <VisitsListBody query={t.query} locale={locale} tab={t.value} onPage={allerA(t.value)} />
        </TabsContent>
      ))}
    </Tabs>
  );
}

/** TCK-2882 — les quatre types de visite, dans l'ordre de la maquette. */
export const TYPES_DE_VISITE: readonly VisitType[] = ['in_person', 'virtual', 'self_guided', 'hybrid'];

/** Le type de `?type=`, borné aux quatre ; `null` : tous. */
export function typeDeLUrl(params: Pick<URLSearchParams, 'get'>): VisitType | null {
  return valeurBornee(params, 'type', TYPES_DE_VISITE) ?? null;
}

type QueryLike = ReturnType<typeof useVisits>;

function VisitsListBody({
  query,
  locale,
  tab,
  onPage,
}: {
  query: QueryLike;
  locale: Locale;
  tab: TabKey;
  onPage: (page: number) => void;
}) {
  const t = useTranslations('visits.list');
  const tPlanning = useTranslations('visitPlanning');

  return (
    <QueryBoundary
      query={query}
      loadingFallback={
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      }
    >
      {(data) => {
        const visits = data.data ?? [];
        if (visits.length === 0) {
          return (
            <EmptyState
              icon={<CalendarClock className="size-8" aria-hidden="true" />}
              title={tab === 'unassigned' ? tPlanning('unassignedEmpty') : t(`empty.${tab}`)}
              description={t('empty_description')}
            />
          );
        }

        return (
          <div className="space-y-4">
            <ul className="space-y-3">
              {visits.map((visit) => (
                <VisitRow key={visit.id} visit={visit} locale={locale} />
              ))}
            </ul>
            {data.meta ? (
              <Pagination page={data.meta.current_page} lastPage={data.meta.last_page} onChange={onPage} />
            ) : null}
          </div>
        );
      }}
    </QueryBoundary>
  );
}

function VisitRow({ visit, locale }: { visit: PropertyVisit; locale: Locale }) {
  const t = useTranslations('visits');
  const tPlanning = useTranslations('visitPlanning');
  const status = visit.status ?? 'scheduled';
  const type = visit.type ?? 'in_person';
  return (
    <li>
      <Link
        href={`/app/visits/${visit.id}`}
        className="group flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-[border-color,box-shadow] duration-150 hover:border-foreground/15 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <h3 className="min-w-0 truncate text-sm font-semibold text-foreground">
              {visit.property?.title ?? t('fallbackTitle', { id: String(visit.id) })}
            </h3>
            <StatusBadge tone={VISIT_STATUS_TONE[status]} label={t(VISIT_STATUS_LABEL_KEY[status])} />
            <StatusBadge label={t(VISIT_TYPE_LABEL_KEY[type])} />
            {visit.agent_id === null && (status === 'scheduled' || status === 'confirmed') && (
              <StatusBadge tone="attention" label={tPlanning('unassignedBadge')} />
            )}
          </div>
          <p className="mt-1 text-xs tabular-nums text-muted-foreground">
            {formatDateTime(visit.scheduled_at, locale)} · {dureeAppliquee(visit)} {t('minutesUnit')}
          </p>
        </div>
        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </Link>
    </li>
  );
}
