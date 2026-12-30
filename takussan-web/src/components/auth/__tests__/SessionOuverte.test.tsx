/**
 * TCK-3212 (P262.08), TCK-3722 (P316.02) — la session coupée pendant que l'écran est ouvert. Vrais `AuthProvider`,
 * `QueryBoundary` et `useApiQuery`, réseau simulé : le 401 arrive par la relecture du retour sur l'onglet.
 *
 * jsdom n'a pas `showModal` : la doublure pose et retire `open`. L'inertie est celle d'un `<dialog>` modal, jugée au
 * navigateur par TCK-3460.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DataState } from '@/components/console/DataState';
import { ErreurDeLecture } from '@/components/feedback';
import { QueryBoundary } from '@/components/shared/QueryBoundary';
import { GardeDoubleFacteur } from '@/components/auth/GardeDoubleFacteur';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { useApiQuery } from '@/hooks/useApiQuery';
import { CADENCE_DE_REPRISE_MS } from '@/hooks/useRepriseDeSession';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { moduleNavigation, navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { User } from '@/types/user';

import { SessionOuverte } from '../SessionOuverte';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/app/visits',
}));

const EXPIREE = 'Votre session a expiré';
const ME = '/api/auth/me';
const ESPACE = '/api/me/active-profile';
const PAGE = '/app/visits?vue=semaine&page=2';
const AWA = { id: 1, roles: ['agent'], agency_id: 1 };

const api = doublerLApi();
const refresh = moduleNavigation.useRouter().refresh;
let statutDesLectures: number;
let compteDuCookie: { readonly id: number } | number;
const lire = (corps: unknown) => () => {
  if (statutDesLectures !== 200) throw new ApiError(statutDesLectures, { message: 'Unauthenticated.' });
  return corps;
};
api.sur('GET', '/api/visites', lire({ data: 'Visite de Mermoz' }));
api.sur('GET', '/api/baux', lire({ data: 'Bail de Fann' }));
api.sur('GET', '/api/taches', lire({ data: 'Rappeler Awa' }));
api.sur('GET', ME, () => {
  if (typeof compteDuCookie === 'number') throw new ApiError(compteDuCookie, { message: 'Unauthenticated.' });
  return compteDuCookie;
});
api.sur('POST', '/api/auth/logout', {});
api.sur('POST', ESPACE, { data: { id: 'agent:1' } });

function Bloc({ cle, fraicheur = 0 }: { readonly cle: string; readonly fraicheur?: number }) {
  const lecture = useApiQuery<{ data: string }>([cle], `/api/${cle}`, { staleTime: fraicheur });
  return <QueryBoundary query={lecture}>{(d) => <p>{d.data}</p>}</QueryBoundary>;
}

/** Comme bien des écrans : sans compte, plus de formulaire. */
function Formulaire() {
  const { user } = useAuth();
  return user ? <input aria-label="Prénom" /> : null;
}

interface MiseEnPage {
  readonly compte?: object | null;
  readonly jeton?: string | null;
  readonly profil?: string | null;
}

/** La mise en page racine : `router.refresh()` lui donne le compte et le jeton du cookie. */
function Page({ compte = AWA, jeton = 'jeton-mort', profil = 'agent:1' }: MiseEnPage) {
  return (
    <AuthProvider initialUser={compte as User | null} initialToken={jeton} initialActiveProfileId={profil}>
      <SessionOuverte>
        <Formulaire />
        <Bloc cle="visites" />
        <Bloc cle="baux" />
        {/* Fraîche 5 minutes, comme dans l'application : ni l'onglet ni le réseau revenus ne la relisent. */}
        <Bloc cle="taches" fraicheur={300_000} />
      </SessionOuverte>
    </AuthProvider>
  );
}

const monter = (props: MiseEnPage = {}) => rendre(<Page {...props} />, { compte: null });

