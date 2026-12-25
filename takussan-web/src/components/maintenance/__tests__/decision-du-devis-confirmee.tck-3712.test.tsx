import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { withIntl } from '@/test/intl';
import type { MaintenanceRequest } from '@/types/maintenance';

const apiRequest = vi.fn();
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  apiRequest: (...a: unknown[]) => apiRequest(...a),
}));

import { ApiError } from '@/lib/api';
import { QuoteActions } from '../QuoteActions';

/** TCK-3712 (P314.07) — la décision d'un devis se confirme en redisant le montant, et se reprend avant les travaux. */
const MONTANT = /485\s000\sF/u;

function monter(status: string, abilities: Record<string, boolean>) {
  const request = { id: 42, status, quote_amount: 485000, quote_currency: 'XOF', abilities } as unknown as MaintenanceRequest;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(withIntl(<QueryClientProvider client={client}><QuoteActions request={request} /></QueryClientProvider>));
}

beforeEach(() => {
  apiRequest.mockReset();
  apiRequest.mockResolvedValue({ data: {} });
});

describe('QuoteActions — confirmer, puis reprendre (TCK-3712)', () => {
  it('« Approuver le devis » n’envoie rien : la feuille redit le montant, et son bouton envoie', async () => {
    monter('quote_submitted', { can_decide_quote: true });
    fireEvent.click(screen.getByRole('button', { name: 'Approuver le devis' }));
    const feuille = await screen.findByRole('dialog');
    expect(feuille.querySelector('[data-slot="montant-a-confirmer"]')!.textContent).toMatch(MONTANT);
    expect(apiRequest).not.toHaveBeenCalled();

    fireEvent.click(within(feuille).getByRole('button', { name: /^Confirmer : 485\s000/u }));
    await waitFor(() => expect(apiRequest.mock.calls.map((c) => c[0])).toEqual(['/api/maintenance-requests/42/quote/approve']));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('« Refuser le devis » redit le montant au-dessus du motif', async () => {
    monter('quote_submitted', { can_decide_quote: true });
    fireEvent.click(screen.getByRole('button', { name: 'Refuser le devis' }));
    expect(within(await screen.findByRole('dialog')).getByText(/^Devis de 485\s000/u)).toBeTruthy();
  });

  it('« Reprendre la décision » se confirme ; un 409 (travaux commencés) se lit dans la feuille', async () => {
    apiRequest.mockRejectedValue(new ApiError(409, { message: 'Les travaux ont commencé.', code: 'maintenance.works_started' }));
    monter('approved', { can_reopen_quote: true });
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre la décision' }));
    const feuille = await screen.findByRole('dialog');
    expect(apiRequest).not.toHaveBeenCalled();
    fireEvent.click(within(feuille).getByRole('button', { name: 'Reprendre la décision' }));
    expect(await within(feuille).findByRole('alert')).toBeTruthy();
    expect(apiRequest.mock.calls[0]![0]).toBe('/api/maintenance-requests/42/quote/reopen');
  });

  it('sans `can_reopen_quote`, la décision ne se reprend pas', () => {
    monter('in_progress', { can_reopen_quote: false, can_view_quote_pdf: true });
    expect(screen.queryByRole('button', { name: 'Reprendre la décision' })).toBeNull();
  });
});
