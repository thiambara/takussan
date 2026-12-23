/** TCK-3246 (P268.09) — l'accueil dit la devise que l'API rend, et deux devises donnent deux montants. */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { chiffresDuMois } from '@/lib/accueil/chiffres-du-mois';
import { lireLoyersDuMois } from '@/lib/accueil/loyers-du-mois';
import { withIntl } from '@/test/intl';

import { LoyersDuMois } from '../bailleur/LoyersDuMois';
import { CeMois } from '../CeMois';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const texte = (n: Element | null | undefined) => n?.textContent?.replace(/\s/g, ' ') ?? '';
const tuile = (cle: string) => [...document.querySelectorAll(`[data-chiffre="${cle}"]`)].map(texte);

describe('TCK-3246 — « Ce mois »', () => {
  const agence = (metrics: Record<string, unknown>) =>
    render(withIntl(<CeMois chiffres={chiffresDuMois({ persona: 'admin-agence', role: 'agency_admin', metrics, agenceStandard: true })} rapport={null} />));

  it('une agence en euros lit des euros', () => {
    agence({ revenue_month: 3000, overdue_amount: 700, overdue_count: 1, currency: 'EUR' });
    for (const t of tuile('encaisse')) expect(t).toMatch(/3 k €/);
    for (const t of tuile('impayes')) expect(t).toMatch(/700 €/);
  });

  it('deux devises : deux montants, jamais leur somme', () => {
    agence({ revenue_month: 100_000, overdue_amount: 0, overdue_count: 1, currency: 'XOF', other_currencies: [{ currency: 'EUR', revenue_month: 1000, overdue_amount: 700 }] });
    for (const t of tuile('encaisse')) expect(t).toMatch(/100 k F \+ 1 k €/);
    for (const t of tuile('impayes')) {
      expect(t).toMatch(/700 €/);
      expect(t).not.toMatch(/0 F/);
    }
  });

  it('un indicateur choisi par l’agence suit la même règle ; un compte n’a pas de devise', () => {
    const c = chiffresDuMois({
      persona: 'admin-agence',
      role: 'agency_admin',
      metrics: { commission_month: 10, leases_active: 4, currency: 'EUR' },
      kpis: [
        { metric: 'commission_month', label: 'Commissions', format: 'currency' },
        { metric: 'leases_active', label: 'Baux', format: 'number' },
      ],
      agenceStandard: true,
    });
    expect(c.map((x) => x.montants)).toEqual([[{ currency: 'EUR', montant: 10 }], undefined]);
  });

  it('le bailleur : l’attendu d’une autre devise se dit même sans attendu dans celle de l’agence', () => {
    render(
      withIntl(
        <CeMois
          chiffres={chiffresDuMois({
            persona: 'bailleur',
            role: 'owner',
            metrics: { cashflow_month: 0, expected_monthly: 0, overdue_amount: 0, currency: 'XOF', other_currencies: [{ currency: 'EUR', cashflow_month: 500, expected_monthly: 900 }] },
            agenceStandard: true,
          })}
          rapport={null}
        />,
      ),
    );
    expect(tuile('encaisse').at(-1)).toMatch(/500 €.*900 €/);
  });
});

describe('TCK-3246 — « Loyers du mois »', () => {
  it('chaque segment dit sa devise, puis l’autre', () => {
    const loyers = lireLoyersDuMois({
      rent_month: {
        received_count: 2,
        expected_count: 4,
        overdue_count: 1,
        upcoming_count: 1,
        received_amount: 100_000,
        overdue_amount: 50_000,
        upcoming_amount: 0,
        currency: 'XOF',
        other_currencies: [{ currency: 'EUR', received_amount: 1000, overdue_amount: 0, upcoming_amount: 700 }],
      },
    });
    render(withIntl(<LoyersDuMois loyers={loyers!} jour="2026-12-23" />));
    const dit = texte(screen.getByRole('region'));
    expect(dit).toMatch(/100 k F \+ 1 k €/);
    expect(dit).toMatch(/50 k F(?! \+)/);
    expect(dit).toMatch(/700 €/);
  });
});
