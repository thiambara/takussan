import type { Locale } from '@/i18n/config';
import { origineSite } from '@/lib/alternates';
import { urlApiPublique } from '@/lib/api';
import { type NoeudJsonLd, sansVides, urlAbsolue } from '@/lib/jsonld';

import { CHEMIN_API_DU_CSV, CHEMIN_DE_L_INDICE, CHEMIN_DE_LA_METHODE, type CaseDeLIndice, type MetaDeLIndice } from './indice';

/** La licence de l'indice (ADR-0141 § 3) — celle que l'API publie dans `meta.license`, à défaut. */
export const LICENCE_DE_L_INDICE = 'https://creativecommons.org/licenses/by/4.0/';

/**
 * TCK-3032 — le JSON-LD `Dataset` de la page de l'indice (ADR-0141 § 3) : licence CC BY 4.0, `distribution`
 * CSV (l'URL PUBLIQUE de l'API, celle que le bouton « Télécharger » donne), `temporalCoverage`,
 * `spatialCoverage`. La licence et la distribution sortent même quand rien n'est publié : le jeu existe,
 * il est vide. `temporalCoverage` est omis sans période : une date inventée est pire qu'une date absente.
 *
 * `temporalCoverage` est l'intervalle FERMÉ du premier au dernier mois servis (`2026-06/2026-11`) : le CSV porte
 * toute la suite des instantanés. schema.org ne documente l'intervalle ouvert qu'à droite ; sans premier mois
 * (API plus ancienne), le dernier mois seul.
 */
export function jsonLdDeLIndice(
  {
    meta,
    cases,
    nom,
    description,
    libelles,
  }: {
    readonly meta: MetaDeLIndice | null;
    readonly cases: readonly CaseDeLIndice[];
    readonly nom: string;
    readonly description: string;
    /** Traduits par l'appelant : le pays, un lieu (`{ville}, Sénégal`), les deux mesures. */
    readonly libelles: { readonly pays: string; readonly lieu: (ville: string) => string; readonly variables: readonly string[] };
  },
  locale: Locale,
): NoeudJsonLd {
  const url = urlAbsolue(CHEMIN_DE_L_INDICE, locale);
  const villes = [...new Set(cases.map((c) => (c.place.type === 'city' ? c.place.name : (c.place.city?.name ?? ''))).filter(Boolean))].sort();
  const periode = meta?.period ?? null;
  const premiere = meta?.first_period ?? null;
  const couverture = periode ? (premiere && premiere !== periode ? `${premiere}/${periode}` : periode) : null;
  return sansVides({
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    '@id': `${url}#dataset`,
    name: nom,
    description,
    url,
    inLanguage: locale,
    isAccessibleForFree: true,
    license: meta?.license.url ?? LICENCE_DE_L_INDICE,
    creator: { '@id': `${origineSite()}/#organisation` },
    publisher: { '@id': `${origineSite()}/#organisation` },
    measurementTechnique: urlAbsolue(CHEMIN_DE_LA_METHODE, locale),
    variableMeasured: libelles.variables,
    ...(couverture ? { temporalCoverage: couverture } : {}),
    spatialCoverage:
      villes.length > 0
        ? villes.map((v) => ({ '@type': 'Place', name: libelles.lieu(v) }))
        : { '@type': 'Place', name: libelles.pays },
    distribution: [
      {
        '@type': 'DataDownload',
        encodingFormat: 'text/csv',
        contentUrl: urlApiPublique(CHEMIN_API_DU_CSV),
      },
    ],
  });
}
