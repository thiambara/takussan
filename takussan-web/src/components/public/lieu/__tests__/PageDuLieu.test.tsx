/**
 * TCK-3028 (ADR-0141 § 1, § 2, § 5) — les pages de lieu, rendues comme par le serveur (`renderToString`) : chaque
 * forme de chemin, le 404 d'un segment inconnu, la fusion, le seuil d'indexation LU de l'API (AC2), le texte et
 * les annonces dans le HTML servi sans JavaScript (AC3), le texte français sous `/wo`, et aucun texte inventé.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { CompareProvider } from '@/context/CompareContext';
import { ToastProvider } from '@/components/ui/toast';
import { dakar, mermoz, TEXTE } from '@/lib/places/__tests__/fixtures';
import type { LieuDto } from '@/lib/places/lieux';
import { withIntl } from '@/test/intl';
import type { PropertyListItem } from '@/types/property';
import type { SearchResult } from '@/types/search';

const etat = vi.hoisted(() => ({
  lieux: new Map<string, LieuDto | 'panne'>(),
  biens: [] as PropertyListItem[],
  recherches: [] as string[],
}));

vi.mock('next-intl/server', async () => {
  const serveur = (await import('@/test/intl')).mockTraductionsServeur();
  return {
    ...serveur,
    // TCK-3028 (suite) — la carte d'un guide lit `getTranslations({ locale, namespace })` et `getFormatter`.
    getTranslations: async (arg?: string | { namespace: string }) => serveur.getTranslations(typeof arg === 'object' ? arg.namespace : arg),
    getFormatter: async ({ locale }: { locale: string }) => ({
      dateTime: (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, o).format(d),
    }),
  };
});
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/fr/places/dakar',
  useSearchParams: () => new URLSearchParams(''),
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: null, token: null, isLoading: false }) }));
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
vi.mock('@/lib/queries/places', () => ({
  lireLieu: async (ville: string, quartier: string | null) => {
    const lieu = etat.lieux.get(quartier ? `${ville}/${quartier}` : ville);
    if (lieu === undefined) return { etat: 'introuvable' };
    if (lieu === 'panne') return { etat: 'indisponible' };
    return { etat: 'trouve', lieu };
  },
}));
// TCK-3032 — l'indice du lieu : vide par défaut ; un test le remplit (`indice.reponse`) et relève le lieu demandé.
const indice = vi.hoisted(() => ({ lieux: [] as string[], reponse: null as unknown }));
vi.mock('@/lib/queries/indice', async () => {
  const { REPONSE_VIDE } = await import('@/lib/indice/__tests__/fixtures');
  return {
    lireIndice: async (lieu: string) => {
      indice.lieux.push(lieu);
      return { etat: 'trouve', reponse: indice.reponse ?? REPONSE_VIDE };
    },
  };
});
vi.mock('@/lib/queries/public-search', () => ({
  rechercherBiensPublics: async (requete: string) => {
    etat.recherches.push(requete);
    return {
      data: etat.biens,
      meta: { current_page: 1, last_page: 3, per_page: 24, total: etat.biens.length },
    } as unknown as SearchResult;
  },
}));

const PageVille = await import('@/app/[locale]/(public)/places/[city]/page');
const PageS1 = await import('@/app/[locale]/(public)/places/[city]/[s1]/page');
const PageS2 = await import('@/app/[locale]/(public)/places/[city]/[s1]/[s2]/page');
const PageS3 = await import('@/app/[locale]/(public)/places/[city]/[s1]/[s2]/[s3]/page');

type Params = { locale: string; city: string; s1?: string; s2?: string; s3?: string };
const props = (params: Params, recherche: Record<string, string> = {}) => ({
  params: Promise.resolve(params),
  searchParams: Promise.resolve(recherche),
});
const pageDe = (p: Params) => (p.s3 ? PageS3 : p.s2 ? PageS2 : p.s1 ? PageS1 : PageVille);

async function html(p: Params, recherche: Record<string, string> = {}): Promise<Document> {
  const element = await pageDe(p).default(props(p, recherche));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const sortie = renderToString(
    withIntl(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <CompareProvider>{element}</CompareProvider>
        </ToastProvider>
      </QueryClientProvider>,
    ),
  );
  return new DOMParser().parseFromString(sortie, 'text/html');
}

const metadonnees = (p: Params, recherche: Record<string, string> = {}) => pageDe(p).generateMetadata(props(p, recherche));

function bien(id: number): PropertyListItem {
  return {
    id,
    slug: `appartement-mermoz-${id}`,
    title: `Appartement à Mermoz ${id}`,
    price: 400000,
    currency: 'XOF',
    type: 'apartment',
    contract_type: 'rent',
    rent_period: 'monthly',
    bedrooms: 2,
    bathrooms: 1,
    area: 80,
    furnished: false,
    featured: false,
    main_photo_url: null,
    published_at: '2026-11-01T10:00:00Z',
    created_at: '2026-11-01T10:00:00Z',
    location: { quarter: 'Mermoz', city: 'Dakar', region: null, country: null, latitude: null, longitude: null },
    reference_number: `REF-${id}`,
    status: null,
    visibility: null,
  } as PropertyListItem;
}

beforeEach(() => {
  indice.lieux = [];
  indice.reponse = null;
  etat.lieux.clear();
  etat.lieux.set('dakar', dakar());
  etat.lieux.set('dakar/mermoz', mermoz());
  etat.biens = [bien(1), bien(2)];
  etat.recherches = [];
});

describe('TCK-3028 — chaque forme de chemin', () => {
  it.each([
    [{ city: 'dakar' }, 'Dakar'],
    [{ city: 'dakar', s1: 'rent' }, 'Locations à {place}'],
    [{ city: 'dakar', s1: 'rent', s2: 'apartment' }, 'Appartements à louer à {place}'],
    [{ city: 'dakar', s1: 'mermoz' }, 'Mermoz'],
    [{ city: 'dakar', s1: 'mermoz', s2: 'sale' }, 'Biens à vendre à {place}'],
    [{ city: 'dakar', s1: 'mermoz', s2: 'short-stay', s3: 'house' }, 'Maisons et villas en séjour court à {place}'],
  ])('%o se rend, avec son titre', async (chemin, titre) => {
    const doc = await html({ locale: 'fr', ...chemin });
    expect(doc.querySelector('h1')?.textContent).toBe(titre);
  });

  it.each([
    [{ city: 'dakar', s1: 'mermoz', s2: 'apartment' }],
    [{ city: 'dakar', s1: 'rent', s2: 'villa' }],
    [{ city: 'dakar', s1: 'rent', s2: 'apartment', s3: 'x' }],
    [{ city: 'dakar', s1: 'mermoz', s2: 'rent', s3: 'villa' }],
    [{ city: 'Dakar' }],
    [{ city: 'atlantis' }],
    [{ city: 'dakar', s1: 'inconnu' }],
  ])('404 sur %o (segment inconnu ou lieu que l’API ne connaît pas)', async (chemin) => {
    await expect(html({ locale: 'fr', ...chemin })).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(metadonnees({ locale: 'fr', ...chemin })).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('un quartier fusionné redirige vers sa cible (le proxy en fait un 301 ; ici, la navigation client)', async () => {
    etat.lieux.set('dakar/mermoz-ancien', mermoz({ canonical: { city: 'dakar', neighborhood: 'mermoz' } }));
    await expect(html({ locale: 'en', city: 'dakar', s1: 'mermoz-ancien', s2: 'rent' })).rejects.toThrow(
      'NEXT_REDIRECT /en/places/dakar/mermoz/rent',
    );
  });

  it('une panne de l’API : 200, page « indisponible », `noindex`', async () => {
    etat.lieux.set('dakar/mermoz', 'panne');
    const doc = await html({ locale: 'fr', city: 'dakar', s1: 'mermoz' });
    expect(doc.querySelector('h1')?.textContent).toBe('Ce lieu est momentanément indisponible');
    expect((await metadonnees({ locale: 'fr', city: 'dakar', s1: 'mermoz' })).robots).toEqual({ index: false, follow: true });
  });
});

describe('TCK-3028 · AC2 — le seuil d’indexation est celui de l’API', () => {
  const FACETTE = { locale: 'fr', city: 'dakar', s1: 'mermoz', s2: 'rent', s3: 'apartment' };

  it('4 annonces (facette absente de `indexable_facets`) : `noindex, follow`, canonique sur le chemin', async () => {
    etat.lieux.set('dakar/mermoz', mermoz({ indexable_facets: [] }));
    const m = await metadonnees(FACETTE);
    expect(m.robots).toEqual({ index: false, follow: true });
    expect(String(m.alternates?.canonical)).toMatch(/\/fr\/places\/dakar\/mermoz\/rent\/apartment$/);
  });

  it('5 annonces (facette présente) : indexable — aucun `robots`, canonique et trois `hreflang`', async () => {
    etat.lieux.set('dakar/mermoz', mermoz({ indexable_facets: [{ contract: 'rent', type: 'apartment', count: 5 }] }));
    const m = await metadonnees(FACETTE);
    expect(m.robots).toBeUndefined();
    expect(Object.keys(m.alternates?.languages ?? {}).sort()).toEqual(['en', 'fr', 'wo', 'x-default']);
  });

  it('la page du lieu suit `indexable` ; au-delà de la dernière page, `noindex` ; la page N est canonique d’elle-même', async () => {
    etat.lieux.set('dakar/mermoz', mermoz({ indexable: false }));
    expect((await metadonnees({ locale: 'fr', city: 'dakar', s1: 'mermoz' })).robots).toEqual({ index: false, follow: true });

    etat.lieux.set('dakar/mermoz', mermoz());
    expect((await metadonnees({ locale: 'fr', city: 'dakar', s1: 'mermoz' })).robots).toBeUndefined();
    const page2 = await metadonnees({ locale: 'fr', city: 'dakar', s1: 'mermoz' }, { page: '2', sort: 'price_asc' });
    expect(String(page2.alternates?.canonical)).toMatch(/\/fr\/places\/dakar\/mermoz\?page=2$/);
    expect(page2.robots).toBeUndefined();
    expect((await metadonnees({ locale: 'fr', city: 'dakar', s1: 'mermoz' }, { page: '9' })).robots).toEqual({ index: false, follow: true });
  });
});

describe('TCK-3028 · AC3 — le texte et les annonces sont dans le HTML servi', () => {
  it('texte relu, signature, annonces (liens de fiche), compteurs vers les facettes, emplacement de l’indice', async () => {
    const doc = await html({ locale: 'fr', city: 'dakar', s1: 'mermoz' });
    const texte = doc.querySelector('article[lang]')!;
    expect(texte.textContent).toContain(TEXTE.intro);
    expect(texte.textContent).toContain('Vivre à Mermoz');
    expect(texte.querySelector('strong')?.textContent).toBe('arborées');
    expect(texte.textContent).toContain('Awa Ndiaye');
    expect(doc.querySelector('a[href="/fr/properties/appartement-mermoz-1"]')).not.toBeNull();
    expect(doc.querySelector('a[href="/fr/properties/appartement-mermoz-2"]')).not.toBeNull();
    expect(doc.querySelector('a[href="/fr/places/dakar/mermoz/rent/apartment"]')).not.toBeNull();
    expect(doc.querySelector('a[href="/fr/places/dakar/mermoz?page=2"]')).not.toBeNull();
    // TCK-3032 — sans case publiée : le message de seuil, aucun chiffre.
    const indice = doc.querySelector('[data-emplacement="indice"]')!;
    expect(indice.textContent).toContain('Indice publié à partir de 10 annonces par case.');
    expect(indice.textContent).not.toMatch(/\d{3}/);
    // Aucun script n'est nécessaire au texte : « Lire la suite » est une case à cocher.
    expect(doc.querySelector('input#lire-la-suite[type="checkbox"]')).not.toBeNull();
  });

  it('la recherche des annonces : slugs du lieu, segment de contrat et type regroupé, sans emplacement sponsorisé', async () => {
    await html({ locale: 'fr', city: 'dakar', s1: 'mermoz', s2: 'rent', s3: 'apartment' });
    const r = new URLSearchParams(etat.recherches.at(-1));
    expect(r.get('place_city')).toBe('dakar');
    expect(r.get('place_neighborhood')).toBe('mermoz');
    expect(r.get('place_contract')).toBe('rent');
    expect(r.has('city') || r.has('location') || r.has('contract_type')).toBe(false);
    expect(r.get('type')).toBe('apartment,studio');
    expect(r.get('placements')).toBe('false');
  });

  it('les guides liés (ce lieu ou sa ville) sur la page du lieu, dans les langues des guides seulement', async () => {
    const { guidesDeLaLangue } = await import('@/lib/guides/contenu');
    const attendus = (await guidesDeLaLangue('fr')).filter((g) => g.related.places.includes('/places/dakar'));
    expect(attendus.length).toBeGreaterThan(0);

    const guides = (doc: Document) => [...doc.querySelectorAll('section[aria-labelledby="guides-lies"] li a')].map((a) => a.getAttribute('href'));
    const fr = guides(await html({ locale: 'fr', city: 'dakar', s1: 'mermoz' }));
    expect(fr.length).toBe(Math.min(4, attendus.length));
    for (const href of fr) expect(href).toMatch(/^\/fr\/guides\/[a-z0-9-]+$/);
    expect(guides(await html({ locale: 'en', city: 'dakar', s1: 'mermoz' }))[0]).toMatch(/^\/en\/guides\//);
    // Sous `/wo` (aucun guide wolof : `/wo/guides/…` redirige), et sur une page à facette : aucun bloc.
    expect(guides(await html({ locale: 'wo', city: 'dakar', s1: 'mermoz' }))).toEqual([]);
    expect(guides(await html({ locale: 'fr', city: 'dakar', s1: 'mermoz', s2: 'rent' }))).toEqual([]);
  });

  it('sous `/wo`, le texte est servi en français et le bloc le dit (`lang="fr"`)', async () => {
    const doc = await html({ locale: 'wo', city: 'dakar', s1: 'mermoz' });
    expect(doc.querySelector('article[lang]')?.getAttribute('lang')).toBe('fr');
  });

  it.each(['fr', 'en', 'wo'])('TCK-3132 (P256.06) — sous `/%s`, le chapô d’une page de contrat dit SA langue, pas le lien qui le suit', async (locale) => {
    const doc = await html({ locale, city: 'dakar', s1: 'mermoz', s2: 'rent' });
    const chapo = [...doc.querySelectorAll('[lang]')].find((n) => n.textContent === TEXTE.intro);
    expect(chapo?.getAttribute('lang')).toBe('fr');
    expect(chapo?.querySelector('a')).toBeNull();
  });

  it('sans texte publié : aucun bloc de texte, aucun texte de repli, aucun `reviewedBy` en JSON-LD', async () => {
    etat.lieux.set('dakar/mermoz', mermoz({ text: null }));
    const doc = await html({ locale: 'fr', city: 'dakar', s1: 'mermoz' });
    expect(doc.querySelector('article[lang]')).toBeNull();
    expect(doc.body.textContent).not.toContain(TEXTE.intro!);
    const jsonld = [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent ?? '');
    expect(jsonld.some((j) => j.includes('"Place"'))).toBe(true);
    expect(jsonld.some((j) => j.includes('reviewedBy'))).toBe(false);
    expect(jsonld.some((j) => j.includes('BreadcrumbList'))).toBe(true);
    expect(jsonld.some((j) => j.includes('ItemList'))).toBe(true);
  });

  it('sans annonce : le texte seul, aucune recherche lancée', async () => {
    etat.lieux.set('dakar/mermoz', mermoz({ counts: { ...mermoz().counts, total: 0 } }));
    const doc = await html({ locale: 'fr', city: 'dakar', s1: 'mermoz' });
    expect(etat.recherches).toEqual([]);
    expect(doc.querySelector('article[lang]')).not.toBeNull();
    expect(doc.querySelector('input#lire-la-suite')).toBeNull();
  });

  it('une ville : les quartiers indexables en tuiles vers leur page', async () => {
    const doc = await html({ locale: 'fr', city: 'dakar' });
    expect(doc.querySelector('a[href="/fr/places/dakar/mermoz"]')).not.toBeNull();
    expect(doc.querySelector('a[href="/fr/places/dakar/sacre-coeur"]')).not.toBeNull();
  });
});

describe('TCK-3032 — le bloc de l’indice branché sur la page de lieu', () => {
  it('demande l’indice du lieu par son chemin, et rend une case publiée dans l’emplacement', async () => {
    const { REPONSE } = await import('@/lib/indice/__tests__/fixtures');
    indice.reponse = REPONSE;
    const doc = await html({ locale: 'fr', city: 'dakar', s1: 'mermoz' });
    expect(indice.lieux).toEqual(['dakar/mermoz']);
    const bloc = doc.querySelector('[data-emplacement="indice"]')!;
    expect(bloc.textContent?.replace(/\s/gu, ' ')).toContain('550 000 F CFA');
    expect(bloc.textContent).not.toMatch(/987/u);
  });

  it('aucun indice sur une déclinaison de courte durée', async () => {
    const doc = await html({ locale: 'fr', city: 'dakar', s1: 'mermoz', s2: 'short-stay' });
    expect(doc.querySelector('[data-emplacement="indice"]')).toBeNull();
  });
});

describe('TCK-3028 (suite) — les agences actives du lieu', () => {
  const AGENCES = [
    { id: 7, slug: 'dakar-immo', name: 'Dakar Immo', logo_url: null, is_verified: true, listings_count: 3 },
    { id: 9, slug: 'saint-louis-habitat', name: 'Saint-Louis Habitat', logo_url: null, is_verified: false, listings_count: 1 },
  ];

  it('chaque agence mène à sa fiche, dans l’ordre de l’API ; l’écusson seulement pour une agence vérifiée', async () => {
    etat.lieux.set('dakar/mermoz', mermoz({ agencies: AGENCES }));
    const doc = await html({ locale: 'fr', city: 'dakar', s1: 'mermoz' });
    const section = doc.querySelector('section[aria-labelledby="agences"]')!;
    const liens = [...section.querySelectorAll('a')];
    expect(liens.map((a) => a.getAttribute('href'))).toEqual(['/fr/agencies/dakar-immo', '/fr/agencies/saint-louis-habitat']);
    expect(liens.map((a) => a.querySelectorAll('[aria-label="Agence vérifiée"]').length)).toEqual([1, 0]);
  });

  it('aucune agence : aucun bloc ; et jamais sur une déclinaison', async () => {
    expect((await html({ locale: 'fr', city: 'dakar', s1: 'mermoz' })).querySelector('#agences')).toBeNull();
    etat.lieux.set('dakar/mermoz', mermoz({ agencies: AGENCES }));
    expect((await html({ locale: 'fr', city: 'dakar', s1: 'mermoz', s2: 'rent' })).querySelector('#agences')).toBeNull();
  });
});

describe('TCK-3028 (suite) — la photo d’une tuile de quartier', () => {
  it('la photo posée (ADR-0109) quand elle existe ; sinon le motif de l’accueil, jamais une image inventée', async () => {
    const ville = dakar();
    const [premier, ...autres] = ville.neighborhoods!;
    etat.lieux.set('dakar', { ...ville, neighborhoods: [{ ...premier!, photo: 'http://localhost:8002/storage/1/almadies.webp' }, ...autres] });
    const doc = await html({ locale: 'fr', city: 'dakar' });
    const tuiles = [...doc.querySelectorAll('section[aria-labelledby="quartiers"] li')];
    expect(tuiles[0]!.querySelector('img')).not.toBeNull();
    expect(tuiles[0]!.querySelector('[data-testid="motif-de-tuile"]')).toBeNull();
    expect(tuiles.slice(1).every((li) => li.querySelector('img') === null && li.querySelector('[data-testid="motif-de-tuile"]') !== null)).toBe(true);
  });
});
