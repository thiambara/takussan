import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { GardeDePageDeConsole } from '@/components/admin/super/briques';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { RadarObservatory, RadarRankingRow } from '@/types/radar-observatoire';

import { RadarObservatoire } from '../RadarObservatoire';

/**
 * TCK-3068 (audit 12, chantier F ; maquette `console-f12-observatoire` a) — l'observatoire : onglet et filtres dans
 * l'adresse, « Voir le compte › » au seul `super_admin`, le Marché ouvert sur quatre chiffres-clés, et les sources
 * disparues de biens publiés renvoyées aux Annonces (décision 6a). La garde : « Réservé » au `viewer`, sans lecture.
 */
vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/radar/observatory' };
});

const api = doublerLApi();

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
// Le `support` porte `platform.users.view` (ADR-0047) : le lien n'est pas gardé par le geste de sa destination.
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.radar.operate', 'platform.users.view'],
};
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.reports.view'] };

function annonceur(id: number, partiel: Partial<RadarRankingRow> = {}): RadarRankingRow {
  return {
    id,
    display_name: 'Immobilière Teranga',
    nature: 'agency',
    user_id: 42,
    listings_count: 14,
    published_count: 3,
    outreaches_count: 1,
    neighborhoods_count: 6,
    top_neighborhoods: [{ id: 1, name: 'Ngor', listings: 5 }, { id: 2, name: 'Almadies', listings: 4 }],
    price_ranges: { rent: { min: 400000, max: 2500000 } },
    sites: ['coinafrique'],
    upgrade_status: null,
    pipeline: 'account',
    ...partiel,
  };
}

const MARCHE: RadarObservatory = {
  summary: { listings: 1412, online: 1100, gone: 312, in_catalog: 40, sites: ['expat_dakar'], median_days_online: 23 },
  price_per_m2: [{
    neighborhood: { id: 3, name: 'Mermoz' }, property_type: 'apartment', contract: 'rent', rent_period: 'monthly',
    listings: 38, median_xof_per_m2: 6200, p25_xof_per_m2: 5000, p75_xof_per_m2: 7400,
  }],
  time_on_market: [],
  supply_gap: [{ neighborhood: { id: 1, name: 'Ngor' }, radar_online: 42, catalog_public: 3, gap: 39 }],
  natures: { probable_owner: 10, probable_intermediary: 5, agency: 2, unknown: 3 },
};

function servir(classement: readonly RadarRankingRow[] = [], marche: RadarObservatory = MARCHE, disparues = 2) {
  api.sur('GET', '/api/admin/radar/observatory/advertisers', {
    data: classement,
    meta: { total: classement.length, per_page: 25, current_page: 1, last_page: 1 },
  });
  api.sur('GET', '/api/admin/radar/observatory', (appel) =>
    appel.requete.get('fields[radar_observatory]') === 'nature_history'
      ? { data: { nature_history: { enabled: false, days: 0, first_day: null, last_day: null, advertisers: {}, listings: {} } }, meta: { confirm_runs: 2 } }
      : { data: marche, meta: { confirm_runs: 2 } });
  api.sur('GET', '/api/admin/radar/dashboard', { data: { stages: {}, source_gone_online: disparues } });
}

const marches = () =>
  api.appels('/api/admin/radar/observatory').filter((a) => a.requete.get('fields[radar_observatory]') !== 'nature_history');

