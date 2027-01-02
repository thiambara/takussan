/**
 * Les deux replis de la recherche dans une liste (TCK-633, cf. `ui/combobox.tsx` : on TROUVE sans accents, un nom
 * EXISTE à la casse près). TCK-4105 — à part : la palette et la coque de console cherchent sans la liste de base-ui.
 */
const DIACRITIQUES = /[\u0300-\u036f]/g;
/** Blancs, tirets (ASCII et typographiques) et apostrophes : les séparateurs du résolveur serveur. */
const SEPARATEURS = /[\s'’ʼ‐‑‒–—-]+/g;

export function replierPourRecherche(texte: string): string {
  return texte.normalize('NFD').replace(DIACRITIQUES, '').toLocaleLowerCase('fr').replace(SEPARATEURS, ' ').trim();
}

export function replierPourIdentite(texte: string): string {
  return texte.normalize('NFC').toLocaleLowerCase('fr').replace(/\s+/g, ' ').trim();
}
