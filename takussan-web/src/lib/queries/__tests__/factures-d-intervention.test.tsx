/**
 * Les lectures et écritures des factures d'intervention (`lib/queries/payments`).
 *
 * TCK-3135 (ADR-0139) — les gestes se demandent (`include=abilities`), et un reversement qui aboutit,
 * échoue ou s'annule les change : la facture se relit, sinon « Payer » resterait celui d'avant.
 */
import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendreLeHook } from '@/test/rendu';

import { usePayoutCancel, usePayoutMarkFailed, usePayoutMarkProcessed, useServiceProviderBills } from '../payments';

const CHEMIN = '/api/service-provider-bills';
const api = doublerLApi()
  .sur('GET', CHEMIN, { data: [], meta: { total: 0, per_page: 20, current_page: 1, last_page: 1 } })
  .sur('POST', /^\/api\/payouts\/31\//, { data: { id: 31 } });

describe('useServiceProviderBills', () => {
  it('demande les gestes pour l’agence, jamais pour le prestataire qui lit les siennes', async () => {
    const agence = rendreLeHook(() => useServiceProviderBills({ agency_id: 3, avecGestes: true }));
    await waitFor(() => expect(agence.result.current.isSuccess).toBe(true));
    expect(api.appels(CHEMIN)[0].requete.get('include')).toBe('abilities');

    api.oublierLesAppels();
    const prestataire = rendreLeHook(() => useServiceProviderBills({ provider_id: 77 }));
    await waitFor(() => expect(prestataire.result.current.isSuccess).toBe(true));
    expect(api.appels(CHEMIN)[0].requete.has('include')).toBe(false);
  });

  it.each([
    ['annulé', () => usePayoutCancel(31), undefined],
    ['échoué', () => usePayoutMarkFailed(31), { failed_reason: 'Compte fermé' }],
    ['marqué payé', () => usePayoutMarkProcessed(31), {}],
  ] as const)('un reversement %s relit les factures et leurs gestes', async (_nom, geste, corps) => {
    const { result } = rendreLeHook(() => ({
      factures: useServiceProviderBills({ agency_id: 3, avecGestes: true }),
      reversement: (geste as () => { mutateAsync: (v: unknown) => Promise<unknown> })(),
    }));
    await waitFor(() => expect(result.current.factures.isSuccess).toBe(true));
    expect(api.appels(CHEMIN)).toHaveLength(1);

    await act(() => result.current.reversement.mutateAsync(corps));
    await waitFor(() => expect(api.appels(CHEMIN)).toHaveLength(2));
  });
});
