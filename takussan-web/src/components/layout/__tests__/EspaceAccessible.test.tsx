/**
 * TCK-3208, TCK-3210 (P262.01, P262.04) — l'espace perdu pendant que l'écran est ouvert : une écriture refusée se dit
 * sans rien effacer, une relecture des espaces qui ne rend plus le profil tenu remplace la coque. Vrais `AuthProvider`,
 * `useMyProfiles` et `useApiMutation`, réseau simulé.
 */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InviteOwnerSheet } from '@/components/owners/InviteOwnerSheet';
import { Toaster, ToastProvider } from '@/components/ui/toast';
import { useApiMutation, useApiQuery } from '@/hooks/useApiQuery';
import { ApiError } from '@/lib/api';
import { CLE_PROFILS } from '@/lib/cache-d-espace';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { EspaceAccessible } from '../EspaceAccessible';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const PROFILS = '/api/me/profiles';
const ACTIF = '/api/me/active-profile';
const PERDU = 'Vous n’avez plus accès à cet espace.';
const REFUS = 'Votre accès à cet espace a pris fin. Rien n’a été enregistré.';

const api = doublerLApi();
let espaces: string[];
let statutDesProfils: number;
api.sur('GET', PROFILS, async () => {
  // L'écran compare la date de deux lectures, à la milliseconde : simulées, elles tiennent parfois dans la même.
  await new Promise((suite) => setTimeout(suite, 2));
  if (statutDesProfils !== 200) throw new ApiError(statutDesProfils, { message: 'Erreur' });
  return {
    data: espaces.map((id) => ({ id, type: 'agent', agency_id: Number(id.split(':')[1]), agency: { id: Number(id.split(':')[1]), name: `Agence ${id}` } })),
    meta: { active_profile_id: espaces[0] ?? null, count: espaces.length },
  };
});
api.sur('GET', '/api/auth/me', { id: 1, roles: ['customer'], agency_id: null });
api.sur('GET', '/api/baux', { data: [] });
api.refuser('POST', '/api/clients', 409, { code: 'profile.no_longer_active', message: REFUS });
api.refuser('POST', /^\/api\/agencies\/1\/owners\/invite$/, 409, { code: 'profile.no_longer_active', message: REFUS });

function Saisie() {
  const baux = useApiQuery<{ data: unknown[] }>(['baux'], '/api/baux');
  const creer = useApiMutation({ path: '/api/clients' });
  return (
    <>
      <p>{baux.data ? 'Aucun bail pour le moment.' : '…'}</p>
      <input aria-label="Nom" />
      <button onClick={() => creer.mutate()}>Créer</button>
    </>
  );
}

function monter(ecran = <Saisie />, profilActif: string | null = 'agent:1') {
  return rendre(
    <ToastProvider>
      <EspaceAccessible>{ecran}</EspaceAccessible>
      <Toaster />
    </ToastProvider>,
    { compte: { utilisateur: { id: 1, roles: ['agent'], agency_id: 1 }, profilActif } },
  );
}

const relire = (client: ReturnType<typeof monter>['client']) => act(() => client.refetchQueries({ queryKey: CLE_PROFILS, exact: true }));

beforeEach(() => {
  espaces = ['agent:1', 'agent:2'];
  statutDesProfils = 200;
});

describe('EspaceAccessible — une écriture refusée (TCK-3208)', () => {
  it('dit que l’accès a pris fin, et garde la saisie', async () => {
    monter();
    await screen.findByText('Aucun bail pour le moment.');
    await userEvent.type(screen.getByLabelText('Nom'), 'Awa');
    await userEvent.click(screen.getByRole('button', { name: 'Créer' }));

    expect(await screen.findByText(REFUS)).toBeInTheDocument();
    expect(screen.getByLabelText('Nom')).toHaveValue('Awa');
    expect(api.appels('/api/clients')[0]?.entetes['x-active-profile-hint']).toBe('agent:1');
  });

  it('un écran qui lit 409 comme « déjà membre » ne le dit pas', async () => {
    monter(<InviteOwnerSheet open onOpenChange={() => {}} agencyId={1} />);
    await userEvent.type(await screen.findByLabelText(/Prénom/), 'Awa');
    await userEvent.type(screen.getByLabelText(/^Nom/), 'Diop');
    await userEvent.type(screen.getByLabelText(/E-mail|Email/i), 'awa@example.test');
    await userEvent.click(screen.getByRole('button', { name: /Envoyer/ }));

    expect(await screen.findByText(REFUS)).toBeInTheDocument();
    expect(screen.queryByText(/déjà/)).toBeNull();
    expect(screen.getByLabelText(/Prénom/)).toHaveValue('Awa');
  });
});

