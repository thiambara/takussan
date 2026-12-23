import { imageDuLieu } from '@/lib/partage/image-du-lieu';
import { TAILLE_IMAGE_DE_PARTAGE, TYPE_IMAGE_DE_PARTAGE } from '@/lib/partage/image-de-partage';

/** TCK-3028 (TCK-3023) — l'image de partage d'une page de lieu : même lecture que la page. */
export const alt = 'Takussan';
export const size = TAILLE_IMAGE_DE_PARTAGE;
export const contentType = TYPE_IMAGE_DE_PARTAGE;

export default imageDuLieu;
