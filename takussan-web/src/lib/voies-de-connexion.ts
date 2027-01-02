import { apiFetch, apiRequest } from './api';
import type { OAuthProviderAvailability } from './auth';

/**
 * TCK-4105 — ce que `GET /api/auth/oauth/providers` ouvre comme voies d'entrée : le numéro (`phone_login`, ADR-0033) et
 * les fournisseurs. Trois composants de la porte le demandaient chacun pour soi, après l'hydratation : au téléphone, le
 * formulaire e-mail cédait sa place au numéro 3,8 s après la page. Le serveur le lit désormais avec elle
 * (`VoiesDeConnexionProvider`) ; ailleurs, le navigateur ne le lit qu'une fois.
 */
export interface VoiesDeConnexion {
  readonly telephone: boolean;
  readonly fournisseurs: readonly OAuthProviderAvailability[];
}

const FRAICHEUR_SECONDES = 60;

type Reponse = { data?: { phone_login?: unknown; providers?: OAuthProviderAvailability[] } };

const lues = (res: Reponse | null | undefined): VoiesDeConnexion => ({
  telephone: res?.data?.phone_login === true,
  fournisseurs: res?.data?.providers ?? [],
});

/** Pour un rendu du serveur : partagée une minute entre les visiteurs, `null` quand l'API ne répond pas. */
export function voiesDeConnexionDuServeur(): Promise<VoiesDeConnexion | null> {
  const partage = { next: { revalidate: FRAICHEUR_SECONDES } } as RequestInit;
  return apiFetch<Reponse>('/auth/oauth/providers', partage, { partage: true }).then(lues, () => null);
}

let enCours: Promise<VoiesDeConnexion> | null = null;

/** Dans le navigateur : une seule requête pour tous ceux qui demandent en même temps. */
export function voiesDeConnexion(): Promise<VoiesDeConnexion> {
  enCours ??= apiRequest<Reponse>('/api/auth/oauth/providers')
    .then(lues)
    .finally(() => {
      enCours = null;
    });
  return enCours;
}
