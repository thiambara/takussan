/**
 * La position de défilement rangée PAR ENTRÉE d'historique : la liste publique (`useScrollRestoration`, TCK-335) et le
 * `<main>` des coques (`usePositionDuContenu`, TCK-3909) partagent ce rangement. L'histoire de la clé est dans l'en-tête de
 * `useScrollRestoration`.
 */

/** Préfixe de `sessionStorage`. Le stockage est volontairement lié à l'onglet. */
const PREFIXE = 'takussan:scroll:';

/** Clé posée dans `history.state` quand le routeur n'en fournit pas. */
const CLE_ETAT = '__takussanScrollKey';

interface Position {
  readonly y: number;
  readonly url: string;
}

/**
 * Miroir en mémoire du stockage de session. Il porte le cas où `sessionStorage` est
 * indisponible (navigation privée verrouillée, iframe cloisonnée) : la restauration
 * continue alors de fonctionner à l'intérieur d'une même vie de document, qui est
 * exactement le cas d'usage visé.
 */
const memoire = new Map<string, Position>();

export function urlCourante(): string {
  return `${window.location.pathname}${window.location.search}`;
}

/** Lit la clé de l'entrée courante SANS jamais en créer une. */
export function lireCle(): string | null {
  const etat = window.history.state as Record<string, unknown> | null;
  if (!etat) return null;
  if (typeof etat.key === 'string' && etat.key !== '') return etat.key;
  const interne = etat[CLE_ETAT];
  return typeof interne === 'string' && interne !== '' ? interne : null;
}

/** Lit la clé de l'entrée courante, et en pose une si l'entrée n'en porte pas. */
export function lireOuPoserCle(): string {
  const existante = lireCle();
  if (existante) return existante;

  const neuve = `sr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    window.history.replaceState(
      { ...(window.history.state as Record<string, unknown> | null), [CLE_ETAT]: neuve },
      '',
    );
  } catch {
    // Certains navigateurs plafonnent `replaceState`. La clé reste alors locale au
    // montage : on perd la restauration, on ne casse rien.
  }
  return neuve;
}

export function memoriser(cle: string, position: Position): void {
  memoire.set(cle, position);
  try {
    window.sessionStorage.setItem(PREFIXE + cle, JSON.stringify(position));
  } catch {
    // Quota ou stockage interdit : le miroir mémoire suffit.
  }
}

export function relire(cle: string): Position | null {
  const enMemoire = memoire.get(cle);
  if (enMemoire) return enMemoire;
  try {
    const brut = window.sessionStorage.getItem(PREFIXE + cle);
    if (!brut) return null;
    const analyse = JSON.parse(brut) as Partial<Position> | null;
    if (typeof analyse?.y !== 'number' || typeof analyse?.url !== 'string') return null;
    return { y: analyse.y, url: analyse.url };
  } catch {
    return null;
  }
}

/**
 * L'entrée courante, pour les coques. L'API Navigation la nomme elle-même, et ce nom survit au `replaceState` d'une
 * relecture (`router.refresh`), qui efface la clé posée dans `history.state` ; sans elle, cette clé.
 */
export function entreeCourante(): string {
  const { navigation } = window as { readonly navigation?: { readonly currentEntry?: { readonly key?: string } | null } };
  return navigation?.currentEntry?.key || lireOuPoserCle();
}
