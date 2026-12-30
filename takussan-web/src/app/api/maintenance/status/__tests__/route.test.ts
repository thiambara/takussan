// @vitest-environment node
/**
 * TCK-1221 (P79.06) — le relais du bandeau de maintenance ne lève pas sur une API sans réponse.
 *
 * Avant : `fetch` sans `catch`, la route levait, et le navigateur recevait la 500 de Next — au
 * moment précis où l'API ne répond plus. Il rend désormais la réponse de panne de `fetchVersApi`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));

import { GET } from '../route';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /api/maintenance/status', () => {
  it('rend 502 { code: upstream_unavailable } quand l\'API est injoignable', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));

    const reponse = await GET();

    expect(reponse.status).toBe(502);
    expect(await reponse.json()).toEqual({ code: 'upstream_unavailable' });
  });

  it('relaie le statut de l\'API quand elle répond', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"data":{"active":false}}', { status: 200 }));

    const reponse = await GET();

    expect(reponse.status).toBe(200);
    expect(await reponse.json()).toEqual({ data: { active: false } });
  });

  /** TCK-3458 (P294.10) — la copie partagée de 60 s garde un corps ; le verdict se recalcule à chaque lecture. */
  describe('une copie gardée', () => {
    // Bandeau dès 12:00:00, fenêtre de 12:30:00 à 13:00:00.
    const FENETRE = {
      id: 1,
      starts_at: '2026-12-24T12:30:00+00:00',
      ends_at: '2026-12-24T13:00:00+00:00',
      mode: 'down',
      severity: 'interruption',
      messages: { fr: 'Coupure' },
      banner_lead_minutes: 30,
    };

    async function lire(instant: string, data: Record<string, unknown>) {
      vi.setSystemTime(new Date(instant));
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { generated_at: 'x', ...data } }), {
          status: 200,
          headers: { 'Cache-Control': 'max-age=60, public' },
        }),
      );
      const reponse = await GET();
      return { data: (await reponse.json()).data, cache: reponse.headers.get('Cache-Control') };
    }

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('gardée passé la fin : ni active, ni bandeau, ni fenêtre', async () => {
      const lu = await lire('2026-12-24T13:00:00Z', { active: true, show_banner: true, window: FENETRE });
      expect(lu.data).toEqual({ generated_at: 'x', active: false, show_banner: false, window: null });
      expect(lu.cache).toBe('max-age=60, public');
    });

    it('gardée passé le début : active, la fenêtre telle que reçue', async () => {
      const lu = await lire('2026-12-24T12:30:00Z', { active: false, show_banner: true, window: FENETRE });
      expect(lu.data).toEqual({ generated_at: 'x', active: true, show_banner: true, window: FENETRE });
    });

    it('gardée passé le début du bandeau : le bandeau, pas encore active', async () => {
      const lu = await lire('2026-12-24T12:00:00Z', { active: false, show_banner: false, window: FENETRE });
      expect(lu.data).toMatchObject({ active: false, show_banner: true });
    });

    it.each([
      ['2026-12-24T11:59:50Z', 10],
      ['2026-12-24T12:10:00Z', 60],
      ['2026-12-24T12:29:50Z', 10],
      ['2026-12-24T12:59:49.500Z', 10],
    ])('à %s, la copie du navigateur vaut %i s : jamais au-delà du prochain changement', async (instant, duree) => {
      expect((await lire(instant, { active: false, show_banner: false, window: FENETRE })).cache).toBe(`max-age=${duree}, public`);
    });

    it('un corps en échec ou illisible est relayé tel quel', async () => {
      vi.setSystemTime(new Date('2026-12-24T13:00:00Z'));
      const illisibles: readonly [string, number][] = [
        ['<html>', 200],
        ['null', 200],
        [JSON.stringify({ data: { active: true, window: { ...FENETRE, ends_at: 'demain' } } }), 200],
        [JSON.stringify({ data: { active: true, window: FENETRE } }), 500],
      ];
      for (const [corps, status] of illisibles) {
        fetchMock.mockResolvedValueOnce(new Response(corps, { status, headers: { 'Cache-Control': 'max-age=7' } }));
        const reponse = await GET();
        expect(reponse.status).toBe(status);
        expect(await reponse.text()).toBe(corps);
        expect(reponse.headers.get('Cache-Control')).toBe('max-age=7');
      }
    });
  });
});
