import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { moteurEnMemoire, ouvrirBrouillonLocal } from '@/lib/publication/brouillon-local';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * TCK-3990 (P344.05) — l'assistant connecté ne reprend que les photos de l'annonce que CE compte a versée, et si son
 * brouillon du serveur existe encore. Le vrai stockage local, sur un moteur en mémoire partagé.
 */
vi.mock('@/components/property-form/useReferentielGeo', () => import('@/test/doublure-referentiel-geo'));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/components/map/LocationPickerMapLoader', () => ({ LocationPickerMapLoader: () => null }));
vi.mock('@/components/providers/UserLocationProvider', () => ({ useUserLocation: () => ({ location: null, loading: false }) }));
const stockage = vi.hoisted(() => ({ moteur: null as unknown }));
vi.mock('@/lib/publication/brouillon-local', async (importOriginal) => {
  const vrai = await importOriginal<typeof import('@/lib/publication/brouillon-local')>();
  return {
    ...vrai,
    ouvrirBrouillonLocal: () => vrai.ouvrirBrouillonLocal({ moteur: stockage.moteur as ReturnType<typeof vrai.moteurEnMemoire> }),
  };
});

import { PropertyWizard } from '../PropertyWizard';

const api = doublerLApi();
const CLE = 'property-create-wizard:publication';
const BROUILLON = /^\/api\/me\/wizard-drafts\//;
const compte = (id: number) => ({ utilisateur: { id, roles: ['agent'], agency_id: 3, first_name: 'Awa', last_name: 'Diop' } });

beforeEach(() => {
  stockage.moteur = moteurEnMemoire();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:photo', revokeObjectURL: () => {} }));
  api.sur('GET', '/api/me/profiles', { data: [] });
});

async function ouvrir(marque: number | undefined, qui: number, brouillonDuServeur: boolean) {
  const local = ouvrirBrouillonLocal();
  await local.ecrireValeurs(4, { type: 'villa', contract_type: 'sale', city: 'Dakar' });
  await local.ecrirePhotos([{ id: 'salon', fichier: new File(['x'], 'salon.jpg', { type: 'image/jpeg' }) }]);
  await local.marquerVerse(CLE, marque);
  api.sur('GET', BROUILLON, () => {
    if (!brouillonDuServeur) throw new ApiError(404, { message: 'absent' });
    return { data: { id: 1, key: CLE, step: 4, data: { type: 'villa', contract_type: 'sale', city: 'Dakar' }, updated_at: null } };
  });
  api.sur('PUT', BROUILLON, ({ corps }) => ({ data: { id: 1, key: CLE, ...(corps as object), updated_at: null } }));
  rendre(<PropertyWizard depuisPublication />, { compte: compte(qui) });
  await screen.findByRole('progressbar');
  await api.auRepos();
}
const photosReprises = () => document.querySelectorAll('img[src^="blob:"]').length;
const gardees = async () => (await ouvrirBrouillonLocal().ouvrir()).photos.length;

describe('PropertyWizard — les photos d’une annonce versée (TCK-3990)', () => {
  it('le compte qui l’a versée, son brouillon présent : ses photos reviennent', async () => {
    await ouvrir(1, 1, true);
    await waitFor(() => expect(photosReprises()).toBeGreaterThan(0));
  });

  it('publiée d’un autre appareil : aucune photo, et la marque s’efface', async () => {
    await ouvrir(1, 1, false);
    await waitFor(async () => expect(await gardees()).toBe(0));
    expect(photosReprises()).toBe(0);
  });

  it('un second compte du même navigateur : aucune photo du premier, qui les garde ; l’écran dit où sont les siennes', async () => {
    await ouvrir(1, 2, true);
    expect(await screen.findByTestId('photos-ailleurs')).toBeInTheDocument();
    expect(photosReprises()).toBe(0);
    expect(await gardees()).toBe(1);
  });

  it('une marque d’avant, sans brouillon au serveur : aucune photo, rien d’effacé', async () => {
    await ouvrir(undefined, 2, false);
    expect(photosReprises()).toBe(0);
    expect(await gardees()).toBe(1);
  });

  it('une marque d’avant, avec son brouillon : les photos reviennent', async () => {
    await ouvrir(undefined, 1, true);
    await waitFor(() => expect(photosReprises()).toBeGreaterThan(0));
  });
});