describe('TCK-3068 — l’observatoire : l’onglet et les filtres dans l’adresse (AC1)', () => {
  it('« ?tab=market&type=apartment » ouvert dans un nouvel onglet rend le Marché filtré, sans lire le classement', async () => {
    servir();
    rendre(<RadarObservatoire />, { gestes: SUPER, url: 'tab=market&type=apartment' });

    expect(await screen.findByTestId('radar-marche-chiffres-cles')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Marché' })).toHaveAttribute('aria-selected', 'true');
    expect(marches().at(-1)?.requete.get('filter[property_type]')).toBe('apartment');
    await api.auRepos();
    expect(api.appels('/api/admin/radar/observatory/advertisers')).toHaveLength(0);
  });

  it('changer de filtre met l’adresse à jour et relit le Marché ; changer d’onglet aussi', async () => {
    servir();
    const utilisateur = userEvent.setup();
    rendre(<RadarObservatoire />, { gestes: SUPER, url: 'tab=market&type=apartment' });
    await screen.findByTestId('radar-marche-chiffres-cles');

    await utilisateur.type(screen.getByLabelText('Vues depuis le'), '2026-10-01');

    await waitFor(() => expect(new URLSearchParams(navigationDeTest.requete()).get('since')).toBe('2026-10-01'));
    expect(new URLSearchParams(navigationDeTest.requete()).get('type')).toBe('apartment');
    await waitFor(() => expect(marches().some((a) => a.requete.get('filter[since]') === '2026-10-01')).toBe(true));

    await utilisateur.click(screen.getByRole('tab', { name: 'Annonceurs' }));
    // L'onglet par défaut ne s'écrit pas, et les filtres du Marché ne survivent pas au changement d'onglet.
    expect(navigationDeTest.requete()).toBe('');
    expect(await screen.findByTestId('radar-classement-vide')).toBeInTheDocument();
  });

  it('la recherche et la nature du classement se lisent dans l’adresse et partent à l’API', async () => {
    servir();
    rendre(<RadarObservatoire />, { gestes: SUPER, url: 'q=Teranga&nature=agency' });
    await screen.findByTestId('radar-classement-vide');

    const appel = api.appels('/api/admin/radar/observatory/advertisers').at(-1);
    expect(appel?.requete.get('filter[search]')).toBe('Teranga');
    expect(appel?.requete.get('filter[nature]')).toBe('agency');
    expect(appel?.requete.get('fields[radar_advertisers]')).toBe('id,display_name,nature,user_id');
  });
});

describe('TCK-3068 — le classement mène à un geste (AC2)', () => {
  it('au super_admin : le nom mène à la fiche, et « Voir le compte › » à /super-admin/users/42', async () => {
    servir([annonceur(7)]);
    rendre(<RadarObservatoire />, { gestes: SUPER });
    const ligne = await screen.findByTestId('radar-classement-7');

    expect(within(ligne).getByRole('link', { name: 'Immobilière Teranga' })).toHaveAttribute('href', '/super-admin/radar/advertisers/7');
    expect(within(ligne).getByText('À proposer : passage en agence')).toBeInTheDocument();
    expect(within(ligne).getByRole('link', { name: 'Voir le compte ›' })).toHaveAttribute('href', '/super-admin/users/42');
  });

  it('au support (qui porte pourtant platform.users.view) : la mention seule, aucun lien vers /super-admin/users', async () => {
    servir([annonceur(7)]);
    rendre(<RadarObservatoire />, { gestes: SUPPORT });
    const ligne = await screen.findByTestId('radar-classement-7');

    expect(within(ligne).getByText('À proposer : passage en agence')).toBeInTheDocument();
    expect(within(ligne).getByText('Piste relevée pour l’équipe commerciale')).toBeInTheDocument();
    const liens = within(ligne).getAllByRole('link').map((a) => a.getAttribute('href') ?? '');
    expect(liens.filter((h) => h.startsWith('/super-admin/users'))).toEqual([]);
  });

  it('au-delà de deux quartiers, le premier et « et N autres », tronqués : la ligne tient sans élargir la table', async () => {
    servir([annonceur(7)]);
    rendre(<RadarObservatoire />, { gestes: SUPER });
    const ligne = await screen.findByTestId('radar-classement-7');

    expect(within(ligne).getByText(/^Ngor/)).toHaveClass('truncate');
    expect(within(ligne).getByText('et 5 autres')).toBeInTheDocument();
    expect(within(ligne).getByText('dont 3 publiées')).toBeInTheDocument();
  });
});

describe('TCK-3068 — le Marché : quatre chiffres-clés et le renvoi des sources disparues (AC3)', () => {
  it('s’ouvre sur où il manque le plus, la médiane au m² d’un groupe nommé, la durée médiane et les sources disparues', async () => {
    servir();
    rendre(<RadarObservatoire />, { gestes: SUPER, url: 'tab=market' });

    const manque = await screen.findByTestId('radar-marche-cle-manque');
    expect(manque).toHaveTextContent('Ngor');
    expect(manque).toHaveTextContent('42 en ligne ailleurs, 3 sur Takussan');
    const prix = screen.getByTestId('radar-marche-cle-prix');
    expect(prix).toHaveTextContent('Médiane au m², Mermoz');
    expect(prix).toHaveTextContent(/6\s?200/);
    expect(prix).toHaveTextContent('38 annonces');
    expect(screen.getByTestId('radar-marche-cle-duree')).toHaveTextContent('23 jours');
    expect(screen.getByTestId('radar-marche-cle-disparues')).toHaveTextContent('2 biens');
  });

  it('« Sources disparues de biens publiés » n’est plus un tableau ; le renvoi compte source_gone_online et mène à la file des Annonces', async () => {
    // Le compte du tableau de bord fait foi, pas une liste du Marché : 5 ici, et `gone_sources` n'est jamais demandée.
    servir([], MARCHE, 5);
    rendre(<RadarObservatoire />, { gestes: SUPER, url: 'tab=market' });

    const renvoi = await screen.findByTestId('radar-marche-renvoi-disparues');
    const lien = within(renvoi).getByRole('link', { name: /5 biens à vérifier/ });
    expect(lien).toHaveAttribute('href', '/super-admin/radar?stage=source_gone');
    expect(within(screen.getByTestId('radar-marche-cle-disparues')).getByRole('link', { name: 'Vérifier dans Annonces ›' }))
      .toHaveAttribute('href', '/super-admin/radar?stage=source_gone');
    expect(screen.queryByRole('heading', { name: 'Sources disparues de biens publiés' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Sources disparues de biens publiés' })).not.toBeInTheDocument();
    expect(marches().every((a) => !(a.requete.get('fields[radar_observatory]') ?? '').includes('gone_sources'))).toBe(true);
  });

  it('Marché vide : des tirets, « Pas encore de relevé », et le vide de la collecte', async () => {
    servir([], { summary: { listings: 0, online: 0, gone: 0, in_catalog: 0, sites: [], median_days_online: null }, supply_gap: [], price_per_m2: [], time_on_market: [] }, 0);
    rendre(<RadarObservatoire />, { gestes: SUPER, url: 'tab=market' });

    expect(await screen.findByText('Les chiffres se remplissent avec la collecte automatique.')).toBeInTheDocument();
    expect(within(screen.getByTestId('radar-marche-cle-manque')).getByText('Pas encore de relevé')).toBeInTheDocument();
    expect(screen.queryByTestId('radar-marche-renvoi-disparues')).not.toBeInTheDocument();
  });
});

describe('TCK-3068 — la garde : « Réservé » au viewer, sans lecture', () => {
  it('la garde de la coque rend « Réservé » et l’observatoire ne lit rien', async () => {
    rendre(<GardeDePageDeConsole><RadarObservatoire /></GardeDePageDeConsole>, { gestes: VIEWER });

    expect(screen.getByTestId('page-reservee')).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels()).toEqual([]);
  });
});
