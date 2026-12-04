import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { rendre } from '@/test/rendu';

import {
  ID_DU_SCRIPT_DE_MESURE,
  MesureAudience,
  reinitialiserMesureAudiencePourLesTests,
} from '../MesureAudience';

/**
 * TCK-3024 · AC1 — la mesure ne compte que la surface publique, et c'est l'ENVOI qui est jugé, pas
 * la balise : un seul layout racine porte tous les groupes, et un script chargé sur `/fr` reste
 * dans la page après une navigation douce vers `/app` ou une page à jeton.
 *
 * Le navigateur est simulé au plus près : `usePathname` ET `window.location` bougent ensemble, comme
 * dans Next ; le traqueur est un double posé sur `window.umami` au moment où le script « charge ».
 */
let chemin = '/fr';
vi.mock('next/navigation', () => ({ usePathname: () => chemin }));

const SRC = 'https://stats.exemple.test/script.js';
const SITE = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';

const track = vi.fn();

function aller(vers: string) {
  chemin = vers.split('?')[0]!;
  window.history.replaceState(null, '', vers);
}

function scriptInjecte(): HTMLScriptElement | null {
  return document.getElementById(ID_DU_SCRIPT_DE_MESURE) as HTMLScriptElement | null;
}

/** Le script « se charge » : le traqueur apparaît, puis `onload`. */
async function chargerLeScript() {
  const script = scriptInjecte();
  expect(script).not.toBeNull();
  window.umami = { track };
  await act(async () => {
    script!.onload?.(new Event('load'));
    await Promise.resolve();
  });
}

/** Ce que chaque appel de `track` aurait envoyé. */
function envois(): Record<string, unknown>[] {
  return track.mock.calls.map(([charge]) =>
    (charge as (p: Record<string, unknown>) => Record<string, unknown>)({ website: SITE, url: 'NON-REMPLACE' }),
  );
}

function monter() {
  return rendre(<MesureAudience src={SRC} siteId={SITE} domaine="www.takussan.com" />, { compte: null });
}

