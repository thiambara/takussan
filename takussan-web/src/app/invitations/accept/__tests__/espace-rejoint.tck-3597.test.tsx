import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuth } from '@/context/AuthContext';
import { destinationDInvitation, profilDInvitation } from '@/lib/invitation-destination';
import type { ApercuDInvitation } from '@/lib/invitation-apercu';
import frMessages from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';

/**
 * P305.07 (TCK-3597) — accepter une invitation rend actif l'espace rejoint, par chaque voie, avant même d'ouvrir
 * l'assistant : qui le quitte est chez l'agence qu'il vient de rejoindre. Compte à deux espaces, vrai `AuthProvider`.
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/auth/useDrapeauConnexionParTelephone', () => ({ useDrapeauConnexionParTelephone: () => true }));

const accepter = vi.fn();
vi.mock('@/app/actions/invitations', () => ({ accepterInvitationAction: (...a: unknown[]) => accepter(...a) }));

const verifierCode = vi.fn();
vi.mock('@/lib/invitation-code', () => ({
  demanderCodeDInvitation: async () => ({ attente: 60, codeApercu: null }),
  verifierCodeDInvitation: (...a: unknown[]) => verifierCode(...a),
}));

const login = vi.fn();
vi.mock('@/lib/auth', async (original) => ({ ...(await original<object>()), login: (...a: unknown[]) => login(...a) }));

import { AccepterInvitation } from '../AccepterInvitation';
import { EntreeDInvitation } from '../EntreeDInvitation';

const api = doublerLApi();
const T = frMessages.invitationAccept;
const UTILISATEUR = { id: 9, roles: ['agent'] };

const APERCU: ApercuDInvitation = {
  role: 'owner',
  agence: { nom: 'Dakar Immo', logo: null, ville: 'Dakar', biensPublics: 2, verifiee: true, telephone: null },
  invitant: 'Aïssatou',
  destinataire: { canal: 'phone', masque: '77 ••• 45 67' },
  compteExistant: true,
  codeSeul: false,
  expireLe: '2027-01-17T10:00:00+00:00',
  inviteeLe: '2027-01-10T10:00:00+00:00',
  prerempli: { prenom: 'Moussa', nom: 'Ndiaye' },
  attente: { biens: 0, intervention: null },
};

/** L'espace que tient le client : celui de l'en-tête, du menu et des appels du navigateur. */
function Espace() {
  return <output data-testid="espace">{useAuth().activeProfileId ?? 'aucun'}</output>;
}

const activations = () => api.appels().filter((a) => a.chemin === '/api/me/active-profile');
const invitation = (role: string, invitable_id: number | null) => ({ role, invitable_id, email: 'awa@x.sn', phone: null });

beforeEach(() => {
  vi.clearAllMocks();
  navigationDeTest.reinitialiser('');
  api.sur('POST', '/api/me/active-profile', (appel) => ({ data: { id: (appel.corps as { profile_id: string }).profile_id } }));
  api.sur('GET', '/api/auth/me', { data: UTILISATEUR });
  api.sur('POST', '/api/auth/set-token', { ok: true });
});

