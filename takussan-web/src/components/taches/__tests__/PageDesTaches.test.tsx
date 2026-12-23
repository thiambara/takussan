/**
 * P257.05 (TCK-3127, ADR-0139) — les gestes d'une tâche sont ceux que l'API sert (`abilities`), pas ceux que
 * l'écran déduirait de l'assigné et du créateur : le remplaçant d'un absent n'est ni l'un ni l'autre.
 */
import { fireEvent, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { lireEtat } from '@/lib/taches/taches';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { PageDesTaches } from '../PageDesTaches';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();

/** La tâche de Serigne (absent), créée par son admin ; l'appelant (7) la remplace, ou l'a remplacé. */
function monter(abilities?: { update: boolean; delete: boolean }) {
  const tache = {
    id: 1,
    title: 'Rappeler Yacine',
    status: 'open',
    priority: 'medium',
    due_at: null,
    taskable: null,
    assignee: { id: 6, name: 'Serigne Ndoye' },
    creator: { id: 5, name: 'Awa Diop' },
    created_at: '2026-10-09T10:00:00Z',
    ...(abilities ? { abilities } : {}),
  };
  api.sur('GET', '/api/tasks', { data: [tache], meta: { total: 1, per_page: 30, current_page: 1, last_page: 1 } });
  api.sur('GET', /^\/api\/agencies\/3\/members$/, { data: [], meta: { total: 0, per_page: 100, current_page: 1, last_page: 1 } });
  rendre(<PageDesTaches etatInitial={lireEtat({ 'filter[due]': 'all' })} />, { compte: { utilisateur: { id: 7, roles: ['agent'], agency_id: 3 } } });
}

const caseDeLaLigne = () => screen.findByRole('checkbox', { name: 'Marquer « Rappeler Yacine » comme faite' });

it('pendant l’absence, le remplaçant coche et modifie la tâche de l’absent, sans la supprimer', async () => {
  monter({ update: true, delete: false });
  expect(await caseDeLaLigne()).toBeEnabled();
  expect(api.appels('/api/tasks').some((a) => a.requete.get('include') === 'abilities')).toBe(true);

  fireEvent.click(screen.getByText('Rappeler Yacine'));
  const fiche = await screen.findByRole('dialog');
  expect(within(fiche).getByRole('button', { name: 'Marquer faite' })).toBeInTheDocument();
  expect(within(fiche).getByRole('group', { name: 'Reporter à' })).toBeInTheDocument();
  expect(within(fiche).queryByRole('button', { name: 'Supprimer la tâche' })).toBeNull();
});

it.each([
  ['l’absence finie', { update: false, delete: false }],
  ['sans aptitude servie', undefined],
])('%s, aucun geste n’est offert', async (_cas, abilities) => {
  monter(abilities);
  expect(await caseDeLaLigne()).toBeDisabled();

  fireEvent.click(screen.getByText('Rappeler Yacine'));
  const fiche = await screen.findByRole('dialog');
  expect(within(fiche).queryByRole('button', { name: 'Marquer faite' })).toBeNull();
  expect(within(fiche).queryByRole('group', { name: 'Reporter à' })).toBeNull();
  expect(within(fiche).queryByRole('button', { name: 'Supprimer la tâche' })).toBeNull();
});
