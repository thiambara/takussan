import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import { beforeAll, describe, expect, it } from 'vitest';

import { PORTEE_DE_LA_CONSOLE } from '@/lib/jetons-de-l-app';
import { cn } from '@/lib/utils';

/**
 * ADR-0142, amendement du 2026-12-03 — LA PORTÉE DE LA CONSOLE, lue dans `globals.css` (bloc
 * `portee-de-la-console`) et dans la feuille que compile le Tailwind du dépôt.
 *
 * Trois propriétés, et ce test les garde :
 *  - le site public ne bouge pas : chaque jeton vaut par défaut la classe d'avant ;
 *  - `/app` ne bouge pas : ses variantes `portee-app:` d'avant (en-tête de table, pastille) sont
 *    reprises en jetons à la même valeur ;
 *  - la console gagne sur `/app` : sa coque porte les DEUX marqueurs, à spécificité égale, et c'est
 *    l'ordre de la feuille qui départage — ses règles viennent après toutes celles de `/app`.
 *
 * jsdom n'évalue ni `:has()` ni les requêtes média : les valeurs RENDUES sont mesurées au navigateur
 * (`scripts/fidelite`, relevés avant/après de `/app` et du site public, compare à zéro écart).
 */
const GLOBALS = join(process.cwd(), 'src', 'app', 'globals.css');
const css = readFileSync(GLOBALS, 'utf8');

function bloc(debut: string, fin: string): string {
  const i = css.indexOf(debut);
  const j = css.indexOf(fin);
  expect(i, `marqueur « ${debut} » absent de globals.css`).toBeGreaterThan(-1);
  expect(j).toBeGreaterThan(i);
  return css.slice(i, j);
}
const BLOC = bloc('/* portee-de-la-console:début', '/* portee-de-la-console:fin */');

function declarations(corps: string): Map<string, string> {
  return new Map([...corps.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}
function theme(): Map<string, string> {
  const t = BLOC.match(/@theme \{([\s\S]*?)\n\}/);
  expect(t, '`@theme { … }` absent du bloc').not.toBeNull();
  return declarations(t![1]!);
}
/** Le corps de la PREMIÈRE règle `selecteur {` du texte donné. */
function regle(texte: string, selecteur: string): Map<string, string> {
  const i = texte.indexOf(`${selecteur} {`);
  expect(i, `règle « ${selecteur} » absente`).toBeGreaterThan(-1);
  return declarations(texte.slice(i, texte.indexOf('}', i)));
}

const candidats = [
  'h-bouton',
  'rounded-bouton',
  'h-selecteur',
  'h-selecteur-petit',
  'rounded-selecteur',
  'border-bord-selecteur',
  'text-selecteur',
  'h-puce-petite',
  'text-tableau',
  'text-entete-tableau',
  'font-entete-tableau',
  'tracking-entete-tableau',
  'casse-entete-tableau',
  'h-pastille-statut',
  'text-pastille-statut',
  'border-(length:--epaisseur-pastille-statut)',
  'text-etiquette',
  'text-titre-panneau',
  'text-titre-dialogue',
  'font-titre-dialogue',
  'text-detail',
  'portee-console:stroke-2',
  'bg-voile-dialogue',
  'backdrop-blur-voile-dialogue',
  'font-titre-ligne',
  'leading-ligne',
  'text-montant-ligne',
  'font-montant-ligne',
  '[align-self:var(--alignement-montant-ligne)]',
  // Passe des briques (2026-12-04).
  'px-bouton-x',
  'pl-selecteur-gauche',
  'leading-puce-petite',
  'bureau-console:h-[2rem]',
  // Coque gelée (2026-12-04) — `DropdownMenu` et `PanneauDroit` sous la console.
  'portee-console:text-ui',
  'portee-console:data-highlighted:bg-primary/6',
  'xl:portee-console:top-[0.25rem]',
  'xl:portee-console:py-3.5',
  // Lot fidélité 5 (2026-12-04) — place de `ui/Dialog`, bord de `Button`, disque de `EmptyState`.
  'top-haut-dialogue',
  'translate-y-decalage-dialogue',
  'max-h-hauteur-max-dialogue',
  'border-(length:--epaisseur-bord-bouton)',
  'portee-console:[&_svg]:size-6',
  'portee-console:border-solid',
];

let compile = '';
beforeAll(async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'takussan-tw-console-'));
  const contenu = join(dossier, 'contenu.html');
  writeFileSync(contenu, candidats.map((c) => `<i class="${c}"></i>`).join('\n'));
  const source = [
    '@import "tailwindcss" source(none);',
    `@source "${contenu}";`,
    css.split('\n').filter((l) => !/^@import\s+"tailwindcss"/.test(l)).join('\n'),
  ].join('\n');
  compile = (await postcss([tailwind()]).process(source, { from: GLOBALS })).css;
}, 60_000);