describe('EspaceAccessible — l’espace perdu (TCK-3210)', () => {
  it('une relecture réussie qui ne rend plus le profil tenu remplace la coque, oublie le cache et relit le compte', async () => {
    const { client } = monter();
    await screen.findByText('Aucun bail pour le moment.');
    espaces = ['agent:2'];
    api.oublierLesAppels();
    await relire(client);

    expect(await screen.findByText(PERDU)).toBeInTheDocument();
    expect(screen.queryByText('Aucun bail pour le moment.')).toBeNull();
    await act(() => api.auRepos());
    expect(client.getQueryData(['baux'])).toBeUndefined();
    expect(api.appels('/api/auth/me')).toHaveLength(1);
    // Ni relecture des listes sous l'espace perdu, ni bascule muette.
    expect(api.appels('/api/baux')).toHaveLength(0);
    expect(api.appels().filter((a) => a.methode !== 'GET')).toHaveLength(0);
  });

  it.each([
    ['Choisir un autre espace', ['agent:2']],
    ['Aller à l’accueil', []],
  ])('« %s » retire le profil perdu du cookie', async (libelle, restent) => {
    espaces = restent;
    monter();
    let retire = false;
    api.sur('DELETE', ACTIF, () => {
      retire = true;
      throw new ApiError(503, { message: 'Erreur' });
    });
    await userEvent.click(await screen.findByRole('button', { name: libelle }));
    await waitFor(() => expect(retire).toBe(true));
    // En panne, l'état reste, le geste redevient possible.
    expect(await screen.findByText('Le changement n’a pas abouti. Réessayez.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: libelle })).toBeEnabled();
  });

  // P319.04 (TCK-3683) — « Précédent » peut rendre cet écran tel qu'au départ vers `/app` (cache d'historique).
  describe('après le départ', () => {
    const adresse = window.location;
    const assign = vi.fn();
    beforeEach(() => {
      assign.mockReset();
      Object.defineProperty(window, 'location', { configurable: true, value: { href: adresse.href, origin: adresse.origin, pathname: adresse.pathname, search: '', assign } });
    });
    afterEach(() => Object.defineProperty(window, 'location', { configurable: true, value: adresse }));

    it('une page restaurée rend le geste', async () => {
      espaces = ['agent:2'];
      monter();
      api.sur('DELETE', ACTIF, {});
      await userEvent.click(await screen.findByRole('button', { name: 'Choisir un autre espace' }));
      await waitFor(() => expect(assign).toHaveBeenCalledWith('/app'));
      expect(screen.getByRole('button', { name: 'Choisir un autre espace' })).toBeDisabled();

      act(() => {
        window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
      });
      expect(screen.getByRole('button', { name: 'Choisir un autre espace' })).toBeEnabled();
    });
  });

  it.each([503, 429])('une relecture en panne (%i) ne dit rien', async (statut) => {
    const { client } = monter();
    await screen.findByText('Aucun bail pour le moment.');
    statutDesProfils = statut;
    await relire(client);
    await act(() => api.auRepos());
    expect(screen.queryByText(PERDU)).toBeNull();
    expect(screen.getByText('Aucun bail pour le moment.')).toBeInTheDocument();
  });

  it('une liste en cache plus vieille que l’espace ne suffit pas : la relecture le trouve', async () => {
    const { client } = monter();
    await screen.findByText('Aucun bail pour le moment.');
    await act(async () => client.setQueryData(CLE_PROFILS, { data: [], meta: { active_profile_id: null, count: 0 } }));
    await act(() => api.auRepos());
    expect(screen.queryByText(PERDU)).toBeNull();
    expect(api.appels(PROFILS).length).toBeGreaterThan(1);
    // L'état n'est pas apparu entre les deux lectures : il relirait le compte.
    expect(api.appels('/api/auth/me')).toHaveLength(0);
  });

  it('sans profil tenu (client, impersonation), rien à perdre', async () => {
    espaces = [];
    monter(<Saisie />, null);
    await screen.findByText('Aucun bail pour le moment.');
    await act(() => api.auRepos());
    expect(screen.queryByText(PERDU)).toBeNull();
  });
});
