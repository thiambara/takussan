/**
 * `useApiMutation` et la relecture qui suit une écriture (ADR-0155, TCK-3916 / P336.04).
 *
 * Le succès se dit dès que l'API a répondu : la relecture part au même moment, sans être attendue. L'attente reste
 * là où l'écran la nomme (`attendreLaRelecture`). Une ligne supprimée quitte la liste à la réponse (`retirer`).
 */
import { useQueryClient } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FavoriteNote, type AvailableFavorite } from '@/components/favorites/FavoriteNote';
import { OngletRecherches } from '@/components/favorites/suivi/OngletRecherches';
import { retirerDuCache } from '@/lib/retirer-du-cache';
import { useFavoritesQuery } from '@/lib/queries/favorites';
import { useSavedSearchesQuery } from '@/lib/queries/saved-searches';
import { doublerLApi } from '@/test/api-simulee';
import { rendre, rendreLeHook } from '@/test/rendu';

import { useApiMutation, useApiQuery } from '../useApiQuery';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();

/** Une première lecture servie, puis des relectures que le test retient. */
function lectureRetenue(chemin: string, avant: object, relecture: () => object) {
  let liberer = () => {};
  const porte = new Promise<void>((ouvrir) => {
    liberer = ouvrir;
  });
  let lectures = 0;
  api.sur('GET', chemin, async () => {
    lectures += 1;
    if (lectures === 1) return avant;
    await porte;
    return relecture();
  });
  return { liberer: () => liberer(), relectures: () => lectures - 1 };
}

function monterLeGeste(options: { attendreLaRelecture?: boolean } = {}) {
  const onSuccess = vi.fn();
  const monte = rendreLeHook(() => {
    const lecture = useApiQuery<{ data: string }>(['objet'], '/api/objet');
    const geste = useApiMutation<unknown, void>(
      { path: '/api/objet', method: 'PATCH', body: () => ({ valeur: 'b' }) },
      { invalidate: [['objet']], onSuccess, ...options },
    );
    return { lecture, geste };
  });
  return { ...monte, onSuccess };
}

describe('useApiMutation — la relecture n’est plus attendue (TCK-3916)', () => {
  it('dit le succès dès la réponse, relecture encore en route', async () => {
    const retenue = lectureRetenue('/api/objet', { data: 'a' }, () => ({ data: 'b' }));
    api.sur('PATCH', '/api/objet', {});
    const { result, onSuccess } = monterLeGeste();
    await waitFor(() => expect(result.current.lecture.data?.data).toBe('a'));

    act(() => result.current.geste.mutate());

    await waitFor(() => expect(result.current.geste.isSuccess).toBe(true));
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(retenue.relectures()).toBe(1);
    expect(result.current.lecture.data?.data).toBe('a');

    retenue.liberer();
    await waitFor(() => expect(result.current.lecture.data?.data).toBe('b'));
  });

  it('avec attendreLaRelecture, attend que la lecture soit neuve', async () => {
    const retenue = lectureRetenue('/api/objet', { data: 'a' }, () => ({ data: 'b' }));
    api.sur('PATCH', '/api/objet', {});
    const { result, onSuccess } = monterLeGeste({ attendreLaRelecture: true });
    await waitFor(() => expect(result.current.lecture.data?.data).toBe('a'));

    act(() => result.current.geste.mutate());
    await waitFor(() => expect(retenue.relectures()).toBe(1));
    expect(result.current.geste.isPending).toBe(true);
    expect(onSuccess).not.toHaveBeenCalled();

    retenue.liberer();
    await waitFor(() => expect(result.current.geste.isSuccess).toBe(true));
    expect(result.current.lecture.data?.data).toBe('b');
  });

  it.each([
    ['un refus 500', () => ({ statut: 500 })],
    ['une coupure du réseau', () => ({ statut: 0 })],
  ])('la relecture tombe sur %s : le succès reste dit', async (_nom, panne) => {
    const { statut } = panne();
    api.sur('GET', '/api/objet', { data: 'a' });
    api.sur('PATCH', '/api/objet', {});
    const { result, onSuccess } = monterLeGeste();
    await waitFor(() => expect(result.current.lecture.data?.data).toBe('a'));

    if (statut === 500) api.refuser('GET', '/api/objet', 500, { message: 'Server Error' });
    else {
      api.sur('GET', '/api/objet', () => {
        throw new TypeError('Failed to fetch');
      });
    }
    act(() => result.current.geste.mutate());

    await waitFor(() => expect(result.current.lecture.isError).toBe(true));
    expect(result.current.geste.isSuccess).toBe(true);
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });
});

