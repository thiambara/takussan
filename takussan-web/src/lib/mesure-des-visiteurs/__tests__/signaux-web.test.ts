// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { simulerLaFenetre } from '@/test/fenetre-simulee';

import {
  corpsDeLaMesure,
  GABARITS,
  gabaritDuChemin,
  oublierLesMesuresEnvoyees,
  rapporterLaMesure,
} from '../signaux-web';

/**
 * TCK-3025 (ADR-0141 § 6) — la mesure des Core Web Vitals des visiteurs : le gabarit et jamais
 * l'adresse, la surface publique seulement, `sendBeacon` seul.
 */

const LCP = { name: 'LCP', value: 2412.51234, rating: 'good', navigationType: 'navigate' } as const;

function aller(chemin: string): void {
  window.history.pushState({}, '', chemin);
}

/** La page d'ARRIVÉE du document, telle que la Performance API la rend. */
function arriverSur(chemin: string): void {
  vi.spyOn(performance, 'getEntriesByType').mockImplementation((type: string) =>
    type === 'navigation' ? ([{ name: `http://localhost${chemin}` }] as unknown as PerformanceEntryList) : [],
  );
}

let retablirLaFenetre = () => {};

function fenetre(largeur: number, police = 16): void {
  retablirLaFenetre();
  retablirLaFenetre = simulerLaFenetre(largeur, { police });
}

let balise: ReturnType<typeof vi.fn>;

beforeEach(() => {
  oublierLesMesuresEnvoyees();
  balise = vi.fn(() => true);
  Object.defineProperty(navigator, 'sendBeacon', { configurable: true, writable: true, value: balise });
  fenetre(390);
});

afterEach(() => {
  retablirLaFenetre();
  vi.restoreAllMocks();
  aller('/');
});

describe('gabaritDuChemin — la liste fermée des gabarits', () => {
  it.each([
    ['/fr', 'home'],
    ['/en/', 'home'],
    ['/fr/properties', 'list'],
    ['/fr/properties/villa-almadies-4-chambres', 'property'],
    ['/wo/places/dakar/almadies', 'place'],
    ['/fr/places/dakar/almadies/rent/apartment', 'place'],
    ['/fr/guides/louer-a-dakar', 'guide'],
    ['/fr/price-index', 'index'],
    ['/fr/agencies/dakar-immo', 'agency'],
    ['/fr/agencies', 'other'],
    ['/fr/agents/awa-diop', 'agent'],
    ['/fr/legal/privacy', 'other'],
  ])('%s → %s', (chemin, gabarit) => {
    expect(gabaritDuChemin(chemin)).toBe(gabarit);
  });
});

