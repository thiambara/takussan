import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

const useApiQueryMock = vi.fn();
vi.mock('@/hooks/useApiQuery', () => ({
  useApiQuery: (...args: unknown[]) => useApiQueryMock(...args),
}));
const AUTH = vi.hoisted(() => ({ user: null as { agency_id: number | null } | null }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => AUTH }));

import { useAgencyInvoiceDefaults } from '../useAgencyInvoiceDefaults';

/** P133.01 (TCK-1413) — le taux par défaut de l'agence de l'émetteur, lu sur `GET /api/agencies/{id}`. */
describe('useAgencyInvoiceDefaults', () => {
  beforeEach(() => {
    useApiQueryMock.mockReset();
    AUTH.user = null;
  });

  it('sans agence, ne demande rien et ne se dit pas prêt', () => {
    useApiQueryMock.mockReturnValue({ data: undefined });
    const { result } = renderHook(() => useAgencyInvoiceDefaults());

    expect(result.current).toMatchObject({ taxRate: null, currency: null, ready: false, aLire: false });
    expect(useApiQueryMock.mock.calls[0]![2]).toMatchObject({ enabled: false });
  });

  it('lit le taux de l’agence de l’émetteur', () => {
    AUTH.user = { agency_id: 4 };
    useApiQueryMock.mockReturnValue({ data: { data: { id: 4, default_tax_rate: 18 } } });
    const { result } = renderHook(() => useAgencyInvoiceDefaults());

    expect(useApiQueryMock.mock.calls[0]![1]).toBe('/api/agencies/4');
    expect(result.current).toMatchObject({ taxRate: 18, currency: null, ready: true, aLire: false });
  });

  it('une agence sans taux est prête, à `null`', () => {
    AUTH.user = { agency_id: 4 };
    useApiQueryMock.mockReturnValue({ data: { data: { id: 4, default_tax_rate: null } } });
    const { result } = renderHook(() => useAgencyInvoiceDefaults());

    expect(result.current).toMatchObject({ taxRate: null, currency: null, ready: true, aLire: false });
  });

  it('une agence non lue reste à lire, en cours comme en échec (TCK-3489)', () => {
    AUTH.user = { agency_id: 4 };
    for (const lecture of [{ data: undefined, isError: false }, { data: undefined, isError: true }]) {
      useApiQueryMock.mockReturnValue(lecture);
      const { result } = renderHook(() => useAgencyInvoiceDefaults());
      expect(result.current).toMatchObject({ taxRate: null, currency: null, ready: false, aLire: true, lecture });
    }
  });

  it('lit la devise de l’agence (P133.03), et écarte une devise de facture inconnue', () => {
    AUTH.user = { agency_id: 4 };
    useApiQueryMock.mockReturnValue({ data: { data: { id: 4, currency: 'EUR' } } });
    expect(renderHook(() => useAgencyInvoiceDefaults()).result.current.currency).toBe('EUR');

    useApiQueryMock.mockReturnValue({ data: { data: { id: 4, currency: 'GBP' } } });
    expect(renderHook(() => useAgencyInvoiceDefaults()).result.current.currency).toBeNull();
  });
});
