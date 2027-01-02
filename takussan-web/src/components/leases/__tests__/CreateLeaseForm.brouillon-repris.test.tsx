import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { CreateLeaseForm } from '../CreateLeaseForm';
import { MentionDuBrouillon, SuiviDuBrouillon } from '../creation/BrouillonDuBail';
import { partirDuJour } from '@/test/jour-de-depart';

partirDuJour();

/**
 * TCK-3966 (P344.03) — un brouillon de bail se reprend après que son bien ou son locataire a changé : ce qui ne vaut plus
 * est jugé comme `?property=` (TCK-3604) et `?customer=` (TCK-2643), et l'écran ne montre jamais un identifiant à la place
 * d'un nom.
 */
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));

const api = doublerLApi();
const BROUILLON = '/api/me/wizard-drafts/lease-new';
const REGLAGES = '/api/leases/defaults';
const page = (data: unknown[]) => ({ data, meta: { current_page: 1, last_page: 1, per_page: 100, total: data.length } });
const bien = (id: number, title: string, status: string, state: string) => ({
  id, title, status, reference_number: `REF-${id}`, price: 250_000, currency: 'XOF', type: 'apartment', contract_type: 'rent',
  user_id: 7, owner: { id: 7, name: 'Bineta Sarr' }, main_photo_url: null, occupancy: { state, lease: null },
});
const PROPOSE = bien(11, 'Villa Almadies', 'available', 'vacant');
const AWA = { id: 98, first_name: 'Awa', last_name: 'Diop', phone: null, email: null, user_id: 3 };
const agence = (value: number) => ({ value, source: 'agency' });
const reglages = (id: number) => ({
  data: {
    property_id: id, type: 'residential_rent', currency: 'XOF',
    property_price: { amount: 250_000, period: 'monthly', contract_type: 'rent' },
    monthly_rent: { value: 250_000, source: 'property' }, sale_price: null, monthly_charges: null,
    deposit_months: { value: 2, source: 'property' }, deposit_amount: { value: 500_000, source: 'property' },
    advance_months: null, agency_fee_months: null, entry_cost: null,
    payment_day: agence(5), late_fee_percent: agence(5), late_fee_grace_days: agence(5),
    early_termination_penalty_months: agence(3), notice_period_days: agence(90), rent_review_max_pct: agence(10),
    open_applications: [],
  },
});

/** La liste du sélecteur (`filter[status]`), et le bien du brouillon lu seul (`filter[id]`). */
function servirLesBiens(nomme: ReturnType<typeof bien> | null) {
  api.sur('GET', '/api/properties', ({ requete }) => page(requete.has('filter[id]') ? (nomme ? [nomme] : []) : [PROPOSE]));
}
function garderUnBrouillon(valeurs: Record<string, unknown>, step = 3) {
  api.sur('GET', BROUILLON, { data: { id: 1, key: 'lease-new', step, data: { valeurs }, updated_at: '2026-10-20T10:42:00Z' } });
}

beforeEach(() => {
  api.parDefaut(page([]));
  api.sur('GET', REGLAGES, ({ requete }) => reglages(Number(requete.get('property_id'))));
  api.sur('GET', '/api/customers/98', { data: AWA });
  api.sur('PUT', BROUILLON, ({ corps }) => ({ data: { id: 1, key: 'lease-new', ...(corps as object), updated_at: '2026-12-26T10:42:00Z' } }));
  servirLesBiens(null);
});

const etapeCourante = () => document.querySelector('[aria-current="step"]')?.textContent ?? '';
const loyer = () => (screen.getByLabelText(/^Loyer/) as HTMLInputElement).value.replace(/\D/g, '');
const choixDuBien = () => screen.getByRole('combobox', { name: /^Bien/ });
const choixDuLocataire = () => screen.getByRole('combobox', { name: /^Locataire/ });
const envois = () => screen.getAllByRole('button', { name: /Créer le brouillon|Envoyer à la signature/ });

