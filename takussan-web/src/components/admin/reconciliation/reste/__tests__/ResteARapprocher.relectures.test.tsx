/**
 * Angle 284 — « Reste à rapprocher » face à ses lectures : une lecture en échec se dit au lieu de tourner sans fin
 * (P284.01), et le paramétrage de l'import garde ce qu'on y tape quand il se relit (P284.02).
 *
 * Vrais composants, vraies requêtes, réseau simulé.
 */
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { ResteARapprocher } from '../ResteARapprocher';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const RELEVES = '/api/agencies/1/bank-statements';
const VIDE = { data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } };
const APERCU = {
  period: '2026-11', payments_total: 846, confirmed_automatically: { total: 812, by_provider: { wave: 812 } },
  to_reconcile: { total: 34, by_method: { cash: 34 } }, reconciled_manually: 0, ignored: 0,
};
const RELEVE = {
  id: 5, agency_id: 1, source_format: 'csv', bank_name: 'CBAO', account_iban_masked: null, period_start: '2026-11-01', period_end: '2026-11-30',
  lines_count: 40, skipped_lines_count: 0, status: 'partially_reconciled', finalized_at: null,
  reconciled_ratio: { confirmed: 10, ignored: 0, remaining: 30, total: 40 }, created_at: '2026-11-11T09:12:00Z',
};

const PARAMETRAGE = {
  delimiter: ';', has_header: true, date_column: 'Date', date_format: 'd/m/Y', amount_column: 'Montant', label_column: null, reference_column: null,
  counterparty_column: null, currency_column: null, sign_convention: 'amount_signed', direction_column: null, decimal_separator: ',', thousands_separator: ' ',
};

const api = doublerLApi();
/** Le statut de la prochaine réponse des relevés. */
const releves = { statut: 200 };

beforeEach(() => {
  releves.statut = 200;
  api.parDefaut(VIDE);
  api.sur('GET', /\/reconciliation\/overview$/, { data: APERCU });
  api.sur('GET', RELEVES, () => {
    // Au-delà de 8 lectures, la doublure cède : une boucle rougit sur son compte, sans saturer l'ordonnanceur.
    if (releves.statut !== 200 && api.appels(RELEVES).length <= 8) throw new ApiError(releves.statut, { message: 'Erreur' });
    return { ...VIDE, data: [RELEVE] };
  });
});

function ouvrir() {
  const { client } = rendre(
    <ToastProvider>
      <ResteARapprocher agencyId={1} fournisseursConnectes={null} />
    </ToastProvider>,
    { url: '/app/agency/finances/reconciliation?period=2026-11' },
  );
  return {
    relire: () =>
      act(async () => {
        await client.refetchQueries({ type: 'active' });
        await api.auRepos();
      }),
  };
}

describe('les relevés de banque ne se lisent pas (P284.01)', () => {
  it.each([[503, true], [403, false]] as const)('en %i : l’échec est dit, et la lecture ne se répète pas', async (statut, reprise) => {
    releves.statut = statut;
    ouvrir();
    await act(() => api.auRepos());

    expect(api.appels(RELEVES).length).toBeLessThanOrEqual(2);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: 'Réessayer' })).toHaveLength(reprise ? 1 : 0);
  });

  it('« Réessayer » rend la page', async () => {
    releves.statut = 503;
    ouvrir();
    const bouton = await screen.findByRole('button', { name: 'Réessayer' });
    releves.statut = 200;
    await userEvent.click(bouton);
    expect(await screen.findByText('CBAO')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('une relecture en panne garde le reste à l’écran', async () => {
    const { relire } = ouvrir();
    await screen.findByText('CBAO');
    api.oublierLesAppels();
    releves.statut = 503;
    await relire();
    expect(api.appels(RELEVES).length).toBeLessThanOrEqual(2);
    expect(screen.getByRole('group', { name: 'Filtrer les paiements à rapprocher' })).toBeInTheDocument();
  });
});

describe('le paramétrage CSV de l’import (P284.02)', () => {
  const CHEMIN = `${RELEVES}/csv-mapping`;
  const parametrage = { statut: 200, valeur: PARAMETRAGE };
  const champ = () => screen.getByLabelText('Date', { selector: 'input' });

  beforeEach(() => {
    parametrage.statut = 200;
    parametrage.valeur = PARAMETRAGE;
    api.sur('GET', CHEMIN, () => {
      if (parametrage.statut !== 200) throw new ApiError(parametrage.statut, { message: 'Erreur' });
      return { data: parametrage.valeur };
    });
  });

  async function saisir() {
    const page = ouvrir();
    await userEvent.click(await screen.findByRole('button', { name: /Réglages de l’import/ }));
    await userEvent.clear(await screen.findByLabelText('Date', { selector: 'input' }));
    await userEvent.type(champ(), 'Date op');
    api.oublierLesAppels();
    return page;
  }

  it.each([200, 503, 429])('une relecture en %i, réponse inchangée, garde la saisie', async (statut) => {
    const { relire } = await saisir();
    parametrage.statut = statut;
    await relire();
    expect(api.appels(CHEMIN)).toHaveLength(1);
    expect(champ()).toHaveValue('Date op');
  });

  it('un paramétrage changé entre-temps remplace le formulaire', async () => {
    const { relire } = await saisir();
    parametrage.valeur = { ...PARAMETRAGE, date_column: 'Jour' };
    await relire();
    expect(champ()).toHaveValue('Jour');
  });

  it('un refus remplace le formulaire', async () => {
    const { relire } = await saisir();
    parametrage.statut = 403;
    await relire();
    expect(screen.queryByLabelText('Date', { selector: 'input' })).toBeNull();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
