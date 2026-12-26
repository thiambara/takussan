/**
 * P337.06 — chaque onglet des rapports finit par « — Takussan ». Le titre simple de la mise en page de la section effaçait
 * le modèle de `(dashboard)` : le vrai calcul de Next (`resolveTitle`) est joué sur les vraies métadonnées.
 */
import { resolveTitle } from 'next/dist/lib/metadata/resolvers/resolve-title';
import type { Metadata } from 'next';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());

import { generateMetadata as duTableauDeBord } from '../../../layout';
import { generateMetadata as desRapports } from '../layout';

const PAGES = import.meta.glob<{ generateMetadata: () => Promise<Metadata> }>('../**/page.tsx');

describe('les titres d’onglet des rapports', () => {
  it('le recensement lit bien des pages', () => {
    expect(Object.keys(PAGES).length).toBeGreaterThanOrEqual(9);
  });

  it.each(Object.keys(PAGES))('%s', async (chemin) => {
    const { template: modeleDuTableauDeBord } = resolveTitle((await duTableauDeBord()).title, null);
    const { template } = resolveTitle((await desRapports()).title, modeleDuTableauDeBord);
    const { generateMetadata } = await PAGES[chemin]!();
    const titre = resolveTitle((await generateMetadata()).title, template).absolute;
    expect(titre).toMatch(/^Rapports — .+ — Takussan$/);
  });

  it('la section, sans onglet, garde son nom et celui du produit', async () => {
    const { template } = resolveTitle((await duTableauDeBord()).title, null);
    expect(resolveTitle((await desRapports()).title, template).absolute).toBe('Rapports — Takussan');
  });
});
