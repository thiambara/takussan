/**
 * Les seuils `md`, `lg` et `xl` de Tailwind, lus en JavaScript (TCK-3414).
 *
 * En `rem`, comme les classes `md:`, `lg:` et `xl:` : dans une requête média, `rem` suit la police par défaut du navigateur,
 * un réglage d'accessibilité. Un seuil en pixels décroche du CSS dès qu'elle dépasse 16 px.
 */
export const REQUETE_SOUS_MD = '(width < 48rem)';
export const REQUETE_SOUS_LG = '(width < 64rem)';
/** Le complément exact, lu en positif : `false` au rendu serveur et pendant l'hydratation. */
export const REQUETE_DES_LG = '(width >= 64rem)';
export const REQUETE_DES_XL = '(width >= 80rem)';
/** Le contraire de la variante `ecran-bas:` de `globals.css` : plus de 30 rem de haut (TCK-3428). */
export const REQUETE_ECRAN_NON_BAS = '(height > 30rem)';
