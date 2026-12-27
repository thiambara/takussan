/**
 * P309.02 (TCK-3699) — le locataire que choisit un bailleur : les clients de ses réservations et de ses baux
 * (`GET /api/leases/tenant-options`), jamais les fiches de l'agence ; sans aucun, l'écran le dit et renvoie vers l'agence.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { CreateLeaseForm } from '../CreateLeaseForm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));

const api = doublerLApi();
api.parDefaut({ data: [], meta: { total: 0 } });

const BIEN = { id: 12, title: 'Studio Plateau', reference_number: 'REF-012', price: 120_000, currency: 'XOF', user_id: 7 };
const OPTIONS = '/api/leases/tenant-options';

describe('CreateLeaseForm — les locataires du bailleur', () => {
  it('propose ses clients pour le bien choisi, et cherche parmi eux ; les fiches de l’agence ne sont pas lues', async () => {
    api.sur('GET', '/api/properties', { data: [BIEN], meta: { total: 1 } });
    api.sur('GET', OPTIONS, { data: [{ id: 21, first_name: 'Awa', last_name: 'Diop', user_id: 3 }] });
    const user = userEvent.setup();
    rendre(<CreateLeaseForm propertyId={12} />);

    await user.click(await screen.findByRole('combobox', { name: /Locataire/ }));
    await user.click(await screen.findByRole('option', { name: 'Awa Diop' }));
    expect((await screen.findAllByText('Awa Diop')).length).toBeGreaterThan(0);
    expect(api.appels(OPTIONS)[0]?.requete.get('property_id')).toBe('12');

    await user.click(screen.getByRole('button', { name: /Changer le locataire/ }));
    await user.type(screen.getByPlaceholderText('Rechercher par nom'), 'sarr');
    await waitFor(() => expect(api.appels(OPTIONS).at(-1)?.requete.get('search')).toBe('sarr'));
    expect(api.appels('/api/customers')).toHaveLength(0);
  });

  it('sans aucun client : le dit, renvoie vers l’agence, et n’offre pas de créer une fiche', async () => {
    api.sur('GET', '/api/properties', { data: [BIEN], meta: { total: 1 } });
    api.sur('GET', OPTIONS, { data: [] });
    rendre(<CreateLeaseForm propertyId={12} />);

    expect(await screen.findByText(/Aucun locataire à proposer.*demandez-lui de créer le bail/)).toBeInTheDocument();
    expect(document.querySelector('a[href="/app/customers/new"]')).toBeNull();
  });

  it('le personnel garde la recherche dans les fiches de l’agence', async () => {
    api.sur('GET', '/api/properties', { data: [BIEN], meta: { total: 1 } });
    rendre(<CreateLeaseForm propertyId={12} personnel />);

    await waitFor(() => expect(api.appels('/api/customers').length).toBeGreaterThan(0));
    expect(api.appels(OPTIONS)).toHaveLength(0);
  });
});
