// @vitest-environment jsdom
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { origineSite } from '@/lib/alternates';
import { estCheminLocalisable } from '@/i18n/routing';
import { LIMITE_URL_PAR_SITEMAP, PAGES_PAR_FICHIER } from '@/lib/sitemap';

/**
 * TCK-3021 · AC1 — **`/sitemap.xml` est un INDEX, et chaque fichier qu'il nomme est un sitemap
 * valide d'au plus 50 000 URL.** Éprouvé sur les route handlers eux-mêmes : le XML de l'index, puis
 * chaque `<loc>` qu'il annonce, servi par `src/app/sitemap-{source}.xml/route.ts` et relu par un
 * vrai analyseur XML (jsdom) — un fichier qui ne s'analyse pas est rejeté entier par un moteur.
 */
const catalogue = vi.hoisted(() => ({ listerBiensDuSitemap: vi.fn(), listerProfilsDuSitemap: vi.fn() }));

vi.mock('@/lib/queries/sitemap-catalogue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/queries/sitemap-catalogue')>()),
  listerBiensDuSitemap: catalogue.listerBiensDuSitemap,
  listerProfilsDuSitemap: catalogue.listerProfilsDuSitemap,
}));

// TCK-3028 — la source des lieux lit `GET /api/public/places` : aucun lieu ici.
vi.mock('@/lib/queries/places', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/queries/places')>()),
  listerLieuxDuSitemap: vi.fn(async () => []),
}));

beforeEach(() => {
  vi.resetModules();
  vi.restoreAllMocks();
  catalogue.listerBiensDuSitemap.mockReset();
  catalogue.listerBiensDuSitemap.mockResolvedValue([
    { slug: 'villa-ngor', updated_at: '2026-10-01T10:00:00+00:00' },
    { slug: 'studio-mermoz', updated_at: '2026-11-20T10:00:00+00:00' },
  ]);
  catalogue.listerProfilsDuSitemap.mockReset();
  catalogue.listerProfilsDuSitemap.mockResolvedValue([]);
});

async function lireIndex(): Promise<{ reponse: Response; locs: string[]; xml: Document }> {
  const { GET } = await import('../sitemap.xml/route');
  const reponse = await GET();
  const xml = new DOMParser().parseFromString(await reponse.clone().text(), 'application/xml');
  const locs = [...xml.getElementsByTagName('loc')].map((l) => l.textContent ?? '');
  return { reponse, locs, xml };
}

/** Joue la route du fichier qu'une URL désigne (`…/sitemap-catalogue.xml?n=2`), par son dossier. */
async function lireFichier(url: string): Promise<Response> {
  const source = /\/sitemap-([a-z-]+)\.xml/.exec(new URL(url).pathname)![1]!;
  const { GET } = await import(`../sitemap-${source}.xml/route`);
  return GET(new Request(url));
}

const url = (chemin: string) => `${origineSite()}${chemin}`;

function analyser(texte: string): Document {
  const doc = new DOMParser().parseFromString(texte, 'application/xml');
  expect(doc.getElementsByTagName('parsererror'), texte.slice(0, 200)).toHaveLength(0);
  return doc;
}

