import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import { estIgnoreParGit } from '@/test/ignores-git.mjs';

/**
 * P276.01 (TCK-3312) — une fenêtre de maintenance laisse passer `/api/admin/*`, et rien d'autre que ce que nomme
 * `MaintenanceService::AUTH_EXEMPT`. Le step-up y manquait : l'opérateur ne pouvait plus lever la fenêtre. Tout ce que
 * la console appelle HORS de `/api/admin` est donc soit dans cette liste, soit nommé ici avec ce qu'on perd à s'en passer.
 */
const HORS_DE_LA_LISTE: Record<string, string> = {
  '/api/me/payouts': 'reversements de la personne : aucune page de la console ne les lit',
  '/api/me/profiles': 'raccourci « Ouvrir mon espace Takussan » : la coque se rend sans lui',
  '/api/public/geo': "choix d'un lieu, dans le radar et le référentiel des quartiers",
};

const SRC = join(process.cwd(), 'src');
const SERVICE = readFileSync(join(process.cwd(), '..', 'takussan-api', 'app', 'Services', 'Admin', 'MaintenanceService.php'), 'utf8');

/** Les fichiers de la console : ses dossiers, ses entrées sous second facteur, et tout module qui appelle son relais. */
const RACINES = [
  'app/(super-admin)/',
  'components/admin/super/',
  'components/super-admin/',
  'components/auth/GardeDoubleFacteur.tsx',
  'components/auth/EntreeConsoleDoubleFacteur.tsx',
  'components/layout/SuperAdmin',
];

function fichiersDeLaConsole(): { chemin: string; source: string }[] {
  return (readdirSync(SRC, { recursive: true, encoding: 'utf8' }) as string[])
    .filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__') && !f.startsWith('test/') && !f.startsWith('app/api/'))
    .filter((f) => !estIgnoreParGit(join(SRC, f)))
    .map((f) => ({ chemin: relative(SRC, join(SRC, f)), source: readFileSync(join(SRC, f), 'utf8') }))
    .filter(({ chemin, source }) => RACINES.some((r) => chemin.startsWith(r)) || source.includes('/api/super-admin/'));
}

/** Les commentaires citent des adresses entre accents graves : seul le code compte. */
function sansCommentaires(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** Les adresses écrites dans le code (une chaîne ou un gabarit), commentaires exclus. */
function appelsHorsConsole(): Map<string, string> {
  const appels = new Map<string, string>();
  for (const { chemin, source } of fichiersDeLaConsole()) {
    for (const [, adresse] of sansCommentaires(source).matchAll(/['"`](\/api\/[^'"`$?\s]+)/g)) {
      if (/^\/api\/(super-admin|admin)(\/|$|-)/.test(adresse)) continue;
      // Démarrer et terminer une impersonation : route handlers du front, relayés vers `/api/admin/*`.
      if (adresse.startsWith('/api/impersonation/')) continue;
      appels.set(adresse, chemin);
    }
  }
  return appels;
}

const exemptees = [...(SERVICE.match(/AUTH_EXEMPT = \[([^\]]*)\]/)?.[1] ?? '').matchAll(/'(?:GET|POST) (api\/[^']+)'/g)].map((m) => `/${m[1]}`);

describe('la console pendant une fenêtre de maintenance', () => {
  it('chaque appel hors de `/api/admin` passe la fenêtre, ou dit pourquoi il peut attendre', () => {
    expect(exemptees.length).toBeGreaterThan(0);
    const appels = appelsHorsConsole();
    expect([...appels.keys()]).toContain('/api/auth/two-factor/step-up');

    const nonRanges = [...appels].filter(
      ([adresse]) => !exemptees.includes(adresse) && !Object.keys(HORS_DE_LA_LISTE).some((p) => adresse.startsWith(p)),
    );
    expect(nonRanges).toEqual([]);
  });

  it('chaque ligne de la liste sert encore', () => {
    const adresses = [...appelsHorsConsole().keys()];
    expect(Object.keys(HORS_DE_LA_LISTE).filter((p) => !adresses.some((a) => a.startsWith(p)))).toEqual([]);
  });
});
