/**
 * TCK-2386, TCK-3065 (audit 12, chantier C, décisions 4a et 6a) — `/super-admin/radar`, la liste des annonces :
 * ouverture sur « À relire » la plus ancienne d'abord, le parcours complet en compteurs-filtres, la vue dans l'adresse,
 * la recherche et les filtres appliqués par l'API, la file des sources disparues, le coût de l'IA en F CFA, la
 * relecture tant qu'une extraction tourne, et le geste avant le lien (la VRAIE garde de page, seul l'appel des gestes
 * doublé).
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi, type AppelSimule } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { RadarDashboard, RadarListingRow } from '@/types/radar';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/radar',
}));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));

const { default: SuperAdminRadarPage, generateMetadata } = await import('../page');

const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.users.view', 'platform.radar.operate'],
};
const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...SUPPORT.abilities, 'platform.radar.publish'] };
const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};

const DASHBOARD: RadarDashboard = {
  stages: {
    captured: 3, extracted: 7, reviewed: 4, contacted: 2, consented: 1, published: 2,
    extraction_failed: 5, duplicate: 0, discarded: 0, refused: 0, do_not_contact: 1, purged: 0,
  },
  pending_extraction: 3,
  follow_ups_due: 0,
  outreaches_awaiting: 0,
  source_gone_online: 2,
  ai: { spent_today_usd: '0.5', daily_budget_usd: '3.33', global_spent_today_usd: '1', global_daily_budget_usd: '8.33', usd_to_xof: '600' },
};

function ligne(partiel: Partial<RadarListingRow> & Pick<RadarListingRow, 'id'>): RadarListingRow {
  return {
    source_kind: 'url',
    source_site: 'coinafrique',
    source_url: 'https://www.coinafrique.com/annonce/42',
    extracted: null,
    stage: 'extracted',
    stage_reason: null,
    created_at: '2026-10-27T10:00:00+00:00',
    radar_advertiser_id: null,
    discovered_by_run_id: null,
    advertiser: null,
    ...partiel,
  };
}

const A_RELIRE: RadarListingRow[] = [
  ligne({
    id: 1,
    created_at: '2026-10-20T10:00:00+00:00',
    radar_advertiser_id: 7,
    advertiser: { id: 7, display_name: 'Awa Ndiaye', phone: '+221770000001', listings_count: 2 },
    extracted: {
      title: { value: 'Appartement F3 meublé', confidence: 'high' },
      price: { value: 350000, confidence: 'high', raw: '350 000 F/mois', period: 'monthly' },
      neighborhood: { value: 'Mermoz', confidence: 'high', neighborhood_id: 12, suggestions: [] },
    },
  }),
  ligne({ id: 2, created_at: '2026-10-25T10:00:00+00:00', discovered_by_run_id: 9 }),
  ligne({
    id: 3,
    created_at: '2026-10-26T10:00:00+00:00',
    extracted: { neighborhood: { value: 'Almadies', confidence: 'medium', neighborhood_id: null, suggestions: [] } },
  }),
];

const TOUTES: RadarListingRow[] = [
  ligne({ id: 12, stage: 'extraction_failed', stage_reason: 'radar.fetch.http_error' }),
  ligne({ id: 13, stage: 'captured', stage_reason: 'ai.budget', source_kind: 'text', source_site: 'whatsapp', source_url: null }),
  ligne({ id: 14, stage: 'captured', stage_reason: null }),
  ligne({ id: 15, stage: 'extraction_failed', stage_reason: 'radar.code.inconnu', source_kind: 'captures', source_url: null }),
];

const DISPARUE = ligne({
  id: 30,
  stage: 'published',
  source_gone_at: '2026-11-22T10:00:00+00:00',
  property: { id: 501, title: 'Terrain de 300 m² à Saly', reference_number: 'TK-1024', slug: 'terrain-300-m2-saly', is_public: true },
});

function page(lignes: readonly RadarListingRow[], appel: AppelSimule) {
  const n = Number(appel.requete.get('page') ?? '1');
  return { data: lignes, meta: { total: lignes.length, per_page: 25, current_page: n, last_page: Math.max(n, 3) } };
}

/** La doublure trie et filtre comme l'API : `sort`, `filter[stage]`, `filter[source_gone]`. */
let annonces = (appel: AppelSimule): RadarListingRow[] => {
  if (appel.requete.get('filter[source_gone]') === '1') return [DISPARUE];
  const etape = appel.requete.get('filter[stage]');
  const lignes = etape === 'extracted' ? A_RELIRE : etape ? TOUTES.filter((l) => l.stage === etape) : [...A_RELIRE, ...TOUTES];
  const croissant = appel.requete.get('sort') === 'created_at';
  return [...lignes].sort((a, b) => (croissant ? 1 : -1) * a.created_at.localeCompare(b.created_at));
};
let tableau: RadarDashboard = DASHBOARD;

