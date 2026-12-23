/**
 * TCK-3086 (AC5) — les passages sont réservés au `super_admin` : un `support` ou un `viewer` qui arrive par l'URL sur
 * la file ou sur une demande lit « Réservé », sans filtre ni table, et rien ne part vers
 * `admin/agency-upgrade-requests*`. La VRAIE garde de page (TCK-3037), seul l'appel des gestes doublé.
 */
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));

const { default: PageDeLaFile, generateMetadata: titreDeLaFile } = await import('../page');
const { default: PageDeLaDemande, generateMetadata: titreDeLaDemande } = await import('../[id]/page');

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: [...VIEWER.abilities, 'platform.users.view', 'platform.users.support', 'platform.moderation.view'],
};

const api = doublerLApi();
const COMPTE = { utilisateur: { id: 179, roles: [] } };
const ID = { params: Promise.resolve({ id: '3' }) };

describe('AC5 — « Réservé » au support et à la lecture, et rien de lu', () => {
  it.each([
    ['support', SUPPORT, 'Votre niveau : Support'],
    ['viewer', VIEWER, 'Votre niveau : Lecture'],
  ])('%s sur la file puis sur une demande : « Réservé », zéro appel aux passages', async (_, gestes, niveau) => {
    api.sur('GET', '/api/admin/me/abilities', { data: gestes });

    const file = rendre(await PageDeLaFile(), { compte: COMPTE, gestes });
    expect(screen.getByTestId('page-reservee')).toHaveTextContent(niveau);
    expect(screen.getByRole('heading', { name: 'Cette page est réservée aux super-administrateurs.' })).toBeInTheDocument();
    expect(screen.queryByTestId('file-des-passages')).toBeNull();
    file.unmount();

    rendre(await PageDeLaDemande(ID), { compte: COMPTE, gestes });
    expect(screen.getByTestId('page-reservee')).toBeInTheDocument();
    expect(screen.queryByTestId('colonne-de-decision')).toBeNull();

    await api.auRepos();
    expect(api.appels().map((a) => a.chemin).filter((c) => c.includes('agency-upgrade-requests'))).toEqual([]);
  });

  it('les deux <title>', async () => {
    expect((await titreDeLaFile()).title).toBe('Passages en agence · Console Takussan');
    expect((await titreDeLaDemande()).title).toBe('Demande de passage · Console Takussan');
  });
});
