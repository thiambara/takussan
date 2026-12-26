/**
 * P323.05 — l'étape faite, l'accueil rouvert nomme la suivante. Une étape se fait sur un autre écran, ou par quelqu'un d'autre
 * (dossier vérifié, invitation acceptée) : l'état se relit à chaque montage. Fraîcheur de l'application, API simulée.
 */
import { screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { BandeauMiseEnService } from '../BandeauMiseEnService';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();

it('logo déposé → le bandeau rouvert nomme la commission', async () => {
  let logo = false;
  api.sur('GET', '/api/agencies/7/setup-status', () => ({ data: { complete: false, steps: [{ key: 'logo', done: logo }, { key: 'commission_rate', done: false }] } }));
  const bandeau = <BandeauMiseEnService agencyId={7} kind="standard" />;
  const { client, rerender } = rendre(bandeau);
  client.setDefaultOptions({ queries: { retry: false, staleTime: 5 * 60_000 } });
  expect(await screen.findByText('0/2')).toBeInTheDocument();
  expect(screen.getByRole('link')).toHaveTextContent('Ajoutez le logo');
  logo = true;
  rerender(<p>réglages de l’agence</p>);
  rerender(bandeau);
  await waitFor(() => expect(screen.getByRole('link')).toHaveTextContent('1/2'));
  expect(screen.getByRole('link')).toHaveTextContent('commission');
});
