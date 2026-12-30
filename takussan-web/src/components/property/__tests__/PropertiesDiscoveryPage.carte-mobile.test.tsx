import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { simulerLaFenetre } from '@/test/fenetre-simulee';
import { withIntl } from '@/test/intl';

/**
 * TCK-553 — M2 : sur téléphone, la carte (356 × 518, `touch-action: none`) était insérée dans une
 * page qui défile, sous ~400 px de contrôles et au-dessus du pied de page : sur 61 % de l'écran, le
 * doigt déplaçait la carte au lieu de la page. La vue carte occupe désormais l'écran sous la `nav`,
 * sans pied de page, et on en sort par la pastille flottante (TCK-552) — qui ramène la liste là où
 * on l'avait quittée.
 */

let parametres = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/properties',
  useSearchParams: () => parametres,
}));

const mockApiFetch = vi.fn();
vi.mock('@/lib/api', async () => {
  const reel = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return { ...reel, apiFetch: (...args: unknown[]) => mockApiFetch(...args) };
});

const propsDeLaCarte: Array<Record<string, unknown>> = [];
vi.mock('@/components/map', () => ({
  PropertyMap: (props: Record<string, unknown>) => {
    propsDeLaCarte.push(props);
    return <div data-testid="carte" />;
  },
}));

/** La `nav` fixe du site public, dont le bas est mesuré à 71 px à 390 (notes du ticket). */
const BAS_DE_LA_NAV = 71;
vi.mock('@/components/home/Navbar', () => ({
  Navbar: () => (
    <nav
      data-testid="nav"
      style={{ position: 'fixed' }}
      ref={(el) => {
        if (el) el.getBoundingClientRect = () => ({ bottom: BAS_DE_LA_NAV, top: 0, height: BAS_DE_LA_NAV }) as DOMRect;
      }}
    />
  ),
}));
vi.mock('@/components/home/Footer', () => ({ Footer: () => <footer data-testid="pied" /> }));
// TCK-633 — les listes du référentiel interrogent l'API par React Query ; la page est montée ici
// sans `QueryClientProvider`.
vi.mock('@/components/search/ChoixDuReferentiel', () => import('@/components/search/__tests__/doublure-choix-du-referentiel'));
vi.mock('@/components/favorites/SaveSearchButton', () => ({ SaveSearchButton: () => null }));

import { PropertiesDiscoveryPage } from '../PropertiesDiscoveryPage';

const matchMediaOriginal = window.matchMedia;
// jsdom n'implémente pas `scrollIntoView` : un test le pose, `afterEach` le retire.
const scrollIntoViewOriginal = Element.prototype.scrollIntoView;

beforeEach(() => {
  mockApiFetch.mockReset();
  mockApiFetch.mockResolvedValue({
    data: [],
    meta: { total: 12, per_page: 30, current_page: 1, last_page: 1 },
  });
  parametres = new URLSearchParams('contract_type=rent');
  propsDeLaCarte.length = 0;
  simulerLaFenetre(390);
});

afterEach(() => {
  window.matchMedia = matchMediaOriginal;
  Element.prototype.scrollIntoView = scrollIntoViewOriginal;
  vi.restoreAllMocks();
});

const classes = (el: Element) => el.className.split(/\s+/);

/** La bascule de la rangée mobile (TCK-552). */
const basculeMobile = () =>
  screen.queryAllByRole('button', { name: /^carte$|^liste$/i }).find((b) => b.closest('[data-controle="bascule"]'));

async function monteEtPasseEnCarte() {
  render(withIntl(<PropertiesDiscoveryPage titre="Biens à louer" />));
  await screen.findByText(/^12 biens trouvés$/);
  await userEvent.click(basculeMobile()!);
  await waitFor(() => expect(screen.getByTestId('carte')).toBeInTheDocument());
}

