import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * TCK-3055 (AC7, AC10) — le geste avant le lien : `support` et `viewer` qui arrivent par l'URL lisent « Réservé », et
 * AUCUNE requête ne part vers `admin/announcements` ; le composeur n'est jamais rendu à côté du refus.
 */

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/announcements',
}));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));

const { default: PageServeur, generateMetadata } = await import('@/app/(super-admin)/super-admin/announcements/page');

const api = doublerLApi();

const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.users.view', 'platform.moderation.view', 'platform.search.global'],
};
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.reports.view'] };

describe('AC7 — « Réservé », et rien de lu', () => {
  it.each([
    ['support', SUPPORT, 'Votre niveau : Support'],
    ['viewer', VIEWER, 'Votre niveau : Lecture'],
  ])('%s par l’URL : « Réservé », zéro appel à admin/announcements, pas de composeur', async (_, gestes, niveau) => {
    api.sur('GET', '/api/admin/me/abilities', { data: gestes });
    rendre(await PageServeur(), { compte: { utilisateur: { id: 178, roles: [] } }, gestes });
    expect(screen.getByTestId('page-reservee')).toHaveTextContent(niveau);
    await api.auRepos();
    expect(api.appels().filter((a) => a.chemin.startsWith('/api/admin/announcements'))).toEqual([]);
    expect(screen.queryByTestId('composeur-d-annonce')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nouvelle annonce' })).toBeNull();
  });
});

describe('AC10', () => {
  it('le titre de l’onglet', async () => {
    expect((await generateMetadata()).title).toBe('Annonces · Console Takussan');
  });
});
