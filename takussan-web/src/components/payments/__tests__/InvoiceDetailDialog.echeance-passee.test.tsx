import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { InvoiceDetailDialog } from '../InvoiceDetailDialog';

/**
 * P299.08 (TCK-3625) — un brouillon dont l'échéance est passée ne s'envoie pas tel quel : l'API le refuse, et la fiche
 * demande d'abord une nouvelle échéance, qui part avec l'envoi.
 */
const api = doublerLApi();

const BROUILLON = {
  id: 12, reference_number: 'FAC-2026-0012', status: 'draft', kind: 'invoice', agency_id: 3, customer_id: 8,
  subtotal: 100000, tax_rate: 0, tax_amount: 0, total_amount: 100000, currency: 'XOF', issue_date: '2026-12-01', due_date: '2026-12-10',
  notes: null, credited_invoice_id: null, credit_notes: [], abilities: { send: true, mark_paid: true, cancel: true, pay: false },
};

async function ouvrir(facture: object = {}) {
  api.sur('GET', '/api/invoices/12', { data: { ...BROUILLON, ...facture } });
  api.sur('GET', '/api/agencies/3', { data: { id: 3, default_tax_rate: 0, currency: 'XOF' } });
  rendre(<InvoiceDetailDialog invoiceId={12} onClose={() => {}} />, { compte: { utilisateur: { id: 9, roles: ['agent'], agency_id: 3 } } });
  await screen.findByText('Sous-total');
  await api.auRepos();
}

const envoyer = () => screen.getByRole('button', { name: 'Envoyer' });
const demande = () => screen.queryByText(/^L'échéance du .* est passée\./);

describe('InvoiceDetailDialog — brouillon à échéance passée (P299.08)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-14T17:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('demande une nouvelle échéance avant d’envoyer, et l’envoie', async () => {
    await ouvrir();
    expect(demande()).toHaveTextContent("L'échéance du 10 déc. 2026 est passée. Choisissez-en une nouvelle pour envoyer la facture.");
    expect(envoyer()).toBeDisabled();

    const user = userEvent.setup();
    await user.click(screen.getByLabelText('Nouvelle échéance'));
    const calendrier = await screen.findByRole('grid');
    expect(within(calendrier).getByRole('button', { name: /13 décembre 2026/ })).toBeDisabled();
    await user.click(within(calendrier).getByRole('button', { name: /31 décembre 2026/ }));

    api.sur('POST', '/api/invoices/12/send', { data: { ...BROUILLON, status: 'sent', due_date: '2026-12-31' } });
    await user.click(envoyer());
    await api.auRepos();
    expect(api.appels('/api/invoices/12/send').map((a) => a.corps)).toEqual([{ due_date: '2026-12-31' }]);
  });

  it.each(['2026-12-14', '2027-01-10', null])('échéance %s : « Envoyer » part sans rien demander', async (due_date) => {
    await ouvrir({ due_date });
    expect(demande()).toBeNull();

    api.sur('POST', '/api/invoices/12/send', { data: { ...BROUILLON, status: 'sent' } });
    await userEvent.setup().click(envoyer());
    await api.auRepos();
    expect(api.appels('/api/invoices/12/send').map((a) => a.corps)).toEqual([undefined]);
  });

  it('la date choisie pour une facture ne sert pas à la suivante', async () => {
    api.sur('GET', '/api/invoices/12', { data: BROUILLON });
    api.sur('GET', '/api/invoices/13', { data: { ...BROUILLON, id: 13, reference_number: 'FAC-2026-0013' } });
    api.sur('GET', '/api/agencies/3', { data: { id: 3, default_tax_rate: 0, currency: 'XOF' } });
    function Page() {
      const [id, setId] = useState(12);
      return <InvoiceDetailDialog invoiceId={id} onClose={() => setId(13)} />;
    }
    rendre(<Page />, { compte: { utilisateur: { id: 9, roles: ['agent'], agency_id: 3 } } });
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText('Nouvelle échéance'));
    await user.click(within(await screen.findByRole('grid')).getByRole('button', { name: /31 décembre 2026/ }));
    expect(envoyer()).toBeEnabled();

    await user.keyboard('{Escape}');
    await user.click(screen.getAllByRole('button', { name: 'Fermer' })[0]);
    await screen.findByText('Facture FAC-2026-0013');
    expect(envoyer()).toBeDisabled();
  });

  it('qui ne peut pas envoyer ne se voit rien demander', async () => {
    await ouvrir({ status: 'overdue', abilities: { ...BROUILLON.abilities, send: false } });
    expect(demande()).toBeNull();
  });

  it.each([[null, 'Sans échéance'], ['2027-01-10', '10 janv. 2027']])('échéance %s : la fiche écrit « %s » (TCK-3871)', async (due_date, texte) => {
    await ouvrir({ due_date });
    expect(screen.getByText('Échéance').nextElementSibling).toHaveTextContent(texte);
  });
});
