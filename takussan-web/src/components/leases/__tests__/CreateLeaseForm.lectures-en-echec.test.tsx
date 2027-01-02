/**
 * P269.01 (TCK-3265) et P269.11 — « Nouveau bail » quand ses listes ne se lisent pas : l'écran le dit et propose
 * « Réessayer », sans boucle de lecture ni liste « vide ».
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Controller, type Control, type FieldValues } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { CreateLeaseForm } from '../CreateLeaseForm';
import { partirDuJour } from '@/test/jour-de-depart';

partirDuJour();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));

// Un champ texte à la place du calendrier en surcouche : ce fichier juge les lectures et l'envoi.
vi.mock('@/components/forms/FormDatePicker', () => ({
  FormDatePicker: ({ control, name, label }: { control: Control<FieldValues>; name: string; label: string }) => (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <label>
          {label}
          <input value={field.value ?? ''} onChange={(e) => field.onChange(e.target.value)} />
        </label>
      )}
    />
  ),
}));

const api = doublerLApi();
api.parDefaut({ data: [], meta: { total: 0 } });

const PANNE = { message: 'Panne.' };
const BIEN = { id: 12, title: 'Studio Plateau', reference_number: 'REF-012', price: 120_000, currency: 'XOF', user_id: 7 };
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('CreateLeaseForm — ouvert depuis la fiche d’un bien, biens non lus', () => {
  it.each([403, 500])('en %i : l’échec se dit, et la lecture ne boucle pas', async (statut) => {
    // Hors d'`act()`, avec le délai d'une vraie réponse : `act` bride la boucle.
    api.sur(
      'GET',
      '/api/properties',
      async () => {
        await attendre(20);
        return PANNE;
      },
      statut,
    );
    rendre(<CreateLeaseForm propertyId={12} />);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await attendre(400);
    expect(api.appels('/api/properties').length).toBeLessThanOrEqual(2);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('« Réessayer » relit les biens, puis monte le formulaire avec le bien choisi', async () => {
    api.sur('GET', '/api/properties', PANNE, 500);
    rendre(<CreateLeaseForm propertyId={12} />);
    const bouton = await screen.findByRole('button', { name: 'Réessayer' });

    api.sur('GET', '/api/properties', { data: [BIEN], meta: { total: 1 } });
    await userEvent.setup().click(bouton);

    await waitFor(() => expect(screen.getByText('Studio Plateau')).toBeInTheDocument());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('CreateLeaseForm — ses deux sélecteurs, non lus (P269.11, TCK-3285)', () => {
  it('biens en échec : l’échec se dit, sans inviter à créer un bien', async () => {
    api.sur('GET', '/api/properties', PANNE, 500);
    rendre(<CreateLeaseForm />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(/^Aucun bien ne peut encore recevoir de bail/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Créer un bien' })).toBeNull();
  });

  it('locataires en échec : l’échec se dit, sans « Aucun locataire ne correspond »', async () => {
    api.sur('GET', '/api/customers', PANNE, 500);
    rendre(<CreateLeaseForm personnel />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(/^Aucun locataire ne correspond/)).toBeNull();
  });

  it('`?customer=` en panne : le locataire demandé se relit, il n’est pas abandonné', async () => {
    api.sur('GET', '/api/customers/8', PANNE, 500);
    rendre(<CreateLeaseForm customerId={8} />);
    const bouton = await screen.findByRole('button', { name: 'Réessayer' });
    api.sur('GET', '/api/customers/8', { data: { id: 8, first_name: 'Awa', last_name: 'Diop', phone: null, email: null, user_id: 3 } });
    await userEvent.setup().click(bouton);
    await waitFor(() => expect(screen.getAllByText('Awa Diop').length).toBeGreaterThan(0));
  });

  it.each([403, 404])('`?customer=` refusé en %i : écarté sans alerte, comme voulu (TCK-2643)', async (statut) => {
    api.refuser('GET', '/api/customers/8', statut, { message: 'Refus.' });
    rendre(<CreateLeaseForm customerId={8} />);
    await waitFor(() => expect(document.querySelector('#tenant-search')).not.toBeNull());
    await api.auRepos();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // P284.10 (TCK-3378) — la lecture refusée n'a pas de donnée : chaque relecture repassait par le squelette.
  it.each([403, 404])('`?customer=` refusé en %i : les relectures gardent le même formulaire, quoi qu’elles rendent', async (statut) => {
    let reponse = statut;
    api.sur('GET', '/api/customers/8', async () => {
      await attendre(20);
      if (reponse !== 200) throw new ApiError(reponse, { message: 'Erreur.' });
      return { data: { id: 8, first_name: 'Awa', last_name: 'Diop', phone: null, email: null, user_id: 3 } };
    });
    const { client } = rendre(<CreateLeaseForm customerId={8} />);
    await waitFor(() => expect(document.querySelector('#tenant-search')).not.toBeNull());
    const champ = document.querySelector('#tenant-search') as HTMLInputElement;
    await userEvent.setup().type(champ, 'Moussa');

    for (const suivante of [statut, 503, 200]) {
      reponse = suivante;
      api.oublierLesAppels();
      // Hors d'`act()`, qui regroupe les rendus et cacherait le passage par le squelette.
      await client.refetchQueries({ queryKey: ['leases', 'customer', 8] });
      await attendre(50);
      expect(api.appels('/api/customers/8')).toHaveLength(1);
      expect(champ).toBeInTheDocument();
      expect(champ).toHaveValue('Moussa');
    }
  });

  it('un autre `?customer=` se lit à son tour : le refus du premier ne vaut que pour lui', async () => {
    api.refuser('GET', '/api/customers/8', 403, { message: 'Refus.' });
    api.sur('GET', '/api/customers/9', { data: { id: 9, first_name: 'Awa', last_name: 'Diop', phone: null, email: null, user_id: 3 } });
    const { rerender } = rendre(<CreateLeaseForm customerId={8} />);
    await waitFor(() => expect(document.querySelector('#tenant-search')).not.toBeNull());

    rerender(<CreateLeaseForm customerId={9} />);

    await waitFor(() => expect(screen.getAllByText('Awa Diop').length).toBeGreaterThan(0));
  });
});

describe('CreateLeaseForm — réglages du bien non lus (P285.03, TCK-3491)', () => {
  const REGLAGES = '/api/leases/defaults';
  const agence = (value: number) => ({ value, source: 'agency' });
  const DEFAUTS = {
    data: {
      property_id: 12,
      type: 'residential_rent',
      currency: 'XOF',
      property_price: { amount: 120_000, period: 'monthly', contract_type: 'rent' },
      monthly_rent: { value: 120_000, source: 'property' },
      sale_price: null,
      monthly_charges: { value: 25_000, source: 'property' },
      deposit_months: { value: 2, source: 'property' },
      deposit_amount: { value: 240_000, source: 'property' },
      advance_months: null,
      agency_fee_months: null,
      entry_cost: null,
      payment_day: agence(5),
      late_fee_percent: agence(5),
      late_fee_grace_days: agence(5),
      early_termination_penalty_months: agence(3),
      notice_period_days: agence(90),
      rent_review_max_pct: agence(10),
      open_applications: [],
    },
  };
  const creer = () => screen.getAllByRole('button', { name: 'Créer le brouillon' });
  const signer = () => screen.getAllByRole('button', { name: /Envoyer à la signature/ });
  const envois = () => api.appels('/api/leases').filter((a) => a.methode === 'POST');

  beforeEach(() => {
    api.sur('GET', '/api/properties', { data: [BIEN], meta: { total: 1 } });
    api.sur('GET', '/api/customers/8', { data: { id: 8, first_name: 'Awa', last_name: 'Diop', phone: null, email: null, user_id: 3 } });
    api.sur('POST', '/api/leases', { data: { id: 1 } }, 201);
    api.refuser('GET', /^\/api\/me\/wizard-drafts\//, 404, { message: 'Absent.' });
    api.sur('PUT', /^\/api\/me\/wizard-drafts\//, { data: { key: 'lease', step: 2, data: {}, updated_at: '2026-12-24T10:00:00Z' } });
    api.sur('DELETE', /^\/api\/me\/wizard-drafts\//, { data: null });
  });

  async function saisir() {
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/^Début/), '2027-01-01');
    const loyer = screen.getByLabelText(/^Loyer/);
    await user.clear(loyer);
    await user.type(loyer, '130000');
    return user;
  }

  it('en 500 : l’échec se dit et rien ne part ; réessai → les réglages de l’agence partent, saisie gardée', async () => {
    api.sur('GET', REGLAGES, { message: 'Panne.' }, 500);
    rendre(<CreateLeaseForm propertyId={12} customerId={8} />);
    const user = await saisir();
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);

    for (const bouton of [...creer(), ...signer()]) expect(bouton).toBeDisabled();
    await user.click(creer()[0]!);
    await api.auRepos();
    expect(envois()).toHaveLength(0);

    api.sur('GET', REGLAGES, DEFAUTS);
    await user.click(screen.getAllByRole('button', { name: 'Réessayer' })[0]!);
    await waitFor(() => expect(creer()[0]).toBeEnabled());
    expect(screen.queryByRole('alert')).toBeNull();

    await user.click(creer()[0]!);
    await waitFor(() => expect(envois()).toHaveLength(1));
    expect(envois()[0]!.corps).toMatchObject({
      start_date: '2027-01-01',
      monthly_rent: 130_000,
      deposit_amount: 260_000,
      monthly_charges: 25_000,
      payment_day: 5,
      late_fee_percent: 5,
      late_fee_grace_days: 5,
      early_termination_penalty_months: 3,
      notice_period_days: 90,
    });
  });

  it('réponse en cours : la création reste fermée, sans alerte', async () => {
    let repondre = () => {};
    const attente = new Promise<void>((r) => (repondre = r));
    api.sur('GET', REGLAGES, async () => {
      await attente;
      return DEFAUTS;
    });
    rendre(<CreateLeaseForm propertyId={12} customerId={8} />);
    await saisir();
    expect(creer()[0]).toBeDisabled();
    expect(screen.queryByRole('alert')).toBeNull();

    repondre();
    await waitFor(() => expect(creer()[0]).toBeEnabled());
  });

  it('au téléphone, l’échec se dit dès les conditions, puis au-dessus des boutons de l’étape « Vérifier »', async () => {
    api.sur('GET', REGLAGES, { message: 'Panne.' }, 500);
    rendre(<CreateLeaseForm propertyId={12} customerId={8} />);
    const user = await saisir();
    const auTelephone = () => screen.getAllByRole('alert').filter((a) => a.closest('.md\\:hidden') !== null);
    await waitFor(() => expect(auTelephone()).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    await waitFor(() => expect(creer()).toHaveLength(2));
    expect(auTelephone()).toHaveLength(1);
  });

  it('sans bien choisi, la création reste ouverte : le formulaire dit lui-même ce qui manque', async () => {
    rendre(<CreateLeaseForm />);
    await waitFor(() => expect(creer()[0]).toBeEnabled());
  });
});
