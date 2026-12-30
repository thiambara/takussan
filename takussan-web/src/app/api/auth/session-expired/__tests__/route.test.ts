// @vitest-environment node
/**
 * TCK-3186 (P264.06) — `session-expired` relit la session : une adresse posée sur un autre site déconnectait la
 * personne, sans que rien ait expiré. Les cookies ne tombent que sur un 401 de l'API.
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';

const cookiesPresents = vi.hoisted(() => new Map<string, string>());
/** Ce que l'API répond pour chaque jeton ; absent : une session valide. */
const statuts = vi.hoisted(() => new Map<string, number>());

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (nom: string) => (cookiesPresents.has(nom) ? { value: cookiesPresents.get(nom) } : undefined),
    delete: (nom: string) => cookiesPresents.delete(nom),
  }),
}));
vi.mock('@/lib/auth', () => ({
  getMe: async (jeton: string) => {
    const statut = statuts.get(jeton);
    if (statut !== undefined) throw new ApiError(statut, {});
    return { id: 1 };
  },
}));

const { GET } = await import('../route');

async function ouvrir() {
  const reponse = await GET(new NextRequest('https://front.test/api/auth/session-expired'));
  return { vers: new URL(reponse.headers.get('location') ?? '').pathname, restent: [...cookiesPresents.keys()].sort() };
}

const SESSION = ['active_profile_id', 'auth_token'];
const IMPERSONATION = ['impersonation_active', 'impersonation_token'];

describe('GET /api/auth/session-expired', () => {
  beforeEach(() => {
    statuts.clear();
    cookiesPresents.clear();
    cookiesPresents.set('auth_token', 'jeton-A').set('active_profile_id', 'agent:5');
  });

  it('401 : la session tombe, vers la connexion', async () => {
    statuts.set('jeton-A', 401);
    expect(await ouvrir()).toEqual({ vers: '/auth/login', restent: [] });
  });

  // P305.03 — la page quittée survit à la connexion ; une destination hors du site, non.
  it.each([
    ['/onboarding/service-provider?sp=31', '?redirect=%2Fonboarding%2Fservice-provider%3Fsp%3D31'],
    ['//evil.tld', ''],
  ])('401 depuis %s : la connexion y ramène, dans le site seulement', async (page, requete) => {
    statuts.set('jeton-A', 401);
    const reponse = await GET(new NextRequest(`https://front.test/api/auth/session-expired?redirect=${encodeURIComponent(page)}`));
    expect(reponse.headers.get('location')).toBe(`https://front.test/auth/login${requete}`);
  });

  it.each([
    ['session valide', undefined],
    ['API en panne', 503],
  ])('%s : les cookies restent', async (_cas, statut) => {
    if (statut) statuts.set('jeton-A', statut);
    expect(await ouvrir()).toEqual({ vers: '/app', restent: SESSION });
  });

  it('sans session : la connexion', async () => {
    cookiesPresents.clear();
    expect(await ouvrir()).toEqual({ vers: '/auth/login', restent: [] });
  });

  describe('pendant une impersonation', () => {
    beforeEach(() => {
      cookiesPresents.set('impersonation_token', 'jeton-imp').set('impersonation_active', '1');
    });

    it('la sienne expirée : elle seule tombe, l’opérateur revient à la console', async () => {
      statuts.set('jeton-imp', 401);
      expect(await ouvrir()).toEqual({ vers: '/super-admin/users', restent: SESSION });
    });

    it('les deux sessions valides : rien ne tombe', async () => {
      expect(await ouvrir()).toEqual({ vers: '/app', restent: [...SESSION, ...IMPERSONATION].sort() });
    });

    // Le témoin laissé seul ferait passer la connexion par le relais, en lecture seule.
    it('celle de l’opérateur expirée : tout tombe', async () => {
      statuts.set('jeton-A', 401);
      expect(await ouvrir()).toEqual({ vers: '/auth/login', restent: [] });
    });
  });
});
