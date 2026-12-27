/** TCK-3176 (P254.04) — « Ouvrir son espace » quitte l'onglet de la console par un chargement complet. */
import { createElement, type ComponentProps, type MouseEvent } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';

import { IMPERSONATION_MARKER_COOKIE } from '@/lib/impersonation';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { BandeauDImpersonationDeConsole } from '../BandeauDImpersonationDeConsole';

// Le vrai `next/link` n'annule le clic que sous un routeur monté : cette doublure l'annule toujours, comme en service.
vi.mock('next/link', () => ({
  default: (props: ComponentProps<'a'>) => createElement('a', { ...props, onClick: (e: MouseEvent) => e.preventDefault() }),
}));

const api = doublerLApi();

afterEach(() => {
  document.cookie = `${IMPERSONATION_MARKER_COOKIE}=; max-age=0; path=/`;
});

it("« Ouvrir son espace » laisse le navigateur charger la page : le routeur n'intercepte pas le clic", async () => {
  document.cookie = `${IMPERSONATION_MARKER_COOKIE}=1; path=/`;
  api.sur('GET', '/api/impersonation/current', {
    data: { session_id: 7, target: { id: 42, name: 'Awa Ndiaye' }, expires_at: '2026-12-23T14:32:00Z', read_only: true },
  });
  rendre(<BandeauDImpersonationDeConsole />);

  const lien = await screen.findByRole('link', { name: 'Ouvrir son espace' });
  expect(lien).toHaveAttribute('href', '/app');
  // `fireEvent` rend `false` quand un gestionnaire a annulé la navigation du navigateur.
  expect(fireEvent.click(lien)).toBe(true);
});
