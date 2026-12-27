/**
 * P305.07 (TCK-3597) — l'espace d'une invitation acceptée devient l'espace ACTIF (le cookie), sans devenir l'espace
 * RETENU sur le compte : `PATCH /api/me/active-profile` de l'API, seul à l'écrire (ADR-0004), n'est jamais appelé.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { POST } from '../route';

const requete = (corps: unknown, entetes: Record<string, string> = { cookie: 'auth_token=jeton-de-test; active_profile_id=agent:4' }) =>
  new NextRequest('http://localhost/api/me/active-profile', { method: 'POST', body: JSON.stringify(corps), headers: { 'content-type': 'application/json', ...entetes } });

const reseau = vi.fn();

beforeEach(() => {
  reseau.mockReset();
  // Compte à deux espaces : agent de A, bailleur de B depuis l'instant.
  reseau.mockImplementation(async () =>
    Response.json({ data: [{ id: 'agent:4', type: 'agent' }, { id: 'owner:7', type: 'owner' }], meta: { active_profile_id: 'agent:4' } }));
  vi.stubGlobal('fetch', reseau);
});
afterEach(() => vi.unstubAllGlobals());

describe('POST /api/me/active-profile — l’espace rejoint', () => {
  it('pose le cookie sur le profil rejoint, et ne fait que LIRE l’API', async () => {
    const reponse = await POST(requete({ profile_id: 'owner:7' }));

    expect(reponse.status).toBe(200);
    expect(reponse.cookies.get('active_profile_id')).toMatchObject({ value: 'owner:7', httpOnly: true, sameSite: 'lax', path: '/' });
    expect(reseau).toHaveBeenCalledTimes(1);
    expect(String(reseau.mock.calls[0][0])).toContain('/api/me/profiles');
    expect(reseau.mock.calls[0][1]?.method ?? 'GET').toBe('GET');
  });

  it('un profil que le compte ne porte pas est refusé, sans cookie', async () => {
    const reponse = await POST(requete({ profile_id: 'owner:99' }));
    expect(reponse.status).toBe(404);
    expect(reponse.cookies.get('active_profile_id')).toBeUndefined();
  });

  it('sans session, sans profil ou depuis un autre site : refusé avant l’API', async () => {
    expect((await POST(requete({ profile_id: 'owner:7' }, {}))).status).toBe(401);
    expect((await POST(requete({}))).status).toBe(422);
    expect((await POST(requete({ profile_id: 'owner:7' }, { 'sec-fetch-site': 'cross-site', cookie: 'auth_token=j' }))).status).toBe(403);
    expect(reseau).not.toHaveBeenCalled();
  });
});
