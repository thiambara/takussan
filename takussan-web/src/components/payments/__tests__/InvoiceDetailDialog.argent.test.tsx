/**
 * Angle 320 — ce que la fiche d'une facture dit de l'argent reçu et rendu : l'encaissement en trop (TCK-3742), le
 * remboursement et son avoir (TCK-3746, TCK-3748), la date et le moyen du règlement (TCK-3750).
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { InvoiceDetailDialog } from '../InvoiceDetailDialog';

const api = doublerLApi();
const t = fr.payments.invoiceDetail;
const AUCUN = { send: false, mark_paid: false, cancel: false, pay: false, refund_duplicate: false };
const FACTURE = {
  id: 12, reference_number: 'FAC-2026-0012', status: 'paid', kind: 'invoice', credited_invoice_id: null, agency_id: 3, customer_id: 4,
  subtotal: 50000, total_amount: 50000, currency: 'XOF', issue_date: '2026-12-01', abilities: AUCUN,
};

function ouvrir(champs: object) {
  api.sur('GET', '/api/invoices/12', { data: { ...FACTURE, ...champs } });
  rendre(<InvoiceDetailDialog invoiceId={12} onClose={() => {}} />);
}

describe('InvoiceDetailDialog — un encaissement en trop (TCK-3742)', () => {
  it('qui rembourse constate que le doublon est rendu', async () => {
    api.sur('POST', '/api/invoices/12/duplicate-refunded', { data: FACTURE });
    ouvrir({ duplicate_refund_pending: true, abilities: { ...AUCUN, refund_duplicate: true } });
    expect(await screen.findByText(t.remboursementATraiter)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t.doublonRembourse }));
    await waitFor(() => expect(api.appels('/api/invoices/12/duplicate-refunded')).toHaveLength(1));
  });

  it('encaissée par Takussan : l’agence lit que le remboursement passe par lui, et ce qu’il en reste, sans geste (P352.01)', async () => {
    ouvrir({ duplicate_refund_pending: true, duplicate_refund_by_platform: true, duplicate_refund_amount: 30000 });
    expect(await screen.findByText(t.remboursementParTakussan)).toBeInTheDocument();
    expect(screen.getByTestId('encaissement-en-trop')).toHaveTextContent(/Reste à rembourser : 30\s000/);
    expect(screen.queryByRole('button', { name: t.doublonRembourse })).toBeNull();
  });

  it('le client lit que son remboursement est en cours, sans geste', async () => {
    ouvrir({ duplicate_refund_pending: true });
    expect(await screen.findByText(t.remboursementEnCours)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.doublonRembourse })).toBeNull();
  });

  it('rien sans encaissement en trop', async () => {
    ouvrir({ duplicate_refund_pending: false });
    expect(await screen.findByText('Facture FAC-2026-0012')).toBeInTheDocument();
    expect(screen.queryByTestId('encaissement-en-trop')).toBeNull();
  });
});

describe('InvoiceDetailDialog — un remboursement du fournisseur (P320.04)', () => {
  const refund = { amount: 50000, at: '2026-12-20T10:00:00+00:00' };

  it('dit la somme et la date, la facture reste payée ; sans droit, aucun avoir proposé', async () => {
    ouvrir({ refund });
    expect(await screen.findByTestId('remboursement-de-la-facture')).toHaveTextContent(/50\s000.*20.*2026/);
    expect(screen.getByText(fr.payments.invoiceStatus.paid)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.emettreUnAvoir })).toBeNull();
  });

  it('l’avoir part au clic, jamais avant', async () => {
    api.sur('POST', '/api/invoices/12/credit-note', { data: FACTURE });
    ouvrir({ refund, abilities: { ...AUCUN, credit: true } });
    const bouton = await screen.findByRole('button', { name: t.emettreUnAvoir });
    expect(api.appels('/api/invoices/12/credit-note')).toHaveLength(0);
    fireEvent.click(bouton);
    await waitFor(() => expect(api.appels('/api/invoices/12/credit-note')).toHaveLength(1));
  });

  it('rien sans remboursement', async () => {
    ouvrir({ refund: null });
    expect(await screen.findByText('Facture FAC-2026-0012')).toBeInTheDocument();
    expect(screen.queryByTestId('remboursement-de-la-facture')).toBeNull();
  });
});

describe('InvoiceDetailDialog — la date et le moyen du règlement (TCK-3750)', () => {
  const paid_at = '2026-12-20T10:00:00+00:00';

  it.each([
    ['en ligne', 'wave', /^Payée le 20.*2026 par Wave\.$/],
    ['par carte', 'card', /^Payée le 20.*2026 par carte bancaire\.$/],
    ['à la main', null, /^Payée le 20(?!.* par ).*2026\.$/],
  ])('réglée %s', async (_cas, paid_online_by, texte) => {
    ouvrir({ paid_at, paid_online_by });
    expect(await screen.findByText(texte)).toBeInTheDocument();
  });

  it('payée avant que la date soit gardée : aucune date', async () => {
    ouvrir({ paid_at: null, paid_online_by: null });
    expect(await screen.findByText('Facture FAC-2026-0012')).toBeInTheDocument();
    expect(screen.queryByText(/^Payée le/)).toBeNull();
  });
});

describe('InvoiceDetailDialog — noter payée, et défaire l’erreur (P349.05)', () => {
  const PAYER = '/api/invoices/12/mark-paid';
  const REMETTRE = '/api/invoices/12/reopen';

  it('« Marquer payée » demande le moyen et la date : rien ne part à l’ouverture', async () => {
    const user = userEvent.setup();
    api.sur('POST', PAYER, { data: FACTURE });
    ouvrir({ status: 'draft', abilities: { ...AUCUN, mark_paid: true } });
    await user.click(await screen.findByRole('button', { name: t.markPaid }));
    expect(await screen.findByText(t.reglement.effetBrouillon)).toBeInTheDocument();
    expect(api.appels(PAYER)).toHaveLength(0);

    await user.click(screen.getByLabelText(/^Moyen de paiement/));
    await user.click(await screen.findByRole('option', { name: fr.payments.methods.check }));
    await user.click(screen.getByRole('button', { name: t.reglement.confirmer }));
    await waitFor(() => expect(api.appels(PAYER)).toHaveLength(1));
    // Le jour même ne part pas : l'API horodate à l'instant.
    expect(api.appels(PAYER)[0]!.corps).toEqual({ payment_method: 'check' });
    await waitFor(() => expect(screen.queryByText(t.reglement.effetBrouillon)).toBeNull());
  });

  it('« Remettre à payer » exige un motif, sur le droit que l’API rend ; le refus se lit dans le dialogue', async () => {
    const user = userEvent.setup();
    api.refuser('POST', REMETTRE, 422, { code: 'invoice.reopen_reconciled', message: 'Annulez d’abord le rapprochement.' });
    ouvrir({ abilities: { ...AUCUN, reopen: true } });
    await user.click(await screen.findByRole('button', { name: t.remettreAPayer.action }));
    const dialogue = (await screen.findByText(/garde son numéro/)).closest<HTMLElement>('[role="dialog"]')!;
    const confirmer = within(dialogue).getByRole('button', { name: t.remettreAPayer.action });
    expect(confirmer).toBeDisabled();
    await user.type(within(dialogue).getByLabelText(/Motif/), 'Mauvais client');
    await user.click(confirmer);
    expect(await within(dialogue).findByRole('alert')).toHaveTextContent('Annulez d’abord le rapprochement.');
    expect(api.appels(REMETTRE)[0]!.corps).toEqual({ reason: 'Mauvais client' });
  });

  it('sans le droit, une facture payée ne s’offre pas à remettre à payer', async () => {
    ouvrir({});
    expect(await screen.findByText('Facture FAC-2026-0012')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.remettreAPayer.action })).toBeNull();
  });
});
