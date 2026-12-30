/**
 * TCK-3633 (P303.04) — « Modifier » un client n'envoie que ce que la personne a changé ; un champ changé ailleurs suit la
 * relecture, ou le dit s'il est touché.
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { updateCustomerAction } from '@/app/actions/dashboard-customers';
import { doublerLApi } from '@/test/api-simulee';
import { enveloppeDeTest } from '@/test/rendu';
import type { CustomerDetail } from '@/types/customer';
import { CustomerForm } from '../CustomerForm';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/app/actions/dashboard-customers', () => ({ createCustomerAction: vi.fn(), updateCustomerAction: vi.fn() }));

const api = doublerLApi();

const FICHE = {
  id: 7, first_name: 'Awa', last_name: 'Diop', email: 'awa@example.sn', phone: '+221771234567', status: 'active', pipeline_stage: 'lead',
  occupation: 'Comptable', id_type: null, id_number_masked: null, locale: 'fr', budget_min: null, budget_max: '300000.00',
  seeking_contract_type: 'rent', seeking_property_types: ['apartment'], seeking_cities: ['Dakar'], seeking_neighborhoods: [], min_bedrooms: 2,
} as unknown as CustomerDetail;

const LIGNE = /La valeur enregistrée a changé entre-temps/;

function ouvrir(forme: 'page' | 'feuille' = 'page') {
  const { Enveloppe } = enveloppeDeTest({});
  const element = (customer: CustomerDetail) => <CustomerForm mode="edit" forme={forme} idDuFormulaire="modifier" customer={customer} onSuccess={vi.fn()} />;
  const { rerender } = render(element(FICHE), { wrapper: Enveloppe });
  return { user: userEvent.setup(), relire: (patch: Partial<CustomerDetail>) => rerender(element({ ...FICHE, ...patch })) };
}

async function envoyer() {
  (document.getElementById('modifier') as HTMLFormElement).requestSubmit();
  await waitFor(() => expect(updateCustomerAction).toHaveBeenCalledOnce());
  return JSON.parse(JSON.stringify(vi.mocked(updateCustomerAction).mock.calls[0][1])) as Record<string, unknown>;
}

describe('CustomerForm — une fiche changée ailleurs pendant qu’on la corrige', () => {
  beforeEach(() => {
    vi.mocked(updateCustomerAction).mockReset().mockResolvedValue({ ok: true, data: FICHE });
    api.sur('GET', '/api/public/geo/cities', { data: [] });
  });

  it('profession seule corrigée : elle part seule', async () => {
    const { user } = ouvrir();
    await user.type(screen.getByLabelText('Profession'), ' senior');
    expect(await envoyer()).toEqual({ occupation: 'Comptable senior' });
  });

  it('budget changé ailleurs : le champ non touché le montre, et il ne repart pas', async () => {
    const { user, relire } = ouvrir();
    await user.type(screen.getByLabelText('Profession'), ' senior');
    relire({ budget_max: '400000.00' });
    await waitFor(() => expect(screen.getByLabelText('Budget maximum (FCFA)')).toHaveValue('400000'));
    expect(screen.queryByText(LIGNE)).toBeNull();
    expect(await envoyer()).toEqual({ occupation: 'Comptable senior' });
  });

  it('téléphone touché et changé ailleurs : la ligne le dit, le geste le reprend', async () => {
    const { user, relire } = ouvrir();
    const telephone = screen.getByLabelText('Téléphone');
    await user.clear(telephone);
    await user.type(telephone, '781112233');
    relire({ phone: '+221765554433' });
    expect(await screen.findByText(LIGNE)).toHaveTextContent('76 555 44 33');
    await user.click(screen.getByRole('button', { name: 'Reprendre cette valeur' }));
    expect(telephone).toHaveValue('765554433');
    expect(screen.queryByText(LIGNE)).toBeNull();
  });

  it('la feuille de la fiche : contrat et types touchés, changés ailleurs, se disent chacun sous leur champ', async () => {
    const { user, relire } = ouvrir('feuille');
    await user.click(screen.getByRole('radio', { name: 'Acheter' }));
    await user.click(screen.getByRole('button', { name: 'Villa' }));
    relire({ seeking_contract_type: null, seeking_property_types: ['studio'] });
    expect((await screen.findAllByText(LIGNE)).map((l) => l.textContent)).toEqual([expect.stringContaining('vide'), expect.stringContaining('Studio')]);
    expect(screen.getByRole('radio', { name: 'Acheter' })).toBeChecked();
    expect(await envoyer()).toEqual({ seeking_contract_type: 'sale', seeking_property_types: ['apartment', 'villa'] });
  });
});
