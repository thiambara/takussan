/**
 * TCK-1064 (P80.01) — l'API crée toujours un client `active` (`CustomerController::store()`), et
 * `StoreCustomerRequest` n'a pas de règle `status` : à la création, le sélecteur ne commandait
 * rien. Il n'est rendu qu'en édition, et le corps de création ne porte plus `status`.
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import { avecRequetes } from '@/test/requetes';
import type { CustomerDetail } from '@/types/customer';
import { CustomerForm } from '../CustomerForm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));

const createCustomerAction = vi.fn();
const updateCustomerAction = vi.fn();
vi.mock('@/app/actions/dashboard-customers', () => ({
  createCustomerAction: (...args: unknown[]) => createCustomerAction(...args),
  updateCustomerAction: (...args: unknown[]) => updateCustomerAction(...args),
}));

const fiche = {
  id: 7,
  first_name: 'John',
  last_name: 'Smith',
  email: null,
  phone: '+221771234567',
  status: 'inactive',
  pipeline_stage: 'lead',
  occupation: null,
  created_at: '2026-10-18T10:00:00Z',
  id_type: null,
  id_number_masked: null,
  emergency_contact_name: null,
  emergency_contact_phone: null,
  added_by_id: 1,
  user_id: null,
  metadata: null,
  locale: null,
} satisfies CustomerDetail;

describe('CustomerForm — statut du client', () => {
  beforeEach(() => {
    createCustomerAction.mockReset();
    updateCustomerAction.mockReset();
  });

  it('ne rend pas le sélecteur en création, et le corps n’a pas de status', async () => {
    createCustomerAction.mockResolvedValueOnce({ ok: true, data: { id: 9 } });
    const user = userEvent.setup();
    render(avecRequetes(withIntl(<CustomerForm mode="create" onSuccess={vi.fn()} />)));

    expect(screen.queryByLabelText('Statut')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/Prénom/), 'Awa');
    await user.type(screen.getByLabelText(/^Nom/), 'Diop');
    await user.type(screen.getByLabelText('Téléphone'), '77 123 45 67');
    await user.click(screen.getByRole('button', { name: 'Créer le client' }));

    await waitFor(() => expect(createCustomerAction).toHaveBeenCalledTimes(1));
    expect(createCustomerAction.mock.calls[0][0]).not.toHaveProperty('status');
  });

  it('rend le sélecteur en édition, et ne renvoie pas le statut inchangé', async () => {
    updateCustomerAction.mockResolvedValueOnce({ ok: true, data: fiche });
    const user = userEvent.setup();
    render(avecRequetes(withIntl(<CustomerForm mode="edit" customer={fiche} onSuccess={vi.fn()} />)));

    expect(screen.getByLabelText('Statut')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(updateCustomerAction).toHaveBeenCalledTimes(1));
    expect(updateCustomerAction.mock.calls[0][1]).not.toHaveProperty('status');
  });

  // TCK-1753 (P147.06) — l'API ne laisse plus poser `blocked` ni `deleted` par l'édition : le
  // sélecteur ne les offre plus, sauf le statut que la fiche porte déjà.
  it('n’offre que Actif et Inactif à une fiche active', async () => {
    const user = userEvent.setup();
    render(avecRequetes(withIntl(<CustomerForm mode="edit" customer={{ ...fiche, status: 'active' }} onSuccess={vi.fn()} />)));

    await user.click(screen.getByRole('combobox', { name: 'Statut' }));
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(options).toEqual(['Actif', 'Inactif']);
  });

  it('garde le statut retiré que la fiche porte déjà, et ne le renvoie pas', async () => {
    updateCustomerAction.mockResolvedValueOnce({ ok: true, data: fiche });
    const user = userEvent.setup();
    render(avecRequetes(withIntl(<CustomerForm mode="edit" customer={{ ...fiche, status: 'blocked' }} onSuccess={vi.fn()} />)));

    await user.click(screen.getByRole('combobox', { name: 'Statut' }));
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(options).toEqual(['Actif', 'Inactif', 'Bloqué']);
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(updateCustomerAction).toHaveBeenCalledTimes(1));
    expect(updateCustomerAction.mock.calls[0][1]).not.toHaveProperty('status');
  });
});
