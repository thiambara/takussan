import { describe, expect, it } from 'vitest';

import { origineSite } from '@/lib/alternates';
import { type DomainesDeFacette, cheminCanoniqueDeLaListe, domainesStatiques } from '@/lib/canonique';
import { jsonLdFilDAriane } from '@/lib/fil-d-ariane';
import { scriptJsonLd } from '@/lib/jsonld';
import {
  elementsDeBiens,
  elementsDeProfils,
  jsonLdListe,
  maillonsDeLAnnuaire,
  maillonsDeLaListe,
  maillonsDuProfil,
} from '@/lib/jsonld-liste';

/**
 * TCK-3020 — `ItemList` des listes publiques et `BreadcrumbList` des pages qui n'en portaient pas.
 * AC2 : chaque bloc est un JSON valide — on le PARSE tel que `DonneesStructurees` l'écrit.
 */

const LIBELLES = { accueil: 'Accueil', louer: 'Louer', acheter: 'Acheter' };

function domaines(quartiers: ReadonlyMap<string, string> | null = null): DomainesDeFacette {
  return { ...domainesStatiques(), villes: new Map([['dakar', 'Dakar']]), quartiers };
}

/** Le bloc tel que la page l'écrit, relu par `JSON.parse` — l'AC2. */
function relu(noeud: unknown): Record<string, unknown> {
  return JSON.parse(scriptJsonLd(noeud)) as Record<string, unknown>;
}

type ListItem = { '@type': string; position: number; name: string; url?: string; item?: string };

describe('jsonLdListe — ItemList', () => {
  it('liste les fiches de la page, en URL absolues préfixées, au rang de la liste entière', () => {
    const noeud = relu(
      jsonLdListe(
        elementsDeBiens([
          { slug: 'villa-ngor', title: 'Villa à Ngor' },
          { slug: 'studio-plateau', title: 'Studio </script> Plateau' },
        ]),
        'en',
        24,
      ),
    );
    const items = noeud.itemListElement as ListItem[];

    expect(noeud['@type']).toBe('ItemList');
    expect(noeud.numberOfItems).toBe(2);
    expect(items.map((i) => i.position)).toEqual([25, 26]);
    expect(items[0]?.url).toBe(`${origineSite()}/en/properties/villa-ngor`);
    expect(items[1]?.name).toBe('Studio </script> Plateau');
  });

  it('une liste vide — ou faite seulement de slugs vides — n’émet RIEN', () => {
    expect(jsonLdListe([], 'fr')).toBeNull();
    expect(jsonLdListe(elementsDeBiens([{ slug: '', title: 'Sans fiche' }]), 'fr')).toBeNull();
  });

  it('les profils pointent leur fiche d’agence ou d’agent', () => {
    const noeud = relu(jsonLdListe(elementsDeProfils('/agencies', [{ slug: 'dakar-immo', nom: 'Dakar Immo' }]), 'fr'));
    expect((noeud.itemListElement as ListItem[])[0]).toEqual({
      '@type': 'ListItem',
      position: 1,
      name: 'Dakar Immo',
      url: `${origineSite()}/fr/agencies/dakar-immo`,
    });
  });
});

describe('maillonsDeLaListe — le fil de la liste filtrée', () => {
  it('accueil → contrat → ville → quartier, chaque `item` canonique de lui-même', () => {
    const d = domaines(new Map([['ngor', 'Ngor']]));
    const maillons = maillonsDeLaListe(
      new URLSearchParams({ contract_type: 'rent', city: 'dakar', location: 'ngor', sort: '-price', page: '2' }),
      d,
      LIBELLES,
    );

    expect(maillons?.map((m) => m.libelle)).toEqual(['Accueil', 'Louer', 'Dakar', 'Ngor']);
    for (const m of maillons!.slice(1)) {
      expect(m.href).toBeDefined();
      expect(cheminCanoniqueDeLaListe(new URLSearchParams(m.href!.split('?')[1]), d)).toBe(m.href);
    }
    expect(maillons![3]?.href).toBe('/properties?contract_type=rent&city=Dakar&location=Ngor');
  });

  it('une facette que la canonique ne retient pas n’entre pas dans le fil', () => {
    // Ville hors du catalogue, quartier sans domaine : seul le contrat reste.
    const maillons = maillonsDeLaListe(
      new URLSearchParams({ contract_type: 'sale', city: 'Atlantide', location: 'Ngor' }),
      domaines(null),
      LIBELLES,
    );
    expect(maillons?.map((m) => m.libelle)).toEqual(['Accueil', 'Acheter']);
  });

  it('la liste nue n’a pas de fil', () => {
    expect(maillonsDeLaListe(new URLSearchParams({ sort: '-price' }), domaines(), LIBELLES)).toBeNull();
  });

  it('se balise en BreadcrumbList valide, positions 1..n', () => {
    const maillons = maillonsDeLaListe(new URLSearchParams({ city: 'Dakar' }), domaines(), LIBELLES)!;
    const noeud = relu(jsonLdFilDAriane(maillons, 'wo'));
    const items = noeud.itemListElement as ListItem[];
    expect(noeud['@type']).toBe('BreadcrumbList');
    expect(items.map((i) => i.position)).toEqual([1, 2]);
    expect(items[1]?.item).toBe(`${origineSite()}/wo/properties?city=Dakar`);
  });
});

describe('maillonsDeLAnnuaire et maillonsDuProfil', () => {
  it('annuaire : accueil → onglet → ville CERTIFIÉE', () => {
    expect(maillonsDeLAnnuaire('/agents', { accueil: 'Accueil', onglet: 'Agents' }, 'Dakar')).toEqual([
      { libelle: 'Accueil', href: '/' },
      { libelle: 'Agents', href: '/agents' },
      { libelle: 'Dakar', href: '/agents?city=Dakar' },
    ]);
    expect(maillonsDeLAnnuaire('/agencies', { accueil: 'Accueil', onglet: 'Agences' }, null)).toHaveLength(2);
  });

  it('profil : accueil → onglet → nom, l’`item` final étant la fiche elle-même', () => {
    const noeud = relu(
      jsonLdFilDAriane(
        maillonsDuProfil('/agencies', 'dakar-immo', { accueil: 'Accueil', onglet: 'Agences', nom: 'Dakar Immo' }),
        'fr',
      ),
    );
    const items = noeud.itemListElement as ListItem[];
    expect(items.map((i) => i.name)).toEqual(['Accueil', 'Agences', 'Dakar Immo']);
    expect(items[2]?.item).toBe(`${origineSite()}/fr/agencies/dakar-immo`);
  });
});
