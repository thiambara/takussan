/**
 * Les photos d'une intervention contre le réseau (TCK-3920, P336.05) : une par appel, sans relecture entre deux, puis UNE
 * relecture de la fiche, même après un échec. Vrais crochets, API simulée.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useMaintenanceRequest } from '@/lib/queries/maintenance';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { MaintenanceGallery } from '../MaintenanceGallery';

// La réduction passe par un canvas, que jsdom n'a pas : les fichiers passent tels quels.
vi.mock('@/lib/reduire-photo', () => ({ reduirePhotos: async (f: File[]) => f }));

const api = doublerLApi();
const FICHE = '/api/maintenance-requests/9';
const envois = () => api.appels(`${FICHE}/photos`).map((a) => ((a.corps as FormData).get('photos[]') as File).name);
const photo = (n: number) => new File(['x'], `avant-${n}.jpg`, { type: 'image/jpeg' });

function Fiche() {
  const { data } = useMaintenanceRequest(9);
  return data ? <MaintenanceGallery request={data.data} /> : null;
}

let lectures = 0;
let relecture: Promise<void> = Promise.resolve();
beforeEach(() => {
  lectures = 0;
  relecture = Promise.resolve();
  api.sur('GET', FICHE, async () => {
    lectures += 1;
    if (lectures > 1) await relecture;
    return { data: { id: 9, media: { photos: [], before_photos: [], completion_photos: [] }, abilities: { can_upload_before_photos: true } } };
  });
  api.sur('POST', `${FICHE}/photos`, {});
});

async function envoyerTrois() {
  rendre(<Fiche />);
  fireEvent.change(await screen.findByLabelText('Photos avant intervention'), { target: { files: [photo(1), photo(2), photo(3)] } });
  fireEvent.click(screen.getByRole('button', { name: 'Envoyer 3 photos' }));
}

describe('<MaintenanceGallery> — un lot de photos, une relecture', () => {
  it('fiche retenue : les trois partent, la sélection se vide, la fiche se relit une fois', async () => {
    let rendreLaFiche = () => {};
    relecture = new Promise<void>((fin) => (rendreLaFiche = fin));
    await envoyerTrois();

    await waitFor(() => expect(envois()).toEqual(['avant-1.jpg', 'avant-2.jpg', 'avant-3.jpg']));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Envoyer' })).toBeDisabled());
    await waitFor(() => expect(lectures).toBe(2));
    rendreLaFiche();
    await api.auRepos();
    expect(lectures).toBe(2);
  });

  it('échec au milieu : la fiche se relit, et seules les photos restées repartent', async () => {
    let refuser = true;
    api.sur('POST', `${FICHE}/photos`, ({ corps }) => {
      if (refuser && ((corps as FormData).get('photos[]') as File).name === 'avant-2.jpg') throw new TypeError('Failed to fetch');
      return {};
    });
    await envoyerTrois();
    await screen.findByRole('alert');
    await waitFor(() => expect(lectures).toBe(2));

    refuser = false;
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer 2 photos' }));
    await waitFor(() => expect(envois()).toEqual(['avant-1.jpg', 'avant-2.jpg', 'avant-2.jpg', 'avant-3.jpg']));
    await waitFor(() => expect(lectures).toBe(3));
  });
});

it('tout écran qui envoie des photos par lot relit après son lot', () => {
  const racine = join(process.cwd(), 'src/components');
  const appelants = (readdirSync(racine, { recursive: true }) as string[])
    .filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__'))
    .map((f) => ({ f, source: readFileSync(join(racine, f), 'utf8') }))
    .filter(({ source }) => /= use(UploadInventoryRoom|UploadMaintenance)Photos\(/.test(source));
  // Cinq depuis TCK-4034 : les deux formulaires de demande envoient par `usePhotosDeLaDemande`.
  expect(appelants.length).toBeGreaterThanOrEqual(5);
  expect(appelants.filter(({ source }) => !source.includes('.relire()')).map(({ f }) => f)).toEqual([]);
});
