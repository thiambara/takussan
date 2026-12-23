/**
 * TCK-3212 (P262.08) — la session coupée pendant que l'écran est ouvert. Vrais `AuthProvider`, `QueryBoundary` et
 * `useApiQuery`, réseau simulé : le 401 arrive par la relecture du retour sur l'onglet.
 */
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DataState } from '@/components/console/DataState';
import { ErreurDeLecture } from '@/components/feedback';
import { QueryBoundary } from '@/components/shared/QueryBoundary';
import { useAuth } from '@/context/AuthContext';
import { useApiQuery } from '@/hooks/useApiQuery';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';

import { SessionOuverte } from '../SessionOuverte';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const EXPIREE = 'Votre session a expiré';
const ME = '/api/auth/me';
const PAGE = '/app/visits?vue=semaine&page=2';

const api = doublerLApi();
let statutDesLectures: number;
let statutDuCompte: number;
const lire = (corps: unknown) => () => {
  if (statutDesLectures !== 200) throw new ApiError(statutDesLectures, { message: 'Unauthenticated.' });
  return corps;
};
api.sur('GET', '/api/visites', lire({ data: 'Visite de Mermoz' }));
api.sur('GET', '/api/baux', lire({ data: 'Bail de Fann' }));
api.sur('GET', ME, () => {
  if (statutDuCompte !== 200) throw new ApiError(statutDuCompte, { message: 'Unauthenticated.' });
  return { id: 1, roles: ['agent'], agency_id: 1 };
});
api.sur('POST', '/api/auth/logout', {});

function Bloc({ cle }: { readonly cle: string }) {
  const lecture = useApiQuery<{ data: string }>([cle], `/api/${cle}`, { staleTime: 0 });
  return <QueryBoundary query={lecture}>{(d) => <p>{d.data}</p>}</QueryBoundary>;
}

const monter = (compte?: null) =>
  rendre(
    <SessionOuverte>
      <Bloc cle="visites" />
      <Bloc cle="baux" />
    </SessionOuverte>,
    compte === null ? { compte } : {},
  );

/** La personne revient sur l'onglet : React Query relit les listes périmées. */
async function revenirSurLOnglet() {
  await act(async () => void window.dispatchEvent(new Event('visibilitychange')));
  await act(() => api.auRepos());
}

beforeEach(() => {
  statutDesLectures = 200;
  statutDuCompte = 200;
  navigationDeTest.reinitialiser();
  window.history.replaceState(null, '', PAGE);
});

describe('SessionOuverte (TCK-3212)', () => {
  it('401 au retour sur l’onglet : la session se dit expirée, et la connexion ramène à la même page', async () => {
    monter();
    expect(await screen.findByText('Visite de Mermoz')).toBeInTheDocument();
    expect(await screen.findByText('Bail de Fann')).toBeInTheDocument();
    statutDesLectures = 401;
    statutDuCompte = 401;
    await revenirSurLOnglet();

    expect(screen.getByRole('alert')).toHaveTextContent(EXPIREE);
    expect(screen.queryByText('Visite de Mermoz')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    // Deux lectures refusées ensemble, une seule relecture du compte.
    expect(api.appels(ME)).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: 'Se reconnecter' }));
    expect(navigationDeTest.push.mock.calls.map(([href]) => href)).toEqual([`/auth/login?redirect=${encodeURIComponent(PAGE)}`]);
  });

  it.each([
    ['un 401 propre à une route, le compte se lisant encore', 401, 200, 1],
    ['un 401, le compte étant injoignable', 401, 503, 1],
    ['une panne', 503, 200, 0],
  ])('%s ne ferme rien, et garde ce qui était lu', async (_nom, lectures, compte, relectures) => {
    monter();
    await screen.findByText('Visite de Mermoz');
    await screen.findByText('Bail de Fann');
    statutDesLectures = lectures;
    statutDuCompte = compte;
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
    statutDuCompte = 401;
    rendre(<Deconnexion />);
    await userEvent.click(screen.getByRole('button', { name: 'Quitter' }));
    await act(() => api.auRepos());
    expect(screen.getByText('rien à dire')).toBeInTheDocument();
  });

  it('un visiteur sans compte ne relit rien', async () => {
    statutDesLectures = 401;
    monter(null);
    await act(() => api.auRepos());
    expect(api.appels(ME)).toHaveLength(0);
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