describe('retirerDuCache (TCK-3916)', () => {
  const estLe2 = (l: { id: number }) => l.id === 2;
  const monter = () => rendreLeHook(() => useQueryClient()).result.current;

  it('ôte la ligne d’une liste et suit son total', () => {
    const client = monter();
    client.setQueryData(['l', 1], { data: [{ id: 1 }, { id: 2 }], meta: { total: 12, page: 1 } });
    retirerDuCache(client, { cle: ['l'], estElle: estLe2 });
    expect(client.getQueryData(['l', 1])).toEqual({ data: [{ id: 1 }], meta: { total: 11, page: 1 } });
  });

  it('ôte la ligne d’un défilement et suit le total de chaque page', () => {
    const client = monter();
    client.setQueryData(['d'], { pages: [{ data: [{ id: 1 }], meta: { total: 2 } }, { data: [{ id: 2 }], meta: { total: 2 } }], pageParams: [1, 2] });
    retirerDuCache(client, { cle: ['d'], estElle: estLe2 });
    expect(client.getQueryData(['d'])).toEqual({ pages: [{ data: [{ id: 1 }], meta: { total: 1 } }, { data: [], meta: { total: 1 } }], pageParams: [1, 2] });
  });

  it('ôte la ligne d’une liste rangée sous l’objet lu, à travers les rangées', () => {
    const client = monter();
    client.setQueryData(['o'], { data: { id: 9, pieces: [{ id: 2, photos: [{ id: 2 }, { id: 3 }] }] } });
    retirerDuCache(client, { cle: ['o'], dans: ['pieces', 'photos'], estElle: estLe2 });
    expect(client.getQueryData(['o'])).toEqual({ data: { id: 9, pieces: [{ id: 2, photos: [{ id: 3 }] }] } });
  });

  it('laisse telle quelle une forme qu’il ne connaît pas', () => {
    const client = monter();
    client.setQueryData(['x'], 'texte');
    client.setQueryData(['x', 'nul'], { data: null });
    retirerDuCache(client, { cle: ['x'], estElle: estLe2 });
    expect(client.getQueryData(['x'])).toBe('texte');
    expect(client.getQueryData(['x', 'nul'])).toEqual({ data: null });
  });
});

describe('les écrans, relecture retenue (TCK-3916)', () => {
  const RECHERCHES = [
    { id: 1, user_id: 1, name: 'Studio à Mermoz', criteria: {}, notification_frequency: 'daily', is_active: true, last_viewed_at: null, created_at: '2026-12-01T08:00:00Z' },
    { id: 2, user_id: 1, name: 'Villa aux Almadies', criteria: {}, notification_frequency: 'daily', is_active: true, last_viewed_at: null, created_at: '2026-12-01T08:00:00Z' },
  ];
  function Recherches() {
    const { data, isLoading, isError } = useSavedSearchesQuery();
    return <OngletRecherches recherches={data?.data ?? []} nouveaux={new Map()} chargement={isLoading} erreur={isError} onReessayer={() => {}} gestion />;
  }

  it('une suppression : la ligne quitte la liste à la réponse, sans attendre la relecture', async () => {
    const retenue = lectureRetenue('/api/saved-searches', { data: RECHERCHES }, () => ({ data: [RECHERCHES[1]] }));
    api.sur('DELETE', '/api/saved-searches/1', {});
    rendre(<Recherches />);
    await screen.findByText('Studio à Mermoz');

    await userEvent.click(screen.getByRole('button', { name: /Studio à Mermoz/ }));

    await waitFor(() => expect(screen.queryByText('Studio à Mermoz')).not.toBeInTheDocument());
    expect(retenue.relectures()).toBe(1);
    expect(screen.getByText('Villa aux Almadies')).toBeInTheDocument();
    retenue.liberer();
    await api.auRepos();
  });

  it('une suppression refusée : la ligne reste, et le refus se lit', async () => {
    api.sur('GET', '/api/saved-searches', { data: RECHERCHES });
    api.refuser('DELETE', '/api/saved-searches/1', 403, { message: 'Refusé.' });
    rendre(<Recherches />);
    await screen.findByText('Studio à Mermoz');
    await userEvent.click(screen.getByRole('button', { name: /Studio à Mermoz/ }));
    await screen.findByRole('alert');
    expect(screen.getByText('Studio à Mermoz')).toBeInTheDocument();
  });

  it('un formulaire rempli depuis la lecture : il se ferme sur la note neuve, jamais sur l’ancienne', async () => {
    const favori = (notes: string) => ({ id: 5, property_id: 7, user_id: 1, notes, created_at: '2026-12-01T08:00:00Z', availability: 'available', property: { id: 7 } });
    const retenue = lectureRetenue('/api/favorites', { data: [favori('Ancienne note')] }, () => ({ data: [favori('Note neuve')] }));
    api.sur('PATCH', '/api/favorites/7', {});
    function Note() {
      const { data } = useFavoritesQuery();
      const item = data?.data[0];
      return item ? <FavoriteNote item={item as AvailableFavorite} /> : null;
    }
    rendre(<Note />);
    await screen.findByText('Ancienne note');
    await userEvent.click(screen.getByRole('button'));
    const champ = screen.getByRole('textbox');
    await userEvent.clear(champ);
    await userEvent.type(champ, 'Note neuve{Tab}');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(retenue.relectures()).toBe(1));
    expect(screen.getByRole('textbox')).toHaveValue('Note neuve');
    expect(screen.queryByText('Ancienne note')).not.toBeInTheDocument();

    retenue.liberer();
    await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument());
    expect(screen.getByText('Note neuve')).toBeInTheDocument();
  });
});
