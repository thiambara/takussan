import { MutationCache, QueryClient } from '@tanstack/react-query';
import { meCapabilityKeys } from '@/hooks/useCan';
import { ApiError } from './api';
import { marquerUneEcriture } from './marque-d-ecriture';
import { natureDeLErreur } from './nature-de-l-erreur';

/**
 * Default `QueryClient` configuration for Takussan.
 *
 * - 5 minute stale time (TCK-057 spec) — callers override per-query when
 *   fresher/staler data is needed.
 * - One retry by default, but skip retries on 4xx responses (client errors
 *   rarely recover by retrying).
 * - `refetchOnWindowFocus` stays on, `refetchOnReconnect` stays on — both are
 *   cheap with the 5-min stale time.
 * - TCK-1479 (P113.03) — `networkMode: 'always'` pour les SEULES mutations : hors ligne, une
 *   écriture part tout de suite et échoue en erreur réseau, par le chemin d'erreur de l'écran.
 *   Sous le défaut `online`, elle restait suspendue sans le dire puis partait seule au retour du
 *   réseau — l'initiation d'un paiement redirigeait alors chez le fournisseur, minutes plus tard.
 *   Les lectures gardent `online` : elles reprennent d'elles-mêmes, sans effet de bord.
 * - TCK-3168 (P262.09) — un geste refusé (403) périme les capacités : `useCan` les garde 5 minutes, et le
 *   bouton d'un droit retiré restait offert. `cancelRefetch: false` : des gestes refusés ensemble partagent la
 *   lecture déjà partie. Une lecture refusée n'est pas un geste : elle ne passe pas ici, donc rien ne boucle.
 * - TCK-3948 (P322.08, ADR-0149) — un geste réussi pose la marque que `RelectureAuRetour` lit au retour. Une action
 *   serveur REND son refus (`{ ok: false }`) au lieu de le lever : elle n'a rien écrit, elle ne marque pas.
 */
export function createQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    mutationCache: new MutationCache({
      onSuccess: (resultat) => {
        if ((resultat as { ok?: unknown } | null | undefined)?.ok !== false) marquerUneEcriture();
      },
      onError: (error) => {
        // Sans attendre : l'écran dit le refus tout de suite, la relecture suit.
        if (natureDeLErreur(error) === 'refus') {
          void client.invalidateQueries({ queryKey: meCapabilityKeys.all }, { cancelRefetch: false });
        }
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 5 * 60 * 1000,
        gcTime: 30 * 60 * 1000,
        retry: (failureCount, error) => {
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
            return false;
          }
          return failureCount < 1;
        },
      },
      mutations: {
        retry: false,
        networkMode: 'always',
      },
    },
  });
  return client;
}
