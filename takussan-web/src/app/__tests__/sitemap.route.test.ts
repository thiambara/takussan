import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { origineSite } from '@/lib/alternates';
import type { BienDuSitemap } from '@/lib/queries/sitemap-catalogue';

/**
 * TCK-431 · AC1 — **`/sitemap.xml` porte l'URL d'un bien publié, en absolu, sur l'hôte configuré.**
 *
 * L'AC exige que le test vérifie *par le contenu* : « une réponse 200 portant un sitemap vide le
 * cocherait aussi ». C'est donc la SORTIE de la route qu'on inspecte, avec un catalogue simulé —
 * l'alternative (démarrer un `next start` et un Laravel) ne dirait rien de plus et ne tiendrait
 * pas dans une suite unitaire.
 *
 * `vi.resetModules()` à chaque cas : le module de route est importé dynamiquement APRÈS que le
 * double soit posé, faute de quoi il capturerait la vraie fonction.
 */
const catalogue = vi.hoisted(() => ({ listerBiensDuSitemap: vi.fn() }));

vi.mock('@/lib/queries/sitemap-catalogue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/queries/sitemap-catalogue')>()),
  listerBiensDuSitemap: catalogue.listerBiensDuSitemap,
  // TCK-3021 — les profils se lisent avec leur date (`listerProfilsDuSitemap`). Les cas existants
  // continuent de doubler `listerSlugsDeProfils` (des slugs nus) ; `profils.dates` porte la date
  // d'un slug quand un cas en veut une.
  listerProfilsDuSitemap: async (ressource: string) =>
    ((await profils.listerSlugsDeProfils(ressource)) as string[]).map((slug) => ({
      slug,
      updated_at: profils.dates.get(slug) ?? null,
    })),
}));

/**
 * TCK-436 — les deux annuaires de profils sont devenus des sources du sitemap.
 *
 * ⚠ Les doubler n'est PAS optionnel : sans double, la vraie fonction part chercher l'API, échoue
 * sous jsdom, et chaque cas de ce fichier voit alors DEUX pannes de plus. C'est exactement ce qui
 * est arrivé — le cas « l'échec est ÉCRIT et nomme la source » a compté 3 appels au lieu de 1 —
 * et c'est la démonstration, gratuite, que le `try` par source de `src/app/sitemap.ts` isole bien
 * les défaillances : les sept autres cas sont restés verts avec les deux sources en panne.
 */
const profils = vi.hoisted(() => ({ listerSlugsDeProfils: vi.fn(), dates: new Map<string, string>() }));

vi.mock('@/lib/queries/public-profiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/queries/public-profiles')>()),
  listerSlugsDeProfils: profils.listerSlugsDeProfils,
}));

/**
 * TCK-598 (V14) — les pages de ville et de quartier sont une source du sitemap. Doublée pour la
 * même raison que les profils : sans double, chaque cas verrait une panne de plus au journal.
 * Par défaut, aucun catalogue de villes : la source ne produit rien.
 */
const facettes = vi.hoisted(() => ({ villesAvecComptes: vi.fn(), quartiersDeLaVille: vi.fn() }));

vi.mock('@/lib/queries/facettes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/queries/facettes')>()),
  villesAvecComptes: facettes.villesAvecComptes,
  quartiersDeLaVille: facettes.quartiersDeLaVille,
}));

beforeEach(() => {
  facettes.villesAvecComptes.mockReset();
  facettes.villesAvecComptes.mockResolvedValue([]);
  facettes.quartiersDeLaVille.mockReset();
  facettes.quartiersDeLaVille.mockResolvedValue(new Map());
});

/**
 * TCK-3021 — `/sitemap.xml` est devenu un INDEX : « le sitemap » est la réunion de ses fichiers,
 * chacun lu une fois (`fichiersDuSitemap`). Les cas de TCK-431/436/598 portent sur cette réunion.
 */
async function jouerSitemap() {
  const { fichiersDuSitemap } = await import('@/lib/sources-du-sitemap');
  return (await fichiersDuSitemap()).flatMap((f) => f.entrees);
}

