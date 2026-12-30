/**
 * TCK-528 — « Générer une facture » et « Créer un reversement » suivent chacun LEUR capacité.
 *
 * L'API juge désormais `invoices.create` et `payouts.create` sur le profil actif
 * (`InvoicePolicy::create`, `PayoutPolicy::create`). Le bouton ne fait que ne pas proposer un geste
 * qui rendrait 403 : ces tests gardent l'accord entre les deux, pas une sécurité.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import { useCan } from '@/hooks/useCan';
import { AccesAdminProvider } from '@/lib/access/acces-admin-contexte';
import fr from '@/messages/fr.json';
import { PaymentsTabs } from '../PaymentsTabs';

vi.mock('@/hooks/useCan', () => ({ useCan: vi.fn() }));

const ONGLET = vi.hoisted(() => ({ current: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(ONGLET.current),
}));
const AUTH = vi.hoisted(() => ({ current: { user: { id: 9, roles: ['agent'] as string[] } } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => AUTH.current }));
vi.mock('../OwnerStatementPanel', () => ({ OwnerStatementPanel: () => <p>relevé de gérance</p> }));
vi.mock('../ReprisesEnCours', () => ({ ReprisesEnCours: () => <p>reprises en cours</p> }));
vi.mock('../ServiceProviderBillsTable', () => ({ ServiceProviderBillsTable: () => null }));

// Les tables et les dialogues ont leurs propres tests ; ils tireraient ici leurs requêtes.
vi.mock('../PaymentsHistoryFilters', () => ({ PaymentsHistoryFilters: () => null }));
vi.mock('../PaymentsHistoryTable', () => ({ PaymentsHistoryTable: () => null }));
vi.mock('../InvoicesTable', () => ({ InvoicesTable: () => null }));
vi.mock('../PayoutsTable', () => ({ PayoutsTable: () => null }));
vi.mock('../CreateInvoiceDialog', () => ({ CreateInvoiceDialog: () => null }));
vi.mock('../CreatePayoutDialog', () => ({ CreatePayoutDialog: () => null }));
vi.mock('../InvoiceDetailDialog', () => ({ InvoiceDetailDialog: () => null }));
vi.mock('../PayoutDetailDialog', () => ({ PayoutDetailDialog: () => null }));

const FACTURER = fr.payments.actions.createInvoice;
const REVERSER = fr.payments.actions.createPayout;

function accorder(accordees: readonly string[], isLoading = false) {
  vi.mocked(useCan).mockImplementation((capability) => ({
    can: !isLoading && accordees.includes(capability),
    isLoading,
  }));
}

function rendre() {
  return render(withIntl(<PaymentsTabs />));
}

describe('PaymentsTabs — boutons de création gardés par capacité (TCK-528)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ONGLET.current = '';
    AUTH.current = { user: { id: 9, roles: ['agent'] } };
  });

  it('ne montre les factures des prestataires qu’à qui tient payouts.create (TCK-594)', () => {
    accorder(['payouts.approve']);
    const { unmount } = rendre();
    expect(screen.queryByRole('tab', { name: fr.payments.tabs.bills })).not.toBeInTheDocument();
    unmount();

    accorder(['payouts.create']);
    rendre();
    expect(screen.getByRole('tab', { name: fr.payments.tabs.bills })).toBeInTheDocument();
  });

  it('montre les reprises en cours à qui tient payouts.create, et à lui seul (TCK-4012)', () => {
    ONGLET.current = 'tab=payouts';
    accorder(['payouts.approve']);
    const { unmount } = rendre();
    expect(screen.queryByText('reprises en cours')).not.toBeInTheDocument();
    unmount();

    accorder(['payouts.create']);
    rendre();
    expect(screen.getByText('reprises en cours')).toBeInTheDocument();
  });

  it('montre le relevé de gérance au bailleur, à côté de ses versements (TCK-594)', () => {
    ONGLET.current = 'tab=payouts';
    accorder([]);
    const { unmount } = rendre();
    expect(screen.queryByText('relevé de gérance')).not.toBeInTheDocument();
    unmount();

    AUTH.current = { user: { id: 42, roles: ['owner'] } };
    rendre();
    expect(screen.getByText('relevé de gérance')).toBeInTheDocument();
  });

  it('lit exactement invoices.create, payouts.create et payouts.approve (TCK-594)', () => {
    accorder([]);
    rendre();

    const lues = vi.mocked(useCan).mock.calls.map(([capability]) => capability);
    expect(new Set(lues)).toEqual(new Set(['invoices.create', 'payouts.create', 'payouts.approve']));
  });

  it.each([[['payouts.create']], [['payouts.approve']]])('ne montre pas la file « À approuver » avec %j seule (TCK-594, P273.02)', (seule) => {
    ONGLET.current = 'tab=approvals';
    accorder(seule);
    rendre();
    expect(screen.queryByRole('tab', { name: fr.payments.tabs.approvals })).not.toBeInTheDocument();
  });

  it('montre la file « À approuver » à qui peut vraiment approuver : payouts.approve et payouts.create', () => {
    accorder(['payouts.approve', 'payouts.create']);
    rendre();
    expect(screen.getByRole('tab', { name: fr.payments.tabs.approvals })).toBeInTheDocument();
  });

  it('propose les deux gestes à qui porte les deux capacités (agent, admin d’agence)', () => {
    accorder(['invoices.create', 'payouts.create']);
    rendre();

    expect(screen.getByRole('button', { name: FACTURER })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: REVERSER })).toBeInTheDocument();
  });

  it('ne propose que la facture à un rôle qui ne porte pas payouts.create', () => {
    accorder(['invoices.create']);
    rendre();

    expect(screen.getByRole('button', { name: FACTURER })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: REVERSER })).not.toBeInTheDocument();
  });

  it('ne propose que le reversement à un rôle qui ne porte pas invoices.create', () => {
    accorder(['payouts.create']);
    rendre();

    expect(screen.queryByRole('button', { name: FACTURER })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: REVERSER })).toBeInTheDocument();
  });

  it('ne propose rien à un membre d’agence sans ces capacités (propriétaire)', () => {
    // Le propriétaire porte `properties.update_own` : « avoir une capacité » ne suffit plus.
    accorder(['properties.update_own']);
    rendre();

    expect(screen.queryByRole('button', { name: FACTURER })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: REVERSER })).not.toBeInTheDocument();
  });

  it('ne propose rien et réserve la place tant que les capacités chargent', () => {
    accorder(['invoices.create', 'payouts.create'], true);
    rendre();

    expect(screen.queryByRole('button', { name: FACTURER })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: REVERSER })).not.toBeInTheDocument();
    expect(screen.getByTestId('payments-actions-loading')).toBeInTheDocument();
  });

  it('retire le repère de chargement une fois les capacités arrivées', () => {
    accorder([]);
    rendre();

    expect(screen.queryByTestId('payments-actions-loading')).not.toBeInTheDocument();
  });

  // P281.05 (TCK-3475) — aucun bénéficiaire ne peut aboutir dans une agence individuelle.
  it.each([
    [true, 'n’offre pas « Créer un reversement » à l’hôte, qui garde les factures et ses prestataires'],
    [false, 'l’offre à l’admin d’une agence standard'],
  ])('espace individuel %s : %s', (espaceIndividuel) => {
    accorder(['invoices.create', 'payouts.create']);
    AUTH.current = { user: { id: 9, roles: ['agency_admin', 'owner'] } };
    render(withIntl(<AccesAdminProvider acces={{ chemins: [], espaceIndividuel }}><PaymentsTabs /></AccesAdminProvider>));

    expect(screen.queryAllByRole('button', { name: REVERSER })).toHaveLength(espaceIndividuel ? 0 : 1);
    expect(screen.getByRole('button', { name: FACTURER })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: fr.payments.tabs.bills })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: fr.payments.tabs.payouts })).toBeInTheDocument();
  });
});
