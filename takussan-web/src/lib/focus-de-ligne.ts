/**
 * Angle 306 — où va le focus quand la ligne qui l'avait quitte sa liste : à la ligne voisine (la suivante dans l'ordre de
 * l'écran, sinon la précédente), sinon à un élément stable de la liste (règle de TCK-2589, étendue).
 *
 * Les lignes se désignent par un attribut posé sur le CONTRÔLE à focaliser, jamais par une référence : une ligne qui
 * change de groupe est remontée, et une ligne sans contrôle n'a pas l'attribut, donc se saute.
 */

/** Les attributs du contrôle d'une ligne. `liste` nomme la liste ; deux contrôles d'une ligne portent deux listes. */
export const cibleDeLigne = (liste: string, id: number | string) => ({ 'data-focus-ligne': `${liste}:${id}` });

/** Les attributs d'un élément stable de la liste ; le plus petit `rang` d'abord. */
export const repliDeLaListe = (liste: string, rang = 0) => ({ 'data-focus-repli': `${liste}:${rang}` });

/** La place d'une ligne, relevée AVANT le geste : après, la ligne n'est plus là pour dire où elle était. */
export interface PlaceDansLaListe {
  readonly liste: string;
  readonly id: string;
  /** Les suivantes dans l'ordre de l'écran, puis les précédentes, de la plus proche à la plus lointaine. */
  readonly voisines: readonly string[];
  /** L'élément qui avait le focus au moment du geste. */
  readonly depuis: Element | null;
}

function marques(attribut: 'focusLigne' | 'focusRepli', liste: string): { readonly cle: string; readonly element: HTMLElement }[] {
  const selecteur = attribut === 'focusLigne' ? '[data-focus-ligne]' : '[data-focus-repli]';
  const prefixe = `${liste}:`;
  return [...document.querySelectorAll<HTMLElement>(selecteur)].flatMap((element) => {
    const valeur = element.dataset[attribut] ?? '';
    return valeur.startsWith(prefixe) ? [{ cle: valeur.slice(prefixe.length), element }] : [];
  });
}

/** Les identifiants des lignes affichées, dans l'ordre de l'écran. */
export const lignesAffichees = (liste: string): readonly string[] => marques('focusLigne', liste).map(({ cle }) => cle);

export function placeDeLaLigne(liste: string, id: number | string): PlaceDansLaListe {
  const cle = String(id);
  const ordre = lignesAffichees(liste);
  const i = ordre.indexOf(cle);
  return {
    liste,
    id: cle,
    voisines: i < 0 ? ordre : [...ordre.slice(i + 1), ...ordre.slice(0, i).reverse()],
    depuis: document.activeElement,
  };
}

/** Un titre ou une ligne ne prend le focus par programme qu'avec un `tabindex` ; il reste hors de l'ordre de Tab. */
export function rendreFocalisable<T extends HTMLElement>(element: T): T {
  if (element.tabIndex < 0 && !element.hasAttribute('tabindex')) element.tabIndex = -1;
  return element;
}

/** Le contrôle d'une ligne, s'il est affiché et actif. */
export function controleDeLigne(liste: string, id: string): HTMLElement | null {
  const trouve = marques('focusLigne', liste).find(({ cle, element }) => cle === id && !element.matches(':disabled'));
  return trouve ? rendreFocalisable(trouve.element) : null;
}

/** P306.06 — la première ligne ajoutée à la liste, dans l'ordre de l'écran ; `avant` se relève avant la lecture. */
export function premiereAjoutee(liste: string, avant: readonly string[]): HTMLElement | null {
  const ajoutee = lignesAffichees(liste).find((id) => !avant.includes(id));
  return ajoutee === undefined ? null : controleDeLigne(liste, ajoutee);
}

/** La voisine, sinon l'élément stable de la liste (ou de `listeDuRepli`), sinon le titre de la page. */
export function cibleVoisine({ liste, voisines }: Pick<PlaceDansLaListe, 'liste' | 'voisines'>, listeDuRepli = liste): HTMLElement | null {
  for (const id of voisines) {
    const voisine = controleDeLigne(liste, id);
    if (voisine) return voisine;
  }
  const repli =
    marques('focusRepli', listeDuRepli)
      .filter(({ element }) => !element.matches(':disabled'))
      .sort((a, b) => Number(a.cle) - Number(b.cle))[0]?.element ?? document.querySelector<HTMLElement>('h1');
  return repli ? rendreFocalisable(repli) : null;
}
