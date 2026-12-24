import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * P273.06 (TCK-3333) — la page des rôles s'ouvre à qui les définit sans pouvoir déléguer : la section
 * des délégations, que l'API lui refuse, ne se rend pas.
 */
const capacites = vi.hoisted(() => ({ lues: [] as string[] | null }));
vi.mock('@/lib/access/pages-admin-server', () => ({
  garderPageAdmin: async () => undefined,
  capacitesDuProfilActif: async () => capacites.lues,
}));
vi.mock('@/app/actions/auth', () => ({ getMeAction: async () => ({ id: 1, agency_id: 7, roles: ['agency_admin'] }) }));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/components/admin/roles/AgencyRolesConsole', () => ({ AgencyRolesConsole: () => <p>console des rôles</p> }));
vi.mock('@/components/admin/roles/RoleDelegationsSection', () => ({ RoleDelegationsSection: () => <p>délégations</p> }));

import AdminRolesPage from '../page';

describe('/app/agency/roles', () => {
  beforeEach(() => {
    capacites.lues = [];
  });

  it.each([
    ['roles.edit_custom seule', ['roles.edit_custom'], false],
    ['team.delegate_role', ['team.assign_role', 'team.delegate_role'], true],
    ['capacités illisibles', null, true],
  ])('%s', async (_cas, lues, delegations) => {
    capacites.lues = lues;
    render(await AdminRolesPage());

    expect(screen.getByText('console des rôles')).toBeInTheDocument();
    expect(screen.queryByText('délégations') !== null).toBe(delegations);
  });
});
