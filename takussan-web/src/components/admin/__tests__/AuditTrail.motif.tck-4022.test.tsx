import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { afficheA } from '@/test/affiche-a';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { AuditTrail } from '../AuditTrail';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

/**
 * TCK-4022 (P348.03 ; ADR-0044, amendement « ce que l'agence lit au journal », point 3) — des écrans promettent un
 * motif « visible dans le journal d'audit » : la ligne s'ouvre et montre le motif et la référence de paiement, rien
 * d'autre. Sans l'un ni l'autre, elle n'a pas de bouton. Le même balisage sert le téléphone et le bureau.
 */
const api = doublerLApi();
const compte = { utilisateur: { id: 1, roles: ['agency_admin'], agency_id: 7 } };
const VIDE = { reason: null, reason_code: null, payment_reference: null };

async function ligne(reste: object): Promise<HTMLElement> {
  api.sur('GET', '/api/agencies/7/members', { data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 100 } });
  api.sur('GET', '/api/activity-log', {
    data: [{
      id: 1, log_name: 'Review', event: 'review.removed', description: 'x', causer_id: 1, causer_type: 'App\\Models\\User',
      causer: { id: 1, name: 'Awa Ndiaye', email: null }, subject_type: 'App\\Models\\Review', subject_id: 3,
      properties: { status_before: 'SECRET-contenu' }, created_at: '2026-12-20T10:00:00Z', ...VIDE, ...reste,
    }],
    meta: { total: 1, current_page: 1, last_page: 1, per_page: 50 },
  });
  rendre(<AuditTrail />, { compte, url: '/app/agency/audit' });
  return (await screen.findAllByRole('row'))[1];
}

describe('Une ligne du journal de l’agence s’ouvre sur son motif et sa référence (TCK-4022)', () => {
  it.each([
    ['avis supprimé', { reason: 'Insulte envers un agent.', reason_code: 'offensive' }, 'Voir le motif', ['Motif : Propos injurieux — Insulte envers un agent.']],
    ['avis supprimé, motif libre', { reason: 'Hors charte.', reason_code: 'other' }, 'Voir le motif', ['Motif : Hors charte.']],
    ['commission annulée', { event: 'updated', subject_type: 'App\\Models\\CommissionEntry', reason_code: 'wrong_beneficiary' }, 'Voir le motif', ['Motif : Erreur de bénéficiaire']],
    ['commission remise à payer', { event: 'commission.reopened', subject_type: 'App\\Models\\CommissionEntry', reason: 'Payée deux fois.', payment_reference: 'W-778' }, 'Voir le motif', ['Motif : Payée deux fois.', 'Référence de paiement : W-778']],
    ['commission payée', { event: 'updated', subject_type: 'App\\Models\\CommissionEntry', payment_reference: 'W-778' }, 'Voir la référence', ['Référence de paiement : W-778']],
    ['paiement ignoré', { event: 'payment_ignored', subject_type: 'App\\Models\\LeasePayment', reason_code: 'cash_kept' }, 'Voir le motif', ['Motif : Espèces gardées à l’agence']],
  ])('%s', async (_cas, reste, geste, attendu) => {
    const rangee = await ligne(reste);
    const bouton = within(rangee).getByRole('button', { name: geste });
    for (const largeur of [390, 1280]) expect(afficheA(bouton, largeur)).toBe(true);
    expect(bouton).toHaveAttribute('aria-expanded', 'false');
    expect(rangee).not.toHaveTextContent('Motif :');

    await userEvent.click(bouton);
    const detail = document.getElementById(bouton.getAttribute('aria-controls') ?? '') as HTMLElement;
    expect([...detail.children].map((e) => e.textContent)).toEqual(attendu);
    for (const largeur of [390, 1280]) expect(afficheA(detail, largeur)).toBe(true);
    expect(rangee).not.toHaveTextContent('SECRET-contenu');

    await userEvent.click(within(rangee).getByRole('button', { name: 'Masquer' }));
    expect(rangee).not.toHaveTextContent('Référence de paiement :');
    expect(rangee).not.toHaveTextContent('Motif :');
  });

  it.each([
    ['sans motif ni référence', {}],
    ['geste de la plateforme au motif interne', { event: 'super_admin_credits_adjusted', by_platform: true }],
    ['code sans libellé', { event: 'booking_expired', reason_code: 'auto' }],
  ])('%s : pas de bouton', async (_cas, reste) => {
    expect(within(await ligne(reste)).queryByRole('button')).toBeNull();
  });
});
