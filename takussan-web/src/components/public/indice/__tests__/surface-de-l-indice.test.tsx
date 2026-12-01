/**
 * TCK-3032 (ADR-0141 § 3) — la surface publique de l'indice : la page (AC1), le bloc des pages de lieu (AC2),
 * le JSON-LD `Dataset` (AC3), « Citer ce chiffre » (AC4), la méthode, la 302 du wolof et les `hreflang`.
 *
 * Les fixtures contiennent une case SOUS LE SEUIL aux valeurs reconnaissables (987 654 F, 7 annonces) que l'API
 * ne devrait jamais servir : aucune surface ne doit en laisser sortir le chiffre, l'échantillon ou la citation.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, fireEvent, screen } from '@testing-library/react';
import { NextRequest } from 'next/server';
import { createTranslator } from 'next-intl';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import en from '@/messages/en.json';
import fr from '@/messages/fr.json';
import { alternatesPubliques, origineSite } from '@/lib/alternates';
import { urlApiPublique } from '@/lib/api';
import { LANGUES_DE_L_INDICE, type ReponseDeLIndice } from '@/lib/indice/indice';
import { REPONSE, REPONSE_VIDE } from '@/lib/indice/__tests__/fixtures';
import type { TraducteurDeLIndice } from '@/lib/indice/presentation';
import type { ResultatDeLIndice } from '@/lib/queries/indice';
import { rendre } from '@/test/rendu';
import { withIntl } from '@/test/intl';

const etat = vi.hoisted(() => ({ resultat: null as unknown as ResultatDeLIndice, lieux: [] as (string | null)[] }));

vi.mock('next-intl/server', async () => {
  const { createTranslator: creer } = await import('next-intl');
  const dicos = { fr: (await import('@/messages/fr.json')).default, en: (await import('@/messages/en.json')).default };
  return {
    getTranslations: async (arg: string | { locale: 'fr' | 'en'; namespace: string }) => {
      const { locale, namespace } = typeof arg === 'string' ? { locale: 'fr' as const, namespace: arg } : arg;
      return creer({ locale, messages: dicos[locale], namespace: namespace as never });
    },
    getLocale: async () => 'fr',
  };
});
vi.mock('@/lib/queries/indice', () => ({
  lireIndice: async (lieu: string | null) => {
    etat.lieux.push(lieu);
    return etat.resultat;
  },
}));
vi.mock('@/components/shared/LienLocalise', () => ({
  LienLocalise: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={`/fr${href}`} className={className}>
      {children}
    </a>
  ),
}));
vi.mock('@/components/home/Navbar', () => ({ Navbar: () => <nav /> }));
vi.mock('@/components/home/NavbarSpacer', () => ({ NavbarSpacer: () => null }));
vi.mock('@/components/home/Footer', () => ({ Footer: () => <footer /> }));

const { PageDeLIndice } = await import('../PageDeLIndice');
const { PageDeLaMethode, COLONNES_DU_CSV } = await import('../PageDeLaMethode');
const { BlocIndiceDuLieu } = await import('../BlocIndiceDuLieu');
const { CiterCeChiffre } = await import('../CiterCeChiffre');
const { proxy } = await import('@/proxy');

const trouve = (reponse: ReponseDeLIndice): ResultatDeLIndice => ({ etat: 'trouve', reponse });
const tr = (namespace: string) => createTranslator({ locale: 'fr', messages: fr, namespace: namespace as never }) as unknown as TraducteurDeLIndice;
const doc = (element: React.ReactElement) => new DOMParser().parseFromString(renderToString(withIntl(element)), 'text/html');
const lisible = (s: string | null | undefined) => (s ?? '').replace(/\s/gu, ' ');
const jsonLd = (d: Document) => [...d.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent ?? '{}'));

/** Ce que la case sous le seuil laisserait voir : son chiffre (sous toutes ses formes) ou son échantillon. */
function sansCaseNonPubliee(texte: string) {
  expect(texte).not.toMatch(/987\s?654|988\s?k|987,654/u);
  expect(texte).not.toMatch(/\b7 annonces\b|\b7 listings\b/u);
  expect(texte).not.toMatch(/Maison ou villa, 4 chambres/u);
}

beforeEach(() => {
  etat.resultat = trouve(REPONSE);
  etat.lieux = [];
});

