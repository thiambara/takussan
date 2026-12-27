/**
 * TCK-3678 (P316.03) — le recensement des écrans qui passent par `useFinDEnvoi` : pour chacun, l'écran quitté pendant
 * l'envoi ne navigue pas et l'avis porte le lien ; l'écran encore là navigue comme avant, sans avis.
 *
 * Vrais écrans, vrai compte, vraies lectures (`doublerLApi`). Seules les actions serveur, le brouillon et la réduction
 * des photos sont doublés : aucun ne tourne sous jsdom.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider, Toaster } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

const routeur = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => routeur, usePathname: () => '/app', useSearchParams: () => new URLSearchParams() }));

const actions = vi.hoisted(() => ({ client: vi.fn(), bien: vi.fn(), publier: vi.fn() }));
vi.mock('@/app/actions/dashboard-customers', () => ({ createCustomerAction: () => actions.client(), updateCustomerAction: vi.fn() }));
vi.mock('@/app/actions/dashboard-properties', () => ({
  createPropertyAction: () => actions.bien(),
  setPropertyTagsAction: vi.fn(),
  uploadPropertyPhotosAction: vi.fn(),
}));
vi.mock('@/app/actions/publish-property', () => ({ publishPropertyAction: () => actions.publier() }));
vi.mock('@/app/actions/property-contacts', () => ({ replacePropertyContactsAction: vi.fn() }));

const brouillon = vi.hoisted(() => ({ lu: null as { step: number; data: Record<string, unknown> } | null, effacer: vi.fn(async () => true) }));
vi.mock('@/hooks/useWizardDraft', async () => {
  const sans = (await import('@/test/doublure-sans-brouillon')).useWizardDraft();
  const etat = { ...sans, clear: brouillon.effacer };
  return { useWizardDraft: () => Object.assign(etat, { draft: brouillon.lu }) };
});
// La réduction passe par un canvas, que jsdom n'a pas.
vi.mock('@/lib/reduire-photo', () => ({ reduirePhotos: async (fichiers: File[]) => fichiers }));
vi.mock('@/components/map/LocationPickerMapLoader', () => ({ LocationPickerMapLoader: () => null }));

import { PanneauDuBailRepris } from '@/components/bookings/feuilles/PanneauDuBailRepris';
import { CreationDuClient } from '@/components/customer-form/creation/CreationDuClient';
import { CustomerForm } from '@/components/customer-form/CustomerForm';
import { Demarrer } from '@/components/inventory/terrain/Demarrer';
import { CreateLeaseForm } from '@/components/leases/CreateLeaseForm';
import { SignalementDuLocataire } from '@/components/maintenance/acteurs/SignalementDuLocataire';
import { MaintenanceForm } from '@/components/maintenance/MaintenanceForm';
import { PropertyWizard } from '@/components/property-form/PropertyWizard';
import type { Booking } from '@/types/booking';

const AVIS = 'C’est enregistré';
const COMPTE = {
  utilisateur: { id: 1, roles: ['agent'], agency_id: 1, first_name: 'Awa', last_name: 'Diop', phone: '+221771234567', phone_verified_at: '2026-10-01T00:00:00Z', phone_whatsapp: true },
};
const RESERVATION = {
  id: 7, kind: 'application', status: 'confirmed', reference_number: 'CAN-7', property_id: 2, customer_id: 21, currency: 'XOF',
  start_date: '2099-01-01', end_date: '2099-12-31', total_amount: 250_000, term_months: 12,
  property: { id: 2, title: 'Villa Almadies', slug: 'villa', price: 250_000, currency: 'XOF', contract_type: 'rent' },
  customer: { id: 21, user_id: null, first_name: 'Awa', last_name: 'Diop' },
};
const REGLAGES = {
  property_id: 2, type: 'residential_rent', currency: 'XOF', property_price: null, monthly_rent: { value: 250_000, source: 'property' },
  sale_price: null, monthly_charges: null, deposit_months: null, deposit_amount: null, advance_months: null, agency_fee_months: null,
  payment_day: { value: 1, source: 'platform' }, late_fee_percent: { value: 5, source: 'agency' }, late_fee_grace_days: { value: 5, source: 'agency' },
  early_termination_penalty_months: { value: 3, source: 'platform' }, notice_period_days: { value: 30, source: 'platform' },
  rent_review_max_pct: { value: 10, source: 'platform' }, open_applications: [], agency_commission_rate: null,
};
const ANNONCE = { title: 'Studio meublé lumineux à Mermoz', type: 'studio', contract_type: 'rent', price: 250_000, currency: 'XOF', city: 'Dakar', quarter: 'Mermoz', furnished: true, tag_ids: [] };

const api = doublerLApi();
api.parDefaut({ data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 100 } });
api.sur('GET', '/api/leases', { data: [{ id: 5, status: 'active', property: { id: 44, title: 'Garage' } }], meta: { total: 1, current_page: 1, last_page: 1, per_page: 100 } });
api.sur('GET', '/api/leases/defaults', { data: REGLAGES });
api.sur('GET', '/api/leases/208', { data: { id: 208, reference_number: 'BL-208', status: 'active', property_id: 31, deposit_amount: '0.00', property: { id: 31, title: 'F3', type: 'apartment', bedrooms: 2 }, tenant: null } });
api.sur('GET', '/api/inventory-templates', { data: { key: 'f3', property_type: 'apartment', rooms: [{ key: 'sejour', name: 'Séjour', elements: [{ key: 'sol', label: 'Sol' }] }] } });
api.sur('GET', '/api/me/capabilities', { data: { capabilities: [] } });
api.sur('GET', '/api/bookings/7', { data: RESERVATION });

/** L'envoi en vol : la réponse attend `repondre()`. */
let enVol: { readonly parti: () => boolean; readonly repondre: () => void };
const retenir = (reponse: object) => {
  let parti = false;
  let lacher: (r: object) => void = () => {};
  const promesse = new Promise<object>((resoudre) => (lacher = resoudre));
  enVol = { parti: () => parti, repondre: () => lacher(reponse) };
  return () => {
    parti = true;
    return promesse;
  };
};
const ecrire = (libelle: RegExp | string, valeur: string) => fireEvent.change(screen.getByLabelText(libelle), { target: { value: valeur } });
const cliquer = async (nom: RegExp | string) => {
  fireEvent.click((await screen.findAllByRole('button', { name: nom })).at(-1)!);
};

