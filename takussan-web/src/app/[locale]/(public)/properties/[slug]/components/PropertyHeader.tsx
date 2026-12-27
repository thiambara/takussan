'use client';
import { useTranslations } from 'next-intl';
import { Star, Heart, Share2, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CompareToggleAction } from '@/components/compare/CompareToggleAction';
import { formatAddressShort } from '@/lib/format/address';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { PropertyDetail } from '@/types/property';
import { NOTE } from './format-de-la-note';
import { PastillesDuBien } from './PastillesDuBien';
import { PropertyPrice } from './PropertyContactActions';
import { PropertyReferenceEtVues } from './PropertyReferenceEtVues';
import { PropertySpecsInline } from './PropertySpecsInline';

interface PropertyHeaderProps {
  property: PropertyDetail;
  onToggleFavorite: () => void;
  onShare: () => void;
  isFavorite: boolean;
}

export function PropertyHeader({ property, onToggleFavorite, onShare, isFavorite }: PropertyHeaderProps) {
  const t = useTranslations('propertyDetail');
  const fmt = useFormatteurs();

  return (
    <header className="flex items-start justify-between gap-3 lg:gap-8">
      {/* `flex` et `gap` : une rangée masquée à cette largeur ne laisse pas d'écart. */}
      <div className="flex min-w-0 flex-col gap-2">
        {/* TCK-2501 — le prix d'abord, sous `lg` : la carte de réservation le porte en bureau. */}
        <PropertyPrice
          property={property}
          className="lg:hidden text-[1.75rem] leading-none tracking-tight"
          periodeClassName="text-base tracking-normal"
        />
        <h1 className="font-display text-xl font-semibold tracking-tight text-foreground leading-tight text-balance md:text-3xl">
          {property.title}
        </h1>
        {/* TCK-3850 — au téléphone, l'essentiel seul : le lieu, la note, puis les caractéristiques en une
            ligne. Les pastilles sont sur la photo, la référence et les vues au pied des caractéristiques. */}
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground tabular-nums">
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-4 shrink-0" aria-hidden />
              <span>{formatAddressShort(property.location, { fallback: property.location.full })}</span>
            </span>
            {property.average_rating !== null && property.reviews_count > 0 && (
              <span className="inline-flex items-center gap-1 md:-order-1">
                <Star className="size-4 fill-current text-primary" aria-hidden />
                <span className="font-medium text-foreground">{fmt.nombre(property.average_rating, NOTE)}</span>
                <span className="text-muted-foreground">{t('reviewsCount', { count: property.reviews_count })}</span>
              </span>
            )}
            <PropertyReferenceEtVues property={property} className="hidden md:inline" />
          </div>
          <PropertySpecsInline property={property} />
        </div>
        {/* Dès `lg`, le contrat est dans la carte de réservation : s'il était seul, la rangée s'efface. */}
        <div
          data-slot="pastilles-sous-le-titre"
          className="hidden flex-wrap items-center gap-2 md:flex lg:not-has-[>:not([data-contrat])]:hidden"
        >
          <PastillesDuBien property={property} />
        </div>
      </div>

      {/* TCK-2503, TCK-3850 — au téléphone, les trois gestes sont sur la photo (`GestesSurPhoto`). */}
      <div data-slot="gestes-sous-le-titre" className="hidden shrink-0 items-center gap-1 md:flex">
        <Button
          variant="ghost"
          size="sm"
          onClick={onShare}
          aria-label={t('shareAria')}
          className="gap-2"
        >
          <Share2 className="size-4" aria-hidden />
          <span>{t('share')}</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={onToggleFavorite}
          aria-label={isFavorite ? t('removeFavorite') : t('addFavorite')}
          aria-pressed={isFavorite}
          className="gap-2"
        >
          <Heart
            // TCK-2503 — le cœur plein est terracotta (`--primary`) partout, comme `FavoriteButton`.
            className={`size-4 ${isFavorite ? 'fill-current text-primary' : ''}`}
            aria-hidden
          />
          <span>{isFavorite ? t('favoriteSavedShort') : t('favoriteAddShort')}</span>
        </Button>
        {/*
          Ajouter au comparateur DEPUIS LA FICHE — le chemin manquait, alors que l'état
          vide de `/compare` promettait déjà « depuis la liste ou la fiche d'un bien ».
          Jusqu'ici il fallait revenir à une liste de résultats pour sélectionner un bien
          qu'on était en train de lire.

          ⚠ EN DERNIER, après Partager et Favori : c'est l'ordre des cartes de liste
          (favori puis comparateur), et un utilisateur ne réapprend pas une rangée
          d'actions parce qu'il a changé d'écran.
        */}
        <CompareToggleAction
          propertyId={property.id}
          preview={{
            title: property.title,
            slug: property.slug,
            photo: property.main_photo_url,
          }}
        />
      </div>
    </header>
  );
}
