import { beforeEach, describe, expect, it, vi } from 'vitest';

import { dakar, mermoz, quartierDeVille } from '@/lib/places/__tests__/fixtures';
import { doublerLApi } from '@/test/api-simulee';

import { lireLieu, resoudreLieuDuBien, resoudreLieuParNoms, resoudreLieuParSlugs } from '../places';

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

describe('resoudreLieuParSlugs — TCK-3028 (suite) : les slugs de la fiche, sans devinette', () => {
  it('un homonyme suffixé de sa région, que les noms ne trouvaient pas', async () => {
    api.sur('GET', '/api/public/places/velingara-kolda', {
      data: dakar({ name: 'Vélingara', slug: 'velingara-kolda', neighborhoods: [quartierDeVille('Centre', 'centre')] }),
    });
    const r = await resoudreLieuParSlugs('velingara-kolda', 'centre');
    expect(r?.ville.slug).toBe('velingara-kolda');
    expect(r?.quartier?.slug).toBe('centre');
    // Par les noms, le slug deviné (`velingara`) n'existe pas : aucun lien.
    api.refuser('GET', '/api/public/places/velingara', 404, { message: 'Not found' });
    expect(await resoudreLieuParNoms('Vélingara', 'Centre')).toBeNull();
  });

  it('un quartier absent des quartiers de la ville : la ville seule ; une ville introuvable : null', async () => {
    api.sur('GET', '/api/public/places/dakar', { data: dakar({ neighborhoods: [] }) });
    const r = await resoudreLieuParSlugs('dakar', 'proposition');
    expect(r?.ville.slug).toBe('dakar');
    expect(r?.quartier).toBeNull();
    api.refuser('GET', '/api/public/places/atlantis', 404, { message: 'Not found' });
    expect(await resoudreLieuParSlugs('atlantis', null)).toBeNull();
  });
});

describe('resoudreLieuDuBien — la fiche lit les slugs de l’API, les noms seulement sans rattachement', () => {
  it('`place` présent : les slugs, même quand les noms ne mèneraient nulle part', async () => {
    api.sur('GET', '/api/public/places/velingara-kolda', {
      data: dakar({ name: 'Vélingara', slug: 'velingara-kolda', neighborhoods: [quartierDeVille('Centre', 'centre')] }),
    });
    const r = await resoudreLieuDuBien({
      city: 'Vélingara',
      quarter: 'Centre ville',
      place: { city: 'velingara-kolda', neighborhood: 'centre' },
    });
    expect([r?.ville.slug, r?.quartier?.slug]).toEqual(['velingara-kolda', 'centre']);
  });

  it('`place` nul (adresse non rattachée) : les noms ; sans ville : null', async () => {
    api.sur('GET', '/api/public/places/dakar', { data: dakar({ neighborhoods: [quartierDeVille('Mermoz', 'mermoz')] }) });
    const r = await resoudreLieuDuBien({ city: 'Dakar', quarter: 'Mermoz', place: null });
    expect([r?.ville.slug, r?.quartier?.slug]).toEqual(['dakar', 'mermoz']);
    expect(await resoudreLieuDuBien({ city: null, quarter: null })).toBeNull();
  });
});
