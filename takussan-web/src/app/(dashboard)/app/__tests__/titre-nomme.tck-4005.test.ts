// @vitest-environment jsdom
/**
 * TCK-4005 (P337.04) — l'onglet d'une fiche de `/app` nomme l'objet : deux fiches ouvertes, deux titres.
 *
 * Huit fiches sur neuf titraient « Fiche client », « Fiche bien »… pour toutes leurs lignes : ni les onglets, ni
 * l'historique ne les distinguaient, et Next n'annonçait rien de l'une à l'autre (il n'annonce qu'un titre qui change).
 *
 * Le nom sort de la lecture que la sonde du layout a déjà faite : `cache()` de React ne mémoïse que sous
 * `react-server`, il est donc remplacé ici par une mémoïsation par rendu (comme TCK-1384), et le compte des
 * lectures est éprouvé. Lecture refusée ou en échec → le titre fixe, sans aucun nom.
 */
import type { Metadata } from 'next';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import fr from '@/messages/fr.json';

const caches = vi.hoisted((): Array<() => void> => []);
const apiRequest = vi.fn();

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <A extends unknown[], R>(fn: (...args: A) => R) => {
    const memo = new Map<string, R>();
    caches.push(() => memo.clear());
    return (...args: A): R => {
      const cle = JSON.stringify(args);
      if (!memo.has(cle)) memo.set(cle, fn(...args));
      return memo.get(cle) as R;
    };
  },
}));
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiRequest: (...a: unknown[]) => apiRequest(...a),
}));
vi.mock('@/lib/session', () => ({ getToken: async () => 'jeton', getActiveProfileId: async () => null }));
vi.mock('@/app/actions/auth', () => ({
  getMeAction: async () => ({ id: 2, agency_id: 7, roles: ['agency_admin', 'customer'] }),
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async (espace: string) => (cle: string, valeurs?: Record<string, unknown>) => {
    const brut = [...espace.split('.'), cle].reduce<unknown>((n, k) => (n as Record<string, unknown>)?.[k], fr);
    return typeof brut === 'string'
      ? brut.replace(/\{(\w+)\}/g, (_, k: string) => String(valeurs?.[k] ?? `{${k}}`))
      : `${espace}.${cle}`;
  },
}));

import { ApiError } from '@/lib/api';

interface Fiche {
  readonly api: string;
  /** Le corps que le `show` sert, pour un nom donné. */
  readonly corps: (nom: string) => Record<string, unknown>;
  readonly noms: readonly [string, string];
  readonly fixe: string;
  /** Le corps d'une fiche qui n'a rien à nommer. */
  readonly muet: Record<string, unknown>;
}

const P = fr.dashboard.pages;
const bien = (title: string) => ({ property: { id: 1, title } });

const FICHES: Record<string, Fiche> = {
  customers: {
    api: 'customers',
    corps: (nom) => ({ first_name: nom.split(' ')[0], last_name: nom.split(' ')[1], phone: '+221770000622' }),
    noms: ['Awa Diop', 'Modou Fall'],
    fixe: P.customerDetail.metaTitle,
    muet: { first_name: '', last_name: '', phone: '+221770000622', email: 'awa@exemple.sn' },
  },
  owners: {
    api: 'owners',
    corps: (nom) => ({ owner_type: 'individual', company_name: null, contact: { full_name: nom } }),
    noms: ['Fatou Sow', 'Ibrahima Ba'],
    fixe: P.ownerDetail.metaTitle,
    muet: { owner_type: 'individual', company_name: null, contact: { full_name: null, email: 'bailleur@exemple.sn' } },
  },
  properties: {
    api: 'properties',
    corps: (title) => ({ title }),
    noms: ['Villa à Ngor', 'Studio au Plateau'],
    fixe: P.propertyDetail.metaTitle,
    muet: { title: ' ' },
  },
  visits: {
    api: 'property-visits',
    corps: (nom) => ({ ...bien(nom), visitor_name: 'Aliou Ndiaye' }),
    noms: ['Villa à Ngor', 'Studio au Plateau'],
    fixe: P.visitDetail.metaTitle,
    muet: { property: null, visitor_name: 'Aliou Ndiaye' },
  },
  bookings: {
    api: 'bookings',
    corps: (reference_number) => ({ reference_number, ...bien('Villa à Ngor') }),
    noms: ['RES-001', 'RES-002'],
    fixe: P.bookingDetail.metaTitle,
    muet: { reference_number: null },
  },
  documents: {
    api: 'documents',
    corps: (nom) => ({ name: 'CNI Aliou Ndiaye', context: { ...bien(nom), lease: null } }),
    noms: ['Villa à Ngor', 'Studio au Plateau'],
    fixe: P.documentDetail.metaTitle,
    muet: { name: 'CNI Aliou Ndiaye', context: null },
  },
  inventories: {
    api: 'inventories',
    corps: (nom) => ({ ...bien(nom), lease: { id: 4, reference_number: 'BAIL-4' } }),
    noms: ['Villa à Ngor', 'Studio au Plateau'],
    fixe: fr.dashboard.inventoryDetail.metaTitle,
    muet: { property: null, lease: null },
  },
  maintenance: {
    api: 'maintenance-requests',
    corps: (nom) => bien(nom),
    noms: ['Villa à Ngor', 'Studio au Plateau'],
    fixe: fr.dashboard.maintenanceDetail.metaTitle,
    muet: { property: null },
  },
};
const SEGMENTS = Object.keys(FICHES);

