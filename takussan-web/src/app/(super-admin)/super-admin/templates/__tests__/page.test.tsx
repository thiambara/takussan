/**
 * TCK-3058 (AC9, AC10) — « Modèles de notification » est réservée au `super_admin` : un `support` ou un `viewer` qui
 * arrive par l'URL lit « Réservé » (« aux super-administrateurs »), et rien ne part vers `admin/notification-templates`.
 * La VRAIE garde de page (TCK-3037), seul l'appel des gestes doublé. Le `super_admin`, lui, lit la page.
 */
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));

const { default: PageDesModeles, generateMetadata } = await import('../page');

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: [...VIEWER.abilities, 'platform.users.view', 'platform.users.support', 'platform.moderation.view'],
};
const SUPER_ADMIN: PlatformAbilities = { level: 'super_admin', abilities: SUPPORT.abilities };

const api = doublerLApi();
const COMPTE = { utilisateur: { id: 179, roles: [] } };

describe('AC9 — le geste avant le lien', () => {
  it.each([
    ['support', SUPPORT, 'Votre niveau : Support'],
    ['viewer', VIEWER, 'Votre niveau : Lecture'],
  ])('%s par l’URL : « Réservé », zéro appel aux modèles', async (_, gestes, niveau) => {
    api.sur('GET', '/api/admin/me/abilities', { data: gestes });

    rendre(await PageDesModeles(), { compte: COMPTE, gestes });
    expect(screen.getByTestId('page-reservee')).toHaveTextContent(niveau);
    expect(screen.getByRole('heading', { name: 'Cette page est réservée aux super-administrateurs.' })).toBeInTheDocument();
    expect(screen.queryByTestId('modeles-de-notification')).toBeNull();

    await api.auRepos();
    expect(api.appels().map((a) => a.chemin).filter((c) => c.includes('notification-templates'))).toEqual([]);
  });

  it('super_admin : la page lit ses modèles', async () => {
    api.sur('GET', '/api/admin/me/abilities', { data: SUPER_ADMIN });
    api.sur('GET', '/api/admin/notification-templates', { data: [], meta: { editable: 4, total: 140 } });

    rendre(await PageDesModeles(), { compte: COMPTE, gestes: SUPER_ADMIN });
    expect(await screen.findByText('Aucun modèle modifiable')).toBeInTheDocument();
    expect(screen.queryByTestId('page-reservee')).toBeNull();
    expect(api.appels('/api/admin/notification-templates')).toHaveLength(1);
  });
});

describe('AC10 — le titre', () => {
  it('« Modèles de notification · Console Takussan »', async () => {
    expect((await generateMetadata()).title).toBe('Modèles de notification · Console Takussan');
  });
});
