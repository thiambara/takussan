/**
 * Un chargement complet, à la place de l'entrée courante de l'historique — et non une navigation de Next : le document
 * s'en va avec toute la mémoire de l'onglet (cache du routeur, React Query, état des composants). À part, pour qu'un test
 * le double : jsdom ne navigue pas.
 */
export function chargerLaPage(href: string): void {
  window.location.replace(href);
}
