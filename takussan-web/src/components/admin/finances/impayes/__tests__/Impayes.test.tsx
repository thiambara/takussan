/**
 * L'écran « Impayés » (`Impayes.tsx`) après un encaissement : la liste ET son total dû se relisent (P258.04,
 * TCK-3140). Le vrai dialogue d'encaissement écrit ; l'API simulée retire l'échéance réglée de ses lectures.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { Impayes } from '../Impayes';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
// Au bureau : la rangée ouvre le dossier, dont le pied encaisse.
vi.mock('@/hooks/useMatchesMedia', () => ({ useMatchesMedia: (requete: string) => /64rem|80rem/.test(requete) }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: vi.fn() }) }));

const LOYER = 250_000;
let dues: number[] = [];

const echeance = (id: number) => ({
  source: 'lease', id, reference_number: `LP-${id}`, amount: LOYER, currency: 'XOF', payment_method: null, payment_type: 'rent',
  status: 'late', paid_amount: 0, remaining_amount: LOYER, amount_due: LOYER, late_fee_amount: null, date: '2026-10-01T00:00:00Z',
  paid_at: null, period_start: '2026-10-01', period_end: '2026-10-31', due_date: '2026-10-07', booking_id: null, lease_id: 100 + id,
  property_id: 200 + id, customer_id: 300 + id, created_at: '2026-09-01T00:00:00Z', days_late: 40,
  payer: { id: 300 + id, name: `Locataire ${id}`, phone: '+221771234567', first_name: 'Awa', locale: null },
  property: { id: 200 + id, title: `Studio ${id}`, reference_number: null }, landlord: { id: 50, name: 'Mme Seck' },
  last_reminder: null, reminders_count: 0,
});
const page = (data: readonly unknown[], extra: object = {}) => ({
  data, meta: { current_page: 1, last_page: 1, per_page: 20, total: data.length, ...extra },
});

const api = doublerLApi();
api.parDefaut({ data: [], meta: { active_profile_id: null, count: 0 } });
api.sur('GET', '/api/payments/history', () =>
  page(dues.map(echeance), { totals: { count: dues.length, amount: 0, paid_amount: 0, remaining_amount: dues.length * LOYER } }));
api.sur('GET', '/api/agencies/1/finance/aging', () => {
  const total = { count: dues.length, amount: dues.length * LOYER };
  const rien = { count: 0, amount: 0 };
  const buckets = { '1_30': rien, '31_60': total, '61_90': rien, '90_plus': rien };
  return { data: { group_by: 'tenant', buckets, total, rows: [], deposits_held: { total: 0, by_landlord: [] } } };
});
api.sur('GET', /^\/api\/leases\/\d+\/payments$/, () =>
  page([{ ...echeance(1), abilities: { record_payment: true } }]));
api.sur('POST', '/api/lease-payments/1/mark-paid', () => {
  dues = dues.filter((id) => id !== 1);
  return { data: { id: 1, status: 'paid' } };
});

beforeEach(() => {
  // P324.05 — la date demandée dépend du jour ; seule l'horloge est figée.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-16T10:00:00Z') });
  dues = [1, 2];
});
afterEach(() => vi.useRealTimers());

it('« Encaisser un paiement » : l’échéance quitte la liste et le total dû suit, sans recharger', async () => {
  const utilisateur = userEvent.setup();
  const { container } = rendre(<Impayes agencyId={1} />);
  const resume = () => container.querySelector('[data-slot="resume-impayes"]');
  await waitFor(() => expect(resume()).toHaveTextContent(/500\s000\sF/));

  await utilisateur.click(await screen.findByRole('button', { name: 'Ouvrir le dossier de Locataire 1' }));
  await utilisateur.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Encaisser un paiement' }));
  // P324.05 (TCK-3760) — échéance due depuis plus d'un mois : sans le jour où l'argent a été reçu, rien ne part.
  await utilisateur.click(await screen.findByRole('button', { name: 'Enregistrer' }));
  expect(await screen.findByText('La date est requise.')).toBeInTheDocument();
  expect(api.appels('/api/lease-payments/1/mark-paid')).toHaveLength(0);
  await utilisateur.click(screen.getByLabelText(/^Date effective/));
  await utilisateur.click(await screen.findByRole('button', { name: /\b9 novembre 2026/ }));
  await utilisateur.click(screen.getByRole('button', { name: 'Enregistrer' }));

  await waitFor(() => expect(api.appels('/api/lease-payments/1/mark-paid')).toHaveLength(1));
  expect(api.appels('/api/lease-payments/1/mark-paid')[0].corps).toMatchObject({ paid_at: '2026-11-09' });
  await waitFor(() => expect(resume()).toHaveTextContent(/250\s000\sF/));
});
