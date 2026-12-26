import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { EarlyTerminationDialog } from '../EarlyTerminationDialog';
import frMessages from '@/messages/fr.json';
import type { Lease } from '@/types/lease';

const mutateAsync = vi.fn().mockResolvedValue({ data: { id: 1 } });

vi.mock('@/lib/queries/leases', () => ({
  useRequestEarlyTermination: () => ({ mutateAsync, isPending: false }),
}));

// The component uses our shadcn `<DatePicker>` (button + popover). Exposing
// the underlying ISO date through a button is not testable via the same DOM
// assertions as a native `<input type="date">`, so for these state-level
// tests we shim the picker into a native date input that proxies the
// controlled value through `onValueChange`.
vi.mock('@/components/ui/date-picker', () => ({
  DatePicker: ({
    id,
    value,
    onValueChange,
    min,
  }: {
    id?: string;
    value?: string;
    onValueChange: (v: string) => void;
    min?: string;
  }) => (
    <input
      id={id}
      type="date"
      data-min={min}
      value={value ?? ''}
      onChange={(e) => onValueChange(e.target.value)}
    />
  ),
}));

function makeLease(overrides: Partial<Lease> = {}): Lease {
  return {
    id: 1,
    property_id: 10,
    landlord_id: 20,
    tenant_id: 30,
    agency_id: null,
    booking_id: null,
    renewed_from_lease_id: null,
    reference_number: 'LS-EARLY',
    type: 'residential_rent',
    status: 'active',
    start_date: new Date(Date.now() - 1000 * 60 * 60 * 24 * 180).toISOString().slice(0, 10),
    end_date: new Date(Date.now() + 1000 * 60 * 60 * 24 * 180).toISOString().slice(0, 10),
    renewal_date: null,
    monthly_rent: 400_000,
    sale_price: null,
    currency: 'XOF',
    deposit_amount: 800_000,
    deposit_refunded_amount: null,
    deposit_refunded_at: null,
    deposit_refund_reason: null,
    commission_amount: null,
    commission_rate: null,
    payment_frequency: 'monthly',
    payment_day: 5,
    terms: null,
    special_conditions: null,
    signed_at: '2026-01-01T00:00:00Z',
    terminated_at: null,
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function withProviders(node: React.ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="fr" messages={frMessages}>
        {node}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('<EarlyTerminationDialog>', () => {
  it('defaults effective_date to today + notice_period_days (30)', () => {
    render(withProviders(<EarlyTerminationDialog open onOpenChange={() => {}} lease={makeLease()} />));

    const input = document.getElementById('et-effective') as HTMLInputElement;
    const expected = new Date();
    expected.setDate(expected.getDate() + 30);
    expect(input.value).toBe(expected.toISOString().slice(0, 10));
  });

  it('shows live penalty estimate (2 months x rent)', () => {
    render(withProviders(<EarlyTerminationDialog open onOpenChange={() => {}} lease={makeLease()} />));

    const estimate = screen.getByTestId('penalty-estimate');
    expect(estimate).toHaveTextContent('2 mois');
    // 2 x 400000 = 800000. Number.toLocaleString() follows the jsdom
    // runtime locale (en-US in CI), so accept either '800,000' or '800 000'.
    expect(estimate.textContent ?? '').toMatch(/800[\s,]?000/);
  });

  it('estimates on the penalty months the API exposes for the lease (P98.05)', () => {
    render(
      withProviders(
        <EarlyTerminationDialog
          open
          onOpenChange={() => {}}
          lease={makeLease({ early_termination_penalty_months: 3 })}
        />,
      ),
    );

    const estimate = screen.getByTestId('penalty-estimate');
    expect(estimate).toHaveTextContent('3 mois');
    expect(estimate.textContent ?? '').toMatch(/1[\s,\u202f]?200[\s,\u202f]?000/);
  });

  it('sans date de fin : dit qu’aucune indemnité ne s’applique, sans promettre d’estimation (TCK-3863)', () => {
    render(
      withProviders(
        <EarlyTerminationDialog
          open
          onOpenChange={() => {}}
          lease={makeLease({ end_date: null, early_termination_penalty_months: 2, early_termination_penalty_applies: false })}
        />,
      ),
    );

    expect(screen.getByTestId('no-penalty')).toHaveTextContent('Aucune indemnité : ce bail n’a pas de date de fin, seul le préavis s’applique.');
    expect(screen.queryByTestId('penalty-estimate')).toBeNull();
    expect(screen.queryByText(/pénalité estimée/i)).toBeNull();
  });

  it('avec une date de fin : l’estimation, et pas cette phrase (TCK-3863)', () => {
    render(withProviders(<EarlyTerminationDialog open onOpenChange={() => {}} lease={makeLease({ early_termination_penalty_applies: true })} />));

    expect(screen.getByTestId('penalty-estimate')).toBeInTheDocument();
    expect(screen.queryByTestId('no-penalty')).toBeNull();
  });

  it('disables submit when effective_date is below the notice minimum', () => {
    render(withProviders(<EarlyTerminationDialog open onOpenChange={() => {}} lease={makeLease()} />));

    const input = document.getElementById('et-effective') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '2020-01-01' } });

    const submit = screen.getByRole('button', { name: /Confirmer la résiliation/i });
    expect(submit).toBeDisabled();
  });

  it('submits the request with the date and reason payload', async () => {
    mutateAsync.mockClear();
    render(withProviders(<EarlyTerminationDialog open onOpenChange={() => {}} lease={makeLease()} />));

    const reason = document.getElementById('et-reason') as HTMLTextAreaElement;
    fireEvent.change(reason, { target: { value: 'Tenant relocation' } });

    fireEvent.click(screen.getByRole('button', { name: /Confirmer la résiliation/i }));

    expect(mutateAsync).toHaveBeenCalledTimes(1);
    expect(mutateAsync.mock.calls[0][0]).toMatchObject({
      reason: 'Tenant relocation',
    });
    expect(mutateAsync.mock.calls[0][0].effective_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('sur une vente : « Annuler la vente », sans bail, ni résiliation, ni indemnité (TCK-3780)', () => {
    render(withProviders(<EarlyTerminationDialog open onOpenChange={() => {}} lease={makeLease({ type: 'sale' })} />));

    const dialogue = screen.getByRole('dialog', { name: frMessages.lease.early_termination.sale.dialog_title });
    expect(dialogue).toHaveTextContent('Délai minimum : 30 jours');
    expect(dialogue.textContent ?? '').not.toMatch(/\bbail\b|résiliation|préavis|pénalité/i);
    expect(screen.queryByTestId('penalty-estimate')).toBeNull();
  });
});