describe('le bien du brouillon', () => {
  it.each([
    ['archivé', bien(99, 'Studio Plateau', 'archived', 'vacant'), /Studio Plateau.*est archivé/],
    ['vendu', bien(99, 'Studio Plateau', 'sold', 'vacant'), /Studio Plateau.*est vendu/],
    ['loué, bail en cours', bien(99, 'Studio Plateau', 'rented', 'occupied'), /Studio Plateau.*un bail y est en cours/],
    ['supprimé', null, /n’a pas été trouvé/],
  ])('%s : retiré avec ses montants, la raison dite, à l’étape « Bien »', async (_cas, nomme, raison) => {
    servirLesBiens(nomme);
    garderUnBrouillon({ property_id: 99, tenant_id: 98, monthly_rent: 720_000, start_date: '2027-01-01' });
    rendre(<CreateLeaseForm personnel />);

    expect(await screen.findByTestId('bien-non-retenu')).toHaveTextContent(raison);
    expect(etapeCourante()).toMatch(/Bien/);
    expect(choixDuBien()).not.toHaveTextContent('99');
    expect(loyer()).not.toBe('720000');
    // Le reste de la saisie vaut encore.
    expect((await screen.findAllByText('Awa Diop')).length).toBeGreaterThan(0);
    // Et le brouillon enregistré ne le porte plus.
    await waitFor(() => expect(api.appels(BROUILLON).filter((a) => a.methode === 'PUT').length).toBeGreaterThan(0), { timeout: 3000 });
    const { valeurs } = (api.appels(BROUILLON).filter((a) => a.methode === 'PUT').at(-1)!.corps as { data: { valeurs: Record<string, unknown> } }).data;
    expect(valeurs).not.toHaveProperty('property_id');
    expect(valeurs).toMatchObject({ tenant_id: 98, start_date: '2027-01-01' });
  });

  it('après un bien retiré, le suivant remplit ses propres montants', async () => {
    servirLesBiens(bien(99, 'Studio Plateau', 'archived', 'vacant'));
    garderUnBrouillon({ property_id: 99, monthly_rent: 720_000 });
    const user = userEvent.setup();
    rendre(<CreateLeaseForm personnel />);
    await screen.findByTestId('bien-non-retenu');
    await api.auRepos();

    await user.click(choixDuBien());
    await user.click(await screen.findByRole('option', { name: /Villa Almadies/ }));
    await waitFor(() => expect(loyer()).toBe('250000'));
    expect(screen.queryByTestId('bien-non-retenu')).toBeNull();
  });

  it('« Loué » sans bail en cours : gardé et nommé, saisie et étape comprises', async () => {
    servirLesBiens(bien(99, 'Studio Plateau', 'rented', 'vacant'));
    garderUnBrouillon({ property_id: 99, tenant_id: 98, monthly_rent: 720_000 });
    rendre(<CreateLeaseForm personnel />);

    expect((await screen.findAllByText(/Studio Plateau/)).length).toBeGreaterThan(0);
    expect(etapeCourante()).toMatch(/Vérifier/);
    expect(loyer()).toBe('720000');
    expect(screen.queryByTestId('bien-non-retenu')).toBeNull();
    await waitFor(() => envois().forEach((b) => expect(b).toBeEnabled()));
  });

  it('illisible (panne) : rien n’est retiré, l’échec se dit, et rien ne part tant que le bien n’a pas de nom', async () => {
    let panne = true;
    api.sur('GET', '/api/properties', ({ requete }) => {
      if (requete.has('filter[id]') && panne) throw new ApiError(500, { message: 'Panne.' });
      return page(requete.has('filter[id]') ? [bien(99, 'Studio Plateau', 'rented', 'vacant')] : [PROPOSE]);
    });
    garderUnBrouillon({ property_id: 99, tenant_id: 98, monthly_rent: 720_000 });
    const user = userEvent.setup();
    rendre(<CreateLeaseForm personnel />);

    const reessayer = await screen.findByRole('button', { name: 'Réessayer' });
    await act(() => api.auRepos());
    expect(choixDuBien()).not.toHaveTextContent('99');
    expect(etapeCourante()).toMatch(/Vérifier/);
    expect(loyer()).toBe('720000');
    envois().forEach((b) => expect(b).toBeDisabled());

    panne = false;
    await user.click(reessayer);
    expect((await screen.findAllByText(/Studio Plateau/)).length).toBeGreaterThan(0);
    await waitFor(() => envois().forEach((b) => expect(b).toBeEnabled()));
  });
});

