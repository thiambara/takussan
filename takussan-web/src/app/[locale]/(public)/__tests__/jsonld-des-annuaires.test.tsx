import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * TCK-3020 — le `BreadcrumbList` des onglets de l'annuaire (`/agencies`, `/agents`), PARSÉ depuis le
 * HTML que la page rend (AC2). L'`ItemList` est éprouvé par `IndexDeProfils.test.tsx`, où la liste
 * est chargée ; ici l'index est remplacé par un capteur muet.
 */

vi.mock('@/components/public/index/IndexDeProfils', () => ({ IndexDeProfils: () => null }));

vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  const fr = (await import('@/messages/fr.json')).default;
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'fr', messages: fr as never, namespace: namespace as never }),
    getLocale: async () => 'fr',
  };
});

const verdict = vi.fn();
vi.mock('@/lib/queries/public-profiles', async (importOriginal) => {
  const vrai = await importOriginal<typeof import('@/lib/queries/public-profiles')>();
  return { ...vrai, verdictDeFacette: (...args: unknown[]) => verdict(...args) };
});

const { default: PageAgences } = await import('../agencies/page');
const { default: PageAgents } = await import('../agents/page');

type Item = { position: number; name: string; item?: string };

async function fil(Page: typeof PageAgences, searchParams: Record<string, string>): Promise<Item[]> {
  const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve(searchParams) }));
  const blocs = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (m) => JSON.parse(m[1]!) as Record<string, unknown>,
  );
  const breadcrumb = blocs.filter((b) => b['@type'] === 'BreadcrumbList');
  expect(breadcrumb).toHaveLength(1);
  return breadcrumb[0]!.itemListElement as Item[];
}

beforeEach(() => {
  verdict.mockReset();
  verdict.mockResolvedValue({ indexable: true, ville: null });
});

describe('TCK-3020 — fil d’Ariane des annuaires', () => {
  it('/agencies : Accueil → Agences, avec les libellés affichés par l’onglet', async () => {
    const items = await fil(PageAgences, {});
    expect(items.map((i) => i.name)).toEqual(['Accueil', 'Agences']);
    expect(items[1]?.item).toMatch(/\/fr\/agencies$/);
  });

  it('/agents?city=dakar : la ville CERTIFIÉE (graphie de l’API) entre au fil', async () => {
    verdict.mockResolvedValue({ indexable: true, ville: 'Dakar' });
    const items = await fil(PageAgents, { city: 'dakar', q: 'awa' });
    expect(items.map((i) => i.name)).toEqual(['Accueil', 'Agents', 'Dakar']);
    expect(items[2]?.item).toMatch(/\/fr\/agents\?city=Dakar$/);
  });

  it('une ville non certifiée n’entre pas au fil', async () => {
    verdict.mockResolvedValue({ indexable: false, ville: null });
    const items = await fil(PageAgents, { city: 'Atlantide' });
    expect(items.map((i) => i.name)).toEqual(['Accueil', 'Agents']);
  });
});
