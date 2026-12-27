/**
 * TCK-3248 (P268.10) — la ligne « Loyer » de « Mon espace » dit l'impayé de chaque devise, jamais leur somme.
 * TCK-4073 — et le même total que la page « Paiements » (`GET /api/me/rent-summary`), pénalités comprises.
 */
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { useDetailDuLoyer, useRappelDuPersona } from '../useRappelDuPersona';

const api = doublerLApi();

function LigneLoyer() {
  return <p data-testid="loyer">{useDetailDuLoyer(useRappelDuPersona('locataire'))}</p>;
}

const ligne = (surcharge: Record<string, unknown> = {}) => ({ kind: 'rent', lease_payment_id: 1, due_date: '2026-10-05', days_late: 9, ...surcharge });

const resume = (surcharge: Record<string, unknown>) => {
  // L'impayé du tableau de bord : le loyer seul, sans sa pénalité.
  api.sur('GET', '/api/dashboard/me', { data: { role: 'tenant', metrics: { overdue_count: 1, overdue_amount: 300_000, currency: 'XOF' } } });
  api.sur('GET', '/api/me/rent-summary', {
    data: { currency: 'XOF', total_due: 0, parts: { payable_online: 0, payable_at_agency: 0 }, items: [], next_rent: null, schedule_state: 'due', lease: null, offline_payment: null, ...surcharge },
  });
};

describe('TCK-3248 — l’impayé du locataire par devise', () => {
  it('deux baux en retard, en francs et en euros : deux montants', async () => {
    resume({ total_due: 50_000, other_currencies: [{ currency: 'EUR', total_due: 700, payable_online: 0, payable_at_agency: 700 }], items: [ligne()] });
    rendre(<LigneLoyer />);
    expect(await screen.findByText(/50\s000\s.*\+ 700,00\s€/)).toBeInTheDocument();
    expect(screen.queryByText(/50\s700/)).toBeNull();
  });

  it('un impayé en euros seul se dit en euros', async () => {
    resume({ currency: 'EUR', total_due: 700, items: [ligne()] });
    rendre(<LigneLoyer />);
    expect((await screen.findByText(/700,00\s€/)).textContent).not.toMatch(/F/);
  });
});

describe('TCK-4073 — le même dû que la page « Paiements »', () => {
  it('un loyer en retard et sa pénalité : le total', async () => {
    resume({ total_due: 315_000, items: [ligne(), ligne({ kind: 'late_fee' })] });
    rendre(<LigneLoyer />);
    expect(await screen.findByText(/315\s000.*en retard/)).toBeInTheDocument();
  });

  it('des pénalités seules, sur des loyers payés : à régler, sans date ni retard', async () => {
    resume({ total_due: 67_750, items: [ligne({ kind: 'late_fee', days_late: null })] });
    rendre(<LigneLoyer />);
    expect(await screen.findByText(/67\s750.*à régler/)).toBeInTheDocument();
  });

  it('à jour : le prochain loyer, au reste dû', async () => {
    resume({ schedule_state: 'up_to_date', next_rent: { lease_id: 1, lease_payment_id: 3, due_date: '2026-12-05', amount: 150_000, charges_amount: 0, currency: 'XOF', payable_online: false } });
    rendre(<LigneLoyer />);
    expect(await screen.findByText(/150\s000.*5 déc/)).toBeInTheDocument();
  });
});