describe('le site public ne bouge pas : chaque jeton vaut par défaut la classe d’avant', () => {
  it.each([
    ['--spacing-bouton', 'var(--spacing-controle)'], // h-controle
    ['--radius-bouton', 'var(--radius)'], // rounded-lg
    ['--spacing-selecteur', 'var(--spacing-controle)'], // h-controle
    ['--spacing-selecteur-petit', 'calc(var(--spacing) * 8)'], // data-[size=sm]:h-8
    ['--radius-selecteur', 'var(--radius)'], // rounded-lg
    ['--color-bord-selecteur', 'var(--input)'], // border-input
    ['--text-selecteur', 'var(--text-declencheur)'],
    ['--spacing-puce-petite', 'calc(var(--spacing) * 8)'], // data-[taille=sm]:h-8
    ['--text-tableau', 'var(--text-sm)'], // le `text-sm` de `Table`
    ['--text-entete-tableau', 'var(--text-xs)'],
    ['--font-weight-entete-tableau', '600'], // font-semibold
    ['--tracking-entete-tableau', '0.025em'], // tracking-wide
    ['--spacing-pastille-statut', 'auto'], // h-auto
    ['--text-pastille-statut', 'var(--text-xs)'], // le `text-xs` de `Badge`
    ['--text-etiquette', 'var(--text-sm)'],
    ['--text-titre-panneau', 'var(--text-titre-court)'],
    ['--text-titre-dialogue', 'var(--text-base)'],
    ['--font-weight-titre-dialogue', '500'], // font-medium
    // Clôture du 2026-12-04 — le voile de `ui/Dialog` et la ligne de liste.
    ['--color-voile-dialogue', 'color-mix(in oklab, var(--color-scrim) 10%, transparent)'], // bg-scrim/10
    ['--blur-voile-dialogue', '4px'], // backdrop-blur-xs
    ['--font-weight-titre-ligne', '500'], // font-medium
    ['--leading-ligne', 'var(--leading-snug)'],
    ['--text-montant-ligne', 'var(--text-sm)'],
    ['--font-weight-montant-ligne', '500'],
    // Passe des briques (2026-12-04) — marge de `Button`, marge gauche de `Select`, interligne de la petite puce.
    ['--spacing-bouton-x', 'calc(var(--spacing) * 3.5)'], // px-3.5
    ['--spacing-selecteur-gauche', 'calc(var(--spacing) * 3)'], // pl-3
    ['--leading-puce-petite', 'var(--text-sm--line-height)'], // l'interligne du `text-sm` de la puce
    // Lot fidélité 5 (2026-12-04) — la place de `ui/Dialog` : `top-1/2 -translate-y-1/2` et sa hauteur bornée.
    ['--spacing-haut-dialogue', '50%'],
    ['--spacing-decalage-dialogue', '-50%'],
    ['--spacing-hauteur-max-dialogue', 'calc(100dvh - var(--spacing) * 8)'],
  ])('%s = %s', (nom, valeur) => {
    expect(theme().get(nom)).toBe(valeur);
  });

  it('capitales et bord de 1 px hors portée (propriétés sans espace de nom)', () => {
    const d = regle(BLOC, ':root');
    expect(d.get('--casse-entete-tableau')).toBe('uppercase');
    expect(d.get('--epaisseur-pastille-statut')).toBe('1px');
    expect(d.get('--alignement-montant-ligne')).toBe('auto');
    expect(d.get('--epaisseur-bord-bouton')).toBe('1px'); // le `border` d'avant de `Button`
  });

  it('tailwind-merge connaît chaque jeton : déclarés = nommés', () => {
    const declares = [...theme().keys()].filter((k) => !k.includes('--line-height')).sort();
    const nommes = Object.entries(PORTEE_DE_LA_CONSOLE)
      .flatMap(([espace, noms]) => noms.map((n) => `--${espace}-${n}`))
      .sort();
    expect(declares).toEqual(nommes);
  });
});

