import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * TCK-4054 (P350.01) — « Publier » crée le bien, puis envoie le reste. Repris, le brouillon le créait une seconde fois :
 * l'identifiant ne vivait que dans la page. Vrai assistant, vrai brouillon ; l'API est doublée au niveau de `fetch`, les
 * actions serveur le sont une à une.
 */
const routeur = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => routeur }));
vi.mock('@/components/property-form/useReferentielGeo', () => import('@/test/doublure-referentiel-geo'));
vi.mock('@/components/map/LocationPickerMapLoader', () => ({ LocationPickerMapLoader: () => null }));
vi.mock('@/components/providers/UserLocationProvider', () => ({ useUserLocation: () => ({ location: null, loading: false }) }));
vi.mock('@/lib/reduire-photo', () => ({
  reduirePhotos: vi.fn(async (fs: readonly File[]) => [...fs]),
  reduirePhotosSousPlafond: vi.fn(async (fs: readonly File[]) => [...fs]),
}));
vi.mock('@/app/actions/dashboard-properties', () => ({
  fetchBienDuBrouillonAction: vi.fn(), createPropertyAction: vi.fn(), setPropertyTagsAction: vi.fn(), uploadPropertyPhotosAction: vi.fn(),
}));
vi.mock('@/app/actions/publish-property', () => ({ publishPropertyAction: vi.fn() }));
vi.mock('@/app/actions/property-contacts', () => ({ replacePropertyContactsAction: vi.fn() }));

import { fetchBienDuBrouillonAction, createPropertyAction, uploadPropertyPhotosAction } from '@/app/actions/dashboard-properties';
import { publishPropertyAction } from '@/app/actions/publish-property';
import { moteurEnMemoire, ouvrirBrouillonLocal, type MoteurDeStockage } from '@/lib/publication/brouillon-local';
import { useBrouillonLocal } from '@/lib/publication/useBrouillonLocal';
import { AssistantDePublication, PropertyWizard, type ModeAnonyme } from '../PropertyWizard';
import type { PropertyFormValues } from '@/lib/schemas/property';

const api = doublerLApi();
const BROUILLON = '/api/me/wizard-drafts/property-create-wizard';
const COMPTE = {
  utilisateur: {
    id: 1, roles: ['agency_admin'], agency_id: 3, first_name: 'Moussa', last_name: 'Fall', phone: '+221770000901',
    phone_verified_at: '2026-10-01T00:00:00Z', whatsapp_opt_in: true, terms_accepted_at: '2026-10-01T00:00:00Z',
  },
};
const COMPLET = { title: 'Villa à Mbour', type: 'villa', contract_type: 'sale', price: 25_000_000, currency: 'XOF', city: 'Mbour', furnished: false, tag_ids: [] };
const DEJA = 'Cette annonce est déjà créée';

/** Le serveur : le dernier brouillon écrit est celui que la reprise relit. */
let garde: { step: number; data: Record<string, unknown> } | null = null;
const etape = (n: number) => screen.findByRole('progressbar', { value: { text: `Étape ${n} sur 6` } });

async function publierAvecUnePhoto(user: ReturnType<typeof userEvent.setup>) {
  await etape(5);
  await user.upload(screen.getByTestId('media-dropzone-input'), [new File(['x'], 'salon.jpg', { type: 'image/jpeg' })]);
  await user.click(screen.getByRole('button', { name: /^continuer$/i }));
  await etape(6);
  await user.click(screen.getByRole('button', { name: 'Publier l’annonce' }));
}

/** La page rouverte : le bien créé est dit, et rien ne se crée. */
async function reprendre() {
  rendre(<PropertyWizard />, { compte: COMPTE });
  expect(await screen.findByRole('heading', { name: DEJA })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /publier/i })).toBeNull();
  expect(createPropertyAction).toHaveBeenCalledTimes(1);
}

beforeEach(() => {
  vi.clearAllMocks();
  garde = { step: 4, data: COMPLET };
  vi.mocked(fetchBienDuBrouillonAction).mockResolvedValue('present');
  vi.mocked(createPropertyAction).mockResolvedValue({ ok: true, data: { id: 42 } } as never);
  vi.mocked(uploadPropertyPhotosAction).mockResolvedValue({ ok: true } as never);
  vi.mocked(publishPropertyAction).mockResolvedValue({ ok: true, data: { id: 42, status: 'available' } } as never);
  const rendu = () => ({ data: { id: 1, key: 'property-create-wizard', updated_at: '2026-12-27T10:00:00Z', ...garde } });
  api.sur('GET', BROUILLON, () => {
    if (!garde) throw new ApiError(404, { message: 'absent' });
    return rendu();
  });
  api.sur('PUT', BROUILLON, ({ corps }) => {
    garde = corps as typeof garde;
    return rendu();
  });
  api.sur('DELETE', BROUILLON, () => {
    garde = null;
    return {};
  });
  api.sur('GET', '/api/me/profiles', { data: [] });
});

