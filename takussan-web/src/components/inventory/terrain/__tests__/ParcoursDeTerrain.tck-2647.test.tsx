/**
 * TCK-2647 — le parcours de terrain d'un brouillon d'état des lieux (maquette `app-etats-des-lieux`,
 * approche A) : une pièce par écran.
 *
 *  · AC3 — chaque élément montre son libellé et son propre groupe Bon · Usé · Abîmé ; un élément
 *    non touché reste NON QUALIFIÉ (`state: null`), il ne prend pas « Bon » par défaut ;
 *  · AC4 — la photo s'ouvre sur l'appareil arrière, part une par une, et un échec ne bloque pas la
 *    suivante : la refusée est réessayée à la fin du passage, puis au retour du réseau ;
 *  · AC5 — « Pièce suivante » ENREGISTRE (un `PATCH`, la pièce marquée terminée) AVANT d'avancer ; un
 *    échec garde la saisie, le dit et propose « Réessayer » ; la reprise rouvre la première pièce
 *    non terminée ;
 *  · AC6 — en sortie, l'état d'entrée est rappelé, l'élément pire qu'à l'entrée se dit « Dégradé »,
 *    une retenue ne se propose que pour « Abîmé », et les retenues se somment face à la caution.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CONTENU_PRINCIPAL_ID } from '@/components/shared/contenu-principal';
import { ApiError } from '@/lib/api';
import { withIntl } from '@/test/intl';
import type { Inventory, InventoryRoom } from '@/types/inventory';

const { etat, patch, upload, routeur, reduire, journal } = vi.hoisted(() => ({
  etat: { bureau: false, bail: null as unknown, entree: null as unknown, contexte: [] as unknown[] },
  patch: { mutateAsync: vi.fn(), isPending: false },
  upload: { mutateAsync: vi.fn(), relire: vi.fn(), isPending: false },
  routeur: { push: vi.fn(), replace: vi.fn() },
  reduire: vi.fn(),
  // L'ordre des appels au réseau, `PATCH` et `POST …/room-photos` mêlés.
  journal: [] as string[],
}));

vi.mock('@/lib/queries/inventory', () => ({
  inventoryKeys: { detail: (id: number) => ['inventory', 'detail', id] },
  useContexteDuBail: (...args: unknown[]) => {
    etat.contexte = args;
    return { data: etat.bail ? { data: etat.bail } : undefined };
  },
  useInventory: () => ({ data: etat.entree ? { data: etat.entree } : undefined }),
  useUpdateInventory: () => patch,
  useUploadInventoryRoomPhotos: () => upload,
}));
vi.mock('next/navigation', () => ({ useRouter: () => routeur }));
vi.mock('@/hooks/useMatchesMedia', () => ({ useMatchesMedia: () => etat.bureau }));
// La réduction sous 5 Mo a ses propres tests (TCK-596) : ici, on vérifie qu'elle est APPELÉE, avec le
// plafond de l'API, et que c'est sa sortie qui part.
vi.mock('@/lib/reduire-photo', () => ({ reduirePhotosSousPlafond: reduire }));

import { ParcoursDeTerrain } from '../ParcoursDeTerrain';

function piece(name: string, completed: boolean, labels: readonly string[] = ['Murs', 'Sol', 'Fenêtre']): InventoryRoom {
  return { id: `id-${name}`, name, condition: 'good', notes: null, completed, elements: labels.map((label) => ({ id: `id-${label}`, label, state: null, notes: null })) };
}

function brouillon(overrides: Partial<Inventory> = {}): Inventory {
  const fiche: Inventory = {
    id: 7,
    lease_id: 208,
    property_id: 2,
    type: 'move_in',
    conducted_by: 1,
    tenant_id: 4,
    conducted_at: '2026-11-13T09:00:00Z',
    status: 'draft',
    general_condition: 'good',
    rooms: [piece('Séjour', false), piece('Cuisine', false), piece('Chambre 1', false)],
    notes: null,
    tenant_signed: false,
    tenant_signed_at: null,
    owner_signed: false,
    owner_signed_at: null,
    created_at: '2026-11-13T09:00:00Z',
    room_photos: [],
    can_sign_as: [],
    sign_on_behalf_of: null,
    abilities: { update: true },
    ...overrides,
  };
  // TCK-3011 — comme l'API (`GestesDeLEtatDesLieux`) : `edit` et `submit` = `update` ET brouillon.
  const a = fiche.abilities;
  const brouillon = fiche.status === 'draft';
  return { ...fiche, abilities: a && { edit: a.update && brouillon, submit: a.update && brouillon, ...a } };
}

function ouvrir(inventory: Inventory, pieceDemandee: number | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(withIntl(<QueryClientProvider client={client}><ParcoursDeTerrain inventory={inventory} pieceDemandee={pieceDemandee} /></QueryClientProvider>));
}

/** Le corps du dernier `PATCH` envoyé : les seules pièces touchées (TCK-3864). */
function dernierPatch(): { touched_rooms: InventoryRoom[]; removed_room_ids?: string[] } {
  return patch.mutateAsync.mock.calls.at(-1)?.[0] as { touched_rooms: InventoryRoom[]; removed_room_ids?: string[] };
}

const titreDeLaPiece = () => screen.getByRole('heading', { level: 1 }).textContent;

beforeEach(() => {
  etat.bureau = false;
  etat.bail = { id: 208, reference_number: 'BL-208', status: 'active', start_date: null, end_date: null, deposit_amount: '150000.00', property_id: 2, property: { id: 2, title: 'F3 Grand Yoff', type: 'apartment', bedrooms: 2 }, tenant: { first_name: 'Yacine', last_name: 'Ndiaye' } };
  etat.entree = null;
  journal.length = 0;
  patch.mutateAsync.mockReset().mockImplementation(async () => {
    journal.push('PATCH');
    return { data: {} };
  });
  upload.mutateAsync.mockReset().mockImplementation(async (v: { roomName: string; elementLabel?: string }) => {
    journal.push(`PHOTO ${v.roomName}${v.elementLabel ? ` / ${v.elementLabel}` : ''}`);
    return { data: {} };
  });
  reduire.mockReset().mockImplementation(async (f: File[]) => f);
  routeur.push.mockReset();
  routeur.replace.mockReset();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:apercu'), revokeObjectURL: vi.fn() }));
});

