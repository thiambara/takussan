/**
 * Une fenêtre simulée pour `window.matchMedia` : une largeur en pixels et la police PAR DÉFAUT du navigateur.
 *
 * Dans une requête média, `rem` est cette police par défaut (16 px d'usine), un réglage d'accessibilité : `lg` de
 * Tailwind (`64rem`) vaut 1024 px à 16 px, et 1536 px à 24 px. Un test qui ne simule que des pixels ne voit pas un
 * seuil JavaScript en `px` décrocher du CSS (TCK-3414).
 *
 * Le test ne connaît pas le seuil du composant : il lit la requête posée, comme un navigateur. Une clause inconnue
 * (`pointer`, `prefers-…`) ne correspond pas.
 */
function clauseVraie(clause: string, largeurPx: number, police: number): boolean {
  const m = /^\((?:(min|max)-width:|width\s*(<|>=))\s*([\d.]+)(px|rem)\)$/.exec(clause.trim());
  if (!m) return false;
  const seuil = Number(m[3]) * (m[4] === 'rem' ? police : 1);
  if (m[1] === 'max') return largeurPx <= seuil;
  if (m[2] === '<') return largeurPx < seuil;
  return largeurPx >= seuil;
}

/** Remplace `window.matchMedia` ; rend la fonction qui le rétablit. */
export function simulerLaFenetre(largeurPx: number, { police = 16 }: { readonly police?: number } = {}): () => void {
  const dOrigine = window.matchMedia;
  window.matchMedia = ((requete: string) =>
    ({
      matches: requete.split(' and ').every((clause) => clauseVraie(clause, largeurPx, police)),
      media: requete,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
  return () => {
    window.matchMedia = dOrigine;
  };
}
