/**
 * TCK-2967 — les codes qui disent la fin d'une attente : la signature d'une partie, celle de toutes, la
 * visite annulée, et l'intervention annulée (rendue par son `data.status`, sans entrée propre).
 */
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { withIntl } from '@/test/intl';
import type { MessageMetadata } from '@/types/message';

import { useTexteMessageSysteme } from '../useTexteMessageSysteme';

function dire(meta: MessageMetadata, locale: 'fr' | 'en' = 'fr'): string {
  const { result } = renderHook(() => useTexteMessageSysteme(), {
    wrapper: ({ children }: { children: ReactNode }) => withIntl(children, locale),
  });
  return result.current(meta);
}

const objet = (type: string) => ({ type, id: 4 });

describe('useTexteMessageSysteme — TCK-2967', () => {
  it('nomme la partie qui a signé l’état des lieux, par son code', () => {
    // TCK-3553 — le retour en brouillon.
    expect(dire({ object: objet('inventory'), code: 'inventory.returned_to_draft', data: { type: 'move_in' } }))
      .toBe('L’état des lieux est revenu en brouillon : il devra être signé de nouveau.');
    expect(dire({ object: objet('inventory'), code: 'inventory.signed_by_party', data: { type: 'move_in', party: 'tenant' } }))
      .toBe('Le locataire a signé l’état des lieux.');
    expect(dire({ object: objet('inventory'), code: 'inventory.signed_by_party', data: { type: 'move_in', party: 'landlord' } }))
      .toBe('Le bailleur a signé l’état des lieux.');
    expect(dire({ object: objet('inventory'), code: 'inventory.signed_by_party', data: { type: 'move_in' } }))
      .toBe('Une partie a signé l’état des lieux.');
    expect(dire({ object: objet('inventory'), code: 'inventory.signed_by_party', data: { party: 'tenant' } }, 'en'))
      .toBe('The tenant signed the inspection.');
  });

  it('dit l’état des lieux contesté et l’échéance annulée (TCK-3743)', () => {
    expect(dire({ object: objet('inventory'), code: 'inventory.disputed', data: { type: 'move_in' } }))
      .toBe('L’état des lieux a été contesté.');
    expect(dire({ object: objet('lease_payment'), code: 'lease_payment.cancelled', data: { due_date: '2026-12-28' } }))
      .toBe('L’échéance du 28 décembre 2026 a été annulée : elle n’est plus à payer.');
  });

  it('ne dit pas « loyer » d’une caution ou de charges (TCK-4058)', () => {
    const payee = (kind?: string) => dire({ object: objet('lease_payment'), code: 'lease_payment.paid', data: { method: 'cash', ...(kind ? { kind } : {}) } });
    expect(payee()).toBe('Le loyer a été payé.');
    expect(payee('deposit')).toBe('La caution a été payée.');
    expect(payee('charges')).toBe('Les charges ont été payées.');
    expect(payee('sale_price')).toBe('Le paiement de la vente a été payé.');
    expect(dire({ object: objet('lease_payment'), code: 'lease_payment.receipt_issued', data: { kind: 'deposit' } })).toBe('Le reçu a été émis.');
    expect(dire({ object: objet('lease_payment'), code: 'lease_payment.overdue', data: { due_date: '2026-12-05', days_late: 2, kind: 'penalty' } }))
      .toBe('La pénalité du 5 décembre 2026 est en retard de 2 jours.');
  });

  it('dit le préavis retiré (TCK-3747)', () => {
    expect(dire({ object: objet('lease'), code: 'lease.notice_withdrawn', data: {} }))
      .toBe('Le préavis a été retiré : le bail continue.');
  });

  it('dit l’état des lieux signé par tous et la visite annulée', () => {
    expect(dire({ object: objet('inventory'), code: 'inventory.signed', data: { type: 'move_out' } }))
      .toBe('L’état des lieux est signé par toutes les parties.');
    expect(dire({ object: objet('property_visit'), code: 'visit.cancelled', data: {} })).toBe('La visite a été annulée.');
  });

  it('l’intervention annulée se lit par son statut, jamais par le libellé générique', () => {
    const texte = dire({ object: objet('maintenance_request'), code: 'maintenance.cancelled', data: { status: 'cancelled', from: 'open' } });
    expect(texte).not.toBe(dire({ object: objet('maintenance_request'), code: 'maintenance.inconnu', data: {} }));
    expect(texte).toMatch(/annul/i);
  });
});
