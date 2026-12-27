import { describe, expect, it } from 'vitest';

import { coutDEntreeTotal, moisDeLaPremiereEcheance, totalALEntreeDuBail } from '../cout-d-entree';

/**
 * TCK-2643 — le total à l'entrée d'un bail en saisie suit la formule de `CoutDEntree` (une seule
 * source, décision de la session), sur les valeurs du formulaire.
 */
describe('totalALEntreeDuBail (TCK-2643)', () => {
  it('rend le total de la maquette : 670 000 + 25 000 + caution 1 340 000, un mois d’avance', () => {
    expect(
      totalALEntreeDuBail({ loyer: 670_000, charges: 25_000, caution: 1_340_000, moisDAvance: 1, moisDeFrais: 0, devise: 'XOF' }),
    ).toEqual({ total: 2_035_000, loyer: 670_000, charges: 25_000, caution: 1_340_000, frais: 0, moisDAvance: 1 });
  });

  it('égale le coût d’entrée du bien quand la caution vaut ses mois', () => {
    const bien = { price: 333_333, currency: 'XOF', contract_type: 'rent', rent_period: 'monthly', advance_months: 2, deposit_months: 3, agency_fee_months: 1.5, monthly_charges: 12_500 };
    const duBail = totalALEntreeDuBail({ loyer: 333_333, charges: 12_500, caution: 333_333 * 3, moisDAvance: 2, moisDeFrais: 1.5, devise: 'XOF' });

    expect(duBail?.total).toBe(coutDEntreeTotal(bien));
  });

  it('prend la caution saisie, pas un nombre de mois', () => {
    expect(totalALEntreeDuBail({ loyer: 152_500, charges: null, caution: 75_500, moisDAvance: 1, moisDeFrais: null, devise: 'XOF' })?.total).toBe(228_000);
  });

  it.each([null, undefined, 0])('avance %s : le premier mois compte, charges comprises (TCK-3861)', (moisDAvance) => {
    expect(totalALEntreeDuBail({ loyer: 300_000, charges: 20_000, caution: 600_000, moisDAvance, moisDeFrais: null, devise: 'XOF' })).toMatchObject({
      total: 920_000, loyer: 300_000, charges: 20_000, moisDAvance: 1,
    });
  });

  it('un bail au trimestre compte les trois mois de sa première échéance, un bail plus court les siens (TCK-4073)', () => {
    const base = { loyer: 300_000, charges: 20_000, caution: 600_000, moisDAvance: 1, moisDeFrais: null, devise: 'XOF' };
    expect(totalALEntreeDuBail({ ...base, moisParEcheance: moisDeLaPremiereEcheance('quarterly') })).toMatchObject({ total: 1_560_000, loyer: 900_000, charges: 60_000 });
    expect(totalALEntreeDuBail({ ...base, moisDAvance: 4, moisParEcheance: 3 })).toMatchObject({ loyer: 1_200_000 });
    expect(moisDeLaPremiereEcheance('yearly', '2026-11-15', '2027-03-14')).toBe(5);
    expect(moisDeLaPremiereEcheance('monthly', '2026-11-15', '2027-03-14')).toBe(1);
  });

  it('ne rend rien sans loyer (une vente)', () => {
    expect(totalALEntreeDuBail({ loyer: null, charges: 0, caution: 0, moisDAvance: 1, moisDeFrais: 0, devise: 'XOF' })).toBeNull();
  });
});
