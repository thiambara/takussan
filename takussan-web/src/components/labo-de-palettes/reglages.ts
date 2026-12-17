import type { Famille, Releve, RegleDeStyle } from './jetons-de-base';
import { feuilleDeLaPalette, GRAINES_LIN, type Graines, paletteParId } from './palettes';
import { pileDePolice, policeParId, urlDesPolices } from './typographie';

/**
 * TCK-3095 — les RÉGLAGES du labo du design system, les thèmes qui les préremplissent, et la feuille qu'ils rendent.
 *
 * Chaque axe est indépendant (couleurs, typographie, formes, densité, profondeur) : un thème les pose tous, puis
 * chacun se change seul — les couleurs d'Apple avec la typographie d'Airbnb et des angles droits. La valeur neutre de
 * chaque axe (`1`, `0`, `null`, `'charte'`) ne rend RIEN : la charte reste celle de `globals.css`.
 */

export type ChoixDeCouleurs = 'lin' | 'apple' | 'airbnb' | 'stripe' | 'linear' | 'revolut' | 'perso';
export type Profondeur = 'charte' | 'plat' | 'doux' | 'marque';

export interface Typographie {
  /** Police des titres (`font-display`, `font-heading`) ; `null` : celle de la charte. */
  readonly titres: string | null;
  /** Police du texte (`font-sans`, le corps) ; `null` : celle de la charte. */
  readonly texte: string | null;
  /** Facteur sur toute l'échelle de taille (`--text-*`). */
  readonly echelle: number;
  /** Décalage de graisse (en unités de `font-weight`) des graisses demi-grasse et au-delà. */
  readonly graisse: number;
  /** Décalage d'interlettrage, en `em`, ajouté à chaque `--tracking-*`. */
  readonly interlettrage: number;
  /** Facteur sur les interlignes (`--leading-*`, `--text-*--line-height`). */
  readonly interligne: number;
}

export interface Reglages {
  readonly couleurs: { readonly choix: ChoixDeCouleurs; readonly perso: Graines };
  readonly typo: Typographie;
  /** Facteur sur les rayons (`--radius*`) : 0 = angles droits. */
  readonly rayon: number;
  /** Facteur sur l'unité d'espacement (`--spacing`), donc sur marges, `gap`, hauteurs des contrôles. */
  readonly densite: number;
  readonly profondeur: Profondeur;
  /** Épaisseur des bordures d'un pixel (`border`, `border-t`…), en px : 0 les retire. */
  readonly bordure: number;
}

export const TYPO_CHARTE: Typographie = { titres: null, texte: null, echelle: 1, graisse: 0, interlettrage: 0, interligne: 1 };

export const REGLAGES_CHARTE: Reglages = {
  couleurs: { choix: 'lin', perso: GRAINES_LIN },
  typo: TYPO_CHARTE,
  rayon: 1,
  densite: 1,
  profondeur: 'charte',
  bordure: 1,
};

/** Les bornes de chaque curseur — la validation d'un état lu ou d'un lien partagé s'y tient aussi. */
export const BORNES = {
  echelle: { min: 0.85, max: 1.25, pas: 0.01 },
  graisse: { min: -200, max: 200, pas: 100 },
  interlettrage: { min: -0.05, max: 0.05, pas: 0.005 },
  interligne: { min: 0.85, max: 1.3, pas: 0.01 },
  rayon: { min: 0, max: 3, pas: 0.05 },
  densite: { min: 0.8, max: 1.2, pas: 0.01 },
  bordure: { min: 0, max: 2, pas: 0.5 },
} as const;

export type IdentifiantDeTheme = 'takussan' | 'apple' | 'airbnb' | 'stripe' | 'linear' | 'revolut';

export interface Theme {
  readonly id: IdentifiantDeTheme;
  /** Nom propre — jamais traduit. */
  readonly nom: string;
  readonly reglages: Reglages;
}

function theme(id: IdentifiantDeTheme, nom: string, r: Omit<Reglages, 'couleurs'> & { couleurs: ChoixDeCouleurs }): Theme {
  return { id, nom, reglages: { ...r, couleurs: { choix: r.couleurs, perso: GRAINES_LIN } } };
}

/**
 * Les thèmes complets. Les polices sont des SUBSTITUTS libres des polices de marque (cf. `typographie.ts`) ; rayons,
 * densité et profondeur traduisent le caractère de chaque interface : Apple aéré et doux, Airbnb rond et porté
 * d'ombres, Stripe net et fin, Linear dense et plat, Revolut monochrome à boutons-pilules.
 */
