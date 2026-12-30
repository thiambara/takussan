/**
 * TCK-3110 (P252.08) — la connexion perdue vide les présences, et la reconnexion relit le fil chargé : un message
 * modifié pendant la coupure reprend son texte. Faux Echo, vraies requêtes, réseau simulé.
 */
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TempsReelProvider } from '@/lib/temps-reel/TempsReelProvider';
import { instances, reinitialiser } from '@/lib/temps-reel/__tests__/faux-echo';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { ChatView } from '../ChatView';
import { AUTRE, FIL, MOI, message, servirLeFil } from './fil-simule';

vi.mock('laravel-echo', async () => ({ default: (await import('@/lib/temps-reel/__tests__/faux-echo')).FauxEcho }));
vi.mock('pusher-js', () => ({ default: class FauxPusher {} }));

const api = doublerLApi();
const PRESENCE = `presence-sujet.conversation.${FIL}`;
const PRESENT = { name: 'Fatou Wade est dans la conversation' };

beforeEach(() => {
  reinitialiser();
  window.__TAKUSSAN_CONFIG__ = { apiUrl: 'http://api.test', mediaUrl: '', tempsReelUrl: 'ws://127.0.0.1:8081', tempsReelCle: 'cle-dev' };
});
afterEach(() => {
  delete window.__TAKUSSAN_CONFIG__;
});

async function ouvrir() {
  const fil = servirLeFil(api, [message(100, AUTRE, 'Bonjour')]);
  api.sur('POST', '/api/broadcasting/auth', { auth: 'cle-dev:signature' });
  rendre(
    <TempsReelProvider impersonation={false}>
      <ChatView conversationId={FIL} />
    </TempsReelProvider>,
    { compte: { utilisateur: { id: MOI, roles: [] } } },
  );
  await screen.findByText('Bonjour');
  await waitFor(() => expect(instances).toHaveLength(1));
  const echo = instances[0]!;
  act(() => echo.statut('connected'));
  await waitFor(() => expect(echo.canaux.has(PRESENCE)).toBe(true));
  return { fil, echo };
}

describe('la coupure et la reconnexion', () => {
  it('la connexion perdue, plus personne n’est marqué présent ; le retour les repeuple', async () => {
    const { echo } = await ouvrir();
    act(() => echo.canaux.get(PRESENCE)!.membres([MOI, AUTRE]));
    expect(screen.getByRole('img', PRESENT)).toBeInTheDocument();

    act(() => echo.statut('failed'));
    expect(screen.queryByRole('img', PRESENT)).toBeNull();

    act(() => echo.statut('connected'));
    act(() => echo.canaux.get(PRESENCE)!.membres([MOI, AUTRE]));
    expect(screen.getByRole('img', PRESENT)).toBeInTheDocument();
  });

  it('un message modifié pendant la coupure est relu à la reconnexion', async () => {
    const { fil, echo } = await ouvrir();
    act(() => echo.statut('failed'));
    fil.messages[0]!.content = 'Bonjour, corrigé';

    act(() => echo.statut('connected'));

    await screen.findByText('Bonjour, corrigé');
  });
});
