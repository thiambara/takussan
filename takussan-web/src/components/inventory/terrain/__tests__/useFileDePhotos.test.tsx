/**
 * La file des photos de l'état des lieux contre le réseau (TCK-3920, P336.05) : une photo par appel, sans relecture entre
 * deux, puis UNE relecture de la fiche. Vrais crochets, API simulée ; la file face aux échecs : `ParcoursDeTerrain`.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useInventory } from '@/lib/queries/inventory';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/hooks/useMatchesMedia', () => ({ useMatchesMedia: () => false, useMatchesMaxWidth: () => true }));
// La réduction passe par un canvas, que jsdom n'a pas : les fichiers passent tels quels.
vi.mock('@/lib/reduire-photo', () => ({ reduirePhotosSousPlafond: async (f: File[]) => f }));

import { ParcoursDeTerrain } from '../ParcoursDeTerrain';

const api = doublerLApi();
const FICHE = '/api/inventories/7';
const ENVOI = `${FICHE}/room-photos`;

interface Jointe {
  readonly id: number;
  readonly url: string;
  readonly room_id: string;
  readonly room_name: string;
}
let jointes: Jointe[] = [];
let lectures = 0;
/** Ce que rend une relecture : retenue, coupée, ou servie. */
let relecture: () => Promise<void> = async () => {};

const fiche = () => ({
  data: {
    id: 7, lease_id: null, property_id: 2, type: 'move_in', conducted_by: 1, tenant_id: 4, conducted_at: '2026-12-13T09:00:00Z', status: 'draft',
    general_condition: 'good', notes: null, tenant_signed: false, tenant_signed_at: null, owner_signed: false, owner_signed_at: null,
    created_at: '2026-12-13T09:00:00Z', can_sign_as: [], sign_on_behalf_of: null, abilities: { update: true, edit: true, submit: true },
    rooms: [{ id: 'sejour', name: 'Séjour', condition: 'good', notes: null, completed: false, elements: [] }],
    room_photos: [{ room_id: 'sejour', room_name: 'Séjour', photos: jointes }],
  },
});

function Parcours() {
  const { data } = useInventory(7);
  return data ? <ParcoursDeTerrain inventory={data.data} pieceDemandee={null} /> : null;
}

const photo = (n: number) => new File([`photo-${n}`], `photo-${n}.jpg`, { type: 'image/jpeg' });
const envois = () => api.appels(ENVOI).map((a) => (a.corps as FormData).getAll('photos[]').map((f) => (f as File).name));
const enAttente = () => screen.queryAllByAltText('Photo en attente d’envoi');
const vignettes = () => screen.queryAllByAltText(/^Photo \d+ de la pièce Séjour$/);

async function prendre(...fichiers: File[]) {
  const { container } = rendre(<Parcours />);
  await screen.findByRole('button', { name: 'Prendre une photo' });
  await act(async () => void fireEvent.change(container.querySelector('input[data-slot="entree-galerie"]')!, { target: { files: fichiers } }));
}

beforeEach(() => {
  jointes = [];
  lectures = 0;
  relecture = async () => {};
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:apercu'), revokeObjectURL: vi.fn() }));
  api.sur('GET', FICHE, async () => {
    lectures += 1;
    if (lectures > 1) await relecture();
    return fiche();
  });
  api.sur('POST', ENVOI, () => {
    jointes = [...jointes, { id: 100 + jointes.length, url: `https://x/${jointes.length}`, room_id: 'sejour', room_name: 'Séjour' }];
    return { data: jointes };
  });
});

describe('le lot de photos', () => {
  it('trois photos, fiche retenue : trois envois, une relecture, et les vignettes restent, une fois chacune', async () => {
    let rendreLaFiche = () => {};
    const porte = new Promise<void>((fin) => (rendreLaFiche = fin));
    relecture = () => porte;
    await prendre(photo(1), photo(2), photo(3));

    await waitFor(() => expect(envois()).toEqual([['photo-1.jpg'], ['photo-2.jpg'], ['photo-3.jpg']]));
    await screen.findByText(/3 photos envoyées/);
    await waitFor(() => expect(lectures).toBe(2));
    expect(enAttente()).toHaveLength(0);
    expect(vignettes()).toHaveLength(3);

    await act(async () => rendreLaFiche());
    await api.auRepos();
    expect(vignettes()).toHaveLength(3);
    expect(lectures).toBe(2);
  });

  it('réseau coupé pendant la relecture : les photos reçues n’attendent pas, ne repartent pas, et laissent quitter la page', async () => {
    relecture = async () => {
      throw new TypeError('Failed to fetch');
    };
    await prendre(photo(1), photo(2));
    await screen.findByText(/2 photos envoyées/);
    await api.auRepos();
    await act(async () => window.dispatchEvent(new Event('online')));
    await api.auRepos();

    expect(envois()).toHaveLength(2);
    expect(enAttente()).toHaveLength(0);
    expect(vignettes()).toHaveLength(2);
    const depart = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(depart);
    expect(depart.defaultPrevented).toBe(false);
  });

  it('un échec au milieu : la fiche se relit, et seule la photo restée repart', async () => {
    let appels = 0;
    api.sur('POST', ENVOI, ({ corps }) => {
      appels += 1;
      if (((corps as FormData).get('photos[]') as File).name === 'photo-2.jpg' && appels <= 4) throw new TypeError('Failed to fetch');
      jointes = [...jointes, { id: 100 + jointes.length, url: `https://x/${jointes.length}`, room_id: 'sejour', room_name: 'Séjour' }];
      return { data: jointes };
    });
    await prendre(photo(1), photo(2), photo(3));
    await waitFor(() => expect(envois().map(([n]) => n)).toEqual(['photo-1.jpg', 'photo-2.jpg', 'photo-3.jpg', 'photo-2.jpg']));
    await waitFor(() => expect(lectures).toBe(2));
    expect(vignettes()).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer l’envoi' }));
    await waitFor(() => expect(vignettes()).toHaveLength(3));
    expect(envois().slice(4)).toEqual([['photo-2.jpg']]);
  });
});
