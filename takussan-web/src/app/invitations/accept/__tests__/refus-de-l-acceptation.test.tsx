import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getToken: async () => null }));

import type { ApercuDInvitation } from '@/lib/invitation-apercu';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { EntreeDInvitation } from '../EntreeDInvitation';

/**
 * TCK-3791 (P329.06) — un refus de l'acceptation dit sa raison, par les deux voies sans session (le code, le mot de
 * passe) : l'API écrit la phrase de chaque 409, et « déjà membre » a une issue, se connecter.
 */
const api = doublerLApi();
const JETON = 'jeton-abc';
const APERCU: ApercuDInvitation = {
  role: 'agent',
  agence: null,
  invitant: 'Aïssatou',
  destinataire: { canal: 'email', masque: 'm•••@gmail.com' },
  compteExistant: false,
  codeSeul: false,
  expireLe: null,
  inviteeLe: null,
  prerempli: { prenom: 'Moussa', nom: 'Ndiaye' },
  attente: { biens: null, intervention: null },
};

const VOIES = {
  code: {
    route: `/api/public/invitations/${JETON}/verify`,
    accepter: async () => {
      fireEvent.change(await screen.findByLabelText('Votre numéro'), { target: { value: '771234567' } });
      fireEvent.click(screen.getByRole('button', { name: 'Continuer avec mon numéro' }));
      fireEvent.change(await screen.findByLabelText('Code reçu par SMS'), { target: { value: '123456' } });
    },
  },
  'mot de passe': {
    route: `/api/invitations/${JETON}/accept`,
    accepter: async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Utiliser un mot de passe' }));
      fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'secret123' } });
      fireEvent.click(screen.getByRole('button', { name: 'Créer mon compte et accepter' }));
    },
  },
} as const;

async function refuser(voie: keyof typeof VOIES, statut: number, code: string, message: string) {
  api.refuser('POST', VOIES[voie].route, statut, { code, message });
  rendre(<EntreeDInvitation jeton={JETON} connecte={false} apercu={APERCU} />, { compte: null });
  await VOIES[voie].accepter();
  await waitFor(() => expect(api.appels(VOIES[voie].route)).toHaveLength(1));
  return screen.findByRole('alert');
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  api.sur('GET', '/api/auth/oauth/providers', { data: { providers: [], phone_login: true } });
  api.sur('POST', `/api/public/invitations/${JETON}/code`, { data: { retry_after: 60 } });
});

describe.each(['code', 'mot de passe'] as const)('par le %s', (voie) => {
  it.each([
    ['invitation.already_member', 'Ce compte est déjà membre de l’agence sous ce profil.'],
    ['invitation.service_provider_profile_exists', 'Ce compte a déjà un profil de prestataire.'],
    ['invitation.profile_unavailable', 'Le profil visé par cette invitation n’est plus disponible.'],
    ['invitation.tenant_already_linked', 'Cette fiche de locataire est déjà liée à un autre compte.'],
  ])('409 %s : la phrase de l’API', async (code, message) => {
    expect(await refuser(voie, 409, code, message)).toHaveTextContent(message);
  });
});

describe('par le code', () => {
  it('« Me connecter » suit « déjà membre », et aucun autre 409', async () => {
    const alerte = await refuser('code', 409, 'invitation.already_member', 'Déjà membre.');
    expect(alerte.querySelector('a')).toHaveTextContent('Me connecter');
    expect(alerte.querySelector('a')).toHaveAttribute('href', expect.stringContaining('/auth/login?redirect='));
  });

  it('un autre 409 n’offre pas la connexion', async () => {
    const alerte = await refuser('code', 409, 'invitation.profile_unavailable', 'Indisponible.');
    expect(alerte.querySelector('a')).toBeNull();
  });

  it.each(['invitation.email_mismatch', 'invitation.phone_mismatch'])('403 %s : le compte de ce numéro, jamais un « compte connecté »', async (code) => {
    const alerte = await refuser('code', 403, code, 'L’email du compte connecté ne correspond pas.');
    expect(alerte.textContent).toBe('Le compte de ce numéro n’est pas celui que cette invitation attend. Utilisez un autre numéro.');
    expect(screen.getByRole('button', { name: 'Continuer avec mon numéro' })).toBeInTheDocument();
  });
});
