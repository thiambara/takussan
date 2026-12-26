import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { AgencyRole } from '@/types/agency-role';
import { AgencyRoleEditor } from '../AgencyRoleEditor';

const api = doublerLApi();
const ROLE_URL = '/api/agencies/1/roles/7';
const CAPACITES = `${ROLE_URL}/capabilities`;
const PHRASE = 'Le nom et la description sont enregistrés ; les capacités ne le sont pas.';

const ROLE: AgencyRole = {
  id: 7,
  agency_id: 1,
  name: 'Agent senior',
  base_profile_type: 'agent',
  description: 'Les agents confirmés',
  is_system: false,
  is_clonable: true,
  capabilities: ['properties.create'],
  profiles_count: 2,
};

/** P350.08 (TCK-4042) — l'identité, puis les capacités : quand la seconde écriture est refusée, l'écran dit la première. */
describe('<AgencyRoleEditor> — un enregistrement fait à moitié', () => {
  beforeEach(() => {
    api.sur('GET', '/api/capabilities', { data: { domains: [{ domain: 'properties', capabilities: ['properties.create', 'properties.publish'] }], total: 2, platform_reserved: [] } });
    api.sur('PATCH', ROLE_URL, { data: ROLE });
    api.refuser('PUT', CAPACITES, 422, { message: 'Capacité refusée' });
  });

  async function enregistrer({ nom, capacite }: { readonly nom: boolean; readonly capacite: boolean }) {
    const user = userEvent.setup();
    rendre(<AgencyRoleEditor agencyId={1} role={ROLE} canEdit />);
    const cases = await screen.findAllByRole('checkbox');
    if (nom) await user.type(screen.getByLabelText('Nom du rôle'), ' 2');
    if (capacite) await user.click(cases.find((c) => !(c as HTMLInputElement).checked)!);
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await act(() => api.auRepos());
    return user;
  }

  it('l’identité enregistrée, les capacités refusées : la raison et la phrase ; la phrase part au geste suivant', async () => {
    const user = await enregistrer({ nom: true, capacite: true });
    expect(screen.getByText('Capacité refusée')).toBeInTheDocument();
    expect(screen.getByText(PHRASE)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Annuler les modifications' }));
    expect(screen.queryByText(PHRASE)).toBeNull();
  });

  it('l’identité non modifiée : la raison seule', async () => {
    await enregistrer({ nom: false, capacite: true });
    expect(screen.getByText('Capacité refusée')).toBeInTheDocument();
    expect(screen.queryByText(PHRASE)).toBeNull();
  });

  it('l’identité elle-même refusée : la raison seule, et les capacités ne partent pas', async () => {
    api.refuser('PATCH', ROLE_URL, 422, { message: 'Nom déjà pris' });
    await enregistrer({ nom: true, capacite: true });
    expect(screen.getByText('Nom déjà pris')).toBeInTheDocument();
    expect(screen.queryByText(PHRASE)).toBeNull();
    expect(api.appels(CAPACITES)).toHaveLength(0);
  });
});
