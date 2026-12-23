// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { type RegleLue, releverDansLesRegles } from '../jetons-de-base';
import {
  cssDesReglagesAExporter,
  feuilleDesReglages,
  memesReglages,
  ombreReecrite,
  REGLAGES_CHARTE,
  type Reglages,
  THEMES,
} from '../reglages';
import { decoderLesReglages, encoderLesReglages, reglagesValides } from '../stockage';
import { POLICES, urlDesApercus, urlDesPolices } from '../typographie';

/**
 * TCK-3095 — le moteur du labo du design system : le relevé du CSSOM, la feuille qu'il rend, le lien partagé. Les
 * règles sont doublées dans la forme du CSSOM — y compris ce que Tailwind v4 émet réellement (couche `theme`,
 * densité du bureau sous `@media`, ombres de classe) — ; le navigateur vérifie le reste.
 */

function regle(selectorText: string, decl: Record<string, string>): RegleLue {
  const noms = Object.keys(decl);
  return { selectorText, style: { length: noms.length, item: (i) => noms[i]!, getPropertyValue: (n) => decl[n] ?? '' } };
}
const media = (condition: string, regles: RegleLue[]): RegleLue => ({ media: { mediaText: condition }, conditionText: condition, cssRules: regles });
const couche = (regles: RegleLue[]): RegleLue => ({ name: 'utilities', cssRules: regles });
const depart = (regles: RegleLue[]): RegleLue => ({ cssRules: regles }); // `@starting-style` : ni condition, ni couche
const conteneur = (condition: string, regles: RegleLue[]): RegleLue => ({ containerQuery: condition, conditionText: condition, cssRules: regles });

const FEUILLE_DU_SITE: RegleLue[] = [
  couche([
    regle(':root, :host', {
      '--spacing': '.25rem',
      '--text-sm': '.875rem',
      '--text-sm--line-height': 'calc(1.25 / .875)',
      '--font-weight-semibold': '600',
      '--font-weight-normal': '400',
      '--tracking-tight': '-.025em',
      '--radius-md': 'calc(var(--radius) * .8)',
      '--color-zinc-950': '#09090b',
    }),
  ]),
  regle(':root', { '--radius': '.625rem', '--primary': '#123456' }),
  regle('.dark', { '--radius': '1rem' }),
  media('(min-width:64rem)', [regle(':root', { '--spacing': '.225rem', '--text-sm': '.7875rem' })]),
  couche([
    regle('.shadow-lg', { '--tw-shadow': '0 10px 15px -3px var(--tw-shadow-color,#0000001a)' }),
    regle('.shadow-none', { '--tw-shadow': '0 0 #0000' }),
    regle('.shadow-\\[inset_2px_0_0_var\\(--primary\\)\\]', { '--tw-shadow': 'inset 2px 0 0 var(--primary)' }),
    regle('*, ::before', { '--tw-shadow': '0 0 #0000' }),
    regle('.border', { 'border-width': '1px' }),
    regle('.border-2', { 'border-width': '2px' }),
    regle('.last\\:border-b-0:last-child', { 'border-bottom-width': '0' }),
    regle('.text-sm', { 'font-size': 'var(--text-sm)' }),
    regle('.text-\\[13px\\]', { 'font-size': '13px' }),
    regle('.rounded-full', { 'border-radius': '3.40282e38px' }),
    regle('.rounded-\\[10px\\]', { 'border-radius': '10px' }),
    media('(min-width:48rem)', [
      regle('.md\\:shadow-2xl', { '--tw-shadow': '0 25px 50px -12px #00000040' }),
      regle('.md\\:shadow-none', { '--tw-shadow': '0 0 #0000' }),
      regle('.md\\:text-sm', { 'font-size': 'var(--text-sm)' }),
    ]),
    conteneur('(min-width: 30rem)', [regle('.\\@md\\:text-\\[15px\\]', { 'font-size': '15px' })]),
    depart([regle('.starting\\:text-\\[2px\\]', { 'font-size': '2px' })]),
  ]),
];

const releve = releverDansLesRegles(FEUILLE_DU_SITE);

