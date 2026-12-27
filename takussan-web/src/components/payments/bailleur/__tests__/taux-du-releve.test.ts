import { describe, expect, it } from 'vitest';
import { tauxUnique } from '../adresse';

/** P362.02 (TCK-4090) — le taux du mandat de gestion n'est pas celui de la commission d'une vente. */
describe('tauxUnique', () => {
  it("ne lit pas la commission d'une vente comme celle du mandat", () => {
    const vente = [{ payment_type: 'sale_price', commission_rate: 4.44444444 }, { payment_type: 'deposit', commission_rate: 4.44444444 }];
    expect(tauxUnique({ lease_payments: vente })).toBeNull();
    expect(tauxUnique({ lease_payments: [...vente, { payment_type: 'rent', commission_rate: 10 }] })).toBe(10);
    // L'acompte d'un séjour, lui, porte le taux de l'agence.
    expect(tauxUnique({ booking_payments: [{ payment_type: 'deposit', commission_rate: 8 }] })).toBe(8);
  });
});
