import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PERSONAS } from '../personas';
import { PERSONA_RETIREE, lireLaNavigation, lirePreferencesDeNavigation } from '../preferences-schema';

/**
 * TCK-2480 (ADR-0089 §6, AC6) — parité avec l'API : `takussan-api/tests/fixtures/preferences-navigation.json`
 * est lue par CE test et par `tests/Feature/Api/Me/NavigationPreferencesTest.php`. Ce que le front lit
 * (et écrit) est exactement ce que `UpdateMeRequest` accepte.
 */
interface Cas {
  readonly nom: string;
  readonly navigation: unknown;
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const fixture = JSON.parse(
  readFileSync(join(ROOT, 'takussan-api', 'tests', 'fixtures', 'preferences-navigation.json'), 'utf8'),
) as { personas: readonly string[]; valides: readonly Cas[]; invalides: readonly Cas[] };

/** `navigation: null` efface la clé côté API ; la lecture, elle, attend une navigation PRÉSENTE. */
const estAdmise = (navigation: unknown) => navigation === null || lireLaNavigation(navigation) !== null;

describe('preferences.navigation — parité avec UpdateMeRequest (TCK-2480)', () => {
  it('la fixture porte les personas du front, dans leur ordre (et le persona retiré tant que l’API l’accepte)', () => {
    expect(fixture.personas.filter((p) => p !== PERSONA_RETIREE)).toEqual([...PERSONAS]);
    expect(fixture.valides.length).toBeGreaterThanOrEqual(8);
    expect(fixture.invalides.length).toBeGreaterThanOrEqual(20);
  });

  it.each(fixture.valides.map((c) => [c.nom, c] as const))('accepte : %s', (_nom, cas) => {
    expect(estAdmise(cas.navigation)).toBe(true);
  });

  it.each(fixture.invalides.map((c) => [c.nom, c] as const))('refuse : %s', (_nom, cas) => {
    expect(estAdmise(cas.navigation)).toBe(false);
  });
});

describe('le persona retiré `plateforme` (ADR-0144 § 4)', () => {
  it('des préférences enregistrées qui le portent se lisent encore, sans lui', () => {
    const lu = lirePreferencesDeNavigation({
      v: 1,
      personas: { client: { epingles: ['favoris'] }, [PERSONA_RETIREE]: { epingles: ['rapports'] } },
    });
    expect(lu.personas).toEqual({ client: { epingles: ['favoris'] } });
  });
});
