/**
 * ADR-0148 (P281.02, TCK-3479) — « Nouveau bail » sur un bien déjà loué : le formulaire dit le bail en cours et sa fin
 * quand les dates saisies en partagent un jour, et n'empêche pas le brouillon. L'activation, elle, refuse (API).
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { CreateLeaseForm } from '../CreateLeaseForm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));

const api = doublerLApi();
api.parDefaut({ data: [], meta: { total: 0 } });

const BIEN = { id: 2, title: 'Appartement Ouakam', reference_number: 'TK-2', price: 300_000, currency: 'XOF', user_id: 7, contract_type: 'rent' };
const CLIENT = { id: 21, user_id: null, first_name: 'Awa', last_name: 'Diop', email: null, phone: null };
const plateforme = (value: number) => ({ value, source: 'platform' });

async function monter({ debut, fin, baux, sejours = [], ventes = [], type = 'residential_rent' }: { debut: string; fin: string | null; baux: unknown[]; sejours?: unknown[]; ventes?: unknown[]; type?: string }) {
  api.sur('GET', '/api/bookings/7', {
    data: { id: 7, property_id: 2, customer_id: 21, status: 'confirmed', reference_number: 'BK-7', start_date: debut, end_date: fin, property: { ...BIEN, contract_type: type === 'sale' ? 'sale' : 'rent' }, customer: CLIENT },
  });
  api.sur('GET', '/api/properties', { data: [{ ...BIEN, contract_type: type === 'sale' ? 'sale' : 'rent' }], meta: { total: 1 } });
  api.sur('GET', '/api/customers/21', { data: CLIENT });
  api.sur('GET', '/api/leases/defaults', {
    data: {
      property_id: 2, type, currency: 'XOF', property_price: null, monthly_rent: { value: 300_000, source: 'property' }, sale_price: null,
      monthly_charges: null, deposit_months: null, deposit_amount: null, advance_months: null, agency_fee_months: null, payment_day: plateforme(1),
      late_fee_percent: plateforme(0), late_fee_grace_days: plateforme(0), early_termination_penalty_months: plateforme(3), rent_review_max_pct: plateforme(10),
      open_applications: [], ongoing_leases: baux, confirmed_stays: sejours, active_sales: ventes,
    },
  });
  rendre(<CreateLeaseForm bookingId={7} />);
  await screen.findByLabelText(/^Début/);
  await api.auRepos();
}

const EN_COURS = { id: 40, reference_number: 'LS-40', start_date: '2026-10-01', end_date: '2027-09-30' };
const AVIS = 'Le bail LS-40 occupe déjà ce bien à ces dates, jusqu’au 30 sept. 2027.';

// TCK-3606 (P300.03) — les séjours confirmés du bien, dits sur les dates du bail seulement ; le brouillon reste possible.
it.each([
  ['le bail les recouvre', '2027-01-07', '2027-12-31', 'residential_rent', ['BK-1', 'BK-2']],
  ['il finit le jour où le second arrive', '2027-01-07', '2027-02-01', 'residential_rent', ['BK-1', 'BK-2']],
  ['il commence le jour du premier départ', '2027-01-10', '2027-01-31', 'residential_rent', []],
  ['c’est une vente', '2027-01-07', null, 'sale', []],
])('séjours confirmés : %s', async (_cas, debut, fin, type, attendus) => {
  const sejour = (id: number, start_date: string, end_date: string) => ({ id, reference_number: `BK-${id}`, start_date, end_date });
  await monter({ debut, fin, type, baux: [], sejours: [sejour(1, '2027-01-05', '2027-01-10'), sejour(2, '2027-02-01', '2027-02-04')] });

  const avis = screen.queryByTestId('sejours-sous-le-bail');
  expect(avis ? within(avis).getAllByRole('link').map((l) => l.textContent?.split(',')[0]) : []).toEqual(attendus);
  expect(screen.getByRole('button', { name: 'Créer le brouillon' })).toBeEnabled();
});

describe('CreateLeaseForm — un bien déjà loué (ADR-0148)', () => {
  it('dit le bail qui occupe le bien et sa fin, et crée le brouillon quand même', async () => {
    api.sur('POST', '/api/leases', { data: { id: 90 } }, 201);
    await monter({ debut: '2027-09-30', fin: '2028-09-29', baux: [EN_COURS] });

    expect(screen.getByText(AVIS).closest('[role="status"]')).toHaveTextContent(/Le brouillon peut être créé/);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Créer le brouillon' }));
    await api.auRepos();
    expect(api.appels('/api/leases').filter((a) => a.methode === 'POST')).toHaveLength(1);
  });

  it('dit un bail sans fin', async () => {
    await monter({ debut: '2030-01-01', fin: null, baux: [{ ...EN_COURS, end_date: null }] });
    expect(screen.getByText('Le bail LS-40 occupe déjà ce bien à ces dates, sans date de fin.')).toBeInTheDocument();
  });

  it.each([
    ['le bail le suit', '2027-10-01', '2028-09-30', 'residential_rent'],
    ['le bail le précède', '2025-10-01', '2026-09-30', 'residential_rent'],
    ['c’est une vente', '2026-10-01', '2027-09-30', 'sale'],
  ])('ne dit rien quand %s', async (_cas, debut, fin, type) => {
    await monter({ debut, fin, type, baux: [EN_COURS] });
    expect(screen.queryByText(/occupe déjà ce bien/)).not.toBeInTheDocument();
  });
});

/** TCK-3610 (P300.09, ADR-0148) — une vente déjà signée se dit au formulaire d'une autre vente, quelles que soient les dates. */
describe('CreateLeaseForm — un bien déjà vendu', () => {
  const VENTE = { id: 41, reference_number: 'LS-41', start_date: '2026-10-01' };

  it('dit la vente signée, et crée le brouillon quand même', async () => {
    await monter({ debut: '2030-01-01', fin: null, type: 'sale', baux: [], ventes: [VENTE] });
    expect(screen.getByText('La vente LS-41 de ce bien est déjà signée.').closest('[role="status"]')).toHaveTextContent(/Le brouillon peut être créé/);
    expect(screen.getByRole('button', { name: 'Créer le brouillon' })).toBeEnabled();
  });

  // TCK-3772 (P326.02, ADR-0151 § 2) — la fin de l'offre ou d'une saisie de location ne part pas, même avant le début.
  it('une vente ne demande ni n’envoie de date de fin', async () => {
    api.sur('POST', '/api/leases', { data: { id: 91 } }, 201);
    await monter({ debut: '2030-01-01', fin: '2029-01-01', type: 'sale', baux: [] });
    expect(screen.queryByLabelText(/^Fin/)).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Prix de vente/), '45000000');
    await user.click(screen.getByRole('button', { name: 'Créer le brouillon' }));
    await api.auRepos();
    const [envoi] = api.appels('/api/leases').filter((a) => a.methode === 'POST');
    expect(envoi?.corps).toMatchObject({ type: 'sale', sale_price: 45_000_000 });
    expect(envoi?.corps).not.toHaveProperty('end_date');
  });

  it('ne dit rien à une location', async () => {
    await monter({ debut: '2026-10-01', fin: '2027-09-30', baux: [], ventes: [VENTE] });
    expect(screen.getByLabelText(/^Fin/)).toBeInTheDocument();
    expect(screen.queryByText(/est déjà signée/)).not.toBeInTheDocument();
  });
});
