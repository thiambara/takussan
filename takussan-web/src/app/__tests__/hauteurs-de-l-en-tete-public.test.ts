import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { nommer, RACINE_SRC, sourcesDe } from '@/test/analyse-statique';

/**
 * TCK-3665 (P307.04) — ce qui colle sous l'en-tête du site lit sa hauteur dans `globals.css`, et cette hauteur suit la
 * police du navigateur comme l'en-tête lui-même.
 *
 * Recopiée en pixels, elle était juste à 16 px seulement : à 24 px, l'en-tête finit à 103 px et la barre de lecture
 * commençait à 69. jsdom ne calcule aucune hauteur : les valeurs attendues sont celles de la barre rendue, relevées au
 * navigateur le 2026-12-25.
 */
const css = readFileSync(join(RACINE_SRC, 'app/globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const BLOCS_DU_BUREAU = [...css.matchAll(/@media \(width >= 64rem\) \{\s*:root \{([^}]*)\}/g)].map((m) => m[1]!).join('\n');
const BLOCS_DE_BASE = [...css.matchAll(/^:root \{([^}]*)\}/gm)].map((m) => m[1]!).join('\n');

function declaration(bloc: string, nom: string): string | undefined {
  return bloc.match(new RegExp(`${nom}\\s*:\\s*([^;]+);`))?.[1];
}

/** La valeur en px d'un jeton, à une police et de part et d'autre de `lg`. */
function enPixels(nom: string, police: number, bureau: boolean): number {
  const lire = (n: string): string => {
    const valeur = (bureau ? declaration(BLOCS_DU_BUREAU, n) : undefined) ?? declaration(BLOCS_DE_BASE, n);
    if (valeur === undefined) throw new Error(`${n} n’est pas déclaré dans globals.css`);
    return valeur.replace(/var\((--[\w-]+)\)/g, (_, autre: string) => `(${lire(autre)})`);
  };
  const expression = lire(nom)
    .replace(/([\d.]+)rem/g, (_, v: string) => String(Number(v) * police))
    .replace(/([\d.]+)px/g, '$1')
    .replace(/calc\(/g, '(')
    .replace(/max\(/g, 'Math.max(');
  if (!/^(?:Math\.max|[\d.\s()+*,-])+$/.test(expression)) throw new Error(`${nom} : « ${expression} » ne s’évalue pas ici`);
  return Number(new Function(`return ${expression}`)());
}

describe('TCK-3665 — la hauteur de l’en-tête public, en un seul endroit, à toutes les polices', () => {
  it.each([
    [16, 69],
    [20, 86],
    [24, 103],
  ])('sous `lg`, police de %i px : %i px, comme la barre', (police, barre) => {
    expect(enPixels('--en-tete-public-hauteur', police, false)).toBeCloseTo(barre, 1);
  });

  // La rangée grandit d'abord par ses marges, puis, au-delà de 20 px de police, par ses boutons de droite.
  it.each([
    [16, 74.6],
    [20, 80],
    [24, 95.5],
    [28, 111.25],
  ])('au bureau, police de %i px : %d px, comme la barre', (police, barre) => {
    expect(enPixels('--en-tete-public-hauteur', police, true)).toBeCloseTo(barre, 1);
  });

  // La cale de découverte garde les 9 px d'air qu'elle a toujours eus sous la barre (127 px à 16 px).
  it.each([
    [16, 127],
    [20, 140.5],
    [24, 154],
    [28, 167.5],
  ])('au bureau, avec la rangée de catégories, police de %i px : la barre (%d px) et 9 px d’air', (police, barre) => {
    expect(enPixels('--en-tete-de-decouverte-hauteur', police, true)).toBeCloseTo(barre + 9, 1);
  });

  it('la barre de marque et les onglets d’une fiche : 57 et 49 px à 16 px, 85 et 73 à 24', () => {
    expect([16, 24].map((p) => enPixels('--en-tete-de-marque-hauteur', p, false))).toEqual([57, 85]);
    expect([16, 24].map((p) => enPixels('--onglets-de-fiche-hauteur', p, false))).toEqual([49, 73]);
  });
});

describe('TCK-3665 — aucun décalage en pixels sous ce qui colle', () => {
  const DECALAGE_EN_PIXELS = /\b(?:top|scroll-mt)-\[[^\]\s]*?[1-9]\d*px[^\]\s]*\]/g;
  const SANS_COMMENTAIRES = /\/\*[\s\S]*?\*\/|(?<![:'"`\\])\/\/[^\n]*/g;
  const decalages = (source: string) => source.replace(SANS_COMMENTAIRES, '').match(DECALAGE_EN_PIXELS) ?? [];

  it('le détecteur voit les formes en pixels, et elles seules', () => {
    expect(decalages("'sticky top-[49px]'")).toEqual(['top-[49px]']);
    expect(decalages("'lg:top-[calc(var(--spacing)*6+53px)]'")).toHaveLength(1);
    expect(decalages("'max-lg:top-[var(--haut,69px)] lg:scroll-mt-[152px]'")).toHaveLength(2);
    expect(decalages("'top-14 top-[6rem] saisie:top-[var(--vue-top,0px)]'")).toEqual([]);
    expect(decalages('/* `top-[49px]` */')).toEqual([]);
  });

  it('aucun `top-[Npx]` ni `scroll-mt-[Npx]` dans les sources', () => {
    const fautifs = sourcesDe(RACINE_SRC).flatMap((chemin) =>
      decalages(readFileSync(chemin, 'utf8')).map((c) => `${nommer(chemin)} : ${c}`),
    );
    expect(fautifs).toEqual([]);
  });
});
