/**
 * P269.01 (TCK-3265) et P269.11 — « Nouveau bail » quand ses listes ne se lisent pas : l'écran le dit et propose
 * « Réessayer », sans boucle de lecture ni liste « vide ».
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

const PANNE = { message: 'Panne.' };
const BIEN = { id: 12, title: 'Studio Plateau', reference_number: 'REF-012', price: 120_000, currency: 'XOF', user_id: 7 };
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('CreateLeaseForm — ouvert depuis la fiche d’un bien, biens non lus', () => {
  it.each([403, 500])('en %i : l’échec se dit, et la lecture ne boucle pas', async (statut) => {
    // Hors d'`act()`, avec le délai d'une vraie réponse : `act` bride la boucle.
    api.sur(
      'GET',
      '/api/properties',
      async () => {
        await attendre(20);
        return PANNE;
      },
      statut,
    );
    rendre(<CreateLeaseForm propertyId={12} />);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await attendre(400);
    expect(api.appels('/api/properties').length).toBeLessThanOrEqual(2);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('« Réessayer » relit les biens, puis monte le formulaire avec le bien choisi', async () => {
    api.sur('GET', '/api/properties', PANNE, 500);
    rendre(<CreateLeaseForm propertyId={12} />);
    const bouton = await screen.findByRole('button', { name: 'Réessayer' });

    api.sur('GET', '/api/properties', { data: [BIEN], meta: { total: 1 } });
    await userEvent.setup().click(bouton);

    await waitFor(() => expect(screen.getByText('Studio Plateau')).toBeInTheDocument());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('CreateLeaseForm — ses deux sélecteurs, non lus (P269.11, TCK-3285)', () => {
  it('biens en échec : l’échec se dit, sans inviter à créer un bien', async () => {
    api.sur('GET', '/api/properties', PANNE, 500);
    rendre(<CreateLeaseForm />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(/^Aucun bien ne peut encore recevoir de bail/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Créer un bien' })).toBeNull();
  });

  it('locataires en échec : l’échec se dit, sans « Aucun locataire ne correspond »', async () => {
    api.sur('GET', '/api/customers', PANNE, 500);
    rendre(<CreateLeaseForm />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(/^Aucun locataire ne correspond/)).toBeNull();
  });

  it('`?customer=` en panne : le locataire demandé se relit, il n’est pas abandonné', async () => {
    api.sur('GET', '/api/customers/8', PANNE, 500);
    rendre(<CreateLeaseForm customerId={8} />);
    const bouton = await screen.findByRole('button', { name: 'Réessayer' });
    api.sur('GET', '/api/customers/8', { data: { id: 8, first_name: 'Awa', last_name: 'Diop', phone: null, email: null, user_id: 3 } });
    await userEvent.setup().click(bouton);
    await waitFor(() => expect(screen.getAllByText('Awa Diop').length).toBeGreaterThan(0));
  });

  it.each([403, 404])('`?customer=` refusé en %i : écarté sans alerte, comme voulu (TCK-2643)', async (statut) => {
    api.refuser('GET', '/api/customers/8', statut, { message: 'Refus.' });
    rendre(<CreateLeaseForm customerId={8} />);
    await waitFor(() => expect(document.querySelector('#tenant-search')).not.toBeNull());
    await api.auRepos();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
