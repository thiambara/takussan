import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { RACINE_SRC } from '@/test/analyse-statique';
import { modulesDuGrapheClient, paquetsDuGrapheClient } from '@/test/graphe-client';

/**
 * TCK-4105 (ADR-0178) — la coque de `/app` part avec CHAQUE écran de l'application : zod (64 Kio gzip) y entrait par la
 * seule lecture des réglages du menu (`preferences-schema.ts`, écrite à la main depuis).
 */
describe('zod hors de la coque de /app', () => {
  it.each(['(dashboard)/layout.tsx', '(dashboard)/app/layout.tsx'])('%s n’atteint pas zod au chargement', (layout) => {
    const entree = join(RACINE_SRC, 'app', layout);
    expect(modulesDuGrapheClient(entree).size).toBeGreaterThan(5); // témoin : le graphe est bien parcouru
    expect(paquetsDuGrapheClient(entree, ['zod'])).toEqual([]);
  });
  // Leurs formulaires se chargent à l'ouverture (`components/dialogues-a-la-demande/`) : en importer un de son fichier
  // ramène zod et react-hook-form (90 à 125 Kio gzip) au chargement de la fiche.
  it.each(['(dashboard)/app/leases/[id]/page.tsx', '(dashboard)/app/customers/[id]/page.tsx', '(dashboard)/app/maintenance/[id]/page.tsx', '(dashboard)/app/messages/page.tsx'])(
    '%s n’atteint pas zod au chargement',
    (page) => {
      const entree = join(RACINE_SRC, 'app', page);
      expect(modulesDuGrapheClient(entree).size).toBeGreaterThan(5);
      expect(paquetsDuGrapheClient(entree, ['zod'])).toEqual([]);
    },
  );
});
