/** « Demander au fil » : ce que la réponse dit de sa lecture (TCK-3161, P261.06). */
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

vi.mock('@/lib/temps-reel/hooks', () => ({ useSignal: () => undefined, useIntervalleDeRelecture: () => false }));

const { DemanderAuFil } = await import('../DemanderAuFil');

const api = doublerLApi();
const ETAT = '/api/conversations/42/copilote';

function etatDeLaQuestion(question: object) {
  return { data: { conversation_id: 42, sortes: { question } } };
}

function reponsePrete(proposition: object = {}, suite: object = {}) {
  return etatDeLaQuestion({
    statut: 'prete',
    suggestion_id: 55,
    proposition: { question: 'Quel loyer ?', reponse: 'Les messages lus ne le disent pas.', sources: [], ...proposition },
    ...suite,
  });
}

function ouvrir(locale: 'fr' | 'en' = 'fr') {
  return rendre(
    <DemanderAuFil conversationId={42} ouvert onOuvertChange={vi.fn()} onVersLeComposeur={vi.fn()} heureDe={() => null} onAllerAuMessage={vi.fn()} />,
    { locale },
  );
}

describe('TCK-3161 — une lecture coupée se dit sous la réponse', () => {
  it.each([
    ['fr', 'L’assistant n’a lu que les 300 derniers messages.'],
    ['en', 'The assistant only read the last 300 messages.'],
  ] as const)('%s : la ligne nomme le nombre de messages lus', async (locale, phrase) => {
    api.sur('GET', ETAT, reponsePrete({ messages_lus: 300, premier_message_lu_id: 8, plus_anciens_non_lus: true }));
    ouvrir(locale);
    expect((await screen.findByTestId('reponse-de-l-assistant')).textContent).toContain(phrase);
  });

  it.each([
    ['tout le fil a été lu', { messages_lus: 12, premier_message_lu_id: 1, plus_anciens_non_lus: false }],
    ['la proposition date d’avant', {}],
  ])('%s : aucune ligne', async (_cas, lecture) => {
    api.sur('GET', ETAT, reponsePrete(lecture));
    ouvrir();
    expect((await screen.findByTestId('reponse-de-l-assistant')).textContent).not.toContain('n’a lu que');
  });
});
