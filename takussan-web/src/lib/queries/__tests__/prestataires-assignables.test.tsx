import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendreLeHook } from '@/test/rendu';
import { useAssignableProviders } from '../maintenance';

const api = doublerLApi();

/** P281.03 (TCK-3367) — le bloc « Prestataire » de la demande ne propose que ce que l'assignation accepte. */
describe('useAssignableProviders', () => {
  it('demande les prestataires assignables du métier', async () => {
    api.sur('GET', '/api/agencies/1/service-providers', { data: [] });
    const { result } = rendreLeHook(() => useAssignableProviders(1, 'plumbing'));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const [appel] = api.appels('/api/agencies/1/service-providers');
    expect(appel.requete.get('filter[assignable]')).toBe('1');
    expect(appel.requete.get('filter[specialty]')).toBe('plumbing');
  });
});
