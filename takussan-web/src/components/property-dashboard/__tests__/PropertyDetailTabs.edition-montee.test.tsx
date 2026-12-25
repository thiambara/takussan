/**
 * TCK-3799 (P331.03, ADR-0154 § 1) — une fois ouverte, la section « Édition » reste montée et cachée : corriger le titre,
 * passer aux médias ou à un autre onglet, revenir, et la correction est là. Vrai formulaire, vrais contacts sur place.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FournisseurDEnTete } from '@/components/layout/en-tete-de-la-coque';
import { REQUETE_DE_LA_BARRE } from '@/components/layout/plein-ecran';
import { doublerLApi } from '@/test/api-simulee';
import { enveloppeDeTest } from '@/test/rendu';
import type { PropertyDetail } from '@/types/property';
import { PropertyDetailTabs } from '../PropertyDetailTabs';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/app/actions/dashboard-properties', () => ({ updatePropertyAction: vi.fn(), setPropertyTagsAction: vi.fn() }));
vi.mock('@/app/actions/property-contacts', () => ({ replacePropertyContactsAction: vi.fn() }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: vi.fn() }) }));
vi.mock('@/components/property-form/useReferentielGeo', () => import('@/test/doublure-referentiel-geo'));
vi.mock('@/components/map/LocationPickerMapLoader', () => ({ LocationPickerMapLoader: () => null }));
vi.mock('@/components/layout/RelireAuRefus', () => ({ RelireAuRefus: () => null }));
vi.mock('@/components/property-dashboard/PropertyMediaPanel', () => ({ PropertyMediaPanel: () => <p>panneau des médias</p> }));
vi.mock('@/components/property-dashboard/PropertyOverviewPanel', () => ({ PropertyOverviewPanel: () => <p>aperçu du bien</p> }));
vi.mock('@/components/property-dashboard/PropertyCollaboratorsPanel', () => ({ PropertyCollaboratorsPanel: () => null }));
vi.mock('@/components/property-dashboard/fiche/OngletDocuments', () => ({ OngletDocuments: () => <p>documents du bien</p>, useDocumentsDuBien: () => ({ total: null }) }));
vi.mock('@/lib/queries/maintenance', () => ({ useMaintenanceHistoryForProperty: () => ({ data: undefined }) }));

const api = doublerLApi();
let telephone = false;

const bien = {
  id: 7,
  title: 'Villa Almadies',
  type: 'house',
  contract_type: 'sale',
  price: 85_000_000,
  currency: 'XOF',
  location: { city: 'Dakar' },
  tags: [],
  photos: [],
  price_history: [],
  occupancy: { state: 'not_rental' },
  abilities: { update: true },
} as unknown as PropertyDetail;

const monter = () => {
  const { Enveloppe } = enveloppeDeTest({});
  render(
    <FournisseurDEnTete>
      <PropertyDetailTabs property={bien} tags={[]} />
    </FournisseurDEnTete>,
    { wrapper: Enveloppe },
  );
};
const section = (nom: RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name: nom, pressed: false })));
const onglet = (nom: RegExp) => act(async () => void fireEvent.click(screen.getByRole('tab', { name: nom })));
const titre = () => screen.queryByRole('textbox', { name: /^titre/i });
const corrigerLeTitre = async () => {
  await section(/^édition$/i);
  fireEvent.change(await screen.findByRole('textbox', { name: /^titre/i }), { target: { value: 'Villa des Almadies' } });
};
const fermerLaPage = () => {
  const evenement = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(evenement);
  return evenement.defaultPrevented;
};

beforeEach(() => {
  telephone = false;
  api.sur('GET', '/api/properties/7/contacts', { data: [] }).sur('GET', '/api/me/profiles', { data: [] });
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    matches: telephone && query === REQUETE_DE_LA_BARRE,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }) as MediaQueryList);
});
afterEach(() => vi.restoreAllMocks());

describe('la section « Édition » garde la saisie', () => {
  it.each([
    ['« Médias »', () => section(/médias/i), /panneau des médias/],
    ['« Aperçu »', () => section(/aperçu/i), /aperçu du bien/],
    ['l’onglet « Documents »', () => onglet(/documents/i), /documents du bien/],
  ])('titre corrigé, puis %s, puis retour : la correction est là', async (_nom, partir, ailleurs) => {
    monter();
    await corrigerLeTitre();
    await partir();
    expect(await screen.findByText(ailleurs)).toBeVisible();
    // Caché, et toujours modifié : fermer la page prévient encore.
    expect(titre()).toBeNull();
    expect(screen.queryByRole('button', { name: /enregistrer les modifications/i })).toBeNull();
    expect(fermerLaPage()).toBe(true);

    if (screen.getByRole('tab', { name: /documents/i }).getAttribute('aria-selected') === 'true') await onglet(/annonce/i);
    await section(/^édition$/i);
    expect(titre()).toHaveValue('Villa des Almadies');
  });

  it('les contacts sur place saisis restent aussi', async () => {
    monter();
    await section(/^édition$/i);
    const contacts = await screen.findByTestId('contacts-du-bien');
    fireEvent.click(contacts.querySelector('button')!);
    const nom = await waitFor(() => {
      const champ = contacts.querySelector('input');
      expect(champ).not.toBeNull();
      return champ!;
    });
    fireEvent.change(nom, { target: { value: 'Gardien Moussa' } });
    await section(/médias/i);
    await section(/^édition$/i);
    expect(screen.getByDisplayValue('Gardien Moussa')).toBeVisible();
  });

  it('elle ne se monte pas avant sa première ouverture', async () => {
    monter();
    await screen.findByText('aperçu du bien');
    await api.auRepos();
    expect(document.querySelector('form')).toBeNull();
    expect(api.appels('/api/properties/7/contacts')).toHaveLength(0);
  });

  it('au téléphone : formulaire modifié et caché, la barre est celle du bien, pas « Enregistrer »', async () => {
    telephone = true;
    monter();
    const barre = () => document.querySelector('[data-slot="barre-d-action"]');
    await corrigerLeTitre();
    expect(barre()).toHaveTextContent(/enregistrer les modifications/i);

    await section(/médias/i);
    expect(screen.getByTestId('barre-du-bien')).toHaveTextContent(/modifier l’annonce|modifier l'annonce/i);
    expect(document.querySelectorAll('[data-slot="barre-d-action"]')).toHaveLength(1);

    await section(/^édition$/i);
    expect(barre()).toHaveTextContent(/enregistrer les modifications/i);
  });
});
