import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { withIntl } from '@/test/intl';
import { rendre as rendreAvecLApi } from '@/test/rendu';
import type { AgencyRole } from '@/types/agency-role';
import { AgencyRolesConsole } from '../AgencyRolesConsole';

const { useApiQuery } = vi.hoisted(() => ({ useApiQuery: vi.fn() }));
vi.mock('@/hooks/useApiQuery', async (original) => ({
  ...(await original<typeof import('@/hooks/useApiQuery')>()),
  useApiQuery,
}));

const PROMESSE = /Vous pourrez ensuite cocher ses capacités/;
const LIMITE = /Partez des capacités d'un rôle existant : vous ne pourrez pas les modifier ensuite\./;
const LECTURE_SEULE =
  'Ce rôle est en lecture seule pour vous : le changer demande la capacité « Modifier un rôle personnalisé ».';

function role(over: Partial<AgencyRole>): AgencyRole {
  return {
    id: 1,
    agency_id: 1,
    name: 'Comptable',
    base_profile_type: 'agent',
    description: null,
    is_system: false,
    is_clonable: true,
    capabilities: [],
    profiles_count: 0,
    ...over,
  };
}

/** `capacites: null` : la lecture des capacités n'a rien rendu (en cours, ou en échec). */
function rendre(capacites: readonly string[] | null, roles: AgencyRole[] = [role({})]) {
  useApiQuery.mockImplementation((_cle: unknown, chemin: string) => {
    const reponse = (data: unknown) => ({
      data: data === undefined ? undefined : { data },
      isLoading: false,
      isError: data === undefined,
      error: null,
      refetch: vi.fn(),
    });
    if (chemin === '/api/me/capabilities') {
      return reponse(capacites === null ? undefined : { agency_id: 1, capabilities: capacites });
    }
    if (chemin === '/api/capabilities') return reponse({ domains: [], total: 0, platform_reserved: [] });
    return reponse(roles);
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      {withIntl(<AgencyRolesConsole agencyId={1} />)}
    </QueryClientProvider>,
  );
}

/** P291.07 (TCK-3443) — créer un rôle sans pouvoir le modifier : l'écran le dit. */
describe('<AgencyRolesConsole> — sans `roles.edit_custom`', () => {
  beforeEach(() => vi.clearAllMocks());

  it('le dialogue ne promet plus de cocher ensuite, et la lecture seule est expliquée', async () => {
    rendre(['roles.create_custom']);
    expect(screen.getByText(LECTURE_SEULE)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Créer un rôle' }));
    expect(await screen.findByText(LIMITE)).toBeInTheDocument();
    expect(screen.queryByText(PROMESSE)).toBeNull();
  });

  it('avec la capacité, la promesse reste et rien ne parle de lecture seule', async () => {
    rendre(['roles.create_custom', 'roles.edit_custom']);
    expect(screen.queryByText(LECTURE_SEULE)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Créer un rôle' }));
    expect(await screen.findByText(PROMESSE)).toBeInTheDocument();
    expect(screen.queryByText(LIMITE)).toBeNull();
  });

  it('un rôle système garde sa propre raison', () => {
    rendre(['roles.create_custom'], [role({ is_system: true })]);
    expect(screen.getByTestId('agency-role-system-notice')).toBeInTheDocument();
    expect(screen.queryByText(LECTURE_SEULE)).toBeNull();
  });

  it('capacités non lues : la panne est dite, la raison n’est pas affirmée', () => {
    rendre(null);
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.getByTestId('agency-role-editor')).toBeInTheDocument();
    expect(screen.queryByText(LECTURE_SEULE)).toBeNull();
  });
});

/** P306.02 — le focus après la suppression d’un rôle. Les vrais hooks, une API doublée au niveau de `fetch`. */
describe('<AgencyRolesConsole> — le focus après une suppression', () => {
  const api = doublerLApi();

  async function ouvrirLaSuppression(nom: string, noms: readonly string[]) {
    const vrai = await vi.importActual<typeof import('@/hooks/useApiQuery')>('@/hooks/useApiQuery');
    useApiQuery.mockImplementation(vrai.useApiQuery);
    const etat = { roles: noms.map((n, i) => role({ id: i + 1, name: n })) };
    const id = etat.roles.find((r) => r.name === nom)!.id;
    api.parDefaut({ data: { domains: [], total: 0, platform_reserved: [] } });
    api.sur('GET', '/api/me/capabilities', { data: { agency_id: 1, capabilities: ['roles.create_custom', 'roles.delete_custom'] } });
    api.sur('GET', '/api/agencies/1/roles', () => ({ data: etat.roles }));
    api.sur('DELETE', `/api/agencies/1/roles/${id}`, () => {
      etat.roles = etat.roles.filter((r) => r.id !== id);
      return {};
    });
    rendreAvecLApi(<AgencyRolesConsole agencyId={1} />);
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole('button', { name: 'Supprimer' }))[noms.indexOf(nom)]!);
    return { user, dialogue: await screen.findByRole('dialog') };
  }
  const choisir = (nom: string) => screen.getByRole('button', { name: new RegExp(`^Sélectionner le rôle ${nom}`) });

  it.each([
    ['la suivante', 'Comptable', 'Négociateur'],
    ['la précédente, pour la dernière', 'Stagiaire', 'Négociateur'],
  ])('va à %s, sur le bouton qui l’ouvre', async (_cas, nom, voisin) => {
    const { user, dialogue } = await ouvrirLaSuppression(nom, ['Comptable', 'Négociateur', 'Stagiaire']);
    await user.click(within(dialogue).getByRole('button', { name: /^Supprimer/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(choisir(voisin)).toHaveFocus());
  });

  it('va à « Créer un rôle » quand il ne reste rien', async () => {
    const { user, dialogue } = await ouvrirLaSuppression('Comptable', ['Comptable']);
    await user.click(within(dialogue).getByRole('button', { name: /^Supprimer/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Créer un rôle' })).toHaveFocus());
  });

  it('annulé, revient au bouton d’origine', async () => {
    const { user, dialogue } = await ouvrirLaSuppression('Négociateur', ['Comptable', 'Négociateur']);
    await user.click(within(dialogue).getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Supprimer' })[1]).toHaveFocus());
  });
});
