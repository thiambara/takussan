/**
 * P323.02 — le titulaire changé, ou l'agent changé en lot, le panneau « Agent principal » se relit : sans agent actif, c'est
 * le titulaire qui répond, et l'avertissement « aucun numéro » se juge sur lui. Composants réels, API simulée.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { PaginatedResponse } from '@/types/api';
import type { PropertyListItem } from '@/types/property';

import { ChangerLeTitulaire } from '../ChangerLeTitulaire';
import { PropertyCollaboratorsPanel } from '../PropertyCollaboratorsPanel';
import { PropertyList } from '../PropertyList';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/hooks/useCan', () => ({ useCan: () => ({ can: true, isLoading: false }) }));
const lot = vi.hoisted(() => vi.fn());
vi.mock('@/app/actions/dashboard-properties', () => ({ bulkAssignPropertiesAction: (...a: unknown[]) => lot(...a) }));

const api = doublerLApi();
const COLLABORATEURS = '/api/properties/42/collaborators';
const SANS_NUMERO = /Aucun numéro ne s'affiche sur l'annonce/;
let numero = false;
const page = <T,>(data: T[]) => ({ data, meta: { current_page: 1, last_page: 1, per_page: 100, total: data.length } });

api.sur('GET', COLLABORATEURS, () => ({
  data: [],
  primary_contact: { user_id: 9, collaborator_id: null, designated_collaborator_id: null, source: 'owner', has_phone: numero },
  can_designate: true,
}));
api.sur('GET', '/api/owners', page([{ id: 501, user_id: 71, metadata: null, user: { id: 71, first_name: 'Awa', last_name: 'Diop', email: null } }]));
api.sur('GET', '/api/properties/42/owner-transfer', {
  data: { property_id: 42, current_owner: { id: 9, name: 'Agent Fall' }, new_owner: { id: 71, name: 'Awa Diop' }, leases_moving: [], leases_staying: [] },
});
api.sur('PUT', '/api/properties/42/owner', () => {
  numero = !numero;
  return { data: { property_id: 42, user_id: 71, leases_moved: [], leases_kept: [] } };
});

describe('P323.02 — le contact de l’annonce après un transfert', () => {
  beforeEach(() => lot.mockReset());

  it.each([
    ['vers un bailleur sans numéro → l’avertissement paraît', true],
    ['vers un bailleur qui a un numéro → l’avertissement disparaît', false],
  ])('%s', async (_nom, avant) => {
    numero = avant;
    rendre(
      <ToastProvider>
        <ChangerLeTitulaire propertyId={42} agencyId={3} />
        <PropertyCollaboratorsPanel propertyId={42} />
      </ToastProvider>,
    );
    await screen.findByTestId('primary-contact-source');
    expect(screen.queryAllByText(SANS_NUMERO)).toHaveLength(avant ? 0 : 1);

    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: 'Changer le titulaire' }));
    await waitFor(() => expect(screen.queryByText('Chargement des bailleurs…')).toBeNull());
    await u.click(await screen.findByRole('combobox', { name: 'Nouveau titulaire' }));
    await u.click(await screen.findByRole('option', { name: 'Awa Diop' }));
    const confirmer = screen.getByRole('button', { name: 'Confirmer le changement' });
    await waitFor(() => expect(confirmer).toBeEnabled());
    await u.click(confirmer);

    await waitFor(() => expect(screen.queryAllByText(SANS_NUMERO)).toHaveLength(avant ? 1 : 0));
  });

  it('l’agent changé en lot → le panneau des biens touchés se relit, d’après la réponse', async () => {
    numero = true;
    lot.mockImplementation(async () => {
      numero = false;
      return { ok: true, data: { updated: 1, updated_ids: [42], unchanged: 0, unchanged_ids: [], failed: [] } };
    });
    const bien = { id: 42, title: 'Villa Almadies', slug: 'villa', status: 'available', visibility: 'public' } as unknown as PropertyListItem;
    rendre(
      <ToastProvider>
        <PropertyList page={page([bien]) as unknown as PaginatedResponse<PropertyListItem>} currentUserId={1} agentOptions={[{ id: 9, name: 'Sokhna Sène' }]} />
        <PropertyCollaboratorsPanel propertyId={42} />
      </ToastProvider>,
    );
    await screen.findByTestId('primary-contact-source');
    const u = userEvent.setup();
    await u.click(screen.getByRole('checkbox', { name: /Villa Almadies/ }));
    await u.click(screen.getByRole('combobox', { name: 'Agent responsable…' }));
    await u.click(await screen.findByRole('option', { name: 'Sokhna Sène' }));
    await u.click(screen.getByRole('button', { name: "Changer l'agent responsable" }));
    expect(await screen.findByText(SANS_NUMERO)).toBeInTheDocument();
  });
});
