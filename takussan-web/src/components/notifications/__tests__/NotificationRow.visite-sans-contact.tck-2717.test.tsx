import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import type { AppNotification } from '@/lib/notifications';
import { withIntl, type LocaleDeTest } from '@/test/intl';

import { NotificationRow } from '../NotificationRow';

/**
 * TCK-2717 — le bailleur d'un bien d'agence qui n'est pas du personnel reçoit « visite demandée »
 * SANS le contact du visiteur quand la visite est rattachée à une fiche (`contact` nul, miroir de
 * `NotificationCode::unnamedParams()`). La cloche dit alors le créneau seul, comme le corps rendu
 * par l'API (`body_unnamed`) — jamais « Pour joindre le visiteur : — ».
 */
function notification(code: string, params: AppNotification['params'], param_types: AppNotification['param_types']): AppNotification {
  return {
    id: 9,
    type: 'visit',
    code,
    params,
    param_types,
    target: null,
    title: 'Titre écrit par l’API',
    body: 'Corps écrit par l’API',
    is_read: false,
    read_at: null,
    created_at: '2026-11-06T08:00:00+00:00',
  };
}

function renderRow(n: AppNotification, locale: LocaleDeTest) {
  render(withIntl(<ul><NotificationRow notification={n} onOpen={vi.fn()} onToggleRead={vi.fn()} /></ul>, locale));
}

const CRENEAU = { property: 'Villa Ngor', scheduled_at: '2026-11-20T10:00:00+00:00', timezone: 'Africa/Dakar' };
const TYPES_CRENEAU = { property: 'text', scheduled_at: 'datetime', timezone: 'text', contact: 'text' } as const;
const JOUR = { property: 'Villa Ngor', date: '2026-11-20', window: 'morning' };
const TYPES_JOUR = { property: 'text', date: 'date', window: 'visit_window', contact: 'text' } as const;

/** Le corps se reconnaît à son ouverture (« Créneau demandé », « Requested day »…), pas à l'année : l'horodatage la porte aussi. */
const corpsDeLaLigne = () => screen.getByText(/^(Créneau|Jour|Requested) /).textContent ?? '';

describe('NotificationRow — visite demandée sans contact (TCK-2717)', () => {
  it.each([
    ['fr', /^Créneau demandé : 20 novembre 2026.*10:00\.$/],
    ['en', /^Requested slot: 20 November 2026.*10:00\.$/],
    ['wo', /^Créneau demandé : .*2026.*10:00\.$/],
  ] as const)('créneau : le corps sans contact ne nomme aucun moyen de joindre (%s)', (locale, attendu) => {
    renderRow(notification('visit.requested', { ...CRENEAU, contact: null }, TYPES_CRENEAU), locale);

    const corps = corpsDeLaLigne();
    expect(corps).toMatch(attendu);
    expect(document.body.textContent ?? '').not.toContain('—');
  });

  it.each([
    ['fr', /^Jour demandé : 20 novembre 2026, le matin — heure à fixer\.$/],
    ['en', /^Requested day: 20 November 2026, in the morning — time to be set\.$/],
    ['wo', /^Jour demandé : .*2026, le matin — heure à fixer\.$/],
  ] as const)('jour et plage : le corps sans contact ne nomme aucun moyen de joindre (%s)', (locale, attendu) => {
    renderRow(notification('visit.requested_window', { ...JOUR, contact: null }, TYPES_JOUR), locale);

    const corps = corpsDeLaLigne();
    expect(corps).toMatch(attendu);
    expect(corps).not.toMatch(/joindre|reach|jokkoo/i);
  });

  it('un contact présent garde la phrase d’origine, contact compris', () => {
    renderRow(notification('visit.requested', { ...CRENEAU, contact: '+221 77 000 00 00' }, TYPES_CRENEAU), 'fr');
    expect(corpsDeLaLigne()).toMatch(/^Créneau demandé : .*\. Pour joindre le visiteur : \+221 77 000 00 00\.$/);
  });

  it('un contact présent garde la phrase d’origine (jour et plage)', () => {
    renderRow(notification('visit.requested_window', { ...JOUR, contact: 'awa@example.com' }, TYPES_JOUR), 'en');
    expect(corpsDeLaLigne()).toMatch(/To reach the visitor: awa@example\.com\.$/);
  });

  // TCK-3753 — même mécanisme : un bail renouvelé sans date de fin.
  it.each([
    [null, /^Votre bail pour Villa Ngor est renouvelé sous la référence LS-9 à partir du 1 janvier 2027, sans date de fin/],
    ['2027-12-31', /^Votre bail pour Villa Ngor est renouvelé sous la référence LS-9, du 1 janvier 2027 au 31 décembre 2027/],
  ])('bail renouvelé, fin %s', (end_date, attendu) => {
    renderRow(notification('lease.renewed_landlord', { reference: 'LS-9', property: 'Villa Ngor', start_date: '2027-01-01', end_date, rent: { amount: '420000.00', currency: 'XOF' } },
      { reference: 'text', property: 'text', start_date: 'date', end_date: 'date', rent: 'money' }), 'fr');

    expect(screen.getByText(/^Votre bail/).textContent).toMatch(attendu);
  });

  // TCK-3853 — même mécanisme : la pièce demandée, avec sa date limite, ou sans (aucune échéance, avis d'avant).
  it.each([
    ['fr', '2026-11-20T09:00:00+00:00', /^Pour votre demande BK-9 .* bulletins de salaire\. Déposez-la depuis votre réservation avant le 20 novembre 2026.*09:00\.$/],
    ['en', '2026-11-20T09:00:00+00:00', /^For your request BK-9 .* salary slips\. Upload it from your booking before 20 November 2026.*09:00\.$/],
    ['fr', null, /^Pour votre demande BK-9 .* bulletins de salaire\. Déposez-la depuis votre réservation\.$/],
    ['fr', undefined, /^Pour votre demande BK-9 .* bulletins de salaire\. Déposez-la depuis votre réservation\.$/],
  ] as const)('pièce demandée (%s), date limite %s', (locale, deadline, attendu) => {
    renderRow(notification('booking.dossier_piece_requested', { reference: 'BK-9', property: 'Villa Ngor', piece: 'payslips', ...(deadline === undefined ? {} : { deadline }) },
      { reference: 'text', property: 'text', piece: 'dossier_piece', deadline: 'datetime' }), locale);

    expect(screen.getByText(/BK-9/).textContent).toMatch(attendu);
  });
});
