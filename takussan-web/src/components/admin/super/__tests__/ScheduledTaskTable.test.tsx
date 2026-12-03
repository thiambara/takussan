import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { ScheduledTask } from '@/types/super-admin';
import { ScheduledTaskTable } from '../scheduler';

const api = doublerLApi();
const PLANIFICATEUR = '/api/admin/scheduler';

function tache(overrides: Partial<ScheduledTask> = {}): ScheduledTask {
  return {
    task: 'daily-cleanup',
    last_run_at: '2026-08-27T02:00:00.000Z',
    last_status: 'finished',
    next_due_at: null,
    average_duration_ms: 120,
    // TCK-3071 — l'état et la cadence du planificateur.
    key: null,
    domain: null,
    expression: '0 2 * * *',
    timezone: 'UTC',
    enabled: true,
    cadence: { kind: 'daily', at: '02:00' },
    state: 'on_time',
    late_since: null,
    recent_runs: [],
    ...overrides,
  };
}

function rendreAvec(taches: ScheduledTask[]) {
  api.sur('GET', PLANIFICATEUR, { data: taches });
  return rendre(<ScheduledTaskTable />, { gestes: SUPER_ADMIN });
}

/** La table du bureau (le téléphone rend les mêmes lignes en cartes, `md:hidden`). */
async function table() {
  return within(await screen.findByRole('table'));
}

/** Les noms de tâche, dans l'ordre des lignes de la table. */
function nomsDesLignes(t: ReturnType<typeof within>) {
  return t.getAllByRole('row').slice(1).map((ligne: HTMLElement) => within(ligne).getAllByRole('cell')[0]!.textContent);
}

describe('ScheduledTaskTable — TCK-383', () => {
  it("distingue à l'écran une tâche en échec d'une tâche réussie", async () => {
    rendreAvec([
      tache({ task: 'daily-cleanup', last_status: 'finished' }),
      tache({ task: 'media-cleanup', last_status: 'failed' }),
    ]);

    // Ce que l'utilisateur LIT, pas la présence d'un nœud : deux libellés distincts.
    const t = await table();
    expect(t.getByText('Terminée')).toBeInTheDocument();
    expect(t.getByText('Échouée')).toBeInTheDocument();
  });

  it('avoue un statut inconnu au lieu de le taire', async () => {
    rendreAvec([tache({ last_status: 'quelque-chose-de-neuf' })]);

    expect((await table()).getByText('quelque-chose-de-neuf')).toBeInTheDocument();
  });

  it("affiche « — » quand aucune exécution n'a été mesurée, et « 0 ms » quand elle l'a été à zéro", async () => {
    rendreAvec([
      tache({ task: 'jamais-mesuree', average_duration_ms: null }),
      tache({ task: 'mesuree-a-zero', average_duration_ms: 0 }),
    ]);

    const t = await table();
    expect(t.getByText('0 ms')).toBeInTheDocument();
    expect(t.getByText('—')).toBeInTheDocument();
  });

  it('rend la commande artisan sans le chemin du binaire PHP, et une classe de job telle quelle', async () => {
    rendreAvec([
      tache({ task: "'/opt/homebrew/Cellar/php/8.4.6/bin/php' 'artisan' invitations:expire" }),
      tache({ task: 'App\\Jobs\\ExpireBookings' }),
    ]);

    const t = await table();
    expect(t.getByText('artisan invitations:expire')).toBeInTheDocument();
    expect(t.getByText('App\\Jobs\\ExpireBookings')).toBeInTheDocument();
  });
});

describe('ScheduledTaskTable — les échecs d’abord (TCK-3073, décision 4c)', () => {
  const CINQ = [
    tache({ task: 'a-terminee', last_status: 'finished' }),
    tache({ task: 'b-en-pause', last_status: 'paused' }),
    tache({ task: 'c-en-cours', last_status: 'running' }),
    tache({ task: 'd-terminee', last_status: 'finished' }),
    tache({ task: 'e-echouee', last_status: 'failed' }),
  ];

  it('AC4 — l’échouée en tête, `paused` brut, et « En échec (1) » ne garde qu’elle', async () => {
    rendreAvec(CINQ);
    const user = userEvent.setup();

    const t = await table();
    expect(nomsDesLignes(t)).toEqual(['e-echouee', 'c-en-cours', 'a-terminee', 'd-terminee', 'b-en-pause']);
    expect(t.getByText('paused')).toBeInTheDocument();
    // Le statut en 2ᵉ colonne : Tâche · Statut · Dernière exécution · Durée moyenne sur 7 jours.
    expect(t.getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'Tâche',
      'Statut',
      'Dernière exécution',
      'Durée moyenne sur 7 jours',
    ]);

    expect(screen.getByRole('button', { name: 'Toutes' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'En échec (1)' }));
    expect(nomsDesLignes(await table())).toEqual(['e-echouee']);
  });

  it('AC5 — une lecture en 500 dit « indisponible » et « Réessayer », jamais « Aucune tâche »', async () => {
    api.refuser('GET', PLANIFICATEUR, 500, { message: 'Server Error' });
    rendre(<ScheduledTaskTable />, { gestes: SUPER_ADMIN });

    expect(await screen.findByText('Lecture momentanément indisponible')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.queryByText(/Aucune tâche/)).not.toBeInTheDocument();
  });

  it('AC5 — une lecture vide (200, `data: []`) rend l’état vide, et pas l’erreur', async () => {
    rendreAvec([]);

    expect(await screen.findByText('Aucune tâche planifiée n’est déclarée.')).toBeInTheDocument();
    expect(screen.queryByText('Lecture momentanément indisponible')).not.toBeInTheDocument();
  });
});
