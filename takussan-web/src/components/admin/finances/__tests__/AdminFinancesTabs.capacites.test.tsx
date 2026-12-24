/**
 * TCK-528 — sur `/app/agency/finances`, « Générer une facture » et « Créer un reversement » suivent
 * chacun LEUR capacité, comme dans `PaymentsTabs`.
 *
 * La page passe `canEmit` à tout admin d'agence ; un rôle personnalisé peut pourtant ne porter
 * qu'une des deux capacités, et l'API refuserait l'autre (`InvoicePolicy::create`,
 * `PayoutPolicy::create`). Ces tests gardent l'accord entre bouton et serveur, pas une sécurité.
 *
 * TCK-2659 — les gestes ont quitté la barre d'onglets pour l'en-tête de page (`useGestesDeLArgent`,
 * monté une fois par `AdminFinancesClient`) : le test rend la PAGE au bureau, ses lectures de
 * données simulées, et garde les mêmes accords.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminFinancesClient } from '@/app/(dashboard)/app/agency/finances/AdminFinancesClient';
import { useCan } from '@/hooks/useCan';
import { AccesAdminProvider } from '@/lib/access/acces-admin-contexte';
import fr from '@/messages/fr.json';
import { withIntl } from '@/test/intl';

vi.mock('@/hooks/useCan', () => ({ useCan: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/app/agency/finances',
  useSearchParams: () => new URLSearchParams(''),
}));

// Les lectures de la page : la synthèse et les encaissements. Les tables, les dialogues et le point
// du mois ont leurs propres tests ; ils tireraient ici leurs requêtes.
vi.mock('@/lib/queries/agency-reporting', () => ({
  useFinanceSummary: () => ({ data: undefined, isLoading: false, error: null }),
}));
vi.mock('@/lib/queries/payments', () => ({ usePaymentsHistory: () => ({ data: undefined }) }));
vi.mock('@/components/admin/finances/argent/PointDuMois', () => ({
  TuilesDuMois: () => null,
  AFaireEtDerniers: () => null,
  PointDuMoisTelephone: () => null,
  lienDOnglet: () => '/app/agency/finances',
}));
vi.mock('@/components/admin/finances/argent/EncaissementsAgence', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/admin/finances/argent/EncaissementsAgence')>()),
  EncaissementsAgence: () => null,
}));
vi.mock('@/components/payments/InvoicesTable', () => ({ InvoicesTable: () => null }));
vi.mock('@/components/payments/PayoutsTable', () => ({ PayoutsTable: () => null }));
vi.mock('@/components/payments/CreateInvoiceDialog', () => ({ CreateInvoiceDialog: () => null }));
vi.mock('@/components/payments/CreatePayoutDialog', () => ({ CreatePayoutDialog: () => null }));
vi.mock('@/components/payments/InvoiceDetailDialog', () => ({ InvoiceDetailDialog: () => null }));
vi.mock('@/components/payments/PayoutDetailDialog', () => ({ PayoutDetailDialog: () => null }));
vi.mock('@/components/admin/finances/OverduePaymentsTable', () => ({ OverduePaymentsTable: () => null }));
// TCK-2660 — l'onglet « Impayés » monte désormais le composant Impayés, et l'en-tête du registre lit
// son résumé (balance âgée) : hors du sujet de ce fichier, bouchonnés comme la table d'avant.
vi.mock('@/components/admin/finances/impayes/Impayes', () => ({ Impayes: () => null, useResumeDesImpayes: () => null }));

const FACTURER = fr.admin.finances.tabs.newInvoice;
const REVERSER = fr.admin.finances.tabs.newPayout;

function accorder(accordees: readonly string[], isLoading = false) {
  vi.mocked(useCan).mockImplementation((capability) => ({
    can: !isLoading && accordees.includes(capability),
    isLoading,
  }));
}

function rendre(canEmit = true) {
  return render(withIntl(<AdminFinancesClient canViewFinances canEmitFinances={canEmit} agencyId={1} />));
}

describe('Argent — boutons de création gardés par capacité (TCK-528)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lit exactement invoices.create, payouts.create et payouts.approve (TCK-594), plus payments.export pour l’export', () => {
    accorder([]);
    rendre();

    const lues = vi.mocked(useCan).mock.calls.map(([capability]) => capability);
    expect(new Set(lues)).toEqual(new Set(['invoices.create', 'payouts.create', 'payouts.approve', 'payments.export']));
  });

  it.each([[['payouts.create']], [['payouts.approve']]])('ne montre pas la file « À approuver » avec %j seule (TCK-594, P273.02)', (seule) => {
    accorder(seule);
    rendre();
    expect(screen.queryByRole('tab', { name: fr.admin.finances.tabs.toApprove })).not.toBeInTheDocument();
  });

  it('montre la file « À approuver » à qui peut vraiment approuver : payouts.approve et payouts.create', () => {
    accorder(['payouts.approve', 'payouts.create']);
    rendre();
    expect(screen.getByRole('tab', { name: fr.admin.finances.tabs.toApprove })).toBeInTheDocument();
  });

  it('propose les deux gestes à un admin d’agence qui porte les deux capacités', () => {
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

  it('ne propose rien quand la page refuse l’émission, même avec les capacités', () => {
    accorder(['invoices.create', 'payouts.create']);
    rendre(false);

    expect(screen.queryByRole('button', { name: FACTURER })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: REVERSER })).not.toBeInTheDocument();
    expect(screen.queryByTestId('finances-actions-loading')).not.toBeInTheDocument();
  });

  it('ne propose rien et réserve la place tant que les capacités chargent', () => {
    accorder(['invoices.create', 'payouts.create'], true);
    rendre();

    expect(screen.queryByRole('button', { name: FACTURER })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: REVERSER })).not.toBeInTheDocument();
    expect(screen.getByTestId('finances-actions-loading')).toBeInTheDocument();
  });

  it('retire le repère de chargement une fois les capacités arrivées', () => {
    accorder([]);
    rendre();

    expect(screen.queryByTestId('finances-actions-loading')).not.toBeInTheDocument();
  });

  // P281.05 (TCK-3475) — aucun bénéficiaire ne peut aboutir dans une agence individuelle.
  it.each([
    [true, 'n’offre pas « Créer un reversement » à l’hôte, qui garde les factures et ses prestataires'],
    [false, 'l’offre à l’admin d’une agence standard'],
  ])('espace individuel %s : %s', (espaceIndividuel) => {
    accorder(['invoices.create', 'payouts.create']);
    render(withIntl(<AccesAdminProvider acces={{ chemins: [], espaceIndividuel }}><AdminFinancesClient canViewFinances canEmitFinances agencyId={1} /></AccesAdminProvider>));

    expect(screen.queryAllByRole('button', { name: REVERSER })).toHaveLength(espaceIndividuel ? 0 : 1);
    expect(screen.getByRole('button', { name: FACTURER })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: fr.admin.finances.tabs.interventions })).toBeInTheDocument();
  });
});
