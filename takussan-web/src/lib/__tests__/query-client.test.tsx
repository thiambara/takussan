/**
 * TCK-3168 — un geste refusé (403) fait relire les capacités, une fois : le bouton que `useCan` offrait encore
 * disparaît. Le vrai client de l'application, les vrais hooks, le réseau simulé.
 */
import { QueryClientProvider } from '@tanstack/react-query';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useApiMutation } from '@/hooks/useApiQuery';
import { useCan } from '@/hooks/useCan';
import { ApiError } from '@/lib/api';
import { createQueryClient } from '@/lib/query-client';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const CAPACITES = '/api/me/capabilities';
const api = doublerLApi();
let capacites: string[];
let statut: number;
api.sur('GET', CAPACITES, () => ({ data: { agency_id: 1, capabilities: capacites } }));
api.sur('POST', '/api/geste', () => {
  // Le droit était déjà tombé ; l'écran ne l'apprend que par ce refus.
  capacites = [];
  throw new ApiError(statut, { message: 'Erreur' });
});

function Ecran() {
  const { can } = useCan('properties.publish');
  const premier = useApiMutation({ path: '/api/geste' });
  const second = useApiMutation({ path: '/api/geste' });
  return (
    <>
      {can ? <button onClick={() => premier.mutate()}>Publier</button> : null}
      <button
        onClick={() => {
          premier.mutate();
          second.mutate();
        }}
      >
        Les deux
      </button>
      <p>{premier.isError ? 'geste en erreur' : 'aucune erreur'}</p>
    </>
  );
}

function App() {
  const [client] = useState(createQueryClient);
  return (
    <QueryClientProvider client={client}>
      <Ecran />
    </QueryClientProvider>
  );
}

async function cliquer(nom: string) {
  rendre(<App />);
  await screen.findByRole('button', { name: 'Publier' });
  api.oublierLesAppels();
  await userEvent.click(screen.getByRole('button', { name: nom }));
  await screen.findByText('geste en erreur');
  await act(() => api.auRepos());
}

beforeEach(() => {
  capacites = ['properties.publish'];
  statut = 403;
});

describe('un geste refusé relit les capacités (TCK-3168)', () => {
  it('un 403 : une seule lecture, et le bouton retiré disparaît', async () => {
    await cliquer('Publier');
    expect(api.appels(CAPACITES)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Publier' })).toBeNull();
  });

  it('deux gestes refusés ensemble : une seule lecture', async () => {
    await cliquer('Les deux');
    expect(api.appels('/api/geste')).toHaveLength(2);
    expect(api.appels(CAPACITES)).toHaveLength(1);
  });

  it.each([422, 404, 500])('un geste en %i ne relit rien', async (autre) => {
    statut = autre;
    await cliquer('Publier');
    expect(api.appels(CAPACITES)).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Publier' })).toBeInTheDocument();
  });
});
