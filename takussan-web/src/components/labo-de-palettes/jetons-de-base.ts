/**
 * TCK-3095 — le design system TEL QUE LE NAVIGATEUR L'A CHARGÉ, relevé dans les feuilles de style.
 *
 * Le labo n'en recopie rien. Il lit dans le CSSOM :
 * · les JETONS déclarés sur `:root` (couche `theme` de Tailwind comprise, et chaque bloc `@media` — la densité du
 *   bureau redéclare `--spacing`, `--text-*` et `--radius` dès `lg`, ADR-0107) ;
 * · les RÈGLES DE CLASSE de quatre familles que Tailwind v4 n'écrit pas en jetons : ombres (`--tw-shadow`, 113 règles
 *   au 2026-12-17), épaisseurs de bordure, tailles de texte (4 686 usages de `text-[…]` arbitraires sur 11 477) et
 *   rayons. Il les relève TOUTES, dans l'ordre des sources, celles qui annulent comprises (`md:shadow-none`,
 *   `last:border-b-0`) : la feuille du labo, hors couche, l'emporte sur chaque couche — réécrire `.border-b` sans
 *   réécrire après lui `last:border-b-0` rendrait une bordure que la page avait retirée.
 * puis {@link ./reglages} réécrit ce qu'il faut. Un jeton ou une classe ajoutés demain suivent sans qu'on y pense.
 */

export interface JetonDeBase {
  /** Les règles conditionnelles qui l'enveloppent (`@media …`), de l'extérieur vers l'intérieur. */
  readonly conditions: readonly string[];
  readonly nom: string;
  readonly valeur: string;
}

export interface RegleDeStyle {
  readonly conditions: readonly string[];
  readonly selecteur: string;
  /** La propriété relevée (`--tw-shadow`, `border-top-width`, `font-size`, `border-radius`…). */
  readonly propriete: string;
  readonly valeur: string;
}

export type Famille = 'ombres' | 'bordures' | 'tailles' | 'rayons';

export interface Releve {
  readonly jetons: readonly JetonDeBase[];
  readonly regles: Readonly<Record<Famille, readonly RegleDeStyle[]>>;
}

export const RELEVE_VIDE: Releve = { jetons: [], regles: { ombres: [], bordures: [], tailles: [], rayons: [] } };

/** Ce que le relevé lit d'une règle CSS — la forme du CSSOM, réduite à ce qui sert (et doublable en test). */
export interface RegleLue {
  readonly cssRules?: ArrayLike<RegleLue>;
  readonly selectorText?: string;
  readonly conditionText?: string;
  readonly media?: { readonly mediaText: string };
  /** Présent sur une `@container` (`CSSContainerRule`). */
  readonly containerQuery?: string;
  /** Présent sur une `@layer` (`CSSLayerBlockRule`). */
  readonly name?: string;
  readonly style?: { readonly length: number; item(i: number): string; getPropertyValue(nom: string): string };
}

/** Les familles de jetons que le labo sait régler. */
export const FAMILLES_RELEVEES = /^--(spacing$|text-|leading-|tracking-|font-weight-|radius)/;

const FAMILLE_DE: readonly [RegExp, Famille][] = [
  [/^--tw-shadow$/, 'ombres'],
  [/^border(-(top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?-width$/, 'bordures'],
  [/^font-size$/, 'tailles'],
  [/^border(-(top|bottom|start|end)-(left|right|start|end))?-radius$|^border-(top|right|bottom|left|start|end|ss|se|es|ee)-radius$/, 'rayons'],
];

/** `:root`, `:root, :host` — et rien d'autre : `:root:has(…)` ou `.dark` ne portent pas la base. */
function estLaRacine(selecteur: string): boolean {
  return selecteur.split(',').every((s) => [':root', ':host'].includes(s.trim()));
}

/** Une règle de classe : le labo n'en réécrit pas d'autres (`*`, `html`, `::before` du préambule restent à la charte). */
function estUneRegleDeClasse(selecteur: string): boolean {
  return selecteur.includes('.') && !selecteur.includes('::') && !/^\s*[*:]/.test(selecteur);
}

/**
 * La condition d'une règle groupante ; `null` si elle est transparente (`@layer` : la feuille du labo, hors couche,
 * l'emporte de toute façon) ; `false` si le labo ne sait pas la reproduire (`@starting-style`…) — son contenu est
 * alors passé, plutôt que rendu sans sa condition.
 */
function conditionDe(regle: RegleLue): string | null | false {
  if (regle.media && typeof regle.conditionText === 'string') return `@media ${regle.conditionText}`;
  if (typeof regle.containerQuery === 'string' && typeof regle.conditionText === 'string') return `@container ${regle.conditionText}`;
  if (typeof regle.conditionText === 'string') return `@supports ${regle.conditionText}`;
  if (typeof regle.name === 'string') return null;
  return false;
}

function vide(): { jetons: JetonDeBase[]; regles: Record<Famille, RegleDeStyle[]> } {
  return { jetons: [], regles: { ombres: [], bordures: [], tailles: [], rayons: [] } };
}

function ajouter(cible: ReturnType<typeof vide>, source: Releve) {
  cible.jetons.push(...source.jetons);
  for (const f of Object.keys(cible.regles) as Famille[]) cible.regles[f].push(...source.regles[f]);
}

export function releverDansLesRegles(regles: ArrayLike<RegleLue>, conditions: readonly string[] = []): Releve {
  const sortie = vide();
  for (let i = 0; i < regles.length; i += 1) {
    const regle = regles[i]!;
    if (regle.selectorText !== undefined && regle.style) {
      const selecteur = regle.selectorText;
      const racine = estLaRacine(selecteur);
      const deClasse = !racine && estUneRegleDeClasse(selecteur);
      for (let k = 0; k < regle.style.length; k += 1) {
        const nom = regle.style.item(k);
        const valeur = regle.style.getPropertyValue(nom).trim();
        if (!valeur) continue;
        if (racine && FAMILLES_RELEVEES.test(nom)) sortie.jetons.push({ conditions, nom, valeur });
        else if (deClasse) {
          const famille = FAMILLE_DE.find(([motif]) => motif.test(nom))?.[1];
          if (famille) sortie.regles[famille].push({ conditions, selecteur, propriete: nom, valeur });
        }
      }
      continue;
    }
    if (regle.cssRules) {
      const condition = conditionDe(regle);
      if (condition === false) continue;
      ajouter(sortie, releverDansLesRegles(regle.cssRules, condition ? [...conditions, condition] : conditions));
    }
  }
  return sortie;
}

/**
 * Relève le design system de toutes les feuilles du document, sauf celles du labo. Une feuille d'une autre origine
 * refuse `cssRules` : elle est passée (aucune ne porte le design system du site).
 */
export function releverLeDocument(doc: Document, exclure: readonly string[]): Releve {
  const sortie = vide();
  for (const feuille of Array.from(doc.styleSheets)) {
    const proprietaire = feuille.ownerNode as Element | null;
    if (proprietaire?.id && exclure.includes(proprietaire.id)) continue;
    let regles: CSSRuleList;
    try {
      regles = feuille.cssRules;
    } catch {
      continue;
    }
    ajouter(sortie, releverDansLesRegles(regles as unknown as ArrayLike<RegleLue>));
  }
  return sortie;
}