const api = doublerLApi();

function monter(gestes: PlatformAbilities = SUPPORT, url = '', { tableauEnPanne = false } = {}) {
  api.sur('GET', '/api/admin/me/abilities', { data: gestes });
  if (tableauEnPanne) api.refuser('GET', '/api/admin/radar/dashboard', 500, { message: 'Server Error' });
  else api.sur('GET', '/api/admin/radar/dashboard', () => ({ data: tableau }));
  api.sur('GET', '/api/admin/radar/listings', (appel) => page(annonces(appel), appel));
  api.sur('GET', '/api/admin/radar/targets', { data: [{ id: 4, name: 'Villas à Ngor' }], meta: { total: 1, per_page: 100, current_page: 1, last_page: 1 } });
  return SuperAdminRadarPage().then((ui) => rendre(ui, { compte: { utilisateur: { id: 179, roles: [] } }, gestes, url }));
}

const listes = () => api.appels('/api/admin/radar/listings');
const derniereListe = () => listes().at(-1)!.requete;

beforeEach(() => {
  tableau = DASHBOARD;
  annonces = (appel) => {
    if (appel.requete.get('filter[source_gone]') === '1') return [DISPARUE];
    const etape = appel.requete.get('filter[stage]');
    const lignes = etape === 'extracted' ? A_RELIRE : etape ? TOUTES.filter((l) => l.stage === etape) : [...A_RELIRE, ...TOUTES];
    const croissant = appel.requete.get('sort') === 'created_at';
    return [...lignes].sort((a, b) => (croissant ? 1 : -1) * a.created_at.localeCompare(b.created_at));
  };
});
afterEach(() => vi.useRealTimers());

describe('AC1 — l’ouverture sur « À relire », la plus ancienne d’abord (décision 4a)', () => {
  it.each([['support', SUPPORT], ['super_admin', SUPER]])('%s : `filter[stage]=extracted`, `sort=created_at`, la plus ancienne en tête', async (_, gestes) => {
    await monter(gestes);
    await screen.findByTestId('radar-listing-1');
    const requete = derniereListe();
    expect(requete.get('filter[stage]')).toBe('extracted');
    expect(requete.get('sort')).toBe('created_at');
    expect(requete.get('include')).toBe('advertiser');
    expect(requete.get('fields[radar_listings]')?.split(',')).toEqual(expect.arrayContaining(['radar_advertiser_id', 'extracted', 'stage_reason']));
    const lignes = within(screen.getByTestId('radar-table')).getAllByRole('row').slice(1);
    expect(lignes.map((l) => l.getAttribute('data-testid'))).toEqual(['radar-listing-1', 'radar-listing-2', 'radar-listing-3']);
    expect(screen.getByTestId('radar-counter-extracted')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('radar-tri')).toHaveTextContent('Plus ancienne d’abord');
  });

  it('« Toutes les étapes » garde la plus récente d’abord', async () => {
    await monter(SUPPORT, 'stage=all');
    await screen.findByTestId('radar-listing-12');
    expect(derniereListe().get('filter[stage]')).toBeNull();
    expect(derniereListe().get('sort')).toBe('-created_at');
    expect(screen.getByTestId('radar-tri')).toHaveTextContent('Plus récente d’abord');
  });
});

