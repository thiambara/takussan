// @vitest-environment node
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { isFieldRelevant, type PropertyTypeValue } from '@/components/property-form/field-matrix';

import { LANGUES_DES_GUIDES } from '../langues';
import { GuideInvalide, RACINE_DES_GUIDES, lireLeGuide, lireLesGuides } from '../contenu';

/**
 * LA GARDE DES GUIDES — TCK-3029 (ADR-0141 § 5).
 *
 * Deux moitiés :
 *
 * 1. **Les guides du dépôt** (`content/guides/`), lus par le MÊME chargeur que les pages et le build
 *    (`lireLesGuides`) : chaque guide a ses deux langues, sa signature (`author`, `reviewedBy`), sa
 *    date, et ses liens internes mènent à des routes qui existent.
 * 2. **Les refus**, éprouvés sur des sources écrites ici : un guide sans `reviewedBy`, un composant
 *    hors liste, une expression, un `import`, une balise HTML, un lien vers une langue… chacun lève
 *    en NOMMANT le fichier. Sans cette moitié, un chargeur devenu permissif laisserait la première
 *    verte : les guides du dépôt sont, par construction, valides.
 */

// ── Les routes publiques, lues dans l'arborescence ────────────────────────────────────────────────

const RACINE_PUBLIQUE = join(process.cwd(), 'src/app/[locale]/(public)');

/** Chaque `page.tsx` de la surface publique, en motif : `/guides/[slug]` → `^/guides/[^/]+$`. */
function routesPubliques(dossier = RACINE_PUBLIQUE, acc: string[] = []): string[] {
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) {
      if (nom !== '__tests__' && nom !== 'playground') routesPubliques(chemin, acc);
    } else if (nom === 'page.tsx') {
      const segments = relative(RACINE_PUBLIQUE, dossier)
        .split('/')
        .filter((s) => s !== '' && !(s.startsWith('(') && s.endsWith(')')));
      acc.push(`/${segments.join('/')}`);
    }
  }
  return acc;
}

/**
 * ⚠ **Les pages de lieu (`/places/<ville>[/<quartier>]`) sont ADMISES PAR LEUR FORME**, que leur
 * dossier existe ou non : elles arrivent par TCK-3028, livré en parallèle de ce ticket, et leur
 * existence est une DONNÉE de l'API (un lieu indexable), pas un fichier — la garde ne peut pas la
 * juger sans réseau. La forme, elle, est jugée : deux segments au plus, en minuscules et tirets.
 */
const FORMES_ADMISES = [/^\/places\/[a-z0-9-]+(?:\/[a-z0-9-]+)?$/];

