/**
 * Arithmétique de couleur du labo de palettes (TCK-3094) — sRGB, sans dépendance.
 *
 * Le labo est un outil de préproduction : il dérive des jetons À L'EXÉCUTION à partir de quelques
 * graines. Rien ici n'est une valeur de la charte (ADR-0145) : la charte vit dans `globals.css`.
 */

export type Rgb = readonly [number, number, number];

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** `#abc`, `abc`, `#AABBCC` → `#aabbcc` ; toute autre forme → `null`. */
export function normaliserHex(valeur: string): string | null {
  const m = HEX.exec(valeur.trim());
  if (!m) return null;
  const corps = m[1]!.toLowerCase();
  const long = corps.length === 3 ? corps.split('').map((c) => c + c).join('') : corps;
  return `#${long}`;
}

export function versRgb(hex: string): Rgb {
  const propre = normaliserHex(hex) ?? '#000000';
  const n = Number.parseInt(propre.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function borne(v: number, min = 0, max = 255): number {
  return Math.min(max, Math.max(min, v));
}

export function versHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((c) => Math.round(borne(c)).toString(16).padStart(2, '0')).join('')}`;
}

/** `a` à la part `t` (0 → `b`, 1 → `a`), composé en sRGB — la même règle que `color-mix(in srgb, …)`. */
export function melanger(a: string, b: string, t: number): string {
  const ca = versRgb(a);
  const cb = versRgb(b);
  return versHex([0, 1, 2].map((i) => ca[i]! * t + cb[i]! * (1 - t)) as unknown as Rgb);
}

function lineaire(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** Luminance relative WCAG 2.1. */
export function luminance(hex: string): number {
  const [r, g, b] = versRgb(hex);
  return 0.2126 * lineaire(r) + 0.7152 * lineaire(g) + 0.0722 * lineaire(b);
}

/** Rapport de contraste WCAG 2.1, de 1 à 21. */
export function contraste(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export type NiveauWcag = 'AAA' | 'AA' | 'AA-grand' | 'echec';

export function niveauWcag(ratio: number): NiveauWcag {
  if (ratio >= 7) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (ratio >= 3) return 'AA-grand';
  return 'echec';
}

/** L'encre la plus lisible sur `fond`, parmi des candidates (par défaut : blanc et quasi-noir). */
export function meilleureEncre(fond: string, candidates: readonly string[] = ['#ffffff', '#111111']): string {
  return candidates.reduce((meilleure, c) => (contraste(c, fond) > contraste(meilleure, fond) ? c : meilleure));
}

/**
 * Rapproche `encre` de `cible` (noir ou blanc, selon le fond) jusqu'à tenir `ratio` sur `fond`.
 * Rend l'encre inchangée si elle tient déjà ; la teinte est gardée, seule la clarté bouge.
 */
export function tenirLeContraste(encre: string, fond: string, ratio: number): string {
  if (contraste(encre, fond) >= ratio) return encre;
  const cible = luminance(fond) > 0.4 ? '#000000' : '#ffffff';
  for (let part = 0.05; part <= 1; part += 0.05) {
    const essai = melanger(cible, encre, part);
    if (contraste(essai, fond) >= ratio) return essai;
  }
  return cible;
}

export type Hsl = readonly [number, number, number];

export function versHsl(hex: string): Hsl {
  const [r, g, b] = versRgb(hex).map((c) => c / 255) as unknown as Rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
}

export function depuisHsl(h: number, s: number, l: number): string {
  const hh = (((h % 360) + 360) % 360) / 360;
  const ss = borne(s, 0, 100) / 100;
  const ll = borne(l, 0, 100) / 100;
  if (ss === 0) return versHex([ll * 255, ll * 255, ll * 255]);
  const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
  const p = 2 * ll - q;
  const canal = (t0: number) => {
    let t = t0;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return versHex([canal(hh + 1 / 3) * 255, canal(hh) * 255, canal(hh - 1 / 3) * 255]);
}
