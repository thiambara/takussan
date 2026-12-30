/**
 * TCK-3489 (P285.02) — la facture ne part qu'avec le taux et la devise LUS sur l'agence. Le crochet est le vrai : une
 * lecture en échec ou en cours y ressemblait à une agence à 0 % en XOF, et l'API enregistre un taux envoyé, `0` compris.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { COMPTE_DE_TEST, rendre } from '@/test/rendu';

import { CreateInvoiceDialog } from '../CreateInvoiceDialog';

const api = doublerLApi();
const AGENCE = '/api/agencies/1';
const REGLAGES = { data: { id: 1, default_tax_rate: 18, currency: 'EUR' } };

const bouton = () => screen.getByRole('button', { name: 'Créer la facture' });
const envois = () => api.appels('/api/invoices').filter((a) => a.methode === 'POST');

async function remplir() {
  const user = userEvent.setup();
  await user.clear(screen.getByLabelText(/ID client/));
  await user.type(screen.getByLabelText(/ID client/), '7');
  await user.type(screen.getByPlaceholderText('Description'), 'Frais de dossier');
  await user.clear(screen.getByPlaceholderText('Prix unitaire'));
  await user.type(screen.getByPlaceholderText('Prix unitaire'), '1000');
  return user;
}

describe('CreateInvoiceDialog — réglages de l’agence non lus (P285.02)', () => {
  beforeEach(() => {
    api.sur('POST', '/api/invoices', { data: { id: 1 } }, 201);
  });

  it('agence en 500 : l’échec se dit et rien ne part ; « Réessayer » rouvre l’envoi, saisie gardée', async () => {
    api.sur('GET', AGENCE, { message: 'Panne.' }, 500);
    rendre(<CreateInvoiceDialog open onOpenChange={() => {}} />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    const user = await remplir();
    expect(bouton()).toBeDisabled();
    await user.click(bouton());
    await user.type(screen.getByPlaceholderText('Prix unitaire'), '{Enter}');
    await api.auRepos();
    expect(envois()).toHaveLength(0);

    api.sur('GET', AGENCE, REGLAGES);
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(bouton()).toBeEnabled());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByPlaceholderText('Description')).toHaveValue('Frais de dossier');

    await user.click(bouton());
    await waitFor(() => expect(envois()).toHaveLength(1));
    expect(envois()[0]!.corps).toMatchObject({ customer_id: 7, tax_rate: 18, currency: 'EUR' });
  });

  it('réponse en cours : l’envoi reste fermé, sans alerte, puis part au taux et dans la devise de l’agence', async () => {
    let repondre = () => {};
    const attente = new Promise<void>((r) => (repondre = r));
    api.sur('GET', AGENCE, async () => {
      await attente;
      return REGLAGES;
    });
    rendre(<CreateInvoiceDialog open onOpenChange={() => {}} />);

    const user = await remplir();
    expect(bouton()).toBeDisabled();
    expect(screen.queryByRole('alert')).toBeNull();

    repondre();
    await waitFor(() => expect(bouton()).toBeEnabled());
    await user.click(bouton());
    await waitFor(() => expect(envois()).toHaveLength(1));
    expect(envois()[0]!.corps).toMatchObject({ tax_rate: 18, currency: 'EUR' });
  });

  it('sans agence, il n’y a rien à lire : l’envoi reste ouvert, sans lecture', async () => {
    rendre(<CreateInvoiceDialog open onOpenChange={() => {}} />, {
      compte: { ...COMPTE_DE_TEST, utilisateur: { id: 1, roles: ['super_admin'], agency_id: null } },
    });
    await remplir();
    expect(bouton()).toBeEnabled();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
