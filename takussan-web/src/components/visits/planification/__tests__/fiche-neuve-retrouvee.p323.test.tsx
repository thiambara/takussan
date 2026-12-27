/**
 * P323.04 — une recherche faite avant la création d'une fiche, refaite après : la fiche neuve y paraît. Une création ou une
 * modification passe par une action serveur, qui ne relit que la page : les choix, lus au navigateur, gardaient la réponse
 * d'avant cinq minutes. Composants réels montés tour à tour sur le même cache, avec la fraîcheur de l'application.
 */
import type { ReactNode } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { CreationDuClient } from '@/components/customer-form/creation/CreationDuClient';
import { CreationRapideDuLocataire } from '@/components/leases/creation/CreationRapideDuLocataire';
import { PropertyRowActions } from '@/components/property-dashboard/PropertyRowActions';
import { ToastProvider } from '@/components/ui/toast';
import { useLeaseCustomerOptions, useLeasePropertyOptions } from '@/lib/queries/leases';
import { doublerLApi } from '@/test/api-simulee';
import { TOUS_LES_GESTES_DU_BIEN } from '@/test/gestes-du-bien';
import { rendre } from '@/test/rendu';
import type { PropertyListItem } from '@/types/property';

import { ChoixDuBien, ChoixDuClient } from '../PiecesDeLaPlanification';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/hooks/useCan', () => ({ useCan: () => ({ can: false, isLoading: false }) }));

const base = vi.hoisted(() => ({ clients: [] as object[], biens: [] as object[], refuser: false }));
const ASTOU = { id: 12, first_name: 'Astou', last_name: 'Mbengue', phone: null, email: null, pipeline_stage: 'prospect', status: 'active', user_id: null, created_at: null };
const VILLA = { id: 42, title: 'Villa Almadies', status: 'available' };
vi.mock('@/app/actions/dashboard-customers', () => ({
  createCustomerAction: () => {
    if (base.refuser) return Promise.resolve({ ok: false, status: 500, message: 'Refusé' });
    base.clients = [ASTOU];
    return Promise.resolve({ ok: true, data: ASTOU });
  },
  updateCustomerAction: vi.fn(),
}));
vi.mock('@/app/actions/dashboard-properties', () => ({
  updatePropertyStatusAction: () => {
    base.biens = [];
    return Promise.resolve({ ok: true, data: { id: 42, status: 'archived' } });
  },
  updatePropertyVisibilityAction: vi.fn(),
  deletePropertyAction: vi.fn(),
}));

const api = doublerLApi();
const page = (data: object[]) => ({ data, meta: { current_page: 1, last_page: 1, per_page: 8, total: data.length } });
api.parDefaut({ data: [] });
api.sur('GET', '/api/customers', () => page(base.clients));
api.sur('GET', '/api/properties', () => page(base.biens));

beforeEach(() => Object.assign(base, { clients: [], biens: [VILLA], refuser: false }));

const choixDuClient = <ChoixDuClient client={null} onChoisir={vi.fn()} sansFiche={false} onSansFiche={vi.fn()} champsSansFiche={null} />;
const choixDuBien = <ChoixDuBien bien={null} onChoisir={vi.fn()} />;
function ChoixDuBail() {
  const clients = useLeaseCustomerOptions('');
  const biens = useLeasePropertyOptions();
  return (
    <>
      <output aria-label="locataires">{(clients.data?.data ?? []).map((c) => c.last_name).join() || 'aucun'}</output>
      <output aria-label="biens">{(biens.data?.data ?? []).map((b) => b.title).join() || 'aucun'}</output>
    </>
  );
}

/** L'écran du choix, celui du geste, celui du choix : un seul cache, frais cinq minutes. */
async function parcourir(choix: ReactNode, geste: ReactNode, agir: (u: UserEvent) => Promise<void>) {
  const u = userEvent.setup();
  const ecran = (contenu: ReactNode, cle: string) => <ToastProvider key={cle}>{contenu}</ToastProvider>;
  const { client, rerender } = rendre(ecran(choix, 'a'));
  client.setDefaultOptions({ queries: { retry: false, staleTime: 5 * 60_000 } });
  await api.auRepos();
  rerender(ecran(geste, 'b'));
  await agir(u);
  await api.auRepos();
  rerender(ecran(choix, 'c'));
  await api.auRepos();
}
async function creerAstou(u: UserEvent) {
  await u.type(await screen.findByLabelText(/Prénom/), 'Astou');
  await u.type(screen.getByLabelText(/^Nom/), 'Mbengue');
  // Les deux créations exigent un contact (P332.04).
  await u.type(screen.getByLabelText('Téléphone'), '77 412 30 56');
  const continuer = screen.queryByRole('button', { name: 'Continuer' });
  if (!continuer) return u.click(screen.getByRole('button', { name: 'Créer le locataire' }));
  await u.click(continuer);
  await u.click(await screen.findByRole('button', { name: 'Compléter plus tard' }));
}
async function archiver(u: UserEvent) {
  await u.click(screen.getByRole('button', { name: /Villa Almadies/ }));
  await u.click(await screen.findByRole('menuitem', { name: 'Archiver' }));
  const dialogue = within(await screen.findByRole('dialog'));
  await waitFor(() => expect(dialogue.getByRole('button', { name: 'Archiver' })).toBeEnabled());
  await u.click(dialogue.getByRole('button', { name: 'Archiver' }));
}
const creation = <CreationDuClient open onClose={vi.fn()} />;
const gestes = <PropertyRowActions property={{ ...VILLA, visibility: 'public', is_online: true, abilities: TOUS_LES_GESTES_DU_BIEN } as unknown as PropertyListItem} layout="menu" />;

it('client créé → proposé par la même recherche de « Planifier une visite »', async () => {
  await parcourir(choixDuClient, creation, creerAstou);
  expect(await screen.findByRole('button', { name: /Astou Mbengue/ })).toBeInTheDocument();
});

it('client créé → proposé comme locataire d’un bail', async () => {
  await parcourir(<ChoixDuBail />, creation, creerAstou);
  expect(await screen.findByLabelText('locataires')).toHaveTextContent('Mbengue');
});

it('locataire créé depuis le bail → proposé par « Planifier une visite »', async () => {
  await parcourir(choixDuClient, <CreationRapideDuLocataire onCree={vi.fn()} onChoisi={vi.fn()} />, async (u) => {
    await u.click(screen.getByRole('button'));
    await creerAstou(u);
  });
  expect(await screen.findByRole('button', { name: /Astou Mbengue/ })).toBeInTheDocument();
});

it('création refusée → rien ne se relit', async () => {
  base.refuser = true;
  await parcourir(choixDuClient, creation, creerAstou);
  expect(api.appels('/api/customers')).toHaveLength(1);
});

it('bien archivé → plus proposé pour une visite', async () => {
  await parcourir(choixDuBien, gestes, archiver);
  await waitFor(() => expect(screen.queryByText('Villa Almadies')).toBeNull());
});

it('bien archivé → plus proposé pour un bail', async () => {
  await parcourir(<ChoixDuBail />, gestes, archiver);
  expect(await screen.findByLabelText('biens')).toHaveTextContent('aucun');
});
