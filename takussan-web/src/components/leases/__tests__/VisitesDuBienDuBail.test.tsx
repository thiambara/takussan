import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { Lease } from '@/types/lease';

import { LeaseSignaturePanel } from '../LeaseSignaturePanel';

/**
 * TCK-3540 (P300.07, validé sur délégation) — avant la signature, l'écran montre les visites à venir du bien et n'annule que
 * celles que l'agent coche, une requête chacune ; aucune n'est cochée d'avance, et un refus se dit sous sa ligne.
 */
vi.mock('@/components/ui/toast', async (original) => ({
  ...(await original<typeof import('@/components/ui/toast')>()),
  useToast: () => ({ add: vi.fn() }),
}));

const api = doublerLApi();
const T = fr.demandesOuvertes.visites;
const VISITES = [
  { id: 11, name: 'Awa Ndiaye', status: 'confirmed', scheduled_at: '2027-01-08T10:00:00+00:00', preferred_window: null },
  { id: 12, name: 'Ibou Sarr', status: 'scheduled', scheduled_at: '2027-01-09T14:00:00+00:00', preferred_window: 'afternoon' },
];
const BAIL = { id: 5, property_id: 47, status: 'draft', signatures: [], can_sign_as: [], can_request_signature: true, can_activate_on_paper: true } as unknown as Lease;

const monter = (visites: unknown[]) => {
  api.sur('GET', '/api/leases/defaults', () => ({ data: { property_id: 47, upcoming_visits: visites } }));
  rendre(<LeaseSignaturePanel lease={BAIL} />);
};

it('les montre, aucune cochée, et n’annule que la cochée', async () => {
  let restantes = VISITES;
  api.sur('GET', '/api/leases/defaults', () => ({ data: { property_id: 47, upcoming_visits: restantes } }));
  api.sur('POST', '/api/property-visits/11/cancel', () => {
    restantes = [VISITES[1]!];
    return { data: {} };
  });
  const user = userEvent.setup();
  rendre(<LeaseSignaturePanel lease={BAIL} />);

  const liste = await screen.findByTestId('visites-avant-signature');
  const { requete } = api.appels('/api/leases/defaults')[0]!;
  expect([requete.get('property_id'), requete.get('lease_id')]).toEqual(['47', '5']);
  const cases = within(liste).getAllByRole('checkbox');
  expect(cases).toHaveLength(2);
  cases.forEach((c) => expect(c).not.toBeChecked());
  expect(within(liste).getByText(/9 janv.*l’après-midi · À confirmer/)).toBeInTheDocument();
  expect(within(liste).getByRole('button', { name: T.annuler })).toBeDisabled();

  await user.click(within(liste).getByRole('checkbox', { name: /Awa Ndiaye/ }));
  await user.click(within(liste).getByRole('button', { name: 'Annuler la visite cochée' }));
  await waitFor(() => expect(within(liste).queryByText(/Awa Ndiaye/)).toBeNull());
  await api.auRepos();
  expect(api.appels().filter((a) => a.methode === 'POST').map((a) => a.chemin)).toEqual(['/api/property-visits/11/cancel']);
  expect(api.appels('/api/property-visits/11/cancel')[0]!.corps).toEqual({ reason: 'Bien déjà attribué' });
  expect(within(liste).getByText(/Ibou Sarr/)).toBeInTheDocument();
});

it('un refus se dit sous sa ligne, qui reste cochée', async () => {
  monter(VISITES);
  api.refuser('POST', '/api/property-visits/12/cancel', 422, { message: 'Cette visite est déjà close.' });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('checkbox', { name: /Ibou Sarr/ }));
  await user.click(screen.getByRole('button', { name: 'Annuler la visite cochée' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Cette visite est déjà close.');
  expect(screen.getByRole('checkbox', { name: /Ibou Sarr/ })).toBeChecked();
});

it('sans visite à venir (renouvellement, vente), rien ne s’affiche', async () => {
  monter([]);
  await api.auRepos();
  expect(api.appels('/api/leases/defaults')).toHaveLength(1);
  expect(screen.queryByTestId('visites-avant-signature')).toBeNull();
});

it('TCK-3606 — dit les séjours confirmés que le bail recouvre, sans fermer la signature', async () => {
  api.sur('GET', '/api/leases/defaults', () => ({
    data: { property_id: 47, upcoming_visits: [], confirmed_stays: [{ id: 9, reference_number: 'BK-9', start_date: '2027-01-05', end_date: '2027-01-10' }] },
  }));
  rendre(<LeaseSignaturePanel lease={BAIL} />);
  const avis = await screen.findByTestId('sejours-sous-le-bail');
  expect(avis).toHaveTextContent('1 séjour confirmé tombe sur les dates de ce bail');
  expect(within(avis).getByRole('link', { name: /BK-9, du 5 janv\. 2027 au 10 janv\. 2027/ })).toHaveAttribute('href', '/app/bookings/9');
  expect(screen.getByRole('button', { name: fr.lease.signature.request })).toBeEnabled();
});
