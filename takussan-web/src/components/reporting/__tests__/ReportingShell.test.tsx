import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { simulerLaFenetre } from '@/test/fenetre-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { CohortRow, FunnelRow, MonthReport, RevenueRow } from '@/types/super-admin';

import { ReportingShell } from '../ReportingShell';

/**
 * TCK-3047 — **Rapports** : le rapport du mois en tête, quatre onglets renommés, le revenu ventilé, la fidélité et le
 * parcours corrigés. Remplace l'ancien `ReportingShell.test.tsx` (mécanique d'onglets, panneaux doublés), et absorbe
 * `RevenueChart.test.tsx` et `EtatsVides.test.tsx` (ADR-0140) : les panneaux sont montés pour de vrai, réseau doublé.
 */
vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/reports' };
});

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };

const MAINTENANT = new Date();
const MOIS = `${MAINTENANT.getUTCFullYear()}-${String(MAINTENANT.getUTCMonth() + 1).padStart(2, '0')}`;

function cote(partiel: Partial<MonthReport> = {}): MonthReport {
  const base = {
    period: MOIS,
    days: 23,
    partial: true,
    // Le total N'EST PAS la somme des parts : le front doit afficher celui de l'API, jamais additionner.
    revenue: { total: '7288094.00', commissions: '6501007.00', subscriptions: '100000.00', credits_sold: null },
    collected: '216700233.00',
    agencies: { total: 7, verified: 2, trialing: 1 },
    properties_published: 147,
    users: 1204,
  };
  return {
    ...base,
    previous: {
      ...base,
      period: '2026-10',
      revenue: { total: '6000000.00', commissions: '6000000.00', subscriptions: '0.00', credits_sold: null },
      collected: '200000000.00',
      properties_published: 135,
      users: 1141,
    },
    generated_at: MAINTENANT.toISOString(),
    ...partiel,
  };
}

function ligneDeRevenu(bucket: string, partiel: Partial<RevenueRow> = {}): RevenueRow {
  return {
    bucket,
    starts_at: `${bucket}-01T00:00:00+00:00`,
    ends_at: `${bucket}-28T23:59:59+00:00`,
    days: 30,
    partial: false,
    count: 0,
    mrr: 0,
    arr: 0,
    active_subscriptions: 0,
    commissions: '5000000.00',
    collected: '150000000.00',
    subscriptions: '0.00',
    credits_sold: null,
    revenue: '5000000.00',
    ...partiel,
  };
}

const enveloppe = <T,>(rows: T[], totals: Record<string, unknown> = {}) => ({
  data: { rows, totals, period: { range: '12m', granularity: 'month' }, generated_at: MAINTENANT.toISOString() },
});

const api = doublerLApi();

beforeEach(() => {
  api.sur('GET', '/api/admin/reports/month', { data: cote() });
  api.sur('GET', '/api/admin/reports/revenue', enveloppe([
    ligneDeRevenu('2026-10'),
    ligneDeRevenu('2026-11', { days: 23, partial: true, subscriptions: '100000.00', commissions: '6501007.00', revenue: '7288094.00' }),
  ]));
  api.sur('GET', '/api/admin/reports/growth', enveloppe([
    { bucket: '2026-10', starts_at: '', ends_at: '', days: 31, partial: false, count: 40 },
    { bucket: '2026-11', starts_at: '', ends_at: '', days: 23, partial: true, count: 63 },
  ], { total: 103 }));
});

afterEach(() => navigationDeTest.reinitialiser(''));

function monter(gestes: PlatformAbilities = SUPER, initialTab?: string) {
  return rendre(
    <ToastProvider>
      <ReportingShell initialTab={initialTab} />
    </ToastProvider>,
    { gestes, url: initialTab ? `tab=${initialTab}` : '' },
  );
}