afterEach(() => vi.unstubAllGlobals());

describe('TCK-2647 — une pièce par écran (AC3)', () => {
  it('chaque élément montre son libellé et son propre groupe Bon · Usé · Abîmé, aucun pré-choisi', () => {
    ouvrir(brouillon());
    for (const label of ['Murs', 'Sol', 'Fenêtre']) {
      const groupe = screen.getByRole('radiogroup', { name: `État : ${label}` });
      expect(within(groupe).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Bon', 'Usé', 'Abîmé']);
      expect(within(groupe).getAllByRole('radio').filter((r) => r.getAttribute('aria-checked') === 'true')).toHaveLength(0);
    }
    expect(screen.getByText('0 élément sur 3')).toBeInTheDocument();
  });

  it('un toucher qualifie l’élément ; les autres partent NON qualifiés (`state: null`), sans retenue en entrée', async () => {
    const user = userEvent.setup();
    ouvrir(brouillon());
    await user.click(within(screen.getByRole('radiogroup', { name: 'État : Sol' })).getByRole('radio', { name: 'Usé' }));
    expect(screen.getByText('1 élément sur 3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Pièce suivante : Cuisine/ }));
    await waitFor(() => expect(patch.mutateAsync).toHaveBeenCalledTimes(1));
    const [sejour] = dernierPatch().touched_rooms;
    expect(sejour.elements).toEqual([
      { id: 'id-Murs', label: 'Murs', state: null, notes: null },
      { id: 'id-Sol', label: 'Sol', state: 'usé', notes: null },
      { id: 'id-Fenêtre', label: 'Fenêtre', state: null, notes: null },
    ]);
  });

  it('« Abîmé » ouvre « Précisez » et la photo de l’élément', async () => {
    const user = userEvent.setup();
    ouvrir(brouillon());
    expect(screen.queryByRole('button', { name: 'Photo de l’élément : Murs' })).not.toBeInTheDocument();
    await user.click(within(screen.getByRole('radiogroup', { name: 'État : Murs' })).getByRole('radio', { name: 'Abîmé' }));
    expect(screen.getByRole('button', { name: 'Photo de l’élément : Murs' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Précisez/)).toBeInTheDocument();
  });
});

describe('q1 de 065941306 — le locataire sans son téléphone ni son e-mail', () => {
  it('le bail se demande SANS le locataire, et l’en-tête le nomme depuis l’état des lieux', () => {
    etat.bail = { ...(etat.bail as object), tenant: undefined };
    ouvrir(brouillon({ tenant: { id: 4, full_name: 'Aminata Diop', first_name: 'Aminata' } }));
    expect(etat.contexte).toEqual([208, { avecLocataire: false }]);
    expect(screen.getAllByText(/F3 Grand Yoff · Aminata Diop/).length).toBeGreaterThan(0);
  });
});

describe('TCK-2647 — enregistrer avant d’avancer, et reprendre (AC5)', () => {
  it('« Pièce suivante » envoie UN `PATCH` (la pièce terminée) et n’avance qu’à sa réponse', async () => {
    const user = userEvent.setup();
    let repondre: (v: unknown) => void = () => undefined;
    patch.mutateAsync.mockReturnValueOnce(new Promise((r) => (repondre = r)));
    ouvrir(brouillon());
    expect(titreDeLaPiece()).toBe('Séjour');

    await user.click(screen.getByRole('button', { name: /Pièce suivante : Cuisine/ }));
    expect(patch.mutateAsync).toHaveBeenCalledTimes(1);
    expect(dernierPatch()).toEqual({ touched_rooms: [expect.objectContaining({ id: 'id-Séjour', completed: true })] });
    // La réponse n'est pas arrivée : l'écran reste sur la pièce.
    expect(titreDeLaPiece()).toBe('Séjour');

    await act(async () => repondre({ data: {} }));
    expect(titreDeLaPiece()).toBe('Cuisine');
    expect(screen.getByText(/^2/, { selector: 'span' })).toHaveTextContent('2 / 3');
  });

  it('un échec du réseau garde la saisie, le dit, propose « Réessayer » — et réessayer avance', async () => {
    const user = userEvent.setup();
    patch.mutateAsync.mockRejectedValueOnce(new Error('réseau'));
    ouvrir(brouillon());
    await user.click(within(screen.getByRole('radiogroup', { name: 'État : Murs' })).getByRole('radio', { name: 'Bon' }));

    await user.click(screen.getByRole('button', { name: /Pièce suivante : Cuisine/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Le brouillon n’a pas pu être enregistré : votre saisie est gardée.');
    expect(titreDeLaPiece()).toBe('Séjour');
    expect(within(screen.getByRole('radiogroup', { name: 'État : Murs' })).getByRole('radio', { name: 'Bon' })).toHaveAttribute('aria-checked', 'true');

    await user.click(screen.getByRole('button', { name: /^Réessayer/ }));
    await waitFor(() => expect(titreDeLaPiece()).toBe('Cuisine'));
    expect(patch.mutateAsync).toHaveBeenCalledTimes(2);
    expect(dernierPatch().touched_rooms[0].elements?.[0]).toMatchObject({ label: 'Murs', state: 'bon' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('reprend à la première pièce non terminée', () => {
    ouvrir(brouillon({ rooms: [piece('Séjour', true), piece('Cuisine', true), piece('Chambre 1', false), piece('Salle de bain', false)] }));
    expect(titreDeLaPiece()).toBe('Chambre 1');
    expect(screen.getByText('3', { exact: false, selector: 'span' })).toHaveTextContent('3 / 4');
  });

  it('`?piece=` l’emporte sur la reprise (« Revoir les pièces »)', () => {
    ouvrir(brouillon({ rooms: [piece('Séjour', true), piece('Cuisine', true), piece('Chambre 1', false)] }), 1);
    expect(titreDeLaPiece()).toBe('Séjour');
  });

  it('`?piece=` hors des entiers de [1, n] (2.5, 0, 9) reprend à la première pièce non terminée (q4 de 065941306)', () => {
    for (const demandee of [2.5, 0, 9]) {
      const { unmount } = ouvrir(brouillon({ rooms: [piece('Séjour', true), piece('Cuisine', false), piece('Chambre 1', false)] }), demandee);
      expect(titreDeLaPiece()).toBe('Cuisine');
      unmount();
    }
  });

  // TCK-3137 (P259.03) — sous `md`, c'est le document qui défile (ADR-0134) ; au bureau, le `<main>`.
  it('changer de pièce, par « Pièce suivante » ou par la flèche, remonte ce qui défile : le document et le `<main>`', async () => {
    const user = userEvent.setup();
    let y = 0;
    const haut = (o: ScrollToOptions) => void (y = o.top ?? y);
    vi.stubGlobal('scrollTo', haut);
    const main = document.createElement('main');
    main.id = CONTENU_PRINCIPAL_ID;
    main.scrollTo = ((o: ScrollToOptions) => void (main.scrollTop = o.top ?? 0)) as typeof main.scrollTo;
    document.body.append(main);
    try {
      ouvrir(brouillon());
      y = 305;
      main.scrollTop = 305;
      await user.click(screen.getByRole('button', { name: /Pièce suivante : Cuisine/ }));
      await waitFor(() => expect(titreDeLaPiece()).toBe('Cuisine'));
      expect([y, main.scrollTop]).toEqual([0, 0]);

      y = 201;
      await user.click(screen.getByRole('button', { name: 'Pièce précédente' }));
      expect(titreDeLaPiece()).toBe('Séjour');
      expect(y).toBe(0);
    } finally {
      main.remove();
    }
  });

  it('la dernière pièce « Terminer les pièces » enregistre puis mène au récapitulatif et aux signatures (TCK-2648)', async () => {
    const user = userEvent.setup();
    ouvrir(brouillon({ rooms: [piece('Séjour', true), piece('Cuisine', false)] }));
    await user.click(screen.getByRole('button', { name: /Terminer les pièces/ }));
    await waitFor(() => expect(routeur.replace).toHaveBeenCalledWith('/app/inventories/7?etape=signatures'));
    expect(dernierPatch().touched_rooms.map((r) => [r.id, r.completed])).toEqual([['id-Cuisine', true]]);
  });
});

describe('TCK-2647 — les photos sur le terrain (AC4)', () => {
  const photo = (n: number) => new File([`photo-${n}`], `photo-${n}.jpg`, { type: 'image/jpeg' });
  const entreeAppareil = (c: HTMLElement) => c.querySelector<HTMLInputElement>('input[data-slot="entree-appareil"]')!;
  const entreeGalerie = (c: HTMLElement) => c.querySelector<HTMLInputElement>('input[data-slot="entree-galerie"]')!;

  it('« Prendre une photo » ouvre l’appareil ARRIÈRE (`capture="environment"`), la galerie non', () => {
    const { container } = ouvrir(brouillon());
    expect(entreeAppareil(container)).toHaveAttribute('capture', 'environment');
    expect(entreeGalerie(container)).not.toHaveAttribute('capture');
    expect(screen.getByRole('button', { name: 'Prendre une photo' })).toBeInTheDocument();
  });

  it('trois photos partent une par une ; la 2ᵉ refusée n’arrête pas la 3ᵉ et est réessayée à la fin', async () => {
    const user = userEvent.setup();
    upload.mutateAsync.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('réseau')).mockResolvedValue({});
    const { container } = ouvrir(brouillon());
    await user.upload(entreeGalerie(container), [photo(1), photo(2), photo(3)]);

    await waitFor(() => expect(upload.mutateAsync).toHaveBeenCalledTimes(4));
    const envoyes = upload.mutateAsync.mock.calls.map(([v]) => (v as { files: File[] }).files.map((f) => f.name));
    expect(envoyes).toEqual([['photo-1.jpg'], ['photo-2.jpg'], ['photo-3.jpg'], ['photo-2.jpg']]);
    for (const [v] of upload.mutateAsync.mock.calls) expect(v).toMatchObject({ roomName: 'Séjour' });
    await waitFor(() => expect(screen.queryByAltText('Photo en attente d’envoi')).not.toBeInTheDocument());
  });

  it('refusée deux fois, la photo reste « en attente du réseau » et repart au retour du réseau', async () => {
    const user = userEvent.setup();
    upload.mutateAsync.mockRejectedValueOnce(new Error('réseau')).mockRejectedValueOnce(new Error('réseau')).mockResolvedValue({});
    const { container } = ouvrir(brouillon());
    await user.upload(entreeAppareil(container), [photo(1)]);

    expect(await screen.findByText(/1 en attente du réseau/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer l’envoi' })).toBeInTheDocument();
    expect(upload.mutateAsync).toHaveBeenCalledTimes(2);

    await act(async () => window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(upload.mutateAsync).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.queryByText(/en attente du réseau/)).not.toBeInTheDocument());
  });

  it('une photo prise pendant le second tour d’un passage part quand même', async () => {
    const user = userEvent.setup();
    let liberer: (v: unknown) => void = () => undefined;
    upload.mutateAsync
      .mockRejectedValueOnce(new Error('réseau')) // photo 1, premier tour
      .mockImplementationOnce(() => new Promise((r) => (liberer = r))); // photo 1, second tour : en vol
    const { container } = ouvrir(brouillon());
    await user.upload(entreeGalerie(container), [photo(1)]);
    await waitFor(() => expect(upload.mutateAsync).toHaveBeenCalledTimes(2));

    // La photo 2 arrive pendant que le second tour réessaie la photo 1.
    await user.upload(entreeGalerie(container), [photo(2)]);
    await act(async () => liberer({ data: {} }));

    await waitFor(() => expect(upload.mutateAsync).toHaveBeenCalledTimes(3));
    expect((upload.mutateAsync.mock.calls[2][0] as { files: File[] }).files[0].name).toBe('photo-2.jpg');
    await waitFor(() => expect(screen.queryByAltText('Photo en attente d’envoi')).not.toBeInTheDocument());
  });

  it('chaque photo est réduite sous le plafond de l’API (5 Mo), et c’est la réduite qui part', async () => {
    const user = userEvent.setup();
    const reduite = new File(['r'], 'reduite.jpg', { type: 'image/jpeg' });
    reduire.mockResolvedValueOnce([reduite]);
    const { container } = ouvrir(brouillon());
    await user.upload(entreeAppareil(container), [photo(1)]);
    await waitFor(() => expect(upload.mutateAsync).toHaveBeenCalledTimes(1));
    expect(reduire).toHaveBeenCalledWith([expect.objectContaining({ name: 'photo-1.jpg' })], 5 * 1024 * 1024);
    expect((upload.mutateAsync.mock.calls[0][0] as { files: File[] }).files).toEqual([reduite]);
  });

  it('une photo d’un élément AJOUTÉ depuis le dernier enregistrement enregistre la pièce d’abord (l’API ne connaît que les pièces enregistrées)', async () => {
    const user = userEvent.setup();
    const { container } = ouvrir(brouillon());
    await user.click(screen.getByRole('button', { name: 'Ajouter un élément' }));
    await user.type(screen.getByRole('textbox', { name: 'Nom de l’élément' }), 'Climatiseur{Enter}');
    await user.click(within(screen.getByRole('radiogroup', { name: 'État : Climatiseur' })).getByRole('radio', { name: 'Abîmé' }));
    const entrees = container.querySelectorAll<HTMLInputElement>('input[data-slot="entree-appareil"]');
    await user.upload(entrees[entrees.length - 1], photo(4));

    await waitFor(() => expect(journal).toEqual(['PATCH', 'PHOTO Séjour / Climatiseur']));
    expect(dernierPatch().touched_rooms[0].elements?.map((e) => e.label)).toEqual(['Murs', 'Sol', 'Fenêtre', 'Climatiseur']);
  });

  it('sans changement depuis le dernier enregistrement, la photo part sans `PATCH`', async () => {
    const user = userEvent.setup();
    const { container } = ouvrir(brouillon());
    await user.upload(entreeAppareil(container), [photo(1)]);
    await waitFor(() => expect(journal).toEqual(['PHOTO Séjour']));
  });

  it('une photo REFUSÉE (422) quitte la file sans attendre le réseau, et l’écran le dit', async () => {
    const user = userEvent.setup();
    upload.mutateAsync.mockRejectedValueOnce(new ApiError(422, { message: 'La photo est illisible.' }));
    const { container } = ouvrir(brouillon());
    await user.upload(entreeAppareil(container), [photo(1)]);
    expect(await screen.findByRole('alert')).toHaveTextContent('La photo est illisible.');
    expect(upload.mutateAsync).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/en attente du réseau/)).not.toBeInTheDocument();
  });

  it('une session expirée (401) n’est pas un refus : la photo reste dans la file (q3 de 065941306)', async () => {
    const user = userEvent.setup();
    upload.mutateAsync.mockRejectedValue(new ApiError(401, { message: 'Unauthenticated.' }));
    const { container } = ouvrir(brouillon());
    await user.upload(entreeAppareil(container), [photo(1)]);
    expect(await screen.findByText(/1 en attente du réseau/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('la photo d’un élément ajouté PENDANT qu’une autre est en vol enregistre la pièce d’abord (r1 de 065941306)', async () => {
    const user = userEvent.setup();
    let liberer: (v: unknown) => void = () => undefined;
    upload.mutateAsync.mockImplementationOnce((v: { roomName: string; elementLabel?: string }) => {
      journal.push(`PHOTO ${v.roomName}${v.elementLabel ? ` / ${v.elementLabel}` : ''} (en vol)`);
      return new Promise((r) => (liberer = r));
    });
    const { container } = ouvrir(brouillon());
    await user.upload(entreeAppareil(container), [photo(1)]);
    await waitFor(() => expect(upload.mutateAsync).toHaveBeenCalledTimes(1));

    await user.click(screen.getByRole('button', { name: 'Ajouter un élément' }));
    await user.type(screen.getByRole('textbox', { name: 'Nom de l’élément' }), 'Climatiseur{Enter}');
    await user.click(within(screen.getByRole('radiogroup', { name: 'État : Climatiseur' })).getByRole('radio', { name: 'Abîmé' }));
    const entrees = container.querySelectorAll<HTMLInputElement>('input[data-slot="entree-appareil"]');
    await user.upload(entrees[entrees.length - 1], photo(4));
    await act(async () => liberer({ data: {} }));
    await waitFor(() => expect(upload.mutateAsync).toHaveBeenCalledTimes(2));
    expect(journal).toEqual(['PHOTO Séjour (en vol)', 'PATCH', 'PHOTO Séjour / Climatiseur']);
    expect((dernierPatch().touched_rooms[0].elements ?? []).map((e) => e.label)).toContain('Climatiseur');
  });

  it('tant qu’une photo n’est pas partie, quitter la page demande confirmation (q2 de 065941306)', async () => {
    const user = userEvent.setup();
    let liberer: (v: unknown) => void = () => undefined;
    upload.mutateAsync.mockImplementationOnce(() => new Promise((r) => (liberer = r)));
    const { container } = ouvrir(brouillon());
    const quitter = () => {
      const evenement = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(evenement);
      return evenement.defaultPrevented;
    };
    expect(quitter()).toBe(false);

    await user.upload(entreeAppareil(container), [photo(1)]);
    await waitFor(() => expect(upload.mutateAsync).toHaveBeenCalledTimes(1));
    expect(quitter()).toBe(true);

    await act(async () => liberer({ data: {} }));
    await waitFor(() => expect(screen.queryByAltText('Photo en attente d’envoi')).not.toBeInTheDocument());
    expect(quitter()).toBe(false);
  });

  // P331.10 (TCK-3811) — la saisie d'une pièce, non enregistrée, prévient comme une photo en file.
  it('une saisie non enregistrée retient la fermeture, jusqu’à un enregistrement RÉUSSI', async () => {
    const user = userEvent.setup();
    ouvrir(brouillon());
    const fermetureRetenue = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    expect(fermetureRetenue()).toBe(false);

    await user.click(within(screen.getByRole('radiogroup', { name: 'État : Murs' })).getByRole('radio', { name: 'Abîmé' }));
    await user.type(screen.getByLabelText(/Précisez/), 'Fissure au plafond');
    expect(fermetureRetenue()).toBe(true);

    patch.mutateAsync.mockRejectedValueOnce(new ApiError(500, {}));
    await user.click(screen.getByRole('button', { name: /Cuisine/ }));
    const reessayer = await screen.findByRole('button', { name: 'Réessayer' });
    expect(fermetureRetenue()).toBe(true);

    await user.click(reessayer);
    await waitFor(() => expect(titreDeLaPiece()).toMatch(/Cuisine/));
    expect(fermetureRetenue()).toBe(false);
  });

  it('« Terminer les pièces » ne quitte pas le parcours tant qu’une photo attend le réseau', async () => {
    const user = userEvent.setup();
    upload.mutateAsync.mockRejectedValue(new Error('réseau'));
    const { container } = ouvrir(brouillon({ rooms: [piece('Séjour', false)] }));
    await user.upload(entreeAppareil(container), [photo(1)]);
    expect(await screen.findByText(/1 en attente du réseau/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Terminer les pièces/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('1 photo n’est pas encore envoyée');
    expect(routeur.replace).not.toHaveBeenCalled();

    // Le réseau revient : « Terminer » rend la main.
    upload.mutateAsync.mockImplementation(async () => ({ data: {} }));
    await user.click(screen.getByRole('button', { name: /Terminer les pièces/ }));
    await waitFor(() => expect(routeur.replace).toHaveBeenCalledWith('/app/inventories/7?etape=signatures'));
  });

  it('« Enregistrer et quitter » non plus', async () => {
    const user = userEvent.setup();
    etat.bureau = true;
    upload.mutateAsync.mockRejectedValue(new Error('réseau'));
    const { container } = ouvrir(brouillon());
    await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]:not([capture])')!, [photo(1)]);
    await waitFor(() => expect(upload.mutateAsync).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole('button', { name: 'Enregistrer et quitter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('1 photo n’est pas encore envoyée');
    expect(routeur.push).not.toHaveBeenCalled();
  });

  it('la photo d’un élément abîmé porte le libellé de l’élément', async () => {
    const user = userEvent.setup();
    const { container } = ouvrir(brouillon());
    await user.click(within(screen.getByRole('radiogroup', { name: 'État : Murs' })).getByRole('radio', { name: 'Abîmé' }));
    const entree = container.querySelectorAll<HTMLInputElement>('input[data-slot="entree-appareil"]');
    // La première est celle de la pièce, la seconde celle de l'élément.
    expect(entree).toHaveLength(2);
    await user.upload(entree[1], photo(9));
    await waitFor(() => expect(upload.mutateAsync).toHaveBeenCalledWith({ files: [expect.any(File)], roomId: 'id-Séjour', roomName: 'Séjour', elementId: 'id-Murs', elementLabel: 'Murs' }));
  });
});

describe('TCK-2647 — la sortie comparée à l’entrée (AC6)', () => {
  function sortie(elements: InventoryRoom['elements']): Inventory {
    return brouillon({
      type: 'move_out',
      entry_inventory_id: 19,
      rooms: [{ name: 'Séjour', condition: 'good', notes: null, completed: false, elements }],
    });
  }

  it('rappelle l’état d’entrée, dit « Dégradé » et ne propose la retenue que pour « Abîmé »', () => {
    ouvrir(
      sortie([
        { label: 'Murs', state: 'endommagé', notes: 'trou', entry_state: 'bon' },
        { label: 'Sol', state: 'usé', notes: null, entry_state: 'bon' },
        { label: 'Porte', state: 'bon', notes: null, entry_state: 'bon' },
      ]),
    );
    const lignes = document.querySelectorAll<HTMLElement>('[data-slot="ligne-d-element"]');
    expect(lignes).toHaveLength(3);
    const [murs, sol, porte] = Array.from(lignes);
    for (const l of [murs, sol, porte]) expect(l).toHaveTextContent('Entrée : Bon');
    expect(murs).toHaveTextContent('Dégradé');
    expect(within(murs).getByRole('button', { name: 'Ajouter une retenue' })).toBeInTheDocument();
    // « Usé » est une usure normale : ni « Dégradé », ni retenue.
    expect(sol).not.toHaveTextContent('Dégradé');
    expect(within(sol).queryByRole('button', { name: 'Ajouter une retenue' })).not.toBeInTheDocument();
    expect(porte).not.toHaveTextContent('Dégradé');
  });

  it('35 000 + 50 000 font « 85 000 F » de retenues proposées, sur la caution du bail', async () => {
    const user = userEvent.setup();
    ouvrir(
      sortie([
        { label: 'Murs', state: 'endommagé', notes: 'trou', entry_state: 'bon', retention_amount: '35000.00' },
        { label: 'Fenêtre', state: 'endommagé', notes: 'vitre fêlée', entry_state: 'bon' },
      ]),
    );
    const total = () => screen.getByText('Retenues proposées').closest('p') as HTMLElement;
    expect(total()).toHaveTextContent(/35\s000\sF/);

    const fenetre = document.querySelectorAll<HTMLElement>('[data-slot="ligne-d-element"]')[1];
    await user.click(within(fenetre).getByRole('button', { name: 'Ajouter une retenue' }));
    const champ = screen.getByRole('textbox', { name: 'Montant de la retenue : Fenêtre' });
    expect(champ).toHaveFocus();
    await user.type(champ, '50000');
    await user.click(screen.getByRole('button', { name: 'Valider' }));

    expect(total()).toHaveTextContent(/85\s000\sF/);
    expect(total()).toHaveTextContent(/sur 150\s000\sF/);

    await user.click(screen.getByRole('button', { name: /Terminer les pièces/ }));
    await waitFor(() => expect(patch.mutateAsync).toHaveBeenCalled());
    expect(dernierPatch().touched_rooms[0].elements?.map((e) => e.retention_amount)).toEqual([35000, 50000]);
  });

  it('TCK-4001 — ouvrir une pièce depuis le récapitulatif puis la quitter ne renvoie rien, retenue comprise', async () => {
    const user = userEvent.setup();
    etat.bureau = true;
    const fiche = sortie([{ label: 'Murs', state: 'endommagé', notes: 'trou', entry_state: 'bon', retention_amount: '35000.00', retention_reason: 'Trou' }]);
    ouvrir({ ...fiche, rooms: fiche.rooms.map((r) => ({ ...r, completed: true })) }, 1);
    await user.click(screen.getByRole('button', { name: 'Enregistrer et quitter' }));
    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/app/inventories'));
    expect(patch.mutateAsync).not.toHaveBeenCalled();
  });

  it.each([false, true])('P328.07 (TCK-3856) — un bail en euros dit sa caution et ses retenues en euros (bureau : %s)', (bureau) => {
    etat.bureau = bureau;
    etat.bail = { ...(etat.bail as object), deposit_amount: '1000.00', currency: 'EUR' };
    ouvrir(sortie([{ label: 'Murs', state: 'endommagé', notes: 'trou', entry_state: 'bon', retention_amount: '150.00' }]));

    const total = screen.getByText('Retenues proposées').closest('p') as HTMLElement;
    expect(total).toHaveTextContent(/150,00\s€ sur (la caution de |une caution de )?1\s000,00\s€/);
    expect(screen.getAllByText(/^150,00\s€$/)).toHaveLength(2);
  });
});

describe('TCK-2647 — au bureau, la liste des pièces à côté de la pièce', () => {
  it('rend la liste des pièces (la courante marquée) et la pièce en tableau, dans une grille à deux colonnes', () => {
    etat.bureau = true;
    const { container } = ouvrir(brouillon({ rooms: [piece('Séjour', true), piece('Cuisine', false), piece('Chambre 1', false)] }));
    const liste = screen.getByRole('region', { name: 'Les pièces' });
    expect(within(liste).getByRole('button', { name: /2\. Cuisine/ })).toHaveAttribute('aria-current', 'step');
    expect(within(liste).getByLabelText('terminée')).toBeInTheDocument();
    const tableau = screen.getByRole('table');
    expect(within(tableau).getAllByRole('radiogroup')).toHaveLength(3);
    const grille = liste.parentElement as HTMLElement;
    expect(grille).toContainElement(tableau);
    expect(grille.className).toMatch(/xl:grid-cols-\[/);
    expect(container.querySelector('[data-slot="parcours-de-terrain"]')).not.toBeNull();
  });
});

// ─── TCK-2903 ────────────────────────────────────────────────────────────────────────────────
/** La reconnaissance vocale du navigateur, doublée : `entendre` rend une phrase finale. */
class ReconnaissanceDoublee {
  static derniere: ReconnaissanceDoublee | null = null;
  lang = '';
  continuous = false;
  interimResults = true;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  demarree = false;
  arretee = false;
  constructor() {
    ReconnaissanceDoublee.derniere = this;
  }
  start() {
    this.demarree = true;
  }
  stop() {
    this.arretee = true;
    this.onend?.();
  }
  abort() {
    this.arretee = true;
    this.onend?.();
  }
  entendre(...phrases: string[]) {
    this.onresult?.({ resultIndex: 0, results: phrases.map((p) => ({ isFinal: true, 0: { transcript: p } })) });
  }
}

const avecReconnaissance = () => {
  (window as unknown as Record<string, unknown>).webkitSpeechRecognition = ReconnaissanceDoublee;
};

describe('TCK-2903 — dicter la note de la pièce au téléphone', () => {
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    ReconnaissanceDoublee.derniere = null;
  });

  it('AC1 — avec `webkitSpeechRecognition`, le champ porte « Dicter la note » ; sans l’API, pas de bouton', () => {
    const { unmount } = ouvrir(brouillon());
    expect(screen.queryByRole('button', { name: 'Dicter la note' })).toBeNull();
    unmount();

    avecReconnaissance();
    ouvrir(brouillon());
    const micro = screen.getByRole('button', { name: 'Dicter la note' });
    // Dans la boîte du champ « Note de la pièce ».
    expect(micro.parentElement?.querySelector('textarea')).toBe(screen.getByLabelText(/Note de la pièce/));
  });

  it('AC2 — « Mur fissuré » + la dictée « peinture refaite » = « Mur fissuré peinture refaite », et le brouillon envoyé la porte', async () => {
    avecReconnaissance();
    const user = userEvent.setup();
    ouvrir(brouillon());
    const note = screen.getByLabelText(/Note de la pièce/) as HTMLTextAreaElement;
    await user.type(note, 'Mur fissuré');

    await user.click(screen.getByRole('button', { name: 'Dicter la note' }));
    const r = ReconnaissanceDoublee.derniere;
    expect(r?.demarree).toBe(true);
    expect(r?.lang).toBe('fr-FR');
    expect(screen.getByText(/J’écoute/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Arrêter la dictée' })).toHaveAttribute('aria-pressed', 'true');

    act(() => r?.entendre('peinture refaite'));
    expect(note.value).toBe('Mur fissuré peinture refaite');

    // Retoucher arrête.
    await user.click(screen.getByRole('button', { name: 'Arrêter la dictée' }));
    expect(r?.arretee).toBe(true);
    expect(screen.queryByText(/J’écoute/)).toBeNull();

    await user.click(screen.getByRole('button', { name: /Pièce suivante : Cuisine/ }));
    await waitFor(() => expect(patch.mutateAsync).toHaveBeenCalled());
    expect(dernierPatch().touched_rooms[0].notes).toBe('Mur fissuré peinture refaite');
  });

  it('deux phrases dans le même évènement s’ajoutent toutes deux', () => {
    avecReconnaissance();
    ouvrir(brouillon());
    act(() => screen.getByRole('button', { name: 'Dicter la note' }).click());
    act(() => ReconnaissanceDoublee.derniere?.entendre('peinture refaite', 'en octobre'));
    expect((screen.getByLabelText(/Note de la pièce/) as HTMLTextAreaElement).value).toBe('peinture refaite en octobre');
  });

  it('AC3 — un refus `not-allowed` se dit sous le champ, la note reste inchangée', async () => {
    avecReconnaissance();
    const user = userEvent.setup();
    ouvrir(brouillon());
    const note = screen.getByLabelText(/Note de la pièce/) as HTMLTextAreaElement;
    await user.type(note, 'Mur fissuré');
    await user.click(screen.getByRole('button', { name: 'Dicter la note' }));
    act(() => ReconnaissanceDoublee.derniere?.onerror?.({ error: 'not-allowed' }));
    act(() => ReconnaissanceDoublee.derniere?.onend?.());
    expect(await screen.findByRole('alert')).toHaveTextContent(/Le micro est refusé/);
    expect(note.value).toBe('Mur fissuré');
  });

  it('la dictée s’arrête en quittant la pièce : rien n’arrive dans la suivante', async () => {
    avecReconnaissance();
    const user = userEvent.setup();
    ouvrir(brouillon());
    await user.click(screen.getByRole('button', { name: 'Dicter la note' }));
    const r = ReconnaissanceDoublee.derniere;
    await user.click(screen.getByRole('button', { name: /Pièce suivante : Cuisine/ }));
    await waitFor(() => expect(titreDeLaPiece()).toBe('Cuisine'));
    expect(r?.arretee).toBe(true);
  });

  it('AC4 — à 1440, aucun « Dicter la note »', () => {
    avecReconnaissance();
    etat.bureau = true;
    ouvrir(brouillon());
    expect(screen.getByLabelText(/Note de la pièce/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dicter la note' })).toBeNull();
  });
});

describe('TCK-3812 — la photo suit sa pièce et son élément renommés', () => {
  const chambre: InventoryRoom = { id: 'piece-chambre', name: 'Chambre', condition: 'good', notes: null, completed: false, elements: [{ id: 'element-murs', label: 'Murs', state: 'endommagé', notes: null }] };
  const fiche = () =>
    brouillon({
      rooms: [chambre, piece('Cuisine', false)],
      room_photos: [
        {
          room_id: 'piece-chambre',
          room_name: 'Chambre',
          photos: [
            { id: 1, url: 'https://x/vue', room_name: 'Chambre', element_label: null, element_id: null },
            { id: 2, url: 'https://x/murs', room_name: 'Chambre', element_label: 'Murs', element_id: 'element-murs' },
          ],
        },
        { room_id: null, room_name: 'Grenier', photos: [{ id: 3, url: 'https://x/grenier', room_name: 'Grenier' }] },
      ],
    });

  it('à l’écran, avant même l’enregistrement, et l’identifiant part avec le `PATCH`', async () => {
    const user = userEvent.setup();
    ouvrir(fiche());
    await user.click(screen.getByRole('button', { name: 'Modifier la pièce' }));
    const nom = await screen.findByRole('textbox', { name: /Nom de la pièce/ });
    await user.clear(nom);
    await user.type(nom, 'Chambre parentale');
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Modifier l’élément Murs' }));
    const libelle = await screen.findByRole('textbox', { name: /Nom de l’élément/ });
    await user.clear(libelle);
    await user.type(libelle, 'Mur nord');
    await user.keyboard('{Escape}');

    expect(await screen.findByRole('img', { name: 'Photo 1 de la pièce Chambre parentale' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Photo de l’élément : Mur nord' })).toHaveAttribute('src', 'https://x/murs');
    await user.click(screen.getByRole('button', { name: /Pièce suivante : Cuisine/ }));
    await waitFor(() => expect(patch.mutateAsync).toHaveBeenCalled());
    expect(dernierPatch().touched_rooms[0]).toMatchObject({ id: 'piece-chambre', name: 'Chambre parentale', elements: [{ id: 'element-murs', label: 'Mur nord' }] });
  });

  it('une photo part pour l’identifiant de sa pièce ; un élément ajouté en porte un aussitôt', async () => {
    const user = userEvent.setup();
    const { container } = ouvrir(fiche());
    await user.upload(container.querySelector('[data-slot="entree-galerie"]') as HTMLInputElement, new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(upload.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ roomId: 'piece-chambre', roomName: 'Chambre' })));

    await user.click(screen.getByRole('button', { name: 'Ajouter un élément' }));
    await user.type(screen.getByRole('textbox', { name: 'Nom de l’élément' }), 'Plafond{Enter}');
    await user.click(screen.getByRole('button', { name: /Pièce suivante : Cuisine/ }));
    await waitFor(() => expect(patch.mutateAsync).toHaveBeenCalled());
    expect(dernierPatch().touched_rooms[0].elements?.[1]).toMatchObject({ label: 'Plafond', id: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  });

  it('une pièce neuve du même nom ne reprend pas la photo d’une pièce disparue', () => {
    ouvrir({ ...fiche(), rooms: [{ ...chambre, id: 'piece-neuve', name: 'Grenier' }] });
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});

/** TCK-3864 (P330.01, ADR-0153 § 1) — deux personnes sur le même brouillon : la fiche se relit pendant la saisie. */
describe('TCK-3864 — le brouillon rempli à deux', () => {
  const avecEtat = (r: InventoryRoom, etatDuPremier: NonNullable<InventoryRoom['elements']>[number]['state'], notes: string | null = null): InventoryRoom => ({
    ...r,
    elements: r.elements?.map((e, i) => (i === 0 ? { ...e, state: etatDuPremier, notes } : e)),
  });
  /** Rend le parcours, et `relire` lui passe ce que l'API rendrait maintenant. */
  const ouvrirADeux = (inventory: Inventory) => {
    const client = new QueryClient();
    const ui = (i: Inventory) => withIntl(<QueryClientProvider client={client}><ParcoursDeTerrain inventory={i} /></QueryClientProvider>);
    const vue = render(ui(inventory));
    return { ...vue, relire: (rooms: InventoryRoom[]) => vue.rerender(ui({ ...inventory, rooms })) };
  };
  const [sejour, cuisine] = [piece('Séjour', false), piece('Cuisine', false)];
  const terrasse = piece('Terrasse', false);
  const etatDe = (element: string) => within(screen.getByRole('radiogroup', { name: `État : ${element}` }));
  const ligne = () => document.querySelector('[data-slot="valeur-changee-ailleurs"]');

  it('les pièces non touchées suivent la relecture ; seule la pièce touchée part', async () => {
    const user = userEvent.setup();
    const { relire } = ouvrirADeux(brouillon({ rooms: [sejour, cuisine] }));
    await user.click(etatDe('Murs').getByRole('radio', { name: 'Usé' }));

    relire([sejour, avecEtat({ ...cuisine, completed: true }, 'endommagé', 'Fêlure'), terrasse]);
    expect(screen.getByText('1', { selector: 'span' })).toHaveTextContent('1 / 3');
    expect(etatDe('Murs').getByRole('radio', { name: 'Usé' })).toHaveAttribute('aria-checked', 'true');
    expect(ligne()).toBeNull();

    await user.click(screen.getByRole('button', { name: /Pièce suivante : Cuisine/ }));
    await waitFor(() => expect(titreDeLaPiece()).toBe('Cuisine'));
    expect(dernierPatch()).toEqual({ touched_rooms: [expect.objectContaining({ id: 'id-Séjour', completed: true })] });
    expect(etatDe('Murs').getByRole('radio', { name: 'Abîmé' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByDisplayValue('Fêlure')).toBeInTheDocument();
  });

  it('la même pièce changée des deux côtés garde la saisie, le dit, et n’arrête pas l’enregistrement', async () => {
    const user = userEvent.setup();
    const { relire } = ouvrirADeux(brouillon({ rooms: [sejour, cuisine] }));
    await user.type(screen.getByLabelText(/Note de la pièce/), 'De A');
    relire([avecEtat(sejour, 'endommagé', 'Trou'), cuisine]);

    expect(ligne()).toHaveTextContent('La valeur enregistrée a changé entre-temps : Murs : Abîmé, Trou');
    expect(screen.getByLabelText(/Note de la pièce/)).toHaveValue('De A');
    await user.click(screen.getByRole('button', { name: /Pièce suivante : Cuisine/ }));
    await waitFor(() => expect(titreDeLaPiece()).toBe('Cuisine'));
    expect(dernierPatch().touched_rooms[0]).toMatchObject({ notes: 'De A', elements: [{ state: null }, {}, {}] });
  });

  it('« Reprendre cette valeur » rend la pièce enregistrée, et rien d’elle ne part plus', async () => {
    const user = userEvent.setup();
    const { relire } = ouvrirADeux(brouillon({ rooms: [sejour, cuisine] }));
    await user.type(screen.getByLabelText(/Note de la pièce/), 'De A');
    relire([avecEtat(sejour, 'usé'), cuisine]);
    await user.click(screen.getByRole('button', { name: 'Reprendre cette valeur' }));

    expect(ligne()).toBeNull();
    expect(screen.getByLabelText(/Note de la pièce/)).toHaveValue('');
    expect(etatDe('Murs').getByRole('radio', { name: 'Usé' })).toHaveAttribute('aria-checked', 'true');
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  });

  it('une pièce retirée ici part comme un retrait ; retirée ailleurs, elle quitte l’écran', async () => {
    const user = userEvent.setup();
    const { relire } = ouvrirADeux(brouillon({ rooms: [sejour, cuisine, terrasse] }));
    await user.click(screen.getByRole('button', { name: 'Modifier la pièce' }));
    await user.click(await screen.findByRole('button', { name: 'Retirer la pièce' }));
    await waitFor(() => expect(titreDeLaPiece()).toBe('Cuisine'));

    relire([sejour, cuisine]);
    expect(await screen.findByRole('button', { name: /Terminer les pièces/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Terminer les pièces/ }));
    await waitFor(() => expect(patch.mutateAsync).toHaveBeenCalled());
    expect(dernierPatch()).toEqual({ touched_rooms: [expect.objectContaining({ id: 'id-Cuisine' })], removed_room_ids: ['id-Séjour'] });
  });

  it('notre propre envoi, relu avant sa réponse, n’est pas le travail d’un autre', async () => {
    const user = userEvent.setup();
    let repondre: (v: unknown) => void = () => undefined;
    patch.mutateAsync.mockReturnValueOnce(new Promise((r) => (repondre = r)));
    const { relire } = ouvrirADeux(brouillon({ rooms: [sejour, cuisine] }));
    await user.type(screen.getByLabelText(/Note de la pièce/), 'Peinture ');
    await user.click(screen.getByRole('button', { name: /Pièce suivante : Cuisine/ }));
    await user.type(screen.getByLabelText(/Note de la pièce/), 'refaite');
    relire([{ ...sejour, notes: 'Peinture', completed: true }, cuisine]);
    expect(ligne()).toBeNull();
    expect(screen.getByLabelText(/Note de la pièce/)).toHaveValue('Peinture refaite');

    await act(async () => repondre({ data: {} }));
    await user.click(await screen.findByRole('button', { name: /Terminer les pièces/ }));
    await waitFor(() => expect(patch.mutateAsync).toHaveBeenCalledTimes(2));
    expect(dernierPatch().touched_rooms.map((r) => [r.id, r.notes])).toEqual([['id-Séjour', 'Peinture refaite'], ['id-Cuisine', null]]);
  });

  it('chaque enregistrement relit la fiche, sans que le parcours l’attende : un échec aussi', async () => {
    const user = userEvent.setup();
    const relecture = vi.spyOn(QueryClient.prototype, 'invalidateQueries').mockReturnValue(new Promise(() => undefined));
    patch.mutateAsync.mockRejectedValueOnce(new ApiError(422, {}));
    ouvrirADeux(brouillon({ rooms: [sejour, cuisine] }));
    await user.click(screen.getByRole('button', { name: /Pièce suivante : Cuisine/ }));
    await user.click(await screen.findByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(titreDeLaPiece()).toBe('Cuisine'));
    expect(relecture.mock.calls.map(([f]) => f?.queryKey)).toEqual([['inventory', 'detail', 7], ['inventory', 'detail', 7]]);
    relecture.mockRestore();
  });
});
