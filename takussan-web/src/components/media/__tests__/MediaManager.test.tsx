import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { withIntl } from '@/test/intl';
import {
  MediaDropzone,
  MediaManager,
  type MediaItem,
} from '../MediaManager';

/**
 * TCK-071 — MediaManager & MediaDropzone tests.
 *
 * We exercise the three AC not already covered by the server contract:
 *  - multi-file upload populates per-file progress entries
 *  - unsupported MIME shows a per-file error without interrupting the
 *    valid siblings (validation is done in the dropzone for pending
 *    files, and in MediaManager for direct uploads)
 *  - reordering via the native API calls `onReorder({ mediaId, position })` and
 *    the first id after a move becomes the cover.
 */

// TCK-542 : la réduction des photos, doublée pour que l'envoi se voie. Par défaut elle rend
// l'original ; un test la fait rendre un fichier marqué pour prouver que c'est LUI qui part.
const reduction = vi.hoisted(() => ({
  reduirePhoto: vi.fn(async (f: File) => f),
  reduirePhotos: vi.fn(async (fs: readonly File[]) => [...fs]),
  reduirePhotosSousPlafond: vi.fn(async (fs: readonly File[]) => [...fs]),
}));
vi.mock('@/lib/reduire-photo', () => reduction);

function reduite(f: File): File {
  return new File(['r'], `reduite-${f.name}`, { type: f.type });
}

function makeFile(name: string, type: string, size = 1024): File {
  const blob = new Blob(['x'.repeat(size)], { type });
  return new File([blob], name, { type });
}

