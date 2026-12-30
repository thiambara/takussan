/** TCK-3347 (P277.02, ADR-0010, amendement du 2026-12-23) — d'où peut venir une écriture. */
import { describe, expect, it } from 'vitest';

import { refusDEcritureDAutreSite, refusDeLectureDAutreSite } from '@/lib/requete-d-un-autre-site';

const requete = (method: string, headers: Record<string, string> = {}) =>
  new Request('http://interne:3000/api/x', { method, headers: { host: 'front.test', ...headers } });

describe('refusDEcritureDAutreSite', () => {
  it.each([
    ['Sec-Fetch-Site cross-site', { 'sec-fetch-site': 'cross-site' }],
    ['sans Sec-Fetch-Site, Origin d\'un autre site', { origin: 'https://pirate.example' }],
    ['sans Sec-Fetch-Site, Origin opaque', { origin: 'null' }],
  ])('%s → 403', async (_cas, headers) => {
    const refus = refusDEcritureDAutreSite(requete('POST', headers));
    expect(refus?.status).toBe(403);
    expect(await refus?.json()).toEqual({ code: 'cross_site_request' });
  });

  it.each([
    ['même origine', { 'sec-fetch-site': 'same-origin', origin: 'https://front.test' }],
    ['sous-domaine du site', { 'sec-fetch-site': 'same-site', origin: 'https://autre.front.test' }],
    ['sans Sec-Fetch-Site, Origin du front (l\'adresse interne du conteneur ne compte pas)', { origin: 'https://front.test' }],
    ['ni l\'un ni l\'autre (pas un navigateur)', {}],
  ])('%s → passe', (_cas, headers) => {
    expect(refusDEcritureDAutreSite(requete('POST', headers))).toBeNull();
  });

  it('ne juge pas une lecture', () => {
    expect(refusDEcritureDAutreSite(requete('GET', { 'sec-fetch-site': 'cross-site' }))).toBeNull();
  });
});

it('refusDeLectureDAutreSite juge une lecture sur le seul Sec-Fetch-Site', () => {
  expect(refusDeLectureDAutreSite(requete('GET', { 'sec-fetch-site': 'cross-site' }))?.status).toBe(403);
  expect(refusDeLectureDAutreSite(requete('GET', { 'sec-fetch-site': 'none' }))).toBeNull();
  expect(refusDeLectureDAutreSite(requete('GET'))).toBeNull();
});
