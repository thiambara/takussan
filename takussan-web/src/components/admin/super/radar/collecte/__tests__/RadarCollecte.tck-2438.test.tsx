import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { fetchRadarCrawlRuns, fetchRadarCrawlSources, patchRadarCrawlSource } from '@/lib/queries/radar';
import { avecGestes } from '@/test/habilitations';
import { withIntl } from '@/test/intl';
import type { RadarCrawlSource } from '@/types/radar';
import { RadarCollecte } from '../RadarCollecte';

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

const DEFAUT = 'https://www.expat-dakar.com/immobilier';
const APPARTEMENTS = 'https://www.expat-dakar.com/appartements-a-louer';
const TERRAINS = 'https://www.expat-dakar.com/terrains-a-vendre';

const EXPAT: RadarCrawlSource = {
  id: 1, site: 'expat_dakar', enabled: false, frequency_minutes: 360, max_pages: 5, enabled_at: null, operator: null,
  start_urls: null, default_start_url: DEFAUT, start_hosts: ['www.expat-dakar.com', 'expat-dakar.com'],
};
const COIN: RadarCrawlSource = {
  id: 2, site: 'coinafrique', enabled: false, frequency_minutes: 360, max_pages: 5, enabled_at: null, operator: null,
  start_urls: [APPARTEMENTS.replace('www.expat-dakar.com', 'sn.coinafrique.com')],
  default_start_url: 'https://sn.coinafrique.com/categorie/immobilier', start_hosts: ['sn.coinafrique.com'],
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
  vi.mocked(fetchRadarCrawlSources).mockReset().mockResolvedValue({ data: [EXPAT, COIN] });
  vi.mocked(fetchRadarCrawlRuns).mockReset().mockResolvedValue({
    data: [],
    meta: { current_page: 1, last_page: 1, per_page: 20, total: 0, from: null, to: null },
  } as never);
  vi.mocked(patchRadarCrawlSource).mockReset();
});

describe('RadarCollecte — URL de départ (TCK-2438)', () => {
  it('AC7 — le super-administrateur saisit plusieurs URL, une par ligne : la console les envoie sans les lignes vides', async () => {
    vi.mocked(patchRadarCrawlSource).mockResolvedValue({ data: { ...EXPAT, start_urls: [APPARTEMENTS, TERRAINS] } });
    const user = rendre();

    await deplier(user, 'expat_dakar');
    const champ = await screen.findByTestId('radar-collecte-urls-expat_dakar');
    expect(champ).toHaveValue('');
    expect(champ).toHaveAttribute('placeholder', DEFAUT);
    const carte = screen.getByTestId('radar-collecte-source-expat_dakar');
    expect(carte).toHaveTextContent('sur www.expat-dakar.com, expat-dakar.com');
    expect(carte).toHaveTextContent(`Vide : ${DEFAUT}.`);

    await user.type(champ, `  ${APPARTEMENTS}  {enter}{enter}${TERRAINS}`);
    await user.click(within(carte).getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() =>
      expect(patchRadarCrawlSource).toHaveBeenCalledWith('expat_dakar', {
        start_urls: [APPARTEMENTS, TERRAINS],
      }),
    );
    expect(await within(carte).findByText('Réglage enregistré.')).toBeInTheDocument();
  });

  // TCK-3822 (P330.09)
  it('la fréquence seule changée part seule : les pages et les URL réglées par un autre restent', async () => {
    vi.mocked(patchRadarCrawlSource).mockResolvedValue({ data: { ...COIN, frequency_minutes: 720 } });
    const user = rendre();
    await deplier(user, 'coinafrique');
    const carte = within(screen.getByTestId('radar-collecte-source-coinafrique'));
    const enregistrer = carte.getByRole('button', { name: 'Enregistrer' });

    await user.click(enregistrer);
    expect(patchRadarCrawlSource).not.toHaveBeenCalled();

    const frequence = carte.getByLabelText(/^Fréquence/);
    await user.clear(frequence);
    await user.type(frequence, '720');
    await user.click(enregistrer);

    await waitFor(() => expect(patchRadarCrawlSource).toHaveBeenCalledWith('coinafrique', { frequency_minutes: 720 }));
  });

  it('AC7 — les URL enregistrées remplissent le champ ; le vider renvoie une liste vide (retour à la configuration)', async () => {
    vi.mocked(patchRadarCrawlSource).mockResolvedValue({ data: { ...COIN, start_urls: null } });
    const user = rendre();

    await deplier(user, 'coinafrique');
    const champ = await screen.findByTestId('radar-collecte-urls-coinafrique');
    expect(champ).toHaveValue(COIN.start_urls?.[0]);

    await user.clear(champ);
    await user.click(within(screen.getByTestId('radar-collecte-source-coinafrique')).getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(patchRadarCrawlSource).toHaveBeenCalledWith('coinafrique', { start_urls: [] }));
  });

  it('AC7 — un refus de l\'API nomme l\'URL par son rang et dit les hôtes permis', async () => {
    vi.mocked(patchRadarCrawlSource).mockRejectedValue(
      new ApiError(422, {
        code: 'radar.crawl.start_url_host',
        params: { field: 'start_urls.1', hosts: ['www.expat-dakar.com', 'expat-dakar.com'] },
      }),
    );
    const user = rendre();

    await deplier(user, 'expat_dakar');
    const champ = await screen.findByTestId('radar-collecte-urls-expat_dakar');
    await user.type(champ, `${APPARTEMENTS}{enter}https://ailleurs.example/liste`);
    const carte = screen.getByTestId('radar-collecte-source-expat_dakar');
    await user.click(within(carte).getByRole('button', { name: 'Enregistrer' }));

    expect(await within(carte).findByRole('alert')).toHaveTextContent(
      'L’URL n° 2 n’est pas sur le site : elle doit partir de www.expat-dakar.com, expat-dakar.com.',
    );
  });

  // TCK-3067 (AC2) — au support, aucun dépli de réglage : ni champ, ni URL de départ (un réglage du super-administrateur).
  it('AC5 — le support n\'a aucun champ pour modifier les URL de départ, ni dépli', async () => {
    rendre(SUPPORT);

    await screen.findByTestId('radar-collecte-source-coinafrique');
    expect(screen.queryByTestId('radar-collecte-urls-expat_dakar')).toBeNull();
    expect(screen.queryByTestId('radar-collecte-urls-coinafrique')).toBeNull();
    expect(screen.queryByTestId('radar-collecte-deplier-expat_dakar')).toBeNull();
  });
});
