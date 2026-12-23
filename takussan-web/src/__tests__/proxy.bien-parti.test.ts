import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';

import { DUREE_DU_SOUVENIR_MS, ENTETE_LOCALE_NEXT_INTL, oublierLesDeparts, proxy } from '../proxy';

/**
 * TCK-3022 (ADR-0141 § 4) — la fiche d'un bien sorti du public depuis plus de 30 jours répond 410,
 * avec le corps de sa page « plus disponible » : le proxy ne pose que le STATUT
 * (`NextResponse.next({ status: 410 })`), la page se rend comme avant. La décision est celle de
 * l'API (`gone` de `/status`) ; le proxy ne compte aucun jour lui-même.
 */
function requete(chemin: string, entetes: Record<string, string> = {}): NextRequest {
  return new NextRequest(new URL(chemin, 'https://www.takussan.com'), {
    headers: new Headers({ accept: 'text/html', ...entetes }),
  });
}

const etat = (gone: boolean) => ({ data: { state: 'rented', gone, left_public_at: '2026-10-01T10:00:00+00:00' } });
const STATUT = '/api/public/properties/studio-mermoz-ab12cd/status';

const api = doublerLApi();

beforeEach(() => {
  oublierLesDeparts();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('TCK-3022 — 410 pour un bien parti, la page inchangée', () => {
  it('AC1 — `gone` (31 jours) : 410, et la requête continue vers la page (pas de redirection)', async () => {
    api.sur('GET', STATUT, etat(true));

    const r = await proxy(requete('/fr/properties/studio-mermoz-ab12cd'));

    expect(r.status).toBe(410);
    expect(r.headers.get('x-middleware-next')).toBe('1');
    expect(r.headers.get('location')).toBeNull();
    // La langue traverse toujours jusqu'au serveur : la page se rend en français.
    expect(r.headers.get(`x-middleware-request-${ENTETE_LOCALE_NEXT_INTL.toLowerCase()}`)).toBe('fr');

    const [appel] = api.appels(STATUT);
    expect(appel?.requete.get('similar')).toBe('0');
  });

  it('AC1 — pas encore `gone` (29 jours) : 200, la page « plus disponible » en `noindex`', async () => {
    api.sur('GET', STATUT, etat(false));

    expect((await proxy(requete('/fr/properties/studio-mermoz-ab12cd'))).status).toBe(200);
  });

  it('AC2 — un bien servi (`available`, jamais `gone`) et un slug inconnu (404) passent', async () => {
    api.sur('GET', '/api/public/properties/villa-ngor-xy98zz/status', { data: { state: 'available', gone: false } });
    expect((await proxy(requete('/fr/properties/villa-ngor-xy98zz'))).status).toBe(200);

    api.refuser('GET', '/api/public/properties/inconnu-000000/status', 404, { message: 'Not Found' });
    expect((await proxy(requete('/en/properties/inconnu-000000'))).status).toBe(200);
  });

  it.each([500, 429, 503])('une panne (%s) laisse passer : on ne dit jamais « parti » sans l’API', async (statut) => {
    api.refuser('GET', STATUT, statut, { message: 'Server Error' });

    expect((await proxy(requete('/fr/properties/studio-mermoz-ab12cd'))).status).toBe(200);
  });

  it('ni requête RSC, ni préchargement, ni autre méthode, ni autre chemin : aucune question à l’API', async () => {
    await proxy(requete('/fr/properties/studio-mermoz-ab12cd', { rsc: '1' }));
    await proxy(requete('/fr/properties/studio-mermoz-ab12cd', { 'next-router-prefetch': '1' }));
    await proxy(new NextRequest('https://www.takussan.com/fr/properties/studio-mermoz-ab12cd', { method: 'POST' }));
    await proxy(requete('/fr/properties'));
    await proxy(requete('/fr/agencies/immo-dakar'));
    await proxy(requete('/fr/properties/studio-mermoz-ab12cd/visite'));
    await proxy(requete('/fr/properties/%2E%2E'));
    expect((await proxy(requete('/fr/properties/%E0%A4'))).status).toBe(200);
    expect((await proxy(requete('/fr/properties/%'))).status).toBe(200);
    await api.auRepos();

    expect(api.appels()).toHaveLength(0);
  });

  it('la réponse est mémorisée cinq minutes par slug, puis redemandée', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let gone = true;
    api.sur('GET', STATUT, () => etat(gone));

    await proxy(requete('/fr/properties/studio-mermoz-ab12cd'));
    expect((await proxy(requete('/en/properties/studio-mermoz-ab12cd'))).status).toBe(410);
    expect(api.appels(STATUT)).toHaveLength(1);

    vi.setSystemTime(Date.now() + DUREE_DU_SOUVENIR_MS + 1);
    gone = false;
    expect((await proxy(requete('/fr/properties/studio-mermoz-ab12cd'))).status).toBe(200);
    expect(api.appels(STATUT)).toHaveLength(2);
  });
});
