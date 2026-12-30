import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { AiEvaluationRun } from '@/types/super-admin';
import { DerniereEvaluationComplete, LancerLEvaluationComplete } from '../AiEvaluationSuitePanel';

/**
 * TCK-2459 — l'évaluation complète se lance à la main, toujours confirmée, son coût dit AVANT.
 * TCK-3078 — rangée dans Rôles : le bouton (secondaire) et le rapport sont deux pièces, sous le harnais (ADR-0140).
 */

const api = doublerLApi();
const SUITE = '/api/admin/ai/evaluations/suite';

const terminee: AiEvaluationRun = {
  id: 4,
  role: null,
  candidate: null,
  status: 'done',
  below_baseline: false,
  report: {
    usages: {
      'radar.extraction': {
        usage: 'radar.extraction', model: 'anthropic/sonnet', cases: 30, failures: 0, fields: {}, global: 0.91,
        cost_usd: '0.70', baseline: { global: 0.9, fields: {} }, below_baseline: false,
      },
    },
  },
  total_cost_usd: '0.70',
  error_code: null,
  created_at: '2026-11-01T02:30:00+00:00',
  finished_at: '2026-11-01T02:40:00+00:00',
  usd_to_xof: '600',
};

const OPERATEUR = { compte: { utilisateur: { id: 1, roles: ['super_admin'] } }, gestes: SUPER_ADMIN } as const;

function afficher(options: Parameters<typeof rendre>[1] = OPERATEUR) {
  rendre(<><LancerLEvaluationComplete /><DerniereEvaluationComplete /></>, options);
}

/** Le bouton reste désactivé tant que la dernière évaluation n'est pas lue. */
async function boutonPret() {
  const bouton = await screen.findByTestId('ai-suite-lancer');
  await waitFor(() => expect(bouton).toBeEnabled());
  return bouton;
}

describe('évaluation complète (TCK-2459, TCK-3078)', () => {
  it('dit le coût du dernier passage AVANT de lancer, et ne lance rien sans confirmation', async () => {
    api.sur('GET', SUITE, { data: terminee });
    afficher();

    // Le rapport par usage, en français.
    expect(await screen.findByRole('row', { name: /Extraction des annonces du Radar/ })).toHaveTextContent('0,91');
    await userEvent.click(await boutonPret());

    expect(await screen.findByText(/dernier passage a coûté/)).toHaveTextContent(/420\sF\sCFA/);
    await api.auRepos();
    expect(api.appels(SUITE).filter((a) => a.methode === 'POST')).toEqual([]);
  });

  it('un usage coupé est « Non évalué », jamais « Sous la référence » (P274.01)', async () => {
    api.sur('GET', SUITE, { data: { ...terminee, report: { ...terminee.report, not_evaluated: [{ usage: 'radar.message_accord', error_code: 'ai.evaluation_usage_disabled' }] } } });
    afficher();

    expect(await screen.findByRole('row', { name: /Message de demande d’accord/ })).toHaveTextContent('Non évalué');
    expect(screen.queryByText('Sous la référence')).not.toBeInTheDocument();
  });

  it('un passage échoué garde le rapport des usages joués, et ne sert pas d’estimation (P274.02)', async () => {
    api.sur('GET', SUITE, { data: { ...terminee, status: 'failed', below_baseline: null, error_code: 'ai.provider_unavailable', report: { ...terminee.report, not_evaluated: [{ usage: 'radar.message_accord', error_code: 'ai.provider_unavailable', cost_usd: '0.10' }] } } });
    afficher();

    expect(await screen.findByRole('row', { name: /Extraction des annonces du Radar/ })).toHaveTextContent('0,91');
    expect(screen.getByRole('row', { name: /Message de demande d’accord/ })).toHaveTextContent(/60\sF\sCFA.*Non évalué/);
    expect(screen.getByText(fr.superAdmin.pages.ai.suite.failed)).toBeInTheDocument();
    await userEvent.click(await boutonPret());
    expect(await screen.findByText(/environ 1 \$ par passage/)).toBeInTheDocument();
  });

  it('lance après confirmation et bloque un second lancement', async () => {
    api.sur('GET', SUITE, (appel) => ({ data: appel.methode === 'GET' && api.appels(SUITE).some((a) => a.methode === 'POST') ? { ...terminee, status: 'queued', report: null } : null }));
    api.sur('POST', SUITE, { data: { ...terminee, status: 'queued', report: null } });
    afficher();

    await userEvent.click(await boutonPret());
    await userEvent.click(await screen.findByTestId('ai-suite-confirmer'));

    await waitFor(() => expect(api.appels(SUITE).filter((a) => a.methode === 'POST')).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId('ai-suite-lancer')).toBeDisabled());
  });

  it("n'offre pas le lancement à qui ne peut pas gérer le socle IA", async () => {
    api.sur('GET', SUITE, { data: null });
    afficher({ ...OPERATEUR, gestes: { level: 'support', abilities: ['platform.console.access', 'platform.ai.view'] } });

    await screen.findByText(fr.superAdmin.pages.ai.suite.never);
    expect(screen.queryByTestId('ai-suite-lancer')).toBeNull();
  });
});
