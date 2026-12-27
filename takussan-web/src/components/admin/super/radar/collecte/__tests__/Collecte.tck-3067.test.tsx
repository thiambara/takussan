import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { GardeDePageDeConsole } from '@/components/admin/super/briques';
import { routeDeConsole } from '@/lib/navigation/inventaire-console';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi, type AppelSimule } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { RadarCrawlRun, RadarCrawlSource, RadarTarget } from '@/types/radar';

import { RadarCibles } from '../../cibles/RadarCibles';
import { RadarCollecte } from '../RadarCollecte';

/**
 * TCK-3067 (audit 12, chantier E ; maquette `console-f12-collecte` a) — Collecte à trois onglets : la tête d'état du
 * mécanisme, les sites en lignes dépliables, la synthèse des 7 jours, « Lancer un passage » sur un site allumé
 * seulement, l'avertissement « Portée ciblée sans cible active », les passages menant à leurs annonces, et le geste
 * avant le lien à trois niveaux.
 */
const chemin = vi.hoisted(() => ({ valeur: '/super-admin/radar/collecte' }));
vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => chemin.valeur };
});
vi.mock('@/lib/queries/referentiel-public', () => ({
  useVillesDuReferentiel: () => ({ data: { data: [] }, isLoading: false }),
  useQuartiersDuReferentiel: () => ({ data: { data: [] }, isLoading: false }),
}));

const api = doublerLApi();

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.radar.operate'] };
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.reports.view'] };

/** Le jeu de la maquette : Expat-Dakar allumé au nom de Mariama Diallo, CoinAfrique éteint et sans cible active. */
const EXPAT: RadarCrawlSource = {
  id: 1, site: 'expat_dakar', enabled: true, frequency_minutes: 360, max_pages: 5, enabled_at: '2026-11-02T08:00:00Z',
  operator: { id: 9, name: 'Mariama Diallo' }, start_urls: null, default_start_url: 'https://www.expat-dakar.com/immobilier',
  start_hosts: ['www.expat-dakar.com'], scope: 'targeted', discovery: 'sitemap', sitemap_available: true, max_new_per_run: 200,
  last_run: { id: 88, started_at: '2026-11-23T12:00:00Z', status: 'finished', stop_reason: 'radar.crawl.end' },
  new_last_7_days: 46, active_targets_reading: 2,
};
const COIN: RadarCrawlSource = {
  ...EXPAT, id: 2, site: 'coinafrique', enabled: false, enabled_at: null, operator: null, frequency_minutes: 720, max_pages: 3,
  discovery: 'lists', sitemap_available: false, start_hosts: ['sn.coinafrique.com'],
  last_run: { id: 40, started_at: '2026-11-09T18:00:00Z', status: 'finished', stop_reason: 'radar.crawl.end' },
  new_last_7_days: 0, active_targets_reading: 0,
};

const PASSAGE: RadarCrawlRun = {
  id: 88, site: 'expat_dakar', trigger: 'schedule', status: 'finished', started_at: '2026-11-23T12:00:00Z',
  finished_at: '2026-11-23T12:03:00Z', pages_read: 5, cards_seen: 212, listings_created: 6, listings_known: 198,
  snapshots_opened: 14, cards_skipped: 8, reached_end: true, stop_reason: 'radar.crawl.end', created_at: '2026-11-23T12:00:00Z',
};
const PASSAGE_VIDE: RadarCrawlRun = { ...PASSAGE, id: 87, listings_created: 0, cards_seen: 40, stop_reason: 'radar.crawl.domain_busy' };

const CIBLE: RadarTarget = {
  id: 12, name: 'F3 à louer à Mermoz', origin: 'operator', status: 'active', pinned: true,
  criteria: {
    cities: [], neighborhoods: [], types: ['apartment'], contract: 'rent', price_min: null, price_max: 600000,
    bedrooms_min: 3, bedrooms_max: null, furnished: null, sites: [], max_age_days: null,
  },
  demand_count: null, matches_count: 23, last_matched_at: '2026-11-23T10:00:00Z', created_at: '2026-11-04T10:00:00Z',
  funnel: { found: 23, reviewed: 18, contacted: 9, published: 2 },
};

