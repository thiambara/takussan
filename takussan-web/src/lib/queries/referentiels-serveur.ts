import { apiRequest } from '@/lib/api';
import { cheminApi, requete } from '@/lib/chemin-api';
import { lireToutesLesPages, PAR_PAGE_MAX } from '@/lib/queries/toutes-les-pages';
import type { PaginatedResponse } from '@/types/api';
import type { TagStatus, TagType } from '@/types/tag';

/**
 * TCK-3057 — la liste des équipements et des étiquettes de la console (`GET /api/admin/tags`, TCK-3056), lue côté
 * serveur au jeton de l'OPÉRATEUR (`fetchConsoleTagsAction`). Module sans directive : les actions serveur l'importent.
 *
 * `mergeable` et `deletable` sont rendus par LES règles de la fusion et de la suppression : l'écran n'offre une action
 * que si l'API la dit possible (aucun « Fusionner » qui mènerait à un 422 prévisible).
 *
 * TOUTES les pages (TCK-1749) : la recherche et le sous-filtre restent côté client, sur la liste entière.
 */
export interface EquipementDeConsole {
  readonly id: number;
  readonly name: string;
  readonly slug: string;
  readonly type: TagType;
  readonly icon: string | null;
  readonly color: string | null;
  readonly status: TagStatus | null;
  readonly properties_count: number;
  /** Les fiches clients qui la portent — `null` pour un équipement. */
  readonly clients_count: number | null;
  /** Du catalogue versionné : `tags:sync-catalog` le recrée au déploiement. */
  readonly in_catalog: boolean;
  readonly mergeable: boolean;
  readonly deletable: boolean;
}

export async function fetchAllConsoleTags(token: string): Promise<PaginatedResponse<EquipementDeConsole>> {
  return lireToutesLesPages((page) => {
    const qs = new URLSearchParams({ page: String(page), per_page: String(PAR_PAGE_MAX) });
    return apiRequest<PaginatedResponse<EquipementDeConsole>>(cheminApi`/api/admin/tags${requete(qs)}`, { token });
  });
}
