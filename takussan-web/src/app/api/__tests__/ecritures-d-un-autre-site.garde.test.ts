/**
 * TCK-3347 (P277.02, P277.04, ADR-0010, amendement du 2026-12-23) — **tout gestionnaire de route qui écrit refuse une
 * requête partie d'un autre site** : 403, aucun `Set-Cookie`, aucun appel à l'API.
 *
 * La liste se lit sur le disque : un gestionnaire neuf y entre seul, et rougit s'il n'appelle pas
 * `refusDEcritureDAutreSite`. Les gestionnaires sont EXÉCUTÉS : un import sans appel ne passe pas.
 */
import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const BISCUITS: Record<string, string> = { auth_token: 'jeton', active_profile_id: 'agent:3' };
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (nom: string) => (nom in BISCUITS ? { value: BISCUITS[nom] } : undefined) }),
  headers: async () => new Headers(),
}));

/** Appelé par l'API, jamais par un navigateur, et authentifié par sa signature. */
const A_PART = ['src/app/api/revalidation/fiche/route.ts'];

const METHODES = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;
type Gestionnaire = (requete: NextRequest, contexte: { params: Promise<object> }) => Promise<Response>;

const FICHIERS = globSync('src/app/**/route.ts').map((f) => f.split('\\').join('/'));
const ECRITURES = FICHIERS.filter((f) => !A_PART.includes(f)).flatMap((fichier) => {
  const source = readFileSync(fichier, 'utf8');
  return METHODES.filter((m) =>
    new RegExp(`export\\s+(?:async\\s+)?(?:function|const|let)\\s+${m}\\b|export\\s*\\{[^}]*\\b${m}\\b`).test(source),
  ).map((methode) => [methode, fichier] as const);
});

const amont = vi.fn(async () => new Response('{"data":{}}', { headers: { 'content-type': 'application/json' } }));
beforeEach(() => {
  amont.mockClear();
  vi.stubGlobal('fetch', amont);
});
afterEach(() => vi.unstubAllGlobals());

async function appeler(methode: string, fichier: string, enTetes: Record<string, string>): Promise<Response> {
  const module = (await import(/* @vite-ignore */ resolve(fichier))) as Record<string, Gestionnaire>;
  const requete = new NextRequest('http://front.test/api/x', {
    method: methode,
    headers: { host: 'front.test', cookie: 'auth_token=jeton', 'content-type': 'text/plain', ...enTetes },
    body: '{"token":"ATTAQUANT","x":"="}',
  });
  return module[methode](requete, { params: Promise.resolve({ path: ['x'], id: '1', key: 'k', provider: 'google' }) });
}

describe('écritures venues d\'un autre site', () => {
  it('le balayage voit les gestionnaires d\'écriture, et l\'exception existe toujours', () => {
    expect(ECRITURES.length).toBeGreaterThanOrEqual(33);
    expect(ECRITURES.map(([, f]) => f)).toContain('src/app/api/impersonation/proxy/[...path]/route.ts');
    for (const f of A_PART) expect(FICHIERS).toContain(f);
  });

  it.each(ECRITURES)('%s %s → 403, sans cookie ni appel à l\'API', async (methode, fichier) => {
    for (const enTetes of [
      { 'sec-fetch-site': 'cross-site', origin: 'https://pirate.example' },
      { origin: 'https://pirate.example' },
    ] as Record<string, string>[]) {
      const res = await appeler(methode, fichier, enTetes);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ code: 'cross_site_request' });
      expect(res.headers.getSetCookie()).toEqual([]);
    }
    expect(amont).not.toHaveBeenCalled();
  });

  it('la déconnexion partie de Takussan révoque toujours le jeton', async () => {
    const res = await appeler('POST', 'src/app/api/auth/logout/route.ts', {
      'sec-fetch-site': 'same-origin',
      origin: 'http://front.test',
    });
    expect(res.status).toBe(200);
    const [url, init] = amont.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toMatch(/\/api\/auth\/logout$/);
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer jeton');
  });
});
