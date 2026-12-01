import { cache } from 'react';

import { ApiError, apiFetch } from '@/lib/api';
import { cheminApi, requete } from '@/lib/chemin-api';
import { DEFAULT_LOCALE } from '@/i18n/config';
import type { ReponseDeLIndice } from '@/lib/indice/indice';

/**
 * TCK-3032 — la lecture de `GET /api/public/market-index` (TCK-3031), dernière période publiée.
 *
 * Cache de données PARTAGÉ cinq minutes, comme l'API (`cache.headers:public;max_age=300`) : le corps ne
 * varie ni avec l'appelant ni avec la langue (`DEFAULT_LOCALE`). Un instantané se fige une fois par mois.
 *
 * ⚠ Ce module ne filtre rien : ce qui s'affiche passe par `casesPubliees()` (`@/lib/indice/indice`).
 */
export const FRAICHEUR_INDICE_SECONDES = 300;

export type ResultatDeLIndice =
  | { readonly etat: 'trouve'; readonly reponse: ReponseDeLIndice }
  /** Le lieu n'a pas de page (404 de l'API) : aucune case à montrer, sans panne. */
  | { readonly etat: 'introuvable' }
  | { readonly etat: 'indisponible' };

/** L'indice entier (`lieu` absent) ou celui d'un lieu (`dakar`, `dakar/mermoz`), une fois par requête. */
export const lireIndice = cache(async (lieu: string | null): Promise<ResultatDeLIndice> => {
  try {
    const chemin = lieu
      ? cheminApi`/public/market-index${requete(new URLSearchParams({ place: lieu }))}`
      : '/public/market-index';
    const reponse = await apiFetch<ReponseDeLIndice>(
      chemin,
      { next: { revalidate: FRAICHEUR_INDICE_SECONDES } } as RequestInit,
      { locale: DEFAULT_LOCALE, partage: true },
    );
    return { etat: 'trouve', reponse };
  } catch (err: unknown) {
    if (err instanceof ApiError && err.status === 404) return { etat: 'introuvable' };
    console.error(`[indice] /public/market-index${lieu ? `?place=${lieu}` : ''} : `, err);
    return { etat: 'indisponible' };
  }
});
