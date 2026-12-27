/** TCK-3246 (P268.09) — les rapports disent la devise que l'API rend, et deux devises donnent deux montants. */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

import { chiffresDeLAgence, chiffresDeLAgent, chiffresDuBailleur, type ResumeDAgence } from '@/lib/rapports/chiffres';
import { apercusDuResume } from '@/lib/rapports/indicateurs';
import type { DashboardAgencySummary } from '@/lib/queries/dashboard-agency';
import type { TimeseriesPayload } from '@/lib/queries/dashboard';
import { withIntl } from '@/test/intl';

import { GraphiquesDuRapport } from '../ensemble/GraphiquesDuRapport';
import { devisesDeLaSerie, sommeDeLaSerie } from '../ensemble/series';
import { TuilesDuRapport } from '../TuilesDuRapport';

vi.mock('@/app/actions/alerts', () => ({
  createThresholdAlertAction: vi.fn(),
  deleteThresholdAlertAction: vi.fn(),
  updateThresholdAlertAction: vi.fn(),
  recipientCandidatesAction: vi.fn().mockResolvedValue({ ok: true, data: [] }),
}));
const { AlertList } = await import('../alertes/AlertList');

const texte = (n: Element | null | undefined) => n?.textContent?.replace(/\s/g, ' ') ?? '';

const resume = (finance: Record<string, unknown>, extra: Partial<ResumeDAgence> = {}): ResumeDAgence => ({
  properties: { total: 1, published: 1 },
  leases: { active: 1 },
  finance: { revenue_month: 0, overdue_count: 1, overdue_amount: 0, unpaid_rate_percent: null, ...finance },
  occupancy: { rate_percent: null },
  ...extra,
});

describe('TCK-3246 — les tuiles', () => {
  it('une agence en euros lit des euros', () => {
    const { container } = render(withIntl(<TuilesDuRapport chiffres={chiffresDeLAgence(resume({ revenue_month: 3000, overdue_amount: 700, currency: 'EUR' }))} />));
    expect(texte(container)).toMatch(/3 k €/);
    expect(texte(container)).toMatch(/700 €/);
    expect(texte(container)).not.toMatch(/\d F/);
  });

  it('deux devises : deux montants, y compris pour un indicateur choisi par l’agence', () => {
    const deux = { currency: 'XOF', other_currencies: [{ currency: 'EUR', revenue_month: 1000 }] };
    const { container, unmount } = render(withIntl(<TuilesDuRapport chiffres={chiffresDeLAgence(resume({ revenue_month: 100_000, ...deux }))} />));
    expect(texte(container)).toMatch(/100 k F \+ 1 k €/);
    unmount();
    const kpis = [{ metric: 'revenue_month', label: 'Encaissé', format: 'currency' as const, value: 100_000, currency: 'XOF', other_currencies: [{ currency: 'EUR', value: 1000 }] }];
    const configure = render(withIntl(<TuilesDuRapport chiffres={chiffresDeLAgence(resume({}, { kpis }))} />));
    expect(texte(configure.container)).toMatch(/100 k F \+ 1 k €/);
  });

  it('l’agent et le bailleur : le contexte suit la même règle', () => {
    const agent = chiffresDeLAgent({ finance: { commissions_month: 10, commissions_year: 90, currency: 'EUR' } as never }, undefined, false);
    const bailleur = chiffresDuBailleur({ finance: { cashflow_month: 0, expected_monthly: 0, currency: 'XOF', other_currencies: [{ currency: 'EUR', cashflow_month: 500, expected_monthly: 900 }] } as never });
    const { container } = render(withIntl(<TuilesDuRapport chiffres={[agent[0], bailleur.find((c) => c.cle === 'encaisse')!]} />));
    expect(texte(container)).toMatch(/10 €.*90 €.*500 €.*900 €/);
  });
});

describe('TCK-3246 — les graphiques', () => {
  const ts: TimeseriesPayload = {
    months: ['2026-11', '2026-12'],
    cashflow: [100_000, 200_000],
    expected: [300_000, 300_000],
    currency: 'XOF',
    other_currencies: [{ currency: 'EUR', cashflow: [400, 600], expected: [500, 500] }],
  };

  it('le total dit les deux devises, le tracé reste dans celle de l’agence, le tableau a une ligne par devise', () => {
    render(
      withIntl(
        <GraphiquesDuRapport
          moisEnCours="2026-12"
          series={[{ id: 'cashflow', mois: ts.months, valeurs: ts.cashflow as number[], attendu: ts.expected as number[], ...devisesDeLaSerie(ts, 'cashflow', 'expected') }]}
        />,
      ),
    );
    expect(texte(document.body)).toMatch(/300 k F \+ 1 k €/);
    expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toMatch(/200\sk\sF/);
    expect(document.querySelectorAll('[data-mois]')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Voir le tableau' }));
    const rangees = within(screen.getByRole('table')).getAllByRole('row').slice(1).map(texte);
    expect(rangees).toHaveLength(4);
    expect(rangees[0]).toMatch(/100 k F200 k F/);
    expect(rangees[2]).toMatch(/\(EUR\)400 €600 €/);
    expect(rangees[3]).toMatch(/\(EUR\)500 €500 €/);
  });

  it('une série toute en euros se trace en euros', () => {
    const eur: TimeseriesPayload = { months: ['2026-12'], commissions: [250], currency: 'EUR' };
    render(withIntl(<GraphiquesDuRapport moisEnCours={null} series={[{ id: 'commissions', mois: eur.months, valeurs: [250], ...devisesDeLaSerie(eur, 'commissions') }]} />));
    expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toMatch(/250\s€/);
    expect(texte(document.body)).not.toMatch(/\d F/);
  });

  it('une autre devise muette sur cette série n’ajoute pas de ligne, et la somme se dit par devise', () => {
    expect(devisesDeLaSerie({ ...ts, other_currencies: [{ currency: 'EUR', cashflow: [0, 0] }] }, 'cashflow')).toEqual({ devise: 'XOF' });
    expect(sommeDeLaSerie(ts, 'expected')).toEqual([
      { currency: 'XOF', montant: 600_000 },
      { currency: 'EUR', montant: 1000 },
    ]);
  });
});

it('TCK-3246 — l’aperçu des indicateurs porte les montants par devise, et les comptes tels quels', () => {
  const s = {
    properties: {},
    leases: { active: 2 },
    bookings: {},
    maintenance: {},
    occupancy: {},
    finance: { revenue_month: 100, commission_month: 5, overdue_amount: 0, overdue_count: 1, currency: 'EUR' },
  } as unknown as DashboardAgencySummary;
  expect(apercusDuResume(s)).toMatchObject({ revenue_month: [{ currency: 'EUR', montant: 100 }], leases_active: 2, overdue_count: 1 });
});

it('TCK-3246 — une alerte sur un montant dit son seuil et sa valeur dans la devise de l’agence', () => {
  const alerte = {
    id: 1, agency_id: 1, metric: 'overdue_amount', operator: '>' as const, threshold: 500, severity: 'warning' as const,
    is_enabled: true, cooldown_hours: 24, last_triggered_at: null, last_value: null, current_value: 700, currency: 'EUR',
  };
  render(withIntl(<AlertList initialAlerts={[alerte]} />));
  expect(texte(document.body)).toMatch(/500 €/);
  expect(texte(document.body)).toMatch(/700 €/);
  expect(texte(document.body)).not.toMatch(/\d F/);
});