describe('le relevé du CSSOM', () => {
  it('lit les jetons de forme de `:root`, dans leurs blocs @media, et rien d’autre', () => {
    const noms = releve.jetons.map((j) => `${j.conditions.join('&')}|${j.nom}`);
    expect(noms).toContain('|--spacing');
    expect(noms).toContain('@media (min-width:64rem)|--spacing');
    expect(noms).toContain('|--radius');
    expect(noms).not.toContain('|--primary'); // les couleurs ont leur propre chemin (palettes)
    expect(noms).not.toContain('|--color-zinc-950');
    expect(releve.jetons.filter((j) => j.nom === '--radius')).toHaveLength(1); // `.dark` n'est pas la base
  });

  it('lit TOUTES les règles de classe des quatre familles, annulations comprises, dans l’ordre des sources', () => {
    expect(releve.regles.ombres.map((o) => o.selecteur)).toEqual([
      '.shadow-lg',
      '.shadow-none',
      '.shadow-\\[inset_2px_0_0_var\\(--primary\\)\\]',
      '.md\\:shadow-2xl',
      '.md\\:shadow-none',
    ]);
    expect(releve.regles.ombres[3]!.conditions).toEqual(['@media (min-width:48rem)']);
    expect(releve.regles.bordures.map((b) => b.selecteur)).toEqual(['.border', '.border-2', '.last\\:border-b-0:last-child']);
    expect(releve.regles.tailles.map((t) => t.selecteur)).toEqual(['.text-sm', '.text-\\[13px\\]', '.md\\:text-sm', '.\\@md\\:text-\\[15px\\]']);
    expect(releve.regles.tailles[3]!.conditions).toEqual(['@container (min-width: 30rem)']);
  });

  it('passe le préambule (`*`) et ce qu’il ne sait pas reproduire (`@starting-style`)', () => {
    expect(releve.regles.ombres.some((o) => o.selecteur.startsWith('*'))).toBe(false);
    expect(releve.regles.tailles.some((t) => t.selecteur.includes('starting'))).toBe(false);
  });
});

const avec = (partiel: Partial<Reglages>): Reglages => ({ ...REGLAGES_CHARTE, ...partiel });

