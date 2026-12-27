import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import type { AppNotification } from '@/lib/notifications';
import { withIntl, type LocaleDeTest } from '@/test/intl';

import { NotificationRow } from '../NotificationRow';

/** TCK-4074 (P374) — un geste que plusieurs parties peuvent faire : la cloche dit laquelle, comme le corps rendu par l'API. */
function ligne(code: string, params: AppNotification['params'], locale: LocaleDeTest = 'fr') {
  const notification: AppNotification = {
    id: 9,
    type: 'maintenance',
    code,
    params,
    param_types: { request: 'text', reason: 'text', reference: 'text', property: 'text', comment: 'text', by: 'party' },
    target: null,
    title: 'Titre écrit par l’API',
    body: 'Corps écrit par l’API',
    is_read: false,
    read_at: null,
    created_at: '2026-12-27T08:00:00+00:00',
  };
  render(withIntl(<ul><NotificationRow notification={notification} onOpen={vi.fn()} onToggleRead={vi.fn()} /></ul>, locale));
}

const FUITE = { request: 'Fuite' };
const RESERVATION = { reference: 'BK-1', property: 'Villa Ngor' };

describe('NotificationRow — qui a fait le geste (TCK-4074)', () => {
  it.each([
    ['maintenance.cancelled_with_reason', { ...FUITE, reason: 'Doublon', by: 'landlord' }, "L'intervention « Fuite » a été annulée par le bailleur. Motif : Doublon"],
    ['maintenance.step_cancelled', { ...FUITE, by: 'agency' }, "Votre demande d'intervention a été annulée par l'agence."],
    ['maintenance.completed', { ...FUITE, by: 'agency' }, "L'intervention « Fuite » a été marquée terminée par l'agence. Le demandeur doit confirmer la réparation."],
    ['maintenance.contested', { ...FUITE, comment: 'Coule encore', by: 'requester' }, 'La réparation de « Fuite » est contestée par le demandeur : le problème persiste. Commentaire : Coule encore'],
    ['inventory.disputed', { ...RESERVATION, by: 'tenant' }, 'L’état des lieux du bail BK-1 pour Villa Ngor a été contesté par le locataire. Ouvrez sa fiche pour lire la contestation.'],
    ['booking.cancelled', { ...RESERVATION, by: 'client' }, 'La réservation BK-1 pour Villa Ngor a été annulée par le client.'],
    ['commitment.cancelled', { title: 'Repasser jeudi', by: 'holder' }, 'L’engagement « Repasser jeudi » a été annulé par la personne qui l’avait pris. Il n’est plus attendu.'],
  ] as const)('%s', (code, params, attendu) => {
    ligne(code, params);
    expect(screen.getByText(attendu)).toBeInTheDocument();
  });

  it('en anglais', () => {
    ligne('booking.cancelled', { ...RESERVATION, by: 'landlord' }, 'en');
    expect(screen.getByText('Booking BK-1 for Villa Ngor was cancelled by the landlord.')).toBeInTheDocument();
  });

  it('le motif partagé d’une réservation annulée se lit aussi dans la cloche', () => {
    ligne('booking.cancelled', { ...RESERVATION, reason: 'Fuite au toit', by: 'agency' });
    expect(screen.getByText("La réservation BK-1 pour Villa Ngor a été annulée par l'agence. Motif : Fuite au toit")).toBeInTheDocument();
  });

  it('un avis d’avant, sans auteur, garde son texte', () => {
    ligne('maintenance.completed', FUITE);
    expect(screen.getByText("Le prestataire a terminé l'intervention « Fuite ». Le demandeur doit confirmer la réparation.")).toBeInTheDocument();
  });
});