describe('le locataire du brouillon', () => {
  it.each([403, 404])('refusé en %i : retiré, à son étape, le bien et la saisie gardés', async (statut) => {
    api.refuser('GET', '/api/customers/98', statut, { message: 'Refus.' });
    garderUnBrouillon({ property_id: 11, tenant_id: 98, monthly_rent: 720_000 });
    rendre(<CreateLeaseForm personnel />);

    await waitFor(() => expect(etapeCourante()).toMatch(/Locataire/));
    expect(choixDuLocataire()).not.toHaveTextContent('98');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByText(/Villa Almadies/).length).toBeGreaterThan(0);
    expect(loyer()).toBe('720000');
    await waitFor(() => expect(api.appels(BROUILLON).filter((a) => a.methode === 'PUT').length).toBeGreaterThan(0), { timeout: 3000 });
    const { valeurs } = (api.appels(BROUILLON).filter((a) => a.methode === 'PUT').at(-1)!.corps as { data: { valeurs: Record<string, unknown> } }).data;
    expect(valeurs).toEqual({ property_id: 11, monthly_rent: 720_000 });
  });

  it('illisible (panne) : gardé, l’échec se dit, et le choix ne montre pas son identifiant', async () => {
    api.sur('GET', '/api/customers/98', { message: 'Panne.' }, 500);
    garderUnBrouillon({ property_id: 11, tenant_id: 98 });
    const user = userEvent.setup();
    rendre(<CreateLeaseForm personnel />);

    const reessayer = await screen.findByRole('button', { name: 'Réessayer' });
    expect(etapeCourante()).toMatch(/Vérifier/);
    expect(choixDuLocataire()).not.toHaveTextContent('98');
    envois().forEach((b) => expect(b).toBeDisabled());

    api.sur('GET', '/api/customers/98', { data: AWA });
    await user.click(reessayer);
    expect((await screen.findAllByText('Awa Diop')).length).toBeGreaterThan(0);
  });

  // L'API ferme la fiche au bailleur (TCK-3695) : pour lui, c'est la liste des clients de ses dossiers qui juge.
  it('au bailleur : gardé s’il est parmi ses clients, retiré sinon', async () => {
    api.refuser('GET', '/api/customers/98', 403, { message: 'Refus.' });
    let clients: object[] = [{ id: 98, first_name: 'Awa', last_name: 'Diop', user_id: 3 }];
    api.sur('GET', '/api/leases/tenant-options', async () => {
      await new Promise((r) => setTimeout(r, 60)); // après le 403 de la fiche
      return { data: clients };
    });
    garderUnBrouillon({ property_id: 11, tenant_id: 98 });
    const { unmount } = rendre(<CreateLeaseForm />);
    expect((await screen.findAllByText('Awa Diop')).length).toBeGreaterThan(0);
    expect(etapeCourante()).toMatch(/Vérifier/);
    unmount();

    clients = [];
    rendre(<CreateLeaseForm />);
    await waitFor(() => expect(etapeCourante()).toMatch(/Locataire/));
  });
});

/**
 * TCK-3976 (P344.08) — la reprise se dit avec la phrase de l'assistant d'annonce, l'enregistrement porte sa date dès qu'il
 * n'est plus du jour, et le brouillon s'efface.
 */
