import { CLES_DE_RECHERCHE, SEARCH_FILTER_KEYS, type SearchFilters } from '@/types/search';

/**
 * TCK-340 — troisième définition des clés à ignorer, et la seule des trois qui avait DÉRIVÉ.
 *
 * Elle écartait `page` et `per_page` mais gardait `sort` : le tri finissait donc dans le
 * `criteria` d'une recherche sauvegardée, où il n'a rien à faire — ce n'est pas un critère,
 * c'est une préférence d'affichage, et le digest de notification côté serveur l'apparie contre
 * des biens neufs où l'ordre n'a aucun sens. Les deux autres définitions (`IGNORED_KEYS` et
 * `HIDDEN_FROM_TAGS`) écartaient bien les trois.
 *
 * Le critère est maintenant le RÔLE déclaré dans la table, pas une liste recopiée.
 */
export function filtersToCriteria(filters: SearchFilters): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of CLES_DE_RECHERCHE) {
    if (SEARCH_FILTER_KEYS[key].role !== 'filtre') continue;
    const value = filters[key];
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value) && value.length === 0) continue;
    out[key] = value;
  }
  return out;
}