interface Cas {
  readonly nom: string;
  readonly ecran: ReactNode;
  readonly destination: string;
  /** Pose la réponse retenue. */
  readonly preparer: () => void;
  readonly envoyer: () => Promise<void> | void;
  readonly relecture?: boolean;
}

const identite = () => {
  ecrire(/Prénom/, 'Astou');
  ecrire(/^Nom/, 'Mbengue');
  ecrire('Téléphone', '77 305 44 91');
};

const CAS: readonly Cas[] = [
  {
    nom: 'CustomerForm',
    ecran: <CustomerForm mode="create" />,
    destination: '/app/customers/9',
    preparer: () => actions.client.mockImplementation(retenir({ ok: true, data: { id: 9 } })),
    envoyer: () => { identite(); return cliquer('Créer le client'); },
    relecture: true,
  },
  {
    nom: 'CreationDuClient',
    ecran: <CreationDuClient open onClose={() => undefined} />,
    destination: '/app/customers/9',
    preparer: () => actions.client.mockImplementation(retenir({ ok: true, data: { id: 9 } })),
    envoyer: async () => { identite(); await cliquer('Continuer'); await cliquer(/^Créer la fiche/); },
    relecture: true,
  },
  {
    nom: 'MaintenanceForm, photo en cours d’envoi',
    ecran: <MaintenanceForm propertyId={3} />,
    destination: '/app/maintenance/42',
    preparer: () => {
      api.sur('POST', '/api/maintenance-requests', { data: { id: 42 } }, 201);
      api.sur('POST', '/api/maintenance-requests/42/photos', retenir({ data: {} }));
    },
    envoyer: () => {
      ecrire(/Titre/, 'Fuite');
      ecrire(/Description/, 'Sous l’évier');
      fireEvent.change(screen.getByLabelText('Photos (optionnel)'), { target: { files: [new File(['x'], 'fuite.jpg', { type: 'image/jpeg' })] } });
      return cliquer('Signaler le problème');
    },
  },
  {
    nom: 'SignalementDuLocataire',
    ecran: <SignalementDuLocataire />,
    destination: '/app/maintenance/91/envoyee',
    preparer: () => { api.sur('POST', '/api/maintenance-requests', retenir({ data: { id: 91 } }), 201); },
    envoyer: async () => {
      fireEvent.click(await screen.findByRole('radio', { name: 'Eau' }));
      await cliquer(/^Envoyer/);
    },
  },
  {
    nom: 'CreateLeaseForm',
    ecran: <CreateLeaseForm bookingId={7} />,
    destination: '/app/leases/77',
    preparer: () => { api.sur('POST', '/api/leases', retenir({ data: { id: 77 } }), 201); },
    envoyer: async () => { fireEvent.change(await screen.findByLabelText(/^Commission/), { target: { value: '0' } }); await cliquer('Créer le brouillon'); },
  },
  {
    nom: 'Demarrer',
    ecran: <Demarrer leaseId={208} typeDemande="move_in" />,
    destination: '/app/inventories/501',
    preparer: () => { api.sur('POST', '/api/inventories', retenir({ data: { id: 501 } }), 201); },
    envoyer: async () => { await screen.findAllByText('Séjour'); await cliquer(/^Commencer/); },
  },
  {
    nom: 'PanneauDuBailRepris',
    ecran: <PanneauDuBailRepris booking={RESERVATION as unknown as Booking} nom="Awa Diop" prenom="Awa" bien={null} onOpenChange={() => undefined} />,
    destination: '/app/leases/78',
    preparer: () => { api.sur('POST', '/api/leases', retenir({ data: { id: 78 } }), 201); },
    envoyer: async () => { await screen.findByLabelText(/^Charges/); await cliquer(/^Créer/); },
  },
  {
    nom: 'PropertyWizard, espace particulier',
    ecran: <PropertyWizard espaceParticulier />,
    destination: '/app/properties/42/en-ligne',
    preparer: () => {
      brouillon.lu = { step: 5, data: ANNONCE };
      actions.bien.mockResolvedValue({ ok: true, data: { id: 42 } });
      actions.publier.mockImplementation(retenir({ ok: true, data: { id: 42, status: 'available' } }));
    },
    envoyer: () => cliquer(/publier/i),
    relecture: true,
  },
];

