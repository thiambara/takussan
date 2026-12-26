import type { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * ADR-0155 § 3 (TCK-3924) — l'attente NOMMÉE d'une relecture, pour un écran qui ne passe pas par `useApiMutation` (dont
 * l'option est `attendreLaRelecture`). Le succès se dit et le dialogue se ferme dès la réponse, la relecture suit sans être
 * attendue (`void client.invalidateQueries(…)`) : seul un écran qui agit sur les données neuves l'attend, sa raison écrite à
 * côté. Gardé par `src/test/__tests__/relecture-attendue-avant-le-succes.test.ts`.
 */
export async function attendreLaRelecture(client: QueryClient, ...cles: readonly QueryKey[]): Promise<void> {
  await Promise.all(cles.map((queryKey) => client.invalidateQueries({ queryKey })));
}
