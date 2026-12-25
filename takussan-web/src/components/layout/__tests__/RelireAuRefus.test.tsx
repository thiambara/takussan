/**
 * TCK-3166 — une fiche lue au serveur se relit quand l'un de ses blocs, lu au navigateur, passe d'une lecture
 * réussie à un 403 : une fois, sans perdre la saisie, et jamais pour autre chose qu'un refus.
 */
import { useQuery } from '@tanstack/react-query';
import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiRequest, ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  useRouter: () => ROUTEUR,
}));
const ROUTEUR = { refresh };

import { RelireAuRefus } from '../RelireAuRefus';

const api = doublerLApi();
const statuts: Record<string, number> = {};
let codeDuRefus: string | undefined;
for (const bloc of ['taches', 'fil']) {
  api.sur('GET', `/api/${bloc}`, () => {
    if (statuts[bloc] !== 200) throw new ApiError(statuts[bloc], codeDuRefus ? { code: codeDuRefus } : {});
    return { data: [] };
  });
}
// TCK-3212 — un 401 fait relire le compte par `AuthProvider` ; ici, il se lit encore.
api.sur('GET', '/api/auth/me', { id: 1, roles: ['agent'], agency_id: 1 });

function Bloc({ nom }: { readonly nom: string }) {
  const q = useQuery({ queryKey: [nom], queryFn: () => apiRequest(`/api/${nom}`) });
  return <p>{`${nom} : ${q.isError ? 'refusé' : q.status}`}</p>;
}

async function ouvrir() {
  const rendu = rendre(
    <>
      <RelireAuRefus />
      <Bloc nom="taches" />
      <Bloc nom="fil" />
      <input aria-label="Note" />
    </>,
  );
  await act(() => api.auRepos());
  return {
    relire: () =>
      act(async () => {
        await rendu.client.refetchQueries();
        await api.auRepos();
      }),
    rendu,
  };
}

beforeEach(() => {
  refresh.mockClear();
  codeDuRefus = undefined;
  statuts.taches = 200;
  statuts.fil = 200;
});

describe('RelireAuRefus', () => {
  it('un bloc lu puis refusé relit la page une fois, et la saisie reste', async () => {
    const { relire } = await ouvrir();
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'rappeler lundi' } });
    statuts.taches = 403;
    await relire();
    expect(screen.getByText('taches : refusé')).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Note')).toHaveValue('rappeler lundi');

    // Toujours refusé à la relecture suivante : la page a déjà été relue pour ce refus.
    await relire();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('plusieurs blocs refusés ensemble : une seule relecture', async () => {
    const { relire } = await ouvrir();
    statuts.taches = 403;
    statuts.fil = 403;
    await relire();
    expect(screen.getByText('fil : refusé')).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('un second bloc refusé plus tard relit la page : le premier refus la laissait peut-être lisible', async () => {
    const { relire } = await ouvrir();
    statuts.taches = 403;
    await relire();
    statuts.fil = 403;
    await relire();
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it.each([500, 404, 401])('un bloc en %i ne relit rien', async (statut) => {
    const { relire } = await ouvrir();
    statuts.taches = statut;
    await relire();
    expect(screen.getByText('taches : refusé')).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  // P316.06 (TCK-3716) — la relecture mènerait à l'enrôlement, et la saisie partirait avec la fiche.
  it.each(['two_factor_required', 'two_factor_step_up_required'])(
    'un bloc refusé pour le second facteur (%s) ne relit rien, et la saisie reste',
    async (code) => {
      const { relire } = await ouvrir();
      fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'rappeler lundi' } });
      statuts.taches = 403;
      codeDuRefus = code;
      await relire();
      expect(screen.getByText('taches : refusé')).toBeInTheDocument();
      expect(refresh).not.toHaveBeenCalled();
      expect(screen.getByLabelText('Note')).toHaveValue('rappeler lundi');

      // Le second facteur confirmé, un vrai refus relit la page comme avant.
      statuts.taches = 200;
      await relire();
      statuts.taches = 403;
      codeDuRefus = undefined;
      await relire();
      expect(refresh).toHaveBeenCalledTimes(1);
    },
  );

  it('un bloc refusé dès sa première lecture ne relit rien', async () => {
    statuts.taches = 403;
    const { relire } = await ouvrir();
    await relire();
    expect(screen.getByText('taches : refusé')).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('une relecture déjà partie quand la fiche s’ouvre, sur une réponse gardée, compte aussi', async () => {
    const { rendu } = await ouvrir();
    statuts.taches = 403;
    rendu.rerender(<Bloc nom="taches" />);
    let relecture!: Promise<void>;
    await act(async () => {
      relecture = rendu.client.refetchQueries({ queryKey: ['taches'] });
      rendu.rerender(
        <>
          <Bloc nom="taches" />
          <RelireAuRefus />
        </>,
      );
    });
    await act(async () => {
      await relecture;
      await api.auRepos();
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('une relecture réussie, ou le retour sur l’onglet, ne relit rien', async () => {
    const { relire } = await ouvrir();
    await relire();
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
      await api.auRepos();
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('la fiche quittée n’écoute plus', async () => {
    const { rendu } = await ouvrir();
    statuts.taches = 403;
    rendu.rerender(<Bloc nom="taches" />);
    await act(async () => {
      await rendu.client.refetchQueries();
      await api.auRepos();
    });
    expect(screen.getByText('taches : refusé')).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });
});
