import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * TCK-3087 (AC6) — le `viewer` qui arrive par l'URL sur une fiche de personne lit « Réservé », et rien ne part vers
 * `admin/users/2*` : la VRAIE garde de page (TCK-3037), seul l'appel des gestes doublé. Le `<title>` statique de la
 * page serveur ne lit rien non plus (le nom se pose côté client, après la lecture).
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));

const { default: PageDeLaFiche, generateMetadata } = await import('@/app/(super-admin)/super-admin/users/[id]/page');

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};

const api = doublerLApi();

describe('AC6 — viewer sur /super-admin/users/2', () => {
  it('« Réservé », zéro appel à admin/users/2*', async () => {
    api.sur('GET', '/api/admin/me/abilities', { data: VIEWER });
    rendre(await PageDeLaFiche({ params: Promise.resolve({ id: '2' }) }), { compte: { utilisateur: { id: 179, roles: [] } }, gestes: VIEWER });
    expect(screen.getByTestId('page-reservee')).toHaveTextContent('Votre niveau : Lecture');
    expect(screen.queryByTestId('fiche-de-la-personne')).toBeNull();
    await api.auRepos();
    expect(api.appels().map((a) => a.chemin).filter((c) => c.startsWith('/api/admin/users'))).toEqual([]);
  });

  it('le <title> de la page serveur ne lit rien', async () => {
    expect((await generateMetadata()).title).toBe('Utilisateur · Console Takussan');
    await api.auRepos();
    expect(api.appels()).toEqual([]);
  });
});

describe('P337.01 — la liste, page serveur', () => {
  it('son <title> vient de la page, sans rien lire', async () => {
    const { generateMetadata: titreDeLaListe } = await import('@/app/(super-admin)/super-admin/users/page');
    expect((await titreDeLaListe()).title).toBe('Utilisateurs · Console Takussan');
    await api.auRepos();
    expect(api.appels()).toEqual([]);
  });

  it('viewer : « Réservé », zéro appel à admin/users', async () => {
    const { default: PageDeLaListe } = await import('@/app/(super-admin)/super-admin/users/page');
    api.sur('GET', '/api/admin/me/abilities', { data: VIEWER });
    rendre(await PageDeLaListe(), { compte: { utilisateur: { id: 179, roles: [] } }, gestes: VIEWER });
    expect(screen.getByTestId('page-reservee')).toHaveTextContent('Votre niveau : Lecture');
    await api.auRepos();
    expect(api.appels().map((a) => a.chemin).filter((c) => c.startsWith('/api/admin/users'))).toEqual([]);
  });
});
