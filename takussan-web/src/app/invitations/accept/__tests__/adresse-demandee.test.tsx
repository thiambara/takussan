import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getToken: async () => null }));

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { AccepterInvitation } from '../AccepterInvitation';

/**
 * TCK-3859 (P329.02, ADR-0033, amendement du 2026-12-26) — un compte ne naît pas sans voie d'entrée : invité par un
 * numéro que les codes ne servent pas, l'invité donne une adresse, demandée quand l'API la réclame.
 */
const api = doublerLApi();
const JETON = 'jeton-abc';
const ACCEPTER = `/api/invitations/${JETON}/accept`;
const CONNEXION = '/api/auth/login';

function creer() {
  fireEvent.click(screen.getByRole('button', { name: 'Créer mon compte et accepter' }));
}

async function remplirPuisCreer() {
  rendre(<AccepterInvitation jeton={JETON} connecte={false} />, { compte: null });
  expect(screen.queryByLabelText('Adresse e-mail')).toBeNull();
  fireEvent.change(screen.getByLabelText('Prénom'), { target: { value: 'Awa' } });
  fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'secret123' } });
  creer();
  return screen.findByLabelText('Adresse e-mail');
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  api.refuser('POST', ACCEPTER, 422, { code: 'invitation.email_required', message: 'Donnez une adresse e-mail.' });
});

describe('<AccepterInvitation> — une adresse demandée par l’API', () => {
  it('le champ paraît avec la phrase de l’API, et un envoi sans adresse ne part pas', async () => {
    const champ = await remplirPuisCreer();

    expect(screen.getByRole('alert')).toHaveTextContent('Donnez une adresse e-mail.');
    await waitFor(() => expect(champ).toBeEnabled());
    creer();
    expect(await screen.findByText('Indiquez votre adresse e-mail.')).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels(ACCEPTER)).toHaveLength(1);
  });

  it('l’adresse part avec le reste, et ouvre la session', async () => {
    const champ = await remplirPuisCreer();
    await waitFor(() => expect(champ).toBeEnabled());
    api.sur('POST', ACCEPTER, { data: { role: 'owner', invitable_id: 3, email: null, phone: '+33612345678' } });
    api.refuser('POST', CONNEXION, 422, { message: 'non' });

    fireEvent.change(champ, { target: { value: ' awa@example.com ' } });
    creer();

    await waitFor(() => expect(api.appels(CONNEXION)).toHaveLength(1));
    expect(api.appels(ACCEPTER)[1].corps).toEqual({
      first_name: 'Awa', last_name: '', password: 'secret123', email: 'awa@example.com',
    });
    expect(api.appels(CONNEXION)[0].corps).toMatchObject({ email: 'awa@example.com', password: 'secret123' });
  });

  it('une adresse déjà prise laisse le champ, et la saisie', async () => {
    const champ = await remplirPuisCreer();
    await waitFor(() => expect(champ).toBeEnabled());
    api.refuser('POST', ACCEPTER, 422, { code: 'invitation.email_taken', message: 'Cette adresse a déjà un compte.' });

    fireEvent.change(champ, { target: { value: 'prise@example.com' } });
    creer();

    expect(await screen.findByText('Cette adresse a déjà un compte.')).toBeInTheDocument();
    expect(screen.getByLabelText('Adresse e-mail')).toHaveValue('prise@example.com');
  });
});
