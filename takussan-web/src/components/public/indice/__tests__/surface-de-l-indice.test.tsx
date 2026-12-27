/**
 * TCK-3032 (ADR-0141 § 3) — la surface publique de l'indice : la page (AC1), le bloc des pages de lieu (AC2),
 * le JSON-LD `Dataset` (AC3), « Citer ce chiffre » (AC4), la méthode, la 302 du wolof et les `hreflang`.
 *
 * Les fixtures contiennent une case SOUS LE SEUIL aux valeurs reconnaissables (987 654 F, 7 annonces) que l'API
 * ne devrait jamais servir : aucune surface ne doit en laisser sortir le chiffre, l'échantillon ou la citation.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextRequest } from 'next/server';
import { createTranslator } from 'next-intl';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import en from '@/messages/en.json';
import fr from '@/messages/fr.json';
import { alternatesPubliques, origineSite } from '@/lib/alternates';
import { urlApiPublique } from '@/lib/api';
import { LANGUES_DE_L_INDICE, type ReponseDeLIndice } from '@/lib/indice/indice';
import { REPONSE, REPONSE_VIDE, SOUS_LE_SEUIL, caseDe } from '@/lib/indice/__tests__/fixtures';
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
    // Une case vide l'est faute d'annonces OU d'annonceurs (méthode v2, TCK-3218).
    expect(texte).toContain('case vide : moins de 10 annonces, ou trop peu d’annonceurs, non publiée');
    sansCaseNonPubliee(texte);
    expect(d.querySelector(`a[href="${urlApiPublique('/public/market-index.csv')}"]`)).not.toBeNull();
  });

  /** TCK-3224 (P266.06) — le dernier mois figé n'a rien publié : la page garde le mois servi, et le dit. */
  it('un dernier instantané sans chiffre se dit à la suite de la période ; sinon, aucune phrase', async () => {
    const avec = (dernier: string | null | undefined, period: string | null = '2026-07') => trouve({ ...REPONSE, meta: { ...REPONSE.meta, period, latest_snapshot_period: dernier } });
    etat.resultat = avec('2026-10');
    expect(lisible(doc(await PageDeLIndice({ locale: 'fr' })).querySelector('header')!.textContent)).toContain(
      'la fin du mois. Le dernier instantané (octobre 2026) n’a publié aucun chiffre : cette page garde le dernier mois publié (juillet 2026).',
    );
    expect(lisible(doc(await PageDeLIndice({ locale: 'en' })).querySelector('header')!.textContent)).toContain(
      'The latest snapshot (October 2026) published no figures: this page keeps the last published month (July 2026).',
    );
    // Dernier mois publié, ou API antérieure au champ : rien à dire.
    for (const dernier of ['2026-07', null, undefined]) {
      etat.resultat = avec(dernier);
      expect(lisible(doc(await PageDeLIndice({ locale: 'fr' })).body.textContent)).not.toContain('Le dernier instantané');
    }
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

/** Une seconde ville, dans ce fichier seulement (`REPONSE` est lue ailleurs) : Thiès, en location seulement. */
const THIES = { type: 'city' as const, id: 2, name: 'Thiès', slug: 'thies', city: null };
const PUBLIEE_THIES = caseDe({ place: THIES, bedrooms: 3, median: 210000, q1: 180000, q3: 260000, sample_size: 15 });
const DEUX_VILLES: ReponseDeLIndice = { ...REPONSE, data: [...REPONSE.data, PUBLIEE_THIES] };

describe('Les jauges des cases (maquette A) : point de la médiane et barre Q1–Q3, sur l’échelle du tableau', () => {
  const gauche = (el: Element | null | undefined) => Number.parseFloat((el as HTMLElement | null)?.style.left ?? 'NaN');
  const largeur = (el: Element | null | undefined) => Number.parseFloat((el as HTMLElement | null)?.style.width ?? 'NaN');

  it('positionnées par Q1, médiane et Q3 sur l’échelle de la ville × contrat (min Q1 − 8 %, max Q3 + 8 %)', async () => {
    const d = doc(await PageDeLIndice({ locale: 'fr' }));
    // Tableau Dakar × location : Q1 300 000 → Q3 650 000 ; marge 28 000 → échelle [272 000 ; 678 000].
    const pos = (v: number) => ((v - 272000) / 406000) * 100;
    const mermoz = d.querySelector('td [data-case$="-rent-apartment:2-monthly_rent"]')!;
    const jauge = mermoz.querySelector('[data-jauge]')!;
    expect(jauge.getAttribute('aria-hidden')).toBe('true');
    expect(gauche(jauge.querySelector('[data-jauge-mediane]'))).toBeCloseTo(pos(550000), 1);
    expect(gauche(jauge.querySelector('[data-jauge-fourchette]'))).toBeCloseTo(pos(480000), 1);
    expect(largeur(jauge.querySelector('[data-jauge-fourchette]'))).toBeCloseTo(pos(650000) - pos(480000), 1);
    const ville = d.querySelector('td [data-case^="city-1-rent-apartment:-"] [data-jauge]')!;
    expect(gauche(ville.querySelector('[data-jauge-fourchette]'))).toBeCloseTo(pos(300000), 1);
    expect(gauche(ville.querySelector('[data-jauge-mediane]'))).toBeCloseTo(pos(400000), 1);
    // Vente : son propre tableau, sa propre échelle (une seule case : Q1 et Q3 aux bords de la marge).
    const vente = d.querySelector('td [data-case$="-sale-land:--price_per_sqm"] [data-jauge-fourchette]');
    expect(gauche(vente)).toBeCloseTo((5600 / 81200) * 100, 1);
  });

  it('une jauge par case publiée, aucune pour une case non publiée ; la case sous le seuil ne déplace aucune jauge', async () => {
    const avec = doc(await PageDeLIndice({ locale: 'fr' }));
    expect(avec.querySelectorAll('[data-jauge]')).toHaveLength(avec.querySelectorAll('[data-case]').length);
    for (const cas of avec.querySelectorAll('[data-case]')) {
      const porteur = cas.closest('td') ?? cas.parentElement!;
      expect(porteur.querySelectorAll('[data-jauge]'), cas.getAttribute('data-case') ?? '').toHaveLength(1);
    }
    const jauges = (d: Document) => [...d.querySelectorAll('[data-jauge]')].map((j) => j.innerHTML).join('|');
    etat.resultat = trouve({ ...REPONSE, data: REPONSE.data.filter((c) => c !== SOUS_LE_SEUIL) });
    const sans = doc(await PageDeLIndice({ locale: 'fr' }));
    expect(jauges(avec)).toBe(jauges(sans));
  });

  it('la légende montre les mêmes marques que les cases', async () => {
    const d = doc(await PageDeLIndice({ locale: 'fr' }));
    const mediane = d.querySelector('[data-legende-mediane]')!;
    const fourchetteLegende = d.querySelector('[data-legende-fourchette]')!;
    const point = d.querySelector('[data-jauge-mediane]')!;
    const barre = d.querySelector('[data-jauge-fourchette]')!;
    for (const classe of ['rounded-full', 'bg-primary', 'border-card', 'size-3']) expect(point.classList.contains(classe) && mediane.classList.contains(classe), classe).toBe(true);
    for (const classe of ['rounded-full', 'bg-primary/30', 'h-2']) expect(barre.classList.contains(classe) && fourchetteLegende.classList.contains(classe), classe).toBe(true);
  });
});

describe('Le sélecteur de ville et la bascule Location / Vente', () => {
  it('le HTML servi porte les deux contrats et toutes les villes, sans état dans l’URL', async () => {
    etat.resultat = trouve(DEUX_VILLES);
    const html = renderToString(withIntl(await PageDeLIndice({ locale: 'fr' })));
    const d = new DOMParser().parseFromString(html, 'text/html');
    const texte = lisible(d.body.textContent);
    for (const attendu of ['550 000 F CFA', '125 000 F CFA', '210 000 F CFA']) expect(texte).toContain(attendu);
    expect(d.querySelectorAll('[data-panneau]')).toHaveLength(3);
    // Un seul panneau visible d'emblée : Dakar en location (la ville du plus grand échantillon).
    const visibles = [...d.querySelectorAll('[data-panneau]')].filter((p) => !p.closest('[hidden]'));
    expect(visibles.map((p) => p.getAttribute('data-panneau'))).toEqual(['dakar|rent']);
    expect(html).not.toMatch(/[?&](city|contract)=/u);
  });

  it('la bascule et le sélecteur changent le tableau visible, et « Citer ce chiffre » suit la sélection', async () => {
    etat.resultat = trouve(DEUX_VILLES);
    const utilisateur = userEvent.setup();
    const { container } = rendre(await PageDeLIndice({ locale: 'fr' }));
    const visible = () => [...container.querySelectorAll('[data-panneau]')].filter((p) => !p.closest('[hidden]')).map((p) => p.getAttribute('data-panneau'));
    const citation = () => lisible(container.querySelector('[data-citation]')!.textContent);

    expect(visible()).toEqual(['dakar|rent']);
    expect(citation()).toContain('pour un appartement à Dakar, 400 000 F CFA, sur 64 annonces');

    await utilisateur.click(screen.getByRole('tab', { name: 'Vente (prix au m²)' }));
    expect(visible()).toEqual(['dakar|sale']);
    expect(citation()).toContain('prix médian demandé au m² pour un terrain à Mermoz (Dakar), 125 000 F CFA');

    // Thiès n'a pas de vente : la sélection revient à la location.
    await utilisateur.click(screen.getByRole('combobox', { name: 'Ville' }));
    await utilisateur.click(await screen.findByRole('option', { name: 'Thiès' }));
    expect(visible()).toEqual(['thies|rent']);
    expect(screen.queryByRole('tab', { name: 'Vente (prix au m²)' })).toBeNull();
    expect(citation()).toContain('à Thiès, 210 000 F CFA, sur 15 annonces');
    // Le choix de la citation ne propose que les cases de la sélection : Thiès n'en a qu'une, pas de choix.
    const citer = container.querySelector<HTMLElement>('section[aria-labelledby="citer-ce-chiffre"]')!;
    expect(within(citer).queryByRole('combobox')).toBeNull();
    expect(lisible(citer.textContent)).not.toMatch(/Dakar|Mermoz/u);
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

  /** TCK-3222 (P266.04) — les limites que le calcul accepte (`IndiceDesPrix::annonces()`) se disent au lecteur, au lieu de « toutes ». */
  it('dit quelles annonces manquent au calcul : dépubliée, archivée, supprimée, modérée, republiée, agence suspendue', async () => {
    const attendus = {
      fr: 'Une annonce louée ou vendue pendant ces 90 jours compte encore. En revanche, une annonce qui, au moment du calcul, est dépubliée, archivée, supprimée, retirée par la modération, republiée depuis la fin du mois ou dont l’agence est suspendue ne compte pas',
      en: 'A listing rented or sold during those 90 days still counts. However, a listing that, when the index is computed, is unpublished, archived, deleted, removed by moderation, republished since the end of the month or held by a suspended agency does not count',
    };
    for (const locale of ['fr', 'en'] as const) {
      const texte = lisible(doc(await PageDeLaMethode({ locale })).querySelector('main')!.textContent);
      expect(texte).toContain(attendus[locale]);
      expect(texte).not.toMatch(/Toutes les annonces en ligne|Every listing online/u);
    }
  });

  /** TCK-3226 (P266.07) — le nombre d'annonces d'une case cachée se déduit de ses voisines : la page ne promet plus le contraire. */
  it('une case sous le seuil n’apparaît pas et n’a pas de prix ; rien n’est promis de son nombre d’annonces', async () => {
    const seuil = async (locale: 'fr' | 'en') => lisible(doc(await PageDeLaMethode({ locale })).querySelectorAll('ol[data-points] > li')[4]!.textContent);
    const [enFr, enEn] = [await seuil('fr'), await seuil('en')];
    expect(enFr).toContain('En dessous du seuil, elle n’apparaît pas, et aucun prix n’en est donné ; la ville publie la sienne si elle atteint le seuil.');
    expect(enEn).toContain('Below the threshold, it does not appear, and no price is given for it; the city publishes its own if it reaches the threshold.');
    expect(enFr).not.toContain('ni son nombre d’annonces');
    expect(enEn).not.toContain('nor its number of listings');
  });

  /** TCK-3228 (P266.08) — le type `apartment` réunit appartements et studios (`CompteursDuLieu`) : le tableau et la méthode le disent. */
  it('nomme les studios dans la colonne des appartements et dans la méthode', async () => {
    const attendus = {
      fr: ['Appartement ou studio, 2 chambres', 'Les appartements comprennent les studios.'],
      en: ['Apartment or studio, 2 bedrooms', 'Apartments include studios.'],
    };
    for (const locale of ['fr', 'en'] as const) {
      const entetes = [...doc(await PageDeLIndice({ locale })).querySelectorAll('th[scope="col"]')].map((th) => lisible(th.textContent));
      expect(entetes).toContain(attendus[locale][0]);
      expect(lisible(doc(await PageDeLaMethode({ locale })).querySelectorAll('ol[data-points] > li')[2]!.textContent)).toContain(attendus[locale][1]);
    }
  });

  /** TCK-3218 — la version annoncée est celle du calcul (`IndiceDesPrix`), et chaque version y a sa ligne. */
  it('annonce la version en vigueur dans l’API, ses trois annonceurs, et l’écart des contrats changés', async () => {
    const calcul = readFileSync(join(process.cwd(), '../takussan-api/app/Services/Market/IndiceDesPrix.php'), 'utf8');
    const version = Number(/METHOD_VERSION = (\d+);/u.exec(calcul)![1]);
    const attendus = {
      fr: [`Version de la méthode en vigueur : v${version}.`, 'au moins trois annonceurs différents', 'dont le contrat (location ou vente) ou la période de loyer a changé'],
      en: [`Method in force: v${version}.`, 'at least three different advertisers', 'whose contract (rent or sale) or rent period has changed'],
    };
    for (const locale of ['fr', 'en'] as const) {
      const d = doc(await PageDeLaMethode({ locale }));
      const texte = lisible(d.querySelector('main')!.textContent);
      for (const attendu of attendus[locale]) expect(texte).toContain(attendu);
      const versions = [...d.querySelectorAll('section[aria-labelledby="versions"] li > span:first-child')].map((v) => v.textContent);
      expect(versions).toEqual(Array.from({ length: version }, (_, i) => `v${version - i}`));
    }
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
