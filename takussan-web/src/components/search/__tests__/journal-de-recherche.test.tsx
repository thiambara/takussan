import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre, rendreLeHook } from '@/test/rendu';
import { clefDeRecherche, requeteAvecFixes } from '@/lib/recherche-publique';
import type { SearchResult } from '@/types/search';

import {
  reinitialiserLesRecherchesDeclarees,
  useDeclarationDeRecherche,
} from '../journal-de-recherche';

/**
 * TCK-3019 (ADR-0088 § 8) — le navigateur déclare au journal la recherche qu'il affiche : le jeton
 * `meta.journal` de la réponse, une fois par document et par jeton, en un corps de formulaire sans
 * identifiants, `keepalive`. La liste le déclare qu'il vienne de la graine du serveur ou d'un appel du
 * client.
 */

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/home/Navbar', () => ({ Navbar: () => null }));
vi.mock('@/components/home/Footer', () => ({ Footer: () => null }));
vi.mock('@/components/search/ChoixDuReferentiel', () => import('@/components/search/__tests__/doublure-choix-du-referentiel'));
vi.mock('@/components/map', () => ({ PropertyMap: () => null }));
vi.mock('@/components/favorites/SaveSearchButton', () => ({ SaveSearchButton: () => null }));

import { PropertiesDiscoveryPage } from '@/components/property/PropertiesDiscoveryPage';

const api = doublerLApi();
const CHEMIN = '/api/public/properties/search-journal';
let espion: MockInstance<typeof fetch>;

beforeEach(() => {
  reinitialiserLesRecherchesDeclarees();
  api.sur('POST', CHEMIN, null, 204);
  espion = vi.spyOn(globalThis, 'fetch');
});

afterEach(() => {
  espion.mockRestore();
});

function jetonsDeclares(): string[] {
  return api.appels(CHEMIN).map((appel) => (appel.corps as URLSearchParams).get('jeton') ?? '');
}

describe('useDeclarationDeRecherche', () => {
  it('une fois par document et par jeton, en formulaire, keepalive, sans identifiants ; rien sans jeton', async () => {
    const a = rendreLeHook(() => useDeclarationDeRecherche('jeton-a.sig'), { compte: null });
    const b = rendreLeHook(() => useDeclarationDeRecherche('jeton-a.sig'), { compte: null });
    a.rerender();
    rendreLeHook(() => useDeclarationDeRecherche('jeton-b.sig'), { compte: null });
    rendreLeHook(() => useDeclarationDeRecherche(null), { compte: null });
    rendreLeHook(() => useDeclarationDeRecherche(''), { compte: null });
    rendreLeHook(() => useDeclarationDeRecherche(undefined), { compte: null });
    b.unmount();
    await api.auRepos();

    expect(jetonsDeclares()).toEqual(['jeton-a.sig', 'jeton-b.sig']);
    const appel = api.appels(CHEMIN)[0];
    expect(appel.methode).toBe('POST');
    expect(appel.corps).toBeInstanceOf(URLSearchParams);
    expect(appel.entetes.Authorization ?? appel.entetes.authorization).toBeUndefined();

    const init = espion.mock.calls.find(([url]) => String(url).endsWith(CHEMIN))?.[1];
    expect(init).toMatchObject({ method: 'POST', keepalive: true, credentials: 'omit' });
  });
});

function resultat(journal?: string): SearchResult {
  return {
    data: [],
    meta: { current_page: 1, last_page: 1, per_page: 24, total: 0, ...(journal ? { journal } : {}) },
    search: { strategy: 'all', terms_unmatched: [], widened_total: null },
  } as SearchResult;
}

describe('la liste déclare la recherche affichée', () => {
  it('le jeton de la graine du serveur, sans rappeler la recherche', async () => {
    navigationDeTest.reinitialiser('city=Dakar');
    api.parDefaut({ data: [], meta: { total: 0 } });
    const clef = clefDeRecherche(requeteAvecFixes(new URLSearchParams('city=Dakar'), undefined));

    rendre(<PropertiesDiscoveryPage graine={{ resultat: resultat('graine.sig'), clef }} />, { compte: null });
    await api.auRepos();

    expect(jetonsDeclares()).toEqual(['graine.sig']);
    expect(api.appels('/api/public/properties/search').filter((a) => a.requete.get('city') === 'Dakar' && a.requete.get('per_page') !== '1')).toHaveLength(0);
  });

  it('le jeton d’une recherche faite par le client', async () => {
    navigationDeTest.reinitialiser('type=villa');
    api.parDefaut({ data: [], meta: { total: 0 } });
    api.sur('GET', '/api/public/properties/search', (appel) =>
      appel.requete.get('type') === 'villa' && appel.requete.get('per_page') !== '1' ? resultat('client.sig') : resultat(),
    );

    rendre(<PropertiesDiscoveryPage />, { compte: null });
    await api.auRepos();

    expect(jetonsDeclares()).toEqual(['client.sig']);
  });

  it('une réponse sans jeton (liste nue, page 2) ne déclare rien', async () => {
    navigationDeTest.reinitialiser('page=2');
    api.parDefaut({ data: [], meta: { total: 0 } });
    const clef = clefDeRecherche(requeteAvecFixes(new URLSearchParams('page=2'), undefined));

    rendre(<PropertiesDiscoveryPage graine={{ resultat: resultat(), clef }} />, { compte: null });
    await api.auRepos();

    expect(api.appels(CHEMIN)).toHaveLength(0);
  });
});
