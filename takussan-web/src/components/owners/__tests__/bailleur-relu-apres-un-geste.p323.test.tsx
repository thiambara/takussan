/**
 * P323.03 — la liste des bailleurs, déjà visitée, l'emporte sur la page serveur qu'on rouvre (`initialData` ne remplit qu'une
 * clé vide) : un geste fait sur la fiche doit la périmer. Composants réels montés tour à tour sur le même cache, avec la
 * fraîcheur de l'application ; l'API est simulée.
 */
import type { ReactNode } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import type { OwnerProfileDetail, PageDuCarnet } from '@/lib/queries/owners';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { FicheDuBailleur } from '../fiche/FicheDuBailleur';
import { OwnersList } from '../OwnersList';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/messages/BrouillonDirect', () => ({ BrouillonDirect: () => null }));
vi.mock('@/components/payments/CreatePayoutDialog', () => ({
  CreatePayoutDialog: (p: { open: boolean; onCreated: () => void }) => (p.open ? <button onClick={p.onCreated}>reversement créé</button> : null),
}));

const api = doublerLApi();
api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });
let statut = 'active';
let reste = 3_117_369;
const carnet = () =>
  ({
    data: [
      {
        id: 5, agency_id: 7, user_id: 9, status: statut, created_at: null, rib_masked: null, tax_id_masked: null, id_document_number_masked: null,
        metadata: { owner_type: 'individual', first_name: 'Mouhamed', last_name: 'Sène' }, user: { id: 9, first_name: 'Mouhamed', last_name: 'Sène', email: null },
        contact_phone: null, contact_email: null, properties_count: 0, occupied_properties_count: 0, remaining_to_pay: reste, collected_this_month: 0, last_payout_at: null,
      },
    ],
    meta: { total: 1, current_page: 1, last_page: 1, per_page: 20 },
  }) as unknown as PageDuCarnet;
const FICHE = {
  id: 5, user_id: 9, agency_id: 7, status: 'active', joined_at: null, owner_type: 'individual', company_name: null, pending_invitation_id: null,
  contact: { first_name: 'Mouhamed', last_name: 'Sène', full_name: 'Mouhamed Sène', email: null, phone: null }, properties_count: 0, occupied_properties_count: 0,
  figures: { period: '2026-12', currency: 'XOF', collected: 0, commission: 0, paid_out: 0, remaining_to_pay: 3_117_369 }, balance: { remaining_to_pay: 3_117_369, as_of: '2026-12-26' },
  last_payout: null, next_payout: null, works_approval_threshold: null, agency_commission_rate: 10, lease_commission_rates: [], rib_masked: null, tax_id_masked: null, id_document_number_masked: null,
} as unknown as OwnerProfileDetail;

api.sur('GET', '/api/owners', () => carnet() as unknown as object);
api.sur('GET', '/api/owners/5/departure', { data: { blocking: {}, balance: { remaining_to_pay: 0, as_of: '2026-12-26' }, can_depart: true } });
api.sur('POST', '/api/agencies/7/team/9/suspend', () => {
  statut = 'blocked';
  return { data: {} };
});
api.sur('DELETE', '/api/owners/5', () => {
  statut = 'inactive';
  return { data: {} };
});

const liste = () => <OwnersList agencyId={7} canInvite initialData={carnet()} lienVersLaFiche lectureArgent />;
const fiche = (
  <FicheDuBailleur
    owner={FICHE} period="2026-12" moisCourant="2026-12" biens={[]} agencyId={7}
    droits={{ plafond: true, reversement: true, suspension: true, depart: true, sensible: true } as never}
  />
);

/** La liste, puis la fiche et son geste, puis la liste de nouveau : un seul cache, frais cinq minutes. */
async function parcourir(geste: (u: UserEvent) => Promise<void>) {
  const ecran = (contenu: ReactNode, cle: string) => <ToastProvider key={cle}>{contenu}</ToastProvider>;
  const { client, rerender } = rendre(ecran(liste(), 'a'));
  client.setDefaultOptions({ queries: { retry: false, staleTime: 5 * 60_000 } });
  await api.auRepos();
  const lues = api.appels('/api/owners').length;
  rerender(ecran(fiche, 'b'));
  await geste(userEvent.setup());
  await api.auRepos();
  rerender(ecran(liste(), 'c'));
  await waitFor(() => expect(api.appels('/api/owners').length).toBeGreaterThan(lues));
  return within(screen.getByRole('table'));
}

describe('P323.03 — la liste des bailleurs après un geste sur la fiche', () => {
  beforeEach(() => {
    statut = 'active';
    reste = 3_117_369;
  });

  it('suspendu sur la fiche → « Suspendu » dans la liste', async () => {
    const table = await parcourir(async (u) => {
      await u.click(await screen.findByRole('button', { name: 'Suspendre l’accès' }));
      await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Suspendre/ }));
      await waitFor(() => expect(statut).toBe('blocked'));
    });
    expect(await table.findByText('Suspendu')).toBeInTheDocument();
  });

  it('retiré de l’agence → il n’est plus « Actif » dans la liste', async () => {
    const table = await parcourir(async (u) => {
      await u.click(await screen.findByRole('button', { name: 'Retirer de l’agence' }));
      const dialogue = within(await screen.findByRole('dialog'));
      await u.click(await dialogue.findByRole('button', { name: 'Retirer de l’agence' }));
      await waitFor(() => expect(statut).toBe('inactive'));
    });
    await waitFor(() => expect(table.queryByText('Actif')).toBeNull());
  });

  it('un reversement créé depuis la fiche → « Reste à verser » suit', async () => {
    const table = await parcourir(async (u) => {
      await u.click((await screen.findAllByRole('button', { name: 'Créer le reversement' }))[0]!);
      reste = 250_000;
      await u.click(await screen.findByRole('button', { name: 'reversement créé' }));
    });
    expect(await table.findByText(/^250\s000/)).toBeInTheDocument();
  });
});