describe('Rapports — le rapport du mois (TCK-3047)', () => {
  /** AC4 — le niveau Lecture lit le revenu ventilé à l'ouverture, sans un clic, et aucun chiffre ne mène ailleurs. */
  it.each([['viewer', VIEWER], ['support', SUPPORT]] as const)('%s : le bandeau sans clic, aucun lien vers une page fermée', async (_n, gestes) => {
    monter(gestes);

    const bandeau = await screen.findByTestId('bandeau-du-mois');
    expect(within(bandeau).getByText('Revenu de la plateforme')).toBeInTheDocument();
    for (const part of ['Commissions sur les flux', 'Abonnements', 'Crédits vendus']) {
      expect(within(bandeau).getByText(part)).toBeInTheDocument();
    }
    await api.auRepos();
    const liens = Array.from(document.querySelectorAll('a[href]')).map((a) => a.getAttribute('href') ?? '');
    expect(liens.filter((h) => /\/super-admin\/(payouts|plans|payments)\b/.test(h))).toEqual([]);
    expect(within(bandeau).queryAllByRole('link')).toEqual([]);
    // La pastille du niveau pour Lecture et Support.
    expect(document.querySelector(`[data-niveau="${gestes.level}"]`)).not.toBeNull();
  });

  /** Le revenu est celui de l'API : son total n'est pas la somme des parts doublées, et il est affiché tel quel. */
  it('affiche le total de l’API, jamais une somme faite au front ; les crédits « pas encore en vente »', async () => {
    monter();

    const bandeau = await screen.findByTestId('bandeau-du-mois');
    expect(within(bandeau).getAllByText(/7\s288\s094/).length).toBeGreaterThan(0);
    expect(within(bandeau).queryByText(/6\s601\s007/)).toBeNull();
    expect(within(bandeau).getByText('pas encore en vente')).toBeInTheDocument();
    expect(within(bandeau).queryByText(/^0\sF/)).toBeNull();
    expect(within(bandeau).getAllByText('2 vérifiées · 1 en essai').length).toBeGreaterThan(0);
  });

  // P338.04 (TCK-3930) — la comparaison et « Exporter » sont `max-md:hidden` : sous 48 rem, la ligne du téléphone.
  it.each([
    [700, 16, true],
    [800, 20, true],
    [1000, 24, true],
    [768, 16, false],
    [1152, 24, false],
  ])('%i px, police %i : forme du téléphone = %s', async (largeur, police, telephone) => {
    onTestFinished(simulerLaFenetre(largeur, { police }));
    monter();
    await screen.findByTestId('bandeau-du-mois');
    expect(screen.queryAllByTestId('rapports-ligne-du-mois')).toHaveLength(telephone ? 1 : 0);
    expect(screen.queryAllByRole('switch')).toHaveLength(telephone ? 0 : 1);
  });

  it('« Comparer à » montre le mois précédent sous chaque bloc', async () => {
    const user = userEvent.setup();
    monter();
    const bandeau = await screen.findByTestId('bandeau-du-mois');
    expect(within(bandeau).queryByText(/^oct\. 2026 :/)).toBeNull();

    await user.click(screen.getByRole('switch'));

    expect(within(bandeau).getAllByText(/^oct\. 2026 :/).length).toBeGreaterThan(0);
  });
});

