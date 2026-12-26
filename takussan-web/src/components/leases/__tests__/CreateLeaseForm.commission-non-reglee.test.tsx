import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { withIntl } from '@/test/intl';

/**
 * TCK-3867 (P333.04) — l'agence n'a pas de taux : 0 % s'applique et se fige sur chaque loyer. Le récapitulatif du
 * téléphone et le champ « Commission de gestion » du bureau l'écrivent ; un taux réglé, même à 0, s'écrit seul ; le lien
 * vers le réglage n'est offert qu'à qui l'écrit, et garde la saisie.
 */
const { BIENS, CLIENTS, AUTH, ROUTEUR, MUTATION, RESERVATION, REGLAGES } = vi.hoisted(() => ({
  BIENS: { data: [{ id: 2, title: 'Villa Almadies', user_id: 7, owner: { id: 7, name: 'Bineta Sarr' } }] },
  CLIENTS: { data: [] },
  AUTH: { user: { id: 4, full_name: 'Moussa Fall' } },
  ROUTEUR: { push: vi.fn(), back: () => {} },
  MUTATION: { mutateAsync: vi.fn(async (_valeurs: unknown) => ({ data: { id: 1 } })) },
  RESERVATION: {
    data: {
      data: {
        id: 7, property_id: 2, customer_id: 21, status: 'confirmed', reference_number: 'BK-7',
        start_date: '2026-12-01T00:00:00.000000Z', end_date: '2027-11-30T00:00:00.000000Z',
        property: { id: 2, title: 'Villa Almadies', slug: 'villa', price: 250_000, currency: 'XOF', contract_type: 'rent' },
        customer: { id: 21, user_id: null, first_name: 'Awa', last_name: 'Diop' },
      },
    },
    isLoading: false,
    isError: false,
  },
  REGLAGES: { courant: { data: undefined as unknown } },
}));

vi.mock('@/hooks/useWizardDraft', () => import('@/test/doublure-sans-brouillon'));
vi.mock('next/navigation', () => ({ useRouter: () => ROUTEUR }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => AUTH }));
vi.mock('@/lib/queries/leases', () => ({
  useCreateLease: () => MUTATION,
  useLeasePropertyOptions: () => ({ data: BIENS, isLoading: false }),
  useLeaseCustomerOptions: () => ({ data: CLIENTS, isLoading: false }),
  useLeaseDefaults: () => ({ data: REGLAGES.courant }),
  useLeaseCustomer: () => ({ data: undefined }),
  useDemanderLaSignature: () => ({ mutateAsync: async () => ({ data: {} }) }),
}));
vi.mock('@/lib/queries/bookings', () => ({ useBooking: () => RESERVATION }));

import { CreateLeaseForm } from '../CreateLeaseForm';

/** Ce que `GET /api/leases/defaults` rend au personnel (`LeaseDefaults::for`). */
function reglages(surcharge: Record<string, unknown>) {
  const plateforme = (value: number) => ({ value, source: 'platform' });
  REGLAGES.courant = {
    data: {
      property_id: 2, type: 'residential_rent', currency: 'XOF',
      property_price: { amount: 250_000, period: 'monthly', contract_type: 'rent' },
      monthly_rent: { value: 250_000, source: 'property' }, sale_price: null, monthly_charges: null,
      deposit_months: null, deposit_amount: { value: 500_000, source: 'property' }, advance_months: null, agency_fee_months: null,
      payment_day: plateforme(1), late_fee_percent: plateforme(0), late_fee_grace_days: plateforme(0),
      early_termination_penalty_months: plateforme(2), rent_review_max_pct: plateforme(10), notice_period_days: plateforme(30),
      open_applications: [],
      ...surcharge,
    },
  };
}

const texte = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ');

async function recapitulatif() {
  const user = userEvent.setup();
  render(withIntl(<CreateLeaseForm bookingId={7} />));
  // La commission du bail est demandée au personnel : sans elle, « Continuer » reste sur les conditions.
  await user.type(screen.getByLabelText(/^Commission/), '0');
  for (let i = 0; i < 6 && screen.queryByRole('button', { name: 'Continuer' }); i += 1) {
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
  }
  const termes = await waitFor(() => {
    const dt = screen.getAllByText('Commission de gestion').find((el) => el.tagName === 'DT');
    expect(dt).toBeDefined();
    return dt!;
  });
  return termes.parentElement as HTMLElement;
}

beforeEach(() => ROUTEUR.push.mockClear());

describe('CreateLeaseForm — commission de l’agence non réglée (TCK-3867)', () => {
  it('le récapitulatif le dit, et mène au réglage qui peut l’écrire', async () => {
    reglages({ agency_commission_rate: null, can_edit_commission_rate: true });
    const ligne = await recapitulatif();
    expect(texte(ligne)).toContain('0 %, taux de l’agence non réglé');
    const lien = within(ligne).getByRole('link', { name: 'Régler le taux' });
    expect(lien).toHaveAttribute('href', '/app/agency?section=facturation');
    fireEvent.click(lien);
    await waitFor(() => expect(ROUTEUR.push).toHaveBeenCalledWith('/app/agency?section=facturation'));
  });

  it('sans le droit : le texte, pas de lien', async () => {
    reglages({ agency_commission_rate: null, can_edit_commission_rate: false });
    const ligne = await recapitulatif();
    expect(texte(ligne)).toContain('0 %, taux de l’agence non réglé');
    expect(screen.queryByRole('link', { name: 'Régler le taux' })).toBeNull();
  });

  it.each([[0, '0 %'], [8, '8 %']])('taux réglé à %s : « %s », sans la mention', async (value, attendu) => {
    reglages({ agency_commission_rate: { value, source: 'agency' }, can_edit_commission_rate: true });
    const ligne = await recapitulatif();
    expect(texte(ligne)).toBe(`Commission de gestion${attendu}`);
    expect(screen.queryByText(/taux de l’agence non réglé/)).toBeNull();
  });

  it('au bureau, le champ « Commission de gestion » dit la même chose', () => {
    reglages({ agency_commission_rate: null, can_edit_commission_rate: false });
    render(withIntl(<CreateLeaseForm bookingId={7} />));
    expect(texte(screen.getByTestId('commission-de-gestion'))).toContain('0 %, taux de l’agence non réglé');
  });

  it('au bailleur, que l’API ne renseigne pas : rien', () => {
    reglages({});
    render(withIntl(<CreateLeaseForm bookingId={7} />));
    expect(screen.queryByText('Commission de gestion')).toBeNull();
  });
});
