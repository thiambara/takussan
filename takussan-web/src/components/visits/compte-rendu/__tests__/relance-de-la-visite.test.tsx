import type { ReactNode } from 'react';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider, Toaster } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { PropertyVisit } from '@/types/visit';
import { SuiteDeLaVisite } from '../SuiteDeLaVisite';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
// L'en-tête du téléphone est monté par la coque : ici, sa droite (« Passer ») est rendue sur place.
vi.mock('@/components/layout/en-tete-de-la-coque', () => ({ DeclarerEnTete: ({ droite }: { droite?: ReactNode }) => <>{droite}</> }));

/** La relance née d'une visite : posée, retirée, relue. Le client de la visite est le n° 37. */
const api = doublerLApi();
const RAPPORT = '/api/property-visits/228/report';

const FAIT = { outcome: 'thinking', objections: [], note: null, follow_up: null, reported_at: '2026-11-07T10:41:00+00:00', reported_by: null };

function visiteDe(v: Partial<PropertyVisit> = {}): PropertyVisit {
  return {
    id: 228,
    property_id: 40,
    status: 'completed',
    scheduled_at: '2026-11-07T10:00:00+00:00',
    completed_at: '2026-11-07T10:35:00+00:00',
    property: { id: 40, title: 'Studio · Yoff', slug: 'studio-yoff' },
    customer: { id: 37, first_name: 'Mouhamed', last_name: 'Diop', phone: '+221771234567' },
    report: FAIT,
    ...v,
  } as PropertyVisit;
}

function ecran(telephone: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: telephone && query.includes('48rem'), media: query, onchange: null, dispatchEvent: () => false,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
  }));
}

function monter(visite: PropertyVisit = visiteDe(), url = '') {
  return rendre(
    <ToastProvider>
      <SuiteDeLaVisite visite={visite} principal={null} reste={null} />
      <Toaster />
    </ToastProvider>,
    { url },
  );
}

beforeEach(() => {
  navigationDeTest.reinitialiser();
  ecran(false);
  api.sur('GET', '/api/properties/40', { data: { id: 40, title: 'Studio · Yoff', slug: 'studio-yoff', contract_type: 'rent', rent_period: 'monthly', is_online: true } });
  api.sur('GET', '/api/customers/37', { data: { id: 37, first_name: 'Mouhamed', pipeline_stage: 'prospect', suggested_stage: null } });
  api.sur('GET', '/api/customers/37/matching-properties', { data: [], meta: { total: 0 } });
  api.sur('GET', '/api/bookings', { data: [], meta: { total: 0 } });
  api.sur('POST', '/api/tasks', { data: { id: 9 } }, 201);
  api.sur('PATCH', RAPPORT, (appel) => ({ data: { ...visiteDe(), report: { ...FAIT, ...(appel.corps as object) } }, suggested_stage: null }));
  api.sur('DELETE', '/api/tasks/9', {});
});
afterEach(() => vi.unstubAllGlobals());

const choixEffaces = () => api.appels(RAPPORT).filter((a) => (a.corps as { follow_up?: unknown }).follow_up === null).length;
const suppressions = () => api.appels('/api/tasks/9').filter((a) => a.methode === 'DELETE').length;

describe('« Annuler » la relance du lendemain (P350.04)', () => {
  /** « Passer » pose la tâche n° 9 ; rend l'utilisateur, le message « Relance posée » affiché. */
  async function passer() {
    ecran(true);
    const user = userEvent.setup();
    monter(visiteDe(), 'etape=et-maintenant');
    await user.click(await screen.findByRole('button', { name: 'Passer' }));
    expect(await screen.findByText('Relance posée pour demain')).toBeInTheDocument();
    return user;
  }
  const annuler = () => screen.findByRole('button', { name: 'Annuler' });
  const panne = () => { throw new ApiError(500, { message: 'Panne' }); };

  it('le choix en échec : la tâche n’est pas supprimée, et « Annuler », rejoué, fait les deux', async () => {
    const user = await passer();
    api.sur('PATCH', RAPPORT, panne);
    await user.click(await annuler());

    expect(await screen.findByText('Panne')).toBeInTheDocument();
    await act(() => api.auRepos());
    expect(suppressions()).toBe(0);
    expect(screen.queryByText('Relance retirée')).toBeNull();

    api.sur('PATCH', RAPPORT, { data: visiteDe(), suggested_stage: null });
    await user.click(await annuler());
    expect(await screen.findByText('Relance retirée')).toBeInTheDocument();
    expect(choixEffaces()).toBe(2);
    expect(suppressions()).toBe(1);
  });

  it('la tâche en échec : « Annuler », rejoué autant de fois qu’il faut, ne renvoie que la suppression', async () => {
    const user = await passer();
    api.sur('DELETE', '/api/tasks/9', panne);
    await user.click(await annuler());
    expect(await screen.findByText('Panne')).toBeInTheDocument();
    await user.click(await annuler());
    await waitFor(() => expect(suppressions()).toBe(2));
    expect(screen.queryByText('Relance retirée')).toBeNull();

    api.sur('DELETE', '/api/tasks/9', {});
    await user.click(await annuler());
    expect(await screen.findByText('Relance retirée')).toBeInTheDocument();
    expect(choixEffaces()).toBe(1);
    expect(suppressions()).toBe(3);
  });

  it('la tâche déjà absente (404) compte pour retirée', async () => {
    const user = await passer();
    api.refuser('DELETE', '/api/tasks/9', 404, { message: 'Introuvable' });
    await user.click(await annuler());
    expect(await screen.findByText('Relance retirée')).toBeInTheDocument();
    expect(choixEffaces()).toBe(1);
  });
});