describe('TCK-553 — la vue carte occupe l’écran sous lg (M2, AC3)', () => {
  it('la carte est calée sous la `nav` MESURÉE, jusqu’en bas de l’écran', async () => {
    await monteEtPasseEnCarte();
    const vue = document.querySelector('[data-vue-carte]') as HTMLElement;
    expect(vue).not.toBeNull();
    expect(classes(vue)).toEqual(
      expect.arrayContaining(['max-lg:fixed', 'max-lg:inset-x-0', 'max-lg:bottom-0']),
    );
    // Sous la `nav` (z-50) et la pastille flottante (z-40) : jsdom ne peint rien, c'est donc la
    // classe qui se garde. Un `z-[60]` poserait la carte PAR-DESSUS la `nav` et la pastille.
    expect(classes(vue)).toContain('max-lg:z-0');
    await waitFor(() => expect(vue.style.getPropertyValue('--haut-de-la-carte')).toBe(`${BAS_DE_LA_NAV}px`));
    expect(propsDeLaCarte.at(-1)).toMatchObject({ pleinEcranSousLg: true });
  });

  /**
   * TCK-3416 (P288.02) — police par défaut de 20 px, 1180 de large : `lg` (`64rem`) ne commence qu'à 1280 px, le CSS met la
   * carte en plein écran. Mesuré en pixels, le seuil ôtait la pastille : ni « Liste » ni « Filtres », et la carte se calait
   * sur la hauteur de repli de la `nav`.
   */
  it('police agrandie : la pastille ramène à la liste, et la carte se cale sous la `nav` mesurée', async () => {
    simulerLaFenetre(1180, { police: 20 });
    await monteEtPasseEnCarte();
    const vue = document.querySelector('[data-vue-carte]') as HTMLElement;
    await waitFor(() => expect(vue.style.getPropertyValue('--haut-de-la-carte')).toBe(`${BAS_DE_LA_NAV}px`));
    const pastille = screen.getByRole('group', { name: 'Outils de recherche' });
    expect(within(pastille).getByRole('button', { name: /filtres/i })).toBeInTheDocument();
    await userEvent.click(within(pastille).getByRole('button', { name: /^liste$/i }));
    await waitFor(() => expect(document.querySelector('[data-vue-carte]')).toBeNull());
  });

  it('ni pied de page, ni titre, ni rangée d’outils sous lg : rien ne fait défiler la page derrière la carte', async () => {
    await monteEtPasseEnCarte();
    expect(classes(screen.getByTestId('pied').parentElement!)).toContain('max-lg:hidden');
    // Le titre sort de l'ÉCRAN, pas de l'arbre d'accessibilité : la page garde son `<h1>`.
    const titre = screen.getByRole('heading', { level: 1, name: 'Biens à louer' });
    expect(classes(titre)).toContain('max-lg:sr-only');
    expect(classes(titre)).not.toContain('max-lg:hidden');
    expect(classes(document.querySelector('[data-rangee-outils]')!)).toContain('max-lg:hidden');
  });

  it('en vue liste, rien de tout cela n’est masqué', async () => {
    render(withIntl(<PropertiesDiscoveryPage titre="Biens à louer" />));
    await screen.findByText(/^12 biens trouvés$/);
    expect(classes(screen.getByTestId('pied').parentElement!)).not.toContain('max-lg:hidden');
    expect(classes(screen.getByRole('heading', { level: 1 }))).not.toContain('max-lg:hidden');
    expect(classes(screen.getByRole('heading', { level: 1 }))).not.toContain('max-lg:sr-only');
    expect(document.querySelector('[data-vue-carte]')).toBeNull();
  });
});

describe('TCK-553 — en vue carte, le compte est celui de la carte (M3, AC4)', () => {
  it('« 12 biens trouvés » — le compte de la LISTE — n’est plus affiché au-dessus de la carte', async () => {
    await monteEtPasseEnCarte();
    expect(screen.queryByText(/biens? trouvés?/)).toBeNull();
  });
});

