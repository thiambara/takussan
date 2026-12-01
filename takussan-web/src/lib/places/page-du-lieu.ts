import { cache } from 'react';

import { pageDemandee, versParametres } from '@/lib/canonique';
import { isLocale, type Locale } from '@/i18n/config';
import { lireLieu } from '@/lib/queries/places';
import { rechercherBiensPublics } from '@/lib/queries/public-search';
import type { SearchResult } from '@/types/search';

import {
  type CheminDeLieu,
  type LieuDto,
  cheminDuLieu,
  compteDeLaPage,
  lireCheminDeLieu,
  pageIndexable,
  rechercheDuLieu,
} from './lieux';

/** Les paramètres d'une page de lieu, à chaque profondeur (`[city]`, `[city]/[s1]`, …). */
export type ParamsDuLieu = {
  readonly locale?: string;
  readonly city: string;
  readonly s1?: string;
  readonly s2?: string;
  readonly s3?: string;
};

export type PropsDuLieu = {
  readonly params: Promise<ParamsDuLieu>;
  readonly searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export type PageDuLieu =
  | { readonly etat: 'introuvable' }
  | { readonly etat: 'indisponible'; readonly locale: Locale; readonly chemin: string }
  | { readonly etat: 'fusionne'; readonly locale: Locale; readonly cible: string }
  | {
      readonly etat: 'trouve';
      readonly locale: Locale;
      readonly lieu: LieuDto;
      /** Le chemin demandé, aux slugs de l'API. */
      readonly demande: CheminDeLieu;
      /** Le chemin de la page sans pagination. */
      readonly cheminDeBase: string;
      /** Le chemin CANONIQUE : la base, plus `?page=N` au-delà de la première (comme `/properties`). */
      readonly chemin: string;
      readonly page: number;
      /** Annonces en ligne de la page selon l'API (jamais le total de la recherche). */
      readonly compte: number;
      /** `null` : aucune recherche (compte nul) ou panne. */
      readonly resultat: SearchResult | null;
      readonly horsIndex: boolean;
    };

/**
 * La page de lieu demandée, lue UNE fois par requête (`generateMetadata` et la page partagent le résultat :
 * `cache()` par chaîne). L'API dit si le lieu existe (404), s'il est fusionné (`canonical`), et s'il
 * s'indexe ; la recherche publique donne les annonces, en cache partagé.
 */
export const chargerPageDuLieu = cache(
  async (city: string, s1: string, s2: string, s3: string, page: number, brut: string): Promise<PageDuLieu> => {
    const locale: Locale = isLocale(brut) ? brut : 'fr';
    const reste = [s1, s2, s3].filter((s) => s !== '');
    const demande = lireCheminDeLieu(city, reste);
    if (!demande) return { etat: 'introuvable' };

    const resultatDuLieu = await lireLieu(demande.ville, demande.quartier ?? null, locale);
    if (resultatDuLieu.etat === 'introuvable') return { etat: 'introuvable' };
    if (resultatDuLieu.etat === 'indisponible') return { etat: 'indisponible', locale, chemin: cheminDuLieu(demande) };

    const lieu = resultatDuLieu.lieu;
    if (lieu.canonical) {
      return {
        etat: 'fusionne',
        locale,
        cible: cheminDuLieu({ ...demande, ville: lieu.canonical.city, quartier: lieu.canonical.neighborhood }),
      };
    }

    const aLesSlugs: CheminDeLieu =
      lieu.type === 'city'
        ? { ...demande, ville: lieu.slug }
        : { ...demande, ville: lieu.city?.slug ?? demande.ville, quartier: lieu.slug };
    const cheminDeBase = cheminDuLieu(aLesSlugs);
    const compte = compteDeLaPage(lieu.counts, demande.contrat, demande.type);

    let resultat: SearchResult | null = null;
    if (compte > 0) {
      const noms = lieu.type === 'city' ? { ville: lieu.name } : { ville: lieu.city?.name ?? '', quartier: lieu.name };
      resultat = await rechercherBiensPublics(
        rechercheDuLieu(noms, demande.contrat, demande.type, page).toString(),
        locale,
      );
    }

    // Au-delà de la dernière page : la liste est vide sans que le lieu le soit — `noindex`, comme `/properties`.
    const auDela = page > 1 && (resultat === null || page > resultat.meta.last_page);
    return {
      etat: 'trouve',
      locale,
      lieu,
      demande: aLesSlugs,
      cheminDeBase,
      chemin: page > 1 ? `${cheminDeBase}?page=${page}` : cheminDeBase,
      page,
      compte,
      resultat,
      horsIndex: !pageIndexable(lieu, demande.contrat, demande.type) || auDela,
    };
  },
);

/** Les props de Next → l'appel mémoïsé (arguments primitifs : la mémoïsation de `cache()` est par identité). */
export async function pageDuLieu({ params, searchParams }: PropsDuLieu, brut: string): Promise<PageDuLieu> {
  const p = await params;
  const page = pageDemandee(versParametres((await searchParams) ?? {}));
  return chargerPageDuLieu(p.city, p.s1 ?? '', p.s2 ?? '', p.s3 ?? '', page, p.locale ?? brut);
}
