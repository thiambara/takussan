/*
 * Hors de `fenetre.ts`, qui est un module client : importées par un composant serveur, ces chaînes y deviendraient des
 * références client.
 */

/**
 * ADR-0133 § 13 (TCK-3254) — une barre d'action `sticky bottom-0` se pose sur le clavier en saisie. La zone sûre du bas
 * tombe : le clavier la couvre. Dès `lg`, ces barres sont dans le flux, et rien ne change.
 */
export const BARRE_SUR_LE_CLAVIER = 'max-lg:saisie:bottom-[var(--clavier,0px)] max-lg:saisie:pb-3';

/**
 * Le corps au-dessus d'une telle barre : le champ que `SuiviDeLaFenetre` ramène en vue s'arrête au-dessus d'elle (100 px
 * au plus, quand son texte tient deux lignes ; 120 avec l'air), et une cale de la hauteur du clavier laisse à la page de
 * quoi défiler jusque-là. La cale est derrière le clavier : elle ne se voit pas.
 */
export const CORPS_SOUS_LA_BARRE =
  'max-lg:saisie:pb-[calc(var(--clavier,0px)+var(--spacing)*8)] max-lg:saisie:[&_:is(input,textarea)]:scroll-mb-[calc(var(--clavier,0px)+var(--spacing)*30)]';
