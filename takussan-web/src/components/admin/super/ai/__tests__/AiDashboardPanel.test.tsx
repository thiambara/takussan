import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { AdminAiDashboardResponse } from '@/types/super-admin';
import { AiDashboardPanel } from '../AiDashboardPanel';

/** TCK-2385 — l'onglet Coûts ; TCK-3078 : sous le harnais (ADR-0140), montants F CFA d'abord, le dollar en infobulle. */

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/ai/costs',
}));

const api = doublerLApi();
const OPERATEUR = { compte: { utilisateur: { id: 1, roles: ['super_admin'] } }, gestes: SUPER_ADMIN } as const;

function servir(data: AdminAiDashboardResponse['data']) {
  api.sur('GET', '/api/admin/ai/dashboard', { data });
}

describe('coûts IA (TCK-2385, TCK-3078)', () => {
  it('montre le dernier score d’évaluation de chaque usage, et le taux d’acceptation', async () => {
    servir({
      days: [],
      acceptance: { 'essai.extraction': { decided: 4, accepted: 3, edited: 0, rejected: 1, rate: 0.75 } },
      baselines: { 'essai.extraction': { global: 0.9, fields: { titre: 1 }, model: 'anthropic/modele-a', prompt_version: 2, updated_at: '2026-10-20T03:00:00+00:00' } },
      today: { spent_usd: '12.5', daily_budget_usd: '8.33' },
      usd_to_xof: '600',
    });
    rendre(<AiDashboardPanel />, OPERATEUR);

    const table = await screen.findByRole('table', { name: 'Dernier score d’évaluation par usage' });
    const ligne = within(table).getByRole('row', { name: /essai\.extraction/ });
    expect(ligne).toHaveTextContent('0,90');
    expect(ligne).toHaveTextContent('anthropic/modele-a');
    expect(ligne).toHaveTextContent(/2026/);
    expect(screen.getByRole('table', { name: 'Taux d’acceptation des suggestions' })).toHaveTextContent('75 %');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('AC10 — un coût minuscule ne se lit pas 0 ; F CFA d’abord, le dollar en infobulle', async () => {
    servir({
      days: [{ date: '2026-10-31', usage_key: 'essai.extraction', calls: 1, cost_usd: '0.00000000004', avg_duration_ms: 100, errors: 0, refusals: 0, failovers: 0, cache_hits: 0, provider_rejections: 0 }],
      acceptance: {},
      baselines: {},
      today: { spent_usd: '0.00000000004', daily_budget_usd: null },
      usd_to_xof: '600',
    });
    rendre(<AiDashboardPanel />, OPERATEUR);

    const ligne = await screen.findByRole('row', { name: /essai\.extraction/ });
    expect(within(ligne).getByText(/^0,000000024\s*F\s*CFA$/)).toHaveAttribute('title', '$0.00000000004');
  });

  it('compte à part les réponses d’un modèle sans tarif, sans accuser le fournisseur (P274.06)', async () => {
    servir({
      days: [{ date: '2026-10-31', usage_key: 'essai.extraction', calls: 3, cost_usd: '0', avg_duration_ms: 100, errors: 0, refusals: 0, failovers: 0, cache_hits: 0, provider_rejections: 0, unpriced_calls: 3 }],
      acceptance: {}, baselines: {}, today: { spent_usd: '0', daily_budget_usd: null }, usd_to_xof: '600',
    });
    rendre(<AiDashboardPanel />, OPERATEUR);

    expect(await screen.findByRole('status')).toHaveTextContent('Modèle sans tarif : son coût n’est pas compté dans le plafond.');
    const cellules = within(screen.getByRole('row', { name: /essai\.extraction/ })).getAllByRole('cell');
    const entetes = within(screen.getByRole('table', { name: 'Appels par jour et par usage' })).getAllByRole('columnheader').map((e) => e.textContent);
    expect(cellules[entetes.indexOf('Sans tarif')]).toHaveTextContent('3');
  });

  it('montre la dépense des évaluations à part, même sans autre appel, et se tait sans évaluation (P274.09)', async () => {
    const vide = { days: [], acceptance: {}, baselines: {}, today: { spent_usd: '0', daily_budget_usd: '1' }, usd_to_xof: '600' };
    servir({ ...vide, evaluations: { cost_usd: '2', calls: 3 } });
    const { unmount } = rendre(<AiDashboardPanel />, OPERATEUR);
    expect(await screen.findByText(/^Évaluations sur la période : 1\s200\s*F\s*CFA, hors total et hors plafond\.$/)).toBeInTheDocument();
    expect(screen.getByText('Aucun appel sur la période')).toBeInTheDocument();
    unmount();

    servir({ ...vide, evaluations: { cost_usd: '0', calls: 0 } });
    rendre(<AiDashboardPanel />, OPERATEUR);
    expect(await screen.findByText('Aucun appel sur la période')).toBeInTheDocument();
    expect(screen.queryByText(/Évaluations sur la période/)).not.toBeInTheDocument();
  });

  it('dit qu’un fournisseur a des défauts que le secours ou un coût à zéro effacent (TCK-2449, TCK-2450)', async () => {
    const jour = { usage_key: 'essai.extraction', calls: 3, cost_usd: '1', avg_duration_ms: 100, errors: 0, refusals: 0, failovers: 2, cache_hits: 0 };
    servir({
      days: [{ ...jour, date: '2026-10-30', provider_rejections: 2 }, { ...jour, date: '2026-10-31', provider_rejections: 1 }],
      acceptance: {},
      baselines: {},
      today: { spent_usd: '0', daily_budget_usd: null },
      usd_to_xof: '600',
    });
    rendre(<AiDashboardPanel />, OPERATEUR);

    expect(await screen.findByRole('status')).toHaveTextContent('3 appels signalent un défaut du fournisseur');
    const lignes = within(screen.getByRole('table', { name: 'Appels par jour et par usage' })).getAllByRole('row').slice(1);
    expect(lignes.map((l) => within(l).getAllByRole('cell').at(-1)?.textContent)).toEqual(['2', '1']);
  });
});