describe('AC2 — la vue dans l’adresse', () => {
  it('« Échouées », page 2 : l’adresse le dit, et la fiche porte la vue pour son retour', async () => {
    await monter();
    await screen.findByTestId('radar-listing-1');
    await userEvent.click(screen.getByTestId('radar-counter-extraction_failed'));
    await vi.waitFor(() => expect(navigationDeTest.requete()).toBe('stage=extraction_failed'));
    await userEvent.click(await screen.findByRole('button', { name: 'Suivant' }));
    await vi.waitFor(() => expect(navigationDeTest.requete()).toBe('stage=extraction_failed&page=2'));
    await vi.waitFor(() => expect(derniereListe().get('page')).toBe('2'));
    const fiche = within(await screen.findByTestId('radar-listing-12')).getByRole('link', { name: 'Sans titre extrait' });
    expect(fiche).toHaveAttribute('href', '/super-admin/radar/12?from=stage%3Dextraction_failed%26page%3D2');
  });

  it('l’adresse ouverte dans un nouvel onglet rend la même liste', async () => {
    await monter(SUPPORT, 'stage=extraction_failed&page=2');
    await screen.findByTestId('radar-listing-12');
    expect(derniereListe().get('filter[stage]')).toBe('extraction_failed');
    expect(derniereListe().get('page')).toBe('2');
    expect(screen.getByTestId('radar-counter-extraction_failed')).toHaveAttribute('aria-pressed', 'true');
    expect(listes().every((a) => a.requete.get('filter[stage]') === 'extraction_failed')).toBe(true);
  });

  it('« Réinitialiser » rend l’ouverture ; la case pressée, recliquée, ouvre toutes les étapes', async () => {
    await monter(SUPPORT, 'stage=extraction_failed&site=coinafrique');
    await screen.findByTestId('radar-listing-12');
    expect(derniereListe().get('filter[source_site]')).toBe('coinafrique');
    await userEvent.click(screen.getByRole('button', { name: 'Réinitialiser' }));
    await vi.waitFor(() => expect(navigationDeTest.requete()).toBe(''));
    await userEvent.click(await screen.findByTestId('radar-counter-extracted'));
    await vi.waitFor(() => expect(navigationDeTest.requete()).toBe('stage=all'));
  });
});

describe('AC3 — le parcours complet en compteurs-filtres', () => {
  it('cinq étapes, Échouées, Sources disparues, Extraction en attente ; jamais « En attente » seul', async () => {
    await monter();
    await screen.findByTestId('radar-listing-1');
    const bandeau = screen.getByTestId('radar-counters');
    const cases = within(bandeau).getAllByRole('button');
    expect(cases.map((c) => c.textContent)).toEqual([
      'À relire7', 'À contacter4', 'Contactées2', 'Accord reçu1', 'Publiées2', 'Échouées5', 'Sources disparues2', 'Extraction en attente3',
    ]);
    cases.forEach((c) => expect(c).toHaveAttribute('aria-pressed'));
    expect(screen.queryByText(/^En attente$/)).toBeNull();
    expect(document.body.textContent).not.toMatch(/En attente(?! :)/);
  });

  it('le <title> : « Annonces · Console Takussan »', async () => {
    expect((await generateMetadata()).title).toBe('Annonces · Console Takussan');
  });
});

describe('AC4 — la recherche part à l’API', () => {
  it('« ouakam » : `filter[search]=ouakam`, jamais un filtre côté client', async () => {
    await monter();
    await screen.findByTestId('radar-listing-1');
    await userEvent.type(screen.getByRole('searchbox', { name: /Rechercher une annonce/ }), 'ouakam');
    await vi.waitFor(() => expect(derniereListe().get('filter[search]')).toBe('ouakam'));
    expect(navigationDeTest.requete()).toBe('q=ouakam');
    // La doublure rend les mêmes lignes : la liste les montre toutes, rien n'est retiré côté client.
    expect(await screen.findByTestId('radar-listing-3')).toBeInTheDocument();
  });

  it('le filtre « Cible » lit les noms des cibles et pose `filter[target_id]` ; « Passage » se retire', async () => {
    await monter(SUPPORT, 'stage=all&target=4&run=9');
    await screen.findByTestId('radar-listing-12');
    expect(derniereListe().get('filter[target_id]')).toBe('4');
    expect(derniereListe().get('filter[discovered_by_run_id]')).toBe('9');
    expect(await screen.findByTestId('radar-filtre-cible')).toHaveTextContent('Villas à Ngor');
    expect(api.appels('/api/admin/radar/targets')[0]!.requete.get('fields[radar_targets]')).toBe('id,name');
    await userEvent.click(screen.getByTestId('radar-puce-passage'));
    await vi.waitFor(() => expect(navigationDeTest.requete()).toBe('stage=all&target=4'));
  });
});

