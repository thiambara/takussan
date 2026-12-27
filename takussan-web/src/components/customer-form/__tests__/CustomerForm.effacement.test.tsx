/**
 * TCK-1347 (P149.02) — en édition, vider l'e-mail ou la profession les efface : le corps porte
 * `null`, et non une clé absente que l'API lisait comme « garder ».
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import { avecRequetes } from '@/test/requetes';
import type { CustomerDetail } from '@/types/customer';
import { CustomerForm } from '../CustomerForm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));

const updateCustomerAction = vi.fn();
vi.mock('@/app/actions/dashboard-customers', () => ({
  createCustomerAction: vi.fn(),
  updateCustomerAction: (...args: unknown[]) => updateCustomerAction(...args),
}));

const fiche = {
  id: 7,
  first_name: 'John',
  last_name: 'Smith',
  email: 'john@example.com',
  phone: '+221771234567',
  status: 'active',
  pipeline_stage: 'lead',
  occupation: 'Comptable',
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

beforeEach(() => updateCustomerAction.mockReset());

describe('CustomerForm — effacer un champ en édition (TCK-1347)', () => {
  it('l’e-mail et la profession vidés partent à null ; rien d’autre ne part', async () => {
    updateCustomerAction.mockResolvedValueOnce({ ok: true, data: fiche });
    const user = userEvent.setup();
    render(avecRequetes(withIntl(<CustomerForm mode="edit" customer={fiche} onSuccess={vi.fn()} />)));

    await user.clear(screen.getByLabelText('E-mail'));
    await user.clear(screen.getByLabelText('Profession'));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(updateCustomerAction).toHaveBeenCalledTimes(1));
    expect(updateCustomerAction.mock.calls[0][1]).toEqual({ email: null, occupation: null });
  });
});

describe('CustomerForm — une fiche incomplète se modifie sans être complétée (P343.02, TCK-3967)', () => {
  const monter = (champs: Partial<CustomerDetail>, forme?: 'feuille') => {
    updateCustomerAction.mockResolvedValue({ ok: true, data: fiche });
    render(avecRequetes(withIntl(
      <CustomerForm mode="edit" customer={{ ...fiche, ...champs }} onSuccess={vi.fn()} forme={forme} idDuFormulaire="f" />,
    )));
    return userEvent.setup();
  };
  const envoyer = () => fireEvent.submit(document.getElementById('f')!);
  const champ = (nom: string) => document.querySelector(`[name="${nom}"]`) as HTMLInputElement;

  it.each([
    ['nommée', {}],
    ['au seul prénom', { last_name: '' }],
    ['sans nom', { first_name: '', last_name: '' }],
    ['sans e-mail ni téléphone', { email: null, phone: null }],
  ])('fiche %s, profession seule modifiée → elle seule part', async (_, champs) => {
    const user = monter(champs as Partial<CustomerDetail>);
    await user.clear(champ('occupation'));
    await user.type(champ('occupation'), 'Couturier');
    envoyer();

    await waitFor(() => expect(updateCustomerAction).toHaveBeenCalledTimes(1));
    expect(updateCustomerAction.mock.calls[0][1]).toEqual({ occupation: 'Couturier' });
  });

  it('un nom rempli vidé reste refusé', async () => {
    const user = monter({ first_name: '' });
    await user.clear(champ('last_name'));
    envoyer();

    expect(await screen.findByText('Le nom est requis.')).toBeInTheDocument();
    expect(screen.queryByText('Le prénom est requis.')).toBeNull();
    expect(updateCustomerAction).not.toHaveBeenCalled();
  });

  it('le dernier contact retiré reste refusé', async () => {
    const user = monter({ phone: null });
    await user.clear(champ('email'));
    envoyer();

    await waitFor(() => expect(champ('email')).toHaveAttribute('aria-invalid', 'true'));
    expect(updateCustomerAction).not.toHaveBeenCalled();
  });

  it.each([undefined, 'feuille' as const])('seul le nom rempli est marqué obligatoire (forme %s)', (forme) => {
    monter({ last_name: '' }, forme);
    expect(champ('first_name')).toBeRequired();
    expect(champ('last_name')).not.toBeRequired();
  });
});
