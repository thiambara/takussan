import { GRAINES_LIN, type Graines, paletteParId } from './palettes';
import { normaliserHex } from './couleur';

/**
 * L'état persistant du labo de palettes (TCK-3094) — `localStorage`, propre au navigateur.
 *
 * Deux clés, parce qu'elles n'ont pas le même lecteur :
 * · {@link CLE_ETAT} est lue par le composant, après montage ;
 * · {@link CLE_FEUILLE} est lue par le script en ligne du `<head>` ({@link scriptDuLaboDePalettes}),
 *   AVANT la première peinture : la feuille y est déjà calculée, pour qu'une palette choisie ne
 *   clignote pas en Lin à chaque chargement. Le script ne connaît rien des graines.
 */
export const CLE_ETAT = 'takussan:labo-de-palettes:v1';
export const CLE_FEUILLE = 'takussan:labo-de-palettes:feuille:v1';
/** L'identifiant du `<style>` injecté — le même pour le script et pour le composant. */
export const ID_FEUILLE = 'labo-de-palettes';

export type Choix = 'lin' | 'apple' | 'airbnb' | 'stripe' | 'linear' | 'revolut' | 'perso';

export interface EtatDuLabo {
  readonly choix: Choix;
  readonly perso: Graines;
  readonly replie: boolean;
  /** Coin haut-gauche du composant, en px ; `null` : la place par défaut. */
  readonly position: { readonly x: number; readonly y: number } | null;
}

/**
 * Le `localStorage` du navigateur, ou `null` : y ACCÉDER peut lever (stockage refusé, iframe cloisonnée). Le labo est
 * monté par le layout racine ; une exception ici ferait tomber la page entière.
 */
export function stockageDuNavigateur(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export const ETAT_INITIAL: EtatDuLabo = { choix: 'lin', perso: GRAINES_LIN, replie: true, position: null };

function grainesValides(valeur: unknown): Graines | null {
  if (!valeur || typeof valeur !== 'object') return null;
  const o = valeur as Record<string, unknown>;
  const champs = ['fond', 'surface', 'encre', 'primaire', 'accent', 'bordure'] as const;
  const sortie: Record<string, string> = {};
  for (const c of champs) {
    const hex = typeof o[c] === 'string' ? normaliserHex(o[c]) : null;
    if (!hex) return null;
    sortie[c] = hex;
  }
  for (const c of ['surPrimaire', 'surAccent'] as const) {
    const hex = typeof o[c] === 'string' ? normaliserHex(o[c]) : null;
    if (hex) sortie[c] = hex;
  }
  return sortie as unknown as Graines;
}

/** Lit l'état ; toute valeur abîmée retombe sur {@link ETAT_INITIAL}, champ par champ. */
export function lireEtat(stockage: Pick<Storage, 'getItem'> | null): EtatDuLabo {
  if (!stockage) return ETAT_INITIAL;
  try {
    const brut = stockage.getItem(CLE_ETAT);
    if (!brut) return ETAT_INITIAL;
    const o = JSON.parse(brut) as Record<string, unknown>;
    const choix = o.choix === 'perso' || (typeof o.choix === 'string' && paletteParId(o.choix)) ? (o.choix as Choix) : 'lin';
    const p = o.position as { x?: unknown; y?: unknown } | null | undefined;
    const position = p && typeof p.x === 'number' && typeof p.y === 'number' && Number.isFinite(p.x) && Number.isFinite(p.y)
      ? { x: p.x, y: p.y }
      : null;
    return {
      choix,
      perso: grainesValides(o.perso) ?? GRAINES_LIN,
      replie: typeof o.replie === 'boolean' ? o.replie : true,
      position,
    };
  } catch {
    return ETAT_INITIAL;
  }
}

export function ecrireEtat(stockage: Pick<Storage, 'setItem'> | null, etat: EtatDuLabo): void {
  try {
    stockage?.setItem(CLE_ETAT, JSON.stringify(etat));
  } catch {
    // Stockage plein ou refusé (navigation privée) : le labo marche, il ne se souvient pas.
  }
}

/**
 * Le script en ligne du `<head>` : réapplique la dernière feuille AVANT la peinture. Il est écrit à
 * la main, sans dépendance, et ne fait qu'une chose : un `<style>` de plus.
 */
export function scriptDuLaboDePalettes(): string {
  return `try{var f=localStorage.getItem(${JSON.stringify(CLE_FEUILLE)});if(f){var s=document.createElement('style');s.id=${JSON.stringify(ID_FEUILLE)};s.textContent=f;document.head.appendChild(s);}}catch(e){}`;
}

/** Pose (ou retire, avec `null`) la feuille de la palette, et la mémorise pour le script du `<head>`. */
export function appliquerFeuille(
  feuille: string | null,
  doc: Document = document,
  stockage: Storage | null = stockageDuNavigateur(),
): void {
  let style = doc.getElementById(ID_FEUILLE);
  if (feuille === null) {
    style?.remove();
    try {
      stockage?.removeItem(CLE_FEUILLE);
    } catch {
      // cf. ecrireEtat
    }
    return;
  }
  if (!style) {
    style = doc.createElement('style');
    style.id = ID_FEUILLE;
    doc.head.appendChild(style);
  }
  if (style.textContent !== feuille) style.textContent = feuille;
  try {
    stockage?.setItem(CLE_FEUILLE, feuille);
  } catch {
    // cf. ecrireEtat
  }
}