describe('la feuille des réglages', () => {
  it('est vide à la charte : rien ne se superpose à globals.css', () => {
    expect(feuilleDesReglages(REGLAGES_CHARTE, releve)).toBe('');
  });

  it('la densité multiplie `--spacing` dans chaque bloc où la base le déclare', () => {
    const f = feuilleDesReglages(avec({ densite: 1.1 }), releve);
    expect(f).toContain('--spacing: calc(.25rem * 1.1);');
    expect(f).toMatch(/@media \(min-width:64rem\) \{\nhtml:root \{\n {2}--spacing: calc\(\.225rem \* 1\.1\);/);
  });

  it('le rayon ne multiplie pas deux fois un rayon dérivé de `--radius`', () => {
    const f = feuilleDesReglages(avec({ rayon: 2 }), releve);
    expect(f).toContain('--radius: calc(.625rem * 2);');
    expect(f).not.toMatch(/html:root \{[^}]*--radius-md: calc/);
  });

  it('la typographie : échelle, interligne, graisse des seules graisses fortes, interlettrage', () => {
    const f = feuilleDesReglages(avec({ typo: { ...REGLAGES_CHARTE.typo, echelle: 1.1, interligne: 1.2, graisse: 100, interlettrage: 0.01 } }), releve);
    expect(f).toContain('--text-sm: calc(.875rem * 1.1);');
    expect(f).toContain('--text-sm--line-height: calc(calc(1.25 / .875) * 1.2);');
    expect(f).toContain('--font-weight-semibold: clamp(100, calc(600 + 100), 900);');
    expect(f).not.toMatch(/html:root \{[^}]*--font-weight-normal: clamp/);
    expect(f).toContain('--tracking-tight: calc(-.025em + 0.01em);');
    expect(f).toContain('html:root body { letter-spacing: 0.01em; }');
  });

  it('les polices passent par les variables de next/font, titres et texte séparément', () => {
    const f = feuilleDesReglages(avec({ typo: { ...REGLAGES_CHARTE.typo, titres: 'fraunces', texte: 'inter' } }), releve);
    expect(f).toContain('--font-bricolage: "Fraunces", ui-serif, Georgia, serif;');
    expect(f).toContain('--font-dm-sans-ext: "Inter", ui-sans-serif, system-ui, sans-serif;');
  });

  it('les ombres et bordures relevées sont réécrites hors du labo, sous leur condition', () => {
    const f = feuilleDesReglages(avec({ profondeur: 'plat', bordure: 2 }), releve);
    expect(f).toContain('html:root :is(.shadow-lg):not([data-outil-de-preproduction], [data-outil-de-preproduction] *) { --tw-shadow: 0 0 #0000; }');
    expect(f).toMatch(/@media \(min-width:48rem\) \{\nhtml:root :is\(\.md\\:shadow-2xl\)/);
    expect(f).toContain('html:root :is(.border):not([data-outil-de-preproduction], [data-outil-de-preproduction] *) { border-width: 2px; }');
  });

  it('une règle qui annule est reprise APRÈS celle qu’elle annule : la cascade de la page tient', () => {
    const f = feuilleDesReglages(avec({ profondeur: 'marque', bordure: 2 }), releve);
    const ordre = (motif: string) => f.indexOf(motif);
    expect(ordre(':is(.md\\:shadow-none)')).toBeGreaterThan(ordre(':is(.md\\:shadow-2xl)'));
    expect(f).toMatch(/:is\(\.md\\:shadow-none\)[^{]*\{ --tw-shadow: 0 0 #0000; \}/);
    expect(ordre(':is(.last\\:border-b-0:last-child)')).toBeGreaterThan(ordre(':is(.border)'));
    expect(f).toMatch(/:is\(\.last\\:border-b-0:last-child\)[^{]*\{ border-bottom-width: 0; \}/);
    expect(f).toMatch(/:is\(\.border-2\)[^{]*\{ border-width: 2px; \}/); // reprise telle quelle
  });

  it('l’échelle atteint les tailles arbitraires, reprend les autres telles quelles, garde les @container', () => {
    const f = feuilleDesReglages(avec({ typo: { ...REGLAGES_CHARTE.typo, echelle: 1.1 } }), releve);
    expect(f).toMatch(/:is\(\.text-\\\[13px\\\]\)[^{]*\{ font-size: calc\(13px \* 1\.1\); \}/);
    expect(f).toMatch(/:is\(\.md\\:text-sm\)[^{]*\{ font-size: var\(--text-sm\); \}/);
    expect(f).toMatch(/@container \(min-width: 30rem\) \{\nhtml:root :is\(\.\\@md\\:text-\\\[15px\\\]\)[^{]*\{ font-size: calc\(15px \* 1\.1\); \}/);
  });

  it('le rayon atteint les rayons arbitraires, et un rond reste rond', () => {
    const f = feuilleDesReglages(avec({ rayon: 0 }), releve);
    expect(f).toMatch(/:is\(\.rounded-\\\[10px\\\]\)[^{]*\{ border-radius: calc\(10px \* 0\); \}/);
    expect(f).toMatch(/:is\(\.rounded-full\)[^{]*\{ border-radius: 3\.40282e38px; \}/);
  });

  it('le labo garde la charte : ses jetons de base lui sont redéclarés, dans les mêmes blocs', () => {
    const f = feuilleDesReglages(avec({ densite: 0.9 }), releve);
    expect(f).toMatch(/html:root \[data-outil-de-preproduction\] \{[^}]*--spacing: \.25rem;[^}]*--radius-md: calc\(var\(--radius\) \* \.8\);/);
    expect(f).toMatch(/@media \(min-width:64rem\) \{\nhtml:root \[data-outil-de-preproduction\] \{\n {2}--spacing: \.225rem;/);
  });

  it('l’export est sous `:root`, sans l’isolation du labo', () => {
    const css = cssDesReglagesAExporter(avec({ densite: 0.9, profondeur: 'plat' }), releve);
    expect(css).toContain(':root {\n  --spacing: calc(.25rem * 0.9);');
    expect(css).not.toContain('data-outil-de-preproduction');
    expect(css).not.toContain('html:root');
  });

  it('les ombres douces et marquées gardent la hiérarchie de la charte', () => {
    expect(ombreReecrite('0 1px 0 #000', 'doux')).toBeNull(); // un filet sans flou ne bouge qu'à « plat »
    const flou = (v: string) => Math.max(...[...v.matchAll(/0 \d+px (\d+)px/g)].map((m) => Number(m[1])));
    expect(flou(ombreReecrite('0 25px 50px -12px #000', 'doux')!)).toBeGreaterThan(flou(ombreReecrite('0 1px 3px #000', 'doux')!));
  });
});

describe('les thèmes', () => {
  it('Takussan est la charte, et chaque autre thème en diffère', () => {
    expect(memesReglages(THEMES[0]!.reglages, REGLAGES_CHARTE)).toBe(true);
    for (const t of THEMES.slice(1)) expect(memesReglages(t.reglages, REGLAGES_CHARTE)).toBe(false);
  });

  it('chaque thème est un réglage valide : il survit tel quel à la validation', () => {
    for (const t of THEMES) expect(reglagesValides(JSON.parse(JSON.stringify(t.reglages)))).toEqual(t.reglages);
  });
});

describe('le lien partagé', () => {
  it('fait l’aller-retour', () => {
    const r = THEMES.find((t) => t.id === 'stripe')!.reglages;
    expect(decoderLesReglages(encoderLesReglages(r))).toEqual(r);
  });

  it('borne ce qu’il reçoit et rejette l’illisible', () => {
    const code = btoa(JSON.stringify({ densite: 40, rayon: -3, typo: { titres: 'comic-sans', graisse: 157 }, profondeur: 'x' }));
    const r = decoderLesReglages(code)!;
    expect(r.densite).toBe(1.2);
    expect(r.rayon).toBe(0);
    expect(r.typo.titres).toBeNull();
    expect(r.typo.graisse).toBe(200);
    expect(r.profondeur).toBe('charte');
    expect(decoderLesReglages('%%%')).toBeNull();
  });
});

describe('les polices', () => {
  it('l’adresse Google Fonts ne porte que les polices choisies, « Système » n’en charge aucune', () => {
    const inter = POLICES.find((p) => p.id === 'inter')!;
    expect(urlDesPolices([inter, inter])).toBe('https://fonts.googleapis.com/css2?family=Inter:wght@100..900&display=swap');
    expect(urlDesPolices([POLICES.find((p) => p.id === 'systeme')])).toBeNull();
  });

  it('les aperçus ne demandent que les glyphes de l’échantillon', () => {
    const url = urlDesApercus('Aa');
    expect(url).toContain('text=Aa');
    expect(url).not.toContain('wght@');
    expect(url.match(/family=/g)).toHaveLength(POLICES.filter((p) => p.google).length);
  });
});