describe('<MediaDropzone>', () => {
  it('accepts a batch of valid images and emits via onChange', async () => {
    const onChange = vi.fn();
    const onRemove = vi.fn();
    render(withIntl(<MediaDropzone files={[]} onChange={onChange} onRemove={onRemove} />));

    const input = screen.getByTestId('media-dropzone-input') as HTMLInputElement;
    const files = [
      makeFile('a.jpg', 'image/jpeg'),
      makeFile('b.png', 'image/png'),
    ];
    await userEvent.upload(input, files);

    expect(onChange).toHaveBeenCalledTimes(1);
    const emitted = onChange.mock.calls[0][0] as File[];
    expect(emitted).toHaveLength(2);
    expect(emitted.map((f) => f.name)).toEqual(['a.jpg', 'b.png']);
  });

  it('rejects an unsupported MIME with a visible error and does not emit', async () => {
    const onChange = vi.fn();
    const onRemove = vi.fn();
    render(withIntl(<MediaDropzone files={[]} onChange={onChange} onRemove={onRemove} />));

    const input = screen.getByTestId('media-dropzone-input') as HTMLInputElement;
    // Bypass `userEvent.upload`, which filters on the `accept` attribute
    // and would hide the error path from this unit test.
    fireEvent.change(input, {
      target: { files: [makeFile('bad.exe', 'application/octet-stream')] },
    });

    // TCK-596 — la zone réduit avant de valider : le verdict arrive après une promesse.
    expect(await screen.findByRole('alert')).toHaveTextContent(/non supporté/i);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('rejects a file larger than maxSize', async () => {
    const onChange = vi.fn();
    const onRemove = vi.fn();
    render(withIntl(<MediaDropzone
        files={[]}
        onChange={onChange}
        onRemove={onRemove}
        maxSize={10}
      />),
    );

    const input = screen.getByTestId('media-dropzone-input') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [makeFile('big.jpg', 'image/jpeg', 100)] },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(/dépasse/);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('<MediaManager>', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const items: MediaItem[] = [
    { id: 1, thumbnail: 't1', order: 1 },
    { id: 2, thumbnail: 't2', order: 2 },
    { id: 3, thumbnail: 't3', order: 3 },
  ];

  it('P306.04 — photo supprimée : le focus va à la photo voisine, puis au titre ; la phrase attend la réponse', async () => {
    let repondre: () => void = () => {};
    const onDelete = vi.fn(() => new Promise<void>((r) => (repondre = r)));
    render(withIntl(<MediaManager items={items} onUpload={vi.fn()} onReorder={vi.fn()} onDelete={onDelete} />));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const vignettes = () => screen.getAllByTestId('media-tile');
    const photo = (src: string) => vignettes().find((v) => v.querySelector('img')?.getAttribute('src') === src)!;
    const supprimer = (src: string) => within(photo(src)).getByRole('button', { name: 'Supprimer cette photo' });

    supprimer('t2').focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(photo('t3')).toHaveFocus());
    expect(screen.queryByText('Photo supprimée')).toBeNull();
    await user.keyboard('{Enter}{Enter}');
    expect(onDelete).toHaveBeenCalledTimes(1);
    await act(async () => repondre());
    expect(screen.getByText('Photo supprimée').closest('[role="status"]')).not.toBeNull();

    supprimer('t3').focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(photo('t1')).toHaveFocus());
    await act(async () => repondre());
    supprimer('t1').focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByRole('heading', { level: 3 })).toHaveFocus());
  });

  it('P306.04 — suppression refusée : la photo revient, aucune phrase', async () => {
    render(withIntl(<MediaManager items={items} onUpload={vi.fn()} onReorder={vi.fn()} onDelete={vi.fn().mockRejectedValue(new Error('non'))} />));
    await act(async () => fireEvent.click(within(screen.getAllByTestId('media-tile')[1]).getByRole('button', { name: 'Supprimer cette photo' })));
    await waitFor(() => expect(screen.getAllByTestId('media-tile')).toHaveLength(3));
    expect(screen.queryByText('Photo supprimée')).toBeNull();
  });

  it('renders the grid and flags the first tile as cover', () => {
    render(withIntl(<MediaManager
        items={items}
        onUpload={vi.fn()}
        onReorder={vi.fn()}
        onDelete={vi.fn()}
      />),
    );
    const tiles = screen.getAllByTestId('media-tile');
    expect(tiles).toHaveLength(3);
    expect(tiles[0]).toHaveAttribute('data-cover', 'true');
    expect(tiles[1]).toHaveAttribute('data-cover', 'false');
  });

  it('TCK-542 — uploads the REDUCED photos, and validates their reduced size', async () => {
    reduction.reduirePhotos.mockImplementationOnce(async (fs) => fs.map(reduite));
    const onUpload = vi
      .fn<(files: File[]) => Promise<MediaItem[]>>()
      .mockResolvedValue([{ id: 99, thumbnail: 'new' }]);

    render(withIntl(<MediaManager
        items={[]}
        onUpload={onUpload}
        onReorder={vi.fn()}
        onDelete={vi.fn()}
        maxSize={2048}
      />),
    );

    // 12 Ko choisis, au-dessus du plafond de 2 Ko : c'est la taille RÉDUITE qui se juge.
    fireEvent.change(screen.getByTestId('media-manager-input'), {
      target: { files: [makeFile('salon.jpg', 'image/jpeg', 12 * 1024)] },
    });

    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));
    expect((onUpload.mock.calls[0][0] as File[]).map((f) => f.name)).toEqual(['reduite-salon.jpg']);
  });

  it('reports a per-file error on unsupported MIME without blocking valid uploads', async () => {
    const onUpload = vi
      .fn<(files: File[]) => Promise<MediaItem[]>>()
      .mockResolvedValue([{ id: 99, thumbnail: 'new' }]);

    render(withIntl(<MediaManager
        items={[]}
        onUpload={onUpload}
        onReorder={vi.fn()}
        onDelete={vi.fn()}
      />),
    );

    const input = screen.getByTestId('media-manager-input') as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [
          makeFile('ok.jpg', 'image/jpeg'),
          makeFile('bad.exe', 'application/octet-stream'),
        ],
      },
    });

    // Both entries rendered, one flagged "error".
    const progressList = await screen.findByTestId('media-manager-progress');
    const entries = within(progressList).getAllByRole('listitem');
    expect(entries).toHaveLength(2);
    // `findBy` : les lignes s'affichent d'abord en attente, pendant la réduction des photos
    // (TCK-542) ; la validation — et donc l'erreur — vient juste après.
    expect(await within(progressList).findByRole('alert')).toHaveTextContent(
      /non supporté/i,
    );

    // Only the valid file was forwarded to onUpload.
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));
    const uploadedBatch = onUpload.mock.calls[0][0] as File[];
    expect(uploadedBatch).toHaveLength(1);
    expect(uploadedBatch[0].name).toBe('ok.jpg');
  });

  it('TCK-673 — une requête PAR PHOTO : un échec reste sur sa ligne, les autres passent', async () => {
    // Le lot partait en UNE requête, plafonnée à 1 Mo par Next : au-delà, tout tombait d'un coup,
    // après une progression simulée jusqu'à 85 %.
    const onUpload = vi
      .fn<(files: File[]) => Promise<MediaItem[]>>()
      .mockResolvedValueOnce([{ id: 11, thumbnail: 'a' }])
      .mockRejectedValueOnce(new Error('Trop lourde'))
      .mockResolvedValueOnce([{ id: 13, thumbnail: 'c' }]);

    render(withIntl(<MediaManager items={[]} onUpload={onUpload} onReorder={vi.fn()} onDelete={vi.fn()} />));

    fireEvent.change(screen.getByTestId('media-manager-input'), {
      target: {
        files: [
          makeFile('a.jpg', 'image/jpeg'),
          makeFile('b.jpg', 'image/jpeg', 2048),
          makeFile('c.jpg', 'image/jpeg', 4096),
        ],
      },
    });

    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(3));
    expect(onUpload.mock.calls.map(([fs]) => (fs as File[]).map((f) => f.name))).toEqual([
      ['a.jpg'],
      ['b.jpg'],
      ['c.jpg'],
    ]);

    const lignes = within(screen.getByTestId('media-manager-progress')).getAllByRole('listitem');
    await waitFor(() =>
      expect(lignes[2].querySelector('[data-testid="progress-bar"]')).toHaveAttribute('data-status', 'done'),
    );
    expect(lignes[0].querySelector('[data-testid="progress-bar"]')).toHaveAttribute('data-status', 'done');
    expect(within(lignes[1]).getByRole('alert')).toHaveTextContent('Trop lourde');
    expect(screen.getAllByTestId('media-tile')).toHaveLength(2);
  });

  it('TCK-673 — la photo suivante attend que la précédente ait abouti', async () => {
    let terminer: (items: MediaItem[]) => void = () => {};
    const onUpload = vi
      .fn<(files: File[]) => Promise<MediaItem[]>>()
      .mockImplementationOnce(() => new Promise((r) => (terminer = r)))
      .mockResolvedValueOnce([{ id: 2, thumbnail: 'b' }]);

    render(withIntl(<MediaManager items={[]} onUpload={onUpload} onReorder={vi.fn()} onDelete={vi.fn()} />));
    fireEvent.change(screen.getByTestId('media-manager-input'), {
      target: { files: [makeFile('a.jpg', 'image/jpeg'), makeFile('b.jpg', 'image/jpeg', 2048)] },
    });

    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));
    const barres = () => screen.getAllByTestId('progress-bar').map((b) => b.getAttribute('data-status'));
    expect(barres()).toEqual(['uploading', 'pending']);

    await act(async () => terminer([{ id: 1, thumbnail: 'a' }]));
    await waitFor(() => expect(barres()).toEqual(['done', 'done']));
    expect(onUpload).toHaveBeenCalledTimes(2);
  });

  it('reorders tiles via native drag-drop and sends the move, not the grid (TCK-3822)', async () => {
    vi.useRealTimers(); // drag/drop test doesn't need fake timers
    const onReorder = vi.fn().mockResolvedValue(undefined);
    render(withIntl(<MediaManager
        items={items}
        onUpload={vi.fn()}
        onReorder={onReorder}
        onDelete={vi.fn()}
      />),
    );

    const tiles = screen.getAllByTestId('media-tile');
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      setData: vi.fn(),
      getData: vi.fn(),
    };

    // Drag tile 3 (id=3) onto tile at index 0 — expect new order [3, 1, 2].
    await act(async () => {
      fireEvent.dragStart(tiles[2], { dataTransfer });
      fireEvent.dragOver(tiles[0], { dataTransfer });
      fireEvent.drop(tiles[0], { dataTransfer });
    });

    await waitFor(() => expect(onReorder).toHaveBeenCalledTimes(1));
    expect(onReorder).toHaveBeenCalledWith({ mediaId: 3, position: 1 });

    // Grid reflects new order with id=3 now the cover.
    const after = screen.getAllByTestId('media-tile');
    expect(after[0]).toHaveAttribute('data-cover', 'true');
  });
});
