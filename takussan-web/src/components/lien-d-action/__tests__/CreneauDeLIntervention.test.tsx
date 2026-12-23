/** « Accepter une intervention et son créneau » par lien (ADR-0132 § 5) : l'heure se lit et part avec le geste (TCK-3113, P253.12). */
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { PageDuLienDAction } from '../PageDuLienDAction';

const api = doublerLApi();
const JETON = 'a'.repeat(64);
const CHEMIN = `/api/a/${JETON}`;
const HEURE = 3_600_000;

async function accepter(scheduled_at: string | null) {
  api.sur('GET', CHEMIN, {
    data: { gesture: 'maintenance_request.accept', state: 'open', object: { scheduled_at, title: 'Fuite', category: 'plumbing', priority: 'high', quarter: 'Medina', city: 'Dakar' } },
  });
  api.sur('POST', CHEMIN, { data: { state: 'done', object: { title: 'Fuite' } } });
  rendre(<PageDuLienDAction jeton={JETON} />);
  const bouton = await screen.findByRole('button', { name: 'Accepter l’intervention' });
  const recap = screen.getByTestId('recap-du-lien').textContent ?? '';
  fireEvent.click(bouton);
  await screen.findByText('C’est fait');
  return { recap, corps: api.appels(CHEMIN).find((a) => a.methode === 'POST')?.corps };
}

describe('<PageDuLienDAction> — le créneau d’une intervention', () => {
  it('à venir : il se lit, et part avec l’acceptation', async () => {
    const creneau = new Date(Date.now() + 72 * HEURE).toISOString();
    const { recap, corps } = await accepter(creneau);
    expect(recap).toMatch(/\d{2}[:h ]+\d{2}/);
    expect(corps).toEqual({ scheduled_at: creneau });
  });

  it('passé : l’acceptation part sans lui, l’API le refuserait', async () => {
    const { corps } = await accepter(new Date(Date.now() - HEURE).toISOString());
    expect(corps).toEqual({});
  });

  it('aucun créneau : rien n’est inventé', async () => {
    const { recap, corps } = await accepter(null);
    expect(recap).not.toMatch(/\d{2}[:h ]+\d{2}/);
    expect(corps).toEqual({});
  });
});