describe('`/app` ne bouge pas : ses variantes d’avant, en jetons', () => {
  it('en-tête de table en casse normale, 500, sans interlettrage ; pastille en `h-6`', () => {
    const d = regle(BLOC, ':root:has([data-portee-app])');
    expect(d.get('--font-weight-entete-tableau')).toBe('500'); // portee-app:font-medium
    expect(d.get('--tracking-entete-tableau')).toBe('0em'); // portee-app:tracking-normal
    expect(d.get('--casse-entete-tableau')).toBe('none'); // portee-app:normal-case
    expect(d.get('--spacing-pastille-statut')).toBe('calc(var(--spacing) * 6)'); // portee-app:h-6
  });
});

describe('la console : les valeurs de ses maquettes', () => {
  it('aux deux régimes — ce que la maquette écrit en px, en `rem` fixes', () => {
    const d = regle(BLOC, ':root:has([data-portee-console])');
    expect(d.get('--color-bord-selecteur')).toBe('var(--border)');
    expect(d.get('--spacing-puce-petite')).toBe('1.875rem'); // 30
    expect(d.get('--text-tableau')).toBe('0.8125rem'); // 13
    expect(d.get('--text-entete-tableau')).toBe('0.6875rem'); // 11
    expect(d.get('--font-weight-entete-tableau')).toBe('600');
    expect(d.get('--tracking-entete-tableau')).toBe('0.05em');
    expect(d.get('--casse-entete-tableau')).toBe('uppercase');
    expect(d.get('--spacing-pastille-statut')).toBe('1.375rem'); // 22
    expect(d.get('--text-pastille-statut')).toBe('0.75rem'); // 12
    expect(d.get('--epaisseur-pastille-statut')).toBe('0px');
    expect(d.get('--text-etiquette')).toBe('0.8125rem');
    expect(d.get('--text-titre-panneau')).toBe('1rem');
    expect(d.get('--text-titre-dialogue')).toBe('1.0625rem');
    expect(d.get('--font-weight-titre-dialogue')).toBe('600');
    // Clôture du 2026-12-04 — voile `foreground/30` sans flou ; ligne du téléphone 15/600, montant en haut.
    expect(d.get('--color-voile-dialogue')).toBe('color-mix(in oklab, var(--color-foreground) 30%, transparent)');
    expect(d.get('--blur-voile-dialogue')).toBe('0px');
    expect(d.get('--font-weight-titre-ligne')).toBe('600');
    expect(d.get('--leading-ligne')).toBe('1.5');
    expect(d.get('--text-montant-ligne')).toBe('0.9375rem');
    expect(d.get('--font-weight-montant-ligne')).toBe('600');
    expect(d.get('--alignement-montant-ligne')).toBe('flex-start');
    expect(d.get('--leading-puce-petite')).toBe('1.5');
    // Lot fidélité 5 — `BoutonConsole` plein ou discret : sans bord, aux deux régimes.
    expect(d.get('--epaisseur-bord-bouton')).toBe('0px');
  });

  it('au bureau (largeur ET pointeur non grossier) — boutons et sélecteur de 32 px, `rounded-md`, 13 px', () => {
    const m = BLOC.match(/@media ([^{]+)\{\s*:root:has\(\[data-portee-console\]\) \{([^}]*)\}/);
    expect(m, 'régime du bureau de la console absent').not.toBeNull();
    expect(m![1]).toContain('48rem');
    expect(m![1]).toMatch(/not \(pointer: coarse\)/);
    const d = declarations(m![2]!);
    for (const nom of ['--spacing-bouton', '--spacing-controle-petit', '--spacing-selecteur', '--spacing-selecteur-petit']) expect(d.get(nom), nom).toBe('2rem');
    for (const nom of ['--radius-bouton', '--radius-petit-bouton', '--radius-selecteur']) expect(d.get(nom), nom).toBe('var(--radius-md)');
    for (const nom of ['--text-bouton', '--text-petit-bouton', '--text-selecteur']) expect(d.get(nom), nom).toBe('var(--text-ui)');
    // Passe des briques (2026-12-04) — `BoutonConsole` : `px-3`, interligne 1,5 ; `Liste` : `px-2.5`.
    expect(d.get('--spacing-bouton-x')).toBe('calc(var(--spacing) * 3)');
    expect(d.get('--text-bouton--line-height')).toBe('1.5');
    expect(d.get('--spacing-selecteur-gauche')).toBe('calc(var(--spacing) * 2.5)');
    // Lot fidélité 5 — `ui/Dialog` à 64 px du haut (le `Dialogue` de `f10-pieces`), borné à 64 px du bas.
    expect(d.get('--spacing-haut-dialogue')).toBe('4rem');
    expect(d.get('--spacing-decalage-dialogue')).toBe('0px');
    expect(d.get('--spacing-hauteur-max-dialogue')).toBe('calc(100dvh - 8rem)');
  });

  it('le trait 2 des icônes lucide de la console vient après les deux règles de `/app` (même spécificité)', () => {
    const regleConsole = ':root:has([data-portee-console]) svg.lucide[stroke-width="2"]';
    const i = css.indexOf(regleConsole);
    expect(i).toBeGreaterThan(-1);
    expect(i).toBeGreaterThan(css.lastIndexOf(':root:has([data-portee-app]) svg.lucide[stroke-width="2"]'));
    expect(css.slice(i, css.indexOf('}', i))).toContain('stroke-width: 2');
  });

  it('une surface `.dark` relit le bord du sélecteur à sa valeur par défaut', () => {
    expect(regle(BLOC, '.dark').get('--color-bord-selecteur')).toBe(theme().get('--color-bord-selecteur'));
  });

  it('une règle LOCALE qui redéfinit `--spacing-controle` redéclare aussi les alias qui le lisent', () => {
    // Un alias se résout là où il est déclaré (`:root`) : sans redéclaration, la barre d'action de 48 px
    // (`data-taille="action"`) aurait rendu ses boutons à la hauteur de la racine.
    const locales = [...css.matchAll(/\n\s*([^\n{}:]*\[[^\n{}]*\])\s*\{([^}]*--spacing-controle\s*:[^}]*)\}/g)];
    expect(locales.length).toBeGreaterThan(0);
    for (const [, selecteur, corps] of locales) {
      const d = declarations(corps!);
      expect(d.get('--spacing-bouton'), selecteur).toBe('var(--spacing-controle)');
      expect(d.get('--spacing-selecteur'), selecteur).toBe('var(--spacing-controle)');
    }
  });

  it('le bloc vient APRÈS les blocs de `/app` (même spécificité : l’ordre départage)', () => {
    expect(css.indexOf('/* portee-de-la-console:début')).toBeGreaterThan(css.indexOf('/* densite-de-l-app:fin */'));
    expect(css.indexOf('/* portee-de-la-console:début')).toBeGreaterThan(css.indexOf('/* primitives-de-l-app:fin */'));
    // Et dans la feuille compilée : la dernière règle `/app` qui redéfinit un jeton de bouton précède celle de la console.
    const app = compile.lastIndexOf(':root:has([data-portee-app])');
    const console_ = compile.lastIndexOf(':root:has([data-portee-console])');
    expect(app).toBeGreaterThan(-1);
    expect(console_).toBeGreaterThan(app);
  });
});

