import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * TCK-3988 (P344.01) — « Au nom de qui saisissez-vous ce bien ? » survit au brouillon. Repris sans lui, le bien naissait
 * au nom de l'agent, sans un mot, et ses loyers avec. Vrai assistant, vrai brouillon ; l'API est doublée au niveau de
 * `fetch`, les actions serveur le sont une à une.
 */
vi.mock('@/components/property-form/useReferentielGeo', () => import('@/test/doublure-referentiel-geo'));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/components/map/LocationPickerMapLoader', () => ({ LocationPickerMapLoader: () => null }));
vi.mock('@/components/providers/UserLocationProvider', () => ({ useUserLocation: () => ({ location: null, loading: false }) }));
vi.mock('@/app/actions/dashboard-properties', () => ({
  createPropertyAction: vi.fn(), setPropertyTagsAction: vi.fn(), uploadPropertyPhotosAction: vi.fn(),
}));
vi.mock('@/app/actions/publish-property', () => ({ publishPropertyAction: vi.fn(async () => ({ ok: true, data: { id: 42, status: 'available' } })) }));
vi.mock('@/app/actions/property-contacts', () => ({ replacePropertyContactsAction: vi.fn() }));
vi.mock('@/components/owners/InviteOwnerSheet', () => ({
  InviteOwnerSheet: ({ open, onInvited }: { open: boolean; onInvited?: (i: object, s: object) => void }) =>
    open ? (
      <button type="button" onClick={() => onInvited?.({ id: 77, email: 'awa@x.sn', invitable_id: 604 }, { first_name: 'Awa', last_name: 'Diop' })}>
        Inviter (doublure)
      </button>
    ) : null,
}));

import { createPropertyAction } from '@/app/actions/dashboard-properties';
import { PropertyWizard } from '../PropertyWizard';

const api = doublerLApi();
const BROUILLON = '/api/me/wizard-drafts/property-create-wizard';
const COMPTE = {
  utilisateur: {
    id: 1, roles: ['agency_admin'], agency_id: 3, first_name: 'Moussa', last_name: 'Fall', phone: '+221770000901',
    phone_verified_at: '2026-10-01T00:00:00Z', whatsapp_opt_in: true, terms_accepted_at: '2026-10-01T00:00:00Z',
  },
};
const COMPLET = { title: 'Villa à Mbour', type: 'villa', contract_type: 'sale', price: 25_000_000, currency: 'XOF', city: 'Mbour', furnished: false, tag_ids: [] };
const BINETA = { id: 501, user_id: 71, metadata: null, pending_invitation_id: null, user: { id: 71, first_name: 'Bineta', last_name: 'Sarr', email: 'b@x.sn' } };
const AWA = { id: 604, user_id: null, metadata: { first_name: 'Awa', last_name: 'Diop' }, pending_invitation_id: 77, user: null };
const LIBELLE = 'Au nom de qui saisissez-vous ce bien ?';
const PERDU = 'titulaire-perdu';

type Donnees = Record<string, unknown> & { titulaire?: unknown };
/** Le serveur : le dernier brouillon écrit est celui que la reprise relit. */
let garde: { step: number; data: Donnees } | null = null;
const page = (data: readonly object[]) => ({ data, meta: { current_page: 1, last_page: 1, per_page: 100, total: data.length } });
const servir = (actifs: readonly object[], invites: readonly object[] = []) =>
  api.sur('GET', '/api/owners', ({ requete }) => page(requete.get('filter[status]') === 'draft' ? invites : actifs));

type Props = Parameters<typeof PropertyWizard>[0];
const ouvrir = (props: Props = {}) => rendre(<PropertyWizard agenceDuChoixDuBailleur={3} peutInviterUnBailleur {...props} />, { compte: COMPTE });
const a = (etape: number) => screen.findByRole('progressbar', { value: { text: `Étape ${etape} sur 6` } });
/** L'enregistrement automatique : 800 ms après le dernier changement. */
const enregistre = async (titulaire: unknown) => waitFor(() => expect(garde?.data.titulaire).toEqual(titulaire), { timeout: 4000 });

async function corpsPublie() {
  fireEvent.submit(document.querySelector('form')!);
  await waitFor(() => expect(createPropertyAction).toHaveBeenCalledTimes(1));
  await api.auRepos();
  return vi.mocked(createPropertyAction).mock.calls[0][0] as unknown as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  garde = null;
  vi.mocked(createPropertyAction).mockResolvedValue({ ok: true, data: { id: 42 } } as never);
  api.sur('GET', BROUILLON, () => {
    if (!garde) throw new ApiError(404, { message: 'absent' });
    return { data: { id: 1, key: 'property-create-wizard', updated_at: '2026-12-26T10:00:00Z', ...garde } };
  });
  api.sur('PUT', BROUILLON, ({ corps }) => {
    garde = corps as typeof garde;
    return { data: { id: 1, key: 'property-create-wizard', updated_at: '2026-12-26T10:00:00Z', ...garde } };
  });
  api.sur('DELETE', BROUILLON, {});
  api.sur('GET', '/api/me/profiles', { data: [] });
  servir([BINETA], [AWA]);
});

