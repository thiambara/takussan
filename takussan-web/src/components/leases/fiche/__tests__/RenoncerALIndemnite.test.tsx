import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { Lease } from '@/types/lease';
import { EarlyTerminationBanner } from '../../EarlyTerminationBanner';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const BAIL = {
  id: 1,
  status: 'terminating',
  type: 'residential_rent',
  currency: 'XOF',
  early_termination_effective_date: '2026-12-01',
  early_termination_penalty_amount: 400000,
  early_termination_invoice_id: 42,
  abilities: { waive_exit_penalty: true },
} as unknown as Lease;

/** P355.02 (TCK-4053) — « Renoncer à l’indemnité », au bandeau du préavis, selon le droit que l'API rend. */
describe('EarlyTerminationBanner — renoncer à l’indemnité', () => {
  const api = doublerLApi();
  const monter = (bail: Lease) =>
    rendre(
      <ToastProvider>
        <EarlyTerminationBanner lease={bail} canCancel={false} />
      </ToastProvider>,
    );

  it('dit l’effet, exige un motif, garde un refus dans le dialogue, puis envoie le geste et ferme', async () => {
    const user = userEvent.setup();
    api.refuser('POST', '/api/leases/1/early-termination/waive-penalty', 422, { code: 'lease.exit_penalty_paid', message: 'L’indemnité est déjà réglée.' });
    monter(BAIL);

    await user.click(screen.getByRole('button', { name: 'Renoncer à l’indemnité' }));
    const dialogue = await screen.findByRole('dialog');
    expect(dialogue).toHaveTextContent(/n’est plus à payer/);
    const confirmer = within(dialogue).getByRole('button', { name: 'Renoncer' });
    expect(confirmer).toBeDisabled();
    await user.type(within(dialogue).getByLabelText(/Motif/), 'Accord amiable');
    await user.click(confirmer);
    expect(await within(dialogue).findByText('L’indemnité est déjà réglée.')).toBeInTheDocument();

    api.sur('POST', '/api/leases/1/early-termination/waive-penalty', { data: BAIL });
    await user.click(confirmer);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.appels('/api/leases/1/early-termination/waive-penalty')[0].corps).toEqual({ reason: 'Accord amiable' });
  });

  it('sans le droit rien n’est offert, et l’indemnité abandonnée se dit', () => {
    monter({ ...BAIL, early_termination_penalty_waived_at: '2026-11-03T10:00:00Z', abilities: { waive_exit_penalty: false } } as unknown as Lease);
    expect(screen.queryByRole('button', { name: 'Renoncer à l’indemnité' })).not.toBeInTheDocument();
    expect(screen.getByText(/Abandonnée le/)).toBeInTheDocument();
  });
});
