import { PALETTE_CLAIRE, PALETTE_SOMBRE } from '@/lib/palette-de-la-charte';

import {
  contraste,
  depuisHsl,
  melanger,
  meilleureEncre,
  normaliserHex,
  tenirLeContraste,
  versHsl,
} from './couleur';

/**
 * Les palettes du labo (TCK-3094) et la DÉRIVATION des jetons depuis quelques graines.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * POURQUOI DES GRAINES ET NON DES JETONS
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Les jetons de `globals.css` sont des littéraux recopiés, pas des `var()` les uns des autres :
 * surcharger `--primary` seul laisserait `--ring`, `--sidebar-primary`, `--chart-1`, `--surface*`,
 * `--outline`, `--shadow-color` et `--encre-douce*` en Lin. Une palette se décrit donc par sept
 * graines, et {@link deriverJetons} rend la liste COMPLÈTE des jetons de couleur de la marque.
 *
 * Les jetons SÉMANTIQUES (`--destructive`, `--warning`, `--success`, `--info`) ne bougent pas : leur
 * contraste est mesuré et gardé (TCK-358, TCK-381, TCK-480), et une palette de marque n'a pas à
 * redire ce qu'est une erreur.
 *
 * Les valeurs de marque sont relevées sur mobbin.com/colors/brand le 2026-12-16 ; ce qui n'y figure
 * pas (une bordure, un accent) est pris dans la charte publique de la marque. Les encres posées SUR
 * le primaire et l'accent sont fixées à la main pour les préréglages — le blanc sur le corail
 * d'Airbnb rend 3,5:1, et un choix automatique par contraste trahirait la marque. Seule la palette
 * personnelle les dérive.
 */

/** Les sept graines d'une palette. `surPrimaire` et `surAccent` sont facultatives : dérivées sinon. */
export interface Graines {
  readonly fond: string;
  readonly surface: string;
  readonly encre: string;
  readonly primaire: string;
  readonly accent: string;
  readonly bordure: string;
  readonly surPrimaire?: string;
  readonly surAccent?: string;
}

export const CHAMPS_DES_GRAINES = ['fond', 'surface', 'encre', 'primaire', 'accent', 'bordure'] as const;
export type ChampDeGraine = (typeof CHAMPS_DES_GRAINES)[number];

export type IdentifiantDePalette = 'lin' | 'apple' | 'airbnb' | 'stripe' | 'linear' | 'revolut';

export interface Palette {
  readonly id: IdentifiantDePalette;
  /** Nom propre de la marque — jamais traduit. */
  readonly nom: string;
  readonly graines: Graines;
}

/** La palette d'origine, lue dans le module ENGENDRÉ depuis `globals.css` — jamais recopiée (ADR-0145). */
export const GRAINES_LIN: Graines = {
  fond: PALETTE_CLAIRE.background,
  surface: PALETTE_CLAIRE.card,
  encre: PALETTE_CLAIRE.foreground,
  primaire: PALETTE_CLAIRE.primary,
  accent: PALETTE_CLAIRE.accent,
  bordure: PALETTE_CLAIRE.border,
  surPrimaire: PALETTE_CLAIRE['primary-foreground'],
  surAccent: PALETTE_CLAIRE['accent-foreground'],
};

export const PALETTES: readonly Palette[] = [
  { id: 'lin', nom: 'Takussan', graines: GRAINES_LIN },
  {
    id: 'apple',
    nom: 'Apple',
    graines: {
      fond: '#f5f5f7',
      surface: '#ffffff',
      encre: '#1d1d1f',
      primaire: '#0066cc',
      accent: '#6e6e73',
      bordure: '#d2d2d7',
      surPrimaire: '#ffffff',
      surAccent: '#ffffff',
    },
  },
  {
    id: 'airbnb',
    nom: 'Airbnb',
    graines: {
      fond: '#ffffff',
      surface: '#ffffff',
      encre: '#222222',
      primaire: '#ff385c',
      accent: '#00a699',
      bordure: '#dddddd',
      surPrimaire: '#ffffff',
      surAccent: '#ffffff',
    },
  },
  {
    id: 'stripe',
    nom: 'Stripe',
    graines: {
      fond: '#f6f9fc',
      surface: '#ffffff',
      encre: '#0a2540',
      primaire: '#635bff',
      accent: '#00d4ff',
      bordure: '#e3e8ee',
      surPrimaire: '#ffffff',
      surAccent: '#0a2540',
    },
  },
  {
    id: 'linear',
    nom: 'Linear',
    graines: {
      fond: '#f7f8f8',
      surface: '#ffffff',
      encre: '#08090a',
      primaire: '#5e6ad2',
      accent: '#8a8f98',
      bordure: '#e2e4e7',
      surPrimaire: '#ffffff',
      surAccent: '#08090a',
    },
  },
  {
    id: 'revolut',
    nom: 'Revolut',
    graines: {
      fond: '#f7f7f8',
      surface: '#ffffff',
      encre: '#191c1f',
      primaire: '#191c1f',
      accent: '#7f84f6',
      bordure: '#e6e7ea',
      surPrimaire: '#ffffff',
      surAccent: '#191c1f',
    },
  },
];

