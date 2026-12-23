import { isLocale } from '@/i18n/config';
import { carteDAgent } from '@/lib/partage/cartes-de-partage';
import { TAILLE_IMAGE_DE_PARTAGE, TYPE_IMAGE_DE_PARTAGE, imageDePartage } from '@/lib/partage/image-de-partage';
import { getAgent } from '@/lib/queries/public-agent';

/**
 * L'image de partage d'un agent ou d'un propriétaire — TCK-3023 : sa photo, son nom (abrégé pour un
 * propriétaire, TCK-2523), son agence, ses biens et sa note. Même lecture que la page (`getAgent`) ;
 * introuvable ou API en panne → l'image du site.
 */
export const alt = 'Takussan';
export const size = TAILLE_IMAGE_DE_PARTAGE;
export const contentType = TYPE_IMAGE_DE_PARTAGE;

export default async function Image({ params }: { readonly params: Promise<{ locale: string; slug: string }> }) {
  const { locale: brut, slug } = await params;
  const locale = isLocale(brut) ? brut : 'fr';
  const resultat = await getAgent(slug, locale);
  return imageDePartage(resultat.etat === 'trouve' ? await carteDAgent(resultat.agent, locale) : null);
}
