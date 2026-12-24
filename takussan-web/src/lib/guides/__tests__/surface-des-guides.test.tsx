import { titreTypographie } from '@/lib/guides/typographie';
import { NextRequest } from 'next/server';
import { prerender } from 'react-dom/static';
import { describe, expect, it, vi } from 'vitest';

import { alternatesPubliques, origineSite } from '@/lib/alternates';
import { fichierDuSitemap } from '@/lib/sources-du-sitemap';
import { proxy } from '@/proxy';

import { carteDeGuide } from '../carte-de-partage';
import { type Guide, guideDe } from '../contenu';
import { jsonLdDuGuide } from '../jsonld-guide';
import { LANGUES_DES_GUIDES } from '../langues';

/**
 * La surface publique des guides — TCK-3029 : la 302 du wolof (AC2), le sitemap et les `hreflang`
 * sans `wo`, le JSON-LD `Article`, et le gabarit RENDU serveur avec sa signature et sa date (AC1).
 * Éprouvé sur le guide réel du dépôt, `louer-a-dakar`.
 */

vi.mock('next-intl/server', async () => {
  const dictionnaires = {
    fr: (await import('@/messages/fr.json')).default as Record<string, unknown>,
    en: (await import('@/messages/en.json')).default as Record<string, unknown>,
  };
  const resous = (dico: Record<string, unknown>, chemin: string): unknown =>
    chemin.split('.').reduce<unknown>((n, c) => (n && typeof n === 'object' ? (n as Record<string, unknown>)[c] : undefined), dico);
  return {
    getTranslations: async (arg: { locale: 'fr' | 'en'; namespace: string }) => (cle: string, valeurs?: Record<string, unknown>) => {
      const brut = resous(dictionnaires[arg.locale], `${arg.namespace}.${cle}`);
      if (typeof brut !== 'string') return `${arg.namespace}.${cle}`;
      return brut
        .replace(/\{count, plural, one \{# ([^}]*)\} other \{# ([^}]*)\}\}/, (_, un, plus) => `${valeurs?.count} ${valeurs?.count === 1 ? un : plus}`)
        .replace(/\{(\w+)\}/g, (_, k: string) => String(valeurs?.[k] ?? `{${k}}`));
    },
    getFormatter: async ({ locale }: { locale: string }) => ({
      dateTime: (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, o).format(d),
    }),
  };
});
vi.mock('@/components/home/Navbar', () => ({ Navbar: () => <nav data-testid="navbar" /> }));
vi.mock('@/components/home/NavbarSpacer', () => ({ NavbarSpacer: () => null }));
vi.mock('@/components/home/Footer', () => ({ Footer: () => <footer /> }));

const SLUG = 'louer-a-dakar';
const requete = (chemin: string) => new NextRequest(new URL(chemin, 'https://www.takussan.com'));

describe('AC2 — /wo/guides/… répond 302 vers /fr/guides/…', () => {
  it.each([
    [`/wo/guides/${SLUG}`, `/fr/guides/${SLUG}`],
    ['/wo/guides', '/fr/guides'],
    ['/wo/guides/', '/fr/guides/'],
  ])('%s → %s', async (depart, arrivee) => {
    const r = await proxy(requete(depart));
    expect(r.status).toBe(302);
    expect(new URL(r.headers.get('location')!).pathname).toBe(arrivee);
  });

  it('garde la chaîne de requête', async () => {
    const r = await proxy(requete(`/wo/guides/${SLUG}?utm_source=whatsapp`));
    expect(r.status).toBe(302);
    expect(new URL(r.headers.get('location')!).search).toBe('?utm_source=whatsapp');
  });

  it('ancrée sur le segment : /wo/guides-x n’est pas un guide', async () => {
    expect((await proxy(requete('/wo/guidesx'))).status).not.toBe(302);
    expect((await proxy(requete('/wo/guides-pratiques'))).status).not.toBe(302);
  });

  it('les langues des guides ne sont pas redirigées', async () => {
    for (const langue of LANGUES_DES_GUIDES) {
      const r = await proxy(requete(`/${langue}/guides/${SLUG}`));
      expect(r.status, langue).toBe(200);
      expect(r.headers.get('location')).toBeNull();
    }
  });
});

describe('hreflang et sitemap : fr, en et x-default, jamais wo', () => {
  it('les alternates d’un guide', () => {
    const { canonical, languages } = alternatesPubliques(`/guides/${SLUG}`, 'en', LANGUES_DES_GUIDES);
    expect(canonical).toBe(`${origineSite()}/en/guides/${SLUG}`);
    expect(Object.keys(languages!).sort()).toEqual(['en', 'fr', 'x-default']);
    expect(languages!['x-default']).toBe(`${origineSite()}/fr/guides/${SLUG}`);
  });

  it('le fichier des guides : un <loc> par langue, lastmod = updated, aucun /wo/', async () => {
    const fichier = await fichierDuSitemap('guides', 1);
    expect(typeof fichier).toBe('object');
    const { entrees } = fichier as Exclude<typeof fichier, string>;
    const urls = entrees.map((e) => e.url);
    expect(urls).toContain(`${origineSite()}/fr/guides/${SLUG}`);
    expect(urls).toContain(`${origineSite()}/en/guides/${SLUG}`);
    expect(JSON.stringify(entrees)).not.toContain('/wo/');
    const guide = (await guideDe(SLUG, 'fr'))!;
    for (const e of entrees.filter((x) => x.url.endsWith(SLUG))) expect(e.lastModified).toBe(guide.updated);
  });

  it('l’index des guides, au sitemap des pages statiques, sans /wo/ non plus', async () => {
    const fichier = await fichierDuSitemap('pages-statiques', 1);
    const { entrees } = fichier as Exclude<typeof fichier, string>;
    const guides = entrees.filter((e) => /\/guides$/.test(e.url));
    expect(guides.map((e) => e.url).sort()).toEqual([`${origineSite()}/en/guides`, `${origineSite()}/fr/guides`]);
    expect(JSON.stringify(guides)).not.toContain('/wo/');
  });
});

describe('AC1 — le guide rendu serveur, daté, et son JSON-LD', () => {
  it('JSON-LD Article : auteur et dateModified', async () => {
    const guide = (await guideDe(SLUG, 'fr'))!;
    const ld = jsonLdDuGuide(guide, 'fr') as Record<string, Record<string, unknown>>;
    expect(ld['@type']).toBe('Article');
    expect(ld.author).toEqual({ '@type': 'Organization', name: guide.author });
    expect(ld.dateModified).toBe(guide.updated);
    expect(ld.mainEntityOfPage).toMatchObject({
      '@type': 'WebPage',
      '@id': `${origineSite()}/fr/guides/${SLUG}`,
    });
    expect('reviewedBy' in ld).toBe(false);
  });

  it('le gabarit porte la rédaction, la date, le sommaire, les encadrés et les deux JSON-LD', async () => {
    const { GabaritDuGuide } = await import('@/components/guides/GabaritDuGuide');
    const guide = (await guideDe(SLUG, 'fr'))!;
    const { prelude } = await prerender(<GabaritDuGuide guide={guide} autres={[]} />);
    const html = await new Response(prelude).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');

    // Le titre rendu porte la typographie française (insécable avant « : »), pas la source brute.
    expect(doc.querySelector('h1')?.textContent).toBe(titreTypographie(guide.title, 'fr'));
    expect(doc.querySelector('h1')?.textContent).toContain('\u00a0:');
    const texte = doc.body.textContent ?? '';
    expect(texte).toContain(`Rédigé par ${guide.author}`);
    expect(texte).toContain('Mis à jour le 24 décembre 2026');
    expect(doc.querySelector('time')?.getAttribute('datetime')).toBe(guide.updated);
    // Les parties portent les ancres du sommaire.
    expect(doc.getElementById('partie-1')?.tagName).toBe('H2');
    // Les encadrés de la liste fermée.
    expect(doc.querySelector('aside[aria-label="À vérifier"] li')).not.toBeNull();
    expect(doc.querySelector('section[aria-label="L’essentiel"] li')).not.toBeNull();
    // Un lien interne du corps reçoit la langue du guide.
    expect(doc.querySelector('article a[href="/fr/places/dakar/rent"]')).not.toBeNull();

    const blocs = [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent ?? ''));
    expect(blocs.map((b) => b['@type']).sort()).toEqual(['Article', 'BreadcrumbList']);
  });

  it('l’index des guides mène à l’indice des prix, dans sa langue (pont de la maquette, sans chiffre)', async () => {
    const { IndexDesGuides } = await import('@/components/guides/IndexDesGuides');
    const guide = (await guideDe(SLUG, 'en'))!;
    const { prelude } = await prerender(<IndexDesGuides langue="en" guides={[guide]} />);
    const doc = new DOMParser().parseFromString(await new Response(prelude).text(), 'text/html');
    const pont = doc.getElementById('guides-pont-indice')?.closest('section');
    expect(pont?.querySelector('a[href="/en/price-index"]')).not.toBeNull();
    expect(pont?.textContent ?? '').not.toMatch(/\d/);
  });
});

/**
 * TCK-3466 (P280.03, ADR-0141 § 5 amendé le 2026-12-24) — aucune page n'affirme une relecture qui n'a pas eu
 * lieu : tout ce qui la dit dépend de `reviewedOn`, sur chaque surface.
 */
describe('la relecture se dit sur un guide daté de sa relecture, et sur lui seul', () => {
  const RELU = '2027-01-10';
  const relecture = /relue?s?\b|relecture|sign[ée]e?s?\b/i;

  const lire = async (reviewedOn: string | null) => ({ ...(await guideDe(SLUG, 'fr'))!, reviewedOn });
  const rendu = async (arbre: React.ReactElement) => {
    const { prelude } = await prerender(arbre);
    return new DOMParser().parseFromString(await new Response(prelude).text(), 'text/html');
  };
  const gabarit = async (guide: Guide, autres: readonly Guide[] = []) => {
    const { GabaritDuGuide } = await import('@/components/guides/GabaritDuGuide');
    return rendu(<GabaritDuGuide guide={guide} autres={autres} />);
  };
  /** La tête de l'article (la signature) et les cartes, sans le corps, qui parle de signer un bail. */
  const signature = (doc: Document) => doc.querySelector('article time')!.closest('div')!;
  const index = async (guides: readonly Guide[]) => {
    const { IndexDesGuides } = await import('@/components/guides/IndexDesGuides');
    return rendu(<IndexDesGuides langue="fr" guides={guides} />);
  };

  it('le gabarit', async () => {
    const sans = signature(await gabarit(await lire(null)));
    expect(sans.textContent).not.toMatch(relecture);
    expect(sans.querySelector('[role="img"]')).toBeNull();
    expect(sans.textContent).toContain('Rédigé par Rédaction Takussan');

    const guide = await lire(RELU);
    const avec = signature(await gabarit(guide));
    expect(avec.textContent).toContain(`Relu par ${guide.reviewedBy}`);
    expect(avec.querySelector('[aria-label="Relecture signée"]')).not.toBeNull();
  });

  it('le JSON-LD : `lastReviewed` lit la date de relecture, pas celle du texte', async () => {
    const sans = jsonLdDuGuide(await lire(null), 'fr') as Record<string, Record<string, unknown>>;
    expect(sans.mainEntityOfPage).not.toHaveProperty('reviewedBy');
    expect(sans.mainEntityOfPage).not.toHaveProperty('lastReviewed');

    const guide = await lire(RELU);
    const avec = jsonLdDuGuide(guide, 'fr') as Record<string, Record<string, unknown>>;
    expect(avec.mainEntityOfPage).toMatchObject({ reviewedBy: { '@type': 'Person', name: guide.reviewedBy }, lastReviewed: RELU });
    expect(avec.dateModified).toBe(guide.updated);
  });

  it('les cartes et l’introduction de l’index', async () => {
    const guide = await lire(null);
    const autre = { ...guide, slug: 'autre' };
    const sans = (await index([guide, autre])).querySelector('main')!;
    expect(sans.querySelector('header')!.textContent).not.toMatch(relecture);
    for (const slug of [SLUG, 'autre']) {
      const carte = sans.querySelector(`a[href="/fr/guides/${slug}"]`)!;
      expect(carte.textContent).toContain('24 décembre 2026');
      expect(carte.textContent).not.toMatch(/Relu/);
    }

    const [relu, autreRelu] = [guide, autre].map((g) => ({ ...g, reviewedOn: RELU })) as [Guide, Guide];
    const avec = (await index([relu, autreRelu])).querySelector('main')!;
    expect(avec.querySelector('header')!.textContent).toContain('relu et signé par une personne nommée');
    expect(avec.querySelector(`a[href="/fr/guides/${SLUG}"]`)!.textContent).toContain('Relu par');
    expect(avec.querySelector('a[href="/fr/guides/autre"]')!.textContent).toContain('Relu · 10 janvier 2027');

    // Un seul guide sans date suffit : « chaque guide est relu » serait faux.
    expect((await index([relu, autre])).querySelector('header')!.textContent).not.toMatch(relecture);
  });

  it('la description de /guides, d’après les guides du dépôt', async () => {
    const { generateMetadata } = await import('@/app/[locale]/(public)/guides/page');
    const { guidesDeLaLangue } = await import('../contenu');
    for (const [locale, mot] of [['fr', /relues et signées/], ['en', /reviewed and signed/]] as const) {
      const tousRelus = (await guidesDeLaLangue(locale)).every((g) => g.reviewedOn !== null);
      const { description } = await generateMetadata({ params: Promise.resolve({ locale }) });
      expect(mot.test(description!), locale).toBe(tousRelus);
    }
  });

  it('la carte de partage', async () => {
    expect((await carteDeGuide(await lire(null))).detail).toBe('24 décembre 2026');
    const guide = await lire(RELU);
    expect((await carteDeGuide(guide)).detail).toBe(`Relu par ${guide.reviewedBy} · 10 janvier 2027`);
  });

  it('llms.txt n’affirme aucune relecture', async () => {
    const { contenuDeLlmsTxt } = await import('@/lib/llms-txt');
    expect(contenuDeLlmsTxt()).not.toMatch(/reviewed by/i);
  });
});
