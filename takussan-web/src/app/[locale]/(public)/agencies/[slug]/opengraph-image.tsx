import { isLocale } from '@/i18n/config';
import { carteDAgence } from '@/lib/partage/cartes-de-partage';
import { TAILLE_IMAGE_DE_PARTAGE, TYPE_IMAGE_DE_PARTAGE, imageDePartage } from '@/lib/partage/image-de-partage';
import { getAgency } from '@/lib/queries/public-agency';

/**
 * L'image de partage d'une agence — TCK-3023 : son logo, son nom, sa ville, ses biens et sa note.
 * Même lecture que la page (`getAgency`) ; introuvable ou API en panne → l'image du site.
 */
export const alt = 'Takussan';
export const size = TAILLE_IMAGE_DE_PARTAGE;
export const contentType = TYPE_IMAGE_DE_PARTAGE;

export default async function Image({ params }: { readonly params: Promise<{ locale: string; slug: string }> }) {
  const { locale: brut, slug } = await params;
  const locale = isLocale(brut) ? brut : 'fr';
  const resultat = await getAgency(slug, locale);
  return imageDePartage(resultat.etat === 'trouve' ? await carteDAgence(resultat.agence, locale) : null);
}
