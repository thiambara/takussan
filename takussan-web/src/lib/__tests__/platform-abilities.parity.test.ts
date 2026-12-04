import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLATFORM_ABILITIES, PLATFORM_LEVELS } from '../platform-abilities';

/**
 * TCK-600 — parité des VALEURS de gestes avec `App\Models\Enums\PlatformAbility`. Le test lit le
 * fichier PHP : un geste ajouté au back et oublié ici ne serait filtré par aucun écran.
 */
const API = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'takussan-api', 'app');
const ENUM = join(API, 'Models', 'Enums', 'PlatformAbility.php');

describe('PLATFORM_ABILITIES ↔ PlatformAbility.php', () => {
  it('porte exactement les valeurs de l’enum', () => {
    const valeurs = [...readFileSync(ENUM, 'utf8').matchAll(/\bcase\s+\w+\s*=\s*'([a-z_.]+)'\s*;/g)].map((m) => m[1]);
    expect(valeurs.length).toBeGreaterThan(0);
    expect([...PLATFORM_ABILITIES].sort()).toEqual([...valeurs].sort());
  });
});

/** TCK-3037 — les niveaux, et la clé `minimum_levels` que l'état « Réservé » lit. */
describe('PLATFORM_LEVELS ↔ PlatformProfileLevel.php, et minimum_levels', () => {
  it('porte exactement les valeurs des niveaux', () => {
    const php = readFileSync(join(API, 'Models', 'Enums', 'PlatformProfileLevel.php'), 'utf8');
    const valeurs = [...php.matchAll(/\bcase\s+\w+\s*=\s*'([a-z_]+)'\s*;/g)].map((m) => m[1]);
    expect([...PLATFORM_LEVELS].sort()).toEqual([...valeurs].sort());
  });

  it('`GET /api/admin/me/abilities` rend bien `minimum_levels`', () => {
    const controleur = readFileSync(join(API, 'Http', 'Controllers', 'Api', 'Admin', 'PlatformAbilityController.php'), 'utf8');
    expect(controleur).toContain("'minimum_levels' =>");
  });
});
