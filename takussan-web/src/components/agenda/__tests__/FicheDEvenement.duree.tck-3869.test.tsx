import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { withIntl } from '@/test/intl';
import type { CalendarEvent } from '@/types/calendar';
import { FicheDEvenement } from '../FicheDEvenement';

const evenement = (o: Partial<CalendarEvent>): CalendarEvent => ({
  id: 429, type: 'visit', title: 'Villa Ngor', start: '2026-11-10 10:00:00', end: '2026-11-10 10:30:00', status: 'confirmed',
  all_day: false, duration_minutes: 30, property_id: 57, resource_url: '/app/visits/429', ...o,
});

const fiche = (o: Partial<CalendarEvent>) => render(withIntl(<FicheDEvenement evenement={evenement(o)} visite={undefined} />));

describe('FicheDEvenement — la durée d’une visite (TCK-3869)', () => {
  it.each([[45, '45 min'], [null, '30 min']])('visite de durée %s : « %s »', (duration_minutes, texte) => {
    fiche({ duration_minutes });
    expect(screen.getByText('Durée').parentElement).toHaveTextContent(texte);
  });

  it('un autre événement ne porte pas de durée', () => {
    fiche({ type: 'task', duration_minutes: null });
    expect(screen.queryByText('Durée')).toBeNull();
  });
});