describe('ce que la feuille compilée en fait', () => {
  it.each([
    ['h-bouton', 'height: var(--spacing-bouton)'],
    ['rounded-bouton', 'border-radius: var(--radius-bouton)'],
    ['h-selecteur', 'height: var(--spacing-selecteur)'],
    ['border-bord-selecteur', 'border-color: var(--color-bord-selecteur)'],
    ['h-puce-petite', 'height: var(--spacing-puce-petite)'],
    ['text-tableau', 'font-size: var(--text-tableau)'],
    ['font-entete-tableau', 'font-weight: var(--font-weight-entete-tableau)'],
    ['tracking-entete-tableau', 'letter-spacing: var(--tracking-entete-tableau)'],
    ['casse-entete-tableau', 'text-transform: var(--casse-entete-tableau)'],
    ['h-pastille-statut', 'height: var(--spacing-pastille-statut)'],
    ['text-etiquette', 'font-size: var(--text-etiquette)'],
    ['text-titre-dialogue', 'font-size: var(--text-titre-dialogue)'],
    ['text-detail', 'font-size: var(--text-detail)'],
    ['bg-voile-dialogue', 'background-color: var(--color-voile-dialogue)'],
    ['backdrop-blur-voile-dialogue', 'blur(var(--blur-voile-dialogue))'],
    ['font-titre-ligne', 'font-weight: var(--font-weight-titre-ligne)'],
    ['text-montant-ligne', 'font-size: var(--text-montant-ligne)'],
    ['px-bouton-x', 'padding-inline: var(--spacing-bouton-x)'],
    ['pl-selecteur-gauche', 'padding-left: var(--spacing-selecteur-gauche)'],
    ['leading-puce-petite', 'line-height: var(--leading-puce-petite)'],
    ['top-haut-dialogue', 'top: var(--spacing-haut-dialogue)'],
    ['translate-y-decalage-dialogue', '--tw-translate-y: var(--spacing-decalage-dialogue)'],
    ['max-h-hauteur-max-dialogue', 'max-height: var(--spacing-hauteur-max-dialogue)'],
  ])('.%s lit son jeton à l’exécution', (classe, decl) => {
    const sel = `.${classe} {`;
    const i = compile.indexOf(sel);
    expect(i, `aucune règle pour ${classe}`).toBeGreaterThan(-1);
    expect(compile.slice(i, i + 300)).toContain(decl);
  });

  it('le bord de la pastille de statut lit son épaisseur', () => {
    expect(compile).toContain('border-width: var(--epaisseur-pastille-statut)');
  });

  it('lot fidélité 5 — le bord de `Button` lit son épaisseur ; le disque de `EmptyState` ne vaut que sous la console', () => {
    expect(compile).toContain('border-width: var(--epaisseur-bord-bouton)');
    for (const classe of ['portee-console\\:\\[\\&_svg\\]\\:size-6', 'portee-console\\:border-solid']) {
      const j = compile.indexOf(classe);
      expect(j, `règle ${classe} absente`).toBeGreaterThan(-1);
      expect(compile.slice(j, j + 300)).toMatch(/:where\(:root:has\(\[data-portee-console\]\) \*\)/);
    }
  });

  it('la variante `portee-console:` se lit sur `:root:has([data-portee-console])`', () => {
    expect(compile).toMatch(/:where\(:root:has\(\[data-portee-console\]\) \*\)/);
  });

  it('la variante `bureau-console:` ne vaut qu’au régime du bureau de la console', () => {
    const i = compile.indexOf('bureau-console\\:h-\\[2rem\\]');
    expect(i, 'règle bureau-console:h-[2rem] absente').toBeGreaterThan(-1);
    // La feuille compilée est imbriquée : la requête suit le sélecteur, puis la portée, puis la déclaration.
    const regle = compile.slice(i, compile.indexOf('height: 2rem', i) + 12);
    expect(regle).toMatch(/48rem/);
    expect(regle).toMatch(/not \(pointer: coarse\)/);
    expect(regle).toMatch(/:where\(:root:has\(\[data-portee-console\]\) \*\)/);
    expect(regle.length).toBeLessThan(400);
  });
});

