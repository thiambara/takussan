import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(process.cwd(), 'src');

/**
 * Retire commentaires de bloc et de ligne — sans quoi le docblock de `system/page.tsx`, qui
 * RACONTE qu'il ne monte plus la grille, compterait comme un montage. Un test qui atteste de la
 * prose n'atteste de rien (même geste que `scripts/check-feedback-states.mjs`).
 */
function sansCommentaires(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

function fichiersSource(dir: string, acc: string[] = []): string[] {
  for (const entree of readdirSync(dir)) {
    const chemin = join(dir, entree);
    if (statSync(chemin).isDirectory()) {
      if (entree === '__tests__' || entree === 'node_modules') continue;
      fichiersSource(chemin, acc);
    } else if (/\.tsx?$/.test(entree)) {
      acc.push(chemin);
    }
  }
  return acc;
}

describe('AC2 — la grille de huit tuiles n’a plus qu’un seul point de montage', () => {
  /**
   * Ce test ne regarde PAS un écran : il regarde le graphe d'imports, parce que c'est là que le
   * doublon vivait. `/super-admin` et `/super-admin/system` rendaient tous deux
   * `<SystemMetricsGrid />` — deux pages qui affichent la même chose sont une page. Une assertion
   * de rendu sur une seule des deux n'aurait rien attrapé : chacune, prise seule, était correcte.
   */
  it('un seul fichier monte <SystemMetricsGrid />', () => {
    const monteurs = fichiersSource(SRC)
      .filter((chemin) => !chemin.endsWith('SystemMetricsGrid.tsx'))
      .filter((chemin) => /<SystemMetricsGrid\b/.test(sansCommentaires(readFileSync(chemin, 'utf8'))));

    expect(monteurs.map((c) => c.slice(SRC.length + 1))).toEqual([
      join('app', '(super-admin)', 'super-admin', 'page.tsx'),
    ]);
  });
});

// TCK-3035 (ADR-0142 § 4) — l'index `/super-admin/system` n'existe plus : la page redirige vers Santé, et c'est la
// garde de recensement (`src/lib/navigation/__tests__/inventaire-console.test.ts`) qui le vérifie.
