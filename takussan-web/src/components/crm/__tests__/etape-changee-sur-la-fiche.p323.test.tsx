/**
 * P323.07 — l'étape changée sur la fiche d'un client se lit au retour sur le pipeline et sur « Ma journée » : colonnes,
 * statistiques, relances, prospects et suggestions. Vraies lectures montées tour à tour sur un cache frais cinq minutes.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { useColonnesDuPipeline, useStatsDuPipeline } from '@/components/pipeline/usePipeline';
import { lirePipeline } from '@/lib/crm/pipeline';
import { useProspectsACompter, useRelancesACompter, useSuggestionsDeLaJournee } from '@/lib/queries/journee';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { CustomerStageControl } from '../CustomerStageControl';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();
let etape = 'prospect';
api.sur('GET', '/api/customers', ({ requete }) => {
  const voulue = requete.get('filter[pipeline_stage]');
  const data = voulue === null || voulue === etape ? [{ id: 7, first_name: 'Awa', last_name: 'Fall', pipeline_stage: etape }] : [];
  return { data, meta: { total: data.length, current_page: 1, last_page: 1, per_page: 20 } };
});
api.sur('GET', '/api/customers/pipeline-stats', () => ({ data: {} }));
api.sur('GET', '/api/dashboard/me', () => ({ data: { suggestions: null } }));

const ETAT = lirePipeline({}, { personnel: true, admin: false, agence: false });
const VUES = ['prospect', 'qualified'] as const;
function PipelineEtJournee() {
  const { cartes } = useColonnesDuPipeline(ETAT, VUES);
  useStatsDuPipeline(ETAT);
  useRelancesACompter();
  useProspectsACompter();
  useSuggestionsDeLaJournee(true);
  return VUES.map((vue) => <output key={vue} aria-label={vue}>{cartes(vue).map((c) => c.first_name).join() || 'vide'}</output>);
}
const lectures = () => ({
  stats: api.appels('/api/customers/pipeline-stats').length,
  suggestions: api.appels('/api/dashboard/me').length,
  relances: api.appels('/api/customers').filter((a) => a.requete.get('filter[follow_up]') === '1').length,
  prospects: api.appels('/api/customers').filter((a) => a.requete.get('filter[referent]') === 'me' && a.requete.get('filter[stage_group]') === 'active').length,
});

async function changer() {
  const { client, rerender } = rendre(<PipelineEtJournee />);
  client.setDefaultOptions({ queries: { retry: false, staleTime: 5 * 60_000 } });
  await waitFor(() => expect(screen.getByLabelText('prospect')).toHaveTextContent('Awa'));
  await api.auRepos();
  const avant = lectures();
  rerender(<CustomerStageControl customerId={7} name="Awa Fall" stage="prospect" />);
  await userEvent.click(screen.getByRole('combobox'));
  await userEvent.click(await screen.findByRole('option', { name: 'Qualifié' }));
  await api.auRepos();
  rerender(<PipelineEtJournee />);
  await api.auRepos();
  return avant;
}

beforeEach(() => {
  etape = 'prospect';
});

it('la carte change de colonne, et chaque compte se relit', async () => {
  api.sur('PATCH', '/api/customers/7/pipeline-stage', () => {
    etape = 'qualified';
    return { data: { id: 7 } };
  });
  const avant = await changer();
  await waitFor(() => expect(screen.getByLabelText('qualified')).toHaveTextContent('Awa'));
  expect(screen.getByLabelText('prospect')).toHaveTextContent('vide');
  expect(lectures()).toEqual(Object.fromEntries(Object.entries(avant).map(([cle, n]) => [cle, n + 1])));
});

it('un refus ne relit rien', async () => {
  api.refuser('PATCH', '/api/customers/7/pipeline-stage', 403, { message: 'refusé' });
  const avant = await changer();
  expect(lectures()).toEqual(avant);
});
