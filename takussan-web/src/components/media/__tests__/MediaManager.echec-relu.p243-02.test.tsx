import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { withIntl } from '@/test/intl';
import { MediaManager, type MediaItem } from '../MediaManager';

/**
 * P243.02 (TCK-2371) — un geste refusé de la grille remettait l'instantané ENTIER pris avant lui.
 * Deux gestes en vol se recouvraient : une suppression refusée après une autre acceptée faisait
 * reparaître la photo supprimée en base. Décision du porteur : sur l'échec, la liste se relit.
 */
vi.mock('@/lib/reduire-photo', () => ({
  reduirePhoto: vi.fn(async (f: File) => f),
  reduirePhotos: vi.fn(async (fs: readonly File[]) => [...fs]),
  reduirePhotosSousPlafond: vi.fn(async (fs: readonly File[]) => [...fs]),
}));

const PHOTOS: MediaItem[] = [
  { id: 1, thumbnail: 't1', order: 1 },
  { id: 2, thumbnail: 't2', order: 2 },
  { id: 3, thumbnail: 't3', order: 3 },
];

const vignettes = () =>
  screen.getAllByTestId('media-tile').map((tuile) => tuile.querySelector('img')?.getAttribute('src'));

function differee() {
  let rejeter!: (e: Error) => void;
  const promesse = new Promise<void>((_, r) => {
    rejeter = r;
  });
  return { promesse, rejeter };
}

describe('<MediaManager> — un geste refusé relit la liste (P243.02)', () => {
  it('suppression de 1 refusée après celle de 2 acceptée : la grille rend 1 et 3, pas 2', async () => {
    const refus = differee();
    const onDelete = vi.fn(async (id: number) => (id === 1 ? refus.promesse : undefined));
    // Le serveur, relu : 2 est supprimée, 1 ne l'est pas.
    const onRelire = vi.fn(async () => [PHOTOS[0], PHOTOS[2]]);
    render(withIntl(
      <MediaManager items={PHOTOS} onUpload={vi.fn()} onReorder={vi.fn()} onDelete={onDelete} onRelire={onRelire} />,
    ));

    const [supprimer1, supprimer2] = screen.getAllByRole('button', { name: /supprimer/i });
    await userEvent.click(supprimer1);
    await userEvent.click(supprimer2);
    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(2));
    refus.rejeter(new Error('refusé'));

    await waitFor(() => expect(onRelire).toHaveBeenCalled());
    await waitFor(() => expect(vignettes()).toEqual(['t1', 't3']));
  });

  it('suppression de 1 refusée pendant que celle de 2 est en vol : 2 ne reparaît pas avant sa réponse', async () => {
    const refus = differee();
    const enVol = new Promise<void>(() => {});
    const onDelete = vi.fn(async (id: number) => (id === 1 ? refus.promesse : enVol));
    // Relue avant que la suppression de 2 n'aboutisse : le serveur la porte encore.
    const onRelire = vi.fn(async () => PHOTOS);
    render(withIntl(
      <MediaManager items={PHOTOS} onUpload={vi.fn()} onReorder={vi.fn()} onDelete={onDelete} onRelire={onRelire} />,
    ));

    const [supprimer1, supprimer2] = screen.getAllByRole('button', { name: /supprimer/i });
    await userEvent.click(supprimer1);
    await userEvent.click(supprimer2);
    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(2));
    refus.rejeter(new Error('refusé'));

    await waitFor(() => expect(onRelire).toHaveBeenCalled());
    await waitFor(() => expect(vignettes()).toEqual(['t1', 't3']));
  });

  it('un réordonnancement refusé rend l’ordre relu du serveur', async () => {
    const onReorder = vi.fn(async () => {
      throw new Error('refusé');
    });
    const onRelire = vi.fn(async () => [PHOTOS[2], PHOTOS[0], PHOTOS[1]]);
    render(withIntl(
      <MediaManager items={PHOTOS} onUpload={vi.fn()} onReorder={onReorder} onDelete={vi.fn()} onRelire={onRelire} />,
    ));

    await userEvent.click(screen.getAllByRole('button', { name: /couverture/i })[0]);

    await waitFor(() => expect(vignettes()).toEqual(['t3', 't1', 't2']));
  });
});

describe('<MediaManager> — un déplacement réussi relit la liste (TCK-3822, P330.09)', () => {
  const D: MediaItem = { id: 4, thumbnail: 't4', order: 1 };
  const couverture = (src: string) => {
    const tuile = screen.getAllByTestId('media-tile').find((v) => v.querySelector('img')?.getAttribute('src') === src)!;
    return userEvent.click(within(tuile).getByRole('button', { name: /couverture/i }));
  };

  it('la photo qu’un autre a mise en tête paraît, à sa place', async () => {
    const onReorder = vi.fn(async () => {});
    const onRelire = vi.fn(async () => [D, PHOTOS[1], PHOTOS[0], PHOTOS[2]]);
    render(withIntl(<MediaManager items={PHOTOS} onUpload={vi.fn()} onReorder={onReorder} onDelete={vi.fn()} onRelire={onRelire} />));

    await couverture('t2');

    await waitFor(() => expect(vignettes()).toEqual(['t4', 't2', 't1', 't3']));
    expect(onReorder).toHaveBeenCalledWith({ mediaId: 2, position: 1 });
  });

  it('une liste demandée avant le geste suivant ne le défait pas', async () => {
    let rendrePremiere!: (liste: MediaItem[]) => void;
    const onRelire = vi.fn<() => Promise<MediaItem[]>>()
      .mockImplementationOnce(() => new Promise((r) => (rendrePremiere = r)))
      .mockResolvedValue([PHOTOS[2], PHOTOS[1], PHOTOS[0]]);
    render(withIntl(<MediaManager items={PHOTOS} onUpload={vi.fn()} onReorder={vi.fn(async () => {})} onDelete={vi.fn()} onRelire={onRelire} />));

    await couverture('t2');
    await waitFor(() => expect(onRelire).toHaveBeenCalledTimes(1));
    await couverture('t3');
    await waitFor(() => expect(onRelire).toHaveBeenCalledTimes(2));
    await act(async () => rendrePremiere([PHOTOS[1], PHOTOS[0], PHOTOS[2]]));

    expect(vignettes()).toEqual(['t3', 't2', 't1']);
  });

  it('une relecture en panne garde le déplacement enregistré', async () => {
    const onRelire = vi.fn(async () => {
      throw new Error('panne');
    });
    render(withIntl(<MediaManager items={PHOTOS} onUpload={vi.fn()} onReorder={vi.fn(async () => {})} onDelete={vi.fn()} onRelire={onRelire} />));

    await couverture('t3');

    await waitFor(() => expect(onRelire).toHaveBeenCalled());
    expect(vignettes()).toEqual(['t3', 't1', 't2']);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