type GenerateMetadata = (props: { params: Promise<{ id: string }> }) => Promise<Metadata>;
const PAGES = import.meta.glob('../*/[[]id[]]/page.tsx') as unknown as Record<
  string,
  () => Promise<{ generateMetadata: GenerateMetadata }>
>;

async function titreDe(segment: string, id: number): Promise<string> {
  const { generateMetadata } = await PAGES[`../${segment}/[id]/page.tsx`]();
  return String((await generateMetadata({ params: Promise.resolve({ id: String(id) }) })).title);
}

/** Les lectures de la fiche elle-même, à part des capacités que la garde de rôle lit. */
const lecturesDe = (segment: string) =>
  apiRequest.mock.calls.map(([chemin]) => String(chemin)).filter((c) => c.startsWith(`/api/${FICHES[segment].api}`));

/** Les fiches 1 et 2 servent les deux noms du segment ; toute autre lecture rend une liste vide. */
function servir(segment: string, reponse: (id: number) => unknown) {
  apiRequest.mockImplementation(async (chemin: string) => {
    const m = new RegExp(`^/api/${FICHES[segment].api}/(\\d+)(\\?|$)`).exec(chemin);
    return m ? { data: reponse(Number(m[1])) } : { data: [] };
  });
}

beforeEach(() => {
  caches.forEach((vider) => vider());
  apiRequest.mockReset();
});

describe('TCK-4005 — le titre d’onglet nomme la fiche', () => {
  it.each(SEGMENTS)('%s : deux fiches, deux titres, une lecture par rendu', async (segment) => {
    const { corps, noms } = FICHES[segment];
    servir(segment, (id) => ({ id, ...corps(noms[id - 1]) }));

    const premier = await titreDe(segment, 1);
    expect(lecturesDe(segment)).toHaveLength(1);
    const second = await titreDe(segment, 2);

    expect(premier).toContain(noms[0]);
    expect(second).toContain(noms[1]);
    expect(premier).not.toBe(second);
    expect(lecturesDe(segment)).toHaveLength(2);
  });

  it.each(SEGMENTS)('%s : lecture refusée ou en échec → le titre fixe', async (segment) => {
    for (const [i, statut] of [403, 500].entries()) {
      apiRequest.mockRejectedValue(new ApiError(statut, { message: 'Awa Diop' }));
      expect(await titreDe(segment, 40 + i)).toBe(FICHES[segment].fixe);
    }
  });

  it.each(SEGMENTS)('%s : une fiche sans rien à nommer → le titre fixe', async (segment) => {
    servir(segment, (id) => ({ id, ...FICHES[segment].muet }));
    expect(await titreDe(segment, 1)).toBe(FICHES[segment].fixe);
  });

  it('une intervention : la lecture demande le bien, que son `show` ne sert pas sans `include`', async () => {
    servir('maintenance', (id) => ({ id, ...bien('Villa à Ngor') }));
    await titreDe('maintenance', 1);
    expect(lecturesDe('maintenance')).toEqual(['/api/maintenance-requests/1?include=property']);
  });

  it('un bailleur société : sa raison sociale, pas son contact', async () => {
    servir('owners', (id) => ({ id, owner_type: 'company', company_name: 'SCI Teranga', contact: { full_name: 'Fatou Sow' } }));
    const titre = await titreDe('owners', 1);
    expect(titre).toContain('SCI Teranga');
    expect(titre).not.toContain('Fatou');
  });

  it('un document ou un état des lieux sans titre de bien : la référence du bail', async () => {
    const lease = { id: 4, reference_number: 'BAIL-4' };
    servir('documents', (id) => ({ id, context: { property: null, lease } }));
    expect(await titreDe('documents', 1)).toContain('BAIL-4');
    servir('inventories', (id) => ({ id, property: null, lease }));
    expect(await titreDe('inventories', 1)).toContain('BAIL-4');
  });
});
