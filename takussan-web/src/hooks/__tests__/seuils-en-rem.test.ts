import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

import { RACINE_SRC, sourcesDe } from '@/test/analyse-statique';

/**
 * TCK-3414 (P288.01, P288.02) — un seuil d'écran lu en JavaScript s'écrit en `rem`, comme ceux de Tailwind.
 *
 * Dans une requête média, `rem` suit la police par défaut du navigateur. Un seuil en `px` décroche donc du CSS dès
 * qu'elle dépasse 16 px : entre les deux, la messagerie n'avait ni liste ni retour.
 *
 * Aucune exception : la dette nommée est vide depuis TCK-3930 (`src/lib/seuils-d-ecran.ts` porte les seuils).
 */
const SANS_COMMENTAIRES = /\/\*[\s\S]*?\*\/|(?<![:'"`\\])\/\/[^\n]*/g;
const LIT_UNE_REQUETE = /\b(?:useMatchesMedia|matchMedia)\(/;
/** Une requête ENTIÈRE entre guillemets : un `sizes` d'image (`(max-width: 767px) 100vw`) n'en est pas une. */
const REQUETE_EN_PIXELS = /\((?:(?:min|max)-width:|width\s*[<>]=?)\s*[^)'"`\n]*px\)(?=['"`]| and )/;

function litUnSeuilEnPixels(source: string): boolean {
  const code = source.replace(SANS_COMMENTAIRES, '');
  return LIT_UNE_REQUETE.test(code) && REQUETE_EN_PIXELS.test(code);
}

describe('TCK-3414 — les seuils d’écran lus en JavaScript sont en rem', () => {
  it('le détecteur voit les formes en pixels, et elles seules', () => {
    expect(litUnSeuilEnPixels("useMatchesMedia('(min-width: 1024px)')")).toBe(true);
    expect(litUnSeuilEnPixels('useMatchesMedia(`(min-width: ${LG}px)`)')).toBe(true);
    expect(litUnSeuilEnPixels("const Q = '(width < 768px) and (hover: none)'; window.matchMedia(Q)")).toBe(true);
    expect(litUnSeuilEnPixels("useMatchesMedia('(width < 64rem)')")).toBe(false);
    expect(litUnSeuilEnPixels("useMatchesMedia(Q); const sizes = '(max-width: 767px) 100vw, 30vw';")).toBe(false);
    expect(litUnSeuilEnPixels("// '(max-width: 1023px)'\nuseMatchesMedia(Q);")).toBe(false);
  });

  it('aucun fichier de `src` ne lit un seuil en pixels', () => {
    const trouves = sourcesDe(RACINE_SRC)
      .map((chemin) => ({ chemin, nom: relative(RACINE_SRC, chemin).split(sep).join('/') }))
      .filter(({ nom }) => !nom.startsWith('test/'))
      .filter(({ chemin }) => litUnSeuilEnPixels(readFileSync(chemin, 'utf8')))
      .map(({ nom }) => nom);
    expect(trouves).toEqual([]);
  });
});
