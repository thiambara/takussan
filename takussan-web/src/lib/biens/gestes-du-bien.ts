import { propertyStatusValues } from '@/lib/enums/property';

/** Les clés que l'API sert (`App\Services\Property\GestesDuBien::GESTES`). */
export const GESTES_DU_BIEN = ['update', 'duplicate', 'change_status', 'make_available', 'archive', 'publish', 'unpublish', 'delete'] as const;

/** P257.03 (TCK-3129, ADR-0139) — les gestes que l'API accorde au lecteur sur ce bien ; absent, non offert. */
export type AptitudesDuBien = Readonly<Partial<Record<(typeof GESTES_DU_BIEN)[number], boolean>>>;

interface BienAGestes {
  readonly status?: string | null;
  readonly visibility?: string | null;
  readonly abilities?: AptitudesDuBien;
}

/**
 * Ce que les menus d'un bien proposent, lu dans ses `abilities`. L'API juge les droits et l'état ; l'écran ne
 * choisit que la forme : « Publier » ou « Dépublier » selon la visibilité, et les statuts autres que l'actuel
 * (« Brouillon » et « Archivé » ont leur propre entrée).
 */
export function gestesDuBien({ abilities = {}, status, visibility }: BienAGestes) {
  const enPublic = visibility === 'public';
  // « Disponible » met le bien au catalogue : c'est aussi publier (`UpdateStatusPropertyRequest`).
  const statuts =
    abilities.change_status === true
      ? propertyStatusValues.filter(
          (s) => s !== status && s !== 'draft' && s !== 'archived' && (s !== 'available' || abilities.make_available === true),
        )
      : [];
  return {
    modifier: abilities.update === true,
    dupliquer: abilities.duplicate === true,
    publier: !enPublic && abilities.publish === true,
    depublier: enPublic && abilities.unpublish === true,
    archiver: abilities.archive === true,
    supprimer: abilities.delete === true,
    statuts,
  };
}
