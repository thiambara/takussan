import { normaliserHex } from './couleur';
import { GRAINES_LIN, type Graines, paletteParId } from './palettes';
import {
  BORNES,
  type ChoixDeCouleurs,
  type IdentifiantDeTheme,
  type Profondeur,
  REGLAGES_CHARTE,
  type Reglages,
  themeParId,
} from './reglages';
import { policeParId } from './typographie';

/**
 * L'état persistant du labo (TCK-3094, TCK-3095) — `localStorage`, propre au navigateur.
 *
 * Trois clés, parce qu'elles n'ont pas le même lecteur :
 * · {@link CLE_ETAT} est lue par le composant, après montage ;
 * · {@link CLE_FEUILLE} et {@link CLE_POLICES} sont lues par le script en ligne du `<head>`
 *   ({@link scriptDuLaboDePalettes}), AVANT la première peinture : la feuille et l'adresse des polices y sont déjà
 *   calculées, pour qu'un thème choisi ne clignote pas en Lin à chaque chargement.
 */
export const CLE_ETAT = 'takussan:labo-de-palettes:v2';
/** L'état de la première version (couleurs seules), relu une fois pour ne pas perdre un choix. */
export const CLE_ETAT_V1 = 'takussan:labo-de-palettes:v1';
export const CLE_FEUILLE = 'takussan:labo-de-palettes:feuille:v1';
export const CLE_POLICES = 'takussan:labo-de-palettes:polices:v1';
/** Les identifiants du `<style>` et du `<link>` injectés — les mêmes pour le script et pour le composant. */
export const ID_FEUILLE = 'labo-de-palettes';
export const ID_POLICES = 'labo-de-palettes-polices';
/** Le paramètre d'URL d'un lien partagé. */
export const PARAMETRE_DE_PARTAGE = 'labo';

export type Onglet = 'themes' | 'couleurs' | 'typographie' | 'forme';
const ONGLETS: readonly Onglet[] = ['themes', 'couleurs', 'typographie', 'forme'];

export interface EtatDuLabo {
  readonly reglages: Reglages;
  /** Le dernier thème appliqué ; `null` après un collage ou un lien partagé. */
  readonly theme: IdentifiantDeTheme | null;
  readonly replie: boolean;
  /** Coin haut-gauche du composant, en px ; `null` : la place par défaut. */
  readonly position: { readonly x: number; readonly y: number } | null;
  readonly onglet: Onglet;
}

export const ETAT_INITIAL: EtatDuLabo = { reglages: REGLAGES_CHARTE, theme: 'takussan', replie: true, position: null, onglet: 'themes' };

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

