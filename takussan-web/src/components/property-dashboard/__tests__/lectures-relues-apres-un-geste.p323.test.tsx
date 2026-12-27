/**
 * P323.01 et P323.02 — un geste réussi sur un bien périme les lectures que la fiche fait AU NAVIGATEUR : la question de
 * disponibilité, les clients rapprochés, l'agent principal. `router.refresh()` ne relit que la page serveur : ces blocs
 * restaient ceux d'avant le geste. Composants réels montés ensemble ; l'API et les actions serveur sont simulées.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PropertyMatchingCustomers } from '@/components/crm/PropertyMatchingCustomers';
import { ToastProvider } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { TOUS_LES_GESTES_DU_BIEN } from '@/test/gestes-du-bien';
import { rendre } from '@/test/rendu';
import type { PropertyListItem } from '@/types/property';

import { PropertyRowActions } from '../PropertyRowActions';
import { QuestionDeDisponibilite } from '../QuestionDeDisponibilite';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/hooks/useCan', () => ({ useCan: () => ({ can: false, isLoading: false }) }));

/** Ce que l'API rend du bien 42 ; un geste réussi le change, comme `openSince` et `UNOFFERABLE_STATUSES`. */
const etat = vi.hoisted(() => ({ statut: 'available', visibilite: 'public', refuser: false }));
const agir = vi.hoisted(() => (change: Partial<{ statut: string; visibilite: string }>) => {
  if (etat.refuser) return Promise.resolve({ ok: false, message: 'Refusé' });
  Object.assign(etat, change);
  return Promise.resolve({ ok: true, data: { id: 42, status: etat.statut } });
});
vi.mock('@/app/actions/dashboard-properties', () => ({
  updatePropertyStatusAction: (_id: number, statut: string) => agir({ statut }),
  updatePropertyVisibilityAction: (_id: number, visibilite: string) => agir({ visibilite }),
  deletePropertyAction: vi.fn(),
  duplicatePropertyAction: vi.fn(),
}));
vi.mock('@/app/actions/publish-property', () => ({
  publishPropertyAction: () => agir({ visibilite: 'public' }),
  changePropertyStatusAction: (_id: number, statut: string) => agir({ statut }),
}));

const api = doublerLApi();
const QUESTION = '/api/properties/42/availability-check';
const CLIENTS = '/api/properties/42/matching-customers';
const offrable = () => !['rented', 'sold', 'archived'].includes(etat.statut);
api.sur('GET', QUESTION, () => ({ data: { property_id: 42, open: offrable() && etat.visibilite === 'public', asked_at: '2026-12-20T08:00:00Z' } }));
api.sur('GET', CLIENTS, () => {
  const data = offrable() ? [{ id: 3, name: 'Awa Diop', pipeline_stage: null }] : [];
  return { data, meta: { current_page: 1, last_page: 1, per_page: 5, total: data.length } };
});
api.sur('GET', '/api/properties/42/open-requests', { data: { bookings: [], visits: [] } });
api.sur('POST', QUESTION, (appel) => {
  etat.statut = (appel.corps as { answer: string }).answer;
  return { data: { property_id: 42, answer: etat.statut, status: etat.statut } };
});

const BIEN = { id: 42, title: 'Villa Almadies', status: 'available', visibility: 'public', is_online: true, abilities: TOUS_LES_GESTES_DU_BIEN } as unknown as PropertyListItem;
const QUESTION_LUE = 'Ce bien est-il toujours disponible ?';
const CLIENTS_LUS = /1 prospect correspond/;

async function monter() {
  rendre(
    <ToastProvider>
      <PropertyRowActions property={BIEN} layout="menu" />
      <QuestionDeDisponibilite propertyId={42} />
      <PropertyMatchingCustomers propertyId={42} />
    </ToastProvider>,
  );
  await screen.findByText(QUESTION_LUE);
  await screen.findByText(CLIENTS_LUS);
  return userEvent.setup();
}

async function choisir(u: ReturnType<typeof userEvent.setup>, entree: string, confirmer: string) {
  await u.click(screen.getByRole('button', { name: /Villa Almadies/ }));
  await u.click(await screen.findByRole('menuitem', { name: entree }));
  const dialogue = within(await screen.findByRole('dialog'));
  await waitFor(() => expect(dialogue.getByRole('button', { name: confirmer })).toBeEnabled());
  await u.click(dialogue.getByRole('button', { name: confirmer }));
}

describe('P323.01 — un bien sorti de la vitrine', () => {
  beforeEach(() => Object.assign(etat, { statut: 'available', visibilite: 'public', refuser: false }));

  it.each([
    ['Archiver', 'Archiver'],
    ['Loué', 'Passer le bien en « Loué »'],
    ['Vendu', 'Passer le bien en « Vendu »'],
  ])('« %s » → ni question ni compte de clients', async (entree, confirmer) => {
    const u = await monter();
    await choisir(u, entree, confirmer);
    await waitFor(() => expect(screen.queryByText(QUESTION_LUE)).toBeNull());
    await waitFor(() => expect(screen.queryByText(CLIENTS_LUS)).toBeNull());
  });

  it('« Dépublier » → plus de question ; le client correspond encore à un bien privé', async () => {
    const u = await monter();
    await choisir(u, 'Dépublier', 'Dépublier');
    await waitFor(() => expect(screen.queryByText(QUESTION_LUE)).toBeNull());
    await api.auRepos();
    expect(screen.getByText(CLIENTS_LUS)).toBeInTheDocument();
  });

  it('répondre « Il est loué » à la question → plus de compte de clients', async () => {
    const u = await monter();
    await u.click(screen.getByRole('button', { name: 'Il est loué' }));
    await waitFor(() => expect(screen.queryByText(CLIENTS_LUS)).toBeNull());
  });

  it('un geste refusé ne relit rien', async () => {
    const u = await monter();
    etat.refuser = true;
    await choisir(u, 'Dépublier', 'Dépublier');
    await screen.findByText('Refusé');
    await api.auRepos();
    expect(api.appels(QUESTION)).toHaveLength(1);
    expect(api.appels(CLIENTS)).toHaveLength(1);
  });
});
