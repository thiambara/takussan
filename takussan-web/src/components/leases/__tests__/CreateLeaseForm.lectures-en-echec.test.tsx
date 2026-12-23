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
