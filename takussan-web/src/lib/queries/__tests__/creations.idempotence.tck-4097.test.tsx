import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useApiMutation } from '@/hooks/useApiQuery';
import { useUploadDocument } from '../documents';
import { useCreateInventory } from '../inventory';
import { usePlanVisit } from '../visits';

/** TCK-4097 (angle 397, ADR-0072) — l'état des lieux, le document et la visite planifiée partent sous une clé d'idempotence. */
vi.mock('@/hooks/useApiQuery', () => ({ useApiMutation: vi.fn(), useApiQuery: vi.fn() }));

describe('créations — clé d’idempotence (TCK-4097)', () => {
  beforeEach(() => vi.mocked(useApiMutation).mockClear());

  it.each([
    ['/api/inventories', useCreateInventory],
    ['/api/documents', useUploadDocument],
    ['/api/property-visits', usePlanVisit],
  ])('%s demande l’option idempotence', (path, useCreation) => {
    useCreation();

    expect(vi.mocked(useApiMutation)).toHaveBeenCalledWith(
      expect.objectContaining({ path, method: 'POST' }),
      expect.objectContaining({ idempotence: true }),
    );
  });
});
