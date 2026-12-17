import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { RACINE_SRC } from '@/test/analyse-statique';

/**
 * TCK-3094 (ADR-0146) — la seule exigence dure : RIEN du labo en production. La fonction de la porte est éprouvée
 * seule (`outils-de-preproduction.test.ts`) ; ce test garde son CÂBLAGE : le layout racine ne rend le composant et
 * le script du `<head>` que derrière `libellesDuLabo`, que seule la porte ouvre.
 */
const layout = readFileSync(join(RACINE_SRC, 'app', 'layout.tsx'), 'utf8');

describe('le labo de palettes derrière la porte des outils de préproduction', () => {
  it('les libellés ne se lisent que si la porte est ouverte', () => {
    expect(layout).toMatch(/const libellesDuLabo = outilsDePreproductionVisibles\(\) \? await libellesDuLaboDePalettes\(\) : null;/);
  });

  it('chaque rendu du composant et du script est conditionné par libellesDuLabo', () => {
    const rendus = [...layout.matchAll(/<LaboDePalettes\b|scriptDuLaboDePalettes\(\)/g)];
    expect(rendus).toHaveLength(2);
    expect(layout).toMatch(/\{libellesDuLabo && <LaboDePalettes libelles=\{libellesDuLabo\} \/>\}/);
    expect(layout).toMatch(/\{libellesDuLabo && \(\s*<script id="labo-de-palettes-script" dangerouslySetInnerHTML=\{\{ __html: scriptDuLaboDePalettes\(\) \}\} \/>/);
  });
});