describe('PropertyWizard — le bailleur choisi au brouillon (TCK-3988)', () => {
  it('choisi, quitté puis repris : enregistré dès le choix, sans son nom, et `owner_id` part', async () => {
    const user = userEvent.setup();
    const premier = ouvrir();
    await a(1);
    await user.click(await screen.findByRole('combobox', { name: LIBELLE }));
    await user.click(await screen.findByRole('option', { name: 'Bineta Sarr' }));
    await enregistre({ agence: 3, owner_id: 71 });
    expect(JSON.stringify(garde)).not.toMatch(/Bineta|Sarr|b@x/);
    premier.unmount();

    garde = { step: 5, data: { ...COMPLET, titulaire: garde!.data.titulaire } };
    ouvrir();
    await a(6);
    expect(screen.queryByTestId(PERDU)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('rappel-du-titulaire')).toHaveTextContent('Ce bien sera publié au nom de Bineta Sarr.'));
    const corps = await corpsPublie();
    expect(corps.owner_id).toBe(71);
    expect(corps).not.toHaveProperty('titulaire');
  });

  it('repris puis quitté sans rien toucher : le bailleur reste au brouillon, à son étape', async () => {
    garde = { step: 5, data: { ...COMPLET, titulaire: { agence: 3, owner_id: 71 } } };
    ouvrir();
    await a(6);
    await waitFor(() => expect(api.appels(BROUILLON).filter((x) => x.methode === 'PUT').length).toBeGreaterThan(0), { timeout: 4000 });
    expect(garde).toMatchObject({ step: 5, data: { titulaire: { agence: 3, owner_id: 71 } } });
  });

  it('le bailleur invité se garde par son profil, et `pending_owner_profile_id` part', async () => {
    const user = userEvent.setup();
    const premier = ouvrir();
    await a(1);
    await user.click(await screen.findByRole('button', { name: 'Inviter un nouveau bailleur' }));
    await user.click(screen.getByRole('button', { name: 'Inviter (doublure)' }));
    await enregistre({ agence: 3, pending_owner_profile_id: 604 });
    expect(JSON.stringify(garde)).not.toMatch(/Awa|Diop|awa@/);
    premier.unmount();

    garde = { step: 5, data: { ...COMPLET, titulaire: garde!.data.titulaire } };
    ouvrir();
    await a(6);
    expect(screen.getByTestId('rappel-du-titulaire')).toHaveTextContent('Invitation envoyée à Awa Diop.');
    const corps = await corpsPublie();
    expect(corps.pending_owner_profile_id).toBe(604);
    expect(corps).not.toHaveProperty('owner_id');
  });

  it('l’invité a accepté depuis : le bien part à son compte', async () => {
    servir([{ ...AWA, user_id: 88, pending_invitation_id: null, user: { id: 88, first_name: 'Awa', last_name: 'Diop', email: 'awa@x.sn' } }]);
    garde = { step: 5, data: { ...COMPLET, titulaire: { agence: 3, pending_owner_profile_id: 604 } } };
    ouvrir();
    await a(6);
    const corps = await corpsPublie();
    expect(corps.owner_id).toBe(88);
    expect(corps).not.toHaveProperty('pending_owner_profile_id');
  });

  it('bailleur suspendu entre-temps : l’étape 1, et l’écran le dit ; « Continuer » le retire du brouillon', async () => {
    servir([]);
    garde = { step: 5, data: { ...COMPLET, titulaire: { agence: 3, owner_id: 71 } } };
    const user = userEvent.setup();
    ouvrir();
    await a(1);
    expect(screen.getByTestId(PERDU)).toHaveTextContent("n'est plus proposé dans cette agence");
    expect(screen.getByRole('combobox', { name: LIBELLE })).toHaveTextContent("L'agence (aucun bailleur)");
    fireEvent.submit(document.querySelector('form')!);
    await api.auRepos();
    expect(createPropertyAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /^continuer$/i }));
    await a(2);
    expect(screen.queryByTestId(PERDU)).not.toBeInTheDocument();
    await enregistre(undefined);
  });

  it('invitation retirée entre-temps : même chose', async () => {
    servir([BINETA], [{ ...AWA, pending_invitation_id: null }]);
    garde = { step: 5, data: { ...COMPLET, titulaire: { agence: 3, pending_owner_profile_id: 604 } } };
    ouvrir();
    await a(1);
    expect(screen.getByTestId(PERDU)).toBeInTheDocument();
  });

  it('repris dans une autre agence, ou dans un espace sans ce choix : rien n’est reposé', async () => {
    garde = { step: 5, data: { ...COMPLET, titulaire: { agence: 9, owner_id: 71 } } };
    const premier = ouvrir();
    await a(1);
    expect(screen.getByTestId(PERDU)).toBeInTheDocument();
    premier.unmount();

    garde = { step: 5, data: { ...COMPLET, titulaire: { agence: 9, owner_id: 71 } } };
    ouvrir({ agenceDuChoixDuBailleur: null });
    await a(1);
    expect(screen.getByTestId(PERDU)).toHaveTextContent('ne peut pas être repris dans cet espace');
  });

  it('tant que la liste n’est pas lue, rien ne s’affiche ni ne part', async () => {
    let lire: () => void = () => {};
    const attente = new Promise<void>((r) => (lire = r));
    api.sur('GET', '/api/owners', async () => {
      await attente;
      return page([]);
    });
    garde = { step: 5, data: { ...COMPLET, titulaire: { agence: 3, owner_id: 71 } } };
    ouvrir();
    await waitFor(() => expect(api.appels('/api/owners')).toHaveLength(1));
    expect(screen.getByRole('status', { name: 'Reprise de votre brouillon…' })).toBeInTheDocument();
    expect(document.querySelector('form')).toBeNull();
    await act(async () => lire());
    await a(1);
    expect(screen.getByTestId(PERDU)).toBeInTheDocument();
  });

  it('liste illisible : le choix est gardé sans numéro à l’écran, et l’API juge ; lue ensuite, elle le rejuge', async () => {
    api.refuser('GET', '/api/owners', 500, { message: 'panne' });
    garde = { step: 0, data: { ...COMPLET, titulaire: { agence: 3, owner_id: 71 } } };
    const user = userEvent.setup();
    ouvrir();
    await a(1);
    expect(screen.getByRole('combobox', { name: LIBELLE })).toHaveTextContent('Bailleur choisi auparavant');
    expect(screen.queryByTestId(PERDU)).not.toBeInTheDocument();

    servir([]);
    await user.click(await screen.findByRole('button', { name: /réessayer/i }));
    await screen.findByTestId(PERDU);
  });

  it('liste illisible, à la dernière étape : `owner_id` part quand même', async () => {
    api.refuser('GET', '/api/owners', 500, { message: 'panne' });
    garde = { step: 5, data: { ...COMPLET, titulaire: { agence: 3, owner_id: 71 } } };
    ouvrir();
    await a(6);
    expect(screen.getByTestId('rappel-du-titulaire')).toHaveTextContent('au nom du bailleur choisi auparavant');
    expect((await corpsPublie()).owner_id).toBe(71);
  });

  it('un brouillon d’avant, sans cette clé : repris à son étape, au nom de l’agence, qui est dite', async () => {
    garde = { step: 5, data: COMPLET };
    ouvrir();
    await a(6);
    expect(screen.queryByTestId(PERDU)).not.toBeInTheDocument();
    expect(screen.getByTestId('rappel-du-titulaire')).toHaveTextContent("Ce bien sera publié au nom de l'agence.");
    expect(await corpsPublie()).not.toHaveProperty('owner_id');
  });

  it('sans choix du bailleur, la dernière étape ne dit rien d’un titulaire', async () => {
    garde = { step: 5, data: COMPLET };
    ouvrir({ agenceDuChoixDuBailleur: null });
    await a(6);
    expect(screen.queryByTestId('rappel-du-titulaire')).not.toBeInTheDocument();
  });

  // Rencontre avec TCK-3982 : l'auteur aussi bailleur, sans le droit de désigner quelqu'un d'autre.
  it.each([
    ['un autre bailleur', 71, true],
    ['lui-même', 1, false],
  ])('« à moi » ou « à l’agence » seulement, brouillon au nom d’%s : perdu %s', async (_qui, ownerId, perdu) => {
    servir([BINETA, { ...BINETA, id: 502, user_id: 1, user: { id: 1, first_name: 'Moussa', last_name: 'Fall', email: 'm@x.sn' } }]);
    garde = { step: 5, data: { ...COMPLET, titulaire: { agence: 3, owner_id: ownerId } } };
    ouvrir({ choixDuBailleurAMoiSeulement: true, peutInviterUnBailleur: false });
    await a(perdu ? 1 : 6);
    if (perdu) expect(await screen.findByTestId(PERDU)).toBeInTheDocument();
    else expect(screen.queryByTestId(PERDU)).not.toBeInTheDocument();
    if (!perdu) expect((await corpsPublie()).owner_id).toBe(1);
  });
});