function routeExiste(chemin: string, routes: readonly string[]): boolean {
  const nu = chemin.split(/[?#]/)[0]!;
  if (FORMES_ADMISES.some((f) => f.test(nu))) return true;
  return routes.some((route) => {
    const motif = route === '/' ? '^/$' : `^${route.replace(/\[[^\]]+\]/g, '[^/]+')}$`;
    return new RegExp(motif).test(nu);
  });
}

describe('les guides du dépôt', async () => {
  const guides = await lireLesGuides();
  const routes = routesPubliques();

  it('il y en a au moins un — sinon tout ce qui suit est vert sur zéro guide', () => {
    expect(guides.size).toBeGreaterThan(0);
    expect(routes).toContain('/guides/[slug]');
  });

  it('chaque guide existe dans les deux langues, signé et daté', () => {
    for (const [slug, versions] of guides) {
      for (const langue of LANGUES_DES_GUIDES) {
        const g = versions[langue];
        expect(g, `${slug} (${langue})`).toBeDefined();
        expect(g.author.length, g.fichier).toBeGreaterThan(0);
        expect(g.reviewedBy.length, g.fichier).toBeGreaterThan(0);
        expect(g.updated, g.fichier).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(g.sommaire.length, g.fichier).toBeGreaterThan(0);
      }
    }
  });

  it('aucun dossier de langue hors de fr et en (le wolof est en pause)', () => {
    expect(readdirSync(RACINE_DES_GUIDES).sort()).toEqual([...LANGUES_DES_GUIDES].sort());
  });

  it('chaque lien interne mène à une route qui existe', () => {
    const casses: string[] = [];
    for (const versions of guides.values()) {
      for (const g of Object.values(versions)) {
        for (const lien of [...g.liens, ...g.related.places, ...g.related.guides.map((s) => `/guides/${s}`)]) {
          if (!routeExiste(lien, routes)) casses.push(`${g.fichier} → ${lien}`);
        }
      }
    }
    expect(casses).toEqual([]);
  });

  it('la vérification des routes refuse bien une route absente', () => {
    expect(routeExiste('/properties', routes)).toBe(true);
    expect(routeExiste('/guides/un-guide', routes)).toBe(true);
    expect(routeExiste('/places/dakar/point-e', routes)).toBe(true);
    expect(routeExiste('/places/dakar/point-e/rent/apartment/x', routes)).toBe(false);
    expect(routeExiste('/n-existe-pas', routes)).toBe(false);
  });
});

// ── Ce que les guides disent du produit ───────────────────────────────────────────────────────────

/**
 * TCK-3462 (P280.01, P280.05 à P280.07) — « une promesse sur le produit ne dit que ce que le code
 * fait » (TCK-3030). Les phrases que le code démentait, et celles que le porteur a retenues à leur place.
 * Relevés à l'appui : `SendOwnerStatements`, `Agency::awaitsFirstVerification`, `LandlordSignatory`,
 * `PaymentGatewayService::availableProviders`.
 */
const PROMESSES: readonly (readonly [string, 'fr' | 'en', string, string])[] = [
  ['gestion-locative', 'fr', 'un avis vous prévient si un loyer a été encaissé le mois précédent', 'vous est envoyé le premier de chaque mois'],
  ['gestion-locative', 'en', 'a notice tells you if rent was collected the month before', 'is sent to you on the first of each month'],
  ['gestion-locative', 'fr', 'par le locataire et par vous, ou par l’agence en votre nom, au titre du mandat', 'se signe par les deux parties'],
  ['gestion-locative', 'en', 'by the tenant and by you, or by the agency on your behalf under the mandate', 'signed by both parties'],
  ['gestion-locative', 'fr', 'sont réglés par l’agence', 'sont réglés sur votre fiche'],
  ['gestion-locative', 'en', 'are set by the agency', 'are set on your record'],
  ['gestion-locative', 'fr', 'si votre agence l’a activé', 'peut payer en ligne par Wave'],
  ['gestion-locative', 'en', 'if your agency has enabled it', 'can pay online with Wave'],
  ['verifier-une-agence', 'fr', 'une agence peut ne pas avoir encore été vérifiée, ou avoir perdu la mention', 'et une agence peut perdre la mention'],
  ['verifier-une-agence', 'en', 'an agency may not have been verified yet, or may have lost the label', 'and an agency can lose the label'],
  ['verifier-une-agence', 'fr', 'sur ses annonces, une icône « Agence vérifiée »', 'Sur sa fiche publique et sur ses annonces'],
  ['verifier-une-agence', 'en', 'on its listings, a “Verified agency” icon', 'On its public page and its listings'],
  // TCK-3464 (P280.02) — les contacts sur place sont servis sans vérification, et pas toujours saisis par l'annonceur.
  ['verifier-une-agence', 'fr', 'celui d’un contact sur place (gardien, voisin) ne passe pas par cette vérification', 'vérifié par SMS'],
  ['verifier-une-agence', 'en', 'the number of an on-site contact (caretaker, neighbour) does not go through this check', 'verified by text message'],
  ['arnaques-immobilieres', 'fr', 'les numéros de contacts sur place ne passent pas par cette vérification', 'que l’annonceur saisit lui-même'],
  ['arnaques-immobilieres', 'en', 'numbers of on-site contacts do not go through this check', 'which the advertiser enters'],
];

describe('ce que les guides disent du produit', async () => {
  const guides = await lireLesGuides();
  const source = (langue: string, slug: string) => readFileSync(join(RACINE_DES_GUIDES, langue, `${slug}.mdx`), 'utf8');

  it.each(PROMESSES)('%s (%s) : « %s »', (slug, langue, vraie, fausse) => {
    expect(source(langue, slug)).toContain(vraie);
    expect(source(langue, slug)).not.toContain(fausse);
  });

  it('un lien filtré par titre foncier vise un type de bien qui en porte un', () => {
    const liens = [...guides.values()].flatMap((v) => Object.values(v)).flatMap((g) => g.liens.map((l) => [g.fichier, l] as const));
    const filtres = liens.filter(([, l]) => l.includes('title_type='));
    expect(filtres.length).toBeGreaterThan(0);
    for (const [fichier, lien] of filtres) {
      const type = new URLSearchParams(lien.split('?')[1]).get('type');
      expect(type, `${fichier} → ${lien}`).not.toBeNull();
      expect(isFieldRelevant('title_type', { type: type as PropertyTypeValue, contract: 'sale' }), `${fichier} → ${lien}`).toBe(true);
    }
  });

  it('un séjour ne renvoie pas à l’indice des prix, qui ne porte que des loyers au mois', () => {
    for (const g of Object.values(guides.get('location-meublee-et-courte-duree')!)) {
      expect(g.liens, g.fichier).not.toContain('/price-index');
    }
  });

  it('« louer à Dakar » mène aux locations de Dakar, sans les ventes', () => {
    for (const g of Object.values(guides.get('louer-a-dakar')!)) {
      expect(g.liens, g.fichier).toContain('/places/dakar/rent');
      expect(g.liens, g.fichier).not.toContain('/places/dakar');
    }
  });
});

// ── Les refus ─────────────────────────────────────────────────────────────────────────────────

const EN_TETE = `---
title: "Titre"
description: "Description"
slug: essai
theme: louer
author: "Rédaction Takussan"
reviewedBy: "Une Personne"
updated: 2026-12-01
related:
  places: []
  guides: []
---
`;
const CORPS = '\n## Partie\n\nTexte.\n';
const FICHIER = 'content/guides/fr/essai.mdx';

async function refus(source: string): Promise<string> {
  const erreur = await lireLeGuide(source, FICHIER, 'fr').then(
    () => null,
    (e: unknown) => e,
  );
  expect(erreur, 'le guide aurait dû être refusé').toBeInstanceOf(GuideInvalide);
  const message = (erreur as Error).message;
  expect(message.startsWith(`${FICHIER} : `), message).toBe(true);
  return message;
}

describe('les refus nomment le fichier', () => {
  it('un guide valide passe — le témoin des refus qui suivent', async () => {
    const g = await lireLeGuide(`${EN_TETE}${CORPS}\n<Essentiel>\n\n- a\n\n</Essentiel>\n`, FICHIER, 'fr');
    expect(g.reviewedBy).toBe('Une Personne');
    expect(g.sommaire).toEqual([{ ancre: 'partie-1', titre: 'Partie' }]);
  });

  it('AC3 — sans `reviewedBy`, le guide ne se construit pas', async () => {
    const message = await refus(`${EN_TETE.replace('reviewedBy: "Une Personne"\n', '')}${CORPS}`);
    expect(message).toContain('reviewedBy');
  });

  it.each([
    ['reviewedBy vide', EN_TETE.replace('"Une Personne"', '""'), 'reviewedBy'],
    ['sans auteur', EN_TETE.replace('author: "Rédaction Takussan"\n', ''), 'author'],
    ['sans date', EN_TETE.replace('updated: 2026-12-01\n', ''), 'updated'],
    ['date mal formée', EN_TETE.replace('2026-12-01', '1er décembre'), 'updated'],
  ])('%s', async (_, enTete, cle) => {
    expect(await refus(`${enTete}${CORPS}`)).toContain(cle);
  });

  it.each([
    ['un composant hors liste', '<Inconnu />', 'Inconnu'],
    ['une balise HTML (minuscule)', '<iframe src="https://exemple.org" />', 'iframe'],
    ['un script', '<script>alert(1)</script>', 'script'],
    ['une expression de flux', '{1 + 1}', 'expression'],
    ['une expression dans le texte', 'Total : {globalThis.process}.', 'expression'],
    ['un export', 'export const x = 1', 'export'],
    ['un import', "import fs from 'node:fs'", 'import'],
    ['un attribut calculé', '<AVerifier titre={1}>\n\n- a\n\n</AVerifier>', 'attribut'],
    ['un attribut étalé', '<AVerifier {...{ a: 1 }}>\n\n- a\n\n</AVerifier>', 'attribut'],
    ['une image', '![x](https://exemple.org/x.png)', 'image'],
    ['un lien vers une langue', '[x](/fr/properties)', 'langue'],
    ['un lien vers la console', '[x](/app/leases)', 'page publique'],
    ['un lien http non sûr', '[x](http://exemple.org)', 'lien'],
    ['un titre de premier niveau', '# Titre', 'premier niveau'],
  ])('refuse %s', async (_, ajout, attendu) => {
    expect(await refus(`${EN_TETE}${CORPS}\n${ajout}\n`)).toContain(attendu);
  });

  it('refuse un guide sans sa seconde langue, en nommant le fichier présent', async () => {
    const racine = mkdtempSync(join(tmpdir(), 'guides-'));
    mkdirSync(join(racine, 'fr'));
    mkdirSync(join(racine, 'en'));
    writeFileSync(join(racine, 'fr', 'essai.mdx'), `${EN_TETE}${CORPS}`);
    await expect(lireLesGuides(racine)).rejects.toThrow(/^content\/guides\/fr\/essai\.mdx : la version « en » manque/);
  });

  it('refuse deux langues à des dates ou des relecteurs différents', async () => {
    const racine = mkdtempSync(join(tmpdir(), 'guides-'));
    mkdirSync(join(racine, 'fr'));
    mkdirSync(join(racine, 'en'));
    writeFileSync(join(racine, 'fr', 'essai.mdx'), `${EN_TETE}${CORPS}`);
    writeFileSync(join(racine, 'en', 'essai.mdx'), `${EN_TETE.replace('2026-12-01', '2026-11-30')}${CORPS}`);
    await expect(lireLesGuides(racine)).rejects.toThrow(/^content\/guides\/en\/essai\.mdx : « updated »/);
  });

  // TCK-3466 (P280.03) — la date de relecture est facultative, et une phrase neuve ne passe pas sous une signature antérieure.
  const relu = (date: string) => EN_TETE.replace('updated: 2026-12-01\n', `updated: 2026-12-01\nreviewedOn: ${date}\n`);

  it('sans `reviewedOn`, le guide se construit et ne se dit pas relu', async () => {
    expect((await lireLeGuide(`${EN_TETE}${CORPS}`, FICHIER, 'fr')).reviewedOn).toBeNull();
    expect((await lireLeGuide(`${EN_TETE.replace('updated', 'reviewedOn:\nupdated')}${CORPS}`, FICHIER, 'fr')).reviewedOn).toBeNull();
  });

  it('`reviewedOn` le jour du texte ou après passe ; avant, ou mal formé, il est refusé', async () => {
    expect((await lireLeGuide(`${relu('2026-12-01')}${CORPS}`, FICHIER, 'fr')).reviewedOn).toBe('2026-12-01');
    expect((await lireLeGuide(`${relu('2027-01-10')}${CORPS}`, FICHIER, 'fr')).reviewedOn).toBe('2027-01-10');
    expect(await refus(`${relu('2026-11-30')}${CORPS}`)).toContain('postérieur à « reviewedOn »');
    expect(await refus(`${relu('hier')}${CORPS}`)).toContain('reviewedOn');
  });

  it('refuse une relecture datée dans une seule langue', async () => {
    const racine = mkdtempSync(join(tmpdir(), 'guides-'));
    mkdirSync(join(racine, 'fr'));
    mkdirSync(join(racine, 'en'));
    writeFileSync(join(racine, 'fr', 'essai.mdx'), `${relu('2026-12-02')}${CORPS}`);
    writeFileSync(join(racine, 'en', 'essai.mdx'), `${EN_TETE}${CORPS}`);
    await expect(lireLesGuides(racine)).rejects.toThrow(/^content\/guides\/en\/essai\.mdx : « reviewedOn »/);
  });

  it('refuse un fichier dont le nom n’est pas son slug', async () => {
    const racine = mkdtempSync(join(tmpdir(), 'guides-'));
    mkdirSync(join(racine, 'fr'));
    mkdirSync(join(racine, 'en'));
    writeFileSync(join(racine, 'fr', 'autre-nom.mdx'), `${EN_TETE}${CORPS}`);
    await expect(lireLesGuides(racine)).rejects.toThrow(/^content\/guides\/fr\/autre-nom\.mdx : le fichier doit s’appeler « essai\.mdx »/);
  });

  it('un dossier de langue absent lève au lieu de rendre « aucun guide »', async () => {
    const racine = mkdtempSync(join(tmpdir(), 'guides-'));
    mkdirSync(join(racine, 'fr'));
    await expect(lireLesGuides(racine)).rejects.toThrow(/^content\/guides\/en\/ : dossier illisible/);
  });

  it('les vrais guides du dépôt ne portent aucun marqueur « à relire »', () => {
    for (const langue of LANGUES_DES_GUIDES) {
      for (const nom of readdirSync(join(RACINE_DES_GUIDES, langue))) {
        const source = readFileSync(join(RACINE_DES_GUIDES, langue, nom), 'utf8');
        expect(source, nom).not.toMatch(/à relire|TODO|to be reviewed/i);
      }
    }
  });
});
