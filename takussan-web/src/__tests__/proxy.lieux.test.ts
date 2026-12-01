import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it } from 'vitest';

import { dakar, mermoz } from '@/lib/places/__tests__/fixtures';
import { doublerLApi } from '@/test/api-simulee';

import { oublierLesDeparts, oublierLesLieux, proxy } from '../proxy';

/**
 * TCK-3028 (ADR-0141 § 1) — les deux 301 des pages de lieu, posés par le proxy pour un DOCUMENT :
 * l'ancienne URL `/properties?city=…` sans autre filtre, et un quartier fusionné.
 */
function requete(chemin: string, entetes: Record<string, string> = {}): NextRequest {
  return new NextRequest(new URL(chemin, 'https://www.takussan.com'), {
    headers: new Headers({ accept: 'text/html', ...entetes }),
  });
}

const VILLE = '/api/public/places/dakar';
const api = doublerLApi();

beforeEach(() => {
  oublierLesLieux();
  oublierLesDeparts();
});

describe('TCK-3028 — l’ancienne URL d’un lieu', () => {
  it('AC1 — `/fr/properties?city=Dakar&location=Mermoz` rend 301 vers `/fr/places/dakar/mermoz`', async () => {
    api.sur('GET', VILLE, { data: dakar() });

    const r = await proxy(requete('/fr/properties?city=Dakar&location=Mermoz'));

    expect(r.status).toBe(301);
    expect(r.headers.get('location')).toBe('https://www.takussan.com/fr/places/dakar/mermoz');
  });

  it('la ville seule, le contrat et le type regroupé passent dans le chemin, la langue est gardée', async () => {
    api.sur('GET', VILLE, { data: dakar() });

    expect((await proxy(requete('/en/properties?city=dakar'))).headers.get('location')).toBe('https://www.takussan.com/en/places/dakar');
    const r = await proxy(requete('/wo/properties?contract_type=rent&type=studio&city=DAKAR&location=sacr%C3%A9-c%C5%93ur'));
    expect(r.status).toBe(301);
    expect(r.headers.get('location')).toBe('https://www.takussan.com/wo/places/dakar/sacre-coeur/rent/apartment');
  });

  it.each([
    ['un autre filtre', '/fr/properties?city=Dakar&location=Mermoz&price_max=500000'],
    ['une page', '/fr/properties?city=Dakar&page=2'],
    ['un tri', '/fr/properties?city=Dakar&location=Mermoz&sort=relevance'],
    ['un type sans contrat', '/fr/properties?city=Dakar&type=villa'],
    ['un type hors des cinq groupes', '/fr/properties?city=Dakar&contract_type=sale&type=warehouse'],
    ['une liste de types', '/fr/properties?city=Dakar&contract_type=sale&type=villa,house'],
  ])('avec %s, l’ancienne URL reste servie (pas de 301, aucune question à l’API)', async (_cas, chemin) => {
    const r = await proxy(requete(chemin));
    expect(r.status).toBe(200);
    expect(r.headers.get('location')).toBeNull();
    await api.auRepos();
    expect(api.appels(VILLE)).toHaveLength(0);
  });

  it('un lieu que l’API ne confirme pas reste servi : quartier inconnu, ville homonyme, ville inconnue, panne', async () => {
    api.sur('GET', VILLE, { data: dakar() });
    api.refuser('GET', '/api/public/places/dakar/quartier-libre', 404, { message: 'Not Found' });
    expect((await proxy(requete('/fr/properties?city=Dakar&location=Quartier%20libre'))).status).toBe(200);

    api.sur('GET', '/api/public/places/velingara', { data: dakar({ name: 'Dakar', slug: 'velingara' }) });
    expect((await proxy(requete('/fr/properties?city=V%C3%A9lingara'))).status).toBe(200);

    api.refuser('GET', '/api/public/places/zzz', 404, { message: 'Not Found' });
    expect((await proxy(requete('/fr/properties?city=Zzz'))).status).toBe(200);

    api.refuser('GET', '/api/public/places/thies', 503, { message: 'Down' });
    expect((await proxy(requete('/fr/properties?city=Thi%C3%A8s'))).status).toBe(200);
  });

  it('un ancien nom de quartier fusionné mène à sa cible', async () => {
    api.sur('GET', VILLE, { data: dakar() });
    api.sur('GET', '/api/public/places/dakar/mermoz-ancien', {
      data: mermoz({ canonical: { city: 'dakar', neighborhood: 'mermoz' } }),
    });

    const r = await proxy(requete('/fr/properties?city=Dakar&location=Mermoz%20ancien'));
    expect(r.status).toBe(301);
    expect(r.headers.get('location')).toBe('https://www.takussan.com/fr/places/dakar/mermoz');
  });

  it('une navigation CLIENT (RSC, préchargement) n’est jamais redirigée : le visiteur reste dans la recherche', async () => {
    await proxy(requete('/fr/properties?city=Dakar', { rsc: '1' }));
    await proxy(requete('/fr/properties?city=Dakar', { 'next-router-prefetch': '1' }));
    await api.auRepos();
    expect(api.appels(VILLE)).toHaveLength(0);
  });
});

describe('TCK-3028 — un quartier fusionné', () => {
  it('301 vers sa cible, facette et requête gardées', async () => {
    api.sur('GET', '/api/public/places/dakar/mermoz-ancien', {
      data: mermoz({ canonical: { city: 'dakar', neighborhood: 'mermoz' } }),
    });

    const r = await proxy(requete('/fr/places/dakar/mermoz-ancien/rent/apartment?page=2'));
    expect(r.status).toBe(301);
    expect(r.headers.get('location')).toBe('https://www.takussan.com/fr/places/dakar/mermoz/rent/apartment?page=2');
  });

  it('un quartier servi, un segment de contrat, une page de ville : aucune redirection', async () => {
    api.sur('GET', '/api/public/places/dakar/mermoz', { data: mermoz() });
    expect((await proxy(requete('/fr/places/dakar/mermoz'))).status).toBe(200);
    expect((await proxy(requete('/fr/places/dakar/rent/apartment'))).status).toBe(200);
    expect((await proxy(requete('/fr/places/dakar'))).status).toBe(200);
    await api.auRepos();
    expect(api.appels('/api/public/places/dakar/rent')).toHaveLength(0);
  });
});
