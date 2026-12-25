/** Les garants d'une candidature. P306.04 — en retirer un : où va le focus, et la phrase lue. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { Booking } from '@/types/booking';

import { GarantsDeLaCandidature } from '../garants';

const api = doublerLApi();
const RETRAIT = '/api/bookings/4/guarantors/9';
const booking = {
  id: 4,
  guarantors: [
    { id: 9, first_name: 'Ibrahima', last_name: 'Dieng', relationship_to_tenant: 'son frère' },
    { id: 10, first_name: 'Awa', last_name: 'Ba', relationship_to_tenant: null },
  ],
} as unknown as Booking;

const retirer = () => screen.getByRole('button', { name: /Ibrahima Dieng/ });
const ajouter = () => screen.getByRole('button', { name: 'Ajouter un garant' });
const retraits = () => api.appels().filter((a) => a.methode === 'DELETE');

it('P306.04 — garant retiré : le focus va à « Ajouter un garant », la phrase est lue, un second retrait ne part pas', async () => {
  api.sur('DELETE', RETRAIT, {});
  rendre(<GarantsDeLaCandidature booking={booking} />);
  const user = userEvent.setup();
  retirer().focus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(ajouter()).toHaveFocus());
  expect(screen.getByText('Garant retiré').closest('[role="status"]')).not.toBeNull();
  await user.keyboard('{Enter}');
  expect(retraits()).toHaveLength(1);
});

it('P306.04 — retrait refusé : le focus reste sur la croix, aucune phrase', async () => {
  api.refuser('DELETE', RETRAIT, 409, { message: 'non' });
  rendre(<GarantsDeLaCandidature booking={booking} />);
  const user = userEvent.setup();
  retirer().focus();
  await user.keyboard('{Enter}');
  await screen.findByRole('alert');
  expect(retirer()).toHaveFocus();
  expect(screen.queryByText('Garant retiré')).toBeNull();
});