export function grainesValides(valeur: unknown): Graines | null {
  if (!valeur || typeof valeur !== 'object') return null;
  const o = valeur as Record<string, unknown>;
  const sortie: Record<string, string> = {};
  for (const c of ['fond', 'surface', 'encre', 'primaire', 'accent', 'bordure'] as const) {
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

function nombreBorne(valeur: unknown, bornes: { min: number; max: number }, defaut: number): number {
  return typeof valeur === 'number' && Number.isFinite(valeur) ? Math.min(bornes.max, Math.max(bornes.min, valeur)) : defaut;
}

function choixDeCouleursValide(valeur: unknown): ChoixDeCouleurs {
  return valeur === 'perso' || valeur === 'lin' || (typeof valeur === 'string' && paletteParId(valeur)) ? (valeur as ChoixDeCouleurs) : 'lin';
}

/** Des réglages venus d'ailleurs (stockage, lien partagé) : chaque champ est borné, ou rendu à la charte. */
export function reglagesValides(valeur: unknown): Reglages {
  if (!valeur || typeof valeur !== 'object') return REGLAGES_CHARTE;
  const o = valeur as Record<string, unknown>;
  const c = (o.couleurs ?? {}) as Record<string, unknown>;
  const t = (o.typo ?? {}) as Record<string, unknown>;
  const police = (id: unknown) => (typeof id === 'string' && policeParId(id) ? id : null);
  const profondeurs: readonly Profondeur[] = ['charte', 'plat', 'doux', 'marque'];
  return {
    couleurs: { choix: choixDeCouleursValide(c.choix), perso: grainesValides(c.perso) ?? GRAINES_LIN },
    typo: {
      titres: police(t.titres),
      texte: police(t.texte),
      echelle: nombreBorne(t.echelle, BORNES.echelle, 1),
      graisse: Math.round(nombreBorne(t.graisse, BORNES.graisse, 0) / 100) * 100,
      interlettrage: nombreBorne(t.interlettrage, BORNES.interlettrage, 0),
      interligne: nombreBorne(t.interligne, BORNES.interligne, 1),
    },
    rayon: nombreBorne(o.rayon, BORNES.rayon, 1),
    densite: nombreBorne(o.densite, BORNES.densite, 1),
    profondeur: profondeurs.includes(o.profondeur as Profondeur) ? (o.profondeur as Profondeur) : 'charte',
    bordure: Math.round(nombreBorne(o.bordure, BORNES.bordure, 1) * 2) / 2,
  };
}

function positionValide(p: unknown): EtatDuLabo['position'] {
  const q = p as { x?: unknown; y?: unknown } | null | undefined;
  return q && typeof q.x === 'number' && typeof q.y === 'number' && Number.isFinite(q.x) && Number.isFinite(q.y)
    ? { x: q.x, y: q.y }
    : null;
}

/** Lit l'état ; toute valeur abîmée retombe sur {@link ETAT_INITIAL}, champ par champ. Relit l'état v1 s'il est seul. */
export function lireEtat(stockage: Pick<Storage, 'getItem'> | null): EtatDuLabo {
  if (!stockage) return ETAT_INITIAL;
  try {
    const brut = stockage.getItem(CLE_ETAT);
    if (brut) {
      const o = JSON.parse(brut) as Record<string, unknown>;
      return {
        reglages: reglagesValides(o.reglages),
        theme: themeParId(typeof o.theme === 'string' ? o.theme : null)?.id ?? null,
        replie: typeof o.replie === 'boolean' ? o.replie : true,
        position: positionValide(o.position),
        onglet: ONGLETS.includes(o.onglet as Onglet) ? (o.onglet as Onglet) : 'themes',
      };
    }
    const v1 = stockage.getItem(CLE_ETAT_V1);
    if (v1) {
      const o = JSON.parse(v1) as Record<string, unknown>;
      return {
        ...ETAT_INITIAL,
        reglages: { ...REGLAGES_CHARTE, couleurs: { choix: choixDeCouleursValide(o.choix), perso: grainesValides(o.perso) ?? GRAINES_LIN } },
        theme: null,
        replie: typeof o.replie === 'boolean' ? o.replie : true,
        position: positionValide(o.position),
        onglet: 'couleurs',
      };
    }
    return ETAT_INITIAL;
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

// ── Le lien partagé ─────────────────────────────────────────────────────────────────────────────

function versBase64Url(texte: string): string {
  const octets = new TextEncoder().encode(texte);
  let binaire = '';
  octets.forEach((o) => {
    binaire += String.fromCharCode(o);
  });
  return btoa(binaire).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function depuisBase64Url(code: string): string {
  const binaire = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(binaire, (c) => c.charCodeAt(0)));
}

/** Le code d'un lien partagé : les réglages, et eux seuls (ni position ni onglet). */
export function encoderLesReglages(r: Reglages): string {
  return versBase64Url(JSON.stringify(r));
}

/** Les réglages d'un lien partagé, validés champ par champ ; `null` si le code est illisible. */
export function decoderLesReglages(code: string): Reglages | null {
  try {
    return reglagesValides(JSON.parse(depuisBase64Url(code)));
  } catch {
    return null;
  }
}

// ── L'application au document ───────────────────────────────────────────────────────────────────

/**
 * Le script en ligne du `<head>` : réapplique la dernière feuille et ses polices AVANT la peinture. Écrit à la main,
 * sans dépendance : un `<style>` et un `<link>` de plus, rien d'autre.
 */
export function scriptDuLaboDePalettes(): string {
  const f = JSON.stringify(CLE_FEUILLE);
  const p = JSON.stringify(CLE_POLICES);
  return (
    `try{var d=document,l=localStorage,f=l.getItem(${f}),p=l.getItem(${p});` +
    `if(p){var k=d.createElement('link');k.id=${JSON.stringify(ID_POLICES)};k.rel='stylesheet';k.href=p;d.head.appendChild(k);}` +
    `if(f){var s=d.createElement('style');s.id=${JSON.stringify(ID_FEUILLE)};s.textContent=f;d.head.appendChild(s);}}catch(e){}`
  );
}

function memoriser(stockage: Storage | null, cle: string, valeur: string | null): void {
  try {
    if (valeur === null) stockage?.removeItem(cle);
    else stockage?.setItem(cle, valeur);
  } catch {
    // cf. ecrireEtat
  }
}

/** Pose (ou retire, avec `null`/vide) la feuille des réglages, et la mémorise pour le script du `<head>`. */
export function appliquerFeuille(
  feuille: string | null,
  doc: Document = document,
  stockage: Storage | null = stockageDuNavigateur(),
): void {
  let style = doc.getElementById(ID_FEUILLE);
  if (!feuille) {
    style?.remove();
    memoriser(stockage, CLE_FEUILLE, null);
    return;
  }
  if (!style) {
    style = doc.createElement('style');
    style.id = ID_FEUILLE;
    doc.head.appendChild(style);
  }
  if (style.textContent !== feuille) style.textContent = feuille;
  memoriser(stockage, CLE_FEUILLE, feuille);
}

/** Pose (ou retire) le `<link>` des polices, AVANT la feuille : celle-ci nomme des familles qu'il déclare. */
export function appliquerPolices(
  url: string | null,
  doc: Document = document,
  stockage: Storage | null = stockageDuNavigateur(),
): void {
  let lien = doc.getElementById(ID_POLICES) as HTMLLinkElement | null;
  if (!url) {
    lien?.remove();
    memoriser(stockage, CLE_POLICES, null);
    return;
  }
  if (!lien) {
    lien = doc.createElement('link');
    lien.id = ID_POLICES;
    lien.rel = 'stylesheet';
    doc.head.appendChild(lien);
  }
  if (lien.getAttribute('href') !== url) lien.setAttribute('href', url);
  memoriser(stockage, CLE_POLICES, url);
}
