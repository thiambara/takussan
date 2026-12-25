/**
 * TCK-3351 (P277.03, ADR-0010, amendement du 2026-12-23) — le `state` d'une connexion par un fournisseur appartient au
 * navigateur qui l'a demandé : son empreinte est gardée 10 minutes dans un cookie propre au fournisseur, comparée puis
 * effacée au retour.
 */
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';

import { POST as partir } from '../depart/route';
import { POST as revenir } from '../retour/route';

const STATE = 'etat-secret-3351';

function requete(corps: unknown, cookie = ''): NextRequest {
  return new NextRequest('http://localhost/api/auth/oauth/x', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: typeof corps === 'string' ? corps : JSON.stringify(corps),
  });
}

async function cookieDeDepart(provider = 'google', state = STATE): Promise<string> {
  const res = await partir(requete({ provider, state }));
  expect(res.status).toBe(204);
  return res.headers.getSetCookie()[0];
}

describe('départ', () => {
  it('garde l\'empreinte, jamais le state, dans un cookie httpOnly Lax de 10 minutes propre au fournisseur', async () => {
    const cookie = await cookieDeDepart();
    expect(cookie).toMatch(/^oauth_depart_google=[0-9a-f]{64};/);
    expect(cookie).not.toContain(STATE);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Max-Age=600/i);
    expect(await cookieDeDepart('facebook')).toMatch(/^oauth_depart_facebook=/);
  });

  it('refuse un fournisseur inconnu et un corps sans state, sans cookie', async () => {
    for (const corps of [{ provider: 'pirate', state: STATE }, { provider: 'apple', state: STATE }, { provider: 'google' }, { provider: 'google', state: '' }, 'a=b']) {
      const res = await partir(requete(corps));
      expect(res.status).toBe(400);
      expect(res.headers.getSetCookie()).toEqual([]);
    }
  });
});

describe('retour', () => {
  it.each([
    ['le bon state', STATE, true, true],
    ['un autre state', 'etat-d-un-autre', true, false],
    ['aucun départ dans ce navigateur', STATE, false, false],
    ['un retour sans state', '', true, false],
  ])('%s', async (_cas, state, avecDepart, reconnu) => {
    const cookie = avecDepart ? (await cookieDeDepart()).split(';')[0] : '';
    const res = await revenir(requete({ provider: 'google', state }, cookie));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reconnu });
    // L'empreinte ne sert qu'une fois, reconnue ou non.
    const efface = res.headers.getSetCookie()[0];
    expect(efface).toMatch(/^oauth_depart_google=;/);
    expect(efface).toMatch(/Max-Age=0|1970/i);
    expect(efface).toMatch(/Path=\/(;|$)/i);
  });

  it('le départ chez un fournisseur ne vaut pas pour un autre', async () => {
    const cookie = (await cookieDeDepart('google')).split(';')[0];
    expect(await (await revenir(requete({ provider: 'facebook', state: STATE }, cookie))).json()).toEqual({ reconnu: false });
  });
});

describe('P296.06 (TCK-3602) — partir lier un compte', () => {
  const liaison = (cookies: string[]) => cookies.find((c) => c.startsWith('oauth_liaison='));

  it('se note au départ, s’efface au retour', async () => {
    const depart = await partir(requete({ provider: 'google', state: STATE, liaison: true }));
    expect(liaison(depart.headers.getSetCookie())).toMatch(/^oauth_liaison=1;.*HttpOnly/i);

    const retour = await revenir(requete({ provider: 'google', state: STATE }, 'oauth_liaison=1'));
    expect(liaison(retour.headers.getSetCookie())).toMatch(/^oauth_liaison=;/);
  });

  it('un départ de connexion efface une liaison abandonnée', async () => {
    const depart = await partir(requete({ provider: 'google', state: STATE }));
    expect(liaison(depart.headers.getSetCookie())).toMatch(/^oauth_liaison=;/);
  });
});
