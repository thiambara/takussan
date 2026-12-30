/**
 * TCK-3948 (P322.08, ADR-0149) — au retour, la page gardée par Next se relit une fois si une écriture a réussi entre-temps.
 * Le vrai client de l'application et les vrais hooks ; l'historique est celui de jsdom.
 */
import { QueryClientProvider, useMutation } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useApiMutation } from '@/hooks/useApiQuery';
import { useFermeAuRetour } from '@/hooks/useFermeAuRetour';
import { ApiError } from '@/lib/api';
import { marquerUneEcriture, prendreLaMarque } from '@/lib/marque-d-ecriture';
import { createQueryClient } from '@/lib/query-client';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { RelectureAuRetour } from '../RelectureAuRetour';

const nav = vi.hoisted(() => ({ chemin: '/app/visits', requete: '', refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.chemin,
  useSearchParams: () => new URLSearchParams(nav.requete),
  useRouter: () => ({ refresh: nav.refresh }),
}));

const api = doublerLApi();
api.sur('POST', '/api/reussi', () => ({ data: null }));
api.sur('POST', '/api/refuse', () => {
  throw new ApiError(422, { message: 'Refus' });
});

let rerendre: () => void;

function Ecran() {
  const [feuille, setFeuille] = useState(false);
  const reussi = useApiMutation({ path: '/api/reussi' });
  const refuse = useApiMutation({ path: '/api/refuse' });
  const action = useMutation({ mutationFn: async () => ({ ok: false as const, message: 'Refus' }) });
  useFermeAuRetour(feuille, () => setFeuille(false));
  return (
    <>
      <button onClick={() => reussi.mutate()}>Écrire</button>
      <button onClick={() => refuse.mutate()}>Écrire, refusé</button>
      <button onClick={() => action.mutate()}>Action serveur refusée</button>
      <button onClick={() => setFeuille(true)}>Ouvrir la feuille</button>
      <p>{feuille ? 'feuille ouverte' : 'feuille fermée'}</p>
      <p>{[reussi.status, refuse.status, action.status].join(' ')}</p>
    </>
  );
}

function Coque({ dansApp = true }: { readonly dansApp?: boolean }) {
  const [client] = useState(createQueryClient);
  const [, setN] = useState(0);
  useEffect(() => {
    rerendre = () => setN((n) => n + 1);
  }, []);
  return (
    <QueryClientProvider client={client}>
      <Ecran />
      {dansApp ? <RelectureAuRetour /> : null}
    </QueryClientProvider>
  );
}

/** Ce que Next rend une fois la page de l'adresse courante prête. */
function laPageSeRend() {
  nav.chemin = window.location.pathname;
  nav.requete = window.location.search.slice(1);
  act(() => rerendre());
}
function suivreUnLien(adresse: string) {
  window.history.pushState({}, '', adresse);
  laPageSeRend();
}
async function reculer(pas = -1) {
  const recu = new Promise((r) => window.addEventListener('popstate', r, { once: true }));
  await act(async () => {
    window.history.go(pas);
    await recu;
  });
}
const cliquer = (nom: string) => userEvent.click(screen.getByRole('button', { name: nom }));

beforeEach(() => {
  prendreLaMarque();
  window.history.pushState({}, '', '/app/visits');
  nav.chemin = '/app/visits';
  nav.requete = '';
  nav.refresh.mockClear();
});

describe('RelectureAuRetour — la page gardée se relit au retour qui suit une écriture réussie', () => {
  it('écriture réussie, puis retour : une relecture, la page rendue ; le retour suivant n’en refait pas', async () => {
    rendre(<Coque />);
    suivreUnLien('/app/visits/7');
    await cliquer('Écrire');
    await screen.findByText(/^success/);
    expect(nav.refresh).not.toHaveBeenCalled();

    await reculer();
    // La page quittée est encore rendue, et peut se re-rendre : relire ici porterait sur elle.
    act(() => rerendre());
    expect(nav.refresh).not.toHaveBeenCalled();
    laPageSeRend();
    expect(nav.refresh).toHaveBeenCalledTimes(1);

    suivreUnLien('/app/visits/8');
    await reculer();
    laPageSeRend();
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it('un retour qui ne change que la requête relit aussi', async () => {
    rendre(<Coque />);
    suivreUnLien('/app/visits?q=deux%20mots');
    suivreUnLien('/app/visits?vue=jour');
    act(() => marquerUneEcriture());
    await reculer();
    laPageSeRend();
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it.each(['Écrire, refusé', 'Action serveur refusée'])('« %s », puis retour : aucune relecture', async (nom) => {
    rendre(<Coque />);
    suivreUnLien('/app/visits/7');
    await cliquer(nom);
    await screen.findByText(nom === 'Écrire, refusé' ? 'idle error idle' : 'idle idle success');
    await reculer();
    laPageSeRend();
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it('retour sans écriture : aucune relecture ; écriture suivie d’un lien : aucune non plus', async () => {
    rendre(<Coque />);
    suivreUnLien('/app/visits/7');
    await reculer();
    laPageSeRend();
    act(() => marquerUneEcriture());
    suivreUnLien('/app/visits/8');
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it('une feuille fermée par le retour, à la même adresse, ne relit rien et garde la marque', async () => {
    rendre(<Coque />);
    suivreUnLien('/app/visits/7');
    await cliquer('Écrire');
    await cliquer('Ouvrir la feuille');
    await screen.findByText('feuille ouverte');
    await reculer();
    await screen.findByText('feuille fermée');
    laPageSeRend();
    // Le retour a servi à la feuille : le lien suivi ensuite ne le reprend pas à son compte.
    suivreUnLien('/app/visits/8');
    expect(nav.refresh).not.toHaveBeenCalled();

    await reculer();
    laPageSeRend();
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
  });

  it('revenir d’une page publique, où la coque n’était pas montée, relit aussi', async () => {
    const { rerender } = rendre(<Coque />);
    act(() => marquerUneEcriture());
    window.history.pushState({}, '', '/fr/properties');
    rerender(<Coque dansApp={false} />);
    await reculer();
    nav.chemin = window.location.pathname;
    rerender(<Coque />);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });
});
