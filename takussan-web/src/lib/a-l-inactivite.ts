/**
 * TCK-4105 — lance `travail` quand le navigateur n'a plus rien à faire, et rend de quoi l'annuler. Sert à
 * charger d'avance le morceau d'un dialogue ou d'un menu sorti du JavaScript de départ : le premier appui
 * le trouve déjà là, et la page n'a pas attendu. Safari n'a pas `requestIdleCallback` : un délai le remplace.
 */
export function aLInactivite(travail: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(travail, { timeout: 4000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(travail, 1500);
  return () => window.clearTimeout(id);
}

/** Charge un morceau d'avance. Un échec se tait ici : l'ouverture, elle, le redemande et le dit. */
export function precharger(charger: () => Promise<unknown>): void {
  charger().catch(() => undefined);
}
