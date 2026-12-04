import { TAILLE_IMAGE_DE_PARTAGE, TYPE_IMAGE_DU_SITE, imageDuSite } from '@/lib/partage/image-de-partage';

/**
 * L'image de partage par défaut du site public — TCK-759 (P09.03).
 *
 * Next la pose en `og:image` (et, par report, en `twitter:image`) sur toute page de
 * `[locale]/(public)` qui ne déclare pas ses propres `openGraph.images` : l'accueil, les listes,
 * les annuaires. Les fiches et les profils ont la leur (TCK-3023).
 *
 * Elle est générée depuis le logo (décision du porteur) : le symbole « lever de toit » de
 * `SymboleTakussan`, mêmes tracés (`RAYONS`), et le nom, sur la tuile d'encre d'`icon.svg` —
 * toit, horizon et nom en lin, rayons en terracotta. Aucun texte d'autre : ni slogan, ni image
 * par ville (refusée par la décision). Les couleurs sont écrites en clair parce que Satori ne
 * lit pas les jetons CSS ; ce sont celles de `globals.css` (`--foreground`, `--background`,
 * `--primary`).
 *
 * TCK-3023 — le rendu vit dans `@/lib/partage/image-de-partage` (`imageDuSite`) : il est aussi le
 * REPLI de toute image de partage de fiche ou de profil qui ne peut pas se générer.
 */
export const alt = 'Takussan';
export const size = TAILLE_IMAGE_DE_PARTAGE;
export const contentType = TYPE_IMAGE_DU_SITE;

export default function Image() {
  return imageDuSite();
}