describe('TCK-553 — le retour à la liste passe par la pastille flottante (AC5)', () => {
  it('en vue carte sous lg, la pastille Filtres / Liste est là sans avoir défilé', async () => {
    await monteEtPasseEnCarte();
    const pastille = screen.getByRole('group', { name: /outils de recherche/i });
    expect(within(pastille).getByRole('button', { name: /liste/i })).toBeInTheDocument();
    expect(within(pastille).getByRole('button', { name: /filtres/i })).toBeInTheDocument();
  });

  it('la pastille ramène la liste À LA POSITION de défilement quittée', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    render(withIntl(<PropertiesDiscoveryPage titre="Biens à louer" />));
    await screen.findByText(/^12 biens trouvés$/);

    // Le visiteur a défilé la liste avant de passer en carte.
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(1234);
    await userEvent.click(basculeMobile()!);
    await waitFor(() => expect(screen.getByTestId('carte')).toBeInTheDocument());

    scrollTo.mockClear();
    const pastille = screen.getByRole('group', { name: /outils de recherche/i });
    await userEvent.click(within(pastille).getByRole('button', { name: /liste/i }));

    await waitFor(() => expect(screen.queryByTestId('carte')).toBeNull());
    expect(scrollTo).toHaveBeenCalledWith(0, 1234);
  });

  /**
   * TCK-551, tour 4 — sous le verrou du menu mobile (`body` en `position: fixed`), `scrollY` vaut
   * 0 : la position quittée se lit par `positionVerticale()`, comme `useScrollRestoration`.
   */
  it('verrou de défilement posé, la position quittée est celle que le verrou a mise de côté, pas le 0 de `scrollY`', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    render(withIntl(<PropertiesDiscoveryPage titre="Biens à louer" />));
    await screen.findByText(/^12 biens trouvés$/);

    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(0);
    document.body.setAttribute('data-verrou-defilement-y', '1234');
    try {
      await userEvent.click(basculeMobile()!);
      await waitFor(() => expect(screen.getByTestId('carte')).toBeInTheDocument());
    } finally {
      document.body.removeAttribute('data-verrou-defilement-y');
    }

    scrollTo.mockClear();
    const pastille = screen.getByRole('group', { name: /outils de recherche/i });
    await userEvent.click(within(pastille).getByRole('button', { name: /liste/i }));

    await waitFor(() => expect(screen.queryByTestId('carte')).toBeNull());
    expect(scrollTo).toHaveBeenCalledWith(0, 1234);
  });

  it('filtres CHANGÉS depuis la carte : le retour ramène en tête des NOUVEAUX résultats, pas à l’ancienne position', async () => {
    // Refus du tour 1 (D1) : sous lg, la pastille Filtres est le seul accès aux filtres en vue
    // carte. Restaurer 1 800 px d'une liste qui n'est plus la même posait le visiteur au 13ᵉ
    // résultat d'une liste jamais vue — ou, sur 3 résultats, en plein pied de page.
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const versLaRangee = vi.fn();
    Element.prototype.scrollIntoView = versLaRangee;
    const { rerender } = render(withIntl(<PropertiesDiscoveryPage titre="Biens à louer" />));
    await screen.findByText(/^12 biens trouvés$/);

    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(1800);
    await userEvent.click(basculeMobile()!);
    await waitFor(() => expect(screen.getByTestId('carte')).toBeInTheDocument());

    // Le visiteur filtre depuis la carte : l'URL change (`useSearch` la relit).
    parametres = new URLSearchParams('contract_type=rent&type=villa&page=1');
    rerender(withIntl(<PropertiesDiscoveryPage titre="Villas à louer" />));
    await waitFor(() => expect(mockApiFetch.mock.calls.some((c) => String(c[0]).includes('villa'))).toBe(true));

    scrollTo.mockClear();
    versLaRangee.mockClear();
    const pastille = screen.getByRole('group', { name: /outils de recherche/i });
    await userEvent.click(within(pastille).getByRole('button', { name: /liste/i }));

    await waitFor(() => expect(screen.queryByTestId('carte')).toBeNull());
    expect(scrollTo).not.toHaveBeenCalledWith(0, 1800);
    // En tête des résultats : la rangée d'outils, sous la `nav` — ce que faisait la base.
    expect(versLaRangee).toHaveBeenCalledTimes(1);
    expect(versLaRangee.mock.contexts[0]).toBe(document.querySelector('[data-rangee-outils]'));
  });

  it('à partir de lg, la pastille n’apparaît pas en vue carte : le bureau garde ses onglets', async () => {
    simulerLaFenetre(1280);
    render(withIntl(<PropertiesDiscoveryPage />));
    await screen.findByText(/^12 biens trouvés$/);
    await userEvent.click(screen.getByRole('tab', { name: /carte/i }));
    await waitFor(() => expect(screen.getByTestId('carte')).toBeInTheDocument());
    expect(screen.queryByRole('group', { name: /outils de recherche/i })).toBeNull();
  });
});
