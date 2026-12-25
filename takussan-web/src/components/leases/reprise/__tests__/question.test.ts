import { describe, expect, it } from 'vitest';

import { lireLaReponse, moisAProposer, moisDArriere, questionALaCreation, saisieDuBail } from '../question';

const base = { fin: null, caution: 300_000, vente: false, aujourdhui: '2026-12-25' };

describe('la reprise d’un bail déjà commencé (ADR-0152, TCK-3756)', () => {
  it('ne pose la question que d’un bail commencé avant aujourd’hui, jamais d’une vente', () => {
    expect(questionALaCreation({ ...base, debut: '2026-12-25' })).toBeNull();
    expect(questionALaCreation({ ...base, debut: '2026-10-01', vente: true })).toBeNull();
    expect(questionALaCreation({ ...base, debut: '' })).toBeNull();
    expect(questionALaCreation({ ...base, debut: '2026-12-24' })).toMatchObject({ deposit: true });
  });

  it('borne les mois au terme du bail, sinon à onze mois d’avance', () => {
    expect(questionALaCreation({ ...base, debut: '2026-10-01' })?.months).toEqual({ from: '2026-10', to: '2027-11' });
    expect(questionALaCreation({ ...base, debut: '2026-10-01', fin: '2027-02-28' })?.months.to).toBe('2027-02');
  });

  it('propose le mois courant d’abord, puis les passés, puis ceux payés d’avance', () => {
    const question = { months: { from: '2026-10', to: '2027-01' }, deposit: false, declared: false };
    expect(moisAProposer(question, '2026-12')).toEqual([
      { mois: '2026-12', dAvance: false },
      { mois: '2026-11', dAvance: false },
      { mois: '2026-10', dAvance: false },
      { mois: '2027-01', dAvance: true },
    ]);
  });

  it('compte les seuls mois d’arriéré antérieurs au mois courant', () => {
    const question = { months: { from: '2026-10', to: '2027-01' }, deposit: false, declared: false };
    expect(moisDArriere(question, 'none', '2026-12')).toBe(2);
    expect(moisDArriere(question, '2026-10', '2026-12')).toBe(1);
    expect(moisDArriere(question, '2026-11', '2026-12')).toBe(0);
    expect(moisDArriere(question, '', '2026-12')).toBe(0);
  });

  it('nomme chaque réponse manquante, et n’envoie le loyer d’alors que s’il sert', () => {
    const question = { months: { from: '2026-10', to: '2027-01' }, deposit: true, declared: false };
    expect(lireLaReponse(question, { rent_settled_until: '', deposit_settled: '', arrears_rent: null }, '2026-12')).toEqual({
      manquants: ['rent_settled_until', 'deposit_settled'],
    });
    expect(lireLaReponse(question, { rent_settled_until: '2026-12', deposit_settled: 'oui', arrears_rent: 150_000 }, '2026-12')).toEqual({
      declaration: { rent_settled_until: '2026-12', deposit_settled: true },
    });
    expect(lireLaReponse(question, { rent_settled_until: 'none', deposit_settled: 'non', arrears_rent: 140_000 }, '2026-12')).toEqual({
      declaration: { rent_settled_until: 'none', deposit_settled: false, arrears_rent: 140_000 },
    });
  });

  it('reprend la réponse d’un envoi précédent', () => {
    const settlement = { rent_settled_until: null, deposit_settled: true, arrears_rent: 90_000, declared_at: '2026-12-20T10:00:00+00:00' };
    const settlement_question = { months: { from: '2026-10', to: '2027-01' }, deposit: true, declared: true };
    expect(saisieDuBail({ settlement, settlement_question, monthly_rent: 100_000 })).toEqual({
      rent_settled_until: 'none',
      deposit_settled: 'oui',
      arrears_rent: 90_000,
    });
    expect(saisieDuBail({ settlement: { ...settlement, rent_settled_until: '2026-11-01' }, settlement_question, monthly_rent: 100_000 }).rent_settled_until).toBe('2026-11');
  });
});