describe('la classe de l’appelant garde la main (tailwind-merge)', () => {
  it.each([
    ['h-bouton', 'h-11', 'h-11'],
    ['rounded-bouton', 'rounded-full', 'rounded-full'],
    ['text-tableau', 'text-xs', 'text-xs'],
    ['text-pastille-statut', 'text-[0.625rem]', 'text-[0.625rem]'],
    ['h-pastille-statut', 'h-[1.0625rem]', 'h-[1.0625rem]'],
    ['border border-(length:--epaisseur-pastille-statut)', '', 'border-(length:--epaisseur-pastille-statut)'],
    ['text-titre-dialogue font-titre-dialogue', 'text-lg font-semibold', 'text-lg font-semibold'],
    ['text-etiquette', 'text-xs', 'text-xs'],
    ['text-detail', 'text-muted-foreground', 'text-detail text-muted-foreground'],
    ['bg-voile-dialogue', 'bg-foreground/35', 'bg-foreground/35'],
    ['font-titre-ligne', 'font-bold', 'font-bold'],
    ['leading-ligne', 'leading-tight', 'leading-tight'],
    ['text-montant-ligne', 'text-xs', 'text-xs'],
    ['px-bouton-x', 'px-4', 'px-4'],
    ['pl-selecteur-gauche', 'pl-2', 'pl-2'],
    // Lot fidélité 5 — l'appelant qui pose la place de son dialogue la garde (`maintenance`, la palette).
    ['top-haut-dialogue translate-y-decalage-dialogue', 'top-[4rem] translate-y-0', 'top-[4rem] translate-y-0'],
    ['top-haut-dialogue', 'inset-0', 'inset-0'],
    ['max-h-hauteur-max-dialogue', 'max-h-[90dvh]', 'max-h-[90dvh]'],
    ['border-(length:--epaisseur-bord-bouton)', 'border-2', 'border-2'],
  ])('cn(%s, %s) = %s', (jeton, appelant, attendu) => {
    expect(cn(jeton, appelant)).toBe(attendu);
  });

  it('`font-heading` (famille) survit au jeton de graisse du titre de dialogue', () => {
    expect(cn('font-heading text-titre-dialogue leading-snug font-titre-dialogue')).toBe('font-heading text-titre-dialogue leading-snug font-titre-dialogue');
  });
});

