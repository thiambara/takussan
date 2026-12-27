import type { Metadata } from 'next';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { RACINE_SRC } from '@/test/analyse-statique';

vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());

/**
 * TCK-4079 (P379.02) — l'onglet nomme le passage. `/publish` et trois parcours d'`/onboarding` portaient « Takussan —
 * Immobilier au Sénégal », le titre de l'accueil qu'on venait de quitter : l'onglet ne changeait pas, et rien ne s'annonçait.
 */
type Module = { generateMetadata: () => Promise<Metadata> };
const titre = async (charger: () => Promise<unknown>) => (await ((await charger()) as Module).generateMetadata()).title;

describe('titres des passages (TCK-4079)', () => {
  it('/publish : « Publier votre bien — Takussan »', async () => {
    expect(await titre(() => import('../publish/layout'))).toBe('Publier votre bien — Takussan');
  });

  it('/onboarding : le modèle commun complète le titre de chaque parcours', async () => {
    expect(await titre(() => import('../onboarding/layout'))).toMatchObject({ template: '%s — Takussan' });
  });

  it('chaque parcours d’/onboarding exporte son titre', () => {
    const dossier = join(RACINE_SRC, 'app', 'onboarding');
    const sans = readdirSync(dossier, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name !== '__tests__')
      .filter((d) => !/export async function generateMetadata/.test(readFileSync(join(dossier, d.name, 'page.tsx'), 'utf8')))
      .map((d) => d.name);
    expect(sans).toEqual([]);
  });
});