const meta = (total: number) => ({ current_page: 1, last_page: 1, per_page: 20, total, from: total ? 1 : null, to: total || null });

/** Les lectures de la page : la doublure les sert toutes ; un test n'en redéclare qu'une. */
function servirLaCollecte(sources: readonly RadarCrawlSource[] = [EXPAT, COIN]) {
  api.sur('GET', '/api/admin/radar/crawl/sources', { data: sources });
  api.sur('GET', '/api/admin/radar/crawl/summary', {
    data: {
      days: 7, since: '2026-11-16T12:00:00Z', runs: 28, runs_failed: 1, pages: 130, cards: 1412, new: 46, known: 1320,
      out_of_scope: 46, published_from_new: 2, sites: [],
    },
  });
  api.sur('GET', '/api/admin/radar/crawl/runs', { data: [PASSAGE, PASSAGE_VIDE], meta: meta(2) });
  api.sur('GET', '/api/admin/radar/targets', (appel: AppelSimule) => {
    if (appel.requete.get('per_page') === '1') {
      // La tête : 3 cibles, dont 2 actives (`filter[status]=active`).
      const total = appel.requete.get('filter[status]') === 'active' ? 2 : 3;
      return { data: [{ id: 12 }], meta: { ...meta(total), per_page: 1 } };
    }
    return { data: [CIBLE], meta: { ...meta(1), per_page: 25 } };
  });
  api.sur('GET', '/api/admin/radar/targets/revisions', { data: [], meta: meta(2) });
  api.sur('GET', '/api/admin/radar/demand', {
    data: {
      enabled: false, operator: null, enabled_at: null, blocked_reason: 'radar.demand.disabled',
      last_run_at: '2026-11-23T03:40:00Z', last_run_outcome: 'radar.demand.disabled', last_revision_at: null, max_demand: 12,
    },
  });
}

function monterCollecte(gestes: PlatformAbilities) {
  chemin.valeur = '/super-admin/radar/collecte';
  servirLaCollecte();
  rendre(<RadarCollecte />, { gestes, compte: { utilisateur: { id: 9, roles: ['super_admin'] } } });
  return userEvent.setup();
}

