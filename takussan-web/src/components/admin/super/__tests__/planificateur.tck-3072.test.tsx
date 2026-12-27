/**
 * TCK-3072 — l'onglet Planificateur (décision 4a de l'audit 13) : « à l'heure, en retard, en échec ».
 *
 * Remplace (ADR-0140) `ScheduledTaskTable.test.tsx`, dont les preuves restent ici : les échecs d'abord, un statut de
 * passage inconnu rendu brut (TCK-383), la durée moyenne « — » sans mesure et « 0 ms » mesurée (TCK-801), la lecture
 * en échec jamais « aucune tâche » (TCK-3073), le vide jamais confondu avec la panne.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { VIEWER } from '@/components/layout/__tests__/niveaux-de-console';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { ScheduledTask, SchedulerResponse } from '@/types/super-admin';

import { ScheduledTaskTable } from '../scheduler';

const api = doublerLApi();
const PLANIF = '/api/admin/scheduler';

const il = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const tache = (t: Partial<ScheduledTask> & Pick<ScheduledTask, 'task' | 'state'>): ScheduledTask => ({
  last_run_at: il(30),
  last_status: 'finished',
  next_due_at: new Date(Date.now() + 30 * 60_000).toISOString(),
  average_duration_ms: 1200,
  key: null,
  domain: 'system',
  expression: '0 8 * * *',
  timezone: 'Africa/Dakar',
  enabled: true,
  cadence: { kind: 'daily', at: '08:00' },
  late_since: null,
  recent_runs: [],
  ...t,
});

const RETARD = tache({ task: 'leases:remind', key: 'lease_payment_reminders', domain: 'leases', state: 'late', late_since: il(360), last_status: 'finished' });
const ECHEC = tache({
  task: 'App\\Jobs\\Lease\\ApplyLateFeesJob',
  key: 'lease_late_fees',
  domain: 'leases',
  state: 'failed',
  last_status: 'failed',
  average_duration_ms: null,
  recent_runs: Array.from({ length: 9 }, (_, i) => ({ status: i === 0 ? 'failed' : i === 4 ? 'zombie' : 'finished', started_at: il(60 * (i + 1)), duration_ms: 10 })),
});
const JAMAIS = tache({ task: 'radar:purge', key: 'radar_purge', domain: 'radar', state: 'never_run', last_run_at: null, last_status: null });
const CRON = tache({ task: 'health:probe', key: 'health_probe', state: 'on_time', cadence: { kind: 'cron' }, expression: '*/7 3-5 * * 1', average_duration_ms: 0 });
const A_L_HEURE = [CRON, tache({ task: 'media:cleanup', key: 'media_cleanup', state: 'on_time' }), tache({ task: 'custom:sans-cle', state: 'on_time' })];

const reponse = (data: ScheduledTask[], late = 1, failed = 1): SchedulerResponse => ({
  data,
  meta: { total: data.length, on_time: data.filter((x) => x.state === 'on_time').length, late, failed, never_run: 1, running: 0, catalogue_at: il(5), catalogue_stale: false },
});