describe('PropertyWizard — une annonce déjà créée ne se crée pas deux fois (TCK-4054)', () => {
  it('page fermée pendant l’envoi d’une photo : le navigateur avertit, et la reprise retrouve le bien', async () => {
    vi.mocked(uploadPropertyPhotosAction).mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    const page = rendre(<PropertyWizard />, { compte: COMPTE });
    await publierAvecUnePhoto(user);
    await waitFor(() => expect(uploadPropertyPhotosAction).toHaveBeenCalled());

    const fermeture = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(fermeture);
    expect(fermeture.defaultPrevented).toBe(true);
    expect(garde?.data).toMatchObject({ title: 'Villa à Mbour', bien_cree: 42 });

    page.unmount();
    await reprendre();
  });

  it('une photo échoue, « Enregistrer et quitter » : la reprise mène à la fiche, et le brouillon s’efface', async () => {
    vi.mocked(uploadPropertyPhotosAction).mockResolvedValue({ ok: false, message: 'Envoi impossible' } as never);
    const user = userEvent.setup();
    const page = rendre(<PropertyWizard />, { compte: COMPTE });
    await publierAvecUnePhoto(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(/bien.*créé/i);
    await user.click(screen.getByRole('button', { name: 'Enregistrer et quitter' }));
    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties'));
    page.unmount();

    await reprendre();
    await user.click(screen.getByRole('button', { name: 'Ouvrir sa fiche' }));
    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/42'));
    expect(garde).toBeNull();
  });

  it('publication refusée puis page quittée : la reprise propose une autre annonce, vide', async () => {
    vi.mocked(publishPropertyAction).mockResolvedValue({ ok: false, status: 422, code: 'agency.unverified_publication', message: 'Non vérifiée.', missing: null, contactIsSelf: true } as never);
    garde = { step: 5, data: COMPLET };
    const user = userEvent.setup();
    const page = rendre(<PropertyWizard />, { compte: COMPTE });
    await etape(6);
    await user.click(screen.getByRole('button', { name: 'Publier l’annonce' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/enregistré en brouillon/);
    page.unmount();

    await reprendre();
    await user.click(screen.getByRole('button', { name: 'Commencer une autre annonce' }));
    await etape(1);
    expect(garde).toBeNull();
    expect(screen.queryByRole('heading', { name: DEJA })).toBeNull();
  });

  it('brouillon impossible à effacer : l’écran le dit et ne rouvre pas l’assistant', async () => {
    garde = { step: 5, data: { ...COMPLET, bien_cree: 42 } };
    api.refuser('DELETE', BROUILLON, 500, { message: 'panne' });
    rendre(<PropertyWizard />, { compte: COMPTE });
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Commencer une autre annonce' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Impossible de commencer une autre annonce/);
  });

  it('dans le doute (réseau coupé), le bien compte pour créé', async () => {
    vi.mocked(fetchBienDuBrouillonAction).mockRejectedValue(new TypeError('Failed to fetch'));
    garde = { step: 5, data: { ...COMPLET, bien_cree: 42 } };
    rendre(<PropertyWizard />, { compte: COMPTE });
    expect(await screen.findByRole('heading', { name: DEJA })).toBeInTheDocument();
  });

  it('bien supprimé depuis : c’est dit, et le brouillon repart sans lui', async () => {
    vi.mocked(fetchBienDuBrouillonAction).mockResolvedValue('supprime');
    garde = { step: 5, data: { ...COMPLET, bien_cree: 42 } };
    rendre(<PropertyWizard />, { compte: COMPTE });
    await etape(6);
    expect(screen.getByTestId('bien-supprime')).toHaveTextContent('Le bien créé avec ce brouillon a été supprimé.');

    vi.mocked(createPropertyAction).mockResolvedValue({ ok: true, data: { id: 43 } } as never);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Publier l’annonce' }));
    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/43'));
    expect(vi.mocked(createPropertyAction).mock.calls[0]![0]).not.toHaveProperty('bien_cree');
  });
});

describe('AssistantDePublication sans compte — les photos restent jusqu’au choix (TCK-4054)', () => {
  const photo = { id: 'p1', fichier: new File(['x'], 'salon.jpg', { type: 'image/jpeg' }) };
  function Page({ moteur }: { readonly moteur: MoteurDeStockage }) {
    const brouillon = useBrouillonLocal<Partial<PropertyFormValues>>(() => ouvrirBrouillonLocal({ moteur }), 1);
    const anonyme: ModeAnonyme = {
      photosInitiales: brouillon.photos,
      surPhotos: brouillon.ecrirePhotos,
      surPublier: () => {},
      depart: { titre: 'Publiez votre bien', sousTitre: '', dessous: null },
      finition: null,
      pourPublierEnPlus: { libelle: 'Votre numéro', note: 'à la fin' },
      surEtape: () => {},
      entreeParTelephone: true,
      preparerLEspace: async () => ({ pret: 'agent:7' }),
    };
    return brouillon.isLoading ? null : <AssistantDePublication brouillon={brouillon} anonyme={anonyme} fraisDAgence={false} />;
  }

  it('photo refusée, page rouverte : une seule création, photos gardées, puis effacées avec le brouillon', async () => {
    vi.mocked(uploadPropertyPhotosAction).mockResolvedValue({ ok: false, message: 'Envoi impossible' } as never);
    const moteur = moteurEnMemoire();
    const local = ouvrirBrouillonLocal({ moteur });
    await local.ecrireValeurs(5, COMPLET);
    await local.ecrirePhotos([photo]);
    const user = userEvent.setup();
    const page = rendre(<Page moteur={moteur} />, { compte: COMPTE });
    await etape(6);
    await user.click(screen.getByRole('button', { name: 'Publier l’annonce' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/photos/);
    page.unmount();

    rendre(<Page moteur={moteur} />, { compte: COMPTE });
    expect(await screen.findByRole('heading', { name: DEJA })).toBeInTheDocument();
    expect(createPropertyAction).toHaveBeenCalledTimes(1);
    expect((await ouvrirBrouillonLocal({ moteur }).ouvrir()).photos).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Ouvrir sa fiche' }));
    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/properties/42'));
    const apres = await ouvrirBrouillonLocal({ moteur }).ouvrir();
    expect(apres.valeurs).toBeNull();
    expect(apres.photos).toHaveLength(0);
  });
});
