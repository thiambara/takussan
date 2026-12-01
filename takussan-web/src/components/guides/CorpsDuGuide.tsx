import { run } from '@mdx-js/mdx';
import * as runtime from 'react/jsx-runtime';

import type { Guide } from '@/lib/guides/contenu';

import { composantsDuGuide } from './composants-du-guide';

export interface CorpsDuGuideProps {
  readonly guide: Guide;
  readonly libelles: { readonly essentiel: string; readonly aVerifier: string };
}

/**
 * Le corps d'un guide, rendu SERVEUR — TCK-3029.
 *
 * `run` exécute le code que `compile` a produit (`src/lib/guides/contenu.ts`). Il n'y entre que du
 * balisage et les composants de la liste fermée : la garde a refusé, sur l'arbre et avant la
 * compilation, toute expression, tout `import`/`export` et toute autre balise. Le code vient du
 * dépôt, relu par PR — jamais d'une saisie.
 */
export async function CorpsDuGuide({ guide, libelles }: CorpsDuGuideProps) {
  const { default: Contenu } = await run(guide.code, { ...runtime, baseUrl: import.meta.url });
  return <Contenu components={composantsDuGuide(guide.langue, libelles)} />;
}
