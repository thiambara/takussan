import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider, Toaster } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { SignalementDuLocataire } from '../acteurs/SignalementDuLocataire';
import { MaintenanceForm } from '../MaintenanceForm';

const routeur = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => routeur }));
// La réduction passe par un canvas, que jsdom n'a pas : les fichiers passent tels quels.
vi.mock('@/lib/reduire-photo', () => ({ reduirePhotos: async (files: File[]) => files }));

/** Les photos d'une demande d'intervention neuve : une règle, deux formulaires. */
const api = doublerLApi();
const PHOTOS = '/api/maintenance-requests/91/photos';

beforeEach(() => {
  routeur.push.mockReset();
  api.sur('GET', '/api/leases', {
    data: [{ id: 5, status: 'active', property: { id: 44, title: 'Garage à Ouest Foire' } }],
    meta: { current_page: 1, last_page: 1, per_page: 100, total: 1 },
  });
  api.sur('POST', '/api/maintenance-requests', { data: { id: 91 } }, 201);
  let n = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:photo-${++n}`);
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

const trois = () => ['a.jpg', 'b.jpg', 'c.jpg'].map((nom) => new File(['x'], nom, { type: 'image/jpeg' }));

const FORMULAIRES = [
  {
    nom: 'locataire',
    arrivee: '/app/maintenance/91/envoyee',
    envoyer: async (photos: File[]) => {
      rendre(<ToastProvider><SignalementDuLocataire /><Toaster /></ToastProvider>);
      const form = (await screen.findByText('Prendre une photo')).closest('form') as HTMLFormElement;
      if (photos.length > 0) fireEvent.change(form.querySelector('[data-slot="photo-galerie"]') as HTMLInputElement, { target: { files: photos } });
      fireEvent.click(within(form).getByRole('radio', { name: 'Eau' }));
      fireEvent.submit(form);
    },
  },
  {
    nom: 'agence',
    arrivee: '/app/maintenance/91',
    envoyer: async (photos: File[]) => {
      rendre(<ToastProvider><MaintenanceForm propertyId={44} /><Toaster /></ToastProvider>);
      fireEvent.change(screen.getByLabelText(/Titre/), { target: { value: 'Fuite' } });
      fireEvent.change(screen.getByLabelText(/Description/), { target: { value: 'Sous l\'évier' } });
      if (photos.length > 0) fireEvent.change(screen.getByLabelText('Photos (optionnel)'), { target: { files: photos } });
      fireEvent.click(screen.getByRole('button', { name: 'Signaler le problème' }));
    },
  },
] as const;

/** Sert l'envoi des photos ; `refusees` : les rangs (dès 1) que l'API refuse. */
function servirLesPhotos(refusees: readonly number[]) {
  let rang = 0;
  api.sur('POST', PHOTOS, async () => {
    rang += 1;
    if (refusees.includes(rang)) throw new ApiError(422, { message: 'Image illisible' });
    return { data: {} };
  });
}

/** Le navigateur avertirait-il si l'on fermait la page maintenant ? */
function quitterAvertit(): boolean {
  const evenement = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(evenement);
  return evenement.defaultPrevented;
}

const envoyees = () => api.appels(PHOTOS).map((a) => ((a.corps as FormData).getAll('photos[]')[0] as File).name);

describe.each(FORMULAIRES)('photos de la demande — formulaire $nom', ({ envoyer, arrivee }) => {
  it('P350.06 — la deuxième refusée : les trois sont tentées, et l’avertissement compte juste', async () => {
    servirLesPhotos([2]);
    await envoyer(trois());

    expect(await screen.findByText('1 photo sur 3 n\'est pas partie')).toBeInTheDocument();
    expect(screen.getByText('La demande est créée, avec les autres photos.')).toBeInTheDocument();
    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith(arrivee));
    expect(envoyees()).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
    expect(api.appels('/api/maintenance-requests').filter((a) => a.methode === 'POST')).toHaveLength(1);
  });

  it('P350.06 — deux refusées se disent au pluriel', async () => {
    servirLesPhotos([1, 3]);
    await envoyer(trois());
    expect(await screen.findByText('2 photos sur 3 ne sont pas parties')).toBeInTheDocument();
  });

  it('TCK-2146 — toutes refusées : le texte d’aucune photo partie, et la fiche quand même', async () => {
    servirLesPhotos([1, 2, 3]);
    await envoyer(trois());

    expect(await screen.findByText('Photos non envoyées')).toBeInTheDocument();
    expect(screen.getByText('La demande est créée, mais ses photos n\'ont pas pu être envoyées.')).toBeInTheDocument();
    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith(arrivee));
    expect(envoyees()).toHaveLength(3);
  });

  it('P350.05 — pendant la deuxième photo : la demande est dite envoyée, et quitter la page avertit ; après, plus', async () => {
    let finir: () => void = () => undefined;
    let recues = 0;
    api.sur('POST', PHOTOS, async () => {
      recues += 1;
      if (recues === 2) await new Promise<void>((r) => (finir = r));
      return { data: {} };
    });
    expect(quitterAvertit()).toBe(false);
    await envoyer(trois());

    // Le locataire a deux boutons d'envoi : le pied de la carte et la barre du téléphone.
    expect((await screen.findAllByRole('button', { name: 'Demande envoyée, photo 2 sur 3', hidden: true })).length).toBeGreaterThan(0);
    expect(quitterAvertit()).toBe(true);

    await act(async () => finir());
    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith(arrivee));
    await waitFor(() => expect(quitterAvertit()).toBe(false));
  });

  it('P350.05 — la demande elle-même en vol avertit aussi, sans changer de libellé ; refusée, la saisie reste à perdre (P388.01)', async () => {
    let refuser: () => void = () => undefined;
    const attente = new Promise<void>((r) => (refuser = r));
    api.sur('POST', '/api/maintenance-requests', async () => {
      await attente;
      throw new ApiError(500, { message: 'Panne' });
    });
    await envoyer([]);

    await waitFor(() => expect(quitterAvertit()).toBe(true));
    expect(screen.queryByText(/Demande envoyée/)).toBeNull();

    await act(async () => refuser());
    expect(await screen.findByText('Panne')).toBeInTheDocument();
    expect(quitterAvertit()).toBe(true);
  });

  it('toutes passées : une à une, dans l’ordre, aucun avertissement', async () => {
    servirLesPhotos([]);
    await envoyer(trois());

    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith(arrivee));
    await act(() => api.auRepos());
    expect(envoyees()).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
    expect(screen.queryByText(/pas partie|non envoyées/)).toBeNull();
  });
});
