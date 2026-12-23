/** « Ce que vous avez manqué » : ce que le résumé dit de sa lecture (TCK-3161), et l'avis déjà donné (TCK-3165). */
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

vi.mock('@/lib/temps-reel/hooks', () => ({ useSignal: () => undefined, useIntervalleDeRelecture: () => false }));

const { CeQueVousAvezManque } = await import('../CeQueVousAvezManque');
const { oublierLesDemandesDuCopilote } = await import('@/lib/queries/copilote');

const api = doublerLApi();
api.sur('POST', '/api/conversations/42/copilote/resume', { data: {} });

function servirLeResume(proposition: object = {}, suite: object = {}) {
  api.sur('GET', '/api/conversations/42/copilote', {
    data: {
      conversation_id: 42,
      sortes: {
        resume: {
          statut: 'prete',
          suggestion_id: 55,
          proposition: {
            depuis_message_id: 3,
            jusqu_a_message_id: 306,
            points: [{ texte: 'Astou Sy repasse jeudi.', message_id: 200, attend_le_lecteur: false }],
            ...proposition,
          },
          ...suite,
        },
      },
    },
  });
}

function ouvrir() {
  return rendre(
    <ul>
      <CeQueVousAvezManque conversationId={42} fenetre={{ nonLus: 304, premierNonLuId: 3 }} heureDe={() => null} onAllerAuMessage={vi.fn()} />
    </ul>,
  );
}

beforeEach(() => oublierLesDemandesDuCopilote());

describe('TCK-3161 — une lecture coupée se dit sous le résumé', () => {
  it('le résumé de la fenêtre demandée s’affiche, avec le nombre de messages lus', async () => {
    servirLeResume({ messages_lus: 200, premier_message_lu_id: 107, plus_anciens_non_lus: true });
    ouvrir();
    expect((await screen.findByTestId('resume-de-l-assistant')).textContent).toContain('L’assistant n’a lu que les 200 derniers messages.');
  });

  it('toute la fenêtre a été lue : aucune ligne', async () => {
    servirLeResume({ messages_lus: 20, premier_message_lu_id: 3, plus_anciens_non_lus: false });
    ouvrir();
    expect((await screen.findByTestId('resume-de-l-assistant')).textContent).not.toContain('n’a lu que');
  });
});

describe('TCK-3165 — l’avis déjà donné ne se redemande pas', () => {
  it('décidé : « Merci », aucun bouton ; en attente : « Utile »', async () => {
    servirLeResume({}, { decision: 'rejected' });
    const { unmount } = ouvrir();
    expect((await screen.findByTestId('resume-de-l-assistant')).textContent).toContain('Merci pour votre avis');
    expect(screen.queryByRole('button', { name: 'Utile' })).toBeNull();
    unmount();

    servirLeResume({}, { decision: null });
    ouvrir();
    expect(await screen.findByRole('button', { name: 'Utile' })).toBeTruthy();
  });
});
