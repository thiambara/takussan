import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * TCK-3057 (AC1) — le geste avant le lien : `support` et `viewer` qui arrivent par l'URL sur l'un des quatre onglets des
 * Référentiels lisent « Réservé », et AUCUNE requête ne part vers `admin/tags`, `admin/referentials`, `admin/geo`,
 * `admin/enums` ni `/api/tags` ; l'action serveur de la liste des équipements n'est pas appelée. Et le titre de chaque
 * onglet (AC7).
 */

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/tags',
}));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));
const lireLesEquipements = vi.hoisted(() => vi.fn());
vi.mock('@/app/actions/console', () => ({ fetchConsoleTagsAction: lireLesEquipements }));

const PAGES = {
  tags: await import('@/app/(super-admin)/super-admin/tags/page'),
  geo: await import('@/app/(super-admin)/super-admin/geo/page'),
  proposals: await import('@/app/(super-admin)/super-admin/tags/proposals/page'),
  enums: await import('@/app/(super-admin)/super-admin/enums/page'),
} as const;

const api = doublerLApi();

const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.users.view', 'platform.moderation.view', 'platform.search.global'],
};
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.reports.view'] };

const LECTURES_INTERDITES = /^\/api\/(admin\/(tags|referentials|geo|enums)|tags)(\/|$)/;

describe('AC1 — « Réservé », et rien de lu', () => {
  it.each(
    (['tags', 'geo', 'proposals', 'enums'] as const).flatMap((onglet) => [
      [onglet, 'support', SUPPORT, 'Votre niveau : Support'] as const,
      [onglet, 'viewer', VIEWER, 'Votre niveau : Lecture'] as const,
    ]),
  )('%s, %s par l’URL : « Réservé », zéro lecture du référentiel', async (onglet, _, gestes, niveau) => {
    api.sur('GET', '/api/admin/me/abilities', { data: gestes });
    rendre(await PAGES[onglet].default(), { compte: { utilisateur: { id: 178, roles: [] } }, gestes });

    expect(screen.getByTestId('page-reservee')).toHaveTextContent(niveau);
    await api.auRepos();
    expect(api.appels().filter((a) => LECTURES_INTERDITES.test(a.chemin))).toEqual([]);
    expect(lireLesEquipements).not.toHaveBeenCalled();
    expect(screen.queryByRole('navigation', { name: /Référentiels/ })).toBeNull();
  });
});

describe('AC7 — le titre de chaque onglet', () => {
  it.each([
    ['tags', 'Équipements et tags · Référentiels · Console Takussan'],
    ['geo', 'Quartiers · Référentiels · Console Takussan'],
    ['proposals', 'Propositions · Référentiels · Console Takussan'],
    ['enums', 'Valeurs métier · Référentiels · Console Takussan'],
  ] as const)('%s', async (onglet, titre) => {
    expect((await PAGES[onglet].generateMetadata()).title).toBe(titre);
  });
});
