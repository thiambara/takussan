import type { Locale } from '@/i18n/config';

/**
 * Les langues des guides — TCK-3029, [ADR-0141](../../../../docs/adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 5.
 *
 * Le wolof est en pause depuis le 2026-10-16 : aucune page éditoriale neuve n'existe en `wo`. Ce
 * module est le SEUL endroit qui le dit, et trois consommateurs le lisent — ils ne peuvent donc pas
 * se contredire :
 *
 * · `src/proxy.ts` — `/wo/guides/…` répond **302** vers `/fr/guides/…` ;
 * · les pages des guides — `hreflang` `fr`, `en` et `x-default`, jamais `wo` ;
 * · le sitemap — un `<loc>` par langue de cette liste, jamais `/wo/guides/…` (une URL qui redirige).
 *
 * Module PUR, sans `fs` : le proxy l'importe.
 */
export const LANGUES_DES_GUIDES = ['fr', 'en'] as const satisfies readonly Locale[];

export type LangueDeGuide = (typeof LANGUES_DES_GUIDES)[number];

export function estLangueDeGuide(valeur: string): valeur is LangueDeGuide {
  return (LANGUES_DES_GUIDES as readonly string[]).includes(valeur);
}

/** Le chemin des guides, sans langue — `/guides` et `/guides/<slug>`, ancré sur un segment. */
export const CHEMIN_DES_GUIDES = '/guides';

/**
 * Un chemin SANS langue désigne-t-il les guides ? Ancré sur une FRONTIÈRE DE SEGMENT : `/guides`
 * et `/guides/x`, jamais `/guides-x` ni `/guidesx` (la faute « préfixe pour segment » que
 * `src/proxy.ts` a payée trois fois).
 */
export function estCheminDeGuide(chemin: string): boolean {
  return /^\/guides(?:\/|$)/.test(chemin);
}
