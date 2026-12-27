/**
 * P284.06 (TCK-3374) — `/app/documents` choisit entre les documents de l'agence et le coffre personnel sur le profil
 * actif. Profils illisibles : ni l'un ni l'autre, l'échec se dit et se réessaie.
 *
 * Vrais composants, vraies requêtes, réseau simulé.
 */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EspaceDesDocuments } from '@/components/documents/EspaceDesDocuments';
import { ToastProvider } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();

const AGENT = {
  data: [{ id: 7, type: 'agent', status: 'active', agency_id: 3 }],
  meta: { active_profile_id: 7 },
};

const COFFRE_DE_L_AGENCE = {
  agency: { id: 1 }, totals: { documents: 0, expiring_soon: 0, unverified: 0, next_expiry_date: null }, properties: [],
  agency_folder: { key: 'agency_pieces', kind: 'uploaded', target: { type: 'agency', id: 1 }, documents: 0, expiring_soon: 0, unverified: 0, next_expiry_date: null },
};
const COFFRE = {
  folders: [{ key: 'pieces', kind: 'pieces', target: { type: 'user', id: 1 }, name: null, year: null, read_only: false, entries: [] }],
  counts: { expiring_soon: 0, unverified: 0 }, attachable_targets: [{ type: 'user', id: 1, folder: 'pieces', name: null }],
};

function ouvrir() {
  const profils = { statut: 500 };
  api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 15, total: 0 } });
  api.sur('GET', '/api/me/profiles', () => {
    if (profils.statut !== 200) throw new ApiError(profils.statut, { message: 'Erreur' });
    return AGENT;
  });
  api.sur('GET', '/api/me/document-vault', () => ({ data: COFFRE }));
  api.sur('GET', '/api/agency/document-vault', () => ({ data: COFFRE_DE_L_AGENCE }));
  const { client } = rendre(
    <ToastProvider>
      <EspaceDesDocuments />
    </ToastProvider>,
  );
  return { profils, client };
}

const lus = (chemin: string) => api.appels(chemin).length;

describe('les profils ne se lisent pas (P284.06, TCK-3374)', () => {
  it('ni coffre personnel, ni « Aucun document » : l’échec se dit, et « Réessayer » mène aux documents de l’agence', async () => {
    const { profils } = ouvrir();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await act(async () => api.auRepos());
    expect(lus('/api/me/document-vault')).toBe(0);
    expect(lus('/api/agency/document-vault')).toBe(0);
    expect(screen.queryByText(/Aucun document/)).not.toBeInTheDocument();

    profils.statut = 200;
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(lus('/api/agency/document-vault')).toBeGreaterThan(0));
    expect(lus('/api/me/document-vault')).toBe(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('des profils déjà lus dont la relecture tombe gardent les documents de l’agence', async () => {
    const { profils, client } = ouvrir();
    await screen.findByRole('alert');
    profils.statut = 200;
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(lus('/api/agency/document-vault')).toBeGreaterThan(0));

    profils.statut = 503;
    await act(async () => {
      await client.refetchQueries({ queryKey: ['me', 'profiles'] });
      await api.auRepos();
    });
    expect(lus('/api/me/document-vault')).toBe(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
