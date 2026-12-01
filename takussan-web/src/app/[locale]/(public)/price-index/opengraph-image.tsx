import { imageDeLIndice } from '@/lib/partage/image-de-l-indice';
import { TAILLE_IMAGE_DE_PARTAGE, TYPE_IMAGE_DE_PARTAGE } from '@/lib/partage/image-de-partage';

/** TCK-3032 (TCK-3023) — l'image de partage de l'indice ; la méthode a la sienne (`method/opengraph-image.tsx`). */
export const alt = 'Takussan';
export const size = TAILLE_IMAGE_DE_PARTAGE;
export const contentType = TYPE_IMAGE_DE_PARTAGE;

export default imageDeLIndice;
