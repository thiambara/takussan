/**
 * TCK-3896 (P332.07) — « Proposer un créneau » depuis un poste réglé sur Paris : l'heure tapée est celle de DAKAR
 * (TCK-590). Lue au fuseau du poste, 15:00 partait à 13:00 Z, et une heure proche passait pour déjà passée.
 */
process.env.TZ = 'Europe/Paris';

import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { heureMuraleADakar } from '@/lib/visites/heure-de-dakar';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { ProposerUnCreneau } from '../PoserDansLeFil';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/ui/date-time-picker', () => ({
  DateTimePicker: ({ id, value, onValueChange }: { id?: string; value?: string; onValueChange: (v: string) => void }) => (
    <input id={id} value={value ?? ''} onChange={(e) => onValueChange(e.target.value)} />
  ),
}));
vi.mock('../../GroupContextPicker', () => ({
  GroupPropertyPicker: ({ inputId, onChange }: { inputId: string; onChange: (o: unknown) => void }) => (
    <button type="button" id={inputId} onClick={() => onChange({ id: 12, label: 'Appartement Mermoz', detail: null })}>
      choisir le bien
    </button>
  ),
}));

const api = doublerLApi();

async function saisir(moment: string) {
  api.sur('GET', '/api/conversations/7/context', { data: { property: null, lease: null, maintenance: null, customer: { id: 5, full_name: 'Malick Seck' } } });
  api.sur('POST', '/api/property-visits', { data: { id: 99, status: 'confirmed', customer_id: 5 } });
  api.sur('POST', '/api/conversations/7/cards', { data: { id: 500 } });
  rendre(<ProposerUnCreneau conversationId={7} open onOpenChange={() => {}} />, { compte: { utilisateur: { id: 3, roles: ['agent'] } } });
  fireEvent.click(await screen.findByRole('button', { name: 'Bien' }));
  fireEvent.change(screen.getByLabelText('Moment de la visite'), { target: { value: moment } });
}

it('le poste est bien à Paris', () => {
  expect(new Date('2027-07-15T15:00').toISOString()).toBe('2027-07-15T13:00:00.000Z');
});

it('15:00 tapé à Paris part à 15:00, heure de Dakar', async () => {
  await saisir('2027-07-15T15:00');
  const proposer = screen.getByRole('button', { name: 'Proposer ce créneau' });
  await waitFor(() => expect(proposer).toBeEnabled());
  fireEvent.click(proposer);
  await waitFor(() => expect(api.appels('/api/property-visits')).toHaveLength(1));
  expect(api.appels('/api/property-visits')[0]!.corps).toMatchObject({ scheduled_at: '2027-07-15T15:00:00Z' });
});

it('dans 30 minutes à Dakar n’est pas « déjà passé », il y a 30 minutes l’est', async () => {
  await saisir(heureMuraleADakar(new Date(Date.now() + 30 * 60_000)));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Proposer ce créneau' })).toBeEnabled());
  expect(screen.queryByText('Ce moment est déjà passé.')).toBeNull();

  fireEvent.change(screen.getByLabelText('Moment de la visite'), { target: { value: heureMuraleADakar(new Date(Date.now() - 30 * 60_000)) } });
  expect(screen.getByText('Ce moment est déjà passé.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Proposer ce créneau' })).toBeDisabled();
});
