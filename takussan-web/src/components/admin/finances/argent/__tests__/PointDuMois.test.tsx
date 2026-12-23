/**
 * Le point du mois d'« Argent » (`PointDuMois.tsx`) face à une API en erreur : une panne n'est ni un mois
 * vide, ni un chargement sans fin (P258.05, TCK-3138). La page est rendue entière ; le réseau est l'API simulée.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminFinancesClient } from '@/app/(dashboard)/app/agency/finances/AdminFinancesClient';
import { ApiError } from '@/lib/api';
import type { FinanceSummary } from '@/lib/queries/agency-reporting';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

const ecran = vi.hoisted(() => ({ telephone: false }));

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/hooks/useMatchesMedia', () => ({ useMatchesMedia: () => ecran.telephone }));

const HISTORIQUE = '/api/payments/history';
const SYNTHESE = '/api/agencies/1/finance/summary';
const PANNE = { message: 'Server Error' };
const PAGE_VIDE = { data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } };

const RIEN = { amount: 0, count: 0 };
const POINT: FinanceSummary = {
  period: '2026-11',
  as_of: '2026-11-11',
  currency: 'XOF',
  collected: { amount: 500_000, count: 2, previous_amount: 0 },
  overdue: { amount: 250_000, count: 1, leases_count: 1, never_reminded_count: 1, by_age: { under_8: RIEN, from_8_to_30: RIEN, over_30: { amount: 250_000, count: 1 } } },
  deposits_held: 0,
  payouts_awaiting_approval: { amount: 100_000, count: 1, landlords_count: 1 },
  payouts_pending: RIEN,
  payouts_open: { amount: 100_000, count: 1, landlords_count: 1 },
  invoices_draft: RIEN,
};

const api = doublerLApi();
api.parDefaut(PAGE_VIDE);

function monter() {
  return rendre(<AdminFinancesClient canViewFinances canEmitFinances agencyId={1} />, { url: 'period=2026-11' });
}

/** Le bloc d'erreur qui porte ce texte et sa reprise. */
async function blocEnPanne(texte: string): Promise<HTMLElement> {
  const blocs = (await screen.findAllByRole('alert')).filter((b) => within(b).queryByText(texte) && within(b).queryByRole('button', { name: 'Réessayer' }));
  expect(blocs, `un bloc « ${texte} » avec « Réessayer »`).toHaveLength(1);
  return blocs[0]!;
}

beforeEach(() => {
  ecran.telephone = false;
  api.sur('GET', '/api/me/capabilities', { data: { agency_id: 1, capabilities: ['payouts.approve', 'payouts.create'] } });
});

describe.each([
  ['au bureau', false],
  ['au téléphone', true],
])('API en panne, %s (P258.05)', (_nom, telephone) => {
  beforeEach(() => {
    ecran.telephone = telephone;
  });

  it('« Derniers encaissements » dit l’erreur, jamais « Aucun encaissement ce mois-ci »', async () => {
    api.sur('GET', SYNTHESE, { data: POINT });
    api.refuser('GET', HISTORIQUE, 500, PANNE);
    monter();

    await blocEnPanne('Les encaissements n’ont pas pu être chargés.');
    expect(screen.queryByText('Aucun encaissement ce mois-ci.')).not.toBeInTheDocument();
  });

  it('la synthèse en panne dit l’erreur à la place des tuiles, sans squelette sans fin ; « Réessayer » la relit', async () => {
    let enPanne = true;
    api.sur('GET', SYNTHESE, () => {
      if (enPanne) throw new ApiError(500, PANNE);
      return { data: POINT };
    });
    const { container } = monter();

    const bloc = await blocEnPanne('Impossible de charger le point du mois.');
    await api.auRepos();
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(0);

    enPanne = false;
    await userEvent.setup().click(within(bloc).getByRole('button', { name: 'Réessayer' }));
    expect((await screen.findAllByText(/^500\s?000\s?F$|^500\s?k/i)).length).toBeGreaterThan(0);
    expect(screen.queryByText('Impossible de charger le point du mois.')).not.toBeInTheDocument();
  });

  it('un refus (403) de la synthèse garde sa phrase, sans « Réessayer »', async () => {
    api.refuser('GET', SYNTHESE, 403, { message: 'Forbidden' });
    monter();

    expect(await screen.findByText('Le point du mois n’est pas ouvert à votre profil.')).toBeInTheDocument();
    await api.auRepos();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
  });
});

describe('les cartes « À faire » du bureau, API en panne (P258.05)', () => {
  it('la carte des impayés les plus anciens reste, avec son erreur et « Réessayer »', async () => {
    api.sur('GET', SYNTHESE, { data: POINT });
    api.sur('GET', HISTORIQUE, (appel) => {
      if (appel.requete.has('filter[days_late_min]')) throw new ApiError(500, PANNE);
      return PAGE_VIDE;
    });
    monter();

    const carte = (await screen.findByText('À faire · impayés les plus anciens')).closest<HTMLElement>('[data-slot="card"]')!;
    expect(within(carte).getByRole('alert')).toBeInTheDocument();
    api.oublierLesAppels();
    await userEvent.setup().click(within(carte).getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(api.appels(HISTORIQUE).filter((a) => a.requete.has('filter[days_late_min]'))).toHaveLength(1));
  });

  it('la carte des reversements à approuver reste, avec son erreur et « Réessayer »', async () => {
    api.sur('GET', SYNTHESE, { data: POINT });
    api.refuser('GET', '/api/payouts', 500, PANNE);
    monter();

    const carte = (await screen.findByText('À faire · reversements à approuver')).closest<HTMLElement>('[data-slot="card"]')!;
    expect(within(carte).getByRole('alert')).toBeInTheDocument();
    expect(within(carte).getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });

  it('aucun impayé : la carte des plus anciens reste absente', async () => {
    api.sur('GET', SYNTHESE, { data: POINT });
    monter();

    expect((await screen.findAllByText('Aucun encaissement ce mois-ci.')).length).toBe(1);
    await api.auRepos();
    expect(screen.queryByText('À faire · impayés les plus anciens')).not.toBeInTheDocument();
  });
});
