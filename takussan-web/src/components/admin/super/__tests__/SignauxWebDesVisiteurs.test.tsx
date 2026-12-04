import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import type { LigneDeSignauxWeb } from '@/lib/queries/super-admin-web-vitals';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { VitesseDuSite } from '../SignauxWebDesVisiteurs';
import { SEUIL_INDICATIF, lignesDeVitesse, verdictDeVitesse } from '../vitesse-du-site';

/**
 * TCK-3079 (audit 13 § 12, décision 1a) — Rapports › Vitesse du site : le verdict en phrase, la table groupée par
 * mesure (téléphone d'abord), les cases indicatives sous 50 mesures, l'erreur distincte du vide, les trois niveaux,
 * le téléphone en cartes. Absorbe les tests de TCK-3025 (p75 et note, ordre du parcours, 7 / 28 jours, « — »).
 */
vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/web-vitals' };
});

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: [...VIEWER.abilities, 'platform.users.view', 'platform.users.support', 'platform.moderation.view'],
};
const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };

function ligne(surcharges: Partial<LigneDeSignauxWeb>): LigneDeSignauxWeb {
  return {
    template: 'property',
    metric: 'LCP',
    device: 'mobile',
    p75_7d: 3100,
    rating_7d: 'needs-improvement',
    samples_7d: 120,
    p75_28d: 2400,
    rating_28d: 'good',
    samples_28d: 480,
    ...surcharges,
  };
}

/** Le jeu de la maquette `console-f13-vitesse` a : Page de lieu lente sur 318 mesures, Guide lent sur 2. */
const MAQUETTE: LigneDeSignauxWeb[] = [
  ligne({ template: 'home', p75_28d: 1800, samples_28d: 2100 }),
  ligne({ template: 'home', device: 'desktop', p75_28d: 1200, samples_28d: 900 }),
  ligne({ template: 'place', p75_28d: 5500, rating_28d: 'poor', samples_28d: 318 }),
  ligne({ template: 'place', device: 'desktop', p75_28d: 1900, samples_28d: 140 }),
  ligne({ template: 'guide', p75_28d: 4900, rating_28d: 'poor', samples_28d: 2 }),
  ligne({ template: 'guide', metric: 'INP', p75_28d: 990, rating_28d: 'poor', samples_28d: 2 }),
  ligne({ template: 'guide', metric: 'CLS', device: 'desktop', p75_28d: 0.03, rating_28d: 'good', samples_28d: 60 }),
];

const api = doublerLApi();

function servir(rows: LigneDeSignauxWeb[]) {
  api.sur('GET', '/api/admin/web-vitals', { data: { windows: [7, 28], rows } });
}

function rendreLaPage(gestes: PlatformAbilities = SUPER) {
  return rendre(<VitesseDuSite />, { gestes });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Vitesse du site — le verdict (fonction pure)', () => {
  it('AC1 — le jeu de la maquette : Page de lieu (solide) et Guide (indicatif) au téléphone, rien au bureau', () => {
    const verdict = verdictDeVitesse(lignesDeVitesse(MAQUETTE, 28));
    expect(verdict.mobile).toEqual([
      { template: 'place', metrique: 'LCP', valeur: 5500, indicative: false },
      { template: 'guide', metrique: 'LCP', valeur: 4900, indicative: true },
    ]);
    expect(verdict.desktop).toEqual([]);
  });

  it('cite le LCP d’abord, mais préfère une case lente solide à une case lente indicative', () => {
    const rows = [
      ligne({ template: 'list', p75_28d: 4800, rating_28d: 'poor', samples_28d: 3 }),
      ligne({ template: 'list', metric: 'INP', p75_28d: 640, rating_28d: 'poor', samples_28d: 300 }),
      ligne({ template: 'index', metric: 'CLS', p75_28d: 0.4, rating_28d: 'poor', samples_28d: 90 }),
    ];
    expect(verdictDeVitesse(lignesDeVitesse(rows, 28)).mobile).toEqual([
      { template: 'list', metrique: 'INP', valeur: 640, indicative: false },
      { template: 'index', metrique: 'CLS', valeur: 0.4, indicative: false },
    ]);
  });

  it(`AC2 — le seuil : ${SEUIL_INDICATIF - 1} mesures est indicatif, ${SEUIL_INDICATIF} ne l’est pas`, () => {
    expect(SEUIL_INDICATIF).toBe(50);
    const [l] = lignesDeVitesse(
      [ligne({ samples_28d: 49 }), ligne({ device: 'desktop', samples_28d: 50 })],
      28,
    );
    expect(l.cases['LCP:mobile']?.indicative).toBe(true);
    expect(l.cases['LCP:desktop']?.indicative).toBe(false);
  });
});

