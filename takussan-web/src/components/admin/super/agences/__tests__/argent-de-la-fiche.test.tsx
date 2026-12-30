/** TCK-3246 (P268.09) — « Argent » de la fiche d'une agence : sa devise, puis chaque autre. */
import { expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';

import { rendre } from '@/test/rendu';

vi.mock('@/lib/queries/super-admin', async (original) => ({
  ...(await original<typeof import('@/lib/queries/super-admin')>()),
  fetchAdminAgencyMoney: vi.fn().mockResolvedValue({
    data: {
      currency: 'EUR',
      payments_30d: { count: 2, amount: '700.00', other_currencies: [{ currency: 'XOF', amount: '50000.00' }] },
      payouts: { pending_amount: '300.00', last_paid_at: null },
      credits_balance: 0,
      active_boosts: 0,
    },
  }),
}));

const { OngletArgent } = await import('../fiche/OngletsDeLaFiche');

it('l’encaissé et les reversements en attente gardent chaque devise à part', async () => {
  rendre(<OngletArgent agencyId={3} />);
  expect(await screen.findByText(/^700,00\s€ \+ 50\s000\sF/)).toBeInTheDocument();
  expect(screen.getByText(/^300,00\s€$/)).toBeInTheDocument();
});
