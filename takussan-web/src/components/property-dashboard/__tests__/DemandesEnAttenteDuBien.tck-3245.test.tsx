import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { deletePropertyAction } from '@/app/actions/dashboard-properties';
import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { TOUS_LES_GESTES_DU_BIEN } from '@/test/gestes-du-bien';
import { rendre } from '@/test/rendu';
import type { PropertyListItem } from '@/types/property';
import { PropertyRowActions } from '../PropertyRowActions';

/**
 * TCK-3245 (P267.06, décision du porteur) — à la suppression d'un bien, le dialogue dit combien de demandes en attente il
 * porte, sans bloquer.
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/app/actions/dashboard-properties', () => ({
  deletePropertyAction: vi.fn(async () => ({ ok: true })),
  duplicatePropertyAction: vi.fn(),
  updatePropertyStatusAction: vi.fn(),
  updatePropertyVisibilityAction: vi.fn(),
}));
vi.mock('@/components/ui/toast', async (original) => ({
  ...(await original<typeof import('@/components/ui/toast')>()),
  useToast: () => ({ add: vi.fn() }),
}));

const api = doublerLApi();
api.sur('GET', '/api/me/capabilities', { data: { agency_id: 1, capabilities: [] } });

const A = fr.propertyDashboard.actions;
const BIEN = { id: 47, title: 'Studio à Ouakam', slug: 'studio-ouakam', status: 'available', visibility: 'public', abilities: TOUS_LES_GESTES_DU_BIEN };

async function ouvrir() {
  const user = userEvent.setup();
  rendre(<PropertyRowActions property={BIEN as unknown as PropertyListItem} layout="menu" />);
  expect(api.appels('/api/bookings')).toHaveLength(0);
  await user.click(screen.getByRole('button', { name: A.moreFor.replace('{title}', BIEN.title) }));
  await user.click(await screen.findByRole('menuitem', { name: A.delete }));
  await screen.findByRole('dialog', { name: A.deleteTitle });
  await waitFor(() => expect(api.appels('/api/bookings')).toHaveLength(1));
  return user;
}

const compter = (total: number) => api.sur('GET', '/api/bookings', { data: [], meta: { current_page: 1, last_page: 1, per_page: 1, total } });

it('dit le nombre de demandes en attente de CE bien, et la suppression part quand même', async () => {
  compter(3);
  const user = await ouvrir();

  expect(await screen.findByRole('status')).toHaveTextContent('3 demandes en attente portent sur ce bien.');
  const { requete } = api.appels('/api/bookings')[0]!;
  expect([requete.get('filter[property_id]'), requete.get('filter[status]')]).toEqual(['47', 'pending']);

  await user.click(screen.getByRole('button', { name: A.delete }));
  await waitFor(() => expect(deletePropertyAction).toHaveBeenCalledWith(47, null));
});

it('sans demande en attente, ne dit rien', async () => {
  compter(0);
  await ouvrir();
  expect(screen.queryByRole('status')).toBeNull();
});

it('un compte illisible se dit, sans bloquer', async () => {
  api.refuser('GET', '/api/bookings', 500, { message: 'panne' });
  await ouvrir();
  expect(await screen.findByText(A.deletePendingUnread)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: A.delete })).toBeEnabled();
});
