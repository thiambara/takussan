/**
 * P257.05 (TCK-3127, ADR-0139) — les gestes d'une tâche sont ceux que l'API sert (`abilities`), pas ceux que
 * l'écran déduirait de l'assigné et du créateur : le remplaçant d'un absent n'est ni l'un ni l'autre.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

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

/** Trois tâches en retard, servies selon le filtre comme l’API : une tâche faite ou supprimée quitte « En retard ». */
function monterLaListe(ids: readonly number[] = [1, 2, 3]) {
  const etat = {
    taches: ids.map((id) => ({
      id,
      title: `Tâche ${id}`,
      status: 'open',
      priority: 'medium',
      due_at: `2020-01-0${id}T09:00:00Z`,
      taskable: null,
      assignee: { id: 7, name: 'Awa Diop' },
      creator: { id: 7, name: 'Awa Diop' },
      created_at: '2020-01-01T10:00:00Z',
      abilities: { update: true, delete: true },
    })),
  };
  const idDe = (chemin: string) => Number(chemin.split('/').at(-1));
  api.sur('GET', '/api/tasks', () => {
    const data = etat.taches.filter((x) => x.status !== 'done');
    return { data, meta: { total: data.length, per_page: 30, current_page: 1, last_page: 1 } };
  });
  api.sur('GET', /^\/api\/agencies\/3\/members$/, { data: [], meta: { total: 0, per_page: 100, current_page: 1, last_page: 1 } });
  api.sur('PATCH', /^\/api\/tasks\/\d+$/, ({ chemin, corps }) => {
    etat.taches = etat.taches.map((x) => (x.id === idDe(chemin) ? { ...x, ...(corps as object) } : x));
    return { data: etat.taches.find((x) => x.id === idDe(chemin))! };
  });
  api.sur('DELETE', /^\/api\/tasks\/\d+$/, ({ chemin }) => {
    etat.taches = etat.taches.filter((x) => x.id !== idDe(chemin));
    return {};
  });
  rendre(<PageDesTaches etatInitial={lireEtat({ 'filter[due]': 'overdue' })} />, { compte: { utilisateur: { id: 7, roles: ['agent'], agency_id: 3 } } });
  return userEvent.setup();
}
const ouvre = (id: number) => screen.getByRole('button', { name: new RegExp(`^Tâche ${id}`) });
const pastilleActive = () => screen.getByRole('button', { name: /^En retard/ });

/** Le panneau non modal dès `xl`, la feuille du bas en deçà. */
function auRegime(regime: 'panneau' | 'feuille') {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (media: string) => ({ matches: regime === 'panneau' && media.includes('>='), media, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }) as unknown as MediaQueryList,
  );
}
afterEach(() => vi.restoreAllMocks());

describe.each(['panneau', 'feuille'] as const)('P306.03 — le focus à la fermeture de la fiche (%s)', (regime) => {
  async function ouvrirLaFiche(id: number, ids?: readonly number[]) {
    auRegime(regime);
    const user = monterLaListe(ids);
    await screen.findByText(`Tâche ${id}`);
    await user.click(ouvre(id));
    return { user, fiche: await screen.findByRole('dialog') };
  }
  const fermee = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  it('tâche inchangée : sa ligne', async () => {
    const { user } = await ouvrirLaFiche(2);
    await user.keyboard('{Escape}');
    await fermee();
    await waitFor(() => expect(ouvre(2)).toHaveFocus());
  });

  it.each([
    ['la suivante', 2, 3],
    ['la précédente, pour la dernière', 3, 2],
  ])('marquée faite et partie : %s', async (_cas, id, voisine) => {
    const { user, fiche } = await ouvrirLaFiche(id);
    await user.click(within(fiche).getByRole('button', { name: 'Marquer faite' }));
    await within(fiche).findByRole('button', { name: 'Rouvrir la tâche' });
    await user.click(within(fiche).getByRole('button', { name: 'Fermer' }));
    await fermee();
    await waitFor(() => expect(ouvre(voisine)).toHaveFocus());
  });

  it('seule de la liste : la pastille active', async () => {
    const { user, fiche } = await ouvrirLaFiche(1, [1]);
    await user.click(within(fiche).getByRole('button', { name: 'Marquer faite' }));
    await within(fiche).findByRole('button', { name: 'Rouvrir la tâche' });
    await user.keyboard('{Escape}');
    await fermee();
    await waitFor(() => expect(pastilleActive()).toHaveFocus());
  });

  it('supprimée (P306.02) : la voisine', async () => {
    const { user, fiche } = await ouvrirLaFiche(2);
    await user.click(within(fiche).getByRole('button', { name: 'Supprimer la tâche' }));
    await user.click(within(fiche).getByRole('button', { name: 'Confirmer la suppression' }));
    await fermee();
    await waitFor(() => expect(ouvre(3)).toHaveFocus());
  });
});

it('P306.03 — le focus déjà posé ailleurs dans la page y reste (panneau non modal)', async () => {
  auRegime('panneau');
  const user = monterLaListe();
  await screen.findByText('Tâche 2');
  await user.click(ouvre(2));
  const fiche = await screen.findByRole('dialog');
  const caseDeLaTroisieme = screen.getByRole('checkbox', { name: 'Marquer « Tâche 3 » comme faite' });
  caseDeLaTroisieme.focus();
  fireEvent.click(within(fiche).getByRole('button', { name: 'Fermer' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await api.auRepos();
  expect(caseDeLaTroisieme).toHaveFocus();
});
