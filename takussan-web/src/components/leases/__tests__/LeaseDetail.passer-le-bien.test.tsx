import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { updatePropertyStatusAction } from '@/app/actions/dashboard-properties';
import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { moduleNavigation } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';

import { LeaseDetail } from '../LeaseDetail';

/**
 * TCK-3536 (P300.01) — l'activation sur papier d'un bail propose de passer le bien « Loué » ; la même fiche, relue sans
 * le geste (renouvellement, vente, droit absent, bien déjà passé), ne propose rien. L'API en juge : `mark_property_rented`.
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/app/actions/dashboard-properties', () => ({ updatePropertyStatusAction: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/components/messages/salle/BlocDeLaSalle', () => ({ BlocDeLaSalle: () => null }));
vi.mock('@/components/ui/toast', async (original) => ({
  ...(await original<typeof import('@/components/ui/toast')>()),
  useToast: () => ({ add: vi.fn() }),
}));

const api = doublerLApi();
api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });

const T = fr.bienLoue;
const S = fr.lease.signature;
const bail = (surcharge: Record<string, unknown>) => ({
  id: 5, property_id: 47, landlord_id: 2, tenant_id: 3, agency_id: 1, reference_number: 'BAIL-5', type: 'residential_rent',
  status: 'draft', start_date: '2026-12-01', end_date: null, monthly_rent: 400000, currency: 'XOF', payment_frequency: 'monthly',
  property: { id: 47, title: 'Studio à Ouakam', slug: 'studio' }, signatures: [], can_sign_as: [], can_activate_on_paper: true,
  abilities: { mark_property_rented: false }, ...surcharge,
});

async function activer(geste: boolean) {
  let lu = bail({});
  api.sur('GET', '/api/leases/5', () => ({ data: lu }));
  api.sur('GET', '/api/properties/47/open-requests', { data: { bookings: [], visits: [] } });
  api.sur('POST', '/api/leases/5/activate', () => {
    lu = bail({ status: 'active', can_activate_on_paper: false, abilities: { mark_property_rented: geste } });
    return { data: lu };
  });
  const user = userEvent.setup();
  rendre(<LeaseDetail leaseId={5} />);
  await user.upload(await screen.findByLabelText(S.paperLabel), new File(['x'], 'bail.pdf', { type: 'application/pdf' }));
  expect(screen.queryByText(T.signalement)).toBeNull();
  await user.click(screen.getByRole('button', { name: S.paperSubmit }));
  return user;
}

it('bail activé : le dialogue s’ouvre, rien n’est écrit ; « Plus tard » laisse le geste sur la fiche', async () => {
  const relire = vi.mocked(moduleNavigation.useRouter().refresh).mockClear();
  const user = await activer(true);
  const dialogue = await screen.findByRole('dialog', { name: T.rented.titre });
  expect(updatePropertyStatusAction).not.toHaveBeenCalled();
  // P322.07 — la fiche du bien gardée par Next dirait encore « Vacant ».
  expect(relire).toHaveBeenCalledTimes(1);
  await user.click(within(dialogue).getByRole('button', { name: T.plusTard }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByRole('button', { name: T.passer })).toBeInTheDocument();
});

it('sans le geste accordé, l’activation ne propose rien', async () => {
  await activer(false);
  await waitFor(() => expect(screen.queryByLabelText(S.paperLabel)).toBeNull());
  await api.auRepos();
  expect(screen.queryByText(T.signalement)).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
});

/** TCK-3610 (P300.09) — la vente signée propose « Vendu », et montre l'offre et la visite encore ouvertes ; rien n'est coché. */
it('vente activée : « Vendu » se propose, avec les demandes ouvertes, et ne s’écrit qu’à la confirmation', async () => {
  vi.mocked(updatePropertyStatusAction).mockClear();
  let lu = bail({ type: 'sale', sale_price: 45_000_000 });
  api.sur('GET', '/api/leases/5', () => ({ data: lu }));
  api.sur('GET', '/api/properties/47/open-requests', {
    data: {
      bookings: [{ id: 8, kind: 'offer', name: 'Awa Diop', status: 'pending', gesture: 'reject' }],
      visits: [{ id: 9, name: 'Moussa Fall', status: 'confirmed', scheduled_at: '2027-01-10T10:00:00Z', preferred_window: null }],
    },
  });
  api.sur('POST', '/api/leases/5/activate', () => {
    lu = bail({ type: 'sale', status: 'active', can_activate_on_paper: false, abilities: { mark_property_rented: false, mark_property_sold: true } });
    return { data: lu };
  });
  const user = userEvent.setup();
  rendre(<LeaseDetail leaseId={5} />);
  await user.upload(await screen.findByLabelText(S.paperLabel), new File(['x'], 'vente.pdf', { type: 'application/pdf' }));
  expect(screen.queryByText(T.venteSignee.signalement)).toBeNull();
  await user.click(screen.getByRole('button', { name: S.paperSubmit }));

  const dialogue = await screen.findByRole('dialog', { name: T.sold.titre });
  const cases = await within(dialogue).findAllByRole('checkbox');
  expect(cases).toHaveLength(2);
  cases.forEach((c) => expect(c).not.toBeChecked());
  expect(updatePropertyStatusAction).not.toHaveBeenCalled();
  await user.click(within(dialogue).getByRole('button', { name: T.plusTard }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  expect(screen.getByText(T.venteSignee.signalement)).toBeInTheDocument();
  expect(screen.queryByText(T.signalement)).toBeNull();
  await user.click(screen.getByRole('button', { name: T.sold.passer }));
  await user.click(within(await screen.findByRole('dialog', { name: T.sold.titre })).getByRole('button', { name: T.sold.passer }));
  await waitFor(() => expect(updatePropertyStatusAction).toHaveBeenCalledWith(47, 'sold', null));
});
