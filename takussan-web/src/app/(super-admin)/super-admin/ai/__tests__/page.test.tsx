/**
 * TCK-3078 — l'IA en quatre onglets adressables (AC2), et le geste avant le lien (AC6).
 *
 * Remplace le test des onglets internes (TCK-2385) : `Tabs defaultValue="roles"` a laissé place à quatre routes.
 */
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SUPPORT, VIEWER } from '@/components/layout/__tests__/niveaux-de-console';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';

let chemin = '/super-admin/ai/usages';
const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT ${url}`);
});
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => chemin,
  redirect: (url: string) => redirect(url),
}));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));

const { default: Redirection } = await import('@/app/(super-admin)/super-admin/ai/page');
const Roles = await import('@/app/(super-admin)/super-admin/ai/roles/page');
const Usages = await import('@/app/(super-admin)/super-admin/ai/usages/page');
const Couts = await import('@/app/(super-admin)/super-admin/ai/costs/page');

const api = doublerLApi();

describe('AC2 — un onglet = une route', () => {
  it('/super-admin/ai?x=1 redirige vers /super-admin/ai/roles?x=1', async () => {
    await expect(Redirection({ searchParams: Promise.resolve({ x: '1' }) })).rejects.toThrow('REDIRECT /super-admin/ai/roles?x=1');
    await expect(Redirection({ searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT /super-admin/ai/roles');
  });

  it('/super-admin/ai/costs rechargé reste sur Coûts', async () => {
    chemin = '/super-admin/ai/costs';
    api
      .sur('GET', '/api/admin/me/abilities', { data: SUPER_ADMIN })
      .sur('GET', '/api/admin/ai/usages', { data: [], meta: { usd_to_xof: '600' } })
      .sur('GET', '/api/admin/ai/providers', { data: [] })
      .sur('GET', /^\/api\/admin\/ai\/dashboard$/, {
        data: { days: [], acceptance: {}, baselines: {}, today: { spent_usd: '0', daily_budget_usd: '8.33' }, usd_to_xof: '600' },
      });
    rendre(await Couts.default(), { compte: { utilisateur: { id: 1, roles: ['super_admin'] } }, gestes: SUPER_ADMIN });

    expect(await screen.findByTestId('onglet-couts')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Intelligence artificielle' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Coûts' })).toHaveAttribute('aria-current', 'page');
    for (const onglet of ['Rôles', 'Usages', 'Fournisseurs et modèles']) expect(screen.getByRole('link', { name: new RegExp(`^${onglet}`) })).toBeInTheDocument();
  });

  it('le titre de l’onglet', async () => {
    expect((await Roles.generateMetadata()).title).toBe('Intelligence artificielle · Console Takussan');
    expect((await Couts.generateMetadata()).title).toBe('Coûts · Intelligence artificielle · Console Takussan');
  });
});

describe('AC6 — « Réservé », sans onglet et sans lecture', () => {
  it.each([
    ['viewer', VIEWER],
    ['support', SUPPORT],
  ])('%s sur /super-admin/ai/usages : « Réservé », aucun onglet, zéro lecture de admin/ai/*', async (_, gestes) => {
    chemin = '/super-admin/ai/usages';
    api.sur('GET', '/api/admin/me/abilities', { data: gestes });
    rendre(await Usages.default(), { compte: { utilisateur: { id: 178, roles: [] } }, gestes });

    expect(screen.getByTestId('page-reservee')).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels().filter((a) => a.chemin.startsWith('/api/admin/ai'))).toEqual([]);
    for (const onglet of ['Rôles', 'Usages', 'Fournisseurs et modèles', 'Coûts']) expect(screen.queryByRole('link', { name: onglet })).toBeNull();
    expect(screen.queryByTestId('bandeau-de-l-ia')).toBeNull();
  });
});
