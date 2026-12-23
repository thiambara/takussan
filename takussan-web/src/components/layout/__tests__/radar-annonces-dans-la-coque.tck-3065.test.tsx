/**
 * TCK-3065 — l'entrée « Annonces » de la colonne porte le compte « À relire » (`stages.extracted`), « Annonceurs » garde
 * les relances dues : deux comptes tirés de la MÊME réponse du tableau de bord, en une seule lecture.
 */
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { User } from '@/types/user';
import { SuperAdminShell } from '../SuperAdminShell';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/radar',
}));

const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.users.view', 'platform.moderation.view', 'platform.search.global', 'platform.radar.operate'],
};
const operateur = { id: 1, first_name: 'Awa', last_name: 'Diop', email: 'awa@takussan.sn', roles: [] } as unknown as User;
const api = doublerLApi();

describe('La colonne : « Annonces » du Radar', () => {
  it('porte « À relire », « Annonceurs » les relances dues, d’une seule lecture', async () => {
    api.sur('GET', '/api/admin/radar/dashboard', { data: { stages: { extracted: 4 }, follow_ups_due: 5, replies_to_read: 0 } })
      .parDefaut({ data: [], meta: { total: 0 } });
    rendre(
      <SuperAdminShell user={operateur} abilities={SUPPORT}>
        <p>contenu</p>
      </SuperAdminShell>,
      { compte: { utilisateur: operateur as never }, gestes: SUPPORT },
    );
    const colonne = screen.getAllByRole('navigation', { name: 'Pages de la famille Radar' })[0]!;
    expect(await within(within(colonne).getByRole('link', { name: /^Annonces/ })).findByText('4 en attente', { exact: false })).toBeInTheDocument();
    expect(await within(within(colonne).getByRole('link', { name: /Annonceurs/ })).findByText('5 en attente', { exact: false })).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels('/api/admin/radar/dashboard')).toHaveLength(1);
  });
});
