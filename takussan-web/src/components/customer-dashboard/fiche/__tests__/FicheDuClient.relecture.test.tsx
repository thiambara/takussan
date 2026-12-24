/**
 * TCK-3514 — chaque geste réussi de la fiche client se voit sur la fiche. Deux lectures à relancer : la PAGE
 * serveur (`router.refresh()`), d'où viennent la prochaine action, l'étape et les critères, et les requêtes du
 * navigateur (le fil, les biens correspondants), que la relecture de la page ne touche pas.
 *
 * La fiche entière est montée, avec ses vrais hooks ; seuls sont doublés la feuille de planification (son envoi
 * est le vrai `usePlanVisit`) et le formulaire de la fiche (son succès seul).
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { moduleNavigation } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { CustomerDetail } from '@/types/customer';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/hooks/usePersonnelActif', () => ({ usePersonnelActif: () => true, useAgenceDuPersonnelActif: () => 4 }));
vi.mock('@/components/visits/PlanifierUneVisite', async () => {
  const { usePlanVisit } = await import('@/lib/queries/visits');
  function Feuille({ nom, customer, onPlanifiee }: { nom: string; customer: { id: number }; onPlanifiee?: () => void }) {
    const plan = usePlanVisit();
    const envoyer = () => plan.mutate({ property_id: 9, customer_id: customer.id, scheduled_at: '2030-11-14T10:00:00Z' }, { onSuccess: () => onPlanifiee?.() });
    return <button type="button" onClick={envoyer}>{nom}</button>;
  }
  return {
    PlanifierUneVisite: (p: { customer: { id: number }; onPlanifiee?: () => void }) => <Feuille nom="planifier au bureau" {...p} />,
    PlanifierDialog: (p: { customer: { id: number }; onPlanifiee?: () => void }) => <Feuille nom="planifier au téléphone" {...p} />,
  };
});
vi.mock('@/components/customer-form', () => ({
  CustomerForm: ({ onSuccess }: { onSuccess: () => void }) => <button type="button" onClick={onSuccess}>formulaire enregistré</button>,
}));

import { FicheDuClient } from '../FicheDuClient';

const api = doublerLApi();
const FIL = '/api/customers/7/timeline';
const refresh = moduleNavigation.useRouter().refresh;

const AWA = {
  id: 7,
  first_name: 'Awa',
  last_name: 'Fall',
  email: null,
  phone: '+221706482056',
  status: 'active',
  pipeline_stage: 'prospect',
  created_at: '2026-11-03T10:00:00Z',
  seeking_contract_type: 'rent',
  budget_max: '900000.00',
  seeking_property_types: ['studio'],
  seeking_cities: ['Dakar'],
  seeking_neighborhoods: [],
  next_action: null,
  follow_up: null,
  referent: null,
  user_id: null,
  agency_id: 4,
  origin: null,
  upcoming_visits: [],
  // Un nombre : la fiche telle que l'API la rend au personnel (`lecteurDuPersonnel`), qui note ses contacts.
  visits_count: 0,
  bookings_count: 0,
  leases_count: 0,
  tags: [],
} as unknown as CustomerDetail;

const page = (data: readonly object[], total = data.length) => ({ data, meta: { total, per_page: 20, current_page: 1, last_page: 1 } });

async function monter(customer: CustomerDetail = AWA, url = '') {
  rendre(
    <ToastProvider>
      <FicheDuClient customer={customer} relationships={[]} suggestionsDEtiquettes={[]} notes={[]} peutInviter={false} peutReveler={false} />
    </ToastProvider>,
    { url },
  );
  await api.auRepos();
}

beforeEach(() => {
  vi.mocked(refresh).mockReset();
  api.parDefaut(page([]));
  api.sur('GET', '/api/me/capabilities', { data: { capabilities: [] } });
});

describe('la prochaine action après une visite planifiée (TCK-3514, P298.02)', () => {
  beforeEach(() => {
    api.sur('POST', '/api/property-visits', { data: { id: 3, customer_id: 7 }, sms_sent: false }, 201);
  });

  it('planifiée depuis le bouton du bureau : la page se relit', async () => {
    await monter();
    await userEvent.click(screen.getByRole('button', { name: 'planifier au bureau' }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });

  it('planifiée depuis la barre du téléphone : la page se relit', async () => {
    await monter();
    await userEvent.click(screen.getByRole('button', { name: 'Visite' }));
    await userEvent.click(screen.getByRole('button', { name: 'planifier au téléphone' }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });
});
