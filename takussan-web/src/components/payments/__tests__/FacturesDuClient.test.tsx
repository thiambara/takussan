/**
 * TCK-3205 (P257.07) — « Mes factures » de l'espace client : la liste des factures émises, la fiche en
 * lecture, « Payer en ligne » quand l'API l'accorde, et aucun geste de gestion. Sans facture, pas de section.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import { navigationDeTest } from '@/test/navigation-url';
import fr from '@/messages/fr.json';
import { FacturesDuClient } from '../locataire/FacturesDuClient';

const lecture = vi.hoisted(() => ({ liste: vi.fn(), fiche: vi.fn(), fournisseurs: vi.fn() }));
const mutation = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
vi.mock('@/lib/queries/payments', () => ({
  useInvoices: (params: unknown) => lecture.liste(params),
  useInvoice: (id: number | null) => lecture.fiche(id),
  useInvoiceSend: () => mutation,
  useInvoiceMarkPaid: () => mutation,
  useInvoiceReopen: () => mutation,
  useInvoiceCancel: () => mutation,
}));
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/hooks/usePaymentProviders', () => ({
  usePaymentProviders: (type: string, id: number | null) => {
    lecture.fournisseurs(type, id);
    return { providers: ['wave'] };
  },
}));
vi.mock('../PaymentProviderPicker', () => ({ PaymentProviderPicker: () => null }));
vi.mock('@/components/documents/BoutonTelechargement', () => ({ BoutonTelechargement: () => null }));

const FACTURE = { id: 12, reference_number: 'FAC-2026-0012', status: 'sent', kind: 'invoice', customer_id: 4, due_date: '2026-12-31', issue_date: '2026-12-01', subtotal: 100_000, total_amount: 100_000, currency: 'XOF' };
const DU_CLIENT = { send: false, mark_paid: false, cancel: false, pay: true };

function servir(lignes: object[], abilities = DU_CLIENT, meta = { last_page: 1 }) {
  lecture.liste.mockReturnValue({ data: { data: lignes, meta }, isLoading: false, isError: false, refetch: vi.fn() });
  lecture.fiche.mockImplementation((id: number | null) => ({ data: id ? { data: { ...FACTURE, abilities } } : undefined, isLoading: false, isError: false, error: null }));
}

const rendre = () => render(withIntl(<FacturesDuClient />));
const ouvrir = () => fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la facture FAC-2026-0012' }));

describe('FacturesDuClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navigationDeTest.reinitialiser();
  });

  it('TCK-3740 — ouvre la facture que désigne l’adresse d’un avis, et la fermer retire le paramètre', async () => {
    navigationDeTest.reinitialiser('invoice=12');
    servir([FACTURE]);
    rendre();
    const fiche = await screen.findByRole('dialog');
    expect(lecture.fiche).toHaveBeenLastCalledWith(12);
    fireEvent.keyDown(fiche, { key: 'Escape' });
    expect(navigationDeTest.requete()).toBe('');
    expect(lecture.fiche).toHaveBeenLastCalledWith(null);
  });

  it('liste les factures émises, sans brouillon ni avoir demandés à l’API', () => {
    servir([FACTURE]);
    rendre();
    expect(lecture.liste).toHaveBeenCalledWith({ status: ['sent', 'overdue', 'paid', 'cancelled'], page: 1, per_page: 10 });
    const section = screen.getByRole('region', { name: fr.payments.locataire.factures.titre });
    expect(within(section).getByText('FAC-2026-0012')).toBeInTheDocument();
    expect(within(section).getByText(fr.payments.invoiceStatus.sent)).toBeInTheDocument();
  });

  it('la fiche se paie en ligne, sans geste de gestion ni identifiant technique', async () => {
    servir([FACTURE]);
    rendre();
    ouvrir();
    const fiche = await screen.findByRole('dialog');
    expect(within(fiche).getByText(fr.payments.locataire.factures.description)).toBeInTheDocument();
    expect(within(fiche).getByRole('button', { name: fr.payments.gateway.button.payOnline })).toBeInTheDocument();
    for (const geste of [fr.payments.invoiceDetail.send, fr.payments.invoiceDetail.markPaid, fr.payments.invoiceDetail.cancelInvoice]) {
      expect(within(fiche).queryByRole('button', { name: geste })).toBeNull();
    }
    expect(within(fiche).queryByText('#4')).toBeNull();
    expect(lecture.fournisseurs).toHaveBeenLastCalledWith('invoices', 12);
  });

  it('une facture qui ne se paie plus n’offre pas le geste, et les fournisseurs ne sont pas lus', async () => {
    servir([FACTURE], { ...DU_CLIENT, pay: false });
    rendre();
    ouvrir();
    expect(within(await screen.findByRole('dialog')).queryByRole('button', { name: fr.payments.gateway.button.payOnline })).toBeNull();
    expect(lecture.fournisseurs).toHaveBeenLastCalledWith('invoices', null);
  });

  it('sans facture, aucune section ; une panne se dit et se réessaie', () => {
    servir([]);
    const { container, unmount } = rendre();
    expect(container).toBeEmptyDOMElement();
    unmount();
    const refetch = vi.fn();
    lecture.liste.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch });
    rendre();
    expect(screen.getByText(fr.payments.locataire.factures.erreur)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: fr.common.actions.retry }));
    expect(refetch).toHaveBeenCalled();
  });

  it('au-delà d’une page, on tourne', () => {
    servir([FACTURE], DU_CLIENT, { last_page: 2 });
    rendre();
    fireEvent.click(screen.getByRole('button', { name: fr.payments.customer.next }));
    expect(lecture.liste).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
  });
});
