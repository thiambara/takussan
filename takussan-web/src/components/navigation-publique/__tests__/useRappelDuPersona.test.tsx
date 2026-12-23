/** TCK-3248 (P268.10) — la ligne « Loyer » de « Mon espace » dit l'impayé de chaque devise, jamais leur somme. */
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { useDetailDuLoyer, useRappelDuPersona } from '../useRappelDuPersona';

const api = doublerLApi();

function LigneLoyer() {
  return <p data-testid="loyer">{useDetailDuLoyer(useRappelDuPersona('locataire'))}</p>;
}

const retard = (metrics: Record<string, unknown>) =>
  api.sur('GET', '/api/dashboard/me', { data: { role: 'tenant', metrics: { overdue_count: 2, ...metrics } } });

describe('TCK-3248 — l’impayé du locataire par devise', () => {
  it('deux baux en retard, en francs et en euros : deux montants', async () => {
    retard({ overdue_amount: 50_000, currency: 'XOF', other_currencies: [{ currency: 'EUR', overdue_amount: 700 }] });
    rendre(<LigneLoyer />);
    expect(await screen.findByText(/50\s000\s.*\+ 700,00\s€/)).toBeInTheDocument();
    expect(screen.queryByText(/50\s700/)).toBeNull();
  });

  it('un impayé en euros seul se dit en euros', async () => {
    retard({ overdue_amount: 700, currency: 'EUR' });
    rendre(<LigneLoyer />);
    expect((await screen.findByText(/700,00\s€/)).textContent).not.toMatch(/F/);
  });
});