describe('le brouillon annoncé, daté, effacé', () => {
  const effacer = () => screen.getByRole('button', { name: 'Effacer ce brouillon' });
  const suppressions = () => api.appels(BROUILLON).filter((a) => a.methode === 'DELETE');
  const avecEnTete = (
    <SuiviDuBrouillon>
      <p data-testid="sous-titre"><MentionDuBrouillon texte="Nouveau bail" /></p>
      <CreateLeaseForm personnel />
    </SuiviDuBrouillon>
  );
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-19T09:00:00Z') });
  });
  afterEach(() => vi.useRealTimers());

  it('dit qu’il reprend un brouillon, et sa date dans l’en-tête du bureau', async () => {
    garderUnBrouillon({ property_id: 11, tenant_id: 98, monthly_rent: 720_000 });
    rendre(avecEnTete);
    expect(await screen.findByText('Nous avons repris votre brouillon là où vous l’aviez laissé.')).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('sous-titre')).toHaveTextContent('Nouveau bail · brouillon enregistré le 20 oct. à 10:42');
  });

  it('un brouillon du jour garde l’heure seule', async () => {
    vi.setSystemTime(new Date('2026-10-20T18:00:00Z'));
    garderUnBrouillon({ property_id: 11 });
    rendre(avecEnTete);
    await screen.findByText(/repris votre brouillon/);
    expect(screen.getByTestId('sous-titre').textContent).toBe('Nouveau bail · brouillon enregistré à 10:42');
  });

  it('sans brouillon : ni phrase, ni geste', async () => {
    api.refuser('GET', BROUILLON, 404, { message: 'Aucun brouillon.' });
    rendre(avecEnTete);
    await screen.findByRole('combobox', { name: /^Bien/ });
    await act(() => api.auRepos());
    expect(screen.queryByText(/repris votre brouillon/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Effacer ce brouillon' })).toBeNull();
  });

  it('effacé après confirmation : formulaire vierge, et rien ne revient au rechargement', async () => {
    let garde = true;
    api.sur('GET', BROUILLON, () => {
      if (!garde) throw new ApiError(404, { message: 'Aucun brouillon.' });
      return { data: { id: 1, key: 'lease-new', step: 3, data: { valeurs: { property_id: 11, monthly_rent: 720_000 } }, updated_at: '2026-10-20T10:42:00Z' } };
    });
    api.sur('DELETE', BROUILLON, () => {
      garde = false;
      return null;
    });
    const user = userEvent.setup();
    const { unmount } = rendre(<CreateLeaseForm personnel />);
    await waitFor(() => expect(loyer()).toBe('720000'));

    await user.click(effacer());
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Effacer' }));

    await waitFor(() => expect(etapeCourante()).toMatch(/Bien/));
    expect(screen.getByText('Brouillon effacé.')).toHaveAttribute('role', 'status');
    expect(loyer()).not.toBe('720000');
    expect(suppressions()).toHaveLength(1);
    await act(async () => void (await new Promise((r) => setTimeout(r, 900))));
    expect(api.appels(BROUILLON).filter((a) => a.methode === 'PUT')).toHaveLength(0);

    unmount();
    rendre(<CreateLeaseForm personnel />);
    await screen.findByRole('combobox', { name: /^Bien/ });
    await act(() => api.auRepos());
    expect(loyer()).not.toBe('720000');
    expect(screen.queryByText(/repris votre brouillon/)).toBeNull();
  });

  it('« Annuler » ne perd rien ; un refus se dit et garde la saisie', async () => {
    api.refuser('DELETE', BROUILLON, 500, { message: 'Panne.' });
    garderUnBrouillon({ property_id: 11, monthly_rent: 720_000 });
    const user = userEvent.setup();
    rendre(<CreateLeaseForm personnel />);
    await waitFor(() => expect(loyer()).toBe('720000'));

    await user.click(effacer());
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(() => api.auRepos());
    expect(suppressions()).toHaveLength(0);

    await user.click(effacer());
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Effacer' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('n’a pas pu être effacé');
    expect(loyer()).toBe('720000');
  });
});