describe('Rapports — les onglets', () => {
  it('quatre onglets renommés, Revenu ouvert par défaut, un seul panneau monté (une requête)', async () => {
    monter();

    const onglets = screen.getAllByRole('tab');
    expect(onglets.map((o) => o.textContent)).toEqual(['Revenu', 'Croissance', 'Fidélité des agences', 'Parcours de location']);
    expect(onglets[0]).toHaveAttribute('aria-selected', 'true');
    await api.auRepos();
    expect(api.appels('/api/admin/reports/revenue')).toHaveLength(1);
    expect(api.appels('/api/admin/reports/growth')).toHaveLength(0);
  });

  /** AC7 — `?tab=revenue` rouvert recharge Revenu ; un autre onglet s'écrit dans l'adresse, le défaut en sort. */
  it('?tab= : rouvert fidèlement, écrit au changement, le défaut hors de l’adresse', async () => {
    const user = userEvent.setup();
    api.sur('GET', '/api/admin/reports/funnel', enveloppe([{ stage: 'listings_published', count: 0 }]));
    monter(SUPER, 'growth');
    expect(screen.getByRole('tab', { name: 'Croissance' })).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByRole('tab', { name: 'Revenu' }));
    expect(navigationDeTest.requete()).toBe('');
    await user.click(screen.getByRole('tab', { name: 'Parcours de location' }));
    expect(navigationDeTest.requete()).toBe('tab=funnel');
  });

  it('?tab=revenue (le lien de l’accueil) ouvre Revenu ; une valeur inconnue est ignorée', () => {
    const { unmount } = monter(SUPER, 'revenue');
    expect(screen.getByRole('tab', { name: 'Revenu' })).toHaveAttribute('aria-selected', 'true');
    unmount();
    monter(SUPER, 'inconnu');
    expect(screen.getByRole('tab', { name: 'Revenu' })).toHaveAttribute('aria-selected', 'true');
  });

  /** AC5 — aucun mois brut à l'écran de Revenu et de Croissance ; plus de « Reporting », « funnel », « Lecture seule ». */
  it('mois en clair sur Revenu et Croissance, et les anciens libellés absents', async () => {
    const user = userEvent.setup();
    monter();
    await screen.findByTestId('revenu-empile');
    const texte = () => document.body.textContent ?? '';
    const nomsAccessibles = () => Array.from(document.querySelectorAll('[aria-label]')).map((e) => e.getAttribute('aria-label')).join(' ');

    expect(texte()).not.toMatch(/\b20\d\d-\d\d\b/);
    expect(nomsAccessibles()).not.toMatch(/\b20\d\d-\d\d\b/);
    expect(screen.getByText('nov. 2026 · 23 j')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Croissance' }));
    await screen.findByText('Total :');
    expect(texte()).not.toMatch(/\b20\d\d-\d\d\b/);
    expect(nomsAccessibles()).not.toMatch(/\b20\d\d-\d\d\b/);
    for (const ancien of [/Lecture seule super-admin/, /Reporting/, /funnel/i, /Exporter CSV/]) expect(texte()).not.toMatch(ancien);
  });

  it('Revenu : la table ventilée, le revenu de l’API par mois et la variation sur le mois d’avant', async () => {
    monter();
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('columnheader').map((c) => c.textContent)).toEqual([
      'Mois', 'Commissions', 'Abonnements', 'Crédits vendus', 'Revenu', 'Sur le mois précédent',
    ]);
    const [, novembre] = within(table).getAllByRole('row');
    expect(within(novembre).getByText(/7\s288\s094/)).toBeInTheDocument();
    expect(within(novembre).getByText('+46 %')).toBeInTheDocument();
    expect(within(novembre).getByText('pas encore en vente')).toBeInTheDocument();
  });

  /** TCK-3246 (P268.09) — le revenu d'une autre devise se dit à la suite, jamais dans le total de la plateforme. */
  it('une commission en euros : à part dans le bandeau comme dans la table', async () => {
    const autres = [{ currency: 'EUR', collected: '1000.00', commissions: '80.00' }];
    api.sur('GET', '/api/admin/reports/month', { data: cote({ other_currencies: autres }) });
    api.sur('GET', '/api/admin/reports/revenue', enveloppe([ligneDeRevenu('2026-10'), ligneDeRevenu('2026-11', { commissions: '6501007.00', revenue: '7288094.00', other_currencies: autres })]));
    monter();
    const bandeau = await screen.findByTestId('bandeau-du-mois');
    expect(within(bandeau).getByText(/^7\s288\s094\sF \+ 80,00\s€$/)).toBeInTheDocument();
    expect(within(bandeau).getAllByText(/^216\s700\s233\sF \+ 1\s000,00\s€$/).length).toBeGreaterThan(0);
    const [, novembre, octobre] = within(await screen.findByRole('table')).getAllByRole('row');
    expect(within(novembre).getByText(/^6\s501\s007\sF \+ 80,00\s€$/)).toBeInTheDocument();
    expect(octobre.textContent).not.toContain('€');
  });

  /** L'export, dans l'en-tête, porte la fenêtre de l'onglet actif — une plage libre comprise (TCK-361). */
  it('« Exporter » porte la fenêtre affichée de l’onglet actif', async () => {
    const user = userEvent.setup();
    api.sur('GET', '/api/admin/reports/revenue/export', { data: { export_id: 1, status: 'queued' } });
    monter();
    await screen.findByTestId('revenu-empile');

    await user.click(screen.getByRole('button', { name: 'Exporter' }));

    await waitFor(() => expect(api.appels('/api/admin/reports/revenue/export')).toHaveLength(1));
    const requete = api.appels('/api/admin/reports/revenue/export')[0].requete;
    expect(requete.get('period')).toBe('12m');
    expect(requete.get('granularity')).toBe('month');
  });
});

