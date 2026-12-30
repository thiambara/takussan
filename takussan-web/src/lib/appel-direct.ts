import { origineApi } from '@/lib/config-publique';
import { cheminParLeRelais, passeParLeRelais } from '@/lib/impersonation';

/**
 * TCK-3176 (P254.04) — l'adresse et l'autorisation d'un `fetch` que `apiRequest` ne peut pas porter : un
 * fichier lu en blob, un envoi `keepalive`. La règle est la sienne : pendant une session d'impersonation,
 * le relais same-origin et aucun `Authorization`, même si la page tient encore le jeton de l'opérateur ;
 * sinon l'API, avec le jeton de la page.
 *
 * @param chemin chemin de l'API, `/api` COMPRIS (`/api/leases/12/contract/pdf`)
 */
export function appelDirect(chemin: string, jeton: string | null | undefined): { readonly url: string; readonly autorisation: Record<string, string> } {
  const relais = passeParLeRelais(jeton) ? cheminParLeRelais(chemin) : null;
  if (relais) return { url: relais, autorisation: {} };
  return { url: `${origineApi()}${chemin}`, autorisation: jeton ? { Authorization: `Bearer ${jeton}` } : {} };
}
