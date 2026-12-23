/**
 * TCK-3108 (P252.06) — le participant retiré ne garde pas le fil ouvert : au 403 du détail, un état remplace
 * messages et saisie, et le cache du fil est vidé. Faux Echo, vraies requêtes, réseau simulé.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { conversationContextQueryKey, conversationDetailQueryKey, messagesInfiniteQueryKey } from '@/lib/queries/conversations-cles';
import { TempsReelProvider } from '@/lib/temps-reel/TempsReelProvider';
import { instances, reinitialiser, type FauxEcho } from '@/lib/temps-reel/__tests__/faux-echo';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { ChatView } from '../ChatView';
import { AUTRE, FIL, MOI, message, servirLeFil } from './fil-simule';

vi.mock('laravel-echo', async () => ({ default: (await import('@/lib/temps-reel/__tests__/faux-echo')).FauxEcho }));
vi.mock('pusher-js', () => ({ default: class FauxPusher {} }));

const api = doublerLApi();
const COMPTE = { utilisateur: { id: MOI, roles: [] } };
const CHAMP = 'Écrivez un message…';
const PERDU = 'Vous n\'avez plus accès à cette conversation.';

beforeEach(() => {
  reinitialiser();
  window.__TAKUSSAN_CONFIG__ = { apiUrl: 'http://api.test', mediaUrl: '', tempsReelUrl: 'ws://127.0.0.1:8081', tempsReelCle: 'cle-dev' };
});
afterEach(() => {
  delete window.__TAKUSSAN_CONFIG__;
});

async function ouvrir(onQuitter = vi.fn()) {
  const fil = servirLeFil(api, [message(100, AUTRE, 'Bonjour')]);
  api.sur('POST', '/api/broadcasting/auth', { auth: 'cle-dev:signature' });
  const { client } = rendre(
    <TempsReelProvider impersonation={false}>
      <ChatView conversationId={FIL} onQuitter={onQuitter} />
    </TempsReelProvider>,
    { compte: COMPTE },
  );
  await screen.findByText('Bonjour');
  await waitFor(() => expect(instances).toHaveLength(1));
  const echo = instances[0]!;
  act(() => echo.statut('connected'));
  await waitFor(() => expect(echo.canaux.get(`private-sujet.conversation.${FIL}`)?.autorise).toBe(true));
  return { fil, client, echo, onQuitter };
}

function signaler(echo: FauxEcho, canal: string, event: string, seconde: number) {
  act(() => echo.canaux.get(canal)!.emettre('.signal', { subject: `conversation:${FIL}`, event, cursor: `2026-12-22T10:00:0${seconde}.000001Z` }));
}

describe('le participant retiré', () => {
  it('ne voit plus ni messages ni saisie, et revient à la liste', async () => {
    const { fil, client, echo, onQuitter } = await ouvrir();
    fil.refuse = true;
    fil.latenceDuDetail = 60;
    signaler(echo, `private-sujet.conversation.${FIL}`, 'participants.updated', 1);

    await screen.findByText(PERDU);
    expect(screen.queryByText('Bonjour')).toBeNull();
    expect(screen.queryByPlaceholderText(CHAMP)).toBeNull();
    await new Promise((r) => setTimeout(r, 150));
    await api.auRepos();
    expect(screen.getByText(PERDU)).toBeInTheDocument();
    // Vider le détail efface aussi son refus : le fil ne se remonte pas pour autant, et ne relit rien.
    expect(api.appels(`/api/conversations/${FIL}/messages`).filter((x) => x.requete.get('after_id') === null)).toHaveLength(1);
    expect(client.getQueryData(messagesInfiniteQueryKey(FIL))).toBeUndefined();
    expect(client.getQueryData(conversationContextQueryKey(FIL))).toBeUndefined();
    expect(client.getQueryData(conversationDetailQueryKey(FIL))).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Retour aux conversations' }));
    expect(onQuitter).toHaveBeenCalledTimes(1);
  });

  it('retrouve le fil quand il y est réinvité', async () => {
    const { fil, echo } = await ouvrir();
    fil.refuse = true;
    signaler(echo, `private-sujet.conversation.${FIL}`, 'participants.updated', 1);
    await screen.findByText(PERDU);
    await api.auRepos();

    fil.refuse = false;
    const personnel = [...echo.canaux.keys()].find((c) => c.startsWith('private-') && !c.includes('sujet'))!;
    signaler(echo, personnel, 'boite.updated', 2);

    await screen.findByText('Bonjour');
    expect(screen.queryByText(PERDU)).toBeNull();
    expect(screen.getByPlaceholderText(CHAMP)).toBeInTheDocument();
  });
});