export const THEMES: readonly Theme[] = [
  { id: 'takussan', nom: 'Takussan', reglages: REGLAGES_CHARTE },
  theme('apple', 'Apple', {
    couleurs: 'apple',
    typo: { titres: 'systeme', texte: 'systeme', echelle: 1.04, graisse: 0, interlettrage: -0.01, interligne: 1 },
    rayon: 1.5,
    densite: 1.06,
    profondeur: 'doux',
    bordure: 1,
  }),
  theme('airbnb', 'Airbnb', {
    couleurs: 'airbnb',
    typo: { titres: 'nunito-sans', texte: 'nunito-sans', echelle: 1, graisse: 100, interlettrage: -0.01, interligne: 1 },
    rayon: 1.35,
    densite: 1,
    profondeur: 'marque',
    bordure: 1,
  }),
  theme('stripe', 'Stripe', {
    couleurs: 'stripe',
    typo: { titres: 'inter-tight', texte: 'inter', echelle: 1, graisse: -100, interlettrage: -0.015, interligne: 1.03 },
    rayon: 0.6,
    densite: 1.02,
    profondeur: 'doux',
    bordure: 1,
  }),
  theme('linear', 'Linear', {
    couleurs: 'linear',
    typo: { titres: 'inter', texte: 'inter', echelle: 0.96, graisse: 0, interlettrage: -0.02, interligne: 1 },
    rayon: 0.8,
    densite: 0.92,
    profondeur: 'plat',
    bordure: 1,
  }),
  theme('revolut', 'Revolut', {
    couleurs: 'revolut',
    typo: { titres: 'manrope', texte: 'manrope', echelle: 1, graisse: 100, interlettrage: -0.02, interligne: 1 },
    rayon: 2,
    densite: 1.05,
    profondeur: 'plat',
    bordure: 1.5,
  }),
];

export function themeParId(id: string | null | undefined): Theme | undefined {
  return id ? THEMES.find((t) => t.id === id) : undefined;
}

export function grainesDesCouleurs(c: Reglages['couleurs']): Graines {
  if (c.choix === 'perso') return c.perso;
  return paletteParId(c.choix)?.graines ?? c.perso;
}

/** Deux réglages rendent-ils la même chose ? (La palette perso ne compte que si elle est choisie.) */
export function memesReglages(a: Reglages, b: Reglages): boolean {
  const couleurs = (r: Reglages) => (r.couleurs.choix === 'perso' ? JSON.stringify(r.couleurs) : r.couleurs.choix);
  return (
    couleurs(a) === couleurs(b) &&
    JSON.stringify(a.typo) === JSON.stringify(b.typo) &&
    a.rayon === b.rayon &&
    a.densite === b.densite &&
    a.profondeur === b.profondeur &&
    a.bordure === b.bordure
  );
}

const PORTEE = 'html:root';
const arrondi = (n: number) => Number(n.toFixed(4));

