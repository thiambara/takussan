import { carteDeGuide } from '@/lib/guides/carte-de-partage';
import { guideDe } from '@/lib/guides/contenu';
import { estLangueDeGuide } from '@/lib/guides/langues';
import { TAILLE_IMAGE_DE_PARTAGE, TYPE_IMAGE_DE_PARTAGE, imageDePartage } from '@/lib/partage/image-de-partage';

/**
 * L'image de partage d'un guide — TCK-3029 (générateur de TCK-3023) : le thème, le titre, le
 * relecteur et la date. Guide introuvable ou langue sans guide → l'image du site.
 */
export const alt = 'Takussan';
export const size = TAILLE_IMAGE_DE_PARTAGE;
export const contentType = TYPE_IMAGE_DE_PARTAGE;

export default async function Image({ params }: { readonly params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  const guide = estLangueDeGuide(locale) ? await guideDe(slug, locale) : null;
  return imageDePartage(guide ? await carteDeGuide(guide) : null);
}
