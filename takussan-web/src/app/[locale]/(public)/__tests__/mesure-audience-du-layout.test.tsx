import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MesureAudience } from '@/components/shared/MesureAudience';

/**
 * TCK-3024 — le layout public monte la mesure d'audience SEULEMENT quand la configuration est posée
 * (« absents = aucun script »), et lui passe l'hôte du site pour `data-domains`.
 *
 * L'arbre rendu par le composant serveur est parcouru sans être rendu : ce qu'on juge est la
 * présence de `MesureAudience` et ses props, pas le comportement du composant (son propre test).
 */
vi.mock('next-intl/server', async () => ({
  ...(await import('@/test/intl')).mockTraductionsServeur(),
  setRequestLocale: vi.fn(),
}));

const SITE = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';

function trouver(noeud: ReactNode, type: unknown): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(noeud)) return noeud.flatMap((n) => trouver(n, type));
  if (!isValidElement(noeud)) return [];
  const element = noeud as ReactElement<{ children?: ReactNode }>;
  const ici = element.type === type ? [element as ReactElement<Record<string, unknown>>] : [];
  return [...ici, ...trouver(element.props.children, type)];
}

async function arbreDuLayout(): Promise<ReactNode> {
  const { default: PublicLayout } = await import('../layout');
  return PublicLayout({ children: null, params: Promise.resolve({ locale: 'fr' }) });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('layout public — mesure d’audience (TCK-3024)', () => {
  it('sans configuration : aucune mesure montée', async () => {
    vi.stubEnv('UMAMI_SCRIPT_URL', '');
    vi.stubEnv('UMAMI_WEBSITE_ID', '');
    expect(trouver(await arbreDuLayout(), MesureAudience)).toHaveLength(0);
  });

  it('avec la configuration : une mesure, avec l’hôte de SITE_URL', async () => {
    vi.stubEnv('UMAMI_SCRIPT_URL', 'https://stats.takussan.com/script.js');
    vi.stubEnv('UMAMI_WEBSITE_ID', SITE);
    vi.stubEnv('SITE_URL', 'https://www.takussan.com');
    const montees = trouver(await arbreDuLayout(), MesureAudience);
    expect(montees).toHaveLength(1);
    expect(montees[0]?.props).toEqual({
      src: 'https://stats.takussan.com/script.js',
      siteId: SITE,
      domaine: 'www.takussan.com',
    });
  });
});
