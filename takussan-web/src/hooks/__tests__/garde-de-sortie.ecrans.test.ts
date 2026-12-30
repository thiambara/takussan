import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { estIgnoreParGit } from '@/test/ignores-git.mjs';

/**
 * TCK-3809 (P331.09, ADR-0154) — chaque écran qui prend la garde a un test qui la DÉCLENCHE : un champ modifié, un geste
 * qui jetterait la saisie, le dialogue. Ce fichier ne joue pas ces tests ; il casse quand un écran neuf n'en a pas.
 */
const ECRANS: Readonly<Record<string, string>> = {
  'components/admin-agency/fiche/FicheDeLAgence.tsx': 'components/admin-agency/fiche/__tests__/FicheDeLAgence.test.tsx',
  'components/admin-agency/reglages-de-bail/ReglagesDeBail.tsx': 'components/admin-agency/reglages-de-bail/__tests__/ReglagesDeBail.tck-2832.test.tsx',
  'components/admin/roles/AgencyRolesConsole.tsx': 'components/admin/roles/__tests__/AgencyRolesConsole.role-modifie.test.tsx',
  'components/admin/super/abonnements/Abonnements.tsx': 'components/admin/super/abonnements/__tests__/abonnements.test.tsx',
  'components/admin/super/notification-templates.tsx': 'components/admin/super/__tests__/notification-templates.test.tsx',
  'components/admin/super/platform-settings.tsx': 'app/(super-admin)/super-admin/settings/__tests__/parametres.test.tsx',
  'components/customer-dashboard/fiche/ModifierLaFiche.tsx': 'components/customer-dashboard/fiche/__tests__/ModifierLaFiche.tck-2589.test.tsx',
};

const racine = path.join(process.cwd(), 'src');
const lire = (f: string) => readFileSync(path.join(racine, f), 'utf8');
const composants = () =>
  (readdirSync(racine, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx') && !f.includes('__tests__') && !estIgnoreParGit(path.join(racine, f)));

describe('la garde de sortie, écran par écran', () => {
  it('chaque écran qui la prend est dans la table, et rend le dialogue commun', () => {
    const preneurs = composants().filter((f) => /\b(useDemanderAvant|useGardeDeSortie)\(/.test(lire(f)));
    expect(preneurs.sort()).toEqual(Object.keys(ECRANS).sort());
    expect(preneurs.filter((f) => !lire(f).includes('<DialogueDeSortie'))).toEqual([]);
  });

  it.each(Object.entries(ECRANS))('%s : son test ouvre le dialogue, y reste et en part', (_ecran, test) => {
    const texte = lire(test);
    expect(texte).toContain('Quitter sans enregistrer ?');
    expect(texte).toContain('Rester');
    expect(texte).toContain('Abandonner les modifications');
  });
});
