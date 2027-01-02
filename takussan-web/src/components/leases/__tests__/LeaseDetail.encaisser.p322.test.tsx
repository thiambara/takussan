/**
 * P322.01 et P322.06 — « Encaisser » sur la fiche du bail, avec le VRAI dialogue et la vraie mutation (l'API seule est
 * simulée) : les deux autres tests de la fiche le remplacent par un faux, qui affichait la bonne échéance pendant que
 * le vrai l'oubliait.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { moduleNavigation } from '@/test/navigation-url';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { LeaseDetail } from '../LeaseDetail';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/messages/salle/BlocDeLaSalle', () => ({ BlocDeLaSalle: () => null }));
vi.mock('../LeaseSignaturePanel', () => ({ LeaseSignaturePanel: () => null }));

const relire = vi.mocked(moduleNavigation.useRouter().refresh);

const echeance = (id: number, mois: string, statut: string) => ({
  id,
  lease_id: 4,
  payment_type: 'rent',
  status: statut,
  period_start: `2026-${mois}-01`,
  period_end: `2026-${mois}-28`,
  due_date: `2026-${mois}-05`,
  amount: 150000,
  amount_due: 150000,
  remaining_amount: 150000,
  currency: 'XOF',
  paid_at: null,
  receipt_available: false,
  is_overdue: statut === 'late',
  late_fee_outstanding: 0,
  abilities: { pay: false, remind: false, record_payment: true },
});

const BAIL = {
  id: 4,
  reference_number: 'LS-4',
  status: 'active',
  type: 'residential_rent',
  agency_id: 3,
  start_date: '2026-01-01',
  end_date: '2028-12-31',
  monthly_rent: 150000,
  deposit_amount: 150000,
  currency: 'XOF',
  payment_day: 5,
  tenant: { id: 1, user_id: 114, first_name: 'Fatou', last_name: 'Wade' },
  landlord: { id: 40, first_name: 'Sokhna', last_name: 'Sene' },
  property: { id: 12, title: 'Villa Ngor', slug: 'villa-ngor' },
  abilities: { record_payment: true, add_payment: true, update: true },
};

const REGLER = /^\/api\/lease-payments\/\d+\/mark-paid$/;
const api = doublerLApi();
api.parDefaut({ data: [], meta: { total: 0 } });
api.sur('GET', '/api/leases/4', { data: BAIL });
api.sur('GET', '/api/leases/4/payments', { data: [echeance(71, '05', 'late'), echeance(72, '06', 'pending')], meta: { total: 2 } });

async function monter() {
  const user = userEvent.setup();
  rendre(
    <ToastProvider>
      <LeaseDetail leaseId={4} />
    </ToastProvider>,
  );
  await screen.findByTestId('echeance-72');
  return user;
}

const encaisserLaLigne = (id: number) => within(screen.getByTestId(`echeance-${id}`)).getByRole('button', { name: 'Encaisser' });
const champ = async () => within(await screen.findByRole('dialog')).findByRole('combobox', { name: /Échéance/ });
const enregistrer = async () => within(await screen.findByRole('dialog')).findByRole('button', { name: /Enregistrer/ });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-05-07T10:00:00Z') });
  relire.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('la fiche du bail — « Encaisser » vise une échéance (P322.06)', () => {
  it('la ligne cliquée est choisie, puis l’autre ligne après avoir fermé', async () => {
    const user = await monter();

    await user.click(encaisserLaLigne(71));
    expect(await champ()).toHaveTextContent('1 mai 2026');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(encaisserLaLigne(72));
    expect(await champ()).toHaveTextContent('1 juin 2026');
  });

  it('le geste principal vise l’échéance en retard', async () => {
    const user = await monter();

    await user.click(screen.getAllByTestId('geste-principal')[0]!);

    expect(await champ()).toHaveTextContent('1 mai 2026');
  });
});

describe('la fiche du bail — l’encaissement périme les pages gardées (P322.01)', () => {
  it('réussi : la page se relit, et l’échéance réglée est celle de la ligne', async () => {
    api.sur('POST', REGLER, { data: {} });
    const user = await monter();

    await user.click(encaisserLaLigne(71));
    await user.click(await enregistrer());

    await waitFor(() => expect(relire).toHaveBeenCalledTimes(1));
    // Le jour même se propose à l'ouverture, et part sans date : l'API horodate (P324.05).
    expect(api.appels('/api/lease-payments/71/mark-paid').map((a) => a.corps)).toEqual([{ payment_method: 'cash' }]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('refusé : rien ne se relit', async () => {
    api.refuser('POST', REGLER, 422, { code: 'lease_payment.cannot_mark_paid', message: 'Cette échéance n’est plus à régler.' });
    const user = await monter();

    await user.click(encaisserLaLigne(71));
    await user.click(await enregistrer());

    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels('/api/lease-payments/71/mark-paid')).toHaveLength(1);
    expect(relire).not.toHaveBeenCalled();
  });
});
