/**
 * « Accepter une intervention et son créneau » par lien (ADR-0132 § 5) : l'heure se lit (TCK-3113, P253.12), et la date LUE part
 * avec le geste, que l'API compare sans l'écrire (TCK-4044, P354.02).
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { PageDuLienDAction } from '../PageDuLienDAction';

const api = doublerLApi();
const JETON = 'a'.repeat(64);
const CHEMIN = `/api/a/${JETON}`;
const HEURE = 3_600_000;
const CHANGE = 'La date du passage a changé. Relisez-la avant d’accepter.';

function servir(scheduled_at: string | null, state = 'open') {
  api.sur('GET', CHEMIN, {
    data: { gesture: 'maintenance_request.accept', state, object: { scheduled_at, title: 'Fuite', category: 'plumbing', priority: 'high', quarter: 'Medina', city: 'Dakar' } },
  });
}

const corpsEnvoyes = () => api.appels(CHEMIN).filter((a) => a.methode === 'POST').map((a) => a.corps);
const recap = () => screen.getByTestId('recap-du-lien').textContent ?? '';
const bouton = () => screen.findByRole('button', { name: 'Accepter l’intervention' });

async function accepter(scheduled_at: string | null) {
  servir(scheduled_at);
  api.sur('POST', CHEMIN, { data: { state: 'done', object: { title: 'Fuite' } } });
  rendre(<PageDuLienDAction jeton={JETON} />);
  const b = await bouton();
  const lu = recap();
  fireEvent.click(b);
  await screen.findByText('C’est fait');
  return lu;
}

describe('<PageDuLienDAction> — le créneau d’une intervention', () => {
  it.each([
    ['à venir', 72 * HEURE],
    ['passé', -HEURE],
  ])('%s : il se lit, et part comme la date lue, jamais comme un créneau proposé', async (_, ecart) => {
    const creneau = new Date(Date.now() + ecart).toISOString();
    expect(await accepter(creneau)).toMatch(/\d{2}[:h ]+\d{2}/);
    expect(corpsEnvoyes()).toEqual([{ expected_scheduled_at: creneau }]);
  });

  it('aucun créneau : l’acceptation dit qu’aucune date n’a été lue', async () => {
    expect(await accepter(null)).not.toMatch(/\d{2}[:h ]+\d{2}/);
    expect(corpsEnvoyes()).toEqual([{ expected_scheduled_at: null }]);
  });

  it('changé depuis la lecture : la page relit le lien, montre la date actuelle, et le bouton accepte celle-ci', async () => {
    const lue = new Date(Date.now() + 48 * HEURE).toISOString();
    const actuelle = new Date(Date.now() + 120 * HEURE).toISOString();
    servir(lue);
    api.refuser('POST', CHEMIN, 409, { code: 'maintenance.schedule_changed_since_read', message: 'x' });
    rendre(<PageDuLienDAction jeton={JETON} />);
    const b = await bouton();
    const avant = recap();
    servir(actuelle);
    fireEvent.click(b);

    expect(await screen.findByRole('alert')).toHaveTextContent(CHANGE);
    expect(recap()).not.toBe(avant);
    await waitFor(async () => expect(await bouton()).toBeEnabled());

    api.sur('POST', CHEMIN, { data: { state: 'done', object: { title: 'Fuite' } } });
    fireEvent.click(await bouton());
    await screen.findByText('C’est fait');
    expect(corpsEnvoyes()).toEqual([{ expected_scheduled_at: lue }, { expected_scheduled_at: actuelle }]);
  });

  it('changé, et l’intervention n’attend plus d’acceptation : la relecture le dit, sans bouton', async () => {
    servir(new Date(Date.now() + 48 * HEURE).toISOString());
    api.refuser('POST', CHEMIN, 409, { code: 'maintenance.schedule_changed_since_read', message: 'x' });
    rendre(<PageDuLienDAction jeton={JETON} />);
    const b = await bouton();
    servir(null, 'not_expected');
    fireEvent.click(b);
    expect(await screen.findByTestId('geste-plus-attendu')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
