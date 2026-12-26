/**
 * TCK-3900 (P332.09) — ce qu'un geste périme, clé par clé : les vrais hooks, le réseau simulé, un cache rempli pour
 * le client 7 et pour un autre. Avant, chaque écran écrivait sa part de la règle : « Tâches » oubliait la fiche, la
 * fiche oubliait « Tâches » et l'agenda, un contact noté depuis un fil ne relisait rien.
 */
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CustomerTasksPanel } from '@/components/crm/CustomerTasksPanel';
import { PIPELINE_QUERY_KEY } from '@/hooks/pipelineKeys';
import { doublerLApi } from '@/test/api-simulee';
import { rendre, rendreLeHook } from '@/test/rendu';

import { AGENT_CRM_QUERY_KEY } from '../agent-crm';
import { useConsignerGesteDuClient } from '../conversations';
import { FIL_QUERY_KEY } from '../customer-timeline';
import { useCocherTache, useReporterTache } from '../journee';
import { useCreerTache, useModifierTache, useSupprimerTache } from '../taches';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();
const CLES: Readonly<Record<string, QueryKey>> = {
  taches: ['agent-crm', 'tasks', 'page', {}],
  journee: ['agent-crm', 'tasks', 'journee'],
  agenda: ['calendar', 'semaine'],
  tachesDeLaFiche: PIPELINE_QUERY_KEY.customerTasks(7),
  activite: AGENT_CRM_QUERY_KEY.activity(7),
  fil: FIL_QUERY_KEY.filtre(7, null),
  filDUnAutre: FIL_QUERY_KEY.filtre(8, null),
};
const PARTOUT = ['taches', 'journee', 'agenda'];
const FICHE = ['tachesDeLaFiche', 'activite', 'fil'];

function remplir(client: QueryClient) {
  for (const cle of Object.values(CLES)) client.setQueryData(cle, []);
}
const perimees = (client: QueryClient) =>
  Object.entries(CLES).flatMap(([nom, cle]) => (client.getQueryState(cle)?.isInvalidated ? [nom] : []));

function apiDesTaches() {
  api.sur('POST', '/api/tasks', { data: { id: 4 } }, 201);
  api.sur('PATCH', '/api/tasks/4', { data: { id: 4 } });
  api.sur('DELETE', '/api/tasks/4', { data: null });
  api.sur('POST', '/api/customers/7/contacts', { data: null });
}

/** Joue le geste d'un hook, et rend les clés qu'il a périmées. */
async function apres<V>(hook: () => { mutateAsync: (v: V) => Promise<unknown> }, variables: V): Promise<string[]> {
  apiDesTaches();
  const { result, client } = rendreLeHook(hook);
  remplir(client);
  await act(async () => {
    await result.current.mutateAsync(variables);
  });
  return perimees(client);
}

const NOUVELLE = { title: 'Rappeler', due_at: null, assigned_to_id: null };

describe('un geste sur une tâche', () => {
  it('« Nouvelle tâche » pour un client : ses lectures, pas celles d’un autre', async () => {
    expect(await apres(useCreerTache, { ...NOUVELLE, taskable: { type: 'customer', id: 7 } })).toEqual([...PARTOUT, ...FICHE]);
  });

  it('« Nouvelle tâche » pour un bien : aucune fiche client', async () => {
    expect(await apres(useCreerTache, { ...NOUVELLE, taskable: { type: 'property', id: 7 } })).toEqual(PARTOUT);
  });

  it('modifier, supprimer, cocher, reporter : les fiches aussi, le client n’étant pas connu', async () => {
    const tout = [...PARTOUT, ...FICHE, 'filDUnAutre'];
    expect(await apres(useModifierTache, { id: 4, title: 'Rappeler Awa' })).toEqual(tout);
    expect(await apres(useSupprimerTache, { id: 4 })).toEqual(tout);
    expect(await apres(useCocherTache, { id: 4, faite: true })).toEqual(tout);
    expect(await apres(useReporterTache, { id: 4, echeance: '2027-01-04T09:00:00Z' })).toEqual(tout);
  });

  it('depuis la fiche du client : « Tâches », la journée et l’agenda aussi', async () => {
    apiDesTaches();
    api.sur('GET', '/api/tasks', { data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 100 } });
    const { client } = rendre(<CustomerTasksPanel customerId={7} />);
    await act(async () => api.auRepos());
    remplir(client);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Titre de la tâche'), 'Rappeler');
    await user.click(screen.getByRole('button', { name: 'Ajouter une tâche' }));
    // Les tâches de la fiche sont affichées : elles se relisent aussitôt, et ne restent pas périmées.
    await waitFor(() => expect(perimees(client)).toEqual(expect.arrayContaining([...PARTOUT, 'activite', 'fil'])));
  });
});

it('un contact noté depuis un fil de messages relit le fil du client', async () => {
  expect(await apres(useConsignerGesteDuClient, { id: 7, channel: 'call' })).toEqual(['fil']);
});
