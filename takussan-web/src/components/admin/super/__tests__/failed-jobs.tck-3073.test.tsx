/**
 * TCK-3073 — les tâches en échec, sans attendre TCK-3071 : aucun « 0 » avant la lecture ni derrière une panne (AC2), et
 * « Rejouer » d'une tâche toujours confirmé, qui lit déjà le refus 409 `failed_job.replay_unsafe` (AC3).
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { FailedJob } from '@/types/super-admin';

import { FailedJobsConsole } from '../failed-jobs';

const api = doublerLApi();

const LISTE = '/api/admin/jobs/failed';
const REJEU = '/api/admin/jobs/failed/7/retry';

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

const page = (lignes: FailedJob[]) => ({
  data: lignes,
  meta: { total: lignes.length, current_page: 1, last_page: 1, per_page: 20 },
});

/** Aucun nœud de texte « 0 » à cet instant (le compteur d'avant rendait `meta.total ?? 0`). */
function aucunZero() {
  expect(screen.queryAllByText(/^\s*0\s*$/)).toEqual([]);
}

describe('Tâches en échec — le chiffre après la lecture (AC2)', () => {
  it('ne rend aucun « 0 » pendant la lecture, ni après une réponse 500', async () => {
    let repondre!: () => void;
    const porte = new Promise<void>((r) => {
      repondre = r;
    });
    api.sur('GET', LISTE, async () => {
      await porte;
      throw new ApiError(500, { message: 'Server Error' });
    });
    rendre(<FailedJobsConsole />, { gestes: SUPER_ADMIN });

    // En attente : le libellé est là, le chiffre non.
    expect(await screen.findByText('Tâches en échec')).toBeInTheDocument();
    aucunZero();
    expect(screen.getByRole('button', { name: /Rejouer tout/ })).toBeDisabled();

    await act(async () => repondre());
    expect(await screen.findByText('Lecture momentanément indisponible')).toBeInTheDocument();
    aucunZero();
    // En échec, le compteur n'est pas rendu du tout, et la page ne dit pas « aucune tâche en échec ».
    expect(screen.queryByText('Tâches en échec')).not.toBeInTheDocument();
    expect(screen.queryByText('Aucune tâche en échec.')).not.toBeInTheDocument();
  });

  it('rend le chiffre une fois la lecture réussie', async () => {
    api.sur('GET', LISTE, page([TACHE]));
    rendre(<FailedJobsConsole />, { gestes: SUPER_ADMIN });

    expect(await screen.findByTestId('failed-job-7')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
  });
});

describe('« Rejouer » d’une tâche, confirmé (AC3)', () => {
  it('ouvre le dialogue au premier clic sans rien envoyer, puis un seul appel à la confirmation', async () => {
    api.sur('GET', LISTE, page([TACHE])).sur('POST', REJEU, { data: { retried: true } });
    const user = userEvent.setup();
    rendre(<FailedJobsConsole />, { gestes: SUPER_ADMIN });

    await screen.findByTestId('failed-job-7');
    await user.click(screen.getByRole('button', { name: /^Rejouer$/ }));

    const dialogue = await screen.findByRole('dialog');
    expect(within(dialogue).getByText('Rejouer cette tâche ?')).toBeInTheDocument();
    expect(within(dialogue).getByText('Elle repartira tout de suite dans la file paiements.')).toBeInTheDocument();
    // Un geste unitaire : aucune phrase à retaper (TCK-3070).
    expect(within(dialogue).queryByTestId('confirm-action-input')).not.toBeInTheDocument();
    await api.auRepos();
    expect(api.appels(REJEU)).toHaveLength(0);

    await user.click(within(dialogue).getByTestId('confirm-action-submit'));
    await waitFor(() => expect(api.appels(REJEU)).toHaveLength(1));
    expect(api.appels(REJEU)[0]!.corps).toBeUndefined();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('annuler le dialogue n’envoie rien', async () => {
    api.sur('GET', LISTE, page([TACHE]));
    const user = userEvent.setup();
    rendre(<FailedJobsConsole />, { gestes: SUPER_ADMIN });

    await screen.findByTestId('failed-job-7');
    await user.click(screen.getByRole('button', { name: /^Rejouer$/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Annuler' }));

    await api.auRepos();
    expect(api.appels(REJEU)).toHaveLength(0);
  });

  it('sur 409 `failed_job.replay_unsafe`, dit pourquoi et ne renvoie qu’à « Rejouer quand même », avec `force`', async () => {
    api
      .sur('GET', LISTE, page([TACHE]))
      .sur('POST', REJEU, (appel) => {
        if ((appel.corps as { force?: boolean } | undefined)?.force === true) return { data: { retried: true } };
        throw new ApiError(409, { code: 'failed_job.replay_unsafe', message: 'Unsafe.' });
      });
    const user = userEvent.setup();
    rendre(<FailedJobsConsole />, { gestes: SUPER_ADMIN });

    await screen.findByTestId('failed-job-7');
    await user.click(screen.getByRole('button', { name: /^Rejouer$/ }));
    await user.click(within(await screen.findByRole('dialog')).getByTestId('confirm-action-submit'));

    const dialogue = await screen.findByRole('dialog');
    expect(
      await within(dialogue).findByText('Cette tâche n’est pas sûre à rejouer : elle s’applique une fois (argent, envoi).'),
    ).toBeInTheDocument();
    // Rien ne part seul : un seul appel, celui du clic.
    await api.auRepos();
    expect(api.appels(REJEU)).toHaveLength(1);
    expect(screen.queryByTestId('failed-jobs-action-error')).not.toBeInTheDocument();

    await user.click(within(dialogue).getByRole('button', { name: 'Rejouer quand même' }));
    await waitFor(() => expect(api.appels(REJEU)).toHaveLength(2));
    expect(api.appels(REJEU)[1]!.corps).toEqual({ force: true });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await api.auRepos();
    expect(api.appels(REJEU)).toHaveLength(2);
  });

  it('annonce l’échec d’un rejeu confirmé et referme le dialogue', async () => {
    // 404 : la tâche est partie entre l'affichage et le clic — sans code catalogué, c'est le repli MÉTIER qui parle.
    api.sur('GET', LISTE, page([TACHE])).refuser('POST', REJEU, 404, {});
    const user = userEvent.setup();
    rendre(<FailedJobsConsole />, { gestes: SUPER_ADMIN });

    await screen.findByTestId('failed-job-7');
    await user.click(screen.getByRole('button', { name: /^Rejouer$/ }));
    await user.click(within(await screen.findByRole('dialog')).getByTestId('confirm-action-submit'));

    expect(await screen.findByTestId('failed-jobs-action-error')).toHaveTextContent('Le rejeu de cette tâche a échoué.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.appels(REJEU)).toHaveLength(1);
  });
});
