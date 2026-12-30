/**
 * TCK-3894 (P332.06) — la liste des biens se borne au fil CÔTÉ SERVEUR (`filter[conversation_id]`), et seulement
 * quand l'appelant le demande : groupes et « Partager un bien » gardent la liste entière.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { GroupPropertyPicker } from '../GroupContextPicker';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const CHEMIN = '/api/conversations/context/properties';
const api = doublerLApi();
const COMPTE = { utilisateur: { id: 3, roles: ['agent'] } };

it.each([
  ['un fil', 7, '7'],
  ['aucun fil', undefined, null],
])('%s : le filtre envoyé', async (_nom, conversationId, attendu) => {
  api.sur('GET', CHEMIN, { data: [], meta: { total: 0 } });
  rendre(<GroupPropertyPicker inputId="bien" value={null} onChange={() => {}} conversationId={conversationId} />, { compte: COMPTE });
  await userEvent.setup().click(screen.getByRole('combobox'));
  await waitFor(() => expect(api.appels(CHEMIN)).toHaveLength(1));
  expect(api.appels(CHEMIN)[0]!.requete.get('filter[conversation_id]')).toBe(attendu);
});