export function paletteParId(id: string): Palette | undefined {
  return PALETTES.find((p) => p.id === id);
}

export type Jetons = Readonly<Record<string, string>>;

/** Les jetons de marque de la surface CLAIRE (`:root`), dérivés des graines. */
export function deriverJetons(g: Graines): Jetons {
  const surPrimaire = g.surPrimaire ?? meilleureEncre(g.primaire, ['#ffffff', g.encre]);
  const surAccent = g.surAccent ?? meilleureEncre(g.accent, ['#ffffff', g.encre]);
  const muted = melanger(g.encre, g.fond, 0.05);
  const encreSecondaire = tenirLeContraste(melanger(g.encre, g.fond, 0.62), g.fond, 4.6);
  const bordure = g.bordure;
  return {
    background: g.fond,
    foreground: g.encre,
    card: g.surface,
    'card-foreground': g.encre,
    popover: g.surface,
    'popover-foreground': g.encre,
    primary: g.primaire,
    'primary-foreground': surPrimaire,
    'primary-deep': melanger(g.primaire, '#000000', 0.8),
    secondary: melanger(g.primaire, g.fond, 0.08),
    'secondary-foreground': g.encre,
    muted,
    'muted-foreground': encreSecondaire,
    accent: g.accent,
    'accent-foreground': surAccent,
    border: bordure,
    input: tenirLeContraste(melanger(g.encre, g.fond, 0.45), g.fond, 3),
    ring: g.primaire,
    'chart-1': g.primaire,
    'chart-2': g.accent,
    'chart-4': encreSecondaire,
    'chart-5': g.encre,
    'shadow-color': g.encre,
    'encre-douce': melanger(g.encre, g.surface, 0.8),
    'encre-douce-inverse': melanger(g.fond, g.encre, 0.7),
    sidebar: g.surface,
    'sidebar-foreground': g.encre,
    'sidebar-primary': g.primaire,
    'sidebar-primary-foreground': surPrimaire,
    'sidebar-accent': muted,
    'sidebar-accent-foreground': g.encre,
    'sidebar-border': bordure,
    'sidebar-ring': g.primaire,
    surface: g.fond,
    'surface-container': muted,
    'on-surface': g.encre,
    'on-surface-variant': encreSecondaire,
    outline: bordure,
  };
}

/**
 * Les jetons de MARQUE des portées `.dark` (console super-admin, toasts) : le primaire éclairci
 * jusqu'à tenir 4,5:1 sur la carte sombre de la charte, pour que ces surfaces suivent la palette
 * sans perdre leur lisibilité. Leurs surfaces et leurs encres restent celles de la charte.
 */
export function deriverJetonsSombres(g: Graines): Jetons {
  const carte = PALETTE_SOMBRE.card;
  const primaire = tenirLeContraste(g.primaire, carte, 4.5);
  const accent = tenirLeContraste(g.accent, carte, 4.5);
  const surPrimaire = meilleureEncre(primaire, ['#ffffff', PALETTE_SOMBRE.background]);
  return {
    primary: primaire,
    'primary-foreground': surPrimaire,
    'primary-deep': melanger(primaire, '#ffffff', 0.85),
    accent,
    'accent-foreground': meilleureEncre(accent, ['#ffffff', PALETTE_SOMBRE.background]),
    ring: primaire,
    'chart-1': primaire,
    'chart-2': accent,
    'sidebar-primary': primaire,
    'sidebar-primary-foreground': surPrimaire,
    'sidebar-ring': primaire,
  };
}