describe('Rapports — Fidélité des agences (AC6)', () => {
  const vides: CohortRow[] = Array.from({ length: 12 }, (_, i) => ({
    cohort: `2025-${String(i + 1).padStart(2, '0')}`,
    cohort_size: 0,
    cells: [{ month: 0, active: 0, rate: null }],
  }));

  it('douze cohortes de taille 0 → l’état vide, pas de grille', async () => {
    api.sur('GET', '/api/admin/reports/cohorts', enveloppe(vides));
    monter(SUPER, 'cohorts');

    expect(await screen.findByText('Aucune agence inscrite sur les 12 derniers mois.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('une lecture en 500 → « momentanément indisponible », pas l’état vide', async () => {
    api.refuser('GET', '/api/admin/reports/cohorts', 500, { message: 'boom' });
    monter(SUPER, 'cohorts');

    expect(await screen.findByTestId('lecture-indisponible')).toHaveTextContent(/[Mm]omentanément indisponible/);
    expect(screen.queryByText('Aucune agence inscrite sur les 12 derniers mois.')).toBeNull();
  });

  it('des cohortes peuplées → la grille, mois en clair, taux au dixième dans le nom accessible', async () => {
    api.sur('GET', '/api/admin/reports/cohorts', enveloppe([
      { cohort: '2026-04', cohort_size: 4, cells: [{ month: 0, active: 3, rate: 0.75 }] },
    ]));
    monter(SUPER, 'cohorts');

    const table = await screen.findByRole('table');
    expect(within(table).getByText('avr. 2026')).toBeInTheDocument();
    expect(within(table).getByLabelText('M0 : 75.0 % encore actives')).toHaveTextContent('75%');
  });
});

describe('Rapports — Parcours de location', () => {
  const parcours = (counts: number[], taux: (number | null)[], conversion: number | null): ReturnType<typeof enveloppe<FunnelRow>> =>
    enveloppe(
      ['listings_published', 'bookings_requested', 'bookings_confirmed', 'leases_signed'].map((stage, i) => ({
        stage, count: counts[i], rate_from_previous: taux[i],
      })),
      { conversion_rate: conversion },
    );

  it('emboîté : barres relatives à la première étape, pourcentage d’étape à étape, la phrase du bail', async () => {
    api.sur('GET', '/api/admin/reports/funnel', parcours([23, 18, 10, 4], [null, 0.7826, 0.5556, 0.4], 0.1739));
    monter(SUPER, 'funnel');

    expect(await screen.findByText('17 % des annonces publiées mènent à un bail')).toBeInTheDocument();
    expect(screen.getByText('point de départ')).toBeInTheDocument();
    expect(screen.getByText('78 % de l’étape d’avant')).toBeInTheDocument();
    expect(screen.getByText('Avec une demande')).toBeInTheDocument();
    expect(screen.getByText('4').getAttribute('style')).toContain(`width: ${(4 / 23) * 100}%`);
  });

  it('vide quand aucune annonce n’est publiée sur la période', async () => {
    api.sur('GET', '/api/admin/reports/funnel', parcours([0, 0, 0, 0], [null, null, null, null], null));
    monter(SUPER, 'funnel');

    expect(await screen.findByTestId('funnel-empty')).toHaveTextContent('Aucune annonce publiée sur les 30 derniers jours.');
  });
});
