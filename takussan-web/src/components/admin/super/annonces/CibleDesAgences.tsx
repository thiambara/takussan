'use client';

import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import type { ApiError } from '@/lib/api';
import { fetchAdminAgencies } from '@/lib/queries/super-admin';
import type { AdminAgenciesResponse, AdminAgency } from '@/types/super-admin';

/**
 * TCK-3055 — les agences du public d'une annonce : la recherche part au SERVEUR (`filter[search]`, temporisée), la
 * troncature est dite (« n sur N ») et franchissable, et un identifiant déjà ciblé qu'aucune page ne porte reste en
 * jeton (« Agence #42 ») — jamais retiré du public (TCK-366). Repris de l'ancien composeur, rangé en champ « Agences ».
 */

/** Même délai que le combobox partagé des agences. */
const AGENCY_SEARCH_DEBOUNCE_MS = 300;
const AGENCIES_PER_PAGE = 20;

export function useAgencesCiblables() {
  const [recherche, setRecherche] = useState('');
  const rechercheTemporisee = useDebouncedValue(recherche, AGENCY_SEARCH_DEBOUNCE_MS);
  const terme = rechercheTemporisee.trim();

  const query = useInfiniteQuery<AdminAgenciesResponse, ApiError>({
    queryKey: ['super-admin', 'announcements', 'agencies', terme],
    queryFn: ({ pageParam }) => fetchAdminAgencies({
      search: terme || undefined,
      sort: 'name',
      page: pageParam as number,
      perPage: AGENCIES_PER_PAGE,
    }),
    initialPageParam: 1,
    getNextPageParam: (last) => (
      last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined
    ),
    staleTime: 60_000,
  });

  const agencies: AdminAgency[] = (query.data?.pages ?? []).flatMap((page) => page.data);
  const agencyNames = new Map(agencies.map((agency) => [agency.id, agency.name]));

  return {
    recherche,
    setRecherche,
    agencies,
    agencyNames,
    total: query.data?.pages[0]?.meta.total ?? 0,
    isLoading: query.isPending,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    chargerPlus: () => { void query.fetchNextPage(); },
    /** Pendant l'attente de l'anti-rebond, aucune requête n'est en vol : l'écran le dit quand même. */
    enAttente: recherche !== rechercheTemporisee || query.isFetching,
  };
}

export type AgencesCiblables = ReturnType<typeof useAgencesCiblables>;

interface CibleDesAgencesProps {
  readonly agencyIds: readonly number[];
  readonly surChangement: (agencyIds: number[]) => void;
  readonly agences: AgencesCiblables;
}

export function CibleDesAgences({ agencyIds, surChangement, agences }: CibleDesAgencesProps) {
  const t = useTranslations('superAdmin.announcements.composeur');
  const tCombobox = useTranslations('console.agencyCombobox');
  const { agencies, agencyNames } = agences;
  const cherche = agences.recherche.trim() !== '';

  const basculer = (id: number) => {
    surChangement(agencyIds.includes(id) ? agencyIds.filter((courant) => courant !== id) : [...agencyIds, id]);
  };

  return (
    <div className="grid min-w-0 gap-1.5">
      <Input
        profil="recherche"
        id="annonce-agences"
        aria-label={t('agences')}
        placeholder={agencyIds.length === 0 ? t('agencesToutes') : undefined}
        value={agences.recherche}
        onChange={(event) => agences.setRecherche(event.target.value)}
      />

      {agencyIds.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label={t('agences')}>
          {agencyIds.map((id) => (
            <li key={id}>
              <Button type="button" size="sm" variant="outline" onClick={() => basculer(id)}>
                {agencyNames.get(id) ?? t('agenceInconnue', { id })}
                <X className="size-3" aria-hidden="true" />
                <span className="sr-only">{t('agenceRetirer', { name: agencyNames.get(id) ?? String(id) })}</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      {cherche ? (
        <div className="grid gap-1.5">
          <div className="max-h-48 overflow-y-auto rounded-lg border border-border p-1.5">
            {agences.isLoading ? (
              <p className="px-1.5 py-1 text-xs text-muted-foreground">{t('agencesChargement')}</p>
            ) : agencies.length === 0 ? (
              <p className="px-1.5 py-1 text-xs text-muted-foreground">{t('agencesAucune')}</p>
            ) : (
              agencies.map((agency) => (
                <label
                  key={agency.id}
                  className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-foreground transition-colors hover:bg-muted has-focus-visible:ring-2 has-focus-visible:ring-ring"
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={agencyIds.includes(agency.id)}
                    onChange={() => basculer(agency.id)}
                  />
                  {agency.name}
                </label>
              ))
            )}
          </div>
          {agencies.length > 0 ? (
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground" aria-live="polite">
                {agences.enAttente ? tCombobox('searching') : tCombobox('shown', { shown: agencies.length, total: agences.total })}
              </p>
              {agences.hasNextPage ? (
                <Button type="button" variant="ghost" size="sm" onClick={agences.chargerPlus} disabled={agences.isFetchingNextPage}>
                  {tCombobox('loadMore')}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
