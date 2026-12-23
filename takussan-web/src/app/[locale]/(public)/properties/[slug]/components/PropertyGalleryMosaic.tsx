'use client';
import Image, { getImageProps } from 'next/image';
import { preload } from 'react-dom';
import { useTranslations } from 'next-intl';
import { Grid3x3, ImageOff } from 'lucide-react';
import type { PropertyPhoto } from '@/types/property';

interface PropertyGalleryMosaicProps {
  photos: PropertyPhoto[];
  title: string;
  onOpenLightbox: (startIndex: number) => void;
}

interface TileProps {
  photo: PropertyPhoto;
  alt: string;
  index: number;
  sizes: string;
  className?: string;
  onOpen: (index: number) => void;
}

/**
 * TCK-1088 (P69.06) — aucune tuile n'est `priority` (TCK-3019 : la première est préchargée au bureau
 * seulement, cf. `prechargerAuBureau`). La fiche monte AUSSI `PropertyMobileGallery`
 * (`md:hidden`), qui précharge sa première photo : avec la mosaïque, le `<head>` portait deux
 * préchargements de la même photo, demandée deux fois. Un seul par fiche, sur la galerie mobile
 * (décision du porteur) ; la mosaïque garde le chargement ordinaire.
 */
function Tile({ photo, alt, index, sizes, className, onOpen }: TileProps) {
  if (index === 0) prechargerAuBureau(photo, alt, sizes);
  return (
    <button
      type="button"
      onClick={() => onOpen(index)}
      className={`relative group overflow-hidden ${className ?? ''}`}
    >
      <Image
        src={photo.full}
        alt={alt}
        fill
        sizes={sizes}
        className="object-cover group-hover:scale-[1.02] transition-transform duration-300"
      />
    </button>
  );
}

/**
 * `sizes` de la mosaïque — **mesurés le 2026-08-24, viewport 1920 × 1000**.
 *
 * La mosaïque raisonnait en `vw` (`50vw`, `25vw`, `60vw`, `40vw`) alors qu'elle vit
 * dans `max-w-7xl px-4 sm:px-6 lg:px-8` : au-delà de 1280 px le conteneur est figé à
 * **1216 px** et un `vw` n'y décrit plus rien. Relevé sur une fiche à 5 photos :
 *
 * | tuile | occupée à l'écran | `sizes` déclaré | largeur demandée |
 * |---|---|---|---|
 * | grande (`col-span-2 row-span-2`) | 604 px | `50vw` → 960 px | **w=1920** |
 * | petite (1 colonne) | 298 px | `25vw` → 480 px | **w=1080** |
 *
 * La grande tuile est l'image LCP de la fiche : elle demandait plus du triple de ce
 * qu'elle affiche, sur la requête qui décide du ressenti de la page.
 *
 * Géométrie : grille `grid-cols-4` à gouttière `gap-2` (8 px). Une colonne vaut
 * `(L − 3 × 8) / 4`, une tuile sur deux colonnes `2 × colonne + 8`. Avec L = 1216 px
 * une fois plafonné : 298 px et 604 px — ce que la mesure rend exactement. En
 * dessous de 1280 px, L = viewport − rembourrage, d'où les valeurs en `vw`.
 *
 * La mosaïque est `hidden md:grid` : aucun palier en dessous de 768 px n'est utile
 * ici — c'est `PropertyMobileGallery` qui sert, et son `100vw` est juste.
 *
 * ⚠ **TCK-356 — ces `sizes` ne servaient à rien tant que la SOURCE plafonnait.**
 * Les tuiles lisaient `photo.preview`, une conversion de 800 × 600 : demander
 * 1216 px à une source de 800 px rend une image agrandie, pas une image nette.
 * Elles lisent désormais `photo.full` (jusqu'à 1600 px). Les deux vont ensemble —
 * un `sizes` juste sur une source trop petite ne se voit dans aucun outil, l'image
 * est simplement floue.
 *
 * `full` pour TOUTES les tuiles, y compris les petites que `preview` couvrait :
 * `next/image` négocie de toute façon la largeur émise via `sizes`, donc les octets
 * envoyés au visiteur sont les mêmes, et une source unique par composant ne se
 * désynchronise pas de la mise en page au prochain remaniement de la grille.
 */
const TUILE_LARGE = '(max-width: 1279px) 48vw, 604px';
const TUILE_PETITE = '(max-width: 1279px) 24vw, 298px';

/** Disposition à deux photos : `grid-cols-[60fr_40fr]`, soit 725 px / 483 px au plafond. */
const TUILE_60 = '(max-width: 1279px) 58vw, 725px';
const TUILE_40 = '(max-width: 1279px) 39vw, 483px';

/** Le seuil `md` de Tailwind (48rem, racine à 16 px à toute largeur) : celui du `hidden md:block` qui monte la mosaïque. */
const AU_BUREAU = '(min-width: 768px)';

/**
 * TCK-3019 (ADR-0141, AC3) — la photo principale est l'image PRIORITAIRE au bureau, sans rien coûter au
 * téléphone ni revenir sur TCK-1088.
 *
 * Ni `priority` ni `loading="eager"` sur la tuile : la mosaïque est rendue aussi sur téléphone, cachée
 * (`hidden md:block`). `priority` y ajouterait un second préchargement sans condition (celui de
 * `next/image` ne porte pas de `media`), et une image `eager` cachée est téléchargée quand même. Le
 * préchargement est donc posé à la main, borné par `media` : le `<link rel="preload" fetchpriority="high">`
 * du `<head>` ne part qu'au-delà de `md`, avec le `srcset` et les `sizes` que `next/image` calcule pour la
 * tuile (même loader) — l'image affichée, chargée ensuite, reprend la même réponse. Au téléphone, seule
 * la galerie du téléphone précharge, comme avant.
 */
