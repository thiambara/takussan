import { describe, expect, it } from 'vitest';

import {
  ancienLieuRedirigeable,
  cheminDepuisLaVille,
  cheminDuLieu,
  lireCheminDeLieu,
  pageIndexable,
  rechercheDuLieu,
  slugDeNom,
} from '../lieux';
import { dakar, mermoz } from './fixtures';

/** TCK-3028 (ADR-0141 § 1, § 2) — les chemins de lieu, leur lecture, et la correspondance des anciennes URL. */
describe('lireCheminDeLieu', () => {
  it.each([
    [[], { ville: 'dakar' }],
    [['rent'], { ville: 'dakar', contrat: 'rent' }],
    [['short-stay', 'room'], { ville: 'dakar', contrat: 'short-stay', type: 'room' }],
    [['mermoz'], { ville: 'dakar', quartier: 'mermoz' }],
    [['mermoz', 'sale'], { ville: 'dakar', quartier: 'mermoz', contrat: 'sale' }],
    [['mermoz', 'sale', 'commercial'], { ville: 'dakar', quartier: 'mermoz', contrat: 'sale', type: 'commercial' }],
    // Un quartier dont le slug vaudrait un contrat est servi sous `-quartier` : c'est un quartier.
    [['rent-quartier', 'rent'], { ville: 'dakar', quartier: 'rent-quartier', contrat: 'rent' }],
  ])('%o → %o', (reste, attendu) => {
    expect(lireCheminDeLieu('dakar', reste)).toEqual(attendu);
    expect(cheminDuLieu(attendu as never)).toBe(['/places/dakar', ...reste].join('/'));
  });

  it.each([
    [['rent', 'villa']],
    [['rent', 'apartment', 'x']],
    [['mermoz', 'apartment']],
    [['mermoz', 'rent', 'villa']],
    [['mermoz', 'rent', 'apartment', 'x']],
    [['Mermoz']],
    [['mer moz']],
    [['%2E%2E']],
  ])('%o : la forme n’existe pas → null (404 sans appel)', (reste) => {
    expect(lireCheminDeLieu('dakar', reste)).toBeNull();
  });
});

describe('le seuil d’indexation est LU, jamais recalculé', () => {
  it('une facette compte seulement si l’API la nomme dans `indexable_facets`', () => {
    const quatre = mermoz({ indexable_facets: [] });
    const cinq = mermoz({ indexable_facets: [{ contract: 'rent', type: 'apartment', count: 5 }] });
    expect(pageIndexable(quatre, 'rent', 'apartment')).toBe(false);
    expect(pageIndexable(cinq, 'rent', 'apartment')).toBe(true);
    expect(pageIndexable(cinq, 'rent')).toBe(false);
    expect(pageIndexable(mermoz({ indexable: false }))).toBe(false);
  });
});

describe('ancienLieuRedirigeable — l’ancienne URL désigne-t-elle EXACTEMENT un lieu ?', () => {
  const lire = (q: string) => ancienLieuRedirigeable(new URLSearchParams(q));

  it('ville, quartier, contrat et type regroupé', () => {
    expect(lire('city=Dakar&location=Mermoz')).toEqual({ ville: 'Dakar', quartier: 'Mermoz' });
    expect(lire('contract_type=sale&type=villa&city=Dakar')).toEqual({ ville: 'Dakar', quartier: null, contrat: 'sale', type: 'house' });
    expect(lire('contract_type=rent&type=office&city=Dakar')).toMatchObject({ contrat: 'rent', type: 'commercial' });
  });

  it.each([
    'city=Dakar&price_max=1',
    'city=Dakar&page=2',
    'city=Dakar&sort=relevance',
    'city=Dakar&type=villa',
    'city=Dakar&contract_type=sale&type=garage',
    'city=Dakar&contract_type=sale&type=villa,house',
    'city=Dakar&city=Thies',
    'location=Mermoz',
    'city=',
    'city=Dakar&contract_type=lease',
  ])('« %s » reste sur /properties', (q) => {
    expect(lire(q)).toBeNull();
  });
});

describe('la résolution par noms', () => {
  it('le slug deviné, puis confirmé par le nom que l’API rend', () => {
    expect(slugDeNom('Sacré-Cœur')).toBe('sacre-coeur');
    expect(slugDeNom('  Liberté 6 ')).toBe('liberte-6');
    expect(cheminDepuisLaVille(dakar(), { ville: 'DAKAR', quartier: 'sacre coeur' })).toEqual({ ville: 'dakar', quartier: 'sacre-coeur' });
    expect(cheminDepuisLaVille(dakar(), { ville: 'Dakar', quartier: 'Rent' })).toEqual({ ville: 'dakar', quartier: 'rent-quartier' });
    expect(cheminDepuisLaVille(dakar(), { ville: 'Dakar', quartier: 'Inconnu' })).toBeNull();
    expect(cheminDepuisLaVille(dakar({ name: 'Vélingara', slug: 'velingara-kolda' }), { ville: 'Dakar' })).toBeNull();
  });
});

describe('la recherche des annonces d’un lieu', () => {
  it('se dit dans le vocabulaire du compteur : slugs du lieu, segment de contrat, type regroupé, sans emplacement', () => {
    const r = rechercheDuLieu({ ville: 'dakar', quartier: 'mermoz', contrat: 'short-stay', type: 'house' }, 2);
    expect(Object.fromEntries(r)).toEqual({
      place_city: 'dakar',
      place_neighborhood: 'mermoz',
      place_contract: 'short-stay',
      type: 'house,villa',
      placements: 'false',
      per_page: '24',
      page: '2',
    });
    // Ni les noms (adresse libre, homonyme), ni `contract_type`/`rent_period` (une seule période, jamais « aucune »).
    for (const cle of ['city', 'location', 'contract_type', 'rent_period']) expect(r.has(cle)).toBe(false);
    expect(Object.fromEntries(rechercheDuLieu({ ville: 'velingara-kolda', contrat: 'rent' }, 1))).toEqual({
      place_city: 'velingara-kolda',
      place_contract: 'rent',
      placements: 'false',
      per_page: '24',
    });
  });
});
