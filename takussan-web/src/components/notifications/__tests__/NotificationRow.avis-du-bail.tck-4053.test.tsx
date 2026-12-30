import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { AppNotification } from '@/lib/notifications';
import { withIntl } from '@/test/intl';

import { NotificationRow } from '../NotificationRow';

/** TCK-4053 (P355.05, .07, .08) — la cloche dit la même variante que `NotificationCode::variant()`, sans trou. */
const argent = (n: number) => ({ amount: `${n}.00`, currency: 'XOF' });
const TYPES = { amount: 'money', rent: 'money', late_fee: 'money', due_date: 'date', end_date: 'date', start_date: 'date', property: 'text', reference: 'text' } as const;

function texte(code: string, params: AppNotification['params']): string {
  const n: AppNotification = {
    id: 11, type: 'payment', code, params, param_types: TYPES, target: null,
    title: 'Titre écrit par l’API', body: 'Corps écrit par l’API', is_read: false, read_at: null, created_at: '2026-11-06T08:00:00+00:00',
  };
  render(withIntl(<ul><NotificationRow notification={n} onOpen={vi.fn()} onToggleRead={vi.fn()} /></ul>));
  const rendu = (screen.getByRole('list').textContent ?? '').replace(/[\s  ]+/g, ' ');
  expect(rendu).not.toMatch(/écrit par l’API|notifications\.codes/);
  return rendu;
}

describe('NotificationRow — les avis du bail (TCK-4053)', () => {
  const ABANDON = { due_date: '2026-09-29', amount: argent(150000), property: 'Villa Ngor' };

  it('l’échéance abandonnée dit la pénalité quand il y en a une, et seulement alors', () => {
    expect(texte('lease_payment.written_off', { ...ABANDON, late_fee: argent(7500) })).toMatch(/pénalité de retard de 7 500/);
  });

  it('sans pénalité, le texte n’en parle pas', () => {
    expect(texte('lease_payment.written_off', ABANDON)).not.toMatch(/pénalité/);
  });

  it('une vente activée ne parle pas de loyer', () => {
    expect(texte('lease.activated_landlord', { reference: 'BAIL-7', property: 'Villa Ngor', start_date: '2026-10-01' })).not.toMatch(/loyer/i);
  });

  it('un bail activé dit son loyer', () => {
    expect(texte('lease.activated_landlord', { reference: 'BAIL-7', property: 'Villa Ngor', start_date: '2026-10-01', rent: argent(300000) })).toMatch(/300 000/);
  });

  it('des charges ajoutées sans date n’inventent pas de date', () => {
    expect(texte('lease_payment.charges_added', { amount: argent(20000), property: 'Villa Ngor' })).not.toMatch(/ le |undefined|null|\{/);
  });
});
