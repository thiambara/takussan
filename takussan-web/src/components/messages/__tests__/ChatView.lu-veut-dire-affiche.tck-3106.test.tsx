/**
 * TCK-3106 (P252.04) — l'écran dit jusqu'où il a affiché : en marquant le fil lu, et en répondant. Vraies requêtes,
 * réseau simulé ; ce que l'API en fait est éprouvé par `LuVeutDireAfficheTest`.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api';
import { nouveauxMessagesQueryKey } from '@/lib/queries/conversations-cles';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { ChatView } from '../ChatView';
import { AUTRE, FIL, MOI, message, servirLeFil } from './fil-simule';

const api = doublerLApi();
const COMPTE = { utilisateur: { id: MOI, roles: [] } };
const CHAMP = 'Écrivez un message…';

const corps = (methode: string, chemin: string) =>
  api.appels(`/api/conversations/${FIL}/${chemin}`).filter((a) => a.methode === methode).map((a) => a.corps);

describe('jusqu’où le fil est lu', () => {
  it('ouvrir envoie le dernier affiché ; répondre aussi, sans compter le message pas encore affiché', async () => {
    const fil = servirLeFil(api, [message(100, AUTRE, 'Bonjour')]);
    fil.prochainId = 102;
    fil.avantLEnvoi = () => fil.messages.push(message(101, AUTRE, 'Une question'));
    const { client } = rendre(<ChatView conversationId={FIL} />, { compte: COMPTE });
    await screen.findByText('Bonjour');
    await waitFor(() => expect(corps('PUT', 'read')).toEqual([{ last_seen_message_id: 100 }]));

    fireEvent.change(screen.getByPlaceholderText(CHAMP), { target: { value: 'Ma réponse' } });
    fireEvent.keyDown(screen.getByPlaceholderText(CHAMP), { key: 'Enter' });
    await screen.findByText('Ma réponse', { selector: ':not(textarea)' });
    expect(corps('POST', 'messages')).toEqual([{ content: 'Ma réponse', last_seen_message_id: 100 }]);
    // Mon 102 est à l'écran, le 101 de l'autre n'y est pas : rien de plus n'est lu.
    await api.auRepos();
    expect(corps('PUT', 'read')).toHaveLength(1);

    await act(async () => {
      await client.invalidateQueries({ queryKey: nouveauxMessagesQueryKey(FIL) });
    });
    await screen.findByText('Une question');
    await waitFor(() => expect(corps('PUT', 'read').at(-1)).toEqual({ last_seen_message_id: 102 }));
  });

  it('un nouvel essai garde le corps du premier : sa clé d’idempotence est la même', async () => {
    const fil = servirLeFil(api, [message(100, AUTRE, 'Bonjour')]);
    fil.prochainId = 102;
    fil.avantLEnvoi = () => {
      fil.avantLEnvoi = () => {};
      fil.messages.push(message(101, AUTRE, 'Une question'));
      throw new ApiError(500, { message: 'Réponse perdue.' });
    };
    const { client } = rendre(<ChatView conversationId={FIL} />, { compte: COMPTE });
    await screen.findByText('Bonjour');

    fireEvent.change(screen.getByPlaceholderText(CHAMP), { target: { value: 'Ma réponse' } });
    fireEvent.keyDown(screen.getByPlaceholderText(CHAMP), { key: 'Enter' });
    await screen.findByRole('alert');
    await act(async () => {
      await client.invalidateQueries({ queryKey: nouveauxMessagesQueryKey(FIL) });
    });
    await screen.findByText('Une question');

    fireEvent.keyDown(screen.getByPlaceholderText(CHAMP), { key: 'Enter' });
    await screen.findByText('Ma réponse', { selector: ':not(textarea)' });
    const envois = api.appels(`/api/conversations/${FIL}/messages`).filter((a) => a.methode === 'POST');
    expect(envois.map((a) => a.corps)).toEqual([
      { content: 'Ma réponse', last_seen_message_id: 100 },
      { content: 'Ma réponse', last_seen_message_id: 100 },
    ]);
    expect(new Set(envois.map((a) => a.entetes['idempotency-key'])).size).toBe(1);
  });
});