describe('Planificateur — « À regarder » (AC7)', () => {
  it('actif par défaut, trois lignes (en retard, en échec, jamais lancée), les échecs d’abord', async () => {
    api.sur('GET', PLANIF, reponse([...A_L_HEURE, JAMAIS, RETARD, ECHEC]));
    rendre(<ScheduledTaskTable />, { gestes: SUPER_ADMIN });

    expect(await screen.findByTestId('compte-du-planificateur')).toHaveTextContent('6 tâches · ⚠ 1 en retard · ✗ 1 en échec · 3 à l’heure');
    expect(screen.getByRole('button', { name: /À regarder/ })).toHaveAttribute('aria-pressed', 'true');
    const lignes = screen.getAllByTestId('ligne-planifiee');
    expect(lignes.map((l) => within(l).getAllByRole('cell')[0]!.textContent)).toEqual([
      'Frais de retard sur les baux',
      'Rappels de loyer',
      'Radar : purge',
    ]);
    // « Prochaine » de la tâche en retard.
    expect(within(lignes[1]!).getByTestId('prochaine')).toHaveTextContent('— (en retard de 6 h)');
  });

  it('la ligne en échec, dépliée : sept carrés au plus, un statut inconnu brut, la durée « — » sans mesure', async () => {
    api.sur('GET', PLANIF, reponse([...A_L_HEURE, JAMAIS, RETARD, ECHEC]));
    rendre(<ScheduledTaskTable />, { gestes: SUPER_ADMIN });
    const detail = await screen.findByTestId('detail-planifie');
    const carres = within(detail).getByTestId('passages').children;
    expect(carres).toHaveLength(7);
    expect(within(detail).getByText('zombie')).toBeInTheDocument();
    expect(within(detail).getByText('Échouée')).toBeInTheDocument();
    expect(within(detail).getByTestId('duree-moyenne')).toHaveTextContent('—');
  });

  it('« Toutes » : une tâche `cron` montre son expression en petit, une durée de 0 ms est une mesure, une tâche sans clé son nom technique', async () => {
    api.sur('GET', PLANIF, reponse([...A_L_HEURE, JAMAIS, RETARD, ECHEC]));
    const user = userEvent.setup();
    rendre(<ScheduledTaskTable />, { gestes: SUPER_ADMIN });
    await user.click(await screen.findByRole('button', { name: 'Toutes' }));
    expect(screen.getAllByTestId('ligne-planifiee')).toHaveLength(6);
    expect(screen.getByTestId('expression-cron')).toHaveTextContent('*/7 3-5 * * 1');
    expect(screen.getAllByText('chaque jour à 08:00').length).toBeGreaterThan(0);
    expect(screen.getByText('sans-cle', { exact: false })).toBeInTheDocument();
    await user.click(screen.getByText('Sondes de santé'));
    expect(screen.getByTestId('duree-moyenne')).toHaveTextContent('0 ms');
  });

  it('TCK-3446 — une tâche retirée au dernier passage échoué : « Retirée », hors de « À regarder », en dernier sous « Toutes »', async () => {
    const retiree = tache({ task: 'ancien:job', state: 'retired', last_status: 'failed', enabled: null, expression: null, cadence: null, next_due_at: null, recent_runs: [{ status: 'failed', started_at: il(9000), duration_ms: 10 }] });
    api.sur('GET', PLANIF, reponse([retiree, ...A_L_HEURE], 0, 0));
    const user = userEvent.setup();
    rendre(<ScheduledTaskTable />, { gestes: SUPER_ADMIN });

    expect(await screen.findByRole('button', { name: 'Toutes' })).toHaveAttribute('aria-pressed', 'true');
    const lignes = screen.getAllByTestId('ligne-planifiee');
    expect(lignes).toHaveLength(4);
    expect(within(lignes[3]!).getByTestId('etat-planifie')).toHaveTextContent('Retirée');
    expect(within(lignes[3]!).getAllByRole('cell')[3]).toHaveTextContent('· échec');
    await user.click(lignes[3]!);
    expect(within(screen.getByTestId('passages')).getByText('Échouée')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /À regarder/ }));
    expect(screen.queryAllByTestId('ligne-planifiee')).toHaveLength(0);
  });

  it('rien en retard ni en échec : « Toutes » par défaut', async () => {
    api.sur('GET', PLANIF, reponse(A_L_HEURE, 0, 0));
    rendre(<ScheduledTaskTable />, { gestes: VIEWER });
    expect(await screen.findByRole('button', { name: 'Toutes' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByTestId('ligne-planifiee')).toHaveLength(3);
  });
});

describe('Planificateur — vide et panne (AC8)', () => {
  it('vide : l’état vide, pas une panne', async () => {
    api.sur('GET', PLANIF, reponse([], 0, 0));
    rendre(<ScheduledTaskTable />, { gestes: SUPER_ADMIN });
    expect(await screen.findByText('Aucune tâche planifiée n’est déclarée.')).toBeInTheDocument();
    expect(screen.queryByTestId('lecture-indisponible')).toBeNull();
  });

  it('500 : état gris et « Réessayer », jamais « aucune tâche »', async () => {
    api.sur('GET', PLANIF, () => {
      throw new ApiError(500, { message: 'Server Error' });
    });
    rendre(<ScheduledTaskTable />, { gestes: SUPER_ADMIN });
    expect(await screen.findByTestId('lecture-indisponible')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.queryByText(/Aucune tâche/)).toBeNull();
  });
});