describe('AC1 — /fr/price-index rend les cases publiées de la dernière période, chacune avec son échantillon', () => {
  it('tableau et cartes : médiane, Q1–Q3, nombre d’annonces ; rien de la case sous le seuil', async () => {
    const d = doc(await PageDeLIndice({ locale: 'fr' }));
    const texte = lisible(d.body.textContent);
    expect(etat.lieux).toEqual([null]);
    expect(texte).toContain('550 000 F CFA');
    expect(texte).toContain('21 annonces');
    expect(texte).toContain('400 000 F CFA');
    expect(texte).toContain('64 annonces');
    expect(texte).toContain('125 000 F CFA');
    expect(texte).toContain('Vente · prix au m²');
    expect(texte).toContain('novembre 2026');
    // Chaque case rendue porte sa taille d'échantillon, à côté de sa médiane.
    for (const cellule of d.querySelectorAll('[data-case]')) expect(lisible(cellule.textContent)).toMatch(/\d+ annonces?$/u);
    sansCaseNonPubliee(texte);
    expect(d.querySelector(`a[href="${urlApiPublique('/public/market-index.csv')}"]`)).not.toBeNull();
  });

  it('rien de publié : le message de seuil, aucun chiffre ni période, pas de citation', async () => {
    etat.resultat = trouve(REPONSE_VIDE);
    const d = doc(await PageDeLIndice({ locale: 'fr' }));
    const main = lisible(d.querySelector('main')?.textContent);
    expect(main).toContain('Indice publié à partir de 10 annonces par case');
    expect(main.replace('10 annonces', '')).not.toMatch(/\d{3}|20\d\d/u);
    expect(d.querySelector('[data-citation]')).toBeNull();
  });

  it('une case sous le seuil servie SEULE par erreur : la page reste à l’état « rien de publiable »', async () => {
    etat.resultat = trouve({ ...REPONSE, data: REPONSE.data.filter((c) => c.sample_size < 10) });
    const d = doc(await PageDeLIndice({ locale: 'fr' }));
    sansCaseNonPubliee(lisible(d.body.textContent));
    expect(d.querySelector('[data-indice-vide]')).not.toBeNull();
  });

  it('en : les montants et la période suivent la locale', async () => {
    const d = doc(await PageDeLIndice({ locale: 'en' }));
    const texte = lisible(d.body.textContent);
    expect(texte).toContain('550,000 F CFA');
    expect(texte).toContain('November 2026');
    expect(texte).toContain('21 listings');
  });
});

describe('AC3 — le JSON-LD `Dataset` porte la licence et le lien du CSV', () => {
  it('licence CC BY 4.0, distribution CSV, couverture temporelle et spatiale', async () => {
    const d = doc(await PageDeLIndice({ locale: 'fr' }));
    const dataset = jsonLd(d).find((n) => n['@type'] === 'Dataset');
    expect(dataset).toBeDefined();
    expect(dataset.license).toBe('https://creativecommons.org/licenses/by/4.0/');
    expect(dataset.distribution).toEqual([{ '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: urlApiPublique('/public/market-index.csv') }]);
    expect(dataset.temporalCoverage).toBe('2026-06/2026-11');
    expect(dataset.spatialCoverage).toEqual([{ '@type': 'Place', name: 'Dakar, Sénégal' }]);
    expect(dataset.url).toBe(`${origineSite()}/fr/price-index`);
    expect(String(dataset.description).length).toBeGreaterThanOrEqual(50);
  });

  it('rien de publié : licence et CSV quand même, sans couverture temporelle inventée', async () => {
    etat.resultat = trouve(REPONSE_VIDE);
    const dataset = jsonLd(doc(await PageDeLIndice({ locale: 'fr' }))).find((n) => n['@type'] === 'Dataset');
    expect(dataset.license).toBe('https://creativecommons.org/licenses/by/4.0/');
    expect(dataset.distribution[0].contentUrl).toBe(urlApiPublique('/public/market-index.csv'));
    expect(dataset).not.toHaveProperty('temporalCoverage');
  });
});

describe('AC2 — le bloc de l’indice d’une page de lieu', () => {
  const bloc = (resultat: ResultatDeLIndice, extra: { contrat?: string; type?: string } = {}) =>
    doc(<BlocIndiceDuLieu resultat={resultat} t={tr('places')} ti={tr('priceIndex')} nom="Mermoz" locale="fr" {...extra} />);

  it('les cases publiées du lieu, leur échantillon, la citation ; rien de la case sous le seuil', () => {
    const d = bloc(trouve(REPONSE));
    const texte = lisible(d.body.textContent);
    expect(d.querySelector('[data-emplacement="indice"]')).not.toBeNull();
    expect(texte).toContain('550 000 F CFA');
    expect(texte).toContain('21 annonces');
    sansCaseNonPubliee(texte);
    // La citation affichée est celle du plus grand échantillon.
    expect(lisible(d.querySelector('[data-citation]')?.textContent)).toContain('pour un appartement à Dakar, 400 000 F CFA, sur 64 annonces');
  });

  it('sans case publiée : « Indice publié à partir de 10 annonces par case », et aucun chiffre', () => {
    for (const resultat of [trouve(REPONSE_VIDE), trouve({ ...REPONSE, data: REPONSE.data.filter((c) => c.sample_size < 10) }), { etat: 'introuvable' } as const]) {
      const d = bloc(resultat);
      const texte = lisible(d.querySelector('[data-emplacement="indice"]')?.textContent);
      expect(texte).toContain('Indice publié à partir de 10 annonces par case.');
      expect(texte).not.toMatch(/\d{3}/u);
      expect(d.querySelector('[data-citation]')).toBeNull();
    }
  });

  it('une déclinaison ne montre que son contrat et son type ; l’API en panne le dit sans chiffre', () => {
    const vente = lisible(bloc(trouve(REPONSE), { contrat: 'sale' }).body.textContent);
    expect(vente).toContain('125 000 F CFA');
    expect(vente).not.toContain('550 000');
    const venteVide = lisible(bloc(trouve(REPONSE_VIDE), { contrat: 'sale' }).body.textContent);
    expect(venteVide).toContain('Les prix à Mermoz');
    expect(venteVide).not.toContain('loyer');
    const panne = lisible(bloc({ etat: 'indisponible' }).body.textContent);
    expect(panne).toContain('L’indice n’a pas pu être chargé');
    expect(panne).not.toMatch(/\d{3}/u);
  });
});

describe('AC4 — « Copier la citation » copie exactement la phrase affichée', () => {
  it('le presse-papiers reçoit le texte du paragraphe, à l’octet près (case initiale qui n’est pas la première de la liste)', async () => {
    const t = tr('priceIndex');
    const { citationsDe } = await import('@/lib/indice/presentation');
    const { casesPubliees } = await import('@/lib/indice/indice');
    const citations = citationsDe(casesPubliees(REPONSE), t, 'fr');
    const ecrire = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: ecrire }, configurable: true });

    const { container } = rendre(
      <CiterCeChiffre citations={citations} initiale={citations[1]!.id} libelles={{ titre: 'Citer ce chiffre', choisir: 'Le chiffre à citer', copier: 'Copier la citation', copie: 'Citation copiée' }} />,
    );
    const affichee = container.querySelector('[data-citation]')!.textContent;
    expect(affichee).toBe(citations[1]!.phrase);
    expect(affichee).toContain('Licence CC BY 4.0.');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copier la citation' })));
    expect(ecrire).toHaveBeenCalledWith(affichee);
    expect(citations.map((c) => c.phrase).join(' ')).not.toMatch(/987|sur 7 annonces/u);
  });
});

