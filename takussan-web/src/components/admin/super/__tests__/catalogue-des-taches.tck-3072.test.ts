import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import en from '@/messages/en.json';
import fr from '@/messages/fr.json';
import wo from '@/messages/wo.json';

/**
 * TCK-3072 — concordance avec l'API : chaque `key` du catalogue des tâches (`App\Support\Jobs\CatalogueDesTaches`,
 * TCK-3071) a son nom lisible sous `superAdmin.sante.catalogue`, dans les trois langues, et aucun nom n'y survit à sa
 * clé. Sans lui, une tâche ajoutée au catalogue s'afficherait par son nom technique sans que rien ne rougisse — le
 * repli est voulu pour une tâche HORS catalogue, pas pour une clé oubliée.
 */
const PHP = readFileSync(join(process.cwd(), '../takussan-api/app/Support/Jobs/CatalogueDesTaches.php'), 'utf8');
const CLES = [...PHP.matchAll(/=> \['([a-z0-9_]+)', '[a-z]+', self::(?:SAFE|UNSAFE)\]/g)].map((m) => m[1]!);

type Arbre = { superAdmin: { sante: { catalogue: Record<string, string> } } };

describe('catalogue des tâches — noms lisibles (TCK-3072)', () => {
  it('lit le catalogue de l’API', () => {
    expect(CLES.length).toBeGreaterThan(150);
    expect(new Set(CLES).size).toBe(CLES.length);
  });

  it.each([
    ['fr', fr],
    ['en', en],
    ['wo', wo],
  ])('%s : une entrée par clé, et aucune de plus', (_, messages) => {
    const catalogue = (messages as unknown as Arbre).superAdmin.sante.catalogue;
    expect(Object.keys(catalogue).sort()).toEqual([...CLES].sort());
    for (const cle of CLES) expect(catalogue[cle]?.trim(), cle).toBeTruthy();
  });
});