/** Ce que chaque réglage fait d'un jeton relevé ; `null` : le jeton ne bouge pas. */
function jetonRegle(nom: string, valeur: string, r: Reglages): string | null {
  const { typo } = r;
  if (nom === '--spacing') return r.densite === 1 ? null : `calc(${valeur} * ${arrondi(r.densite)})`;
  if (nom.startsWith('--radius')) {
    // Un rayon qui lit `--radius` le suit déjà ; le multiplier encore doublerait l'effet.
    if (r.rayon === 1 || valeur.includes('var(--radius')) return null;
    return `calc(${valeur} * ${arrondi(r.rayon)})`;
  }
  if (/^--text-.+--line-height$/.test(nom) || nom.startsWith('--leading-')) {
    if (typo.interligne === 1 || /var\(--(text|leading)-/.test(valeur)) return null;
    return `calc(${valeur} * ${arrondi(typo.interligne)})`;
  }
  if (nom.startsWith('--text-') && !nom.slice(7).includes('--')) {
    if (typo.echelle === 1 || valeur.includes('var(--text-')) return null;
    return `calc(${valeur} * ${arrondi(typo.echelle)})`;
  }
  if (nom.startsWith('--tracking-')) {
    if (typo.interlettrage === 0 || valeur.includes('var(--tracking-')) return null;
    return `calc(${valeur} + ${arrondi(typo.interlettrage)}em)`;
  }
  if (/^--font-weight-(semibold|bold|extrabold|black)$/.test(nom)) {
    if (typo.graisse === 0) return null;
    return `clamp(100, calc(${valeur} + ${typo.graisse}), 900)`;
  }
  return null;
}

function bloc(selecteur: string, declarations: readonly string[]): string {
  return `${selecteur} {\n${declarations.map((d) => `  ${d}`).join('\n')}\n}`;
}

function envelopper(conditions: readonly string[], corps: string): string {
  return conditions.reduceRight((interieur, c) => `${c} {\n${interieur}\n}`, corps);
}

/** Le composant du labo — ses descendants gardent la charte : il ne bouge pas sous le curseur qui le règle. */
export const SELECTEUR_DU_LABO = '[data-outil-de-preproduction]';
const HORS_DU_LABO = `:not(${SELECTEUR_DU_LABO}, ${SELECTEUR_DU_LABO} *)`;

/** Une règle relevée, réécrite hors couche, sur le document et jamais sur le labo. */
function regleReecrite(r: RegleDeStyle, valeur: string, isoler: boolean): string {
  return envelopper(r.conditions, `${PORTEE} :is(${r.selecteur})${isoler ? HORS_DU_LABO : ''} { ${r.propriete}: ${valeur}; }`);
}

/** Une ombre que le labo remplace : ni nulle, ni intérieure, ni un simple contour. Les autres sont reprises telles quelles. */
function estUneOmbreAReecrire(valeur: string): boolean {
  const v = valeur.trim();
  return v !== '0 0 #0000' && !v.startsWith('inset') && !v.startsWith('0 0 0 ');
}

/** Une longueur littérale (`13px`, `0.8125rem`) — pas un `var()`, pas un `em` (relatif au parent, déjà réglé). */
const LONGUEUR = /^(-?[\d.]+)(px|rem)$/;

/**
 * Ce que chaque famille de règles de classe devient sous des réglages : `null` si la famille n'est pas réglée (elle
 * n'est pas réémise du tout) ; sinon, une fonction qui rend la valeur de chaque règle — RÉÉCRITE si elle est
 * concernée, TELLE QUELLE sinon. Les reprendre toutes, dans l'ordre, garde la cascade de la page : une règle qui
 * annule (`md:shadow-none`) l'emporte encore sur celle qu'elle annulait, maintenant réécrite hors couche.
 */
function transformation(famille: Famille, r: Reglages): ((regle: RegleDeStyle) => string) | null {
  switch (famille) {
    case 'ombres': {
      if (r.profondeur === 'charte') return null;
      const p = r.profondeur;
      return (g) => (estUneOmbreAReecrire(g.valeur) ? (ombreReecrite(g.valeur, p) ?? g.valeur) : g.valeur);
    }
    case 'bordures':
      return r.bordure === 1 ? null : (g) => (g.valeur === '1px' ? `${arrondi(r.bordure)}px` : g.valeur);
    case 'tailles':
      return r.typo.echelle === 1 ? null : (g) => (LONGUEUR.test(g.valeur) ? `calc(${g.valeur} * ${arrondi(r.typo.echelle)})` : g.valeur);
    case 'rayons':
      return r.rayon === 1
        ? null
        : (g) => {
            const m = LONGUEUR.exec(g.valeur);
            // `rounded-full` (une longueur immense) reste rond, quel que soit le facteur.
            const pixels = m ? Number(m[1]) * (m[2] === 'rem' ? 16 : 1) : Infinity;
            return m && pixels < 1000 ? `calc(${g.valeur} * ${arrondi(r.rayon)})` : g.valeur;
          };
  }
}

const FAMILLES: readonly Famille[] = ['ombres', 'bordures', 'tailles', 'rayons'];

const mel = (pourcent: number) => `color-mix(in srgb, var(--shadow-color, #000) ${pourcent}%, transparent)`;
const px = (n: number) => `${Math.round(n)}px`;

/** Le flou de la première ombre d'une valeur (`0 10px 15px -3px …` → 15) ; `null` : illisible. */
export function flouDeLOmbre(valeur: string): number | null {
  const m = /^\s*(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?/.exec(valeur);
  return m ? Number(m[3]) : null;
}

/**
 * L'ombre d'une règle sous une profondeur : `plat` les éteint toutes ; `doux` et `marque` gardent la HIÉRARCHIE de la
 * charte — une ombre floue de 50 px reste plus haute qu'une de 3 px — en changeant leur caractère. Un filet sans flou
 * (`0 1px 0`) ne bouge qu'à `plat`.
 */
export function ombreReecrite(valeur: string, p: Exclude<Profondeur, 'charte'>): string | null {
  if (p === 'plat') return '0 0 #0000';
  const b = flouDeLOmbre(valeur);
  if (b === null || b <= 1) return null;
  if (p === 'doux') return `0 1px 2px ${mel(5)}, 0 ${px(b * 0.3)} ${px(b * 0.9)} -${px(b * 0.3)} ${mel(12)}`;
  return `0 0 0 1px ${mel(6)}, 0 ${px(b * 0.35)} ${px(b * 1.1)} 0 ${mel(22)}`;
}

/** Le relevé est-il touché par d'autres axes que les couleurs ? (Sinon le labo n'a pas à s'isoler.) */
function reglageHorsCouleurs(r: Reglages): boolean {
  const t = r.typo;
  return t.echelle !== 1 || t.graisse !== 0 || t.interlettrage !== 0 || t.interligne !== 1 || r.rayon !== 1 || r.densite !== 1;
}

function parConditions<T extends { conditions: readonly string[] }>(
  elements: readonly T[],
  declaration: (e: T) => { nom: string; texte: string } | null,
): { conditions: readonly string[]; declarations: string[] }[] {
  const groupes = new Map<string, { conditions: readonly string[]; declarations: string[] }>();
  for (const e of elements) {
    const d = declaration(e);
    if (!d) continue;
    const cle = e.conditions.join(' && ');
    const groupe = groupes.get(cle) ?? { conditions: e.conditions, declarations: [] };
    // La dernière déclaration d'un même jeton dans un même bloc l'emporte, comme dans la cascade.
    const deja = groupe.declarations.findIndex((x) => x.startsWith(`${d.nom}:`));
    if (deja >= 0) groupe.declarations.splice(deja, 1);
    groupe.declarations.push(`${d.nom}: ${d.texte};`);
    groupes.set(cle, groupe);
  }
  return [...groupes.values()].sort((a, b) => a.conditions.length - b.conditions.length);
}

/**
 * La feuille complète des réglages, sur le design system relevé dans le document. Vide quand tout est à la charte.
 * Hors couche (`@layer`) : elle l'emporte sur `theme` et `utilities` sans compter sur la spécificité.
 */
export function feuilleDesReglages(r: Reglages, releve: Releve, { isoler = true }: { isoler?: boolean } = {}): string {
  const parties: string[] = [];
  if (r.couleurs.choix !== 'lin') parties.push(feuilleDeLaPalette(grainesDesCouleurs(r.couleurs)));

  const polices: string[] = [];
  const titres = policeParId(r.typo.titres);
  const texte = policeParId(r.typo.texte);
  if (titres) polices.push(`--font-bricolage: ${pileDePolice(titres)};`, `--font-bricolage-ext: ${pileDePolice(titres)};`);
  if (texte) polices.push(`--font-dm-sans: ${pileDePolice(texte)};`, `--font-dm-sans-ext: ${pileDePolice(texte)};`);
  if (polices.length) parties.push(bloc(PORTEE, polices));

  for (const { conditions, declarations } of parConditions(releve.jetons, (j) => {
    const texte = jetonRegle(j.nom, j.valeur, r);
    return texte === null ? null : { nom: j.nom, texte };
  }))
    parties.push(envelopper(conditions, bloc(PORTEE, declarations)));

  // L'interlettrage vaut aussi pour le texte qui ne porte aucune classe `tracking-*`.
  if (r.typo.interlettrage !== 0) parties.push(`${PORTEE} body { letter-spacing: ${arrondi(r.typo.interlettrage)}em; }`);

  for (const famille of FAMILLES) {
    const valeur = transformation(famille, r);
    if (valeur) for (const g of releve.regles[famille]) parties.push(regleReecrite(g, valeur(g), isoler));
  }

  // Le labo garde la charte : ses jetons sont redéclarés sur lui, à leur valeur relevée, dans les mêmes blocs — un
  // jeton dérivé (`--radius-md: calc(var(--radius) * .8)`) se résout là où il est déclaré.
  if (isoler && reglageHorsCouleurs(r)) {
    for (const { conditions, declarations } of parConditions(releve.jetons, (j) => ({ nom: j.nom, texte: j.valeur })))
      parties.push(envelopper(conditions, bloc(`${PORTEE} ${SELECTEUR_DU_LABO}`, declarations)));
  }
  if (isoler && r.typo.interlettrage !== 0) parties.push(`${PORTEE} ${SELECTEUR_DU_LABO} { letter-spacing: normal; }`);
  return parties.join('\n');
}

/** Les polices à charger pour ces réglages (Google Fonts), ou `null`. */
export function urlDesPolicesDesReglages(r: Reglages): string | null {
  return urlDesPolices([policeParId(r.typo.titres), policeParId(r.typo.texte)]);
}

/** Ce qu'on copie pour l'intégrer : la même feuille, sous `:root`, sans l'isolation du labo. */
export function cssDesReglagesAExporter(r: Reglages, releve: Releve): string {
  return feuilleDesReglages(r, releve, { isoler: false }).replaceAll(`${PORTEE} `, ':root ').replaceAll(PORTEE, ':root');
}
