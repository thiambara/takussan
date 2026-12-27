import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { LeaseDetail } from '../LeaseDetail';

/** TCK-4061 et TCK-4062 — la fiche d'une vente : son prix se suit et s'encaisse ; annulée, elle dit ce qui reste derrière elle. */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/messages/salle/BlocDeLaSalle', () => ({ BlocDeLaSalle: () => null }));

const api = doublerLApi();
api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });

const vente = (surcharge: Record<string, unknown>) => ({
  id: 5, property_id: 47, landlord_id: 2, tenant_id: 3, agency_id: 1, reference_number: 'VENTE-5', type: 'sale', status: 'active',
  start_date: '2026-12-01', end_date: null, monthly_rent: 0, sale_price: 45_000_000, currency: 'XOF', payment_frequency: 'monthly',
  property: { id: 47, title: 'Villa à Ngor', slug: 'villa' }, signatures: [], can_sign_as: [], ...surcharge,
});

/** Les blocs du bureau et du téléphone sont rendus tous deux : le premier suffit. */
const premier = async (nom: string) => (await screen.findAllByRole('button', { name: nom }))[0]!;

it('la vente en cours dit ce qui est versé et ce qui reste, et une part du prix s’encaisse', async () => {
  api.sur('GET', '/api/leases/5', {
    data: vente({
      sale_settlement: { price: 45_000_000, received: 5_000_000, remaining: 40_000_000, recordable: 40_000_000 },
      abilities: { add_payment: true, record_payment: true, record_sale_payment: true },
    }),
  });
  const envoi = vi.fn();
  api.sur('POST', '/api/leases/5/sale-payments', ({ corps }: { corps: unknown }) => {
    envoi(corps);
    return { data: { id: 9 } };
  });
  const user = userEvent.setup();
  rendre(<LeaseDetail leaseId={5} />);

  expect((await screen.findAllByTestId('argent-de-la-vente'))[0]).toHaveTextContent(/Versé : 5.* · Reste : 40/);
  // « Encaisser » seul n'aurait aucune échéance à régler.
  expect(screen.queryByTestId('geste-principal')).toBeNull();

  await user.click(await premier(fr.lease.fiche.gestes.partDuPrix));
  const dialogue = await screen.findByRole('dialog', { name: fr.lease.payment.partDuPrix.titre });
  const montant = within(dialogue).getByLabelText(new RegExp(fr.lease.payment.partDuPrix.montant));
  await user.clear(montant);
  await user.type(montant, '50000000');
  await user.click(within(dialogue).getByRole('button', { name: fr.common.actions.save }));
  expect(await within(dialogue).findByText(fr.validation.lease.exceedsSalePrice)).toBeInTheDocument();
  expect(envoi).not.toHaveBeenCalled();

  await user.clear(montant);
  await user.type(montant, '10000000');
  await user.click(within(dialogue).getByRole('button', { name: fr.common.actions.save }));
  await waitFor(() => expect(envoi).toHaveBeenCalledWith(expect.objectContaining({ amount: 10_000_000, payment_method: 'bank_transfer' })));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('la vente annulée mène au bien resté « Vendu » et parle de l’argent de l’acheteur, pas d’une caution', async () => {
  api.sur('GET', '/api/leases/5', {
    data: vente({
      status: 'terminated', deposit_amount: 0,
      sale_settlement: { price: 45_000_000, received: 5_000_000, remaining: 40_000_000, recordable: 0 },
      abilities: { relist_property: true, refund_deposit: true },
    }),
  });
  api.sur('GET', '/api/leases/5/deposit-refund', {
    data: { deposit_amount: 5_000_000, deposit_refunded_amount: 0, deposit_remaining: 5_000_000, deposit_refunded_at: null, deposit_refund_reason: null, state: 'none', attachments: [] },
  });
  rendre(<LeaseDetail leaseId={5} />);

  const encart = await screen.findByTestId('bien-reste-vendu');
  expect(within(encart).getByRole('link')).toHaveAttribute('href', '/app/properties/47');
  expect(await screen.findByText(fr.lease.deposit.vente.none_title)).toBeInTheDocument();
  expect((await screen.findAllByRole('button', { name: fr.lease.deposit.vente.cta })).length).toBeGreaterThan(0);
  expect(screen.queryByText(fr.lease.deposit.banner.none_title)).toBeNull();
  expect(screen.queryByRole('button', { name: fr.lease.fiche.gestes.restituer })).toBeNull();
});

it('la vente annulée sans rien versé ne parle pas de somme à rendre', async () => {
  api.sur('GET', '/api/leases/5', {
    data: vente({
      status: 'terminated', deposit_amount: 5_000_000,
      sale_settlement: { price: 45_000_000, received: 0, remaining: 45_000_000, recordable: 0 }, abilities: {},
    }),
  });
  rendre(<LeaseDetail leaseId={5} />);
  await screen.findAllByText('Villa à Ngor');
  await api.auRepos();
  expect(screen.queryByTestId('deposit-refund-banner')).toBeNull();
});
