/**
 * TCK-4080 (angle 380) — la largeur minimale d'une table à colonnes fixes (`table-fixed`).
 *
 * Quand toutes les colonnes ont une largeur sauf une, celle-ci prend ce qui RESTE : de 768 à 1279 px, à côté des colonnes
 * de la console, il ne restait rien. La colonne mesurait 0 px, son en-tête se posait sur le suivant, et le défilement de la
 * table ne la rendait pas. Un minimum recopié à la main se trompe au premier changement de colonne : il se calcule ici.
 *
 * `libre` : ce que la colonne sans largeur garde au moins, en `rem`. Une largeur en `%` se compte sur la table entière.
 * Rend `null` quand aucune colonne n'est libre : il n'y a rien à protéger.
 */
export function largeurMinimaleDeTable(classes: readonly (string | undefined)[], libre: number): string | null {
  let fixe = 0;
  let part = 0;
  let libres = 0;
  for (const classe of classes) {
    // Sans préfixe d'écran (`xl:w-[…]`) : la largeur qui vaut de 768 à 1279 px.
    const largeur = /(?:^|\s)w-\[([\d.]+)(rem|%)\]/.exec(classe ?? '');
    if (!largeur) libres += 1;
    else if (largeur[2] === '%') part += Number(largeur[1]) / 100;
    else fixe += Number(largeur[1]);
  }
  if (libres === 0 || part >= 1) return null;
  return `${Math.ceil(((fixe + libres * libre) / (1 - part)) * 100) / 100}rem`;
}