/** La personne revient sur l'onglet : React Query relit les listes périmées. */
async function revenirSurLOnglet() {
  await act(async () => {
    window.dispatchEvent(new Event('visibilitychange'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await act(() => api.auRepos());
}

/** Un prénom tapé, puis la session coupée. */
async function saisirPuisPerdreLaSession(props: MiseEnPage = {}) {
  const rendu = monter(props);
  await screen.findByText('Visite de Mermoz');
  await screen.findByText('Bail de Fann');
  fireEvent.change(screen.getByLabelText('Prénom'), { target: { value: 'Ndèye' } });
  statutDesLectures = 401;
  compteDuCookie = 401;
  await revenirSurLOnglet();
  await screen.findByRole('dialog', { name: EXPIREE });
  return rendu;
}

const chargerLaPage = vi.hoisted(() => vi.fn());
vi.mock('@/lib/charger-la-page', () => ({ chargerLaPage }));

beforeEach(() => {
  statutDesLectures = 200;
  compteDuCookie = AWA;
  navigationDeTest.reinitialiser();
  refresh.mockClear();
  chargerLaPage.mockClear();
  window.history.replaceState(null, '', PAGE);
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    },
    close(this: HTMLDialogElement) {
      this.removeAttribute('open');
    },
  });
  vi.stubGlobal('location', { ...window.location, href: window.location.href, pathname: '/app/visits', search: '?vue=semaine&page=2' });
});
afterEach(() => vi.unstubAllGlobals());

describe('SessionOuverte (TCK-3212, TCK-3722)', () => {
  it('401 au retour sur l’onglet : la page est recouverte, la connexion s’ouvre à côté et ramène à la même page', async () => {
    await saisirPuisPerdreLaSession();

    // Deux lectures refusées ensemble, une seule relecture du compte.
    expect(api.appels(ME)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    const lien = screen.getByRole('link', { name: 'Se reconnecter' });
    expect(lien).toHaveAttribute('href', `/auth/login?redirect=${encodeURIComponent(PAGE)}`);
    expect(lien).toHaveAttribute('target', '_blank');
    expect(screen.getByLabelText('Prénom')).toHaveValue('Ndèye');
  });

  it('le même compte se reconnecte : son espace revient, la page se relit, la saisie est rendue', async () => {
    const { rerender } = await saisirPuisPerdreLaSession();
    api.oublierLesAppels();
    compteDuCookie = AWA;
    statutDesLectures = 200;
    await revenirSurLOnglet();

    expect(api.appels(ESPACE).map((a) => a.corps)).toEqual([{ profile_id: 'agent:1' }]);
    expect(refresh).toHaveBeenCalledTimes(1);
    // Tant que la mise en page n'a pas donné le jeton neuf, la page reste recouverte et ne lit rien.
    expect(screen.getByRole('dialog', { name: EXPIREE })).toBeInTheDocument();
    expect(api.appels('/api/visites')).toHaveLength(0);

    rerender(<Page compte={{ ...AWA }} jeton="jeton-neuf" />);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(() => api.auRepos());
    expect(screen.getByLabelText('Prénom')).toHaveValue('Ndèye');
    expect(api.appels('/api/visites').map((a) => a.entetes.authorization)).toEqual(['Bearer jeton-neuf']);
    expect(api.appels('/api/taches').map((a) => a.entetes.authorization)).toEqual(['Bearer jeton-neuf']);
    expect(chargerLaPage).not.toHaveBeenCalled();
  });

  it('un onglet sans espace n’en pose aucun', async () => {
    await saisirPuisPerdreLaSession({ profil: null });
    compteDuCookie = AWA;
    await revenirSurLOnglet();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(api.appels(ESPACE)).toHaveLength(0);
  });

  it('un autre compte se connecte : la page repart à zéro, sans rien rendre ni demander', async () => {
    await saisirPuisPerdreLaSession();
    const demander = vi.fn();
    window.addEventListener('beforeunload', demander);
    compteDuCookie = { id: 2 };
    await revenirSurLOnglet();

    expect(chargerLaPage.mock.calls).toEqual([[PAGE]]);
    expect(refresh).not.toHaveBeenCalled();
    expect(api.appels(ESPACE)).toHaveLength(0);
    expect(screen.getByRole('dialog', { name: EXPIREE })).toBeInTheDocument();
    window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    expect(demander).not.toHaveBeenCalled();
    window.removeEventListener('beforeunload', demander);
  });

  it('un autre compte arrivé entre la vérification et la relecture ne reçoit pas la page non plus', async () => {
    const { rerender } = await saisirPuisPerdreLaSession();
    rerender(<Page compte={{ id: 2, roles: ['agent'] }} jeton="jeton-d-un-autre" />);
    await waitFor(() => expect(chargerLaPage).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('dialog', { name: EXPIREE })).toBeInTheDocument();
  });

  it('reconnecté dans une autre fenêtre, sans changer d’onglet : la page le voit d’elle-même', async () => {
    const poser = vi.spyOn(globalThis, 'setInterval');
    await saisirPuisPerdreLaSession();
    const passage = poser.mock.calls.find(([, delai]) => delai === CADENCE_DE_REPRISE_MS)?.[0] as () => void;
    poser.mockRestore();
    compteDuCookie = AWA;
    await act(async () => passage());
    await act(() => api.auRepos());
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('tant que personne ne s’est reconnecté, ou relais en panne : rien ne change', async () => {
    await saisirPuisPerdreLaSession();
    for (const statut of [401, 503]) {
      compteDuCookie = statut;
      await revenirSurLOnglet();
    }
    expect(refresh).not.toHaveBeenCalled();
    expect(chargerLaPage).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Prénom')).toHaveValue('Ndèye');
  });

  it.each([
    ['un 401 propre à une route, le compte se lisant encore', 401, AWA, 1],
    ['un 401, le compte étant injoignable', 401, 503, 1],
    ['une panne', 503, AWA, 0],
  ])('%s ne ferme rien, et garde ce qui était lu', async (_nom, lectures, compte, relectures) => {
    monter();
    await screen.findByText('Visite de Mermoz');
    await screen.findByText('Bail de Fann');
    statutDesLectures = lectures;
    compteDuCookie = compte;
    await revenirSurLOnglet();

    expect(screen.getByText('Visite de Mermoz')).toBeInTheDocument();
    expect(screen.queryByText(EXPIREE)).toBeNull();
    expect(api.appels(ME)).toHaveLength(relectures);
  });

  it('« Se déconnecter » n’est pas une session expirée, même demandé après elle', async () => {
    function Deconnexion() {
      const { logout, refreshUser, sessionFermee } = useAuth();
      return (
        <>
          <button onClick={() => void refreshUser().then(logout)}>Quitter</button>
          <p>{sessionFermee ? 'expirée' : 'rien à dire'}</p>
        </>
      );
    }
    compteDuCookie = 401;
    rendre(<Deconnexion />);
    await userEvent.click(screen.getByRole('button', { name: 'Quitter' }));
    await act(() => api.auRepos());
    expect(screen.getByText('rien à dire')).toBeInTheDocument();
  });

  it('un visiteur sans compte ne relit rien', async () => {
    statutDesLectures = 401;
    monter({ compte: null, jeton: null, profil: null });
    await act(() => api.auRepos());
    expect(api.appels(ME)).toHaveLength(0);
  });
});

describe('dix codes de second facteur refusés (P316.04, TCK-3720)', () => {
  function Payer() {
    const garde = useGardeDoubleFacteur();
    return <button onClick={() => void garde?.('two_factor_step_up_required')}>Payer</button>;
  }

  it('le jeton révoqué : invite à se reconnecter, avec sa raison et le retour à la page, saisie gardée', async () => {
    api.refuser('POST', '/api/auth/two-factor/step-up', 401, { code: 'two_factor_step_up_revoked' });
    rendre(
      <AuthProvider initialUser={AWA as unknown as User} initialToken="jeton" initialActiveProfileId="agent:1">
        <GardeDoubleFacteur>
          <SessionOuverte>
            <Formulaire />
            <Payer />
          </SessionOuverte>
        </GardeDoubleFacteur>
      </AuthProvider>,
      { compte: null },
    );
    fireEvent.change(screen.getByLabelText('Prénom'), { target: { value: 'Ndèye' } });
    fireEvent.click(screen.getByRole('button', { name: 'Payer' }));
    fireEvent.change(await screen.findByLabelText('Code à 6 chiffres'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));

    const ecran = await screen.findByRole('dialog', { name: EXPIREE });
    expect(ecran).toHaveTextContent('Trop de codes invalides : cette session est fermée. Reconnectez-vous.');
    expect(screen.getByRole('link', { name: 'Se reconnecter' })).toHaveAttribute('href', `/auth/login?redirect=${encodeURIComponent(PAGE)}`);
    expect(screen.queryByLabelText('Code à 6 chiffres')).toBeNull();
    expect(screen.getByLabelText('Prénom')).toHaveValue('Ndèye');
    await act(() => api.auRepos());
    expect(api.appels('/api/auth/logout')).toHaveLength(1);
  });
});

describe('une première lecture refusée en 401, le compte se lisant encore (TCK-3212)', () => {
  const erreur = new ApiError(401, { message: 'Unauthenticated.' });
  const relire = vi.fn();
  it.each([
    ['QueryBoundary', <QueryBoundary key="q" query={{ isLoading: false, isError: true, error: erreur, data: undefined, refetch: relire }}>{() => null}</QueryBoundary>],
    ['ErreurDeLecture', <ErreurDeLecture key="e" erreur={erreur} message="Impossible de charger cette visite." onRetry={relire} retryLabel="Réessayer" />],
    ['DataState', <DataState key="d" loading={false} error="Impossible de charger." erreurBrute={erreur} onRetry={relire} retryLabel="Réessayer">{null}</DataState>],
  ])('%s invite à se reconnecter, sans « Réessayer »', async (_nom, bloc) => {
    rendre(bloc);
    expect(screen.getByRole('alert')).toHaveTextContent(EXPIREE);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Se reconnecter']);
  });
});
