/**
 * ADR-0150 § 4 (P323.06) — une liste amorcée par le serveur garde la lecture la plus récente. `initialData` ne remplit qu'un
 * cache vide : la page rouverte, relue au serveur, laissait à l'écran la liste d'avant ; et une page rejouée par le routeur
 * passait pour lue à l'instant. Vraies listes, API simulée, fraîcheur de l'application.
 */
import type { ReactElement } from 'react';
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

import { OwnersList } from '@/components/owners/OwnersList';
import { ServiceProvidersList } from '@/components/service-providers/ServiceProvidersList';
import { ToastProvider } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/messages/BrouillonDirect', () => ({ BrouillonDirect: () => null }));

const api = doublerLApi();
api.parDefaut({ data: [] });
const MINUTE = 60_000;

const page = (nom: string) =>
  ({
    data: [
      {
        id: 5, agency_id: 7, user_id: 9, status: 'active', created_at: null, rib_masked: null, tax_id_masked: null, id_document_number_masked: null, metadata: { owner_type: 'individual', first_name: nom, last_name: 'Sène' },
        user: { id: 9, first_name: nom, last_name: 'Sène', email: null }, contact_phone: null, contact_email: null, properties_count: 0, occupied_properties_count: 0, remaining_to_pay: null, collected_this_month: null, last_payout_at: null,
        specialties: [], company_name: `${nom} Sène`, rating_average: null, service_areas: [], pending_invitation_id: null,
      },
    ],
    meta: { total: 1, current_page: 1, last_page: 1, per_page: 20 },
  }) as never;

const LISTES = [
  { liste: 'des bailleurs', chemin: '/api/owners', ecran: (nom: string, lueA: number) => <OwnersList agencyId={7} canInvite={false} initialData={page(nom)} lueA={lueA} /> },
  { liste: 'des prestataires', chemin: '/api/agencies/7/service-providers', ecran: (nom: string, lueA: number) => <ServiceProvidersList agencyId={7} canInvite={false} initialData={page(nom)} lueA={lueA} /> },
];

describe.each(LISTES)('la liste $liste', ({ chemin, ecran }) => {
  /** Un cache frais cinq minutes, qui survit au démontage de l'écran, comme celui de l'application. */
  const ouvrir = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5 * MINUTE } } });
    const cadre = (ui: ReactElement, cle: string) => <QueryClientProvider client={client} key={cle}><ToastProvider>{ui}</ToastProvider></QueryClientProvider>;
    return cadre;
  };

  it('rouverte avec une page plus récente que le cache : la page neuve se lit', async () => {
    const cadre = ouvrir();
    const maintenant = Date.now();
    const { rerender } = rendre(cadre(ecran('Ancien', maintenant - 2 * MINUTE), 'a'));
    expect((await screen.findAllByText(/Ancien/)).length).toBeGreaterThan(0);
    rerender(cadre(ecran('Neuf', maintenant), 'b'));
    await waitFor(() => expect(screen.queryAllByText(/Neuf/).length).toBeGreaterThan(0));
    expect(screen.queryByText(/Ancien/)).toBeNull();
    await api.auRepos();
    expect(api.appels(chemin)).toHaveLength(0);
  });

  it('rouverte avec une page plus ancienne que le cache : le cache reste', async () => {
    const cadre = ouvrir();
    const maintenant = Date.now();
    const { rerender } = rendre(cadre(ecran('Neuf', maintenant), 'a'));
    await screen.findAllByText(/Neuf/);
    rerender(cadre(ecran('Ancien', maintenant - 2 * MINUTE), 'b'));
    await api.auRepos();
    expect(screen.queryByText(/Ancien/)).toBeNull();
    expect(screen.getAllByText(/Neuf/).length).toBeGreaterThan(0);
  });

  it('une page lue il y a plus de cinq minutes, rejouée par le routeur, se relit', async () => {
    api.sur('GET', chemin, () => page('Neuf') as object);
    rendre(ouvrir()(ecran('Ancien', Date.now() - 10 * MINUTE), 'a'));
    await waitFor(() => expect(screen.queryAllByText(/Neuf/).length).toBeGreaterThan(0));
  });
});
