/**
 * Une liste à relire ne nomme pas deux fois la même lecture (TCK-3922, P336.07) : une clé périme tout ce qu'elle commence,
 * donc `[maintenanceKeys.all, maintenanceKeys.detail(id)]` relit la fiche deux fois après chaque geste.
 *
 * Les vraies clés, pas leur texte : chaque crochet de `src/lib/queries` est monté, `useApiMutation` est remplacé par un
 * témoin qui garde ses options, et la liste est évaluée.
 */
import { type QueryKey } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';

import { rendreLeHook } from '@/test/rendu';

interface Options {
  readonly invalidate?: readonly QueryKey[] | ((args: { data: unknown; variables: unknown }) => readonly QueryKey[]);
}
const temoins: Options[] = [];

vi.mock('@/hooks/useApiQuery', async (original) => ({
  ...(await original<typeof import('@/hooks/useApiQuery')>()),
  useApiMutation: (_requete: unknown, options: Options = {}) => {
    temoins.push(options);
    return { mutate: () => {}, mutateAsync: async () => {} };
  },
  useApiQuery: () => ({ data: undefined }),
}));

/** Une réponse ou des variables quelconques : toute propriété s'y lit, à toute profondeur. */
const quelconque = (nom: string): unknown =>
  new Proxy(() => undefined, {
    get: (_cible, cle) => (cle === Symbol.toPrimitive || cle === 'toJSON' || cle === 'toString' ? () => nom : cle === Symbol.iterator ? undefined : quelconque(`${nom}.${String(cle)}`)),
  });

/** Les clés d'une liste qu'une autre clé de la même liste relit déjà. */
export function clesCouvertes(liste: readonly QueryKey[]): string[] {
  const textes = liste.map((cle) => cle.map((morceau) => JSON.stringify(morceau) ?? 'undefined'));
  return textes.flatMap((cle, i) =>
    textes.some((autre, j) => i !== j && autre.length <= cle.length && (autre.length < cle.length || j < i) && autre.every((m, k) => m === cle[k])) ? [`[${cle.join(', ')}]`] : [],
  );
}

it.each([
  ['la famille et sa fiche', [['m'], ['m', 'detail', 1]], ['["m", "detail", 1]']],
  ['deux fois la même', [['m', 1], ['m', 1]], ['["m", 1]']],
  ['deux voisines', [['m', 'detail', 1], ['m', 'detail', 12]], []],
])('%s', (_cas, liste, attendu) => {
  expect(clesCouvertes(liste)).toEqual(attendu);
});

// Chargés avec le fichier, hors du délai du test : ils tirent la moitié du front.
const modules = import.meta.glob<Record<string, unknown>>(['@/lib/queries/*.ts', '!**/*.test.ts', '!**/*-server.ts'], { eager: true });

it('aucune liste à relire de `src/lib/queries` ne porte une clé qu’une autre couvre', () => {
  const fautes: string[] = [];
  let listes = 0;
  for (const [chemin, module] of Object.entries(modules)) {
    for (const [nom, crochet] of Object.entries(module)) {
      if (!/^use[A-Z]/.test(nom) || typeof crochet !== 'function' || !String(crochet).includes('useApiMutation')) continue;
      temoins.length = 0;
      rendreLeHook(() => (crochet as (...ids: number[]) => unknown)(101, 102, 103)).unmount();
      for (const { invalidate } of temoins) {
        if (!invalidate) continue;
        const liste = typeof invalidate === 'function' ? invalidate({ data: quelconque('data'), variables: quelconque('variables') }) : invalidate;
        listes += 1;
        for (const cle of clesCouvertes(liste)) fautes.push(`${chemin.split('/').pop()} · ${nom} : ${cle}`);
      }
    }
  }
  expect(listes).toBeGreaterThan(150);
  expect([...new Set(fautes)]).toEqual([]);
  // Plus de 200 crochets montés un par un : le délai commun ne tiendrait pas sur une machine chargée.
}, 60_000);
