/**
 * Les écrans d'argent d'une agence nomment l'agence affichée dans CHAQUE lecture de l'historique, et dans leur export
 * (P258.01, TCK-3188) : sans `filter[agency_id]`, l'API ajoute les paiements personnels du lecteur, même faits
 * dans une autre agence.
 */
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminFinancesClient } from '@/app/(dashboard)/app/agency/finances/AdminFinancesClient';
import { DossierDImpaye } from '@/components/admin/finances/impayes/DossierDImpaye';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { PaymentHistoryRow } from '@/types/invoice';

const ecran = vi.hoisted(() => ({ telephone: false }));

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/hooks/useMatchesMedia', () => ({ useMatchesMedia: (requete: string) => (requete.includes('64rem') ? !ecran.telephone : ecran.telephone) }));

vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: vi.fn() }) }));

const HISTORIQUE = '/api/payments/history';

const RIEN = { amount: 0, count: 0 };
const SYNTHESE = {
  period: '2026-11', as_of: '2026-11-11', currency: 'XOF', collected: { ...RIEN, previous_amount: 0 },
  overdue: { ...RIEN, leases_count: 0, never_reminded_count: 0, by_age: { under_8: RIEN, from_8_to_30: RIEN, over_30: RIEN } },
  deposits_held: 0, payouts_awaiting_approval: { ...RIEN, landlords_count: 0 }, payouts_pending: RIEN,
  payouts_open: { ...RIEN, landlords_count: 0 }, invoices_draft: RIEN,
};
const BALANCE = {
  group_by: 'tenant', buckets: { '1_30': RIEN, '31_60': RIEN, '61_90': RIEN, '90_plus': RIEN }, total: RIEN, rows: [],
  deposits_held: { total: 0, by_landlord: [] },
};

const api = doublerLApi();
api.sur('GET', '/api/agencies/42/finance/summary', { data: SYNTHESE });
api.sur('GET', '/api/agencies/42/finance/aging', { data: BALANCE });
api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });

beforeEach(() => {
  ecran.telephone = false;
  api.sur('GET', '/api/me/capabilities', { data: { agency_id: 42, capabilities: ['payments.export'] } });
});

const agencesLues = () => [...new Set(api.appels(HISTORIQUE).map((a) => a.requete.get('filter[agency_id]')))];

describe.each([
  ['le point du mois, au bureau', false, 'period=2026-11'],
  ['le point du mois, au téléphone', true, 'period=2026-11'],
  ['le registre', false, 'tab=encaissements&period=2026-11'],
  ['les impayés, au bureau', false, 'tab=impayes'],
  ['les impayés, au téléphone', true, 'tab=impayes'],
  ['les échéances à relancer', false, 'tab=impayes&relance=file'],
])('%s', (_nom, telephone, url) => {
  it('chaque lecture de l’historique porte l’agence affichée', async () => {
    ecran.telephone = telephone;
    rendre(<AdminFinancesClient canViewFinances canEmitFinances agencyId={42} />, { url });
    await api.auRepos();

    expect(agencesLues()).toEqual(['42']);
  });
});

it('l’export du registre porte l’agence affichée', async () => {
  rendre(<AdminFinancesClient canViewFinances canEmitFinances agencyId={42} />, { url: 'tab=encaissements&period=2026-11' });

  const lien = await screen.findByRole('link', { name: /export/i });
  expect(new URL(lien.getAttribute('href')!, 'http://localhost').searchParams.get('filter[agency_id]')).toBe('42');
});

it('le dossier d’un impayé ne lit que les échéances dues à cette agence', async () => {
  const row = { source: 'lease', id: 5, amount: 1, currency: 'XOF', status: 'late', paid_amount: 0, remaining_amount: 1, lease_id: 3, payer: { id: 8, name: 'Awa Diop' } } as PaymentHistoryRow;
  rendre(<DossierDImpaye agencyId={42} row={row} url={null} />);
  await api.auRepos();

  expect(agencesLues()).toEqual(['42']);
});
