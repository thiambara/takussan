import { describe, expect, it } from 'vitest';

import { formatteursPour } from '@/lib/format/useFormatteurs';

import { direLesMontants, montantsDe, sommerParDevise } from '../par-devise';

const f = formatteursPour('fr');
const dire = (m: Parameters<typeof direLesMontants>[0]) => direLesMontants(m, f.montantCourt).replace(/[\u00a0\u202f]/g, ' ');

describe('un total par devise (P258.03)', () => {
  it('dit la devise de l’agence d’abord, les autres à la suite', () => {
    const cellule = { amount: 100_000, other_currencies: [{ currency: 'EUR', amount: 1_000 }] };
    expect(dire(montantsDe(cellule, 'amount', 'XOF'))).toBe('100 000 F + 1 000,00 €');
  });

  it('tait un montant nul, sauf à n’avoir que lui', () => {
    expect(dire(montantsDe({ amount: 0, other_currencies: [{ currency: 'EUR', amount: 50 }] }, 'amount', 'XOF'))).toBe('50,00 €');
    expect(dire(montantsDe({ amount: 0 }, 'amount', 'XOF'))).toBe('0 F');
  });

  it('somme une liste devise par devise', () => {
    const lignes = [
      { currency: 'EUR', montant: 10 },
      { currency: 'XOF', montant: 5_000 },
      { currency: null, montant: 1_000 },
      { currency: 'EUR', montant: 2 },
    ];
    expect(sommerParDevise(lignes, 'XOF')).toEqual([
      { currency: 'XOF', montant: 6_000 },
      { currency: 'EUR', montant: 12 },
    ]);
    expect(sommerParDevise([], 'EUR')).toEqual([{ currency: 'EUR', montant: 0 }]);
  });
});