/** Le sélecteur qui l'emporte sur `:root` (0,1,1 contre 0,1,0) sans attribut sur `<html>` à hydrater. */
const PORTEE = 'html:root';

function bloc(selecteur: string, jetons: Jetons): string {
  const lignes = Object.entries(jetons).map(([nom, valeur]) => `  --${nom}: ${valeur};`);
  return `${selecteur} {\n${lignes.join('\n')}\n}`;
}

/** La feuille de style complète d'une palette : surface claire, puis portées sombres. */
export function feuilleDeLaPalette(g: Graines): string {
  return `${bloc(PORTEE, deriverJetons(g))}\n${bloc(`${PORTEE} .dark`, deriverJetonsSombres(g))}`;
}

/** Ce qu'on copie pour l'intégrer ailleurs : le bloc `:root` seul, lisible. */
export function cssAExporter(g: Graines): string {
  return bloc(':root', deriverJetons(g));
}

/**
 * Une palette entière à partir d'UNE couleur : fond et bordure teintés très clairs, encre teintée très
 * sombre, accent pris à 150° sur le cercle chromatique (une complémentaire décalée, moins criarde).
 */
export function genererDepuisUneCouleur(primaire: string): Graines {
  const [h, s] = versHsl(primaire);
  const teinte = Math.min(s, 40);
  return {
    fond: depuisHsl(h, teinte * 0.6, 98),
    surface: '#ffffff',
    encre: depuisHsl(h, Math.min(s, 30), 11),
    primaire: normaliserHex(primaire) ?? primaire,
    accent: depuisHsl(h + 150, Math.max(30, s * 0.55), 38),
    bordure: depuisHsl(h, teinte * 0.5, 89),
  };
}

/** Un contrôle de lisibilité : ce qu'on lit, sur quoi, et le rapport WCAG. */
export interface Controle {
  readonly cle: 'texte' | 'texteSecondaire' | 'bouton' | 'lien' | 'badge';
  readonly encre: string;
  readonly fond: string;
  readonly ratio: number;
}

export function controlesDeLisibilite(g: Graines): readonly Controle[] {
  const j = deriverJetons(g);
  const paire = (cle: Controle['cle'], encre: string, fond: string): Controle => ({
    cle,
    encre,
    fond,
    ratio: contraste(encre, fond),
  });
  return [
    paire('texte', j.foreground!, j.background!),
    paire('texteSecondaire', j['muted-foreground']!, j.background!),
    paire('bouton', j['primary-foreground']!, j.primary!),
    paire('lien', j.primary!, j.background!),
    paire('badge', j['accent-foreground']!, j.accent!),
  ];
}

/**
 * Lit une palette collée : le JSON exporté par le labo, ou une suite de codes hexadécimaux pris dans
 * l'ordre fond, surface, encre, primaire, accent, bordure (un code seul : la palette est générée
 * depuis lui). Rend `null` si rien d'exploitable.
 */
export function lireUnePaletteCollee(texte: string, base: Graines): Graines | null {
  const brut = texte.trim();
  if (!brut) return null;
  if (brut.startsWith('{')) {
    try {
      const objet = JSON.parse(brut) as Record<string, unknown>;
      const suite: Record<string, string> = { ...base };
      let trouve = false;
      for (const champ of [...CHAMPS_DES_GRAINES, 'surPrimaire', 'surAccent'] as const) {
        const valeur = typeof objet[champ] === 'string' ? normaliserHex(objet[champ]) : null;
        if (valeur) {
          suite[champ] = valeur;
          trouve = true;
        }
      }
      return trouve ? (suite as unknown as Graines) : null;
    } catch {
      return null;
    }
  }
  const codes = (brut.match(/#?\b[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) ?? [])
    .map((c) => normaliserHex(c))
    .filter((c): c is string => c !== null);
  if (codes.length === 0) return null;
  if (codes.length === 1) return genererDepuisUneCouleur(codes[0]!);
  const suite: Record<string, string> = { ...base };
  delete suite.surPrimaire;
  delete suite.surAccent;
  CHAMPS_DES_GRAINES.forEach((champ, i) => {
    if (codes[i]) suite[champ] = codes[i]!;
  });
  return suite as unknown as Graines;
}