describe('corpsDeLaMesure — ce qui part', () => {
  it("n'envoie que le gabarit, la métrique, la valeur, la note, l'appareil, la connexion et la langue", () => {
    aller('/fr/properties/villa-almadies-4-chambres?utm_source=whatsapp');
    arriverSur('/fr/properties/villa-almadies-4-chambres?utm_source=whatsapp');
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { effectiveType: '3g' } });

    const corps = corpsDeLaMesure(LCP);

    expect(corps && Object.fromEntries(corps)).toEqual({
      template: 'property',
      metric: 'LCP',
      value: '2412.5123',
      rating: 'good',
      device: 'mobile',
      locale: 'fr',
      connection: '3g',
    });
    // Aucune trace de l'adresse : ni le slug, ni la requête.
    expect(corps!.toString()).not.toMatch(/villa|utm|%2F/);
    Reflect.deleteProperty(navigator, 'connection');
  });

  it('P338.04 (TCK-3930) — le seuil suit la police, comme la barre du site : 1366 px à 24 px, le téléphone', () => {
    fenetre(1366, 24);
    aller('/fr');
    arriverSur('/fr');
    expect(corpsDeLaMesure({ ...LCP })?.get('device')).toBe('mobile');
  });

  it('sans connexion connue, ni la clé ; au-dessus de lg, le bureau', () => {
    fenetre(1366);
    aller('/en');
    arriverSur('/en');

    const corps = corpsDeLaMesure({ ...LCP, name: 'CLS', value: 0.031 });
    expect(corps?.get('device')).toBe('desktop');
    expect(corps?.get('locale')).toBe('en');
    expect(corps?.get('template')).toBe('home');
    expect(corps?.has('connection')).toBe(false);
  });

  it("se tait hors de la surface publique : arrivée sur /app, ou partie vers /app, ou une page à jeton", () => {
    aller('/fr/properties');
    arriverSur('/app/leases');
    expect(corpsDeLaMesure(LCP)).toBeNull();

    aller('/app/leases');
    arriverSur('/fr/properties');
    expect(corpsDeLaMesure(LCP)).toBeNull();

    aller('/fr/pay/un-jeton');
    arriverSur('/fr/pay/un-jeton');
    expect(corpsDeLaMesure(LCP)).toBeNull();

    // Arrivé par une page à jeton, reparti vers une page publique : la mesure reste celle du jeton.
    aller('/fr/properties');
    arriverSur('/fr/pay/un-jeton');
    expect(corpsDeLaMesure(LCP)).toBeNull();

    aller('/super-admin');
    arriverSur('/super-admin');
    expect(corpsDeLaMesure(LCP)).toBeNull();
  });

  it('le gabarit est celui de la page d’ARRIVÉE, pas de la page courante', () => {
    arriverSur('/fr/properties/villa-almadies');
    aller('/fr/agencies/dakar-immo');

    expect(corpsDeLaMesure(LCP)?.get('template')).toBe('property');
  });

  it('écarte une métrique, une note ou une valeur hors liste, et une navigation douce', () => {
    aller('/fr');
    arriverSur('/fr');

    expect(corpsDeLaMesure({ ...LCP, name: 'FID' })).toBeNull();
    expect(corpsDeLaMesure({ ...LCP, rating: undefined })).toBeNull();
    expect(corpsDeLaMesure({ ...LCP, value: Number.NaN })).toBeNull();
    expect(corpsDeLaMesure({ ...LCP, value: -1 })).toBeNull();
    expect(corpsDeLaMesure({ ...LCP, navigationType: 'soft-navigation' })).toBeNull();
    expect(corpsDeLaMesure(LCP)).not.toBeNull();
  });
});

describe('rapporterLaMesure — sendBeacon, et lui seul', () => {
  it("envoie par sendBeacon vers /api/public/web-vitals, corps de formulaire", () => {
    aller('/fr/places/dakar');
    arriverSur('/fr/places/dakar');

    rapporterLaMesure(LCP);

    expect(balise).toHaveBeenCalledTimes(1);
    const [url, corps] = balise.mock.calls[0] as [string, URLSearchParams];
    expect(url).toMatch(/\/api\/public\/web-vitals$/);
    expect(corps).toBeInstanceOf(URLSearchParams);
    expect(corps.get('template')).toBe('place');
  });

  it("n'envoie rien hors de la surface publique", () => {
    aller('/app');
    arriverSur('/app');

    rapporterLaMesure(LCP);

    expect(balise).not.toHaveBeenCalled();
  });

  it('une métrique ne part qu’une fois par document, même rapportée deux fois', () => {
    aller('/fr');
    arriverSur('/fr');

    rapporterLaMesure(LCP);
    rapporterLaMesure({ ...LCP, value: 3000 });
    rapporterLaMesure({ ...LCP, name: 'CLS', value: 0.02 });

    expect(balise).toHaveBeenCalledTimes(2);
    expect((balise.mock.calls as [string, URLSearchParams][]).map(([, c]) => c.get('metric'))).toEqual(['LCP', 'CLS']);
  });

  it('sans sendBeacon, ne se rabat sur rien', () => {
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, writable: true, value: undefined });
    const appel = vi.spyOn(globalThis, 'fetch');
    aller('/fr');
    arriverSur('/fr');

    expect(() => rapporterLaMesure(LCP)).not.toThrow();
    expect(appel).not.toHaveBeenCalled();
  });
});

describe('les listes fermées, des deux côtés', () => {
  it('les gabarits du front sont exactement ceux que l’API accepte (`WebVitalSample::TEMPLATES`)', () => {
    const php = readFileSync(join(process.cwd(), '..', 'takussan-api', 'app', 'Models', 'WebVitalSample.php'), 'utf8');
    const ligne = /const TEMPLATES = \[([^\]]*)\]/.exec(php);
    expect(ligne).not.toBeNull();
    const api = [...ligne![1].matchAll(/'([a-z-]+)'/g)].map((m) => m[1]);
    expect([...GABARITS]).toEqual(api);
  });
});
