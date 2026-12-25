import { describe, expect, it } from 'vitest';

import { dateEnvoyee, dateProposee } from '../date-d-encaissement';

describe('la date d’un encaissement (P324.05, TCK-3760)', () => {
  it('propose le jour même jusqu’à un mois après l’échéance, rien au-delà', () => {
    expect(dateProposee('2026-12-05', '2026-12-25')).toBe('2026-12-25');
    expect(dateProposee('2026-11-25', '2026-12-25')).toBe('2026-12-25');
    expect(dateProposee('2026-11-24', '2026-12-25')).toBe('');
    expect(dateProposee('2027-01-05', '2026-12-25')).toBe('2026-12-25');
    expect(dateProposee(null, '2026-12-25')).toBe('2026-12-25');
    // Le 31 mars, un mois plus tôt est le 28 février.
    expect(dateProposee('2027-02-28', '2027-03-31')).toBe('2027-03-31');
    expect(dateProposee('2027-02-27', '2027-03-31')).toBe('');
  });

  it('laisse l’API horodater le jour même', () => {
    expect(dateEnvoyee('2026-12-25', '2026-12-25')).toEqual({});
    expect(dateEnvoyee('2026-12-24', '2026-12-25')).toEqual({ paid_at: '2026-12-24' });
  });
});
