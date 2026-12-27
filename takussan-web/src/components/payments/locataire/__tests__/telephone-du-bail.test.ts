import { describe, expect, it } from 'vitest';

import type { ResumeDuLoyer } from '@/types/invoice';

import { telephoneDuBail } from '../resume';

/** TCK-4077 — le retour de paiement et « Demande envoyée » appellent l'agence du bail concerné. */
const RESUME = {
  lease: { id: 9, agency: { id: 2, name: 'Dakar Immo', phone: '+221338000000' } },
  offline_payment: { agency_phone: '+221338000000' },
  agencies: [
    { id: 2, name: 'Dakar Immo', phone: '+221338000000', lease_ids: [9], ongoing: true, payable_at_agency: 0, offline_payment: null },
    { id: 7, name: 'Thiès Habitat', phone: '+221339990000', lease_ids: [12], ongoing: true, payable_at_agency: 0, offline_payment: null },
  ],
} as unknown as ResumeDuLoyer;

describe('telephoneDuBail', () => {
  it('rend le numéro de l’agence du bail demandé, pas celui du bail le plus récent', () => {
    expect(telephoneDuBail(RESUME, 12)).toBe('+221339990000');
    expect(telephoneDuBail(RESUME, 9)).toBe('+221338000000');
  });

  it('un bail inconnu ou absent ne rend aucun numéro', () => {
    expect(telephoneDuBail(RESUME, 99)).toBeNull();
    expect(telephoneDuBail(RESUME, null)).toBeNull();
    expect(telephoneDuBail(undefined, 9)).toBeNull();
  });
});
