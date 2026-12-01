import { cheminDuLieu } from '@/lib/places/lieux';
import { resoudreLieuParNoms } from '@/lib/queries/places';

export type LienDeLieu = { readonly libelle: string; readonly href: string };

/**
 * Les liens « Quartiers de <ville> » d'une page de ville de la liste — TCK-916 (P35.02), puis TCK-3028.
 *
 * Décision du porteur : chaque lien vise « une canonique présente au sitemap ». Depuis TCK-3028, ce sont les
 * pages de quartier `/places/{ville}/{quartier}` que l'API déclare indexables (`neighborhoods[].indexable`),
 * c'est-à-dire exactement celles que la source « lieux » du sitemap annonce — et plus `/properties?city=…`,
 * qui redirige désormais en 301 vers elles.
 *
 * Ville non résolue par l'API, ou sans quartier indexable : aucun lien, le bloc n'est pas rendu.
 */
export async function liensDesQuartiers(ville: string): Promise<readonly LienDeLieu[]> {
  const lieu = await resoudreLieuParNoms(ville);
  if (!lieu) return [];
  return (lieu.ville.neighborhoods ?? [])
    .filter((q) => q.indexable)
    .map((q) => ({ libelle: q.name, href: cheminDuLieu({ ville: lieu.ville.slug, quartier: q.slug }) }))
    .sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr'));
}