const BIEN: BienDuSitemap = {
  slug: 'villa-piscine-a-ngor-7Xk2Lm',
  updated_at: '2026-08-25T09:12:00+00:00',
};

describe('/sitemap.xml', () => {
  beforeEach(() => {
    vi.resetModules();
    catalogue.listerBiensDuSitemap.mockReset();
    profils.listerSlugsDeProfils.mockReset();
    profils.listerSlugsDeProfils.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('porte l’URL d’un bien publié, absolue, sur l’hôte configuré, dans les trois langues', async () => {
    catalogue.listerBiensDuSitemap.mockResolvedValue([BIEN]);

    const urls = (await jouerSitemap()).map((e) => e.url);

    expect(urls).toContain(`${origineSite()}/fr/properties/${BIEN.slug}`);
    expect(urls).toContain(`${origineSite()}/en/properties/${BIEN.slug}`);
    expect(urls).toContain(`${origineSite()}/wo/properties/${BIEN.slug}`);
  });

  it('porte aussi l’accueil et la liste, préfixés', async () => {
    catalogue.listerBiensDuSitemap.mockResolvedValue([]);

    const urls = (await jouerSitemap()).map((e) => e.url);

    expect(urls).toContain(`${origineSite()}/fr`);
    expect(urls).toContain(`${origineSite()}/en/properties`);
  });

  it('reporte `updated_at` en `lastModified`', async () => {
    catalogue.listerBiensDuSitemap.mockResolvedValue([BIEN]);

    const fiche = (await jouerSitemap()).find((e) =>
      e.url.endsWith(`/fr/properties/${BIEN.slug}`),
    );

    expect(fiche?.lastModified).toBe(BIEN.updated_at);
  });

  it('un bien sans `updated_at` n’émet PAS de <lastmod> vide', async () => {
    catalogue.listerBiensDuSitemap.mockResolvedValue([{ slug: 'sans-date', updated_at: null }]);

    const fiche = (await jouerSitemap()).find((e) => e.url.endsWith('/fr/properties/sans-date'))!;

    expect(Object.hasOwn(fiche, 'lastModified')).toBe(false);
  });

  it('aucune URL relative, aucune URL portant « undefined »', async () => {
    catalogue.listerBiensDuSitemap.mockResolvedValue([BIEN]);

    for (const entree of await jouerSitemap()) {
      expect(entree.url, entree.url).toMatch(/^https?:\/\//);
      expect(entree.url, entree.url).not.toContain('undefined');
    }
  });

  it('n’expose AUCUN écran personnel ni le POC de design', async () => {
    catalogue.listerBiensDuSitemap.mockResolvedValue([BIEN]);

    const urls = (await jouerSitemap()).map((e) => e.url);
    for (const interdit of ['/favorites', '/compare', '/bookings', '/playground']) {
      expect(urls.filter((u) => u.includes(interdit)), interdit).toEqual([]);
    }
  });

  describe('la source `catalogue` est indisponible — D-04 / TCK-288', () => {
    it('rend quand même les pages statiques plutôt que de casser le build du front', async () => {
      const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
      catalogue.listerBiensDuSitemap.mockRejectedValue(new Error('API injoignable'));

      const urls = (await jouerSitemap()).map((e) => e.url);

      expect(urls).toContain(`${origineSite()}/fr`);
      expect(urls).toContain(`${origineSite()}/fr/properties`);
      expect(urls.some((u) => u.includes('/properties/'))).toBe(false);
      journal.mockRestore();
    });

    it('l’échec est ÉCRIT et nomme la source', async () => {
      // La dégradation est admise ; le silence ne l'est pas. Sans cette ligne, un sitemap amputé
      // du catalogue entier serait indistinguable d'un catalogue vide.
      const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
      catalogue.listerBiensDuSitemap.mockRejectedValue(new Error('API injoignable'));

      await jouerSitemap();

      expect(journal).toHaveBeenCalledTimes(1);
      expect(String(journal.mock.calls[0]![0])).toContain('catalogue');
      journal.mockRestore();
    });

    it('une source en panne n’emporte pas les AUTRES — TCK-436', async () => {
      // Trois sources, un `try` chacune. Le jour où quelqu'un les regrouperait dans un seul
      // `try`, la panne de l'annuaire d'agents ferait disparaître le catalogue entier du
      // sitemap : *trois sources dans un seul `try` n'en font qu'une.*
      const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
      catalogue.listerBiensDuSitemap.mockResolvedValue([BIEN]);
      profils.listerSlugsDeProfils.mockImplementation(async (ressource: string) => {
        if (ressource === 'agents') throw new Error('index des agents injoignable');
        return ['sahel-homes'];
      });

      const urls = (await jouerSitemap()).map((e) => e.url);

      expect(urls).toContain(`${origineSite()}/fr/properties/${BIEN.slug}`);
      expect(urls).toContain(`${origineSite()}/fr/agencies/sahel-homes`);
      expect(urls.some((u) => u.includes('/agents/'))).toBe(false);
      // …et l'index `/agents` LUI-MÊME reste là : c'est une page statique, pas une fiche.
      expect(urls).toContain(`${origineSite()}/fr/agents`);

      expect(journal).toHaveBeenCalledTimes(1);
      expect(String(journal.mock.calls[0]![0])).toContain('agents');
      journal.mockRestore();
    });
  });
});

describe('TCK-436 · AC6 — les profils éligibles entrent au sitemap', () => {
  beforeEach(() => {
    vi.resetModules();
    catalogue.listerBiensDuSitemap.mockReset();
    catalogue.listerBiensDuSitemap.mockResolvedValue([]);
    profils.listerSlugsDeProfils.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('porte les DEUX index et les fiches des profils, dans les trois langues', async () => {
    profils.listerSlugsDeProfils.mockImplementation(async (ressource: string) =>
      ressource === 'agencies' ? ['sahel-homes'] : ['awa-diop'],
    );

    const urls = (await jouerSitemap()).map((e) => e.url);

    for (const langue of ['fr', 'en', 'wo']) {
      expect(urls).toContain(`${origineSite()}/${langue}/agencies`);
      expect(urls).toContain(`${origineSite()}/${langue}/agents`);
      expect(urls).toContain(`${origineSite()}/${langue}/agencies/sahel-homes`);
      expect(urls).toContain(`${origineSite()}/${langue}/agents/awa-diop`);
    }
  });

  it('n’ajoute AUCUNE fiche que la source ne rend pas — l’éligibilité est jugée côté API', async () => {
    // C'est la moitié « et aucune de celles qui ne le sont pas » de l'AC. Le sitemap ne juge rien :
    // il pagine `GET /public/{ressource}`, dont l'exclusion est éprouvée par
    // `PublicProfileIndexTest::test_ac2_*`. Réécrire la condition ici la ferait diverger.
    profils.listerSlugsDeProfils.mockResolvedValue([]);

    const urls = (await jouerSitemap()).map((e) => e.url);

    expect(urls.some((u) => /\/(agencies|agents)\/[^/]/.test(u))).toBe(false);
    // Les deux INDEX restent, eux : ils existent indépendamment de leur contenu.
    expect(urls).toContain(`${origineSite()}/fr/agencies`);
  });

  it('encode le slug — un `&` dans un `username` rendrait le XML entier invalide', async () => {
    profils.listerSlugsDeProfils.mockImplementation(async (ressource: string) =>
      ressource === 'agents' ? ['awa&diop'] : [],
    );

    const urls = (await jouerSitemap()).map((e) => e.url);

    expect(urls).toContain(`${origineSite()}/fr/agents/awa%26diop`);
    expect(urls.some((u) => u.includes('/agents/awa&diop'))).toBe(false);
  });

  /**
   * TCK-436 passe 2 — **le slug qui a tué le sitemap entier.**
   *
   * ⚠ Les valeurs d'origine étaient les `username` de quatre agents ÉLIGIBLES réels
   * (`owner.agency1` à `owner.agency4`). Elles ne cassent PLUS rien depuis le 2026-09-16 : le
   * prédicat les prenait à tort pour des fichiers (`.agency1`), et c'est ce qui rendait leur fiche
   * 404 — retour d'administration. Elles sont désormais au sitemap (test suivant), et le filet
   * reste éprouvé sur ce qui est réellement non localisable : une extension de fichier connue.
   *
   * *Une doublure qui ne produit que des entrées bien formées éprouve la mise en forme, pas la
   * robustesse.*
   */
  const SLUGS_QUI_CASSENT = ['fiche.pdf', 'logo.png', 'export.json', 'notes.txt'];

  it('un username à point (`owner.agency1`) ENTRE au sitemap — ce n’est pas un fichier', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
    profils.listerSlugsDeProfils.mockImplementation(async (ressource: string) =>
      ressource === 'agents' ? ['owner.agency1', 'amadou.diallo'] : [],
    );

    const urls = (await jouerSitemap()).map((e) => e.url);

    expect(urls).toContain(`${origineSite()}/fr/agents/owner.agency1`);
    expect(urls).toContain(`${origineSite()}/fr/agents/amadou.diallo`);
    expect(journal).not.toHaveBeenCalled();
    journal.mockRestore();
  });

  it('un slug non localisable n’emporte PLUS le sitemap entier', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
    catalogue.listerBiensDuSitemap.mockResolvedValue([BIEN]);
    profils.listerSlugsDeProfils.mockImplementation(async (ressource: string) =>
      ressource === 'agents' ? [...SLUGS_QUI_CASSENT, 'awa-diop'] : ['sahel-homes'],
    );

    const urls = (await jouerSitemap()).map((e) => e.url);

    // Le fichier existe encore — c'est la moitié qui manquait.
    expect(urls.length).toBeGreaterThan(0);
    // …et les DEUX autres sources sont intactes.
    expect(urls).toContain(`${origineSite()}/fr/properties/${BIEN.slug}`);
    expect(urls).toContain(`${origineSite()}/fr/agencies/sahel-homes`);
    expect(urls).toContain(`${origineSite()}/fr`);
    // …et l'agent au slug sain de la MÊME source est là, lui aussi : on écarte la page fautive,
    // pas la source.
    expect(urls).toContain(`${origineSite()}/fr/agents/awa-diop`);
    // Aucune des quatre URL fautives n'entre.
    for (const slug of SLUGS_QUI_CASSENT) {
      expect(urls.some((u) => u.includes(slug)), slug).toBe(false);
    }
    journal.mockRestore();
  });

  it('les pages écartées sont NOMMÉES dans le journal, jamais tues', async () => {
    // Un sitemap raccourci en silence est valide, plus court, et muet sur ce qu'il laisse dehors.
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
    catalogue.listerBiensDuSitemap.mockResolvedValue([]);
    profils.listerSlugsDeProfils.mockImplementation(async (ressource: string) =>
      ressource === 'agents' ? SLUGS_QUI_CASSENT : [],
    );

    await jouerSitemap();

    expect(journal).toHaveBeenCalledTimes(1);
    const message = String(journal.mock.calls[0]![0]);
    expect(message).toContain('agents');
    expect(message).toContain('écartée(s)');
    expect(message).toContain('4 page(s)');
    for (const slug of SLUGS_QUI_CASSENT) {
      expect(message, `« ${slug} » doit être nommé`).toContain(slug);
    }
  });

  it('au-delà du plafond de noms, le journal donne le COMPTE plutôt qu’une liste illisible', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
    catalogue.listerBiensDuSitemap.mockResolvedValue([]);
    profils.listerSlugsDeProfils.mockImplementation(async (ressource: string) =>
      ressource === 'agents'
        ? Array.from({ length: 25 }, (_, i) => `casse-${i}.pdf`)
        : [],
    );

    await jouerSitemap();

    const message = String(journal.mock.calls[0]![0]);
    expect(message).toContain('25 page(s)');
    expect(message).toContain('et 5 de plus');
    journal.mockRestore();
  });

  it('un slug fautif dans le CATALOGUE de biens n’emporte pas non plus le reste', async () => {
    // La correction est écrite sur la FORME (toute page non localisable, quelle que soit sa
    // source) et non sur le cas des profils : une fiche de bien dont le slug finit par une
    // extension connue subirait exactement le même sort, et le sitemap survit aussi.
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
    catalogue.listerBiensDuSitemap.mockResolvedValue([
      { slug: 'villa-dakar.png', updated_at: null },
      BIEN,
    ]);
    profils.listerSlugsDeProfils.mockResolvedValue([]);

    const urls = (await jouerSitemap()).map((e) => e.url);

    expect(urls).toContain(`${origineSite()}/fr/properties/${BIEN.slug}`);
    expect(urls.some((u) => u.includes('villa-dakar.png'))).toBe(false);
    expect(String(journal.mock.calls[0]![0])).toContain('catalogue');
    journal.mockRestore();
  });

  it('TCK-3021 — reporte l’`updated_at` du profil en `lastModified`, et n’en invente aucun', async () => {
    profils.dates.set('sahel-homes', '2026-11-01T08:00:00+00:00');
    profils.listerSlugsDeProfils.mockImplementation(async (ressource: string) =>
      ressource === 'agencies' ? ['sahel-homes', 'sans-date'] : [],
    );

    const entrees = await jouerSitemap();
    const datee = entrees.find((e) => e.url.endsWith('/fr/agencies/sahel-homes'))!;
    const sansDate = entrees.find((e) => e.url.endsWith('/fr/agencies/sans-date'))!;
    profils.dates.clear();

    expect(datee.lastModified).toBe('2026-11-01T08:00:00+00:00');
    expect(sansDate).toBeDefined();
    expect(Object.hasOwn(sansDate, 'lastModified')).toBe(false);
  });

  it('chaque entrée de profil déclare les trois `hreflang`', async () => {
    profils.listerSlugsDeProfils.mockImplementation(async (ressource: string) =>
      ressource === 'agents' ? ['awa-diop'] : [],
    );

    const fiche = (await jouerSitemap()).find((e) => e.url.endsWith('/en/agents/awa-diop'))!;

    expect(fiche.alternates?.languages).toMatchObject({
      fr: `${origineSite()}/fr/agents/awa-diop`,
      en: `${origineSite()}/en/agents/awa-diop`,
      wo: `${origineSite()}/wo/agents/awa-diop`,
    });
  });
});

/**
 * TCK-598 · AC11 — **les pages de ville et de quartier entrent au sitemap, et ce sont exactement
 * les canoniques.** Le seuil vit dans `quartiersDeLaVille` (éprouvé dans `facettes.test.ts`) : ce
 * qu'elle ne rend pas n'entre pas ici.
 */
describe('TCK-598 · AC11 — villes et quartiers au sitemap', () => {
  beforeEach(() => {
    vi.resetModules();
    catalogue.listerBiensDuSitemap.mockReset();
    catalogue.listerBiensDuSitemap.mockResolvedValue([]);
    profils.listerSlugsDeProfils.mockReset();
    profils.listerSlugsDeProfils.mockResolvedValue([]);
    facettes.villesAvecComptes.mockResolvedValue([
      { value: 'Dakar', count: 12 },
      { value: 'Thiès', count: 2 },
    ]);
    facettes.quartiersDeLaVille.mockImplementation(async (ville: string) =>
      ville === 'Dakar' ? new Map([['mermoz', 'Mermoz']]) : new Map([['nguinth', 'Nguinth']]),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('porte la page de chaque ville et le quartier indexable, `&` échappé, dans les trois langues', async () => {
    const urls = (await jouerSitemap()).map((e) => e.url);

    for (const langue of ['fr', 'en', 'wo']) {
      expect(urls).toContain(`${origineSite()}/${langue}/properties?city=Dakar`);
      expect(urls).toContain(`${origineSite()}/${langue}/properties?city=Dakar&amp;location=Mermoz`);
    }
    // P35.05 — Thiès (2 biens) est sous le seuil de la page de ville : ni elle, ni la page nue
    // qu'elle deviendrait n'y sont ajoutées.
    expect(urls.some((u) => u.includes('Thi%C3%A8s'))).toBe(false);
    expect(urls.filter((u) => u === `${origineSite()}/fr/properties`)).toHaveLength(1);
    // Aucun `&` nu : un seul suffit à rendre le fichier ENTIER invalide.
    expect(urls.filter((u) => /&(?!amp;)/.test(u))).toEqual([]);
  });

  it('P35.04 — deux graphies d’une même ville : une seule page, sous la graphie la plus fréquente', async () => {
    facettes.villesAvecComptes.mockResolvedValue([
      { value: 'Saly', count: 40 },
      { value: 'SALY', count: 2 },
    ]);
    facettes.quartiersDeLaVille.mockResolvedValue(new Map());

    const urls = (await jouerSitemap()).map((e) => e.url);

    expect(urls.filter((u) => /\/fr\/properties\?city=saly$/i.test(u))).toEqual([
      `${origineSite()}/fr/properties?city=Saly`,
    ]);
  });

  it('P35.05 — les paires contrat × ville à partir de 3 biens du contrat, sous leur canonique', async () => {
    facettes.villesAvecComptes.mockResolvedValue([
      { value: 'Dakar', count: 12, contracts: { sale: 9, rent: 3 } },
      { value: 'Saly', count: 4, contracts: { sale: 2, rent: 2 } },
    ]);

    const urls = (await jouerSitemap()).map((e) => e.url);

    expect(urls).toContain(`${origineSite()}/fr/properties?contract_type=sale&amp;city=Dakar`);
    expect(urls).toContain(`${origineSite()}/en/properties?contract_type=rent&amp;city=Dakar`);
    expect(urls).toContain(`${origineSite()}/fr/properties?city=Saly`);
    expect(urls.some((u) => u.includes('contract_type=') && u.includes('Saly'))).toBe(false);
  });

  it('une ville sous le seuil ne coûte aucun appel et n’a aucun quartier', async () => {
    const urls = (await jouerSitemap()).map((e) => e.url);

    expect(facettes.quartiersDeLaVille).toHaveBeenCalledTimes(1);
    expect(facettes.quartiersDeLaVille).toHaveBeenCalledWith('Dakar');
    expect(urls.some((u) => u.includes('Nguinth'))).toBe(false);
  });

  it('le XML que Next en tire est BIEN FORMÉ, et le moteur y lit l’URL canonique au caractère près', async () => {
    const { resolveSitemap } = await import('next/dist/build/webpack/loaders/metadata/resolve-route-data');
    const xml = resolveSitemap(await jouerSitemap());

    const document = new DOMParser().parseFromString(xml, 'application/xml');
    expect(document.getElementsByTagName('parsererror')).toHaveLength(0);
    const locs = [...document.getElementsByTagName('loc')].map((n) => n.textContent);
    expect(locs).toContain(`${origineSite()}/fr/properties?city=Dakar&location=Mermoz`);
    const hrefs = [...document.getElementsByTagName('xhtml:link')].map((n) => n.getAttribute('href'));
    expect(hrefs).toContain(`${origineSite()}/en/properties?city=Dakar&location=Mermoz`);
  });

  it('une panne du domaine des villes est écrite, et n’emporte pas les autres sources', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
    catalogue.listerBiensDuSitemap.mockResolvedValue([BIEN]);
    facettes.villesAvecComptes.mockRejectedValue(new Error('domaine des villes TRONQUÉ'));

    const urls = (await jouerSitemap()).map((e) => e.url);

    expect(urls).toContain(`${origineSite()}/fr/properties/${BIEN.slug}`);
    expect(urls.some((u) => u.includes('?city='))).toBe(false);
    expect(journal).toHaveBeenCalledTimes(1);
    expect(String(journal.mock.calls[0]![0])).toContain('quartiers-et-villes');
  });
});
