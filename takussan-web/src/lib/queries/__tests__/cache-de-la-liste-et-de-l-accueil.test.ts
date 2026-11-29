// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

/**
 * TCK-3019 (ADR-0141, socle) — la liste publique et l'accueil lisent l'API dans le cache de données
 * de Next, aux conditions du ticket :
 *
 * - un appel PARTAGÉ ne lit pas les en-têtes entrants et ne transmet ni IP ni agent (le
 *   `next/headers` simulé LÈVE s'il est appelé : l'IP fragmenterait la clé du cache) ;
 * - la langue fait partie de la clé (`Accept-Language` : Next met les en-têtes dans la clé) ;
 * - ce qui est PERSONNEL reste hors du cache — ici, la recherche que l'API JOURNALISE par visiteur
 *   (ADR-0088, `SearchJournal::recordPublicSearch`) : servie depuis le cache, elle compterait une
 *   recherche par revalidation, depuis l'IP du serveur front, et un robot y passerait pour un humain ;
 * - le repli « panne → `null` » (TCK-432) reste intact.
 */

vi.mock('next/headers', () => ({ headers: vi.fn() }));

import { headers } from 'next/headers';

import {
  FRAICHEUR_DECOUVERTE_SECONDES,
  decouverteDeLAccueil,
  ETIQUETTE_DECOUVERTE,
} from '../public-discovery';
import {
  ETIQUETTE_RECHERCHE_PUBLIQUE,
  FRAICHEUR_RECHERCHE_SECONDES,
  rechercheJournalisee,
  rechercheMiseEnCommun,
  rechercherBiensPublics,
} from '../public-search';

const headersMock = vi.mocked(headers);
let fetchSpy: MockInstance<typeof fetch>;

type Envoi = { url: string; init: RequestInit & { next?: unknown }; entetes: Record<string, string> };

function envoyes(): Envoi[] {
  return fetchSpy.mock.calls.map(([url, init]) => ({
    url: String(url),
    init: (init ?? {}) as Envoi['init'],
    entetes: ((init as RequestInit | undefined)?.headers ?? {}) as Record<string, string>,
  }));
}

function enTetesInterdits(): void {
  headersMock.mockImplementation(() => {
    throw new Error('next/headers lu par un appel PARTAGÉ');
  });
}

function visiteur(ip: string, agent: string): void {
  headersMock.mockResolvedValue(
    new Headers({ 'x-forwarded-for': ip, 'user-agent': agent }) as Awaited<ReturnType<typeof headers>>,
  );
}

