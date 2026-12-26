/**
 * TCK-2648 — « Récapitulatif et signatures » (maquette `app-etats-des-lieux`, approche A, écran a-2).
 *
 *  · AC1 — « Lui envoyer un code par SMS » appelle `POST …/sign/onsite-code` ; le bon code et le tracé
 *    partent ensemble (`POST …/sign`, `role=tenant`, `code`, `signature`). Un code faux se dit SOUS
 *    les cases, et le tracé reste ;
 *  · les erreurs de l'API se disent sur le bon champ : pas de téléphone et SMS non parti sous l'envoi,
 *    verrou sous le code (qui se ferme) ; un code déjà parti (429) ouvre quand même les cases ;
 *  · un brouillon se FIGE au premier geste (`POST …/submit`) : refusé, rien ne part ;
 *  · l'agence signe pour le bailleur (`role=landlord`) ;
 *  · le récapitulatif : les comptes, les réserves (Usé, Abîmé, Manquant) avec leur note et leur photo ;
 *  · « Terminer et envoyer le PDF » ne s'active que les deux signatures posées (TCK-2914 : l'API
 *    envoie le PDF aux parties, TCK-2913) ;
 *  · TCK-2914 — le bailleur signe lui-même par code (`party=landlord`), et l'écran signé nomme les
 *    destinataires du PDF ;
 *  · AC5 — le tracé plein écran : « Effacer » et « Valider » à 44 px (`h-11`).
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { withIntl } from '@/test/intl';
import type { Inventory, InventoryRoom } from '@/types/inventory';

const { etat, envoyer, signer, soumettre, patch, routeur, journal } = vi.hoisted(() => ({
  etat: { bureau: false, contexte: [] as unknown[] },
  envoyer: { mutateAsync: vi.fn(), isPending: false },
  signer: { mutateAsync: vi.fn(), isPending: false },
  soumettre: { mutateAsync: vi.fn(), isPending: false },
  patch: { mutateAsync: vi.fn(), isPending: false },
  routeur: { push: vi.fn(), replace: vi.fn() },
  // L'ordre des appels au réseau.
  journal: [] as string[],
}));

vi.mock('@/lib/queries/inventory', () => ({
  inventoryKeys: { detail: (id: number) => ['inventory', 'detail', id] },
  useContexteDuBail: (...args: unknown[]) => ({
    _: (etat.contexte = args),
    data: {
      data: {
        id: 208,
        reference_number: 'LS-7KQ2ME',
        status: 'active',
        start_date: null,
        end_date: null,
        deposit_amount: null,
        property_id: 2,
        property: { id: 2, title: 'Appartement F3 · Mermoz' },
        tenant: { first_name: 'Aminata', last_name: 'Diop' },
      },
    },
  }),
  useEnvoyerCodeSurPlace: () => envoyer,
  useSignInventory: () => signer,
  useSubmitInventory: () => soumettre,
  useUpdateInventory: () => patch,
}));
vi.mock('next/navigation', () => ({ useRouter: () => routeur }));
vi.mock('@/hooks/useMatchesMedia', () => ({ useMatchesMedia: () => etat.bureau }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { full_name: 'Sokhna Sène' } }) }));

import { RecapEtSignatures } from '../RecapEtSignatures';
import { elide } from '../SignaturesSurPlace';

const TRACE = 'data:image/png;base64,TRACE';

function stubCanvas() {
  const context = {
    lineCap: '',
    lineJoin: '',
    lineWidth: 0,
    strokeStyle: '',
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    clearRect: vi.fn(),
    scale: vi.fn(),
  } as unknown as CanvasRenderingContext2D;
  HTMLCanvasElement.prototype.getContext = vi.fn((id: string) => (id === '2d' ? context : null)) as typeof HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.toDataURL = () => TRACE;
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
}

const piece = (name: string, elements: InventoryRoom['elements']): InventoryRoom => ({ name, condition: 'good', notes: null, completed: true, elements });

function etatDesLieux(overrides: Partial<Inventory> = {}): Inventory {
  const fiche: Inventory = {
    id: 19,
    lease_id: 208,
    property_id: 2,
    property: { id: 2, title: 'Appartement F3 · Mermoz', slug: 'f3-mermoz' },
    type: 'move_in',
    conducted_by: 1,
    tenant_id: 4,
    conducted_at: '2026-11-13T10:30:00Z',
    status: 'pending_signature',
    general_condition: 'good',
    rooms: [
      piece('Séjour', [
        { label: 'Murs', state: 'bon', notes: null },
        { label: 'Porte', state: 'endommagé', notes: 'Poignée intérieure cassée' },
      ]),
      piece('Cuisine', [
        { label: 'Évier', state: 'usé', notes: 'Joint noirci' },
        { label: 'Hotte', state: 'manquant', notes: null },
        { label: 'Sol', state: 'bon', notes: null },
      ]),
    ],
    notes: null,
    tenant_signed: false,
    tenant_signed_at: null,
    owner_signed: false,
    owner_signed_at: null,
    created_at: '2026-11-13T09:00:00Z',
    room_photos: [
      { room_name: 'Séjour', photos: [{ id: 1, url: 'https://x/1', preview_url: 'https://x/1p', room_name: 'Séjour', element_label: 'Porte' }] },
      { room_name: 'Cuisine', photos: [{ id: 2, url: 'https://x/2', preview_url: 'https://x/2p', room_name: 'Cuisine', element_label: null }] },
    ],
    can_sign_as: ['tenant_onsite', 'landlord'],
    sign_on_behalf_of: { id: 9, full_name: 'Mouhamed Sène' },
    abilities: { update: true, dispute: false },
    tenant: { id: 4, full_name: 'Aminata Diop', first_name: 'Aminata' },
    landlord: { id: 9, full_name: 'Mouhamed Sène' },
    ...overrides,
  };
  // TCK-3011 — comme l'API (`GestesDeLEtatDesLieux`) : `edit` et `submit` = `update` ET brouillon.
  const a = fiche.abilities;
  const brouillon = fiche.status === 'draft';
  return { ...fiche, abilities: a && { edit: a.update && brouillon, submit: a.update && brouillon, ...a } };
}

function ouvrir(inventory: Inventory = etatDesLieux()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(withIntl(<QueryClientProvider client={client}>
    <RecapEtSignatures inventory={inventory} />
  </QueryClientProvider>));
}

const blocDuLocataire = () => screen.getByRole('heading', { name: 'Locataire · Aminata Diop' }).closest('section') as HTMLElement;
const blocDeLAgence = () => screen.getByRole('heading', { name: 'Agence, pour le bailleur · Sokhna Sène' }).closest('section') as HTMLElement;

/** Ouvre le tracé plein écran du bloc, trace un trait, et valide. */
async function tracer(user: ReturnType<typeof userEvent.setup>, bloc: HTMLElement) {
  await user.click(within(bloc).getByRole('button', { name: /Signer ici/ }));
  const fenetre = await screen.findByRole('dialog');
  const canevas = within(fenetre).getByTestId('signature-canvas');
  fireEvent.pointerDown(canevas, { clientX: 10, clientY: 10, pointerId: 1 });
  fireEvent.pointerMove(canevas, { clientX: 40, clientY: 40, pointerId: 1, buttons: 1 });
  fireEvent.pointerUp(canevas, { clientX: 40, clientY: 40, pointerId: 1 });
  await user.click(within(fenetre).getByRole('button', { name: 'Valider' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
}

beforeEach(() => {
  stubCanvas();
  etat.bureau = false;
  journal.length = 0;
  for (const m of [envoyer, signer, soumettre, patch]) {
    m.mutateAsync.mockReset();
    m.isPending = false;
  }
  routeur.replace.mockReset();
  envoyer.mutateAsync.mockImplementation(async () => {
    journal.push('POST onsite-code');
    return { data: { channel: 'sms', destination: '+221 77 ••• 18 90' } };
  });
  signer.mutateAsync.mockImplementation(async (corps: { role: string }) => {
    journal.push(`POST sign ${corps.role}`);
    return { data: {} };
  });
  soumettre.mutateAsync.mockImplementation(async () => {
    journal.push('POST submit');
    return { data: {} };
  });
  patch.mutateAsync.mockResolvedValue({ data: {} });
});

describe('q1 de 065941306 — le bail sans le locataire', () => {
  it('le récapitulatif demande le bail SANS le locataire : son nom vient de l’état des lieux', () => {
    ouvrir();
    expect(etat.contexte).toEqual([208, { avecLocataire: false }]);
    expect(screen.getByRole('heading', { name: 'Locataire · Aminata Diop' })).toBeInTheDocument();
  });
});

describe('TCK-2648 — la signature du locataire sur place (AC1)', () => {
  it('le code part par SMS, puis le tracé et les six chiffres partent ensemble', async () => {
    const user = userEvent.setup();
    ouvrir();

    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    expect(journal).toEqual(['POST onsite-code']);
    expect(blocDuLocataire()).toHaveTextContent('Code reçu par Aminata au +221 77 ••• 18 90');
    expect(within(blocDuLocataire()).getByText('Code attendu')).toBeInTheDocument();

    await tracer(user, blocDuLocataire());
    expect(within(blocDuLocataire()).getByRole('img', { name: 'Signature de Aminata Diop' })).toHaveAttribute('src', TRACE);

    await user.type(within(blocDuLocataire()).getByRole('textbox'), '123456');
    await waitFor(() => expect(signer.mutateAsync).toHaveBeenCalledTimes(1));
    expect(signer.mutateAsync).toHaveBeenCalledWith({ role: 'tenant', signature: TRACE, code: '123456' });
    expect(journal).toEqual(['POST onsite-code', 'POST sign tenant']);
  });

  it('un code faux se dit sous les cases, le tracé reste, et le même code ne repart pas', async () => {
    const user = userEvent.setup();
    signer.mutateAsync.mockRejectedValueOnce(new ApiError(422, { message: 'Code invalide ou expiré.', errors: { code: ['Code invalide ou expiré.'] } }));
    ouvrir();

    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    await tracer(user, blocDuLocataire());
    const champ = within(blocDuLocataire()).getByRole('textbox');
    await user.type(champ, '111111');

    const alerte = await within(blocDuLocataire()).findByRole('alert');
    expect(alerte).toHaveTextContent('Code invalide ou expiré.');
    expect(champ).toHaveAttribute('aria-describedby', alerte.id);
    expect(within(blocDuLocataire()).getByRole('img', { name: 'Signature de Aminata Diop' })).toBeInTheDocument();

    // Refaire le tracé ne renvoie pas le code refusé : chaque essai faux compte pour le verrou.
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Refaire' }));
    const fenetre = await screen.findByRole('dialog');
    const canevas = within(fenetre).getByTestId('signature-canvas');
    fireEvent.pointerDown(canevas, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(canevas, { clientX: 40, clientY: 40, pointerId: 1, buttons: 1 });
    await user.click(within(fenetre).getByRole('button', { name: 'Valider' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(signer.mutateAsync).toHaveBeenCalledTimes(1);

    // Corriger le code relance l'essai, avec le MÊME tracé.
    await user.clear(champ);
    await user.type(champ, '222222');
    await waitFor(() => expect(signer.mutateAsync).toHaveBeenCalledTimes(2));
    expect(signer.mutateAsync).toHaveBeenLastCalledWith({ role: 'tenant', signature: TRACE, code: '222222' });
  });

  it('un tracé REFAIT (une autre image) ne renvoie pas le code refusé : la clé est le code seul (r2 de 065941306)', async () => {
    const user = userEvent.setup();
    let n = 0;
    HTMLCanvasElement.prototype.toDataURL = () => `data:image/png;base64,TRACE${++n}`;
    signer.mutateAsync.mockRejectedValueOnce(new ApiError(422, { message: 'Code invalide ou expiré.', errors: { code: ['Code invalide ou expiré.'] } }));
    ouvrir();
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    await tracer(user, blocDuLocataire());
    const champ = within(blocDuLocataire()).getByRole('textbox');
    await user.type(champ, '111111');
    await within(blocDuLocataire()).findByRole('alert');
    expect(signer.mutateAsync).toHaveBeenCalledTimes(1);

    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Refaire' }));
    const fenetre = await screen.findByRole('dialog');
    const canevas = within(fenetre).getByTestId('signature-canvas');
    fireEvent.pointerDown(canevas, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(canevas, { clientX: 50, clientY: 20, pointerId: 1, buttons: 1 });
    fireEvent.pointerUp(canevas, { clientX: 50, clientY: 20, pointerId: 1 });
    await user.click(within(fenetre).getByRole('button', { name: 'Valider' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // Une autre image : le tracé a bien changé, et le code refusé ne repart pas avec lui.
    expect(within(blocDuLocataire()).getByRole('img', { name: 'Signature de Aminata Diop' })).not.toHaveAttribute('src', 'data:image/png;base64,TRACE1');
    expect(signer.mutateAsync).toHaveBeenCalledTimes(1);
  });

  it('une panne du réseau n’est pas un verdict : « Réessayer » renvoie le même code (r3 de 065941306)', async () => {
    const user = userEvent.setup();
    signer.mutateAsync.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    ouvrir();
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    await tracer(user, blocDuLocataire());
    await user.type(within(blocDuLocataire()).getByRole('textbox'), '123456');
    expect(await within(blocDuLocataire()).findByRole('alert')).toBeInTheDocument();
    expect(signer.mutateAsync).toHaveBeenCalledTimes(1);

    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(signer.mutateAsync).toHaveBeenCalledTimes(2));
    expect(signer.mutateAsync).toHaveBeenLastCalledWith({ role: 'tenant', signature: TRACE, code: '123456' });
    await waitFor(() => expect(within(blocDuLocataire()).queryByRole('alert')).not.toBeInTheDocument());
  });

  it('après une panne du réseau, ressaisir le dernier chiffre renvoie le même code', async () => {
    const user = userEvent.setup();
    signer.mutateAsync.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    ouvrir();
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    await tracer(user, blocDuLocataire());
    const champ = within(blocDuLocataire()).getByRole('textbox');
    await user.type(champ, '123456');
    await within(blocDuLocataire()).findByRole('alert');
    await user.type(champ, '{Backspace}6');
    await waitFor(() => expect(signer.mutateAsync).toHaveBeenCalledTimes(2));
  });

  it('un essai en vol ne repart pas : ressaisir le dernier chiffre pendant l’envoi n’ajoute aucun appel', async () => {
    const user = userEvent.setup();
    signer.mutateAsync.mockImplementationOnce(() => new Promise(() => undefined));
    ouvrir();
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    await tracer(user, blocDuLocataire());
    const champ = within(blocDuLocataire()).getByRole('textbox');
    await user.type(champ, '123456');
    await waitFor(() => expect(signer.mutateAsync).toHaveBeenCalledTimes(1));
    await user.type(champ, '{Backspace}6');
    expect(signer.mutateAsync).toHaveBeenCalledTimes(1);
  });

  it('un code faux n’offre pas « Réessayer » : le corriger est le seul geste', async () => {
    const user = userEvent.setup();
    signer.mutateAsync.mockRejectedValueOnce(new ApiError(422, { message: 'Code invalide ou expiré.', errors: { code: ['Code invalide ou expiré.'] } }));
    ouvrir();
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    await tracer(user, blocDuLocataire());
    await user.type(within(blocDuLocataire()).getByRole('textbox'), '111111');
    await within(blocDuLocataire()).findByRole('alert');
    expect(within(blocDuLocataire()).queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
  });

  it('le code saisi avant le tracé part au « Valider » du tracé', async () => {
    const user = userEvent.setup();
    ouvrir();
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    await user.type(within(blocDuLocataire()).getByRole('textbox'), '123456');
    expect(signer.mutateAsync).not.toHaveBeenCalled();
    expect(blocDuLocataire()).toHaveTextContent('Faites d’abord tracer sa signature');

    await tracer(user, blocDuLocataire());
    await waitFor(() => expect(signer.mutateAsync).toHaveBeenCalledWith({ role: 'tenant', signature: TRACE, code: '123456' }));
  });

  it('le verrou (423) se dit sous le code, et ferme les cases', async () => {
    const user = userEvent.setup();
    signer.mutateAsync.mockRejectedValueOnce(new ApiError(423, { code: 'inventory_signature.code_locked', message: 'Trop de codes faux : la signature sur place est bloquée pendant 15 minutes.' }));
    ouvrir();
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    await tracer(user, blocDuLocataire());
    await user.type(within(blocDuLocataire()).getByRole('textbox'), '999999');

    expect(await within(blocDuLocataire()).findByRole('alert')).toHaveTextContent('bloquée pendant 15 minutes');
    expect(within(blocDuLocataire()).getByRole('textbox')).toBeDisabled();
  });

  it('pas de téléphone vérifié : l’erreur se dit sous l’envoi, et aucune case ne s’ouvre', async () => {
    const user = userEvent.setup();
    envoyer.mutateAsync.mockRejectedValueOnce(
      new ApiError(422, { code: 'inventory_signature.tenant_without_phone', message: 'Le locataire n’a pas de compte avec un numéro vérifié : il signe depuis son compte.' }),
    );
    ouvrir();
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));

    expect(await within(blocDuLocataire()).findByRole('alert')).toHaveTextContent('il signe depuis son compte');
    expect(within(blocDuLocataire()).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('un code déjà parti (429, page rechargée) ouvre quand même les cases', async () => {
    const user = userEvent.setup();
    envoyer.mutateAsync.mockRejectedValueOnce(
      new ApiError(429, { code: 'inventory_signature.resend_too_soon', message: 'Un code vient d’être envoyé : patientez une minute avant d’en demander un autre.' }),
    );
    ouvrir();
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));

    expect(within(blocDuLocataire()).getByRole('textbox')).toBeInTheDocument();
    expect(blocDuLocataire()).toHaveTextContent('Code reçu par Aminata par SMS');
    expect(within(blocDuLocataire()).getByRole('alert')).toHaveTextContent('patientez une minute');
  });

  // TCK-3638 (P308.05) — aucun code n'est parti : le délai se dit, les cases restent fermées.
  it('la borne horaire des SMS (429) s’affiche avec son délai, sans ouvrir les cases', async () => {
    const user = userEvent.setup();
    envoyer.mutateAsync.mockRejectedValueOnce(
      new ApiError(429, { code: 'inventory_signature.sms_limit_reached', message: 'Trop de codes demandés par SMS en une heure : redemandez-en un dans 47 min.', retry_after: 2790 }),
    );
    ouvrir();
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));

    expect(await within(blocDuLocataire()).findByRole('alert')).toHaveTextContent('dans 47 min');
    expect(within(blocDuLocataire()).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('« Renvoyer le code » attend le délai de l’API', async () => {
    const user = userEvent.setup();
    ouvrir();
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    expect(within(blocDuLocataire()).getByRole('button', { name: 'Renvoyer le code' })).toBeDisabled();
    expect(blocDuLocataire()).toHaveTextContent('(dans 1:00)');
  });

  it('un brouillon se fige au premier geste : `submit` AVANT l’envoi du code ; refusé, rien ne part', async () => {
    const user = userEvent.setup();
    const { unmount } = ouvrir(etatDesLieux({ status: 'draft' }));
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    expect(journal).toEqual(['POST submit', 'POST onsite-code']);
    unmount();

    journal.length = 0;
    envoyer.mutateAsync.mockClear();
    soumettre.mutateAsync.mockRejectedValueOnce(
      new ApiError(422, { code: 'inventory.unqualified_elements', message: 'Chaque élément doit avoir un état avant la soumission à signature.' }),
    );
    ouvrir(etatDesLieux({ status: 'draft' }));
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    expect(await within(blocDuLocataire()).findByRole('alert')).toHaveTextContent('Chaque élément doit avoir un état');
    expect(envoyer.mutateAsync).not.toHaveBeenCalled();
  });

  it('un état des lieux soumis ne se re-soumet pas', async () => {
    const user = userEvent.setup();
    ouvrir();
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    expect(soumettre.mutateAsync).not.toHaveBeenCalled();
  });
});

describe('TCK-2648 — l’agence signe pour le bailleur', () => {
  it('« Signer ici » puis « Valider » envoie `role=landlord` et le tracé, au titre du mandat', async () => {
    const user = userEvent.setup();
    ouvrir();
    expect(blocDeLAgence()).toHaveTextContent('Mandat de gestion de Mouhamed Sène');
    await tracer(user, blocDeLAgence());
    await waitFor(() => expect(signer.mutateAsync).toHaveBeenCalledWith({ role: 'landlord', signature: TRACE }));
  });

  it('AC5 — le tracé plein écran : « Effacer » et « Valider » à 44 px', async () => {
    const user = userEvent.setup();
    ouvrir();
    await user.click(within(blocDeLAgence()).getByRole('button', { name: /Signer ici/ }));
    const fenetre = await screen.findByRole('dialog');
    expect(fenetre.className).toMatch(/max-md:h-dvh/);
    for (const nom of ['Effacer', 'Valider']) expect(within(fenetre).getByRole('button', { name: nom }).className).toMatch(/\bh-11\b/);
  });
});

describe('TCK-2648 — le récapitulatif', () => {
  it('les comptes, et les réserves (Usé, Abîmé, Manquant) avec leur note et la photo de l’élément', () => {
    ouvrir();
    const chiffres = document.querySelector('[data-slot="chiffres-du-recap"]') as HTMLElement;
    // Chaque compte est la définition (`dd`) de son libellé (`dt`).
    const compte = (libelle: string) => within(chiffres).getByText(libelle).nextElementSibling?.textContent;
    expect(compte('pièces')).toBe('2');
    expect(compte('éléments')).toBe('5');
    expect(compte('photos')).toBe('2');

    expect(screen.getByRole('heading', { name: '3 réserves' })).toBeInTheDocument();
    const reserves = within(document.querySelector('[data-slot="reserves"]') as HTMLElement).getAllByRole('listitem');
    expect(reserves.map((r) => r.textContent)).toEqual([
      'Séjour — PortePoignée intérieure casséeAbîmé',
      'Cuisine — ÉvierJoint noirciUsé',
      'Cuisine — HotteManquant',
    ]);
    expect(within(reserves[0]).getByRole('img')).toHaveAttribute('src', 'https://x/1p');
    // TCK-3435 (P289.08) — la vignette perdue laisse place à l'original.
    fireEvent.error(within(reserves[0]).getByRole('img'));
    expect(within(reserves[0]).getByRole('img')).toHaveAttribute('src', 'https://x/1');
    // La photo de la PIÈCE (sans élément) n'illustre pas une réserve.
    expect(within(reserves[1]).queryByRole('img')).not.toBeInTheDocument();
  });

  it('« Terminer et envoyer le PDF » attend les deux signatures et dit ce qui manque (TCK-2914 AC1)', async () => {
    const user = userEvent.setup();
    const { unmount } = ouvrir();
    const terminer = screen.getByRole('button', { name: 'Terminer et envoyer le PDF' });
    expect(terminer).toBeDisabled();
    expect(screen.getByText('Il manque la signature d’Aminata et la signature de l’agence')).toBeInTheDocument();
    // Rien n'est encore parti : aucune ligne d'envoi tant que les deux n'ont pas signé.
    expect(document.querySelector('[data-slot="envoi-du-pdf"]')).toBeNull();
    unmount();

    ouvrir(etatDesLieux({ status: 'signed', tenant_signed: true, owner_signed: true, signed_at: '2026-11-13T11:00:00Z', can_sign_as: [] }));
    await user.click(screen.getByRole('button', { name: 'Terminer et envoyer le PDF' }));
    expect(routeur.replace).toHaveBeenCalledWith('/app/inventories/19');
  });

  it('le code parti, il manque « le code d’Aminata »', async () => {
    const user = userEvent.setup();
    ouvrir(etatDesLieux({ owner_signed: true }));
    expect(screen.getByText('Il manque la signature d’Aminata')).toBeInTheDocument();
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    expect(screen.getByText('Il manque le code d’Aminata')).toBeInTheDocument();
  });

  it('l’élision : « d’Aminata », « d’Émile », mais « de Yacine » et « de Moussa »', () => {
    expect(['Aminata', 'Émile', 'Ousmane', 'Yacine', 'Moussa', 'Habib'].map(elide)).toEqual([true, true, true, false, false, false]);
  });

  it('« Tout relire » : le parcours sur un brouillon, les pièces de la fiche une fois figé', () => {
    const { unmount } = ouvrir(etatDesLieux({ status: 'draft' }));
    expect(screen.getByRole('link', { name: 'Tout relire' })).toHaveAttribute('href', '/app/inventories/19?piece=1');
    unmount();
    ouvrir();
    expect(screen.getByRole('link', { name: 'Tout relire' })).toHaveAttribute('href', '/app/inventories/19#pieces');
  });

  it('sans `tenant_onsite`, le locataire signe depuis son compte : aucun code ne s’offre', () => {
    ouvrir(etatDesLieux({ can_sign_as: ['landlord'] }));
    expect(blocDuLocataire()).toHaveTextContent('Signe depuis son compte.');
    expect(screen.queryByRole('button', { name: 'Lui envoyer un code par SMS' })).not.toBeInTheDocument();
  });

  it('l’état général se modifie sur un brouillon, et se lit une fois figé', async () => {
    const user = userEvent.setup();
    const { unmount } = ouvrir(etatDesLieux({ status: 'draft' }));
    await user.click(screen.getByRole('radio', { name: 'Correct' }));
    expect(patch.mutateAsync).toHaveBeenCalledWith({ general_condition: 'fair' });
    unmount();

    ouvrir();
    expect(screen.getByRole('radio', { name: 'Correct' })).toHaveAttribute('aria-disabled', 'true');
  });
});

// TCK-4001 (P347.04) — « Bon » est le défaut du parcours (TCK-2647) : une pièce abîmée le garde si personne n'y revient.
describe('TCK-4001 — un état « Bon » ou « Excellent » démenti par un élément', () => {
  const avertissement = () => document.querySelector<HTMLElement>('[data-slot="etats-a-verifier"]');
  const brouillon = (overrides: Partial<Inventory> = {}) => etatDesLieux({ status: 'draft', ...overrides });
  const salon = (condition: InventoryRoom['condition'], state: 'bon' | 'usé' | 'endommagé' | 'manquant') => ({ ...piece('Salon', [{ label: 'Murs', state, notes: null }]), condition });

  it.each([false, true])('nomme chaque pièce, qui mène à elle dans le parcours, et l’état général (bureau : %s)', async (bureau) => {
    etat.bureau = bureau;
    const user = userEvent.setup();
    ouvrir(brouillon({ rooms: [piece('Entrée', [{ label: 'Sol', state: 'bon', notes: null }]), ...etatDesLieux().rooms] }));
    const bloc = avertissement()!;
    expect(within(bloc).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Séjour : état « Bon », 1 élément abîmé ou manquant', '/app/inventories/19?piece=2'],
      ['Cuisine : état « Bon », 1 élément abîmé ou manquant', '/app/inventories/19?piece=3'],
    ]);
    await user.click(within(bloc).getByRole('button', { name: 'État général « Bon », 2 éléments abîmés ou manquants dans le logement' }));
    expect(screen.getByRole('radio', { name: 'Bon' })).toHaveFocus();
    // Lire l'avertissement n'écrit rien, et ne retient pas la signature.
    expect(patch.mutateAsync).not.toHaveBeenCalled();
    expect(journal).toEqual([]);
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    expect(journal).toEqual(['POST submit', 'POST onsite-code']);
  });

  it.each([
    ['good', 'endommagé', true],
    ['good', 'manquant', true],
    ['excellent', 'manquant', true],
    ['good', 'usé', false],
    ['fair', 'endommagé', false],
    ['poor', 'manquant', false],
  ] as const)('pièce « %s », élément « %s » : averti %s', (condition, state, averti) => {
    ouvrir(brouillon({ general_condition: 'fair', rooms: [salon(condition, state)] }));
    expect(avertissement() !== null).toBe(averti);
  });

  it('l’état général changé, sa ligne disparaît ; refusé par l’API, elle revient', async () => {
    const user = userEvent.setup();
    ouvrir(brouillon({ rooms: [salon('fair', 'endommagé')] }));
    expect(avertissement()).not.toBeNull();
    patch.mutateAsync.mockRejectedValueOnce(new ApiError(500, {}));
    await user.click(screen.getByRole('radio', { name: 'Correct' }));
    await waitFor(() => expect(avertissement()).not.toBeNull());
    await user.click(screen.getByRole('radio', { name: 'Correct' }));
    await waitFor(() => expect(avertissement()).toBeNull());
  });

  it('figé ou signé, aucun avertissement', () => {
    const { unmount } = ouvrir();
    expect(avertissement()).toBeNull();
    unmount();
    ouvrir(etatDesLieux({ status: 'signed', tenant_signed: true, owner_signed: true, can_sign_as: [] }));
    expect(avertissement()).toBeNull();
  });
});

// ─── TCK-2914 ────────────────────────────────────────────────────────────────────────────────
describe('TCK-2914 — le bailleur signe lui-même, par un code reçu par SMS', () => {
  const avecCode = (o: Partial<Inventory> = {}) => etatDesLieux({ can_sign_as: ['tenant_onsite', 'landlord', 'landlord_onsite'], ...o });

  it('AC1 — à 390 et à 1440, le bouton final s’intitule « Terminer et envoyer le PDF »', () => {
    for (const bureau of [false, true]) {
      etat.bureau = bureau;
      const { unmount } = ouvrir();
      expect(screen.getByRole('button', { name: 'Terminer et envoyer le PDF' })).toBeInTheDocument();
      unmount();
    }
  });

  it('AC2 — « Lui envoyer un code par SMS » part avec `party=landlord`, ouvre les six cases ; le bon code signe POUR le bailleur', async () => {
    const user = userEvent.setup();
    ouvrir(avecCode());
    expect(blocDeLAgence()).toHaveTextContent('Mandat de gestion de Mouhamed Sène');
    await user.click(within(blocDeLAgence()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));

    await waitFor(() => expect(envoyer.mutateAsync).toHaveBeenCalledWith({ party: 'landlord' }));
    const bloc = screen.getByRole('heading', { name: 'Bailleur · Mouhamed Sène' }).closest('section') as HTMLElement;
    expect(bloc).toHaveTextContent('Code reçu par Mouhamed Sène au +221 77 ••• 18 90');
    expect(within(bloc).getByText('Code attendu')).toBeInTheDocument();
    expect(bloc).toHaveTextContent(/Rien reçu \?\s*Renvoyer le code/);

    await tracer(user, bloc);
    await user.type(within(bloc).getByRole('textbox'), '654321');
    await waitFor(() => expect(signer.mutateAsync).toHaveBeenCalledWith({ role: 'landlord', signature: TRACE, code: '654321' }));
    // Le locataire n'a rien reçu : son propre code n'est pas parti.
    expect(envoyer.mutateAsync).toHaveBeenCalledTimes(1);
  });

  it('les cases du locataire et du bailleur coexistent sans partager d’identifiant', async () => {
    const user = userEvent.setup();
    ouvrir(avecCode());
    await user.click(within(blocDuLocataire()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    await user.click(within(blocDeLAgence()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    const ids = (await screen.findAllByRole('textbox')).map((c) => c.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  it('« Signer au titre du mandat » ramène à la carte de l’agence', async () => {
    const user = userEvent.setup();
    ouvrir(avecCode());
    await user.click(within(blocDeLAgence()).getByRole('button', { name: 'Lui envoyer un code par SMS' }));
    await user.click(await screen.findByRole('button', { name: 'Signer au titre du mandat' }));
    expect(blocDeLAgence()).toHaveTextContent('Mandat de gestion de Mouhamed Sène');
  });

  it('AC3 — sans `landlord_onsite` (bailleur sans numéro vérifié : l’API ne l’offre pas), le lien n’est pas rendu', () => {
    ouvrir(etatDesLieux({ can_sign_as: ['tenant_onsite', 'landlord'] }));
    expect(within(blocDeLAgence()).queryByRole('button', { name: 'Lui envoyer un code par SMS' })).not.toBeInTheDocument();
  });

  it('`landlord_onsite` sans `landlord` : la carte est d’emblée celle du bailleur, rien ne part avant le geste', () => {
    ouvrir(etatDesLieux({ can_sign_as: ['tenant_onsite', 'landlord_onsite'] }));
    const bloc = screen.getByRole('heading', { name: 'Bailleur · Mouhamed Sène' }).closest('section') as HTMLElement;
    expect(within(bloc).getByRole('button', { name: 'Lui envoyer un code par SMS' })).toBeInTheDocument();
    expect(within(bloc).queryByRole('button', { name: 'Signer au titre du mandat' })).not.toBeInTheDocument();
    expect(envoyer.mutateAsync).not.toHaveBeenCalled();
  });

  it('signée sur place par code, la carte est celle DU bailleur, pas « pour son compte »', () => {
    ouvrir(
      etatDesLieux({
        owner_signed: true,
        owner_signed_at: '2026-11-13T10:50:00Z',
        owner_signature_method: 'onsite_otp',
        owner_signed_by: { id: 9, full_name: 'Mouhamed Sène' },
        sign_on_behalf_of: null,
      }),
    );
    const bloc = screen.getByRole('heading', { name: 'Bailleur · Mouhamed Sène' }).closest('section') as HTMLElement;
    expect(bloc).toHaveTextContent(/Signé sur place à .*, avec le code reçu par SMS/);
    expect(bloc).not.toHaveTextContent('Mandat de gestion');
  });
});

describe('TCK-2914 — AC4 : signé, l’écran nomme les destinataires du PDF', () => {
  const signe = (o: Partial<Inventory> = {}) =>
    etatDesLieux({ status: 'signed', tenant_signed: true, owner_signed: true, signed_at: '2026-11-13T11:00:00Z', can_sign_as: [], ...o });

  it('l’envoi fait : les comptes avisés par l’API (`pdf_sent_to`), au téléphone et au bureau', () => {
    for (const bureau of [false, true]) {
      etat.bureau = bureau;
      const { unmount } = ouvrir(
        signe({ pdf_sent_at: '2026-11-13T11:00:05Z', pdf_sent_to: [{ id: 4, full_name: 'Aminata Diop' }, { id: 9, full_name: 'Mouhamed Sène' }] }),
      );
      expect(screen.getByText('Le PDF part à Aminata Diop et à Mouhamed Sène.')).toBeInTheDocument();
      unmount();
    }
  });

  it('l’envoi pas encore fait (la tâche suit la signature) : les deux parties nommées par la fiche', () => {
    ouvrir(signe({ pdf_sent_at: null }));
    expect(screen.getByText('Le PDF part à Aminata Diop et à Mouhamed Sène.')).toBeInTheDocument();
  });

  it('un seul compte avisé : un seul nom ; aucun : le PDF se télécharge depuis la fiche', () => {
    const { unmount } = ouvrir(signe({ pdf_sent_at: '2026-11-13T11:00:05Z', pdf_sent_to: [{ id: 9, full_name: 'Mouhamed Sène' }] }));
    expect(screen.getByText('Le PDF part à Mouhamed Sène.')).toBeInTheDocument();
    unmount();
    ouvrir(signe({ pdf_sent_at: '2026-11-13T11:00:05Z', pdf_sent_to: [] }));
    expect(screen.getByText(/le PDF se télécharge depuis la fiche/)).toBeInTheDocument();
  });
});