describe('Collecte — la tête commune (TCK-3067)', () => {
  it('l’état du mécanisme en une ligne, et les trois onglets « Sites · Cibles · Révisions de l’IA » avec leurs comptes', async () => {
    monterCollecte(SUPER);

    const etat = await screen.findByTestId('radar-collecte-etat');
    await waitFor(() => expect(etat).toHaveTextContent('1 site allumé sur 2 · 3 cibles dont 2 actives · demande éteinte'));
    const onglets = screen.getByTestId('sous-navigation');
    const liens = within(onglets).getAllByRole('link');
    expect(liens.map((l) => l.getAttribute('href'))).toEqual([
      '/super-admin/radar/collecte',
      '/super-admin/radar/targets',
      '/super-admin/radar/targets/revisions',
    ]);
    await waitFor(() => expect(onglets).toHaveTextContent(/Sites\s*2.*Cibles\s*3.*Révisions de l['’]IA\s*2/u));
    expect(within(onglets).getByRole('link', { current: 'page' })).toHaveAttribute('href', '/super-admin/radar/collecte');
    // Les comptes de la tête ne lisent qu'un identifiant, une ligne.
    const comptes = api.appels('/api/admin/radar/targets').filter((a) => a.requete.get('per_page') === '1');
    expect(comptes.map((a) => a.requete.get('fields[radar_targets]'))).toEqual(['id', 'id']);
  });

  it('AC7 — au support, le sous-titre reste, et la phrase de lecture seule vient à côté', async () => {
    monterCollecte(SUPPORT);

    const sousTitre = await screen.findByTestId('radar-collecte-sous-titre');
    expect(sousTitre).toHaveTextContent('Les sites lus d’office, et chacun de leurs passages.');
    expect(within(sousTitre).getByTestId('radar-collecte-lecture-seule')).toHaveTextContent(
      'Seul le super-administrateur allume un site, règle sa fréquence ou lance un passage.',
    );
  });

  it('au super-administrateur, le sous-titre seul ; la note d’ADR-0080 dit, avant « Allumer », qu’allumer en fait l’opérateur', async () => {
    monterCollecte(SUPER);

    expect(await screen.findByTestId('radar-collecte-sous-titre')).not.toHaveTextContent('Seul le super-administrateur');
    const allumer = await screen.findByTestId('radar-collecte-bascule-coinafrique');
    expect(allumer).toHaveTextContent('Allumer');
    expect(allumer).toHaveAccessibleDescription(/Allumer un site vous en fait l’opérateur/u);
  });

  it('AC6 — une fiche de cible allume l’entrée « Collecte » de la colonne et l’onglet « Cibles »', () => {
    const page = routeDeConsole('/super-admin/radar/targets/12');
    expect(page?.entree.id).toBe('collecte');
    expect(page?.onglet?.href).toBe('/super-admin/radar/targets');
    expect(routeDeConsole('/super-admin/radar/targets/revisions')?.onglet?.href).toBe('/super-admin/radar/targets/revisions');
  });
});

describe('Collecte — l’onglet Sites (TCK-3067)', () => {
  it('AC4 — la synthèse rend les sommes de `crawl/summary?days=7`', async () => {
    monterCollecte(SUPER);

    await waitFor(() => expect(screen.getByTestId('radar-collecte-synthese-runs')).toHaveTextContent('28'));
    expect(screen.getByTestId('radar-collecte-synthese-cards')).toHaveTextContent(/1\s412/u);
    expect(screen.getByTestId('radar-collecte-synthese-new')).toHaveTextContent('46');
    expect(screen.getByTestId('radar-collecte-synthese-published')).toHaveTextContent('2');
    expect(api.appels('/api/admin/radar/crawl/summary')[0].requete.get('days')).toBe('7');
  });

  it('AC4 — « Nouvelles : 6 › » mène aux annonces de ce passage ; un passage sans nouvelle n’a pas de lien', async () => {
    monterCollecte(SUPER);

    const lien = await screen.findByTestId('radar-collecte-nouvelles-88');
    expect(lien).toHaveAttribute('href', '/super-admin/radar?stage=all&run=88');
    expect(lien).toHaveTextContent('6 ›');
    expect(within(screen.getByTestId('radar-collecte-passage-87')).queryByRole('link')).toBeNull();
    expect(screen.getByTestId('radar-collecte-passage-87')).toHaveTextContent('Site occupé : lecture remise');
    expect(screen.getByTestId('radar-collecte-aide-passages')).toHaveTextContent('« Hors cible » : lues, mais ne répondant à aucune cible active.');
  });

  it('une ligne par site : état, au nom de qui, portée, fréquence, dernier passage et son issue, neuves sur 7 jours', async () => {
    monterCollecte(SUPER);

    const expat = await screen.findByTestId('radar-collecte-source-expat_dakar');
    expect(expat).toHaveTextContent('Allumé');
    expect(expat).toHaveTextContent('Au nom de Mariama Diallo depuis le 2 nov.');
    expect(within(expat).getByTestId('radar-collecte-details-expat_dakar')).toHaveTextContent('Portée ciblée · sitemap · toutes les 6 h · 5 pages');
    expect(within(expat).getByTestId('radar-collecte-dernier-expat_dakar')).toHaveTextContent('Terminé');
    expect(within(expat).getByTestId('radar-collecte-neuves-expat_dakar')).toHaveTextContent('46');
    expect(screen.getByTestId('radar-collecte-source-coinafrique')).toHaveTextContent('Personne ne le fait tourner');
  });

  it('AC1 — un site éteint n’offre aucun « Lancer un passage » ; un site allumé l’offre dans son menu, en votre nom, sur le budget d’IA', async () => {
    const user = monterCollecte(SUPER);

    const coin = await screen.findByTestId('radar-collecte-source-coinafrique');
    expect(within(coin).queryByTestId('radar-collecte-menu-coinafrique')).toBeNull();
    expect(screen.queryByTestId('radar-collecte-lancer-coinafrique')).toBeNull();
    expect(screen.queryByText('Lancer un passage maintenant')).toBeNull();

    await user.click(screen.getByTestId('radar-collecte-menu-expat_dakar'));
    const lancer = await screen.findByTestId('radar-collecte-lancer-expat_dakar');
    expect(lancer).toHaveTextContent('Lancer un passage maintenant');
    expect(lancer).toHaveTextContent('En votre nom, sur le budget d’IA du jour.');
    expect(screen.queryByTestId('radar-collecte-lancer-coinafrique')).toBeNull();

    api.sur('POST', '/api/admin/radar/crawl/sources/expat_dakar/run', { data: { ...PASSAGE, id: 89, status: 'queued' } }, 202);
    await user.click(lancer);
    await waitFor(() => expect(api.appels('/api/admin/radar/crawl/sources/expat_dakar/run')).toHaveLength(1));
    expect(await within(screen.getByTestId('radar-collecte-source-expat_dakar')).findByText('Passage mis en file.')).toBeInTheDocument();
  });

  it('le super-administrateur déplie un site sur ses réglages ; « Allumer » est le seul bouton plein', async () => {
    const user = monterCollecte(SUPER);

    const deplier = await screen.findByTestId('radar-collecte-deplier-expat_dakar');
    expect(deplier).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('radar-collecte-portee-expat_dakar')).toBeNull();
    await user.click(deplier);
    expect(deplier).toHaveAttribute('aria-expanded', 'true');
    const reglages = screen.getByTestId('radar-collecte-portee-expat_dakar');
    expect(reglages).toHaveTextContent('Ciblée');
    expect(screen.getByLabelText('Fréquence (minutes)')).toHaveValue('360');
    expect(screen.getByText('Entre 60 et 10080 minutes.', { exact: false })).toBeInTheDocument();
    expect(screen.getByLabelText('Pages au plus')).toHaveValue('5');
  });

  it('P331.10 (TCK-3811) — des réglages modifiés se retrouvent quand on replie la ligne puis la déplie, sans rien écrire', async () => {
    const user = monterCollecte(SUPER);
    const deplier = await screen.findByTestId('radar-collecte-deplier-expat_dakar');
    await user.click(deplier);
    const frequence = screen.getByLabelText('Fréquence (minutes)');
    await user.clear(frequence);
    await user.type(frequence, '720');

    await user.click(deplier);
    expect(deplier).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('radar-collecte-portee-expat_dakar')).not.toBeVisible();
    await user.click(deplier);
    expect(screen.getByLabelText('Fréquence (minutes)')).toBeVisible();
    expect(screen.getByLabelText('Fréquence (minutes)')).toHaveValue('720');
    expect(api.appels().filter((a) => a.methode !== 'GET')).toEqual([]);
  });

  it('AC3 — portée ciblée sans cible active : l’avertissement, et « Poser une cible » au super-administrateur', async () => {
    monterCollecte(SUPER);

    const avis = await screen.findByTestId('radar-collecte-sans-cible-coinafrique');
    expect(avis).toHaveTextContent('Portée ciblée sans cible active : ce site n’apportera aucune annonce neuve.');
    expect(within(avis).getByRole('link', { name: /Poser une cible/u })).toHaveAttribute('href', '/super-admin/radar/targets');
    expect(screen.queryByTestId('radar-collecte-sans-cible-expat_dakar')).toBeNull();
  });

  it('AC3 — au support, l’avertissement sans le bouton', async () => {
    monterCollecte(SUPPORT);

    const avis = await screen.findByTestId('radar-collecte-sans-cible-coinafrique');
    expect(avis).toHaveTextContent('Portée ciblée sans cible active');
    expect(within(avis).queryByRole('link')).toBeNull();
  });

  it('une source en portée « tout » n’est jamais signalée, même sans cible active', async () => {
    chemin.valeur = '/super-admin/radar/collecte';
    servirLaCollecte([EXPAT, { ...COIN, scope: 'all' }]);
    rendre(<RadarCollecte />, { gestes: SUPER });

    await screen.findByTestId('radar-collecte-source-coinafrique');
    expect(screen.queryByTestId('radar-collecte-sans-cible-coinafrique')).toBeNull();
  });
});

describe('Collecte — le geste, trois niveaux (TCK-3067, AC2)', () => {
  it('au support : ni « Allumer », ni « Éteindre », ni menu, ni dépli de réglage', async () => {
    monterCollecte(SUPPORT);

    await screen.findByTestId('radar-collecte-source-expat_dakar');
    await api.auRepos();
    for (const site of ['expat_dakar', 'coinafrique']) {
      expect(screen.queryByTestId(`radar-collecte-bascule-${site}`)).toBeNull();
      expect(screen.queryByTestId(`radar-collecte-menu-${site}`)).toBeNull();
      expect(screen.queryByTestId(`radar-collecte-deplier-${site}`)).toBeNull();
    }
    expect(screen.queryByRole('button', { name: /Allumer|Éteindre|Régler/u })).toBeNull();
  });

  it('au support, l’onglet Cibles : aucune « Nouvelle cible », aucun dépli de la demande', async () => {
    chemin.valeur = '/super-admin/radar/targets';
    servirLaCollecte();
    rendre(<RadarCibles />, { gestes: SUPPORT });

    await screen.findByTestId('radar-cible-12');
    await api.auRepos();
    expect(screen.queryByRole('button', { name: 'Nouvelle cible' })).toBeNull();
    expect(screen.queryByTestId('radar-demande-deplier')).toBeNull();
    expect(screen.queryByTestId('radar-demande-gestes')).toBeNull();
  });

  it('au super-administrateur, l’onglet Cibles : « Nouvelle cible », l’entonnoir par cible et le dépli de la demande', async () => {
    chemin.valeur = '/super-admin/radar/targets';
    servirLaCollecte();
    rendre(<RadarCibles />, { gestes: SUPER });

    const ligne = await screen.findByTestId('radar-cible-12');
    expect(screen.getByRole('button', { name: 'Nouvelle cible' })).toBeInTheDocument();
    expect(screen.getByTestId('radar-demande-deplier')).toBeInTheDocument();
    // AC5 — Trouvées · Relues · Contactées · Publiées, depuis `funnel` (`include=funnel`).
    const entetes = screen.getAllByRole('columnheader').map((c) => c.textContent);
    expect(entetes).toEqual(expect.arrayContaining(['Trouvées', 'Relues', 'Contactées', 'Publiées']));
    expect(within(ligne).getAllByRole('cell').map((c) => c.textContent)).toEqual(expect.arrayContaining(['23', '18', '9', '2']));
    expect(ligne).toHaveTextContent('Posée par l’équipe · lue par Expat-Dakar');
    expect(ligne).not.toHaveTextContent('Opérateur');
    const liste = api.appels('/api/admin/radar/targets').find((a) => a.requete.get('per_page') === '25');
    expect(liste?.requete.get('include')).toBe('funnel');
    // La ligne d'un site lit son rendement (`include=yield`).
    expect(api.appels('/api/admin/radar/crawl/sources')[0].requete.get('include')).toBe('operator,yield');
  });

  it('au viewer : « Réservé », aucune requête `radar/*`', async () => {
    chemin.valeur = '/super-admin/radar/collecte';
    servirLaCollecte();
    rendre(
      <GardeDePageDeConsole>
        <RadarCollecte />
      </GardeDePageDeConsole>,
      { gestes: VIEWER },
    );

    expect(await screen.findByText(/Le Radar est réservé/u)).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels().filter((a) => a.chemin.startsWith('/api/admin/radar'))).toHaveLength(0);
  });

  it('page serveur : la garde passe AVANT toute lecture', async () => {
    const garde = await import('@/lib/navigation/garde-de-page-de-console-server');
    const espion = vi.spyOn(garde, 'garderPageDeConsole');
    espion.mockResolvedValueOnce(<p>Réservé</p>);
    const page = await import('@/app/(super-admin)/super-admin/radar/collecte/page');
    expect(((await page.default()) as { type: unknown }).type).toBe('p');
    espion.mockResolvedValueOnce(null);
    expect(((await page.default()) as { type: unknown }).type).toBe(RadarCollecte);
    espion.mockRestore();
  });
});
