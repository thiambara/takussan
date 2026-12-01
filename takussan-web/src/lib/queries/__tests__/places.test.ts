import { beforeEach, describe, expect, it, vi } from 'vitest';

import { dakar, mermoz, quartierDeVille } from '@/lib/places/__tests__/fixtures';
import { doublerLApi } from '@/test/api-simulee';

import { lireLieu, resoudreLieuParNoms } from '../places';

/**
 * TCK-3028 — la lecture d'un lieu décide entre 404 et page `noindex` : un 404 de l'API SEUL fait un 404 (une page
 * indexée ne disparaît pas sur une panne), et la résolution par noms ne pose un lien que vers un lieu confirmé.
 */
const api = doublerLApi();

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('lireLieu — trois issues', () => {
  it('200 : trouvé', async () => {
    api.sur('GET', '/api/public/places/dakar/mermoz', { data: mermoz() });
    expect(await lireLieu('dakar', 'mermoz', 'fr')).toMatchObject({ etat: 'trouve', lieu: { slug: 'mermoz' } });
  });

  it('404 de l’API : introuvable (la page rendra 404)', async () => {
    api.refuser('GET', '/api/public/places/atlantis', 404, { message: 'Not found' });
    expect(await lireLieu('atlantis', null, 'fr')).toEqual({ etat: 'introuvable' });
  });

  it.each([500, 503, 429])('%i : indisponible, jamais introuvable', async (statut) => {
    api.refuser('GET', '/api/public/places/dakar', statut, { message: 'panne' });
    expect(await lireLieu('dakar', null, 'en')).toEqual({ etat: 'indisponible' });
  });
});

describe('resoudreLieuParNoms', () => {
  beforeEach(() => {
    api.sur('GET', '/api/public/places/dakar', { data: dakar({ neighborhoods: [quartierDeVille('Sacré-Cœur', 'sacre-coeur')] }) });
  });

  it('la ville et le quartier par leur nom replié', async () => {
    const r = await resoudreLieuParNoms('DAKAR', 'sacre coeur');
    expect(r?.ville.slug).toBe('dakar');
    expect(r?.quartier?.slug).toBe('sacre-coeur');
  });

  it('un quartier inconnu de la ville, ou un nom de ville que l’API ne confirme pas : null', async () => {
    expect(await resoudreLieuParNoms('Dakar', 'Inventé')).toBeNull();
    api.sur('GET', '/api/public/places/velingara', { data: dakar({ name: 'Vélingara Kolda', slug: 'velingara' }) });
    expect(await resoudreLieuParNoms('Vélingara')).toBeNull();
  });
});
