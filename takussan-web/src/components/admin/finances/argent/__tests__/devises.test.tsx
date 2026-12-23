/**
 * Un total d'argent par devise (P258.03, TCK-3192) : la devise de l'agence d'abord, les autres à la
 * suite — « 300 000 F + 1 000,00 € » —, sur les tuiles, le registre et les impayés. Un loyer en euros
 * s'additionnait aux francs, et le total se lisait en francs.
 */
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminFinancesClient } from '@/app/(dashboard)/app/agency/finances/AdminFinancesClient';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

const ecran = vi.hoisted(() => ({ telephone: false }));

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/hooks/useMatchesMedia', () => ({ useMatchesMedia: (requete: string) => (/min-width|width >=/.test(requete) ? !ecran.telephone : ecran.telephone) }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: vi.fn() }) }));

const api = doublerLApi();
api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });

/** `francs` dans la devise de l'agence, `euros` à côté : la forme de l'API. */
const deux = (francs: number, euros: number) => ({ amount: francs, count: 2, other_currencies: [{ currency: 'EUR', amount: euros }] });

const texte = () => (document.body.textContent ?? '').replace(/[\s\u00a0\u202f]+/g, ' ');

beforeEach(() => {
  ecran.telephone = false;
  api.sur('GET', '/api/me/capabilities', { data: { agency_id: 1, capabilities: ['payouts.approve'] } });
  api.sur('GET', '/api/payments/history', {
    data: [],
    meta: {
      current_page: 1,
      last_page: 1,
      per_page: 20,
      total: 2,
      totals: {
        currency: 'XOF',
        count: 2,
        amount: 300_000,
        paid_amount: 300_000,
        remaining_amount: 200_000,
        deposits_count: 1,
        deposits_amount: 0,
        other_currencies: [{ currency: 'EUR', amount: 1_000, paid_amount: 1_000, remaining_amount: 900, deposits_amount: 600, deposit_refunds_amount: 0 }],
      },
    },
  });
  api.sur('GET', '/api/agencies/1/finance/summary', {
    data: {
      period: '2026-11',
      as_of: '2026-11-11',
      currency: 'XOF',
      collected: { amount: 300_000, count: 2, previous_amount: 200_000, other_currencies: [{ currency: 'EUR', amount: 1_000, previous_amount: 0 }] },
      overdue: { ...deux(250_000, 900), leases_count: 2, never_reminded_count: 0, by_age: { under_8: deux(1, 1), from_8_to_30: deux(1, 1), over_30: deux(1, 1) } },
      deposits_held: 0,
      deposits_held_other_currencies: [],
      payouts_awaiting_approval: { ...deux(80_000, 70), landlords_count: 1 },
      payouts_pending: deux(1, 1),
      payouts_open: { ...deux(81_000, 71), landlords_count: 1 },
      invoices_draft: deux(90_000, 120),
    },
  });
  const buckets = { '1_30': deux(200_000, 900), '31_60': deux(0, 0), '61_90': deux(0, 0), '90_plus': deux(0, 0) };
  api.sur('GET', '/api/agencies/1/finance/aging', {
    data: {
      as_of: '2026-11-11',
      group_by: 'tenant',
      currency: 'XOF',
      buckets,
      total: deux(200_000, 900),
      rows: [],
      deposits_held: { total: 150_000, other_currencies: [{ currency: 'EUR', amount: 600 }], by_landlord: [] },
    },
  });
});

const monter = (url: string) => rendre(<AdminFinancesClient canViewFinances canEmitFinances agencyId={1} />, { url });

describe('un total par devise (P258.03)', () => {
  it('les tuiles du mois disent les deux montants, et le compte au lieu d’un pourcentage d’une seule devise', async () => {
    monter('period=2026-11');

    for (const attendu of ['300 000 F + 1 000,00 €', '250 000 F + 900,00 €', '81 000 F + 71,00 €', '90 000 F + 120,00 €']) {
      await waitFor(() => expect(texte()).toContain(attendu));
    }
    expect(texte()).not.toMatch(/\+50\s?%/);
  });

  it('au téléphone, les tuiles abrégées aussi', async () => {
    ecran.telephone = true;
    monter('period=2026-11');

    await waitFor(() => expect(texte()).toContain('300 k F + 1 k €'));
  });

  it('le registre totalise par devise, cautions comprises', async () => {
    monter('tab=encaissements&period=2026-11');

    await screen.findByText(/^dont cautions/);
    expect(texte()).toContain('Total300 000 F + 1 000,00 €');
    expect(texte()).toContain('dont cautions 600,00 € (1)');
  });

  it('les impayés et les cautions détenues aussi, tranches comprises', async () => {
    monter('tab=impayes&period=2026-11');

    await waitFor(() => expect(texte()).toContain('200 000 F + 900,00 €'));
    expect(texte()).toContain('150 000 F + 600,00 €');
    await waitFor(() => expect(texte()).toContain('2 · 200 k F + 900 €'));
  });
});
