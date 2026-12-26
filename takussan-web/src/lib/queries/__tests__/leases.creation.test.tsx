import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendreLeHook } from '@/test/rendu';

import { useCreateLease, type CreateLeasePayload } from '../leases';

const api = doublerLApi();

describe('useCreateLease', () => {
  it('TCK-4032 (P350.07) — réessayer après une réponse perdue repart sous la même clé ; un autre bail, sous une neuve', async () => {
    const corps = { property_id: 1, tenant_id: 2, type: 'residential_rent', deposit_amount: 0 } as unknown as CreateLeasePayload;
    const { result } = rendreLeHook(() => useCreateLease());

    api.refuser('POST', '/api/leases', 502, { message: 'x' });
    await act(async () => void (await result.current.mutateAsync(corps).catch(() => undefined)));
    api.sur('POST', '/api/leases', { data: { id: 9 } }, 201);
    await act(async () => void (await result.current.mutateAsync(corps)));
    await act(async () => void (await result.current.mutateAsync(corps)));

    const cles = api.appels('/api/leases').map((appel) => appel.entetes['idempotency-key']);
    expect(cles).toHaveLength(3);
    expect(cles[0]).toBeTruthy();
    expect(cles[1]).toBe(cles[0]);
    expect(cles[2]).not.toBe(cles[0]);
  });
});