beforeEach(() => {
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(
    async () =>
      new Response(JSON.stringify({ data: { near: {}, rent: {}, featured: {}, latest: {} }, meta: { total: 1 } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  );
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  headersMock.mockReset();
});

describe('l’accueil : en cache partagé, par langue', () => {
  it('revalidate + étiquette, langue dans les en-têtes, ni IP ni agent', async () => {
    enTetesInterdits();

    await decouverteDeLAccueil('en');

    expect(headersMock).not.toHaveBeenCalled();
    const [{ url, init, entetes }] = envoyes();
    expect(url).toMatch(/\/api\/public\/properties\/discovery\?per_row=\d+$/);
    expect(init.next).toEqual({ revalidate: FRAICHEUR_DECOUVERTE_SECONDES, tags: [ETIQUETTE_DECOUVERTE] });
    expect(entetes['Accept-Language']).toBe('en');
    expect(entetes['X-Forwarded-For']).toBeUndefined();
    expect(entetes['User-Agent']).toBeUndefined();
  });

  it('deux langues, deux clés : l’en-tête de langue suit l’argument', async () => {
    enTetesInterdits();

    await decouverteDeLAccueil('fr');
    await decouverteDeLAccueil('wo');

    expect(envoyes().map((e) => e.entetes['Accept-Language'])).toEqual(['fr', 'wo']);
  });

  it('une panne rend toujours `null` (TCK-432)', async () => {
    enTetesInterdits();
    fetchSpy.mockResolvedValueOnce(new Response('{}', { status: 503 }));

    await expect(decouverteDeLAccueil('fr', 'Thiès')).resolves.toBeNull();
  });
});

describe('la recherche publique : partagée seulement quand l’API ne la journalise pas', () => {
  it.each([
    ['la liste nue', 'per_page=24'],
    ['une page au-delà de la première', 'city=Dakar&page=2'],
    ['les biens d’une agence (fiche d’agence)', 'agency=agence-du-port&page=1'],
    ['les biens d’un agent', 'agent=awa-diop'],
    ['les nouveautés d’une recherche récente', 'city=Dakar&published_after=2026-11-01'],
    ['une rangée qui coupe les emplacements', 'contract_type=sale&placements=false'],
  ])('%s : en cache, par langue, sans IP ni agent', async (_nom, requete) => {
    enTetesInterdits();

    await rechercherBiensPublics(requete, 'en');

    expect(headersMock).not.toHaveBeenCalled();
    const [{ init, entetes }] = envoyes();
    expect(init.next).toEqual({ revalidate: FRAICHEUR_RECHERCHE_SECONDES, tags: [ETIQUETTE_RECHERCHE_PUBLIQUE] });
    expect(entetes['Accept-Language']).toBe('en');
    expect(entetes['X-Forwarded-For']).toBeUndefined();
    expect(entetes['User-Agent']).toBeUndefined();
  });

  it.each([
    ['une ville, page 1 (AC1 du ticket : journalisée, donc personnelle)', 'city=Dakar'],
    ['un critère et la page 1 explicite', 'page=1&type=villa'],
    ['une saisie libre', 'q=mermoz'],
    ['un critère avec des bornes de carte', 'contract_type=rent&lat_min=14.6&lat_max=14.8&lng_min=-17.5&lng_max=-17.3'],
  ])('%s : rendue POUR le visiteur, hors du cache', async (_nom, requete) => {
    visiteur('203.0.113.7', 'Mozilla/5.0 (compatible; Googlebot/2.1)');

    await rechercherBiensPublics(requete, 'fr');

    const [{ init, entetes }] = envoyes();
    expect(init.next).toBeUndefined();
    expect(entetes['X-Forwarded-For']).toBe('203.0.113.7');
    expect(entetes['User-Agent']).toBe('Mozilla/5.0 (compatible; Googlebot/2.1)');
    expect(entetes['Accept-Language']).toBe('fr');
  });

  it('une panne rend toujours `null`, partagée ou non (TCK-432)', async () => {
    enTetesInterdits();
    fetchSpy.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    await expect(rechercherBiensPublics('page=3', 'fr')).resolves.toBeNull();

    visiteur('203.0.113.8', 'Firefox');
    fetchSpy.mockResolvedValueOnce(new Response('{"errors":{}}', { status: 422 }));
    await expect(rechercherBiensPublics('city=Saint-Louis', 'fr')).resolves.toBeNull();
  });
});

/**
 * La règle de `SearchJournal::recordPublicSearch()` + `record()` (API), recopiée côté front : la
 * table la confronte cas par cas. Si l'API change sa règle, c'est ici qu'il faut la reporter.
 */
describe('rechercheJournalisee — miroir de la règle du journal de l’API (ADR-0088)', () => {
  it.each([
    ['', false],
    ['sort=-created_at&per_page=48', false],
    ['city=Dakar', true],
    ['city=Dakar&page=1', true],
    ['city=Dakar&page=2', false],
    ['q=villa', true],
    ['search=villa', true],
    ['q=', false],
    ['contract_type=rent&placements=false', false],
    ['contract_type=rent&placements=0', false],
    ['contract_type=rent&placements=true', true],
    ['agency=x&city=Dakar', false],
    ['agent=x&type=villa', false],
    ['published_after=2026-11-01&city=Dakar', false],
    ['furnished=1', true],
    ['lat_min=1&lat_max=2&lng_min=3&lng_max=4', false],
  ])('`%s` → %s', (requete, attendu) => {
    expect(rechercheJournalisee(new URLSearchParams(requete))).toBe(attendu);
  });

  it('une saisie libre ou des bornes de carte ne sont jamais mises en commun', () => {
    expect(rechercheMiseEnCommun(new URLSearchParams('q=villa&page=2'))).toBe(false);
    expect(rechercheMiseEnCommun(new URLSearchParams('lat_min=1&lat_max=2&lng_min=3&lng_max=4&page=2'))).toBe(false);
    expect(rechercheMiseEnCommun(new URLSearchParams('page=2&city=Dakar'))).toBe(true);
  });
});
