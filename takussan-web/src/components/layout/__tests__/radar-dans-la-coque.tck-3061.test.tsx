/**
 * TCK-3061 — le Radar dans la coque de la console, depuis que la page des annonceurs n'a plus de `NavigationDuRadar` :
 * l'entrée « Annonceurs » de la colonne porte les relances dues (le même chiffre que l'accueil) et un point ambre tant
 * qu'une réponse attend d'être lue ; aucune entrée « Cibles » dans la colonne (ADR-0142 § 4 amendé) ; au téléphone du
 * `support`, l'onglet « Radar » ouvre « Réponses à lire » (décision 5a) et reste allumé sur les pages du Radar.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { User } from '@/types/user';
import { SuperAdminShell } from '../SuperAdminShell';

let chemin = '/super-admin/radar/advertisers';
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => chemin,
}));

const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.users.view', 'platform.moderation.view', 'platform.search.global', 'platform.radar.operate'],
};
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.agencies.view', 'platform.health.view'] };

const operateur = { id: 1, first_name: 'Awa', last_name: 'Diop', email: 'awa@takussan.sn', roles: [] } as unknown as User;
const api = doublerLApi();

function monter(abilities: PlatformAbilities, tableau: object) {
  api.sur('GET', '/api/admin/radar/dashboard', { data: tableau }).parDefaut({ data: [], meta: { total: 0 } });
  return rendre(
    <SuperAdminShell user={operateur} abilities={abilities}>
      <p>contenu</p>
    </SuperAdminShell>,
    { compte: { utilisateur: operateur as never }, gestes: abilities },
  );
}

const colonne = () => screen.getAllByRole('navigation', { name: 'Pages de la famille Radar' })[0]!;
const annonceurs = () => within(colonne()).getByRole('link', { name: /Annonceurs/ });

describe('La colonne : « Annonceurs »', () => {
  it('porte les relances dues, et un point ambre quand des réponses attendent ; aucune entrée « Cibles »', async () => {
    chemin = '/super-admin/radar/advertisers';
    const { container } = monter(SUPPORT, { follow_ups_due: 5, replies_to_read: 2 });
    expect(await within(annonceurs()).findByText('5 en attente', { exact: false })).toBeInTheDocument();
    const point = await within(annonceurs()).findByText('2 réponses à lire');
    expect(point.parentElement).toHaveAttribute('data-slot', 'point-des-reponses');
    expect(point.parentElement).toHaveClass('bg-warning');
    expect(within(colonne()).queryByRole('link', { name: /Cibles/ })).toBeNull();
    expect(container.querySelector('[data-slot="sous-navigation"], [data-testid="sous-navigation"]')).toBeNull();
  });

  it('sans réponse à lire, pas de point (le compte des relances reste)', async () => {
    monter(SUPPORT, { follow_ups_due: 3, replies_to_read: 0 });
    expect(await within(annonceurs()).findByText('3 en attente', { exact: false })).toBeInTheDocument();
    await api.auRepos();
    expect(annonceurs().querySelector('[data-slot="point-des-reponses"]')).toBeNull();
  });

  it('une seule lecture du tableau de bord pour le compte et le point', async () => {
    monter(SUPPORT, { follow_ups_due: 1, replies_to_read: 1 });
    await within(annonceurs()).findByText('1 réponse à lire');
    await api.auRepos();
    expect(api.appels('/api/admin/radar/dashboard')).toHaveLength(1);
  });

  it('viewer : ni l’entrée, ni la lecture du Radar', async () => {
    monter(VIEWER, { follow_ups_due: 1, replies_to_read: 1 });
    await api.auRepos();
    expect(api.appels('/api/admin/radar/dashboard')).toEqual([]);
  });
});

describe('Le téléphone du support : l’onglet « Radar »', () => {
  const radar = (container: HTMLElement) => container.querySelector('[data-onglet="annonceurs"]');

  it.each(['/super-admin/radar/advertisers', '/super-admin/radar/advertisers/7', '/super-admin/radar', '/super-admin/radar/42'])(
    'mène à « Réponses à lire » et reste allumé sur %s',
    (valeur) => {
      chemin = valeur;
      const { container } = monter(SUPPORT, { follow_ups_due: 5, replies_to_read: 0 });
      expect(radar(container)).toHaveAttribute('href', '/super-admin/radar/advertisers?queue=replied');
      expect(radar(container)).toHaveTextContent('Radar');
      expect(radar(container)).toHaveClass('font-semibold');
      expect(container.querySelector('[data-onglet="menu"]')).not.toHaveClass('font-semibold');
    },
  );

  it('éteint hors du Radar (la collecte se range sous « Menu »)', async () => {
    chemin = '/super-admin/radar/collecte';
    const { container } = monter(SUPPORT, { follow_ups_due: 0 });
    expect(radar(container)).not.toHaveClass('font-semibold');
    await userEvent.setup().keyboard('{Escape}');
    expect(container.querySelector('[data-onglet="menu"]')).toHaveClass('font-semibold');
  });
});

describe('Le téléphone du support : l’onglet « Recherche » (clôture finale, TCK-3087)', () => {
  const recherche = (container: HTMLElement) =>
    container.querySelector('[data-slot="onglets-de-la-console"] button[aria-haspopup="dialog"]');

  it('s’allume sur la recherche des utilisateurs, et « Menu » s’éteint (maquette f09-utilisateurs a-0)', () => {
    chemin = '/super-admin/users';
    const { container } = monter(SUPPORT, { follow_ups_due: 0 });
    expect(recherche(container)).toHaveClass('font-semibold');
    expect(container.querySelector('[data-onglet="menu"]')).not.toHaveClass('font-semibold');
  });

  it('reste éteint ailleurs hors des onglets (la page se range sous « Menu »)', () => {
    chemin = '/super-admin/radar/collecte';
    const { container } = monter(SUPPORT, { follow_ups_due: 0 });
    expect(recherche(container)).not.toHaveClass('font-semibold');
    expect(container.querySelector('[data-onglet="menu"]')).toHaveClass('font-semibold');
  });
});
