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
 * L'anneau de focus se peint PAR-DESSUS la photo, dans `::after` : le contour du bouton lui-même est recouvert
 * par l'image, positionnée (TCK-3850, vu au navigateur). Vers l'intérieur, car la galerie rogne ses bords ;
 * un filet clair le double pour qu'il se lise sur une photo sombre comme sur une photo rousse.
 */
const ANNEAU =
  'after:pointer-events-none after:absolute after:inset-0 focus-visible:after:outline-3 focus-visible:after:-outline-offset-3 focus-visible:after:outline-ring focus-visible:after:ring-5 focus-visible:after:ring-inset focus-visible:after:ring-card';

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
      className={`relative group overflow-hidden bg-muted outline-none ${ANNEAU} ${className ?? ''}`}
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
 * Les `sizes` — TCK-3850 : la galerie vit à gauche de la carte de décision.
 *
 * Sa largeur, mesurée : 678 px une fois le conteneur plafonné (`max-w-7xl` vaut 72 rem dès `lg`,
 * ADR-0107), soit 1152 − 57,6 de marges − 36 de gouttière − 380 de carte ; entre 1024 et 1152,
 * l'écran moins ces trois-là ; de `md` à `lg`, une seule colonne, l'écran moins 48 px. Une tuile en
 * occupe une `part`. Rien n'est utile sous `md` : `PropertyMobileGallery` y sert, en `100vw`.
 *
 * `partDeMdALg` : de `md` à `lg`, les tuiles se rangent autrement (cf. la galerie plus bas), donc leur part change.
 *
 * ⚠ La part se compte sur ce que l'image DEMANDE, pas sur la largeur de la tuile : sous
 * `object-cover`, une photo 4:3 dans une tuile plus haute que large est mise à l'échelle par la hauteur.
 *
 * ⚠ TCK-356 — toutes les tuiles lisent `photo.full` (1600 px), jamais `preview` (800) : un `sizes`
 * juste sur une source trop petite rend une image floue, sans qu'aucun outil le dise.
 */
function tailles(part: number, partDeMdALg: number): string {
  return `(min-width: 1152px) ${Math.round(678 * part)}px, (min-width: 1024px) calc((100vw - 474px) * ${part}), calc((100vw - 48px) * ${partDeMdALg})`;
}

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

/** Le cadre des photos. De `md` à `lg` la galerie prend toute la largeur : un cadre bas, pour garder le coût d'entrée au premier écran. */
const CADRE = 'aspect-[160/63] lg:aspect-[16/9]';

/** Vignettes de la bande : cinq au plus, le reste derrière « Voir toutes les photos ». */
const VIGNETTES_MAX = 5;

/** De `md` à `lg`, les vignettes tiennent dans deux colonnes de deux rangées. */
const VIGNETTES_DE_MD_A_LG = 4;

/**
 * La galerie à partir de `md` (TCK-3850) : une grande photo, et les autres en bande dessous.
 *
 * La bande partage sa largeur entre les photos restantes, sans jamais de case vide. À deux ou trois
 * photos elle n'en aurait qu'une ou deux, étirées sur 678 × 86 px : les photos restantes se rangent
 * alors à droite de la grande, dans le même cadre.
 *
 * De `md` à `lg`, la carte de décision est SOUS la galerie : une bande de plus la pousserait hors du premier
 * écran. Les vignettes passent à droite de la grande photo, sur deux rangées (la bande est en `contents`, ses
 * tuiles se placent dans la grille du parent) ; à trois, la première tient toute la rangée du haut.
 */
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

  const tuile = (i: number, part: number, partDeMdALg: number, className: string) => (
    <Tile
      key={photos[i].id}
      photo={photos[i]}
      alt={i === 0 ? title : t('gallery.photoAlt', { title, index: i + 1 })}
      index={i}
      sizes={tailles(part, partDeMdALg)}
      onOpen={onOpenLightbox}
      className={className}
    />
  );

  if (photos.length === 1) return tuile(0, 1, 1, `block w-full rounded-xl ${CADRE}`);

  const voirTout = (
    <button
      type="button"
      onClick={() => onOpenLightbox(0)}
      className="absolute bottom-4 right-4 inline-flex items-center gap-2 rounded-md bg-card/95 px-4 py-2 text-sm font-medium text-foreground shadow-md backdrop-blur hover:bg-card transition-colors"
    >
      <Grid3x3 className="size-4" aria-hidden />
      {t('gallery.viewAll', { count: photos.length })}
    </button>
  );

  if (photos.length <= 3) {
    return (
      <div className={`grid grid-cols-3 grid-rows-2 gap-2 ${CADRE}`}>
        {/* Le bouton reste sur la grande photo : sur la petite, il en cachait la moitié. */}
        <div className="relative col-span-2 row-span-2">
          {tuile(0, 0.8, 0.67, 'block size-full rounded-l-xl')}
          {voirTout}
        </div>
        {photos.length === 2 ? (
          tuile(1, 0.75, 0.53, 'row-span-2 rounded-r-xl')
        ) : (
          <>
            {tuile(1, 0.4, 0.33, 'rounded-tr-xl')}
            {tuile(2, 0.4, 0.33, 'rounded-br-xl')}
          </>
        )}
      </div>
    );
  }

  const vignettes = photos.slice(1, 1 + VIGNETTES_MAX);
  const partDeLaBande = Number((1 / vignettes.length).toFixed(2));
  return (
    <div className="grid aspect-[160/63] grid-cols-4 grid-rows-2 gap-2 overflow-hidden rounded-xl lg:flex lg:aspect-auto lg:flex-col">
      <div className="relative col-span-2 row-span-2 lg:aspect-[16/9]">
        {tuile(0, 1, 0.53, 'block size-full')}
        {voirTout}
      </div>
      <div data-slot="bande-de-photos" className="contents lg:grid lg:h-24 lg:auto-cols-fr lg:grid-flow-col lg:gap-2">
        {vignettes.map((_, i) => {
          const enLargeur = vignettes.length === 3 && i === 0;
          const placement = enLargeur ? 'col-span-2 lg:col-span-1' : i >= VIGNETTES_DE_MD_A_LG ? 'hidden lg:block' : '';
          return tuile(i + 1, partDeLaBande, enLargeur ? 0.5 : 0.26, `min-w-0 ${placement}`);
        })}
      </div>
    </div>
  );
}
