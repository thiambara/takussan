import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { NavigationDuRadar } from '../NavigationDuRadar';

/**
 * TCK-2461, TCK-2469 → TCK-3037 — la navigation du Radar (porté de `RadarNav.tck-2461.test.tsx` sur la brique
 * `SousNavigation`) : les cinq espaces, leur ordre, l'espace courant sur sa page et ses fiches, la pastille des
 * relances dues sur « Annonceurs ».
 */
let chemin = '/super-admin/radar';
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => chemin,
}));

const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.users.view', 'platform.radar.operate'],
};
const api = doublerLApi();
api.sur('GET', '/api/admin/radar/dashboard', { data: { follow_ups_due: 3 } });

function monter(gestes: PlatformAbilities = SUPPORT) {
  return rendre(<NavigationDuRadar />, { compte: { utilisateur: { id: 179, roles: [] } }, gestes });
}

const liens = () => within(screen.getByTestId('sous-navigation')).getAllByRole('link');

describe('La navigation du Radar', () => {
  it('rend les cinq espaces, dans l’ordre', () => {
    monter();
    expect(liens().map((l) => [l.textContent?.replace(/\d+.*$/, ''), l.getAttribute('href')])).toEqual([
      ['Annonces', '/super-admin/radar'],
      ['Annonceurs', '/super-admin/radar/advertisers'],
      ['Cibles', '/super-admin/radar/targets'],
      ['Collecte', '/super-admin/radar/collecte'],
      ['Observatoire', '/super-admin/radar/observatory'],
    ]);
    expect(screen.getByRole('navigation', { name: 'Espaces du Radar' })).toBeInTheDocument();
  });

  it.each([
    ['/super-admin/radar', '/super-admin/radar'],
    ['/super-admin/radar/42', '/super-admin/radar'],
    ['/super-admin/radar/advertisers', '/super-admin/radar/advertisers'],
    ['/super-admin/radar/advertisers/7', '/super-admin/radar/advertisers'],
    ['/super-admin/radar/advertisers/7/publish', '/super-admin/radar/advertisers'],
    // TCK-2469 — les cibles, et la page d'une cible.
    ['/super-admin/radar/targets', '/super-admin/radar/targets'],
    ['/super-admin/radar/targets/12', '/super-admin/radar/targets'],
    // ADR-0142 § 4 amendé — les révisions sont un onglet de Collecte.
    ['/super-admin/radar/targets/revisions', '/super-admin/radar/collecte'],
    ['/super-admin/radar/collecte', '/super-admin/radar/collecte'],
    ['/super-admin/radar/observatory', '/super-admin/radar/observatory'],
  ])('sur %s, seul %s est courant', (valeur, attendu) => {
    chemin = valeur;
    monter();
    const courants = liens().filter((l) => l.getAttribute('aria-current') === 'page');
    expect(courants.map((l) => l.getAttribute('href'))).toEqual([attendu]);
  });

  it('porte les relances dues sur Annonceurs', async () => {
    chemin = '/super-admin/radar';
    monter();
    const pastille = await screen.findByTestId('radar-relances-dues');
    expect(screen.getByRole('link', { name: /Annonceurs/ })).toContainElement(pastille);
    expect(pastille).toHaveTextContent('3');
  });

  it('sans le geste du Radar : aucun onglet, aucune lecture', async () => {
    monter({ level: 'viewer', abilities: ['platform.console.access'] });
    expect(screen.queryByTestId('sous-navigation')).toBeNull();
    await api.auRepos();
    expect(api.appels()).toEqual([]);
  });
});
