/**
 * TCK-3070 (AC1b) — rejouer une tâche, tout rejouer et supprimer passent sous step-up (`ProtectedActions::STEP_UP`) :
 * sur l'écran tel qu'il est, un premier refus `two_factor_step_up_required` ouvre la boîte de code, puis le geste est
 * rejoué et réussit. Une preuve annulée ne rend aucun bandeau d'échec. Avec la VRAIE garde et l'API doublée.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { GardeDoubleFacteur } from '@/components/auth/GardeDoubleFacteur';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { FailedJob } from '@/types/super-admin';

import { FailedJobsConsole } from '../failed-jobs';

vi.mock('@/app/actions/security', () => ({ twoFactorEnableAction: vi.fn(), twoFactorConfirmAction: vi.fn() }));

const api = doublerLApi();

const LISTE = '/api/admin/jobs/failed';
const STEP_UP = '/api/auth/two-factor/step-up';
const TACHE: FailedJob = {
  id: 7,
  uuid: 'e7f1c0a4-0000-4000-8000-000000000007',
  connection: 'redis',
  queue: 'paiements',
  payload: '{"displayName":"App\\\\Jobs\\\\ApplyLateFees"}',
  exception: 'RuntimeException: boom',
  failed_at: '2026-12-03T02:00:00.000Z',
  // TCK-3071 — la tâche en mots.
  job: { type: 'App\\Jobs\\ApplyLateFees', key: 'lease_late_fees', domain: 'leases', replay: 'unsafe' },
  exception_first_line: 'RuntimeException: boom',
};
const PAGE = { data: [TACHE], meta: { total: 1, current_page: 1, last_page: 1, per_page: 20 } };

const refus = () => new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });

function refuseUneFoisPuisSert(methode: 'POST' | 'DELETE', chemin: string, corps: object) {
  let n = 0;
  api
    .sur('GET', LISTE, PAGE)
    .sur(methode, chemin, () => {
      n += 1;
      if (n === 1) throw refus();
      return corps;
    })
    .sur('POST', STEP_UP, { data: { valid_until: '2026-12-03T10:10:00Z' } });
}

async function prouver(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Code à 6 chiffres'), '123456');
  await user.click(screen.getByRole('button', { name: 'Confirmer' }));
}

function monter() {
  rendre(<GardeDoubleFacteur><FailedJobsConsole /></GardeDoubleFacteur>, { gestes: SUPER_ADMIN });
}

describe('<FailedJobsConsole> — sous step-up (TCK-3070)', () => {
  it('« Rejouer » une tâche : refus step-up, boîte de code, puis rejeu réussi', async () => {
    const REJEU = '/api/admin/jobs/failed/7/retry';
    refuseUneFoisPuisSert('POST', REJEU, { data: { retried: true } });
    const user = userEvent.setup();
    monter();

    await user.click(within(await screen.findByTestId('failed-job-7')).getByRole('button', { name: /Rejouer/ }));
    await user.click(screen.getByTestId('confirm-action-submit'));
    await prouver(user);

    await waitFor(() => expect(api.appels(REJEU)).toHaveLength(2));
    expect(api.appels(STEP_UP)).toHaveLength(1);
    await api.auRepos();
    expect(screen.queryByTestId('failed-jobs-action-error')).not.toBeInTheDocument();
  });

  it('« Rejouer tout » : refus step-up, boîte de code, puis rejeu réussi', async () => {
    const TOUT = '/api/admin/jobs/failed/retry-all';
    refuseUneFoisPuisSert('POST', TOUT, { data: { queued: 1 } });
    const user = userEvent.setup();
    monter();

    await screen.findByTestId('failed-job-7');
    await user.click(screen.getByRole('button', { name: /Rejouer tout/ }));
    await user.type(screen.getByTestId('confirm-action-input'), 'REJOUER');
    await user.click(screen.getByTestId('confirm-action-submit'));
    await prouver(user);

    await waitFor(() => expect(api.appels(TOUT)).toHaveLength(2));
    expect(api.appels(STEP_UP)).toHaveLength(1);
    await api.auRepos();
    expect(screen.queryByTestId('failed-jobs-action-error')).not.toBeInTheDocument();
  });

  it('« Supprimer » : refus step-up, boîte de code, puis rejeu réussi', async () => {
    const SUPPRESSION = '/api/admin/jobs/failed/7';
    refuseUneFoisPuisSert('DELETE', SUPPRESSION, { data: { deleted: true } });
    const user = userEvent.setup();
    monter();

    await user.click(within(await screen.findByTestId('failed-job-7')).getByRole('button', { name: 'Supprimer' }));
    await user.type(screen.getByTestId('confirm-action-input'), 'SUPPRIMER');
    await user.click(screen.getByTestId('confirm-action-submit'));
    await prouver(user);

    await waitFor(() => expect(api.appels(SUPPRESSION)).toHaveLength(2));
    expect(api.appels(STEP_UP)).toHaveLength(1);
    await api.auRepos();
    expect(screen.queryByTestId('failed-jobs-action-error')).not.toBeInTheDocument();
  });

  it('preuve annulée : aucun rejeu, aucun bandeau d’échec, le dialogue reste ouvert', async () => {
    const REJEU = '/api/admin/jobs/failed/7/retry';
    api.sur('GET', LISTE, PAGE).sur('POST', REJEU, () => {
      throw refus();
    });
    const user = userEvent.setup();
    monter();

    await user.click(within(await screen.findByTestId('failed-job-7')).getByRole('button', { name: /Rejouer/ }));
    await user.click(screen.getByTestId('confirm-action-submit'));
    await screen.findByLabelText('Code à 6 chiffres');
    await user.click(screen.getByRole('button', { name: 'Annuler' }));

    await api.auRepos();
    expect(api.appels(REJEU)).toHaveLength(1);
    expect(screen.queryByTestId('failed-jobs-action-error')).not.toBeInTheDocument();
    expect(screen.getByTestId('confirm-action-submit')).toBeInTheDocument();
  });
});