describe('Vitesse du site — la page', () => {
  it('AC1 — le verdict en phrase, avant la table', async () => {
    servir(MAQUETTE);
    rendreLaPage();

    const verdict = await screen.findByTestId('verdict-de-vitesse');
    expect(verdict).toHaveTextContent(
      'Au téléphone, 2 types de pages sont lents : Page de lieu (5,5 s), Guide (4,9 s, indicatif). Au bureau, tout est bon.',
    );
    expect(verdict).toHaveTextContent('Sur les 28 derniers jours · 3 460 pages vues mesurées');
    // Le verdict précède toute valeur (AC6, ordre du document).
    const table = screen.getByRole('table');
    expect(verdict.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('sans case lente : « Tout est bon, au téléphone comme au bureau. »', async () => {
    servir([ligne({})]);
    rendreLaPage();
    expect(await screen.findByTestId('verdict-de-vitesse')).toHaveTextContent('Tout est bon, au téléphone comme au bureau.');
  });

  it('AC2 — une case à 49 mesures porte ⁱ et le dit ; à 50, non', async () => {
    servir([ligne({ samples_28d: 49 }), ligne({ device: 'desktop', samples_28d: 50 })]);
    rendreLaPage();

    const indicative = await screen.findByTestId('p75-property-LCP-mobile');
    expect(indicative).toHaveAttribute('data-indicative', 'true');
    expect(indicative.querySelector('sup')).toHaveTextContent('i');
    expect(indicative).toHaveTextContent('49 mesures · indicatif : moins de 50');
    const solide = screen.getByTestId('p75-property-LCP-desktop');
    expect(solide).not.toHaveAttribute('data-indicative');
    expect(solide.querySelector('sup')).toBeNull();
    expect(solide).toHaveTextContent('50 mesures');
  });

  it('AC3 — en-têtes groupés par mesure, téléphone d’abord ; « Type de page » dans l’ordre du parcours', async () => {
    servir([
      ligne({}),
      ligne({ metric: 'CLS', device: 'desktop', p75_28d: 0.04, rating_28d: 'good' }),
      ligne({ template: 'home', metric: 'INP', p75_28d: 320, rating_28d: 'needs-improvement', samples_28d: 1 }),
      ligne({ template: 'zzz-neuf', p75_28d: 990 }),
    ]);
    rendreLaPage();
    await screen.findByTestId('p75-property-LCP-mobile');

    expect(screen.getByRole('columnheader', { name: 'Type de page' })).toBeInTheDocument();
    expect(screen.getByTestId('en-tete-LCP')).toHaveTextContent('Affichage du contenu principal');
    expect(screen.getByTestId('en-tete-INP')).toHaveTextContent('Réactivité');
    expect(screen.getByTestId('en-tete-CLS')).toHaveTextContent('Stabilité de la mise en page');
    const colonnes = [...document.querySelectorAll('th[data-colonne]')];
    expect(colonnes.map((c) => c.getAttribute('data-colonne'))).toEqual([
      'LCP-mobile', 'LCP-desktop', 'INP-mobile', 'INP-desktop', 'CLS-mobile', 'CLS-desktop',
    ]);
    expect(colonnes.map((c) => c.textContent)).toEqual(['Téléphone', 'Bureau', 'Téléphone', 'Bureau', 'Téléphone', 'Bureau']);

    // L'ordre du parcours, pas celui de l'API ; un gabarit inconnu suit sous sa valeur brute.
    const lignes = screen.getAllByRole('row').slice(2);
    expect(lignes.map((l) => within(l).getByRole('rowheader').textContent)).toEqual(['Accueil', "Fiche d'un bien", 'zzz-neuf']);
    // Valeurs formatées, note, et « — » sans mesure.
    expect(screen.getByTestId('p75-property-LCP-mobile')).toHaveTextContent('2,4 s');
    expect(screen.getByTestId('p75-property-CLS-desktop')).toHaveTextContent('0,04');
    expect(screen.getByTestId('p75-zzz-neuf-LCP-mobile')).toHaveTextContent('990 ms');
    expect(within(screen.getByTestId('p75-home-INP-mobile')).getByText('À améliorer')).toBeInTheDocument();
    expect(screen.getByTestId('p75-home-INP-mobile')).toHaveTextContent('1 mesure');
    expect(screen.getByTestId('p75-home-LCP-mobile-vide')).toHaveTextContent('—');
  });

  it('bascule sur 7 jours, et dit « — » quand la fenêtre n’a aucune mesure', async () => {
    servir([ligne({}), ligne({ metric: 'INP', p75_7d: null, rating_7d: null, samples_7d: 0, p75_28d: 150 })]);
    rendreLaPage();
    await screen.findByTestId('p75-property-LCP-mobile');
    expect(screen.getByRole('button', { name: '28 jours' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(screen.getByRole('button', { name: '7 jours' }));

    expect(screen.getByRole('button', { name: '7 jours' })).toHaveAttribute('aria-pressed', 'true');
    const fiche = screen.getByTestId('p75-property-LCP-mobile');
    expect(fiche).toHaveTextContent('3,1 s');
    expect(fiche).toHaveTextContent('À améliorer');
    expect(fiche).toHaveTextContent('120 mesures');
    expect(screen.getByTestId('p75-property-INP-mobile-vide')).toBeInTheDocument();
    expect(screen.getByTestId('verdict-de-vitesse')).toHaveTextContent('Sur les 7 derniers jours');
  });

  it('une fenêtre sans aucune mesure ne dit pas « tout est bon »', async () => {
    servir([ligne({ p75_7d: null, rating_7d: null, samples_7d: 0 })]);
    rendreLaPage();
    await screen.findByTestId('p75-property-LCP-mobile');

    await userEvent.click(screen.getByRole('button', { name: '7 jours' }));

    const verdict = screen.getByTestId('verdict-de-vitesse');
    expect(verdict).toHaveTextContent('Aucune mesure sur les 7 derniers jours.');
    expect(verdict).not.toHaveTextContent('Tout est bon');
  });

  it('AC4 — une lecture en 500 : « Lecture momentanément indisponible » et « Réessayer », jamais l’état vide', async () => {
    api.sur('GET', '/api/admin/web-vitals', { message: 'Server Error' }, 500);
    rendreLaPage();

    expect(await screen.findByText('Lecture momentanément indisponible')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.queryByText('Pas encore de mesures.')).toBeNull();
  });

  it('AC4 — une lecture vide (200) : l’état vide, pas l’erreur', async () => {
    servir([]);
    rendreLaPage();

    expect(await screen.findByText('Pas encore de mesures.')).toBeInTheDocument();
    expect(screen.queryByText('Lecture momentanément indisponible')).toBeNull();
    expect(screen.queryByTestId('verdict-de-vitesse')).toBeNull();
  });

  it.each([
    ['viewer', VIEWER],
    ['support', SUPPORT],
  ])('AC5 — %s : la page entière, sans « Réservé », les deux onglets de Rapports, et sa pastille', async (_, gestes) => {
    servir(MAQUETTE);
    rendreLaPage(gestes);

    expect(await screen.findByTestId('verdict-de-vitesse')).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.queryByText(/Réservé/)).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Rapports' })).toBeInTheDocument();
    const onglets = within(screen.getByTestId('sous-navigation'));
    expect(onglets.getByRole('link', { name: 'Rapports' })).toHaveAttribute('href', '/super-admin/reports');
    expect(onglets.getByRole('link', { name: 'Vitesse du site' })).toHaveAttribute('aria-current', 'page');
  });

  it('AC6 — au téléphone : le verdict d’abord, puis une carte par type de page, téléphone d’abord, bureau dessous', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query === '(width < 48rem)',
          media: query,
          onchange: null,
          addEventListener: () => {},
          removeEventListener: () => {},
          addListener: () => {},
          removeListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList,
    );
    servir(MAQUETTE);
    rendreLaPage();

    const verdict = await screen.findByTestId('verdict-de-vitesse');
    expect(screen.queryByRole('table')).toBeNull();
    const carte = screen.getByTestId('carte-place');
    expect(verdict.compareDocumentPosition(carte) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(carte).getByRole('heading')).toHaveTextContent('Page de lieu · au téléphone');
    expect(within(carte).getByTestId('p75-place-LCP-mobile')).toHaveTextContent('5,5 s');
    // Sans survol au téléphone : le nombre de mesures s'écrit dans la carte.
    expect(within(carte).getByTestId('compte-place-LCP-mobile')).toHaveTextContent('318 mesures');
    expect(screen.getByTestId('compte-guide-LCP-mobile')).toHaveTextContent('2 mesures · indicatif : moins de 50');
    expect(within(carte).getByText('Au bureau : 1,9 s, tout est bon')).toBeInTheDocument();
    expect(within(carte).getByTestId('p75-place-LCP-desktop')).toHaveTextContent('1,9 s');
  });
});
