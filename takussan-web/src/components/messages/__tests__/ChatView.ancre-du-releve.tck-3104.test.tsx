/**
 * TCK-3104 (P252.01) — envoyer un message ne fait pas sauter celui que l'autre vient d'écrire. Vraies requêtes,
 * réseau simulé : le relevé `after_id` repart du dernier message LU au serveur, jamais de la réponse d'un envoi.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { QueryClient } from '@tanstack/react-query';

import { nouveauxMessagesQueryKey } from '@/lib/queries/conversations-cles';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { ChatView } from '../ChatView';
import { AUTRE, FIL, MOI, message, servirLeFil } from './fil-simule';

const api = doublerLApi();
const COMPTE = { utilisateur: { id: MOI, roles: [] } };
const CHAMP = 'Écrivez un message…';

/** Le relevé suivant, sans attendre ses 3 s : ce que `message.created` déclenche. */
async function releve(client: QueryClient) {
  await act(async () => {
    await client.invalidateQueries({ queryKey: nouveauxMessagesQueryKey(FIL) });
  });
}

async function envoyer(texte: string) {
  fireEvent.change(screen.getByPlaceholderText(CHAMP), { target: { value: texte } });
  fireEvent.keyDown(screen.getByPlaceholderText(CHAMP), { key: 'Enter' });
  await screen.findByText(texte, { selector: ':not(textarea)' });
}

const affiches = () => [...document.querySelectorAll('[data-message-id]')].map((el) => Number(el.getAttribute('data-message-id')));
const ancres = () =>
  api.appels(`/api/conversations/${FIL}/messages`).flatMap((a) => (a.requete.get('after_id') === null ? [] : [Number(a.requete.get('after_id'))]));

describe('l’ancre du relevé', () => {
  it('un message arrivé entre le dernier relevé et mon envoi s’affiche au relevé suivant, à sa place', async () => {
    const fil = servirLeFil(api, [message(100, AUTRE, 'Bonjour')]);
    fil.prochainId = 102;
    fil.avantLEnvoi = () => fil.messages.push(message(101, AUTRE, 'Une question'));
    const { client } = rendre(<ChatView conversationId={FIL} />, { compte: COMPTE });
    await screen.findByText('Bonjour');
    await waitFor(() => expect(ancres()).toEqual([100]));

    await envoyer('Ma réponse');
    await releve(client);

    await screen.findByText('Une question');
    expect(affiches()).toEqual([100, 101, 102]);

    // Le relevé a rendu mon message : l'ancre le dépasse, et ne redemande plus les mêmes.
    await waitFor(() => expect(ancres().at(-1)).toBe(102));
  });

  it('le premier message d’un fil vide n’arrête pas le relevé', async () => {
    const fil = servirLeFil(api, []);
    fil.prochainId = 102;
    fil.avantLEnvoi = () => fil.messages.push(message(101, AUTRE, 'Une question'));
    const { client } = rendre(<ChatView conversationId={FIL} />, { compte: COMPTE });
    await waitFor(() => expect(screen.getByPlaceholderText(CHAMP)).toBeInTheDocument());
    await api.auRepos();

    await envoyer('Premier mot');
    await releve(client);

    await screen.findByText('Une question');
    expect(affiches()).toEqual([101, 102]);
  });
});