describe('La méthode', () => {
  it('sept points, et les colonnes du CSV sont celles que rend l’API, dans son ordre', async () => {
    const d = doc(await PageDeLaMethode({ locale: 'fr' }));
    expect(d.querySelectorAll('main ol[data-points] > li')).toHaveLength(7);
    const controleur = readFileSync(
      join(process.cwd(), '../takussan-api/app/Http/Controllers/Public/PublicMarketIndexController.php'),
      'utf8',
    );
    const entete = /fputcsv\(\$flux, \[('period'[^\]]+)\]/u.exec(controleur)![1]!;
    expect([...entete.matchAll(/'([a-z_0-9]+)'/gu)].map((m) => m[1])).toEqual([...COLONNES_DU_CSV]);
    for (const col of COLONNES_DU_CSV) expect(d.querySelector('main')!.textContent).toContain(col);
  });
});

describe('/wo/price-index… répond 302 vers /fr ; hreflang fr, en et x-default', () => {
  const requete = (chemin: string) => new NextRequest(new URL(chemin, 'https://www.takussan.com'));

  it.each([
    ['/wo/price-index', '/fr/price-index'],
    ['/wo/price-index/method', '/fr/price-index/method'],
  ])('%s → %s, requête gardée', async (depart, arrivee) => {
    const r = await proxy(requete(`${depart}?utm_source=x`));
    expect(r.status).toBe(302);
    const cible = new URL(r.headers.get('location')!);
    expect(cible.pathname).toBe(arrivee);
    expect(cible.search).toBe('?utm_source=x');
  });

  it('ancrée sur le segment, et fr/en ne sont pas redirigées', async () => {
    expect((await proxy(requete('/wo/price-indexx'))).status).not.toBe(302);
    for (const langue of LANGUES_DE_L_INDICE) {
      const r = await proxy(requete(`/${langue}/price-index`));
      expect(r.headers.get('location'), langue).toBeNull();
    }
  });

  it('les alternates de la page ne nomment jamais wo', () => {
    const { languages } = alternatesPubliques('/price-index', 'en', LANGUES_DE_L_INDICE);
    expect(Object.keys(languages ?? {}).sort()).toEqual(['en', 'fr', 'x-default']);
    expect(JSON.stringify(languages)).not.toContain('/wo/');
    expect(en.priceIndex.cite.title).toBe('Cite this figure');
  });
});

describe('L’image de partage de l’indice', () => {
  it('la période quand une case est publiée, jamais un chiffre ; sans case publiée, aucune période', async () => {
    const { carteDeLIndice } = await import('@/lib/partage/image-de-l-indice');
    const carte = await carteDeLIndice('fr');
    expect(carte.principal).toBe('Indice des prix');
    expect(carte.lieu).toContain('novembre 2026');
    expect(JSON.stringify(carte)).not.toMatch(/\d{3}\s?\d{3}/u);
    etat.resultat = trouve(REPONSE_VIDE);
    expect(JSON.stringify(await carteDeLIndice('en'))).not.toMatch(/20\d\d/u);
  });
});
