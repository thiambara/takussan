import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { RACINE_SRC, sourcesDe } from '@/test/analyse-statique';
import { DataTable } from '../DataTable';
import { largeurMinimaleDeTable } from '../largeur-de-table';

/**
 * TCK-4080 (angle 380) — la colonne sans largeur d'une table à colonnes fixes garde de quoi se lire. Relevé au navigateur
 * avant la correction, à 768 et 1024 px : 0 px pour le bien d'un paiement, l'annonce mise en avant, la règle et le détail
 * d'une alerte, l'offre ; 54 et 76 px pour l'agence d'un reversement.
 */
describe('largeurMinimaleDeTable', () => {
  it('additionne les colonnes fixes, et garde sa part à la colonne libre', () => {
    // « Paiements à suivre » : 47,875 rem de colonnes fixes, pour 41 rem de place à 768 px.
    expect(largeurMinimaleDeTable(['w-[10rem] truncate', 'truncate', 'w-[6.75rem]', 'w-[7rem]', 'w-[4.5rem]', 'w-[9.375rem]', 'w-[7.75rem]', 'w-[2.5rem]'], 10.5)).toBe('58.38rem');
  });

  it('compte une largeur en % sur la table entière', () => {
    expect(largeurMinimaleDeTable(['w-[10rem]', 'w-[20%]', undefined], 10)).toBe('25rem');
  });

  it('ne lit pas la largeur d’un écran plus grand', () => {
    expect(largeurMinimaleDeTable(['w-[14rem] xl:w-[19rem]', 'xl:w-[20rem]'], 10)).toBe('24rem');
  });

  it('sans colonne libre, rien à protéger', () => {
    expect(largeurMinimaleDeTable(['w-[60%]', 'w-[10rem]'], 10)).toBeNull();
  });
});

describe('DataTable, `colonneLibre`', () => {
  const table = (colonneLibre?: number) => {
    const { container } = render(
      <DataTable
        caption="Paiements"
        columns={[{ id: 'bien', header: 'Bien', cell: () => 'x' }, { id: 'montant', header: 'Montant', className: 'w-[8rem]', cell: () => '1' }]}
        rows={[{ id: 1 }]}
        rowKey={(r) => r.id}
        colonneLibre={colonneLibre}
      />,
    );
    return container.querySelector('table')!;
  };

  it('pose la largeur minimale sur la table, qui défile dans son cadre', () => {
    expect(table(10).style.minWidth).toBe('18rem');
  });

  it('sans elle, la table d’avant', () => {
    expect(table().style.minWidth).toBe('');
  });
});

it('toute table à colonnes fixes de la console dit la largeur qu’elle garde', () => {
  // Le dialogue de clôture : 35 rem, trois colonnes dont deux font 12,5 rem.
  const HORS = new Set(['components/admin/super/reversements/ClotureDePeriode.tsx']);
  // Un `>` peut vivre DANS la balise (`[&>td]`, `=>`) : une `DataTable` s'arrête à sa fermeture seule sur sa ligne.
  const TABLE = /<DataTable\b[\s\S]*?\n\s*\/>|<(?:Table|table) className=[^\n]*/g;
  const sans: string[] = [];
  for (const fichier of sourcesDe(RACINE_SRC)) {
    const chemin = relative(RACINE_SRC, fichier);
    if (!chemin.startsWith('components/admin/super/') || !chemin.endsWith('.tsx') || HORS.has(chemin)) continue;
    const source = readFileSync(fichier, 'utf8');
    for (const [balise] of source.matchAll(TABLE)) {
      if (!/table-fixed|CLASSES_DE_TABLE|CLASSES_DU_PORTEFEUILLE/.test(balise)) continue;
      // `min-w-192` suit l'échelle resserrée du bureau (ADR-0107) : 768 px à 1023, 691 à 1024. Seul un `rem` tient.
      if (!/colonneLibre=|min-w-\[[\d.]+rem\]|CLASSES_DU_PORTEFEUILLE/.test(balise)) sans.push(chemin);
    }
  }
  expect(sans).toEqual([]);
});
