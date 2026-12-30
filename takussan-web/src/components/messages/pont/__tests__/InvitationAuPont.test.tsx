/**
 * « Joindre par WhatsApp » (ADR-0132 § 3), le panneau monté sur le contexte que l'API rend : « Invitation envoyée »
 * ne se dit que sur `invitation_en_attente`, et chaque cas où rien n'est confirmé a son texte (TCK-3105, P253.07).
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useConversationContext } from '@/lib/queries/conversations';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { ParticipantsEtCanaux } from '../ElementsDuPont';
import { participantsDuPont } from '../pont';

const api = doublerLApi();
const CONTEXTE = '/api/conversations/3/context';
const INVITATIONS = '/api/conversations/3/pont/invitations';

function Panneau() {
  const { data } = useConversationContext(3);
  return <ParticipantsEtCanaux conversationId={3} participants={participantsDuPont(data?.data)} noms={{ 9: 'Moussa Fall' }} fiche={data?.data?.pont_fiche} />;
}

/** Les deux cibles : un participant du fil, et la fiche du locataire sans compte. */
const CIBLES = [
  {
    cible: 'un participant',
    etat: 'etat-pont',
    corps: { user_id: 9 },
    contexte: (enAttente: boolean) => ({ data: { pont: { 9: { joint: false, invitable: true, invitation_en_attente: enAttente } } } }),
  },
  {
    cible: 'la fiche sans compte',
    etat: 'etat-fiche',
    corps: { customer_id: 31 },
    contexte: (enAttente: boolean) => ({
      data: { pont_fiche: { customer_id: 31, full_name: 'Fatou Wade', invitable: true, invitation_en_attente: enAttente, opposition_at: null } },
    }),
  },
] as const;

const bouton = () => screen.queryByRole('button', { name: 'Joindre par WhatsApp' }) as HTMLButtonElement | null;

describe.each(CIBLES)('inviter $cible', ({ etat, corps, contexte }) => {
  let enAttente = false;
  beforeEach(() => {
    enAttente = false;
    api.sur('GET', CONTEXTE, () => contexte(enAttente));
  });

  it('deux clics, un seul appel ; « invitation envoyée » une fois le contexte relu', async () => {
    api.sur('POST', INVITATIONS, () => {
      enAttente = true;
      return { data: { statut: 'ok' } };
    }, 201);
    rendre(<Panneau />);
    const b = await screen.findByRole('button', { name: 'Joindre par WhatsApp' });
    fireEvent.click(b);
    fireEvent.click(b);
    await waitFor(() => expect(screen.getByTestId(etat).dataset.etat).toBe('invite'));
    await api.auRepos();
    expect(api.appels(INVITATIONS).map((a) => a.corps)).toEqual([corps]);
    expect(bouton()).toBeNull();
  });

  it('l’appel réussit mais le contexte ne dit pas « en attente » : l’écran ne dit pas « envoyée »', async () => {
    api.sur('POST', INVITATIONS, { data: { statut: 'ok' } }, 201);
    rendre(<Panneau />);
    fireEvent.click(await screen.findByRole('button', { name: 'Joindre par WhatsApp' }));
    await api.auRepos();
    expect(api.appels(CONTEXTE)).toHaveLength(2);
    expect(screen.getByTestId(etat).dataset.etat).not.toBe('invite');
    expect(bouton()?.disabled).toBe(false);
  });

  it.each([
    ['pont.invitation_refused', "L'invitation n'a pas pu partir. Réessayez.", true],
    ['pont.invitation_uncertain', "Nous ne savons pas si l'invitation est partie. Attendez quelques minutes avant de la renvoyer.", true],
    ['pont.invitation_unavailable', 'Les invitations WhatsApp ne sont pas encore disponibles.', false],
  ])('%s : son texte, et le bouton gardé ou non', async (code, texte, garde) => {
    api.refuser('POST', INVITATIONS, 422, { code });
    rendre(<Panneau />);
    fireEvent.click(await screen.findByRole('button', { name: 'Joindre par WhatsApp' }));
    expect((await screen.findByTestId('refus-invitation')).textContent).toBe(texte);
    expect(screen.getByTestId(etat).dataset.etat).not.toBe('invite');
    expect(bouton() !== null).toBe(garde);
  });
});