function prechargerAuBureau(photo: PropertyPhoto, alt: string, sizes: string): void {
  const { props } = getImageProps({ src: photo.full, alt, fill: true, sizes });
  preload(props.src, {
    as: 'image',
    imageSrcSet: props.srcSet,
    imageSizes: props.sizes,
    fetchPriority: 'high',
    media: AU_BUREAU,
  });
}

/**
 * Photo unique : la tuile occupe TOUTE la largeur du conteneur et, contrairement à
 * la mosaïque, n'est pas `hidden md:grid` — elle sert aussi sur mobile.
 * L'ancien `66vw` sous-estimait le besoin de 30 % à 1280 px (845 px déclarés pour
 * 1216 px occupés), ce qui rend flou au lieu de rendre lourd.
 */
const TUILE_PLEINE = '(max-width: 1279px) 95vw, 1216px';

export function PropertyGalleryMosaic({ photos, title, onOpenLightbox }: PropertyGalleryMosaicProps) {
  const t = useTranslations('propertyDetail');

  if (photos.length === 0) {
    return (
      // Un repli de 16:7 mesurait 532 px de haut à 1366 px — un écran entier de vide avant le
      // prix. Une bande basse suffit à dire qu'il n'y a pas de photo (revue design du 2026-09-16).
      <div className="h-48 lg:h-56 rounded-xl bg-muted flex flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
        <ImageOff className="size-6" strokeWidth={1.5} aria-hidden="true" />
        {t('gallery.noPhotoAvailable')}
      </div>
    );
  }

  if (photos.length === 1) {
    return (
      <Tile
        photo={photos[0]}
        alt={title}
        index={0}
        sizes={TUILE_PLEINE}
        onOpen={onOpenLightbox}
        className="w-full aspect-[16/7] rounded-xl"
      />
    );
  }

  // Helper alt builder.
  const altOf = (i: number) => (i === 0 ? title : `${title} - photo ${i + 1}`);

  return (
    <div className="relative">
      <div
        className={`hidden md:grid gap-2 aspect-[160/63] ${
          photos.length === 2
            ? 'grid-cols-[60fr_40fr]'
            : 'grid-cols-4 grid-rows-2'
        }`}
      >
        {photos.length === 2 && (
          <>
            <Tile photo={photos[0]} alt={altOf(0)} index={0} sizes={TUILE_60} onOpen={onOpenLightbox} className="rounded-l-xl" />
            <Tile photo={photos[1]} alt={altOf(1)} index={1} sizes={TUILE_40} onOpen={onOpenLightbox} className="rounded-r-xl" />
          </>
        )}

        {photos.length === 3 && (
          <>
            <Tile
              photo={photos[0]}
              alt={altOf(0)}
              index={0}
              sizes={TUILE_LARGE}
              onOpen={onOpenLightbox}
              className="col-span-2 row-span-2 rounded-l-xl"
            />
            <Tile
              photo={photos[1]}
              alt={altOf(1)}
              index={1}
              sizes={TUILE_LARGE}
              onOpen={onOpenLightbox}
              className="col-span-2 rounded-tr-xl"
            />
            <Tile
              photo={photos[2]}
              alt={altOf(2)}
              index={2}
              sizes={TUILE_LARGE}
              onOpen={onOpenLightbox}
              className="col-span-2 rounded-br-xl"
            />
          </>
        )}

        {photos.length === 4 && (
          <>
            <Tile
              photo={photos[0]}
              alt={altOf(0)}
              index={0}
              sizes={TUILE_LARGE}
              onOpen={onOpenLightbox}
              className="col-span-2 row-span-2 rounded-l-xl"
            />
            <Tile
              photo={photos[1]}
              alt={altOf(1)}
              index={1}
              sizes={TUILE_LARGE}
              onOpen={onOpenLightbox}
              className="col-span-2 rounded-tr-xl"
            />
            <Tile photo={photos[2]} alt={altOf(2)} index={2} sizes={TUILE_PETITE} onOpen={onOpenLightbox} />
            <Tile photo={photos[3]} alt={altOf(3)} index={3} sizes={TUILE_PETITE} onOpen={onOpenLightbox} className="rounded-br-xl" />
          </>
        )}

        {photos.length >= 5 && (
          <>
            <Tile
              photo={photos[0]}
              alt={altOf(0)}
              index={0}
              sizes={TUILE_LARGE}
              onOpen={onOpenLightbox}
              className="col-span-2 row-span-2 rounded-l-xl"
            />
            <Tile photo={photos[1]} alt={altOf(1)} index={1} sizes={TUILE_PETITE} onOpen={onOpenLightbox} />
            <Tile photo={photos[2]} alt={altOf(2)} index={2} sizes={TUILE_PETITE} onOpen={onOpenLightbox} className="rounded-tr-xl" />
            <Tile photo={photos[3]} alt={altOf(3)} index={3} sizes={TUILE_PETITE} onOpen={onOpenLightbox} />
            <Tile photo={photos[4]} alt={altOf(4)} index={4} sizes={TUILE_PETITE} onOpen={onOpenLightbox} className="rounded-br-xl" />
          </>
        )}
      </div>

      <button
        type="button"
        onClick={() => onOpenLightbox(0)}
        className="absolute bottom-4 right-4 hidden md:inline-flex items-center gap-2 rounded-md bg-card/95 px-4 py-2 text-sm font-medium text-foreground shadow-md backdrop-blur hover:bg-card transition-colors"
      >
        <Grid3x3 className="size-4" aria-hidden />
        {t('gallery.viewAll', { count: photos.length })}
      </button>
    </div>
  );
}
