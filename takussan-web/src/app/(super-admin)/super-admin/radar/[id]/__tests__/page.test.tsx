/**
 * TCK-2387, TCK-3066 — `/super-admin/radar/[id]`, la fiche d'une annonce, derrière la VRAIE garde de page (seul l'appel
 * des gestes doublé) : un identifiant qui n'est pas un entier positif est un 404 avant tout rendu ; un opérateur sans
 * `platform.radar.operate` lit « Réservé » et rien du Radar n'est demandé — la fiche ne se garde plus elle-même
 * (TCK-3066, comme la liste depuis TCK-3065) : c'est cette garde, seule, qui le tient.
 */
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

const { notFoundMock } = vi.hoisted(() => ({
  // `notFound()` de Next ne rend pas : il lève. Le double fait pareil.
  notFoundMock: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/radar/42',
  notFound: () => notFoundMock(),
}));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));

const { default: SuperAdminRadarListingPage, generateMetadata } = await import('../page');

const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.users.view', 'platform.radar.operate'],
};
const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};

const api = doublerLApi();
const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function monter(gestes: PlatformAbilities, id = '42') {
  api.sur('GET', '/api/admin/me/abilities', { data: gestes });
  api.refuser('GET', '/api/admin/radar/listings/42', 404, { message: 'Not Found' });
  api.refuser('GET', '/api/admin/radar/dashboard', 404, { message: 'Not Found' });
  return rendre(await SuperAdminRadarListingPage(params(id)), { compte: { utilisateur: { id: 179, roles: [] } }, gestes });
}

describe('/super-admin/radar/[id] (TCK-2387, TCK-3066)', () => {
  beforeEach(() => {
    notFoundMock.mockClear();
  });

  it.each(['abc', '0', '-3', '1.5', '', '1e'])('« %s » → notFound, sans rendre la fiche', async (id) => {
    api.sur('GET', '/api/admin/me/abilities', { data: SUPPORT });
    await expect(SuperAdminRadarListingPage(params(id))).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it('viewer : « Réservé », et aucune requête du Radar', async () => {
    await monter(VIEWER);
    expect(screen.getByTestId('page-reservee')).toHaveTextContent('Votre niveau : Lecture');
    expect(screen.queryByTestId('radar-fiche')).toBeNull();
    await api.auRepos();
    expect(api.appels().map((a) => a.chemin).filter((c) => c.startsWith('/api/admin/radar'))).toEqual([]);
  });

  it('support : la fiche est lue', async () => {
    await monter(SUPPORT);
    await api.auRepos();
    expect(screen.queryByTestId('page-reservee')).toBeNull();
    expect(api.appels('/api/admin/radar/listings/42')).not.toHaveLength(0);
    expect(notFoundMock).not.toHaveBeenCalled();
  });

  it('le titre de l\'onglet vient des messages de la fiche', async () => {
    expect(await generateMetadata()).toEqual({ title: expect.any(String) });
  });
});