describe('P305.07 — l’espace rejoint est actif dès l’acceptation', () => {
  it.each([
    ['owner', 'owner:7'],
    ['agent', 'agent:7'],
    ['agency_admin', 'agent:7'],
    ['service_provider', 'service_provider:7'],
  ])('connecté, invité comme %s : %s devient actif, sans toucher à l’espace retenu', async (role, profil) => {
    accepter.mockResolvedValue({ ok: true, invitation: invitation(role, 7) });
    rendre(<><AccepterInvitation jeton="j" connecte /><Espace /></>, { compte: { utilisateur: UTILISATEUR, profilActif: 'agent:4' } });

    await userEvent.setup().click(screen.getByRole('button', { name: T.accept }));

    await waitFor(() => expect(navigationDeTest.push.mock.lastCall?.[0]).toBe(destinationDInvitation(role, 7)));
    expect(screen.getByTestId('espace')).toHaveTextContent(profil);
    // `PATCH` retient l'espace sur le compte (ADR-0004) : un geste de la personne, jamais celui-ci.
    expect(activations().map((a) => [a.methode, a.corps])).toEqual([['POST', { profile_id: profil }]]);
  });

  it('par code : l’espace se pose APRÈS l’ouverture de la session, qui l’efface', async () => {
    verifierCode.mockResolvedValue({ token: 'jeton-neuf', user: UTILISATEUR, expires_at: '2027-02-20T00:00:00Z', invitation: { role: 'owner', invitable_id: 7 } });
    const user = userEvent.setup();
    rendre(<><EntreeDInvitation jeton="j" connecte={false} apercu={APERCU} prerempliDuCompte={null} /><Espace /></>, { compte: null });

    await user.click(screen.getByRole('button', { name: T.continuer }));
    await user.type(await screen.findByLabelText(T.code.libelle), '123456');

    await waitFor(() => expect(navigationDeTest.push.mock.lastCall?.[0]).toBe('/onboarding/owner?owner=7'));
    expect(screen.getByTestId('espace')).toHaveTextContent('owner:7');
    const chemins = api.appels().map((a) => a.chemin);
    expect(chemins.indexOf('/api/me/active-profile')).toBeGreaterThan(chemins.indexOf('/api/auth/set-token'));
    expect(activations().map((a) => a.methode)).toEqual(['POST']);
  });

  it('par mot de passe : de même', async () => {
    accepter.mockResolvedValue({ ok: true, invitation: invitation('owner', 7) });
    login.mockResolvedValue({ token: 'jeton-neuf', user: UTILISATEUR, expires_at: '2027-02-20T00:00:00Z' });
    const user = userEvent.setup();
    rendre(<><AccepterInvitation jeton="j" connecte={false} /><Espace /></>, { compte: null });

    await user.type(screen.getByLabelText(T.firstName), 'Awa');
    await user.type(screen.getByLabelText(T.password), 'secret123');
    await user.click(screen.getByRole('button', { name: T.create }));

    await waitFor(() => expect(navigationDeTest.push.mock.lastCall?.[0]).toBe('/onboarding/owner?owner=7'));
    expect(screen.getByTestId('espace')).toHaveTextContent('owner:7');
  });

  it('un espace qui ne se pose pas n’arrête personne : l’assistant s’ouvre, et sa fin le posera', async () => {
    api.refuser('POST', '/api/me/active-profile', 500, { code: 'server_error', message: 'x' });
    accepter.mockResolvedValue({ ok: true, invitation: invitation('owner', 7) });
    rendre(<><AccepterInvitation jeton="j" connecte /><Espace /></>, { compte: { utilisateur: UTILISATEUR, profilActif: 'agent:4' } });

    await userEvent.setup().click(screen.getByRole('button', { name: T.accept }));

    await waitFor(() => expect(navigationDeTest.push.mock.lastCall?.[0]).toBe('/onboarding/owner?owner=7'));
    expect(screen.getByTestId('espace')).toHaveTextContent('agent:4');
  });

  it('la cooptation d’un super-administrateur ne change pas d’espace', async () => {
    accepter.mockResolvedValue({ ok: true, invitation: invitation('super_admin', null) });
    rendre(<><AccepterInvitation jeton="j" connecte /><Espace /></>, { compte: { utilisateur: UTILISATEUR, profilActif: 'agent:4' } });

    await userEvent.setup().click(screen.getByRole('button', { name: T.accept }));

    await waitFor(() => expect(navigationDeTest.push.mock.lastCall?.[0]).toBe('/onboarding/super-admin'));
    expect(activations()).toEqual([]);
    expect(screen.getByTestId('espace')).toHaveTextContent('agent:4');
  });
});

describe('profilDInvitation', () => {
  it.each([
    ['agent_senior', 4, 'agent:4'],
    ['agent_manager', 4, 'agent:4'],
    ['super_admin', 4, null],
    ['inconnu', 4, null],
    ['owner', null, null],
  ] as const)('%s, %s → %s', (role, id, attendu) => {
    expect(profilDInvitation(role, id)).toBe(attendu);
  });
});
