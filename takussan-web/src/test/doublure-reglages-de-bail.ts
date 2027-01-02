import type { LeaseDefaults } from '@/types/lease';

const REGLAGES = new Map<number, { data: { data: LeaseDefaults } }>();

/**
 * TCK-3491 — `useLeaseDefaults` d'un bien dont les réglages sont lus et ne préremplissent aucun montant, pour les tests
 * qui n'en parlent pas : tant qu'ils ne sont pas lus, la création du bail est fermée. Une référence STABLE par bien, comme
 * les données de React Query.
 */
export function reglagesDeBailLus(bien: number | null | undefined): { readonly data: { readonly data: LeaseDefaults } | undefined } {
  if (!bien) return { data: undefined };
  const connus = REGLAGES.get(bien) ?? {
    data: {
      data: {
        property_id: bien,
        type: 'residential_rent',
        currency: 'XOF',
        property_price: null,
        monthly_rent: null,
        sale_price: null,
        monthly_charges: null,
        deposit_months: null,
        deposit_amount: null,
        advance_months: null,
        agency_fee_months: null,
        payment_day: { value: 1, source: 'platform' },
        entry_month_billing: { value: 'prorated', source: 'platform' },
        late_fee_percent: { value: 0, source: 'platform' },
        late_fee_grace_days: { value: 5, source: 'platform' },
        early_termination_penalty_months: { value: 0, source: 'platform' },
        rent_review_max_pct: { value: 10, source: 'platform' },
        open_applications: [],
      } satisfies LeaseDefaults,
    },
  };
  REGLAGES.set(bien, connus);
  return connus;
}
