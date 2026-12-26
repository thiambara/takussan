// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * TCK-1777 (P95.04) — `replacePropertyContactsAction` rend la liste que `PUT …/contacts` a écrite
 * (libellé rogné, `null` rendu vide), à la forme de l'éditeur. Elle ne rendait que `{ ok: true }`,
 * et l'écran gardait dans son cache la liste envoyée.
 */
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/session', () => ({ getToken: async () => 'jeton' }));

import { changePropertyContactsAction, replacePropertyContactsAction } from '../property-contacts';

describe('replacePropertyContactsAction — la réponse de l’API', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            data: [
              { id: 11, label: 'Gardien', phone: '+221770000803', has_whatsapp: true, position: 0 },
              { id: 12, label: null, phone: '+221770000804', has_whatsapp: false, position: 1 },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rend les lignes écrites, et non celles envoyées', async () => {
    const r = await replacePropertyContactsAction(7, [
      { label: '  Gardien  ', phone: '+221770000803', has_whatsapp: true },
      { label: '   ', phone: '+221770000804', has_whatsapp: false },
    ], null);

    expect(r).toEqual({
      ok: true,
      data: [
        { id: 11, label: 'Gardien', phone: '+221770000803', has_whatsapp: true },
        { id: 12, label: '', phone: '+221770000804', has_whatsapp: false },
      ],
    });
  });

  // P330.03 — la différence seule : un champ qu'on n'a pas touché ne part pas.
  it('changePropertyContactsAction n’envoie que les champs donnés, et rend les lignes écrites', async () => {
    const r = await changePropertyContactsAction(7, {
      touches: [{ id: 11, label: '  Gardien  ' }, { id: 12, phone: '+221770000804' }, { label: ' ', phone: '+221770000805', has_whatsapp: false }],
      retires: [13],
    }, null);

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toContain('/api/properties/7/contacts');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(String(init?.body))).toEqual({
      touched_contacts: [{ id: 11, label: 'Gardien' }, { id: 12, phone: '+221770000804' }, { label: null, phone: '+221770000805', has_whatsapp: false }],
      removed_contact_ids: [13],
    });
    expect(r).toMatchObject({ ok: true, data: [{ id: 11 }, { id: 12 }] });
  });
});