beforeEach(() => {
  reinitialiserMesureAudiencePourLesTests();
  track.mockReset();
  delete window.umami;
  document.getElementById(ID_DU_SCRIPT_DE_MESURE)?.remove();
  // Le différé (`load` puis inactivité) est rendu immédiat : ce qu'on juge ici est l'envoi.
  vi.stubGlobal('requestIdleCallback', (f: () => void) => {
    f();
    return 1;
  });
  Object.defineProperty(document, 'referrer', { configurable: true, value: '' });
  aller('/fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MesureAudience — ce qui est chargé', () => {
  it('sur /fr, injecte le traqueur SANS suivi automatique, avec Do Not Track et le domaine', () => {
    monter();
    const script = scriptInjecte();
    expect(script?.src).toBe(SRC);
    expect(script?.async).toBe(true);
    expect(script?.crossOrigin).toBe('anonymous');
    expect(script?.dataset).toMatchObject({
      websiteId: SITE,
      autoTrack: 'false',
      doNotTrack: 'true',
      excludeSearch: 'true',
      excludeHash: 'true',
      domains: 'www.takussan.com',
    });
  });

  it.each(['/fr/share/jeton-secret', '/fr/pay/jeton-secret', '/en/claim/jeton-secret', '/fr/fil/a/jeton-secret', '/app', '/auth/login'])(
    "n'injecte rien en atterrissant sur %s",
    (depart) => {
      aller(depart);
      monter();
      expect(scriptInjecte()).toBeNull();
    },
  );

  it("attend l'événement load avant d'injecter (rien pendant le premier affichage)", () => {
    const etat = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    monter();
    expect(scriptInjecte()).toBeNull();
    etat.mockReturnValue('complete');
    act(() => {
      window.dispatchEvent(new Event('load'));
    });
    expect(scriptInjecte()).not.toBeNull();
    etat.mockRestore();
  });
});

describe('MesureAudience — ce qui est envoyé', () => {
  it('envoie la page vue de /fr', async () => {
    monter();
    await chargerLeScript();
    document.title = 'Paiement — Bail de Moussa Diop';
    expect(envois()).toEqual([expect.objectContaining({ website: SITE, url: '/fr', referrer: '', title: '' })]);
  });

  it("une navigation douce de /fr vers /app n'envoie rien de plus", async () => {
    const { rerender } = monter();
    await chargerLeScript();
    aller('/app/properties');
    rerender(<MesureAudience src={SRC} siteId={SITE} domaine="www.takussan.com" />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(envois().map((e) => e.url)).toEqual(['/fr']);
  });

  it("/fr → page à jeton → /fr : deux envois, et aucun ne nomme la page à jeton", async () => {
    const { rerender } = monter();
    await chargerLeScript();
    for (const vers of ['/fr/share/jeton-secret', '/fr/pay/jeton-secret', '/fr/properties']) {
      aller(vers);
      rerender(<MesureAudience src={SRC} siteId={SITE} domaine="www.takussan.com" />);
      await act(async () => {
        await Promise.resolve();
      });
    }
    expect(envois().map((e) => e.url)).toEqual(['/fr', '/fr/properties']);
    expect(JSON.stringify(envois())).not.toContain('jeton-secret');
  });

  it("une page quittée pour une page à jeton AVANT la fin du chargement n'est pas envoyée", async () => {
    const { rerender } = monter();
    aller('/fr/share/jeton-secret');
    rerender(<MesureAudience src={SRC} siteId={SITE} domaine="www.takussan.com" />);
    await chargerLeScript();
    expect(track).not.toHaveBeenCalled();
  });

  it('une page quittée avant la fin du chargement ne part pas en double : seule la page courante est envoyée', async () => {
    const { rerender } = monter();
    aller('/fr/properties');
    rerender(<MesureAudience src={SRC} siteId={SITE} domaine="www.takussan.com" />);
    await chargerLeScript();
    expect(envois().map((e) => e.url)).toEqual(['/fr/properties']);
  });

  it("n'envoie que les utm_* de la requête, jamais le reste", async () => {
    aller('/fr/properties?utm_source=whatsapp&token=abc&utm_medium=partage#x');
    monter();
    await chargerLeScript();
    expect(envois()[0]?.url).toBe('/fr/properties?utm_source=whatsapp&utm_medium=partage');
  });

  it("réduit le référent extérieur à son origine, et écarte un référent du même site (page à jeton)", async () => {
    Object.defineProperty(document, 'referrer', { configurable: true, value: `${window.location.origin}/fr/pay/jeton-secret` });
    monter();
    await chargerLeScript();
    expect(envois()[0]?.referrer).toBe('');

    reinitialiserMesureAudiencePourLesTests();
    track.mockReset();
    document.getElementById(ID_DU_SCRIPT_DE_MESURE)?.remove();
    delete window.umami;
    Object.defineProperty(document, 'referrer', { configurable: true, value: 'https://www.google.com/search?q=dakar' });
    monter();
    await chargerLeScript();
    expect(envois()[0]?.referrer).toBe('https://www.google.com');
  });

  it("ne pose aucun cookie et n'écrit rien sur l'appareil", async () => {
    const avant = { cookie: document.cookie, local: window.localStorage.length, session: window.sessionStorage.length };
    monter();
    await chargerLeScript();
    expect({ cookie: document.cookie, local: window.localStorage.length, session: window.sessionStorage.length }).toEqual(avant);
  });

  it('un script qui ne charge pas (bloqueur) ne casse rien et n’envoie rien', async () => {
    monter();
    await act(async () => {
      scriptInjecte()!.onerror?.(new Event('error'));
      await Promise.resolve();
    });
    expect(track).not.toHaveBeenCalled();
  });
});
