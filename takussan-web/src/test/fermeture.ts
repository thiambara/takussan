/** Le `beforeunload` que le navigateur enverrait en fermant la page : vrai si sa boîte s'ouvrirait (`useAvertissementDepart`). */
export function fermetureRetenue(): boolean {
  return !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
}
