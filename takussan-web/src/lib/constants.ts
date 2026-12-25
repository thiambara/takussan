export const AUTH_COOKIE_NAME = 'auth_token';

/**
 * P316.05 (TCK-3718) — l'adresse demandée (chemin et requête), que le proxy pose sur la REQUÊTE : une mise en page ne la
 * connaît pas, et la connexion doit y ramener. Toujours écrasée : ce que le client écrit sous ce nom ne passe pas.
 */
export const ENTETE_ADRESSE_DEMANDEE = 'x-adresse-demandee';
