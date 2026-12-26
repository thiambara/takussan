/**
 * P268.01 (TCK-3234) — un loyer en euros au milieu des francs : le relevé, le carnet, la fiche et le
 * départ d'un bailleur disent un montant par devise, celle de l'agence d'abord, jamais leur somme.
 */
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OwnerStatementPanel } from '@/components/payments/OwnerStatementPanel';
import { RevenusDuBailleur } from '@/components/payments/bailleur/RevenusDuBailleur';
import type { OwnerProfileSummary } from '@/lib/queries/owners';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { OwnerStatement } from '@/types/invoice';

import { CarteDuBailleur } from '../carnet/pieces';
import { OwnersList } from '../OwnersList';
import { RetirerLeBailleur } from '../fiche/RetirerLeBailleur';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: vi.fn() }) }));

const api = doublerLApi();
api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });

const releve = {
  agency: { id: 1, name: 'Téranga' },
  landlord: { id: 9, name: 'Awa Sow', company_name: null },
  period: '2026-11',
  annual: false,
  period_start: '2026-11-01',
  period_end: '2026-11-30',
  currency: 'XOF',
  totals: { gross: 100_000, commission: 10_000, fees: 0, net: 90_000, paid_out: 0 },
  other_currencies: [{ currency: 'EUR', gross: 1_000, commission: 100, fees: 0, net: 900, paid_out: 0 }],
  balance: { remaining_to_pay: 90_000, as_of: '2026-11-30', other_currencies: [{ currency: 'EUR', remaining_to_pay: 900 }] },
  payouts: [],
  properties: [
    {
      property_id: 1, title: 'Villa', tenant_name: 'Ali', expected_rent: 0, collected: 0, commission: 0, fees: 0, net: 0,
      other_currencies: [{ currency: 'EUR', expected_rent: 1_000, collected: 1_000, commission: 100, fees: 0, net: 900 }],
      has_movements: true, month_status: 'paid', days_late: null,
    },
  ],
} as OwnerStatement;

const texte = () => (document.body.textContent ?? '').replace(/[\s\u00a0\u202f]+/g, ' ');

const depart = (balance: object, peut: boolean) =>
  api.sur('GET', '/api/owners/5/departure', {
    data: {
      blocking: { properties: 0, leases: 0, positive_balance: peut ? 0 : 1, upcoming_payouts: 0, unpaid_out_pieces: 0 },
      balance: { as_of: '2026-11-30', ...balance },
      can_depart: peut,
    },
  });

beforeEach(() => {
  api.sur('GET', '/api/owner-statements', { data: releve });
});

describe('les montants d’un bailleur, un par devise (P268.01)', () => {
  it('la page « Loyers » du bailleur : le solde, la ventilation et le bien', () => {
    rendre(
      <RevenusDuBailleur releve={releve} chargement={false} erreur={null} periode="2026-11" bailleurId={null} telechargement={{ telecharger: vi.fn(), enCours: null, erreur: null }} />,
    );
    expect(screen.getByTestId('reste-a-verser')).toHaveTextContent(/90.000.F \+ 900,00.€/);
    expect(texte()).toContain('+ 100 000 F + 1 000,00 €');
    expect(texte()).toContain('− 10 000 F − 100,00 €');
    // Le bien n'a qu'un loyer en euros : il se lit en euros, sans « 0 F », et compte parmi les loyers attendus.
    expect(document.querySelector('[data-slot="ligne-du-bien"]')).toHaveTextContent(/^VillaAli.*1.000,00.€$/);
    expect(texte()).toMatch(/1 loyer sur 1/);
    expect(texte()).not.toContain('101 000');
  });

  it('le relevé lu par l’agence', async () => {
    rendre(<OwnerStatementPanel landlordId={9} initialMonth="2026-11" />);
    await waitFor(() => expect(texte()).toMatch(/100 000 F CFA \+ 1 000,00 €/));
    expect(texte()).toMatch(/90 000 F CFA \+ 900,00 €/);
  });

  it('le carnet : un reste en euros seul n’est pas « tout est versé »', () => {
    const owner = {
      id: 1, agency_id: 1, user_id: 9, status: 'active', user: { id: 9, first_name: 'Awa', last_name: 'Sow', email: 'a@example.test' },
      remaining_to_pay: 0, collected_this_month: 0, other_currencies: [{ currency: 'EUR', remaining_to_pay: 900, collected_this_month: 1_000 }],
    } as unknown as OwnerProfileSummary;
    rendre(<CarteDuBailleur owner={owner} lienVersLaFiche={false} />);
    expect(document.querySelector('[data-slot="reste-a-verser"]')).toHaveTextContent(/^900,00.€$/);
  });

  it('P328.03 (TCK-3798) — le carnet d’une agence en euros : la tête, la carte et la rangée disent des euros', () => {
    const autres = [{ currency: 'XOF', remaining_to_pay: 45_000, collected_this_month: 50_000 }];
    const page = {
      data: [{
        id: 1, agency_id: 1, user_id: 9, status: 'active', user: { id: 9, first_name: 'Awa', last_name: 'Sow', email: 'a@example.test' },
        remaining_to_pay: 1_800, collected_this_month: 2_000, currency: 'EUR', other_currencies: autres,
      }],
      meta: {
        total: 1, current_page: 1, last_page: 1, per_page: 20,
        summary: { owners: 1, properties: 1, remaining_to_pay: 1_800, currency: 'EUR', other_currencies: [{ currency: 'XOF', remaining_to_pay: 45_000 }], with_remaining: 1, invitations: 0 },
      },
      links: { first: null, last: null, prev: null, next: null },
    } as never;
    rendre(<OwnersList agencyId={1} canInvite initialData={page} lienVersLaFiche lectureArgent />);

    expect(document.querySelector('[data-slot="reste-a-verser"]')).toHaveTextContent(/^1.800,00.€ \+ 45.000.F$/);
    const rangee = document.querySelector('[data-slot="rangee-du-bailleur"]');
    expect(rangee).toHaveTextContent(/2.000,00.€ \+ 50.000.F/);
    expect(rangee).toHaveTextContent(/1.800,00.€ \+ 45.000.F/);
    expect(texte()).toContain('1 800,00 € + 45 000 F à verser');
    expect(texte()).not.toMatch(/1 800 F|2 000 F/);
  });

  it('le départ : le solde en euros bloque, un trop-versé en francs ne le compense pas', async () => {
    depart({ remaining_to_pay: -5_000, other_currencies: [{ currency: 'EUR', remaining_to_pay: 900 }] }, false);
    rendre(<RetirerLeBailleur ownerProfileId={5} nom="Awa Sow" devise="XOF" open onOpenChange={vi.fn()} />);
    expect(await screen.findByTestId('raisons-du-depart')).toHaveTextContent(/900,00.€/);
    expect(screen.getByTestId('raisons-du-depart')).not.toHaveTextContent(/5.000/);
  });

  it('le départ : un trop-versé dans deux devises se recouvre dans chacune', async () => {
    depart({ remaining_to_pay: -5_000, other_currencies: [{ currency: 'EUR', remaining_to_pay: -20 }] }, true);
    rendre(<RetirerLeBailleur ownerProfileId={5} nom="Awa Sow" devise="XOF" open onOpenChange={vi.fn()} />);
    await waitFor(() => expect(texte()).toContain('5 000 F + 20,00 €'));
  });
});