/** Une coque dont le menu mène ailleurs, l'avis restant au-dessus des écrans. */
const quitter = () => fireEvent.click(screen.getByText('ailleurs'));
function Coque({ children }: { readonly children: ReactNode }) {
  const [la, setLa] = useState(true);
  return (
    <ToastProvider>
      <button type="button" onClick={() => setLa(false)}>ailleurs</button>
      {la ? children : <p>un autre écran</p>}
      <Toaster />
    </ToastProvider>
  );
}

async function envoyer(cas: Cas) {
  cas.preparer();
  rendre(<Coque>{cas.ecran}</Coque>, { compte: COMPTE });
  await cas.envoyer();
  await waitFor(() => expect(enVol.parti()).toBe(true));
}

const repondre = async () => {
  enVol.repondre();
  await api.auRepos();
  // Au-delà du réseau : les écritures qui suivent la réponse (brouillon effacé), puis la fin de l'envoi.
  await act(() => new Promise((r) => setTimeout(r, 20)));
};

beforeEach(() => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:photo', revokeObjectURL: () => undefined }));
});
afterEach(() => {
  brouillon.lu = null;
  vi.clearAllMocks();
});

describe.each(CAS)('$nom', (cas) => {
  it('quitté pendant l’envoi : aucune navigation, l’avis et son lien', async () => {
    await envoyer(cas);
    quitter();
    await repondre();
    expect(await screen.findByText(AVIS)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ouvrir' })).toHaveAttribute('href', cas.destination);
    expect(routeur.push).not.toHaveBeenCalled();
    expect(routeur.refresh).not.toHaveBeenCalled();
  });

  it('encore là : la navigation, sans avis', async () => {
    await envoyer(cas);
    await repondre();
    await waitFor(() => expect(routeur.push).toHaveBeenCalledExactlyOnceWith(cas.destination));
    expect(routeur.refresh).toHaveBeenCalledTimes(cas.relecture ? 1 : 0);
    expect(screen.queryByText(AVIS)).toBeNull();
  });
});

describe('PropertyWizard, espace d’agence', () => {
  it('quitté pendant la publication : son propre toast suffit, et le brouillon s’efface comme avant', async () => {
    const cas = CAS.at(-1)!;
    await envoyer({ ...cas, ecran: <PropertyWizard /> });
    quitter();
    await repondre();
    expect(await screen.findByText('Votre annonce est en ligne.')).toBeInTheDocument();
    expect(brouillon.effacer).toHaveBeenCalled();
    expect(routeur.push).not.toHaveBeenCalled();
    expect(screen.queryByText(AVIS)).toBeNull();
  });
});
