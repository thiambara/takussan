import type { QueryClient, QueryKey } from '@tanstack/react-query';

import { AGENT_CRM_QUERY_KEY } from '@/lib/queries/agent-crm';
import { agenceKeys, bailleursKeys, biensKeys, choixDuBailKeys, clientsKeys } from '@/lib/queries/cles-des-familles';
import { disponibiliteDuBienKeys } from '@/lib/queries/disponibilite-du-bien';
import { PROPERTY_COLLABORATORS_QUERY_KEY } from '@/lib/queries/property-collaborators';

/**
 * ADR-0150 — ce qu'une écriture périme des lectures du NAVIGATEUR, par famille d'objet : le seul endroit à tenir. Une
 * lecture neuve d'une de ces familles s'y ajoute, et chaque écran cesse de retenir la liste de mémoire. `revalidatePath`
 * et `router.refresh()` ne relisent que la page serveur.
 *
 * `id` : l'objet écrit. Sans lui (créé, supprimé, lot sans détail), seules les listes et les choix se périment.
 */
export const CLES_PERIMEES = {
  bien: (id?: number): QueryKey[] =>
    id === undefined
      ? [biensKeys.all(), choixDuBailKeys.biens()]
      : [
          ...CLES_PERIMEES.bien(),
          choixDuBailKeys.bienNomme(id),
          disponibiliteDuBienKeys.question(id),
          AGENT_CRM_QUERY_KEY.matchingCustomers(id),
          PROPERTY_COLLABORATORS_QUERY_KEY.list(id),
        ],
  /** Les recherches de clients, la journée, le pipeline, le locataire d'un bail ; pour une fiche, ses blocs CRM et son fil. */
  client: (id?: number): QueryKey[] =>
    id === undefined
      ? [clientsKeys.all(), clientsKeys.pipeline(), choixDuBailKeys.clients()]
      : [...CLES_PERIMEES.client(), choixDuBailKeys.client(id), clientsKeys.crm(id), clientsKeys.fil(id)],
  /** La liste des bailleurs, le choix du bailleur d'un bien et d'un reversement, les pièces et l'inventaire de départ. */
  bailleur: () => [bailleursKeys.all()],
  /** Le calcul d'un reversement et les réglages d'une facture suivent l'agence ; pour une agence, sa mise en service. */
  agence: (id?: number): QueryKey[] => [
    agenceKeys.preparationDUnReversement(),
    agenceKeys.reglagesDeFacture(),
    ...(id === undefined ? [] : [agenceKeys.miseEnService(id)]),
  ],
} as const satisfies Record<string, (id?: number) => QueryKey[]>;

export type FamilleEcrite = keyof typeof CLES_PERIMEES;

/** Les clés de plusieurs objets d'une famille ; aucun : celles des listes. */
export function clesPerimees(famille: FamilleEcrite, ids: readonly number[] = []): QueryKey[] {
  const cles = ids.length === 0 ? CLES_PERIMEES[famille]() : ids.flatMap((id) => CLES_PERIMEES[famille](id));
  return [...new Map(cles.map((cle) => [JSON.stringify(cle), cle])).values()];
}

/** Une lecture à l'écran repart tout de suite, les autres à leur prochain montage. La promesse : ces relectures finies. */
export async function perimer(client: QueryClient, famille: FamilleEcrite, ids?: readonly number[]): Promise<void> {
  await Promise.all(clesPerimees(famille, ids).map((queryKey) => client.invalidateQueries({ queryKey })));
}
