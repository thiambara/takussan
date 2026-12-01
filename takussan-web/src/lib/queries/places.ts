import { cache } from 'react';

import { ApiError, apiFetch } from '@/lib/api';
import { cheminApi } from '@/lib/chemin-api';
import { DEFAULT_LOCALE } from '@/i18n/config';
import { FRAICHEUR_SITEMAP } from '@/lib/queries/sitemap-catalogue';
import {
  type LieuDto,
  type LieuDuSitemap,
  type QuartierDeLaVille,
  cheminDepuisLaVille,
  slugDeNom,
} from '@/lib/places/lieux';

/**
 * TCK-3028 (ADR-0141 § 1) — les lectures des pages de lieu, sur les endpoints de TCK-3026.
 *
 * Cache de données PARTAGÉ, comme la recherche de TCK-3019 : la réponse ne dépend que du chemin et de la
 * langue (`Accept-Language`, dans la clé). Une minute : c'est le retard maximal d'un texte publié ou retiré
 * sur la page — l'API ne met pas le texte en cache, le front ne le garde pas plus longtemps que la liste.
 */
export const FRAICHEUR_LIEU_SECONDES = 60;

/** Trois issues, comme `getAgency` : un 404 amont SEUL fait un 404 ; toute autre panne, une page `noindex`. */
export type ResultatDuLieu =
  | { readonly etat: 'trouve'; readonly lieu: LieuDto }
  | { readonly etat: 'introuvable' }
  | { readonly etat: 'indisponible' };

/** Un lieu (`show`), une fois par requête HTTP et par langue (`cache()` : clé = arguments). */
export const lireLieu = cache(
  async (ville: string, quartier: string | null, locale: string): Promise<ResultatDuLieu> => {
    try {
      const chemin = quartier
        ? cheminApi`/public/places/${ville}/${quartier}`
        : cheminApi`/public/places/${ville}`;
      const reponse = await apiFetch<{ readonly data: LieuDto }>(
        chemin,
        { next: { revalidate: FRAICHEUR_LIEU_SECONDES } } as RequestInit,
        { locale, partage: true },
      );
      return { etat: 'trouve', lieu: reponse.data };
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 404) return { etat: 'introuvable' };
      console.error(`[lieu] /places/${ville}${quartier ? `/${quartier}` : ''} : `, err);
      return { etat: 'indisponible' };
    }
  },
);

/** Les lieux et facettes indexables (`GET /api/public/places`) : la source « lieux » du sitemap. Lève sur panne. */
export async function listerLieuxDuSitemap(): Promise<readonly LieuDuSitemap[]> {
  const reponse = await apiFetch<{ readonly data: readonly LieuDuSitemap[] }>(
    '/public/places',
    { next: { revalidate: FRAICHEUR_SITEMAP } } as RequestInit,
    { locale: DEFAULT_LOCALE, partage: true },
  );
  return reponse.data;
}

/** Un lieu nommé (ville, quartier) RÉSOLU par l'API : la ville et, le cas échéant, son quartier. */
export type LieuResolu = {
  readonly ville: LieuDto;
  readonly quartier: QuartierDeLaVille | null;
};

/**
 * Les NOMS d'un lieu (`Dakar`, `Mermoz` — ceux d'une adresse ou du domaine de la liste) → le lieu servi par
 * l'API, ou `null`. Le slug de la ville est DEVINÉ (`slugDeNom`) puis confirmé par le nom que l'API rend ;
 * le quartier est cherché parmi les quartiers approuvés de la ville. Un homonyme suffixé de sa région, un
 * quartier libre ou fusionné : `null` — pas de lien plutôt qu'un lien vers un 404.
 */
export async function resoudreLieuParNoms(ville: string, quartier?: string | null): Promise<LieuResolu | null> {
  const slug = slugDeNom(ville);
  if (slug === '') return null;
  const resultat = await lireLieu(slug, null, DEFAULT_LOCALE);
  if (resultat.etat !== 'trouve') return null;
  const chemin = cheminDepuisLaVille(resultat.lieu, { ville, quartier });
  if (!chemin) return null;
  const q = chemin.quartier ? (resultat.lieu.neighborhoods ?? []).find((n) => n.slug === chemin.quartier) ?? null : null;
  return { ville: resultat.lieu, quartier: q };
}
