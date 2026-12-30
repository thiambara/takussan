import { type ContratDeLieu, cheminDuLieu, pageIndexable } from './places/lieux';
import type { LieuResolu } from './queries/places';
import type { PropertyDetail } from '@/types/property';

/**
 * Les chemins des maillons de lieu du fil d'Ariane d'une fiche — TCK-839, P35.05, puis TCK-3028.
 *
 * Depuis TCK-3028 (ADR-0141 § 1), ils visent les PAGES DE LIEU `/places/…`, et plus `/properties?city=…` (qui
 * redirige en 301 vers elles). La page les calcule côté serveur à partir du lieu que l'API a résolu
 * (`resoudreLieuParNoms`) : fonctions PURES, qui ne posent un lien que vers une page que l'API déclare
 * indexable — la règle de TCK-839 : *pas de lien que le moteur verrait désavoué*.
 *
 * ⚠ Ce module n'est importé que par la `page.tsx` (serveur) : le fil d'Ariane est aussi rendu par un composant
 * client (`PropertyBreadcrumb`), qui ne reçoit que les chaînes.
 */

/** Le chemin du maillon de quartier, ou `undefined` s'il doit rester un libellé. */
export function hrefDuQuartier(property: PropertyDetail, lieu: LieuResolu | null): string | undefined {
  if (!property.location.city || !property.location.quarter || !lieu?.quartier) return undefined;
  if (!lieu.quartier.indexable) return undefined;
  return cheminDuLieu({ ville: lieu.ville.slug, quartier: lieu.quartier.slug });
}

/**
 * TCK-3128 (ADR-0141 § 2) — la page de contrat qui LISTE ce bien : une location à la nuit ou à la semaine est un
 * séjour court. Même partage que `App\Services\Places\CompteursDuLieu::definitions()`.
 */
function segmentDuContrat({ contract_type, rent_period }: PropertyDetail): ContratDeLieu {
  if (contract_type !== 'rent') return 'sale';
  return rent_period === 'daily' || rent_period === 'weekly' ? 'short-stay' : 'rent';
}

/**
 * P35.05 — le chemin du maillon de VILLE : « Louer › Dakar » mène aux locations de Dakar (`/places/dakar/rent`)
 * ou à ses séjours courts (`/places/dakar/short-stay`) quand cette facette est indexable, sinon à la page de la
 * ville si ELLE l'est, sinon `null` (un libellé).
 * `undefined` pour un bien sans ville (pas de maillon).
 */
export function hrefDeLaVille(property: PropertyDetail, lieu: LieuResolu | null): string | null | undefined {
  if (!property.location.city) return undefined;
  if (!lieu) return null;
  const contrat = segmentDuContrat(property);
  if (pageIndexable(lieu.ville, contrat)) return cheminDuLieu({ ville: lieu.ville.slug, contrat });
  return lieu.ville.indexable ? cheminDuLieu({ ville: lieu.ville.slug }) : null;
}