describe('AC5 — les sources disparues (décision 6a)', () => {
  it('« Vérifier le bien › » ouvre la fiche PUBLIQUE ; aucun lien vers /super-admin/properties', async () => {
    await monter(SUPPORT, 'stage=source_gone');
    const rangee = await screen.findByTestId('radar-disparue-30');
    expect(derniereListe().get('filter[source_gone]')).toBe('1');
    expect(derniereListe().get('filter[stage]')).toBeNull();
    expect(derniereListe().get('sort')).toBe('-source_gone_at');
    expect(screen.getByText(/L’annonce d’origine a disparu de son site/)).toBeInTheDocument();
    const verifier = within(rangee).getByRole('link', { name: /Vérifier le bien « Terrain de 300 m² à Saly »/ });
    expect(verifier).toHaveAttribute('href', '/properties/terrain-300-m2-saly');
    expect(verifier).toHaveAttribute('target', '_blank');
    expect(rangee).toHaveTextContent('n° TK-1024');
    expect(rangee).toHaveTextContent('Encore en ligne');
    expect([...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => h?.startsWith('/super-admin/properties'))).toEqual([]);
  });
});

describe('AC6 — le coût de l’IA en F CFA, le dollar en infobulle', () => {
  it('1,5 $ × 600 → « 900 F CFA » ; l’infobulle porte « $1.50 »', async () => {
    tableau = { ...DASHBOARD, ai: { ...DASHBOARD.ai, spent_today_usd: '1.5', usd_to_xof: '600', daily_budget_usd: '3.33' } };
    await monter();
    const cout = await screen.findByTestId('radar-cout');
    expect(cout.textContent).toMatch(/Coût de l’IA aujourd’hui : 900\s*F\s*CFA sur 1\s*998\s*F\s*CFA/);
    expect(cout).toHaveAttribute('title', expect.stringContaining('$1.50'));
    expect(cout.querySelector('.text-destructive')).toBeNull();
  });

  it('rouge au plafond', async () => {
    tableau = { ...DASHBOARD, ai: { ...DASHBOARD.ai, spent_today_usd: '3.33', daily_budget_usd: '3.33' } };
    await monter();
    expect((await screen.findByTestId('radar-cout')).querySelector('.text-destructive')).not.toBeNull();
  });
});

describe('AC7 — le geste avant le lien', () => {
  it('viewer : « Réservé », aucune requête du Radar', async () => {
    await monter(VIEWER);
    expect(screen.getByTestId('page-reservee')).toHaveTextContent('Votre niveau : Lecture');
    expect(screen.queryByRole('button', { name: 'Saisir des annonces' })).toBeNull();
    await api.auRepos();
    expect(api.appels().map((a) => a.chemin).filter((c) => c.startsWith('/api/admin/radar'))).toEqual([]);
  });

  it('la colonne Annonceur mène à la fiche de l’annonceur, sous le même geste ; sans annonceur, « Aucun numéro retenu »', async () => {
    await monter();
    const premiere = await screen.findByTestId('radar-listing-1');
    expect(within(premiere).getByRole('link', { name: /Awa Ndiaye\s*\(2\)/ })).toHaveAttribute('href', '/super-admin/radar/advertisers/7');
    expect(within(screen.getByTestId('radar-listing-2')).getByText('Aucun numéro retenu')).toBeInTheDocument();
    expect(within(screen.getByTestId('radar-listing-2')).getByText('Trouvée par la collecte')).toBeInTheDocument();
    expect(within(screen.getByTestId('radar-listing-3')).getByText('· à rattacher')).toBeInTheDocument();
    expect(within(premiere).getByRole('link', { name: 'https://www.coinafrique.com/annonce/42' })).toHaveAttribute('target', '_blank');
  });
});

