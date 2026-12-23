// @vitest-environment jsdom
/**
 * TCK-600 (ADR-0055 §6) — pendant une session d'impersonation, le navigateur n'a AUCUN jeton :
 * `apiRequest` part au relais same-origin, sans le profil actif de l'opérateur (invariant 11).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiRequest } from '@/lib/api';
import { appelDirect } from '@/lib/appel-direct';

function reponse(): Response {
  return new Response(JSON.stringify({ data: [] }), { status: 200 });
}

afterEach(() => {
  document.cookie = 'impersonation_active=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  vi.unstubAllGlobals();
  window.history.pushState(null, '', '/');
});

describe('apiRequest — relais d\'impersonation', () => {
  it('avec le témoin de session : le relais, sans Authorization ni profil actif', async () => {
    document.cookie = 'impersonation_active=1; path=/';
    const fetchMock = vi.fn().mockResolvedValue(reponse());
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/api/properties?per_page=5', { activeProfileId: 'agency_admin:3', locale: 'fr' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/impersonation/proxy/properties?per_page=5');
    const enTetes = init.headers as Record<string, string>;
    expect(enTetes.Authorization).toBeUndefined();
    expect(enTetes['X-Active-Profile-Hint']).toBeUndefined();
  });

  // TCK-3176 (P254.04) — un onglet chargé AVANT la session garde le jeton de l'opérateur en mémoire.
  it('témoin posé et jeton fourni : le relais, sans Authorization', async () => {
    document.cookie = 'impersonation_active=1; path=/';
    const fetchMock = vi.fn().mockImplementation(async () => reponse());
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/api/tasks', { method: 'POST', body: { title: 'x' }, token: 'operateur', activeProfileId: 'agent:3', locale: 'fr' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/impersonation/proxy/tasks');
    const enTetes = init.headers as Record<string, string>;
    expect(enTetes.Authorization).toBeUndefined();
    expect(enTetes['X-Active-Profile-Hint']).toBeUndefined();
  });

  it('dans la console, le jeton de l\'opérateur reste le sien', async () => {
    document.cookie = 'impersonation_active=1; path=/';
    window.history.pushState(null, '', '/super-admin/tags');
    const fetchMock = vi.fn().mockImplementation(async () => reponse());
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/api/admin/tags', { token: 'operateur', locale: 'fr' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/^https?:\/\/[^/]+\/api\/admin\/tags$/);
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer operateur');
  });

  it('sans témoin : l\'API, avec le jeton', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reponse());
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/api/properties', { token: 'jeton', locale: 'fr' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/^https?:\/\/[^/]+\/api\/properties$/);
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jeton');
  });
});

describe('appelDirect — le fichier lu par fetch suit la même règle', () => {
  it('témoin posé : le relais, sans Authorization, même avec un jeton', () => {
    document.cookie = 'impersonation_active=1; path=/';
    expect(appelDirect('/api/leases/12/contract/pdf', 'operateur')).toEqual({
      url: '/api/impersonation/proxy/leases/12/contract/pdf',
      autorisation: {},
    });
    expect(appelDirect('/api/leases/12/contract/pdf', null).url).toBe('/api/impersonation/proxy/leases/12/contract/pdf');
  });

  it('sans témoin : l\'origine de l\'API, avec le jeton', () => {
    const { url, autorisation } = appelDirect('/api/leases/12/contract/pdf', 'jeton');
    expect(url).toMatch(/^https?:\/\/[^/]+\/api\/leases\/12\/contract\/pdf$/);
    expect(autorisation).toEqual({ Authorization: 'Bearer jeton' });
    expect(appelDirect('/api/x', null).autorisation).toEqual({});
  });
});
