/** TCK-3166 — la fiche du bien se relit quand l'un de ses blocs, lu au navigateur, passe à un 403. */
import { act } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { PropertyDetail } from '@/types/property';

const routeur = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  useRouter: () => routeur,
}));

import { PropertyDetailTabs } from '../PropertyDetailTabs';

const api = doublerLApi();
const bien = { id: 42, contract_type: 'sale', rent_period: null, photos: [], price_history: [], abilities: {} } as unknown as PropertyDetail;

it('les blocs de la fiche lus puis refusés : la page se relit une fois', async () => {
  let refuse = false;
  api.sur('GET', /.*/, () => {
    if (refuse) throw new ApiError(403, {});
    return { data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 20 } };
  });
  const { client } = rendre(<PropertyDetailTabs property={bien} tags={[]} />);
  await act(() => api.auRepos());
  expect(routeur.refresh).not.toHaveBeenCalled();
  refuse = true;
  await act(async () => {
    await client.refetchQueries();
    await api.auRepos();
  });
  expect(routeur.refresh).toHaveBeenCalledTimes(1);
});
