// @vitest-environment node
/**
 * TCK-589 (AC10) — le cookie de session ne survit jamais au jeton : `maxAge` = `expires_at` −
 * maintenant. Rouge sur l'ancien handler (7 jours fixes, quel que soit le jeton).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { POST } = await import('../route');

function requete(corps: Record<string, unknown>): NextRequest {
  return new NextRequest('http://localhost/api/auth/set-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
  });
}

function maxAgeDuCookie(res: Response): number | null {
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith('auth_token=') && !/max-age=0/i.test(c));
  const m = cookie?.match(/max-age=(\d+)/i);
  return m ? Number(m[1]) : null;
}

describe('POST /api/auth/set-token', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T12:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('pose un maxAge égal à expires_at − maintenant (session super-admin de 8 h)', async () => {
    const res = await POST(requete({ token: '1|abc', expires_at: '2026-10-07T20:00:00+00:00' }));
    expect(maxAgeDuCookie(res)).toBe(8 * 3600);
  });

  it('pose 30 jours pour un jeton de 30 jours', async () => {
    const res = await POST(requete({ token: '1|abc', expires_at: '2026-11-06T12:00:00Z' }));
    expect(maxAgeDuCookie(res)).toBe(30 * 86400);
  });

  it('retombe sur 7 jours quand expires_at manque ou est illisible', async () => {
    expect(maxAgeDuCookie(await POST(requete({ token: '1|abc' })))).toBe(7 * 86400);
    expect(maxAgeDuCookie(await POST(requete({ token: '1|abc', expires_at: 'demain' })))).toBe(7 * 86400);
  });

  it('un jeton déjà échu ne pose pas de cookie durable', async () => {
    const res = await POST(requete({ token: '1|abc', expires_at: '2026-10-07T11:00:00Z' }));
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith('auth_token='));
    expect(cookie).toMatch(/max-age=0/i);
  });

  // TCK-3347 (P277.02) — un formulaire HTML peut porter du JSON en `text/plain`, sans préflight.
  it('refuse un corps qui n\'est pas annoncé en JSON, sans toucher aux cookies', async () => {
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', '']) {
      const res = await POST(
        new NextRequest('http://localhost/api/auth/set-token', {
          method: 'POST',
          headers: { 'Content-Type': type },
          body: '{"token":"ATTAQUANT","x":"="}',
        }),
      );
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ code: 'invalid_json_body' });
      expect(res.headers.getSetCookie()).toEqual([]);
    }
  });

  // TCK-3349 (P277.06)
  it.each(['a=b', '', 'null', '"texte"', '[1]'])('corps illisible %j → 400, sans toucher aux cookies', async (body) => {
    const res = await POST(
      new NextRequest('http://localhost/api/auth/set-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ code: 'invalid_json_body' });
    expect(res.headers.getSetCookie()).toEqual([]);
  });
});
