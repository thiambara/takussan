import { describe, expect, it } from 'vitest';

import { resoudreOutilsDePreproduction } from '../outils-de-preproduction';

/** TCK-3094 — la porte des outils de préproduction : fermée par défaut, ouverte en local et sur preview. */
describe('resoudreOutilsDePreproduction', () => {
  it.each([
    ['next dev, sans SITE_URL (origine de production par défaut)', 'development', 'https://www.takussan.com', true],
    ['la préproduction', 'production', 'https://preview.takussan.com', true],
    ['l’image lancée en local (localhost)', 'production', 'http://localhost:3000', true],
    ['l’image lancée en local (127.0.0.1)', 'production', 'http://127.0.0.1:3000', true],
    ['la production', 'production', 'https://www.takussan.com', false],
    ['la production sans www', 'production', 'https://takussan.com', false],
    ['un hôte sosie de la préproduction', 'production', 'https://preview.takussan.com.exemple.test', false],
    ['un sous-domaine qui commence pareil', 'production', 'https://preview2.takussan.com', false],
    ['la suite de tests (défaut de production)', 'test', 'https://www.takussan.com', false],
    ['une origine illisible', 'production', 'pas une url', false],
  ])('%s → %s', (_cas, nodeEnv, origine, attendu) => {
    expect(resoudreOutilsDePreproduction({ nodeEnv, origine })).toBe(attendu);
  });
});
