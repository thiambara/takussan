/**
 * L'envoi depuis un fil (ADR-0155, TCK-3918 / P336.02) : reçu par l'API, le message est parti — la bulle paraît, le champ
 * se vide, sans attendre la relecture de la liste ; ce qui a été tapé pendant l'envoi reste, avec sa destination.
 * Vraies requêtes, réseau simulé.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useConversationsInfinite } from '@/lib/queries/conversations';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { ChatView } from '../ChatView';
import { AUTRE, FIL, MOI, message, servirLeFil } from './fil-simule';

const api = doublerLApi();
const COMPTE = { utilisateur: { id: MOI, roles: ['agent'] } };
const MESSAGES = `/api/conversations/${FIL}/messages`;

/** La colonne de gauche : c'est sa relecture que l'envoi attendait. */
function ListeDesFils() {
  useConversationsInfinite();
  return null;
}

const champ = () => screen.getByRole<HTMLTextAreaElement>('textbox');
const taper = (valeur: string) =>
  fireEvent.change(champ(), { target: { value: valeur, selectionStart: valeur.length, selectionEnd: valeur.length } });
const soumettre = () => fireEvent.submit(champ().closest('form')!);
const bulle = (texte: string) => screen.findByText(texte, { selector: ':not(textarea)' });
const interrupteur = () => screen.getByRole('switch', { name: 'Équipe' });
const envois = () => api.appels(MESSAGES).filter((a) => a.methode === 'POST');

/** Une réponse que le test retient, puis rend. */
function porte() {
  let ouvrir = () => {};
  const passage = new Promise<void>((fin) => {
    ouvrir = fin;
  });
  return { passage, ouvrir: () => act(async () => ouvrir()) };
}

/** Le fil monté, sa liste lue une fois ; `retenirLEnvoi` retient la réponse du premier `POST`. */
async function monter({ retenirLEnvoi = false }: { retenirLEnvoi?: boolean } = {}) {
  const fil = servirLeFil(api, [message(100, AUTRE, 'Salut')]);
  fil.prochainId = 101;
  const liste = porte();
  let lectures = 0;
  api.sur('GET', '/api/conversations', async () => {
    lectures += 1;
    if (lectures > 1) await liste.passage;
    return { data: [], meta: { current_page: 1, last_page: 1, total: 0 } };
  });
  api.sur('GET', `/api/conversations/${FIL}/context`, {
    data: {
      team_note_reader_ids: [MOI, 8],
      can_write_team_note: true,
      participants: [
        { user_id: MOI, relation: 'agent', reads_team_notes: true },
        { user_id: AUTRE, relation: 'locataire', reads_team_notes: false },
      ],
    },
  });
  const envoi = porte();
  if (!retenirLEnvoi) await envoi.ouvrir();
  api.sur('POST', MESSAGES, async ({ corps }) => {
    const contenu = corps instanceof FormData ? String(corps.get('content') ?? '') : (corps as { content: string }).content;
    if (envois().length === 1) await envoi.passage;
    const ecrit = message(fil.prochainId++, MOI, contenu);
    fil.messages.push(ecrit);
    return { data: ecrit };
  });
  rendre(
    <>
      <ListeDesFils />
      <ChatView conversationId={FIL} />
    </>,
    { compte: COMPTE },
  );
  await screen.findByText('Salut');
  await waitFor(() => expect(lectures).toBeGreaterThan(0));
  return { envoi, liste };
}

beforeEach(() => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:apercu'), revokeObjectURL: vi.fn() }));
});

describe('la relecture de la liste ne répond pas', () => {
  it('la bulle paraît, le champ est vide, et la phrase suivante part', async () => {
    const { liste } = await monter();
    taper('Bonjour');
    soumettre();

    await bulle('Bonjour');
    await waitFor(() => expect(champ()).toHaveValue(''));

    taper('Êtes-vous là ?');
    soumettre();
    await bulle('Êtes-vous là ?');
    expect(envois().map((a) => (a.corps as { content: string }).content)).toEqual(['Bonjour', 'Êtes-vous là ?']);
    await liste.ouvrir();
  });
});

describe('ce qui se tape pendant l’envoi reste', () => {
  it.each([
    ['une autre phrase, le message effacé', 'Êtes-vous là ?', 'Êtes-vous là ?'],
    ['à la suite du message : sans son début', 'Bonjour, êtes-vous là ?', ', êtes-vous là ?'],
    ['à la ligne', 'Bonjour\nÊtes-vous là ?', 'Êtes-vous là ?'],
  ])('%s', async (_cas, tape, garde) => {
    const { envoi, liste } = await monter({ retenirLEnvoi: true });
    taper('Bonjour');
    soumettre();
    await waitFor(() => expect(envois()).toHaveLength(1));
    taper(tape);
    await envoi.ouvrir();

    await bulle('Bonjour');
    await waitFor(() => expect(champ()).toHaveValue(garde));
    soumettre();
    await waitFor(() => expect(envois()).toHaveLength(2));
    expect(envois()[1]!.corps).toMatchObject({ content: garde });
    await waitFor(() => expect(champ()).toHaveValue(''));
    await liste.ouvrir();
  });

  it('en mode « Équipe », la phrase gardée part en note, jamais au client ; vide, le champ revient à « Fil »', async () => {
    const { envoi, liste } = await monter({ retenirLEnvoi: true });
    await waitFor(() => expect(interrupteur()).toBeInTheDocument());
    fireEvent.click(interrupteur());
    taper('Dossier fragile');
    soumettre();
    await waitFor(() => expect(envois()).toHaveLength(1));
    taper('Mauvais payeur');
    await envoi.ouvrir();
    await bulle('Dossier fragile');

    expect(champ()).toHaveValue('Mauvais payeur');
    expect(interrupteur()).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('lu-par')).toBeInTheDocument();
    await waitFor(() => {
      soumettre();
      expect(envois()).toHaveLength(2);
    });
    expect(envois()[1]!.corps).toMatchObject({ content: 'Mauvais payeur', visibility: 'team' });
    await waitFor(() => expect(champ()).toHaveValue(''));
    expect(interrupteur()).toHaveAttribute('aria-checked', 'false');
    await liste.ouvrir();
  });

  it('une pièce et sa légende : partie, elle quitte le champ, qui garde la suite', async () => {
    const { envoi, liste } = await monter({ retenirLEnvoi: true });
    await act(async () => void fireEvent.change(screen.getByTestId('champ-pdf'), { target: { files: [new File(['x'], 'bail.pdf', { type: 'application/pdf' })] } }));
    taper('Le bail signé');
    soumettre();
    await waitFor(() => expect(envois()).toHaveLength(1));
    taper('Le bail signé Et la quittance ?');
    await envoi.ouvrir();

    await waitFor(() => expect(screen.queryByText('bail.pdf')).toBeNull());
    expect(champ()).toHaveValue('Et la quittance ?');
    await liste.ouvrir();
  });
});