describe('AC8 — non-régression : motifs, saisie rapide, vides, relecture', () => {
  it('lit les motifs : échec d’une URL → texte ou captures, attente, extraction en cours, code inconnu brut', async () => {
    await monter(SUPPORT, 'stage=all');
    const echec = await screen.findByTestId('radar-listing-12');
    expect(echec).toHaveTextContent('Le site a répondu par une erreur. Essayez le texte ou les captures.');
    expect(within(echec).getAllByText('Sans titre extrait').length).toBeGreaterThan(0);
    const attente = screen.getByTestId('radar-listing-13');
    expect(attente).toHaveTextContent('En attente : Le plafond de dépense IA du jour est atteint.');
    expect(attente).not.toHaveTextContent('Essayez le texte ou les captures.');
    expect(screen.getByTestId('radar-listing-14')).toHaveTextContent('Extraction en cours…');
    expect(screen.getByTestId('radar-listing-15')).toHaveTextContent('radar.code.inconnu');
  });

  it('ouvre la saisie rapide depuis l’en-tête, ses trois onglets', async () => {
    await monter();
    await screen.findByTestId('radar-listing-1');
    await userEvent.click(screen.getAllByRole('button', { name: 'Saisir des annonces' })[0]!);
    expect(await screen.findByRole('dialog', { name: 'Saisie rapide' })).toBeInTheDocument();
    for (const onglet of ['URL', 'Texte', 'Captures']) expect(screen.getByRole('tab', { name: onglet })).toBeInTheDocument();
  });

  it('vide : « Aucune annonce pour l’instant » sans bandeau ; une étape vide : « Aucune annonce à cette étape »', async () => {
    tableau = { ...DASHBOARD, stages: Object.fromEntries(Object.keys(DASHBOARD.stages).map((k) => [k, 0])) as RadarDashboard['stages'], pending_extraction: 0 };
    annonces = () => [];
    const vide = await monter();
    expect(await screen.findByText('Aucune annonce pour l’instant')).toBeInTheDocument();
    expect(screen.queryByTestId('radar-counters')).toBeNull();
    vide.unmount();
    tableau = DASHBOARD;
    await monter(SUPPORT, 'stage=refused');
    expect(await screen.findByText('Aucune annonce à cette étape')).toBeInTheDocument();
  });

  it('une panne des compteurs : grise, avec « Réessayer » (jamais le message de l’API)', async () => {
    await monter(SUPPORT, '', { tableauEnPanne: true });
    const panne = await screen.findByTestId('lecture-indisponible');
    expect(panne).not.toHaveClass('text-destructive');
    expect(within(panne).getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.queryByText('Server Error')).toBeNull();
  });
});

describe('AC8 — la relecture tant qu’une extraction tourne', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  });

  it('sur « À relire » (qui ne montre aucune extraction) : relit liste et compteurs, puis s’arrête seule', async () => {
    tableau = { ...DASHBOARD, stages: { ...DASHBOARD.stages, captured: 1 }, pending_extraction: 0 };
    await monter();
    await screen.findByTestId('radar-listing-1');
    expect(listes()).toHaveLength(1);
    expect(api.appels('/api/admin/radar/dashboard')).toHaveLength(1);

    tableau = { ...DASHBOARD, stages: { ...DASHBOARD.stages, captured: 0 }, pending_extraction: 0 };
    vi.advanceTimersByTime(10_000);
    await vi.waitFor(() => expect(listes()).toHaveLength(2));
    await vi.waitFor(() => expect(api.appels('/api/admin/radar/dashboard')).toHaveLength(2));
    await api.auRepos();

    vi.advanceTimersByTime(30_000);
    await api.auRepos();
    expect(listes()).toHaveLength(2);
    expect(api.appels('/api/admin/radar/dashboard')).toHaveLength(2);
  });

  it.each([['radar.fetch.deferred'], ['ai.response_truncated']])('une attente courte vue dans la liste (%s) relit aussi', async (motif) => {
    tableau = { ...DASHBOARD, stages: { ...DASHBOARD.stages, captured: 1 }, pending_extraction: 1 };
    let rangs = [ligne({ id: 7, stage: 'captured', stage_reason: motif })];
    annonces = () => rangs;
    await monter(SUPPORT, 'stage=captured');
    await screen.findByTestId('radar-listing-7');

    tableau = { ...DASHBOARD, stages: { ...DASHBOARD.stages, captured: 0 }, pending_extraction: 0 };
    rangs = [ligne({ id: 7, stage: 'extracted' })];
    vi.advanceTimersByTime(10_000);
    await vi.waitFor(() => expect(listes()).toHaveLength(2));
    await api.auRepos();
    vi.advanceTimersByTime(30_000);
    await api.auRepos();
    expect(listes()).toHaveLength(2);
  });

  it('ne relit pas une annonce garée sur le plafond IA ou le coupe-circuit', async () => {
    tableau = { ...DASHBOARD, stages: { ...DASHBOARD.stages, captured: 2 }, pending_extraction: 2 };
    annonces = () => [ligne({ id: 3, stage: 'captured', stage_reason: 'ai.budget' }), ligne({ id: 6, stage: 'captured', stage_reason: 'ai.kill_switch' })];
    await monter(SUPPORT, 'stage=captured');
    await screen.findByTestId('radar-listing-3');
    vi.advanceTimersByTime(30_000);
    await api.auRepos();
    expect(listes()).toHaveLength(1);
    expect(api.appels('/api/admin/radar/dashboard')).toHaveLength(1);
  });
});
