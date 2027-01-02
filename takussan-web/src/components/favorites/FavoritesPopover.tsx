'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Heart } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { useDejaOuvert } from '@/hooks/useDejaOuvert';
import { precharger } from '@/lib/a-l-inactivite';
import { useFavorites, remove as storeRemove } from '@/lib/favoritesStore';
import { usePropertiesByIdsQuery } from '@/lib/queries/favorites';
import { cn } from '@/lib/utils';
import { ZONE_TACTILE_44 } from '@/lib/zone-tactile';

// TCK-4105 — le panneau (base-ui, photos, retrait) est hors du JavaScript de départ : chargé à
// l'approche du cœur (survol, appui, focus), monté à la première ouverture, puis gardé monté.
const chargerLePanneau = () => import('./PanneauDesFavoris').then((m) => m.PanneauDesFavoris);
const PanneauDesFavoris = dynamic(chargerLePanneau);

// Backend cap on /public/properties/by-ids — see PublicPropertyController.
const BY_IDS_LOOKUP_CAP = 20;
export interface FavoritesPopoverProps {
  /** Compact variant for the mobile slot (square button, no label). */
  variant?: 'default' | 'compact';
  className?: string;
}

export function FavoritesPopover({ variant = 'default', className }: FavoritesPopoverProps) {
  const t = useTranslations('favorites');
  const { ids, isHydrated, count } = useFavorites();
  const bouton = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const dejaOuvert = useDejaOuvert(open);

  // Most recent IDs first, capped to the backend lookup limit.
  const lookupIds = [...ids].reverse().slice(0, BY_IDS_LOOKUP_CAP);
  const lookupQuery = usePropertiesByIdsQuery(lookupIds);

  // Purge ghosts (unpublished / deleted) from the store.
  useEffect(() => {
    if (!lookupQuery.data) return;
    const requested = new Set(lookupQuery.data.meta.requested_ids);
    const returned = new Set(lookupQuery.data.meta.returned_ids);
    requested.forEach((id) => {
      if (!returned.has(id)) storeRemove(id);
    });
  }, [lookupQuery.data]);

  // Don't paint the badge until hydrated to avoid SSR/CSR mismatch.
  const showBadge = isHydrated && count > 0;
  const isCompact = variant === 'compact';

  return (
    <div className={cn('relative', className)}>
      <button
        ref={bouton}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onPointerEnter={() => precharger(chargerLePanneau)}
        onPointerDown={() => precharger(chargerLePanneau)}
        onFocus={() => precharger(chargerLePanneau)}
        onClick={() => setOpen((ouvert) => !ouvert)}
        aria-label={t('button.aria')}
        className={cn(
          'relative inline-flex items-center justify-center rounded-full transition-colors',
          // TCK-551 (N8) — 36 px dessinés (`p-2` + icône de 20), 44 px touchables : c'était la
          // seule cible de la barre mobile sous le seuil, à côté d'un bouton menu de 44 × 44.
          isCompact
            ? cn('p-2 text-muted-foreground hover:text-primary hover:bg-muted', ZONE_TACTILE_44)
            : 'size-9 text-foreground hover:text-primary hover:bg-muted',
        )}
      >
        <Heart className={cn(isCompact ? 'w-5 h-5' : 'w-[18px] h-[18px]', showBadge && 'fill-primary text-primary')} />
        {showBadge && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-[0.625rem] font-bold flex items-center justify-center"
          >
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>
      {dejaOuvert ? (
        <PanneauDesFavoris
          ouvert={open}
          onOuvertChange={setOpen}
          bouton={bouton}
          count={count}
          items={lookupQuery.data?.data}
          isLoading={lookupQuery.isLoading}
        />
      ) : null}
    </div>
  );
}
