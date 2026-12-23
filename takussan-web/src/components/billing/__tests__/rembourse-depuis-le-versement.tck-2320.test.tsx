import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { withIntl } from '@/test/intl';
import type { PlatformPayout } from '@/types/super-admin';

/**
 * TCK-2320 (P39.07) — un reversement de la plateforme déjà versé dont une ligne a été remboursée
 * depuis est signalé : une pastille dans la liste (`PayoutTable`, console d'agence). Aucun montant :
 * la compensation n'est pas décidée. TCK-3044 : le cas de la console (pastille et références dans le
 * panneau) vit dans `admin/super/reversements/__tests__/reversements.test.tsx`.
 */
import { PayoutTable } from '../PayoutTable';

const VERSE: PlatformPayout = {
  id: 7,
  agency_id: 3,
  period_start: '2026-09-01',
  period_end: '2026-09-30',
  gross_amount: 500000,
  platform_fee_amount: 50000,
  net_amount: 450000,
  currency: 'XOF',
  status: 'paid',
  approved_by: 2,
  processed_at: '2026-10-01T10:00:00+00:00',
  failure_reason: null,
  metadata: null,
  refunded_since_paid: [
    { payment_type: 'lease_payment', payment_id: 11, reference_number: 'LPY-AAA', refunded_at: '2026-10-12T10:00:00+00:00' },
    { payment_type: 'booking_payment', payment_id: 4, reference_number: 'BPY-BBB', refunded_at: '2026-10-13T10:00:00+00:00' },
  ],
  created_at: null,
  updated_at: null,
};

describe('Reversement remboursé depuis son versement', () => {
  it('la liste porte une pastille sur le seul reversement signalé', () => {
    render(withIntl(<PayoutTable payouts={[VERSE, { ...VERSE, id: 8, refunded_since_paid: [] }]} />));

    expect(screen.getAllByText('Remboursé depuis')).toHaveLength(1);
  });
});
