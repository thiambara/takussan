/**
 * TCK-594 (ADR-0039 §8) — les factures d'intervention, des deux côtés.
 *
 * Le prestataire lit SES factures et leur état, sans aucun geste. L'agence valide (refacturable ou
 * non), rejette avec un motif, ou fait payer une facture validée — et le
 * reversement créé s'ouvre pour suivre son approbation. Le dépassement du devis se lit avant le
 * geste. Le serveur juge tout ; ces tests gardent l'accord entre l'écran et lui.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import { ServiceProviderBillsTable } from '../ServiceProviderBillsTable';

const VALIDATE = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const REJECT = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const PAY = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const RECHARGE = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const PARAMS = vi.hoisted(() => [] as unknown[]);
const LISTE = vi.hoisted(() => ({
  current: { isLoading: false, isError: false, error: null, data: { data: [] as unknown[] } },
}));
vi.mock('@/lib/queries/payments', () => ({
  useServiceProviderBills: (params: unknown) => {
    PARAMS.push(params);
    return LISTE.current;
  },
  useValidateServiceProviderBill: () => VALIDATE,
  useRejectServiceProviderBill: () => REJECT,
  usePayServiceProviderBill: () => PAY,
  useRechargeServiceProviderBill: () => RECHARGE,
}));
const AUTH = vi.hoisted(() => ({ user: { id: 77, agency_id: 3 } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => AUTH }));
// TCK-2750 — le mode agence lit sa page dans l'adresse.
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const FACTURE = {
  id: 501,
  maintenance_request_id: 9,
  agency_id: 3,
  property_id: 1,
  provider_id: 77,
  reference_number: 'SPB-2026-0001',
  provider_reference: 'PLB-12',
  amount: 65000,
  currency: 'XOF',
  exceeds_quote: true,
  status: 'pending_validation',
  validated_at: null,
  rejection_reason: null,
  rechargeable_to_landlord: false,
  imputed_payout_id: null,
  created_at: '2026-10-01T10:00:00Z',
  // TCK-3135 (ADR-0139) — les gestes que l'API sert, policy et état compris.
  abilities: { validate: true, reject: true, pay: false, recharge: false },
};
const PAYABLE = { validate: false, reject: false, pay: true, recharge: false };

function avec(...factures: Record<string, unknown>[]) {
  LISTE.current = { isLoading: false, isError: false, error: null, data: { data: factures } };
}

describe('ServiceProviderBillsTable — factures d’intervention (TCK-594)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    PARAMS.length = 0;
    avec(FACTURE);
  });

  it('le prestataire lit ses factures, leur état et le motif d’un rejet, sans aucun geste', () => {
    avec(FACTURE, { ...FACTURE, id: 502, reference_number: 'SPB-2026-0002', status: 'rejected', rejection_reason: 'Pièce non posée.' });
    render(withIntl(<ServiceProviderBillsTable mode="provider" />));

    expect(PARAMS.at(-1)).toEqual({ provider_id: 77, page: 1, per_page: 20 });
    expect(screen.getByText('SPB-2026-0001')).toBeInTheDocument();
    expect(screen.getByText('Pièce non posée.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('TCK-3708 — l’agence lit qui a validé ou rejeté, quand l’API le nomme', () => {
    const decided_by = { id: 5, name: 'Awa Ndiaye' };
    avec(
      { ...FACTURE, id: 503, status: 'validated', decided_by },
      { ...FACTURE, id: 504, status: 'rejected', rejection_reason: 'Doublon.', decided_by },
      { ...FACTURE, id: 505, status: 'validated', decided_by: null },
    );
    render(withIntl(<ServiceProviderBillsTable mode="agency" />));
    expect(screen.getAllByText('Validée par Awa Ndiaye')).toHaveLength(1);
    expect(screen.getAllByText('Rejetée par Awa Ndiaye')).toHaveLength(1);
  });

  it('TCK-2677 — `titreMasque` : la section garde son nom pour les lecteurs d’écran, le titre ne s’affiche pas', () => {
    const { unmount } = render(withIntl(<ServiceProviderBillsTable mode="agency" />));
    expect(screen.getByRole('heading', { level: 2, name: 'Factures des prestataires' })).not.toHaveClass('sr-only');
    unmount();

    render(withIntl(<ServiceProviderBillsTable mode="agency" titreMasque />));
    const titre = screen.getByRole('heading', { level: 2, name: 'Factures des prestataires' });
    expect(titre).toHaveClass('sr-only');
    expect(screen.getByRole('region', { name: 'Factures des prestataires' })).toBeInTheDocument();
  });

  it('l’agence lit le dépassement du devis, puis valide en refacturant au bailleur', async () => {
    VALIDATE.mutateAsync.mockResolvedValue({ data: {} });
    render(withIntl(<ServiceProviderBillsTable mode="agency" />));

    expect(PARAMS.at(-1)).toEqual({ agency_id: 3, page: 1, per_page: 20, avecGestes: true });
    expect(screen.getByText('Dépasse le devis approuvé')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Refacturer au bailleur' }));
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }));

    await waitFor(() => expect(VALIDATE.mutateAsync).toHaveBeenCalledWith({ id: 501, rechargeable_to_landlord: true }));
  });

  // TCK-3704 (P314.03) — la facture naît refacturable : la case part de sa valeur, jamais de « non ».
  it.each([true, false])('sans toucher la case, valider garde la refacturation de la facture (%s)', async (rechargeable_to_landlord) => {
    avec({ ...FACTURE, rechargeable_to_landlord });
    VALIDATE.mutateAsync.mockResolvedValue({ data: {} });
    render(withIntl(<ServiceProviderBillsTable mode="agency" />));

    expect((screen.getByRole('checkbox', { name: 'Refacturer au bailleur' }) as HTMLInputElement).checked).toBe(rechargeable_to_landlord);
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }));
    await waitFor(() => expect(VALIDATE.mutateAsync).toHaveBeenCalledWith({ id: 501, rechargeable_to_landlord }));
  });

  it.each([
    [true, 'Ne plus refacturer au bailleur'],
    [false, 'Refacturer au bailleur'],
  ])('TCK-3704 — validée, la refacturation (%s) se corrige par « %s », si l’API l’accepte', async (rechargeable_to_landlord, geste) => {
    avec({ ...FACTURE, status: 'validated', rechargeable_to_landlord, abilities: { ...PAYABLE, recharge: true } });
    RECHARGE.mutateAsync.mockResolvedValue({ data: {} });
    const { unmount } = render(withIntl(<ServiceProviderBillsTable mode="agency" />));
    fireEvent.click(screen.getByRole('button', { name: geste }));
    await waitFor(() => expect(RECHARGE.mutateAsync).toHaveBeenCalledWith({ id: 501, rechargeable_to_landlord: !rechargeable_to_landlord }));
    unmount();

    avec({ ...FACTURE, status: 'validated', rechargeable_to_landlord, imputed_payout_id: 88, abilities: PAYABLE });
    render(withIntl(<ServiceProviderBillsTable mode="agency" />));
    expect(screen.queryByRole('button', { name: geste })).toBeNull();
  });

  it('un rejet exige son motif', async () => {
    REJECT.mutateAsync.mockResolvedValue({ data: {} });
    render(withIntl(<ServiceProviderBillsTable mode="agency" />));

    fireEvent.click(screen.getByRole('button', { name: 'Rejeter' }));
    const confirmer = screen.getByRole('button', { name: 'Confirmer le rejet' });
    expect(confirmer).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Motif du rejet'), { target: { value: ' Travaux non conformes ' } });
    fireEvent.click(confirmer);

    await waitFor(() => expect(REJECT.mutateAsync).toHaveBeenCalledWith({ id: 501, rejection_reason: 'Travaux non conformes' }));
  });

  // TCK-3797 (P331.02) — le prestataire lit ce motif sur SA facture.
  it.each([
    ['par « Annuler »', true],
    ['directement', false],
  ])('le motif écrit pour une facture ne passe pas à une autre, %s ; il se retrouve sur la sienne', (_cas, parAnnuler) => {
    avec(FACTURE, { ...FACTURE, id: 502, reference_number: 'SPB-2026-0002' });
    render(withIntl(<ServiceProviderBillsTable mode="agency" />));
    const rejeter = (reference: string) =>
      fireEvent.click(within(screen.getByText(reference).closest('tr')!).getByRole('button', { name: 'Rejeter' }));

    rejeter('SPB-2026-0001');
    fireEvent.change(screen.getByLabelText('Motif du rejet'), { target: { value: 'Pièce non posée' } });
    if (parAnnuler) fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));

    rejeter('SPB-2026-0002');
    expect(screen.getByLabelText('Motif du rejet')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Confirmer le rejet' })).toBeDisabled();

    rejeter('SPB-2026-0001');
    expect(screen.getByLabelText('Motif du rejet')).toHaveValue('Pièce non posée');
  });

  it('paie une facture validée, et ouvre le reversement créé', async () => {
    avec({ ...FACTURE, status: 'validated', exceeds_quote: false, abilities: PAYABLE });
    PAY.mutateAsync.mockResolvedValue({ data: { id: 31 } });
    const onPaid = vi.fn();
    render(withIntl(<ServiceProviderBillsTable mode="agency" onPaid={onPaid} />));

    fireEvent.click(screen.getByRole('button', { name: 'Payer le prestataire' }));

    await waitFor(() => expect(onPaid).toHaveBeenCalledWith(31));
    expect(PAY.mutateAsync).toHaveBeenCalledWith({ id: 501 });
    expect(screen.queryByText(/reversement du bailleur/)).toBeNull();
  });

  // TCK-3702 (P314.02) — retenir la somme au bailleur ne paie pas le prestataire : le geste reste offert, et la
  // ligne ne dit « imputée » que si un reversement l'a prise.
  it.each([
    ['à retenir', null, 'À retenir sur un reversement du bailleur', 'Imputée sur le reversement du bailleur'],
    ['imputée', 88, 'Imputée sur le reversement du bailleur', 'À retenir sur un reversement du bailleur'],
  ])('une facture refacturée se paie, et se dit « %s »', async (_etat, imputed_payout_id, dit, tait) => {
    avec({ ...FACTURE, status: 'validated', rechargeable_to_landlord: true, imputed_payout_id, abilities: PAYABLE });
    PAY.mutateAsync.mockResolvedValue({ data: { id: 32 } });
    render(withIntl(<ServiceProviderBillsTable mode="agency" />));

    expect(screen.getByText(dit)).toBeInTheDocument();
    expect(screen.queryByText(tait)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Payer le prestataire' }));
    await waitFor(() => expect(PAY.mutateAsync).toHaveBeenCalledWith({ id: 501 }));
  });

  it('TCK-3702 — payée, une facture refacturée dit encore ce que le bailleur doit supporter', () => {
    avec({ ...FACTURE, status: 'paid', rechargeable_to_landlord: true, abilities: { ...PAYABLE, pay: false } });
    render(withIntl(<ServiceProviderBillsTable mode="agency" />));
    expect(screen.getByText('À retenir sur un reversement du bailleur')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Payer le prestataire' })).toBeNull();
  });

  it('TCK-3135 — chaque geste suit `abilities`, jamais le statut : rien pour qui n’a pas `payouts.create`, ni sur sa propre facture', () => {
    avec(
      { ...FACTURE, abilities: { validate: false, reject: false, pay: false } },
      // Sans `abilities`, aucun geste (ADR-0139).
      { ...FACTURE, id: 504, abilities: undefined },
    );
    const { unmount } = render(withIntl(<ServiceProviderBillsTable mode="agency" />));
    expect(screen.queryByRole('button', { name: 'Valider' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rejeter' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Refacturer au bailleur' })).toBeNull();
    unmount();

    // Une clé par geste : rejeter sans valider (l'intervention n'est plus facturable).
    avec({ ...FACTURE, abilities: { validate: false, reject: true, pay: false } });
    render(withIntl(<ServiceProviderBillsTable mode="agency" />));
    expect(screen.getByRole('button', { name: 'Rejeter' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Valider' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Refacturer au bailleur' })).toBeNull();
  });

  it('TCK-3135 — un reversement déjà en cours : la facture validée n’offre plus « Payer le prestataire »', () => {
    avec({ ...FACTURE, status: 'validated', abilities: { validate: false, reject: false, pay: false } });
    render(withIntl(<ServiceProviderBillsTable mode="agency" />));
    expect(screen.getByText('SPB-2026-0001')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Payer le prestataire' })).toBeNull();
  });

  it('dit pourquoi le serveur refuse', async () => {
    const { ApiError } = await import('@/lib/api');
    VALIDATE.mutateAsync.mockRejectedValue(new ApiError(403, { message: 'Vous ne validez pas votre propre facture.', code: 'segregation.approve' }));
    render(withIntl(<ServiceProviderBillsTable mode="agency" />));

    fireEvent.click(screen.getByRole('button', { name: 'Valider' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Vous ne validez pas votre propre facture.');
  });
});
