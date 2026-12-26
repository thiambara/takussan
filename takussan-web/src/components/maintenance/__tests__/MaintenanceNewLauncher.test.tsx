import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * TCK-1436 (P162.04) — le lanceur d'une demande liste les baux où l'API accepte la demande : `active` ET `terminating`
 * (TCK-1001). TCK-3886 (P332.02) — et il s'ouvre sur le bien de `?property=` que la personne lit, avec ou sans bail.
 */
vi.mock('../MaintenanceForm', () => ({
  MaintenanceForm: ({ propertyId, leaseId }: { propertyId: number; leaseId: number | null }) => (
    <div data-testid="form">{`${propertyId}/${leaseId}`}</div>
  ),
}));

import { MaintenanceNewLauncher } from '../MaintenanceNewLauncher';

const api = doublerLApi();
const bail = (id: number, bien: number, titre: string) => ({ id, status: 'active', property: { id: bien, title: titre } });
const servirLesBaux = (...baux: object[]) =>
  api.sur('GET', '/api/leases', { data: baux, meta: { current_page: 1, last_page: 1, per_page: 100, total: baux.length } });

describe('MaintenanceNewLauncher', () => {
  it('demande les baux actifs et en préavis, et propose le bail en préavis', async () => {
    servirLesBaux({ ...bail(5, 44, 'Villa Ngor'), status: 'terminating' });
    rendre(<MaintenanceNewLauncher />);

    expect((await screen.findByTestId('form')).textContent).toBe('44/5');
    expect(api.appels('/api/leases').map((a) => a.requete.get('filter[status]'))).toEqual(['active,terminating']);
  });

  it('?property= d’un bien vacant ouvre le formulaire sur lui, sans bail, même sans aucun bail en cours', async () => {
    servirLesBaux();
    api.sur('GET', '/api/properties/44', { data: { id: 44, title: 'Villa Ngor' } });
    rendre(<MaintenanceNewLauncher initialPropertyId={44} />);

    expect((await screen.findByTestId('form')).textContent).toBe('44/null');
    expect(screen.getByRole('combobox')).toHaveTextContent('Villa Ngor');
    expect(screen.queryByText("Vous n'avez aucun bail actif")).toBeNull();
  });

  it('avec d’autres biens loués, le bien vacant est choisi et les autres restent au choix', async () => {
    servirLesBaux(bail(1, 7, 'Studio Plateau'), bail(2, 8, 'Appartement Mermoz'));
    api.sur('GET', '/api/properties/44', { data: { id: 44, title: 'Villa Ngor' } });
    rendre(<MaintenanceNewLauncher initialPropertyId={44} />);

    expect((await screen.findByTestId('form')).textContent).toBe('44/null');
    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(await screen.findByRole('option', { name: 'Studio Plateau' }));
    expect(screen.getByTestId('form').textContent).toBe('7/1');
  });

  it('?property= d’un bien loué garde son bail, sans relire le bien', async () => {
    servirLesBaux(bail(1, 7, 'Studio Plateau'), bail(2, 8, 'Appartement Mermoz'));
    rendre(<MaintenanceNewLauncher initialPropertyId={8} />);

    expect((await screen.findByTestId('form')).textContent).toBe('8/2');
    await api.auRepos();
    expect(api.appels('/api/properties/8')).toHaveLength(0);
  });

  it.each([403, 404])('un bien illisible (%i) garde l’écran d’avant', async (statut) => {
    servirLesBaux();
    api.refuser('GET', '/api/properties/44', statut, { message: 'Non' });
    rendre(<MaintenanceNewLauncher initialPropertyId={44} />);

    expect(await screen.findByText("Vous n'avez aucun bail actif")).toBeInTheDocument();
    expect(screen.queryByTestId('form')).toBeNull();
  });

  it('une panne sur le bien se dit et se réessaie, sans prétendre qu’il n’y a aucun bail', async () => {
    servirLesBaux();
    api.refuser('GET', '/api/properties/44', 500, { message: 'Panne' });
    rendre(<MaintenanceNewLauncher initialPropertyId={44} />);

    const reprise = await screen.findByRole('button', { name: 'Réessayer' });
    expect(screen.queryByText("Vous n'avez aucun bail actif")).toBeNull();
    api.sur('GET', '/api/properties/44', { data: { id: 44, title: 'Villa Ngor' } });
    await userEvent.click(reprise);
    expect((await screen.findByTestId('form')).textContent).toBe('44/null');
  });
});
