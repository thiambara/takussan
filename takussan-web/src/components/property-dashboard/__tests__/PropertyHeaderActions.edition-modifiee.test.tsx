/**
 * TCK-3801 (P331.05, ADR-0154 § 3) — l'en-tête et le formulaire d'un bien, rendus ensemble : « Publier » propose
 * d'enregistrer d'abord, un enregistrement refusé arrête le geste et montre les erreurs ; « Dupliquer » demande.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { duplicatePropertyAction, updatePropertyAction } from '@/app/actions/dashboard-properties';
import { changePropertyStatusAction, publishPropertyAction } from '@/app/actions/publish-property';
import { doublerLApi } from '@/test/api-simulee';
import { TOUS_LES_GESTES_DU_BIEN } from '@/test/gestes-du-bien';
import { enveloppeDeTest } from '@/test/rendu';
import type { PropertyDetail } from '@/types/property';
import { PropertyDetailTabs } from '../PropertyDetailTabs';
import { PropertyHeaderActions } from '../PropertyHeaderActions';

const m = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), toast: { add: vi.fn() } }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: m.push, back: vi.fn(), replace: vi.fn(), refresh: m.refresh }),
}));
vi.mock('@/app/actions/dashboard-properties', () => ({
  updatePropertyAction: vi.fn(),
  setPropertyTagsAction: vi.fn(),
  duplicatePropertyAction: vi.fn(),
  deletePropertyAction: vi.fn(),
  updatePropertyVisibilityAction: vi.fn(),
}));
vi.mock('@/app/actions/publish-property', () => ({ publishPropertyAction: vi.fn(), changePropertyStatusAction: vi.fn() }));
vi.mock('@/app/actions/property-contacts', () => ({ replacePropertyContactsAction: vi.fn() }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => m.toast }));
vi.mock('@/components/boost/BoostButton', () => ({ BoostButton: () => null }));
vi.mock('@/components/documents/AddDocumentButton', () => ({ AddDocumentButton: () => null }));
vi.mock('@/components/property-form/useReferentielGeo', () => import('@/test/doublure-referentiel-geo'));
vi.mock('@/components/map/LocationPickerMapLoader', () => ({ LocationPickerMapLoader: () => null }));
vi.mock('@/components/layout/RelireAuRefus', () => ({ RelireAuRefus: () => null }));
vi.mock('@/components/property-dashboard/PropertyMediaPanel', () => ({ PropertyMediaPanel: () => null }));
vi.mock('@/components/property-dashboard/PropertyOverviewPanel', () => ({ PropertyOverviewPanel: () => <p>aperçu du bien</p> }));
vi.mock('@/components/property-dashboard/PropertyCollaboratorsPanel', () => ({ PropertyCollaboratorsPanel: () => null }));
vi.mock('@/components/property-dashboard/fiche/BarreDuBien', () => ({ BarreDuBien: () => null }));
vi.mock('@/components/property-dashboard/fiche/OngletDocuments', () => ({ OngletDocuments: () => null, useDocumentsDuBien: () => ({ total: null }) }));
vi.mock('@/lib/queries/maintenance', () => ({ useMaintenanceHistoryForProperty: () => ({ data: undefined }) }));

const api = doublerLApi();

const bien = {
  id: 47,
  title: 'Studio à Ouakam',
  type: 'house',
  contract_type: 'sale',
  price: 85_000_000,
  currency: 'XOF',
  status: 'draft',
  visibility: 'private',
  location: { city: 'Dakar' },
  tags: [],
  photos: [],
  price_history: [],
  abilities: TOUS_LES_GESTES_DU_BIEN,
} as unknown as PropertyDetail;

const monter = async () => {
  const { Enveloppe } = enveloppeDeTest({});
  render(
    <>
      <PropertyHeaderActions property={bien} />
      <PropertyDetailTabs property={bien} tags={[]} />
    </>,
    { wrapper: Enveloppe },
  );
  const user = userEvent.setup();
  await user.click(screen.getByText('Édition', { selector: 'button' }));
  await screen.findByLabelText(/^titre/i, { selector: '[name="title"]' });
  return user;
};
// Par texte et par libellé, pas par rôle : sur ce formulaire entier, une requête par rôle coûte près d'une seconde sous charge.
const titre = () => screen.getByLabelText(/^titre/i, { selector: '[name="title"]' });
const bouton = async (nom: string) => (await screen.findByText(nom, { selector: 'button' }));
const corriger = (valeur = 'Studio rénové à Ouakam') => fireEvent.change(titre(), { target: { value: valeur } });
const choisir = async (user: ReturnType<typeof userEvent.setup>, geste: string) => {
  // Le « ⋯ » est inactif tant qu'un geste du bien est en vol.
  await waitFor(() => expect(screen.getByLabelText('Plus d’actions')).not.toHaveAttribute('aria-disabled', 'true'));
  await user.click(screen.getByLabelText('Plus d’actions'));
  await user.click(await screen.findByText(geste, { selector: '[role="menuitem"]' }));
};
const dialogue = () => document.querySelector('[role="dialog"]');
const auCalme = () => act(async () => void (await new Promise((r) => setTimeout(r, 50))));

let ordre: string[] = [];
beforeEach(() => {
  vi.clearAllMocks();
  ordre = [];
  api.parDefaut({ data: [] });
  vi.mocked(updatePropertyAction).mockImplementation(async () => {
    ordre.push('enregistre');
    return { ok: true, data: { id: 47, status: 'draft' } } as never;
  });
  vi.mocked(publishPropertyAction).mockImplementation(async () => {
    ordre.push('publie');
    return { ok: true, data: { status: 'available' } } as never;
  });
  vi.mocked(duplicatePropertyAction).mockResolvedValue({ ok: true, data: { id: 48 } } as never);
});

describe('« Publier » avec une correction non enregistrée', () => {
  it('« Enregistrer et publier » : l’enregistrement précède la publication, sans renvoyer à la liste', async () => {
    const user = await monter();
    corriger();
    await choisir(user, 'Publier');
    expect(ordre).toEqual([]);

    await user.click(await bouton('Enregistrer et publier'));
    await waitFor(() => expect(ordre).toEqual(['enregistre', 'publie']));
    expect(vi.mocked(updatePropertyAction).mock.calls[0]![1]).toMatchObject({ title: 'Studio rénové à Ouakam' });
    expect(m.push).not.toHaveBeenCalled();
    await waitFor(() => expect(dialogue()).toBeNull());

    // Enregistré : le geste suivant ne demande plus rien.
    await choisir(user, 'Publier');
    await waitFor(() => expect(ordre).toEqual(['enregistre', 'publie', 'publie']));
  });

  it('« Publier sans la correction » : la publication part seule, la correction reste à l’écran', async () => {
    const user = await monter();
    corriger();
    await choisir(user, 'Publier');
    await user.click(await bouton('Publier sans la correction'));
    await waitFor(() => expect(ordre).toEqual(['publie']));
    expect(titre()).toHaveValue('Studio rénové à Ouakam');
  });

  it('enregistrement refusé par l’API : aucune publication, et l’erreur se lit, même depuis l’aperçu', async () => {
    vi.mocked(updatePropertyAction).mockResolvedValue({ ok: false, status: 422, message: 'Refus', errors: { title: ['Ce titre est déjà pris.'] } } as never);
    const user = await monter();
    corriger();
    await user.click(screen.getByText('Aperçu', { selector: 'button' }));
    await choisir(user, 'Publier');
    await user.click(await bouton('Enregistrer et publier'));

    expect(await screen.findByText('Ce titre est déjà pris.')).toBeVisible();
    await auCalme();
    expect(publishPropertyAction).not.toHaveBeenCalled();
    expect(dialogue()).toBeNull();
    expect(titre()).toHaveValue('Studio rénové à Ouakam');
  });

  it('saisie que le formulaire refuse lui-même : rien ne part', async () => {
    const user = await monter();
    corriger('');
    await choisir(user, 'Publier');
    await user.click(await bouton('Enregistrer et publier'));
    await waitFor(() => expect(titre()).toHaveAttribute('aria-invalid', 'true'));
    await auCalme();
    expect(ordre).toEqual([]);
  });

  it('Échap : ni enregistrement, ni publication', async () => {
    const user = await monter();
    corriger();
    await choisir(user, 'Publier');
    await waitFor(() => expect(dialogue()).not.toBeNull());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(dialogue()).toBeNull());
    await auCalme();
    expect(ordre).toEqual([]);
  });

  it('sans modification, aucun dialogue', async () => {
    const user = await monter();
    await choisir(user, 'Publier');
    await waitFor(() => expect(ordre).toEqual(['publie']));
    expect(dialogue()).toBeNull();
  });
});

describe('« Dupliquer » avec une correction non enregistrée', () => {
  it('« Rester » : rien ne part, la correction reste', async () => {
    const user = await monter();
    corriger();
    await choisir(user, 'Dupliquer');
    await user.click(await bouton('Rester'));
    await waitFor(() => expect(dialogue()).toBeNull());
    await auCalme();
    expect(duplicatePropertyAction).not.toHaveBeenCalled();
    expect(updatePropertyAction).not.toHaveBeenCalled();
    expect(titre()).toHaveValue('Studio rénové à Ouakam');
  });

  it('« Dupliquer sans la correction » : la copie part et s’ouvre', async () => {
    const user = await monter();
    corriger();
    await choisir(user, 'Dupliquer');
    await user.click(await bouton('Dupliquer sans la correction'));
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/app/properties/48'));
    expect(updatePropertyAction).not.toHaveBeenCalled();
  });
});

it('un changement de statut ne demande rien et ne touche pas la correction', async () => {
  vi.mocked(changePropertyStatusAction).mockResolvedValue({ ok: true, data: { status: 'available' } } as never);
  const user = await monter();
  corriger();
  await choisir(user, 'Disponible');
  await waitFor(() => expect(changePropertyStatusAction).toHaveBeenCalledOnce());
  expect(dialogue()).toBeNull();
  expect(titre()).toHaveValue('Studio rénové à Ouakam');
});
