'use client';

import { useCallback, type RefObject } from 'react';
import { PropertyPhoto } from '@/components/property/cards/PropertyPhoto';
import { LienLocalise } from '@/components/shared/LienLocalise';
import { Heart, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Popover, PopoverContent } from '@/components/ui/popover';
import { useAuth } from '@/context/AuthContext';
import { add as storeAdd, remove as storeRemove } from '@/lib/favoritesStore';
import { useRemoveFavoriteMutation } from '@/lib/queries/favorites';
import { formatPrice } from '@/lib/utils';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { PropertyListItem } from '@/types/property';

const POPOVER_MAX_ITEMS = 5;

interface PanneauDesFavorisProps {
  readonly ouvert: boolean;
  readonly onOuvertChange: (ouvert: boolean) => void;
  /** Le cœur : l'ancre du panneau, et qui reçoit le focus à la fermeture. */
  readonly bouton: RefObject<HTMLButtonElement | null>;
  readonly count: number;
  readonly items: PropertyListItem[] | undefined;
  readonly isLoading: boolean;
}

/**
 * TCK-569 (M4, retour testeur du 2026-09-23) — le panneau est celui de la primitive `Popover`
 * (base-ui), et non plus un `absolute right-0 w-80` accroché au bouton.
 *
 * Sur la barre mobile, le cœur n'est pas au bord de l'écran : le bouton menu (44 px), l'écart
 * (8 px) et la gouttière (16 px) le suivent. Un panneau de 320 px aligné sur son bord droit
 * commençait donc à x = −68 à 320 px (la largeur CSS de l'iPhone du testeur, en zoom
 * d'affichage), −28 à 360, +2 à 390 (mesuré au navigateur) : titre et lien « Voir tous mes
 * favoris » coupés à gauche, comme sur la capture. Après : 16 px de chaque bord aux trois
 * largeurs (panneau de 288 px à 320), et rien ne change en bureau (711..1095 à 1366).
 *
 * Le positionneur aligne le panneau sur le cœur PUIS le recale dans l'écran, à
 * `collisionPadding` des bords — la gouttière des pages. `max-w` garde la largeur sous celle de
 * l'écran moins deux gouttières. La primitive apporte aussi ce que le panneau écrit à la main
 * n'avait pas : Échap, retour du focus au cœur, fermeture quand le focus le quitte.
 *
 * TCK-4105 — sorti du JavaScript de départ de toutes les pages publiques (base-ui Popover et son
 * positionneur) : `FavoritesPopover` ne charge ce module qu'à l'approche du cœur. Le cœur reste un bouton
 * ordinaire : il est l'ancre du panneau et reçoit le focus à sa fermeture.
 */
export function PanneauDesFavoris({ ouvert, onOuvertChange, bouton, count, items, isLoading }: PanneauDesFavorisProps) {
  const t = useTranslations('favorites');
  const { user } = useAuth();
  const handleItemClick = () => onOuvertChange(false);

  return (
    <Popover open={ouvert} onOpenChange={(suivant) => onOuvertChange(suivant)}>
      <PopoverContent
        anchor={bouton}
        finalFocus={bouton}
        align="end"
        sideOffset={8}
        collisionPadding={16}
        // TCK-572 (solde de TCK-569) — l'appui à côté ferme le panneau et rien d'autre : sans
        // voile, il tombait aussi sur la carte dessous et ouvrait sa fiche (mesuré à 320 px).
        voile
        aria-label={t('popover.title')}
        className="w-80 sm:w-96 max-w-[calc(100vw-var(--spacing)*8)] p-0 overflow-hidden rounded-2xl shadow-xl ring-border"
      >
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <p className="text-sm font-semibold text-foreground">{t('popover.title')}</p>
          <p className="text-xs text-muted-foreground">{t('popover.count', { count })}</p>
        </div>

        <PopoverBody
          count={count}
          items={items}
          isLoading={isLoading}
          onItemClick={handleItemClick}
        />

        {count > 0 && (
          <div className="px-4 py-2.5 border-t border-border">
            <LienLocalise
              href={user ? '/app/favorites' : '/favorites'}
              onClick={handleItemClick}
              className="text-xs font-semibold text-primary hover:underline underline-offset-2"
            >
              {t('popover.viewAll')}
            </LienLocalise>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

// ─── Popover body ─────────────────────────────────────────────────────────

interface PopoverBodyProps {
  count: number;
  items: PropertyListItem[] | undefined;
  isLoading: boolean;
  onItemClick: () => void;
}

function PopoverBody({ count, items, isLoading, onItemClick }: PopoverBodyProps) {
  const t = useTranslations('favorites.popover');
  const { locale } = useFormatteurs();
  const { user } = useAuth();
  const removeMutation = useRemoveFavoriteMutation();

  const removeOne = useCallback(
    (id: number) => {
      // Optimistic store flip — the heart everywhere reflects it instantly.
      storeRemove(id);
      if (user) {
        // P228.03 (TCK-2214) — même contrat que `FavoriteButton` : un refus de l'API remet le
        // bien dans le store, sans quoi il disparaissait de la session en restant en base.
        // P243.01 (TCK-2361) — par la promesse de `mutateAsync`, comme `useFavorite` : l'`onError`
        // passé à `mutate()` ne part que pour le dernier appel, et jamais si le menu est fermé
        // (donc ce corps démonté) avant la réponse. La promesse, elle, se rejette toujours.
        removeMutation.mutateAsync({ property_id: id }).catch(() => storeAdd(id));
      }
    },
    [user, removeMutation],
  );

  if (isLoading && count > 0 && !items) {
    return (
      <div className="p-3 space-y-2">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-14 animate-pulse rounded-lg bg-muted" />
        ))}
      </div>
    );
  }

  const isEmpty = count === 0 || (items?.length ?? 0) === 0;

  if (isEmpty) {
    return (
      <div className="px-4 py-6 text-center">
        <Heart className="mx-auto w-8 h-8 text-muted-foreground/40" />
        <p className="mt-2 text-sm font-semibold text-foreground">{t('empty')}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t('emptyHint')}</p>
        <LienLocalise
          href="/properties"
          onClick={onItemClick}
          className="mt-3 inline-block text-xs font-semibold text-primary hover:underline underline-offset-2"
        >
          {t('discoverCta')}
        </LienLocalise>
      </div>
    );
  }

  return (
    <ul className="max-h-96 overflow-y-auto py-1">
      {(items ?? []).slice(0, POPOVER_MAX_ITEMS).map((property) => (
        <li key={property.id} className="group flex items-center gap-3 px-3 py-2 hover:bg-muted/60 transition-colors">
          <LienLocalise
            href={`/properties/${property.slug}`}
            onClick={onItemClick}
            className="flex flex-1 items-center gap-3 min-w-0"
          >
            <div className="relative w-12 h-12 shrink-0 rounded-lg overflow-hidden bg-muted">
              <PropertyPhoto src={property.main_photo_url} alt="" sizes="48px" compact />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-foreground truncate">
                {property.title}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {[property.location.quarter, property.location.city].filter(Boolean).join(', ')}
              </p>
              <p className="text-xs font-semibold text-primary mt-0.5">
                {formatPrice(property.price, property.currency ?? 'XOF', locale)}
              </p>
            </div>
          </LienLocalise>
          <button
            type="button"
            onClick={() => removeOne(property.id)}
            aria-label={t('removeAria')}
            className="shrink-0 p-1.5 rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}
