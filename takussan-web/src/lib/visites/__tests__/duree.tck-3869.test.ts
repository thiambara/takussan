import { describe, expect, it } from 'vitest';

import { dureeAppliquee } from '../duree';

describe('dureeAppliquee (TCK-3869)', () => {
  it.each([[45, 45], [null, 30], [undefined, 30], [0, 30]])('%s → %s min', (duration_minutes, attendu) => {
    expect(dureeAppliquee({ duration_minutes })).toBe(attendu);
  });
});
