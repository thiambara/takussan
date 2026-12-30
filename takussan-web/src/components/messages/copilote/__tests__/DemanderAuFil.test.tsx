/** « Demander au fil » : ce que la réponse dit de sa lecture (TCK-3161), l'avis déjà donné et la seconde question (TCK-3165). */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

let signaler: () => void = () => undefined;
vi.mock('@/lib/temps-reel/hooks', () => ({ useSignal: (_cible: unknown, rappel: () => void) => void (signaler = rappel), useIntervalleDeRelecture: () => false }));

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

describe('TCK-3165 — l’avis déjà donné ne se redemande pas', () => {
  it('décidée : « Merci », aucun bouton ; en attente : « Utile » et « Pas utile »', async () => {
    api.sur('GET', ETAT, reponsePrete({}, { decision: 'accepted' }));
    const { unmount } = ouvrir();
    expect((await screen.findByTestId('reponse-de-l-assistant')).textContent).toContain('Merci pour votre avis');
    expect(screen.queryByRole('button', { name: 'Utile' })).toBeNull();
    unmount();

    api.sur('GET', ETAT, reponsePrete({}, { decision: null }));
    ouvrir();
    expect(await screen.findByRole('button', { name: 'Pas utile' })).toBeTruthy();
  });
});

describe('TCK-3165 — une question posée pendant une autre', () => {
  const champ = () => screen.getByRole<HTMLInputElement>('textbox');

  it.each([
    ['fr', 'Une question est déjà en cours.'],
    ['en', 'A question is already in progress.'],
  ] as const)('%s : le refus se dit, la saisie reste, et la phrase part quand l’autre question a sa réponse', async (locale, phrase) => {
    let etat = etatDeLaQuestion({ statut: 'aucun' });
    api.sur('GET', ETAT, () => etat);
    api.refuser('POST', `${ETAT}/question`, 409, { code: 'copilote.question_en_cours', message: 'x' });
    ouvrir(locale);
    await api.auRepos();
    fireEvent.change(champ(), { target: { value: 'Seconde ?' } });
    etat = etatDeLaQuestion({ statut: 'en_cours' }); // posée depuis un autre onglet
    fireEvent.submit(champ().closest('form')!);

    expect(await screen.findByText(phrase)).toBeTruthy();
    await api.auRepos();
    expect(screen.getByText(phrase)).toBeTruthy();
    expect(champ().value).toBe('Seconde ?');
    expect(screen.queryByText(/n’a pas pu répondre|could not answer/)).toBeNull();

    etat = reponsePrete();
    act(() => signaler());
    await waitFor(() => expect(screen.queryByText(phrase)).toBeNull());
    expect(await screen.findByTestId('reponse-de-l-assistant')).toBeTruthy();
    expect(champ().value).toBe('Seconde ?');
  });

  it('un autre refus garde la phrase d’échec', async () => {
    api.sur('GET', ETAT, etatDeLaQuestion({ statut: 'aucun' }));
    api.refuser('POST', `${ETAT}/question`, 403, { code: 'copilote.indisponible', message: 'x' });
    ouvrir();
    await api.auRepos();
    fireEvent.change(champ(), { target: { value: 'Quoi ?' } });
    fireEvent.submit(champ().closest('form')!);
    expect(await screen.findByText(/n’a pas pu répondre/)).toBeTruthy();
    expect(screen.queryByText('Une question est déjà en cours.')).toBeNull();
  });
});

/** TCK-3918 (P336.02) — reçue, la question a quitté le champ, sans attendre l'état relu ; la suivante, tapée entre-temps, reste. */
describe('TCK-3918 — la question partie quitte le champ, la suivante reste', () => {
  const champ = () => screen.getByRole<HTMLInputElement>('textbox');

  it.each([
    ['rien de tapé entre-temps', 'Quel loyer ?', ''],
    ['une question à la suite', 'Quel loyer ? Et la caution ?', 'Et la caution ?'],
    ['une autre question', 'Et la caution ?', 'Et la caution ?'],
  ])('%s', async (_cas, tape, garde) => {
    let lectures = 0;
    let rendreLEtat = () => {};
    const etat = new Promise<void>((fin) => (rendreLEtat = fin));
    api.sur('GET', ETAT, async () => {
      lectures += 1;
      if (lectures > 1) await etat;
      return etatDeLaQuestion({ statut: 'aucun' });
    });
    let recevoir = () => {};
    const envoi = new Promise<void>((fin) => (recevoir = fin));
    api.sur('POST', `${ETAT}/question`, async () => {
      await envoi;
      return {};
    });
    ouvrir();
    await waitFor(() => expect(lectures).toBe(1));
    fireEvent.change(champ(), { target: { value: 'Quel loyer ?' } });
    fireEvent.submit(champ().closest('form')!);
    fireEvent.change(champ(), { target: { value: tape } });
    await act(async () => recevoir());

    await waitFor(() => expect(lectures).toBe(2));
    await waitFor(() => expect(champ()).toHaveValue(garde));
    await act(async () => rendreLEtat());
  });
});