describe('TCK-3021 · AC1 — l’index de sitemaps', () => {
  it('est un <sitemapindex> valide, en XML, qui nomme un fichier par source non vide', async () => {
    const { reponse, locs, xml } = await lireIndex();

    expect(reponse.headers.get('content-type')).toBe('application/xml');
    expect(xml.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(xml.documentElement.tagName).toBe('sitemapindex');
    // TCK-3029 — les guides sont des fichiers du dépôt (`content/guides/`) : leur source n'est jamais vide.
    expect(locs).toEqual([url('/sitemap-pages-statiques.xml'), url('/sitemap-catalogue.xml'), url('/sitemap-guides.xml')]);
    // La source réservée (indice) et les profils vides n'annoncent aucun fichier vide.
    expect(locs.some((l) => /indice|agences|agents/.test(l))).toBe(false);
  });

  it('chaque fichier annoncé est un <urlset> valide, sous la limite, aux URL absolues', async () => {
    const { locs } = await lireIndex();

    for (const loc of locs) {
      const reponse = await lireFichier(loc);
      expect(reponse.status, loc).toBe(200);
      expect(reponse.headers.get('content-type')).toBe('application/xml');
      const doc = analyser(await reponse.text());
      expect(doc.documentElement.tagName).toBe('urlset');
      const urls = [...doc.getElementsByTagName('loc')].map((l) => l.textContent ?? '');
      expect(urls.length).toBeGreaterThan(0);
      expect(urls.length).toBeLessThanOrEqual(LIMITE_URL_PAR_SITEMAP);
      for (const url of urls) expect(url.startsWith(`${origineSite()}/`), url).toBe(true);
    }
  });

  it('porte le <lastmod> le plus récent du fichier', async () => {
    const { xml } = await lireIndex();
    const catalogueDansLIndex = [...xml.getElementsByTagName('sitemap')].find((s) =>
      s.getElementsByTagName('loc')[0]?.textContent?.endsWith('/sitemap-catalogue.xml'),
    )!;

    expect(catalogueDansLIndex.getElementsByTagName('lastmod')[0]?.textContent).toBe('2026-11-20T10:00:00.000Z');
  });

  it('découpe une source au-delà de 50 000 URL plutôt que d’échouer ou de tronquer', async () => {
    const nombre = PAGES_PAR_FICHIER + 10;
    catalogue.listerBiensDuSitemap.mockResolvedValue(
      Array.from({ length: nombre }, (_, i) => ({ slug: `bien-${i}`, updated_at: null })),
    );

    const { locs } = await lireIndex();
    expect(locs.filter((l) => l.includes('/sitemap-catalogue'))).toEqual([
      url('/sitemap-catalogue.xml'),
      url('/sitemap-catalogue.xml?n=2'),
    ]);

    const compter = async (u: string) => (await (await lireFichier(u)).text()).match(/<url>/g)?.length ?? 0;
    const premier = await compter(url('/sitemap-catalogue.xml'));
    const second = await compter(url('/sitemap-catalogue.xml?n=2'));
    expect(premier).toBeLessThanOrEqual(LIMITE_URL_PAR_SITEMAP);
    // Aucune fiche perdue : 3 langues par fiche, réparties sur les deux fichiers.
    expect(premier + second).toBe(nombre * 3);
  }, 60_000);

  it('rend 404 pour un fichier inconnu ou une tranche qui n’existe pas', async () => {
    for (const chemin of ['/sitemap-catalogue.xml?n=2', '/sitemap-catalogue.xml?n=0', '/sitemap-catalogue.xml?n=x', '/sitemap-indice.xml', '/sitemap-guides.xml?n=2']) {
      expect((await lireFichier(url(chemin))).status, chemin).toBe(404);
    }
  });

  it('une source en panne : absente de l’index, et son fichier rend 503 — jamais un <urlset> vide', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
    catalogue.listerBiensDuSitemap.mockRejectedValue(new Error('API injoignable'));

    const { locs } = await lireIndex();
    expect(locs).toEqual([url('/sitemap-pages-statiques.xml'), url('/sitemap-guides.xml')]);
    expect((await lireFichier(url('/sitemap-catalogue.xml'))).status).toBe(503);
    expect(String(journal.mock.calls[0]![0])).toContain('catalogue');
  });

  it('les fichiers de l’index échappent au proxy (extension `.xml`) et ne sont pas localisés', async () => {
    const { proxy } = await import('@/proxy');
    const { NextRequest } = await import('next/server');
    for (const chemin of ['/sitemap.xml', '/sitemap-catalogue.xml', '/sitemap-pages-statiques.xml']) {
      expect(estCheminLocalisable(chemin), chemin).toBe(false);
      // `await` : le proxy rend une réponse ou une promesse selon sa version — les deux s'attendent.
      const reponse = await proxy(new NextRequest(new URL(`${origineSite()}${chemin}`)));
      expect(reponse.status, chemin).toBe(200);
      expect(reponse.headers.get('location'), chemin).toBeNull();
    }
  });

  it('chaque source a son dossier de route à la racine — une source sans dossier annoncerait un 404', async () => {
    const { SOURCES } = await import('@/lib/sources-du-sitemap');
    expect(SOURCES.length).toBeGreaterThanOrEqual(5);
    for (const { nom } of SOURCES) {
      expect(existsSync(join(process.cwd(), `src/app/sitemap-${nom}.xml/route.ts`)), nom).toBe(true);
    }
  });
});
