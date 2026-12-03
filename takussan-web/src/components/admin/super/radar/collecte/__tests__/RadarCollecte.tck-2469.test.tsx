import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { fetchRadarCrawlRuns, fetchRadarCrawlSources, patchRadarCrawlSource } from '@/lib/queries/radar';
import { avecGestes } from '@/test/habilitations';
import { withIntl } from '@/test/intl';
import type { RadarCrawlRun, RadarCrawlSource } from '@/types/radar';
import { RadarCollecte } from '../RadarCollecte';

/** TCK-2469 — la portée d'une source (`scope`, TCK-2468) se règle sur la collecte, et sa conséquence se lit. */

vi.mock('@/lib/queries/radar', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchRadarCrawlSources: vi.fn(),
  fetchRadarCrawlRuns: vi.fn(),
  patchRadarCrawlSource: vi.fn(),
  startRadarCrawlRun: vi.fn(),
  // TCK-3067 — la tête de Collecte et la synthèse lisent aussi la demande, les comptes de cibles et des révisions.
  fetchRadarCrawlSummary: vi.fn(async () => ({
    data: { days: 7, since: '2026-11-27T00:00:00Z', runs: 0, runs_failed: 0, pages: 0, cards: 0, new: 0, known: 0, out_of_scope: 0, published_from_new: 0, sites: [] },
  })),
  fetchRadarTargetCount: vi.fn(async () => 0),
  fetchRadarTargetRevisions: vi.fn(async () => ({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0, from: null, to: null } })),
  fetchRadarDemand: vi.fn(async () => ({
    data: { enabled: false, operator: null, enabled_at: null, blocked_reason: 'radar.demand.disabled', last_run_at: null, last_run_outcome: null, last_revision_at: null, max_demand: 12 },
  })),
}));

// TCK-3067 — la tête de Collecte lit l'adresse (onglets de l'inventaire).
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/super-admin/radar/collecte',
}));

const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.radar.operate'] };

const SOURCE: RadarCrawlSource = {
  id: 2, site: 'coinafrique', enabled: true, frequency_minutes: 720, max_pages: 3, enabled_at: '2026-10-30T08:00:00Z',
  operator: { id: 9, name: 'Awa Fictive' }, start_urls: null, default_start_url: 'https://sn.coinafrique.com/categorie/immobilier',
  start_hosts: ['sn.coinafrique.com'], scope: 'targeted',
};

const PASSAGE: RadarCrawlRun = {
  id: 51, site: 'coinafrique', trigger: 'schedule', status: 'finished', started_at: '2026-11-04T08:00:00Z',
  finished_at: '2026-11-04T08:00:01Z', pages_read: 0, cards_seen: 0, listings_created: 0, listings_known: 0,
  snapshots_opened: 0, cards_skipped: 17, reached_end: true, stop_reason: 'radar.crawl.end', created_at: '2026-11-04T08:00:00Z',
};

/** TCK-3067 — les réglages d'un site se déplient sous sa ligne, au super-administrateur. */
async function deplier(user: ReturnType<typeof userEvent.setup>, site: string) {
  await user.click(await screen.findByTestId(`radar-collecte-deplier-${site}`));
}

function rendre(gestes?: PlatformAbilities) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(withIntl(<QueryClientProvider client={queryClient}>{avecGestes(<RadarCollecte />, gestes)}</QueryClientProvider>));
  return userEvent.setup();
}

beforeEach(() => {
  vi.mocked(fetchRadarCrawlSources).mockReset().mockResolvedValue({ data: [SOURCE] });
  vi.mocked(fetchRadarCrawlRuns).mockReset().mockResolvedValue({
    data: [PASSAGE],
    meta: { current_page: 1, last_page: 1, per_page: 20, total: 1, from: 1, to: 1 },
  } as never);
  vi.mocked(patchRadarCrawlSource).mockReset();
});

describe('La portée d\'une source (TCK-2469)', () => {
  it('le super-administrateur passe une source de « ciblée » à « tout » : le seul `scope` part', async () => {
    vi.mocked(patchRadarCrawlSource).mockResolvedValue({ data: { ...SOURCE, scope: 'all' } });
    const user = rendre();

    await deplier(user, 'coinafrique');
    const portee = await screen.findByTestId('radar-collecte-portee-coinafrique');
    expect(within(portee).getByTestId('radar-collecte-portee-coinafrique-targeted')).toHaveAttribute('aria-pressed', 'true');
    expect(portee).toHaveTextContent('seules les annonces neuves qui peuvent correspondre à une cible active sont saisies');
    // Revue du 2026-11-04 — sans cible, la source n'est plus aveugle : elle observe les annonces déjà connues.
    expect(portee).toHaveTextContent('Sans cible active, elle observe les annonces déjà connues et n’en saisit aucune neuve.');
    expect(portee).not.toHaveTextContent('ne lit rien');

    await user.click(within(portee).getByTestId('radar-collecte-portee-coinafrique-all'));

    await waitFor(() => expect(patchRadarCrawlSource).toHaveBeenCalledWith('coinafrique', { scope: 'all' }));
  });

  // TCK-3067 (AC2) — au support, aucun dépli de réglage : la portée se lit dans la ligne du site, sans contrôle.
  it('le support lit la portée dans la ligne du site, sans pouvoir la changer ni déplier les réglages', async () => {
    rendre(SUPPORT);

    expect(await screen.findByTestId('radar-collecte-details-coinafrique')).toHaveTextContent('Portée ciblée');
    expect(screen.queryByTestId('radar-collecte-portee-coinafrique')).toBeNull();
    expect(screen.queryByTestId('radar-collecte-deplier-coinafrique')).toBeNull();
    expect(within(screen.getByTestId('radar-collecte-source-coinafrique')).queryByRole('button')).toBeNull();
  });

  it('un passage d\'une source ciblée compte les cartes laissées, et va au bout de sa lecture', async () => {
    rendre();

    const ligne = await screen.findByTestId('radar-collecte-passage-51');
    expect(ligne).toHaveTextContent('Fin de la liste');
    expect(ligne).toHaveTextContent('17');
  });
});