describe('coque gelée (2026-12-04, ADR-0142) — ce qui est masqué au téléphone sort du flux', () => {
  // La règle de l'en-tête de page vit dans le bloc de la console, sous la requête du téléphone (`max-md`).
  const i = BLOC.indexOf('@media (width < 48rem)');
  const regle = BLOC.slice(i, BLOC.indexOf('\n}\n', i) + 3);

  it('l’en-tête marqué sort du flux quand aucune action n’y est visible, sous la console seulement', () => {
    expect(i, 'requête du téléphone absente du bloc').toBeGreaterThan(-1);
    expect(regle).toContain(':root:has([data-portee-console]) [data-tete-sous-la-barre]:not(:has(> [data-actions-de-la-tete] > :not(.max-md\\:hidden, .hidden)))');
    expect(regle).toMatch(/position: absolute;[\s\S]*clip-path: inset\(50%\);/);
  });

  it('l’emplacement `dessous` qui le suit perd ses 20 px', () => {
    expect(regle).toMatch(/\+ \[data-dessous-de-la-tete\] \{\s*margin-top: 0;/);
  });

  it('`DropdownMenu` et `PanneauDroit` : leurs variantes ne valent que sous la console (et dès `xl` pour le panneau)', () => {
    for (const classe of ['portee-console\\:data-highlighted\\:bg-primary\\/6', 'xl\\:portee-console\\:top-\\[0\\.25rem\\]']) {
      const j = compile.indexOf(classe);
      expect(j, `règle ${classe} absente`).toBeGreaterThan(-1);
      const bloc = compile.slice(j, j + 400);
      expect(bloc).toMatch(/:where\(:root:has\(\[data-portee-console\]\) \*\)/);
    }
    const k = compile.indexOf('xl\\:portee-console\\:top-\\[0\\.25rem\\]');
    expect(compile.slice(k, k + 400)).toMatch(/80rem/);
  });
});
