/**
 * TCK-3095 — le design system TEL QUE LE NAVIGATEUR L'A CHARGÉ, relevé dans les feuilles de style.
 *
 * Le labo n'en recopie rien : il lit dans le CSSOM
 * · les jetons déclarés sur `:root` (couche `theme` de Tailwind comprise, et chaque bloc `@media` — la densité du bureau
 *   redéclare `--spacing`, `--text-*` et `--radius` dès `lg`, ADR-0107) ;
 * · les règles qui posent une ombre (`--tw-shadow`) : Tailwind v4 n'en fait pas des jetons, chaque classe — nommée,
 *   arbitraire, sous variante — écrit la sienne (113 règles au 2026-12-17) ;
 * · les règles qui posent une bordure d'un pixel (`.border`, `.border-t`…).
 * puis {@link ./reglages} réécrit ce qu'il faut. Un jeton ou une classe ajoutés demain suivent sans qu'on y pense.
 */

export interface JetonDeBase {
  /** Les conditions `@media` qui l'enveloppent, de l'extérieur vers l'intérieur ; vide : sans condition. */
  readonly medias: readonly string[];
  readonly nom: string;
  readonly valeur: string;
}

export interface RegleDeStyle {
  readonly medias: readonly string[];
  readonly selecteur: string;
  /** La propriété relevée (`--tw-shadow`, `border-width`, `border-top-width`…). */
  readonly propriete: string;
  readonly valeur: string;
}

export interface Releve {
  readonly jetons: readonly JetonDeBase[];
  readonly ombres: readonly RegleDeStyle[];
  readonly bordures: readonly RegleDeStyle[];
}

export const RELEVE_VIDE: Releve = { jetons: [], ombres: [], bordures: [] };

/** Ce que le relevé lit d'une règle CSS — la forme du CSSOM, réduite à ce qui sert (et doublable en test). */
export interface RegleLue {
  readonly cssRules?: ArrayLike<RegleLue>;
  readonly selectorText?: string;
  readonly conditionText?: string;
  readonly media?: { readonly mediaText: string };
  readonly style?: { readonly length: number; item(i: number): string; getPropertyValue(nom: string): string };
}

/** Les familles de jetons que le labo sait régler. */
export const FAMILLES_RELEVEES = /^--(spacing$|text-|leading-|tracking-|font-weight-|radius)/;
const BORDURES = /^border(-(top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?-width$/;

/** `:root`, `:root, :host` — et rien d'autre : `:root:has(…)` ou `.dark` ne portent pas la base. */
function estLaRacine(selecteur: string): boolean {
  return selecteur.split(',').every((s) => [':root', ':host'].includes(s.trim()));
}

/** Une ombre que le labo remplace : portée par une classe, ni nulle, ni intérieure, ni un simple contour. */
function estUneOmbreAReecrire(selecteur: string, valeur: string): boolean {
  if (!selecteur.includes('.') || selecteur.includes('::') || /^[*:]/.test(selecteur.trim())) return false;
  const v = valeur.trim();
  return v !== '' && v !== '0 0 #0000' && !v.startsWith('inset') && !v.startsWith('0 0 0 ');
}

export function releverDansLesRegles(regles: ArrayLike<RegleLue>, medias: readonly string[] = []): Releve {
  const jetons: JetonDeBase[] = [];
  const ombres: RegleDeStyle[] = [];
  const bordures: RegleDeStyle[] = [];
  for (let i = 0; i < regles.length; i += 1) {
    const regle = regles[i]!;
    if (regle.selectorText !== undefined && regle.style) {
      const selecteur = regle.selectorText;
      const racine = estLaRacine(selecteur);
      for (let k = 0; k < regle.style.length; k += 1) {
        const nom = regle.style.item(k);
        const valeur = regle.style.getPropertyValue(nom).trim();
        if (!valeur) continue;
        if (racine && FAMILLES_RELEVEES.test(nom)) jetons.push({ medias, nom, valeur });
        else if (nom === '--tw-shadow' && estUneOmbreAReecrire(selecteur, valeur))
          ombres.push({ medias, selecteur, propriete: nom, valeur });
        else if (BORDURES.test(nom) && valeur === '1px' && selecteur.startsWith('.border'))
          bordures.push({ medias, selecteur, propriete: nom, valeur });
      }
      continue;
    }
    if (regle.cssRules) {
      // `@media` : sa condition enveloppe ; `@layer`, `@supports` : transparents (la feuille du labo, hors couche,
      // l'emporte de toute façon sur une couche).
      const condition = regle.media && typeof regle.conditionText === 'string' ? regle.conditionText : null;
      const interieur = releverDansLesRegles(regle.cssRules, condition ? [...medias, condition] : medias);
      jetons.push(...interieur.jetons);
      ombres.push(...interieur.ombres);
      bordures.push(...interieur.bordures);
    }
  }
  return { jetons, ombres, bordures };
}

/**
 * Relève le design system de toutes les feuilles du document, sauf celles du labo. Une feuille d'une autre origine
 * refuse `cssRules` : elle est passée (aucune ne porte le design system du site).
 */
export function releverLeDocument(doc: Document, exclure: readonly string[]): Releve {
  const jetons: JetonDeBase[] = [];
  const ombres: RegleDeStyle[] = [];
  const bordures: RegleDeStyle[] = [];
  for (const feuille of Array.from(doc.styleSheets)) {
    const proprietaire = feuille.ownerNode as Element | null;
    if (proprietaire?.id && exclure.includes(proprietaire.id)) continue;
    let regles: CSSRuleList;
    try {
      regles = feuille.cssRules;
    } catch {
      continue;
    }
    const r = releverDansLesRegles(regles as unknown as ArrayLike<RegleLue>);
    jetons.push(...r.jetons);
    ombres.push(...r.ombres);
    bordures.push(...r.bordures);
  }
  return { jetons, ombres, bordures };
}
