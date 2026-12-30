/**
 * TCK-3345 (P277.01, ADR-0055 § 6) — une page ouverte depuis un autre site pendant une impersonation se recharge depuis
 * la même origine, et un témoin périmé s'efface sans boucle.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn(async () => new Headers()) }));

import { cookies } from 'next/headers';

import { proxy } from '@/proxy';
import { GET as exporter } from '../../export/[entity]/route';
import { GET as moi } from '../../auth/me/route';
import { GET as reprendre } from '../reprise/route';

const OPERATEUR = 'jeton-operateur-3345';
const TEMOIN_SEUL = { auth_token: OPERATEUR, impersonation_active: '1' };
const SESSION = { ...TEMOIN_SEUL, impersonation_token: 'jeton-cible-3345' };

function requete(chemin: string, biscuits: Record<string, string>, enTetes: Record<string, string> = {}): NextRequest {
  vi.mocked(cookies).mockResolvedValue({
    get: (nom: string) => (nom in biscuits ? { name: nom, value: biscuits[nom] } : undefined),
  } as never);
  const headers = new Headers(enTetes);
  headers.set('cookie', Object.entries(biscuits).map(([k, v]) => `${k}=${v}`).join('; '));
  return new NextRequest(new URL(chemin, 'http://localhost:3113'), { headers });
}

const effaces = (res: Response) =>
  res.headers.getSetCookie().filter((c) => /max-age=0|1970/i.test(c)).map((c) => c.split('=')[0]);
const vers = (res: Response) => {
  const url = new URL(res.headers.get('location')!);
  return `${url.pathname}${url.search}`;
};

afterEach(() => vi.unstubAllGlobals());

describe('proxy — témoin sans jeton', () => {
  it.each(['/app/leases?page=2', '/super-admin/users', '/auth/login', '/fr/properties'])(
    '%s part à la reprise, sans rendre la page',
    async (chemin) => {
      const res = await proxy(requete(chemin, TEMOIN_SEUL, { 'sec-fetch-site': 'cross-site' }));
      expect(res.status).toBe(307);
      const cible = new URL(res.headers.get('location')!);
      expect(cible.pathname).toBe('/api/impersonation/reprise');
      expect(cible.searchParams.get('vers')).toBe(chemin);
    },
  );

  it('session complète, ou aucune session : la page se rend', async () => {
    for (const biscuits of [SESSION, { auth_token: OPERATEUR }]) {
      const res = await proxy(requete('/app/leases', biscuits));
      expect(res.headers.get('location')).toBeNull();
    }
  });
});

describe('GET /api/impersonation/reprise', () => {
  const adresse = '/api/impersonation/reprise?vers=%2Fapp%2Fleases%3Fpage%3D2';

  it('venue d\'un autre site : une page vide qui se rappelle elle-même, sans toucher aux cookies', async () => {
    const res = await reprendre(requete(adresse, TEMOIN_SEUL, { 'sec-fetch-site': 'cross-site' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.getSetCookie()).toEqual([]);
    const html = await res.text();
    expect(html).toContain('http-equiv="refresh" content="0;url=/api/impersonation/reprise?vers=%2Fapp%2Fleases%3Fpage%3D2');
    expect(html).not.toContain(OPERATEUR);
  });

  it('rappelée depuis la même origine, jeton revenu : la page demandée, session intacte', async () => {
    const res = await reprendre(requete(adresse, SESSION, { 'sec-fetch-site': 'same-origin' }));
    expect(vers(res)).toBe('/app/leases?page=2');
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it('rappelée depuis la même origine, toujours sans jeton : le témoin périmé s\'efface, puis la page', async () => {
    const res = await reprendre(requete(adresse, TEMOIN_SEUL, { 'sec-fetch-site': 'same-origin' }));
    expect(vers(res)).toBe('/app/leases?page=2');
    expect(effaces(res)).toEqual(['impersonation_token', 'impersonation_active']);
  });

  it('un autre site qui vise le second passage n\'efface rien', async () => {
    const res = await reprendre(requete(`${adresse}&passage=2`, TEMOIN_SEUL, { 'sec-fetch-site': 'cross-site' }));
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it('navigateur sans Sec-Fetch-Site : un seul rappel, puis l\'effacement — jamais de boucle', async () => {
    const premier = await reprendre(requete(adresse, TEMOIN_SEUL));
    const suivante = /content="0;url=([^"]+)"/.exec(await premier.text())![1].replaceAll('&amp;', '&');
    const second = await reprendre(requete(suivante, TEMOIN_SEUL));
    expect(second.status).toBe(307);
    expect(effaces(second)).toContain('impersonation_active');
  });

  it('ne mène jamais hors du site, ni à elle-même', async () => {
    for (const cible of ['//pirate.example', 'https://pirate.example', '/api/impersonation/reprise?vers=/app']) {
      const res = await reprendre(
        requete(`/api/impersonation/reprise?vers=${encodeURIComponent(cible)}`, SESSION, { 'sec-fetch-site': 'same-origin' }),
      );
      expect(vers(res)).toBe('/app');
    }
  });
});

describe('relais de l\'espace applicatif — témoin sans jeton', () => {
  it('l\'export et la relecture du compte refusent sans joindre l\'API', async () => {
    const amont = vi.fn();
    vi.stubGlobal('fetch', amont);

    const fichier = await exporter(requete('/api/export/customers', TEMOIN_SEUL), {
      params: Promise.resolve({ entity: 'customers' }),
    });
    requete('/api/auth/me', TEMOIN_SEUL);
    const compte = await moi();

    expect(fichier.status).toBe(401);
    // Pas 401 : `refreshUser` y lirait la mort de la session de l'opérateur, et la fermerait.
    expect(compte.status).toBe(409);
    expect(amont).not.toHaveBeenCalled();
  });
});
