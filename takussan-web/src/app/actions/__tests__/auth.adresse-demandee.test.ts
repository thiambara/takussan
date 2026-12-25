// @vitest-environment node
/**
 * P316.05 (TCK-3718) — le cookie de session dont l'API refuse le jeton : la connexion porte la page demandée. Vrais
 * proxy, actions et route `session-expired`, enchaînés comme par Next ; seule la réponse de l'API est simulée.
 */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { ENTETE_ADRESSE_DEMANDEE } from '@/lib/constants';

const SITE = 'https://front.test';
const biscuits = new Map<string, string>();
let entetesDuRendu: Headers;

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (nom: string) => (biscuits.has(nom) ? { value: biscuits.get(nom) } : undefined),
    delete: (nom: string) => biscuits.delete(nom),
  }),
  headers: async () => entetesDuRendu,
}));
vi.mock('next/navigation', () => ({
  redirect: (cible: string) => {
    throw new Error(cible);
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('@/lib/auth', () => ({
  getMe: async () => {
    throw new ApiError(401, {});
  },
}));

const { proxy } = await import('@/proxy');
const { getMeAction, getMeOperateurAction } = await import('../auth');
const { GET } = await import('@/app/api/auth/session-expired/route');

/** Ce que la mise en page reçoit : les en-têtes de la requête, tels que le proxy les réécrit. */
async function passerLeProxy(chemin: string, entetes: Record<string, string>): Promise<void> {
  const demande = new NextRequest(new URL(chemin, SITE), { headers: { cookie: 'auth_token=revoque', ...entetes } });
  const reponse = await proxy(demande);
  expect(reponse.headers.get('location')).toBeNull();
  entetesDuRendu = new Headers(demande.headers);
  for (const nom of (reponse.headers.get('x-middleware-override-headers') ?? '').split(',').filter(Boolean)) {
    entetesDuRendu.set(nom, reponse.headers.get(`x-middleware-request-${nom}`) ?? '');
  }
}

async function ouvrir(chemin: string, lire: () => Promise<unknown>, entetes: Record<string, string> = {}): Promise<string> {
  await passerLeProxy(chemin, entetes);
  const sortie = await lire().then(
    () => 'rendue',
    (e: Error) => e.message,
  );
  const reponse = await GET(new NextRequest(new URL(sortie, SITE)));
  return (reponse.headers.get('location') ?? '').replace(SITE, '');
}

beforeEach(() => {
  biscuits.clear();
  biscuits.set('auth_token', 'revoque');
});

const BAIL = '/app/leases/12?geste=reviser';
const retour = (page: string) => `/auth/login?redirect=${encodeURIComponent(page)}`;

describe('une session révoquée garde la page demandée', () => {
  it.each([
    [BAIL, 'l’espace', getMeAction],
    ['/super-admin/agency-upgrade-requests/12?onglet=pieces', 'la console', getMeOperateurAction],
    ['/onboarding/agency-admin?etape=2', 'un parcours d’accueil', getMeAction],
  ] as const)('%s, dans %s', async (page, _surface, lire) => {
    expect(await ouvrir(page, lire)).toBe(retour(page));
  });

  it.each(['https://evil.tld/', '//evil.tld', '/app/autre'])('l’en-tête forgé par le client (%s) est ignoré', async (forge) => {
    expect(await ouvrir(BAIL, getMeAction, { [ENTETE_ADRESSE_DEMANDEE]: forge })).toBe(retour(BAIL));
  });

  it('sur une page publique aussi, l’en-tête du client ne passe pas', async () => {
    await passerLeProxy('/fr/properties', { [ENTETE_ADRESSE_DEMANDEE]: '/app/autre' });
    expect(entetesDuRendu.get(ENTETE_ADRESSE_DEMANDEE)).toBe('/fr/properties');
  });
});
