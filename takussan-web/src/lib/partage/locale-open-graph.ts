import type { Locale } from '@/i18n/config';

/**
 * `og:locale` de chaque langue servie (TCK-759). Le site sert le Sénégal : `fr_SN` et `wo_SN` ;
 * l'anglais n'y a pas de variante d'usage, d'où `en_US`.
 *
 * TCK-3023 — partagé par le layout public, la fiche et les profils : une page qui déclare son
 * propre `openGraph` REMPLACE celui du layout en entier, et doit donc reposer `og:locale`. Un module
 * à part, sans traduction : le layout l'importe sans rien atteindre d'autre (règle des frontières
 * de dictionnaire, `scripts/check-i18n-namespaces.mjs`).
 */
export const LOCALE_OPEN_GRAPH: Record<Locale, string> = { fr: 'fr_SN', en: 'en_US', wo: 'wo_SN' };
