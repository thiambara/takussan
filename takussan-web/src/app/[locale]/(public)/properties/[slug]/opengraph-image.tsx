import { isLocale } from '@/i18n/config';
import { carteDeBien } from '@/lib/partage/cartes-de-partage';
import { TAILLE_IMAGE_DE_PARTAGE, TYPE_IMAGE_DE_PARTAGE, imageDePartage } from '@/lib/partage/image-de-partage';
import { getProperty } from '@/lib/queries/public-property';

/**
 * L'image de partage d'une fiche — TCK-3023 (ADR-0141) : le prix comme sur la fiche, le quartier,
 * la photo. Next la pose en `og:image` (et `twitter:image`) de `/<locale>/properties/<slug>`, à la
 * place de l'image du site.
 *
 * Même lecture que la page (`getProperty`, en cache de données étiqueté par slug) : l'image ne coûte
 * pas un aller-retour de plus à l'API. Un bien introuvable ou une API en panne rendent l'image du
 * site, jamais une erreur.
 */
export const alt = 'Takussan';
export const size = TAILLE_IMAGE_DE_PARTAGE;
export const contentType = TYPE_IMAGE_DE_PARTAGE;

export default async function Image({ params }: { readonly params: Promise<{ locale: string; slug: string }> }) {
  const { locale: brut, slug } = await params;
  const locale = isLocale(brut) ? brut : 'fr';
  const resultat = await getProperty(slug, locale);
  return imageDePartage(resultat.etat === 'trouve' ? await carteDeBien(resultat.bien, locale) : null);
}
