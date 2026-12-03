import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import fr from '@/messages/fr.json';
import en from '@/messages/en.json';
import wo from '@/messages/wo.json';
import { PLATFORM_ABILITIES, type PlatformAbilities, type PlatformAbility } from '@/lib/platform-abilities';
import { MOTIFS_DE_ROUTE } from '@/test/routes-publiques';
import RedirectionDeSysteme from '@/app/(super-admin)/super-admin/system/page';
import RedirectionDeLIa from '@/app/(super-admin)/super-admin/ai/page'; // TCK-3078

import {
  FAMILLES_DE_CONSOLE,
  GESTE_SUPER_ADMIN,
  REDIRECTIONS_DE_CONSOLE,
  autorisationDepuis,
  consolePour,
  ecartsDuRecensement,
  gesteDeLaRoute,
  pagesDeLInventaire,
  routeDeConsole,
  type EntreeDeConsole,
} from '../inventaire-console';

/** Les routes que `app/(super-admin)/super-admin/` sert, lues sur le disque. */
const ROUTES_DE_LA_CONSOLE = MOTIFS_DE_ROUTE.filter((m) => m === '/super-admin' || m.startsWith('/super-admin/'));

/** Le jugement d'un niveau, comme `usePlatformAbilities().can` le rend. */
function peutPour(gestes: PlatformAbilities) {
  const porte = new Set(gestes.abilities);
  return autorisationDepuis((geste?: PlatformAbility) => (geste === undefined ? gestes.level === 'super_admin' : porte.has(geste)));
}

describe('TCK-3035 — garde de recensement de la console (ADR-0142 « Application »)', () => {
  it('lit bien les pages du disque (la garde ne juge pas une liste vide)', () => {
    expect(ROUTES_DE_LA_CONSOLE.length).toBeGreaterThan(40);
    expect(ROUTES_DE_LA_CONSOLE).toContain('/super-admin/agencies/[id]');
  });

  it('toute page est rangée une fois, toute route de l’inventaire a sa page, chaque entrée et chaque onglet a un geste', () => {
    expect(ecartsDuRecensement(ROUTES_DE_LA_CONSOLE)).toEqual([]);
  });

  // La garde de la garde : chaque écart qu'elle doit voir, provoqué sur une copie de la liste.
  it('rougit sur une page non rangée, en nommant sa route', () => {
    expect(ecartsDuRecensement([...ROUTES_DE_LA_CONSOLE, '/super-admin/exemple'])).toEqual([
      expect.stringContaining('/super-admin/exemple'),
    ]);
  });

  it('rougit sur une route de l’inventaire qu’aucune page ne sert', () => {
    const sansAgences = ROUTES_DE_LA_CONSOLE.filter((r) => r !== '/super-admin/agencies/[id]');
    expect(ecartsDuRecensement(sansAgences)).toEqual([expect.stringContaining('/super-admin/agencies/[id]')]);
  });

  it('rougit sur une entrée ou un onglet sans geste — vérifié à l’exécution, pas seulement par le type', () => {
    const entree = FAMILLES_DE_CONSOLE[1]!.entrees[0]! as { geste: unknown };
    const onglet = FAMILLES_DE_CONSOLE[5]!.entrees[0]!.onglets![1]! as { geste: unknown };
    const [gesteEntree, gesteOnglet] = [entree.geste, onglet.geste];
    try {
      entree.geste = undefined;
      onglet.geste = 'platform.inexistant';
      const ecarts = ecartsDuRecensement(ROUTES_DE_LA_CONSOLE);
      expect(ecarts).toContainEqual(expect.stringContaining('entrée sans geste valide : agences'));
      expect(ecarts).toContainEqual(expect.stringContaining('onglet sans geste valide : /super-admin/system/jobs'));
    } finally {
      entree.geste = gesteEntree;
      onglet.geste = gesteOnglet;
    }
  });

  it('chaque page de redirection ne rend qu’une redirection, requête conservée', async () => {
    const pagesDeRedirection: Record<string, (p: { searchParams: Promise<Record<string, string | string[]>> }) => Promise<unknown>> = {
      '/super-admin/system': RedirectionDeSysteme,
      '/super-admin/ai': RedirectionDeLIa, // TCK-3078
    };
    expect(Object.keys(pagesDeRedirection).sort()).toEqual(REDIRECTIONS_DE_CONSOLE.map((r) => r.motif).sort());

    for (const { motif, vers } of REDIRECTIONS_DE_CONSOLE) {
      const rendu = pagesDeRedirection[motif]!({ searchParams: Promise.resolve({ x: '1', y: ['a', 'b'] }) });
      // `redirect()` lève NEXT_REDIRECT : une page qui RENDRAIT quelque chose résoudrait au lieu de lever.
      await expect(rendu).rejects.toMatchObject({ digest: expect.stringContaining(`;${vers}?x=1&y=a&y=b;`) });
      await expect(pagesDeRedirection[motif]!({ searchParams: Promise.resolve({}) })).rejects.toMatchObject({
        digest: expect.stringContaining(`;${vers};`),
      });
    }
  });

  it('chaque libellé de famille et d’entrée existe en fr, en et wo', () => {
    const cles = [
      ...FAMILLES_DE_CONSOLE.map((f) => `familles.${f.cleLibelle}`),
      ...FAMILLES_DE_CONSOLE.flatMap((f) =>
        f.entrees.flatMap((e) => [`items.${e.cleLibelle}`, ...(e.onglets ?? []).map((o) => `items.${o.cleLibelle}`)]),
      ),
    ];
    for (const [langue, messages] of Object.entries({ fr, en, wo })) {
      const racine = (messages as unknown as { nav: { superAdmin: Record<string, Record<string, unknown> | undefined> } }).nav.superAdmin;
      for (const cle of cles) {
        const [groupe, nom] = cle.split('.') as [string, string];
        expect(typeof racine[groupe]?.[nom], `${langue} : nav.superAdmin.${cle}`).toBe('string');
      }
    }
  });
});

describe('TCK-3035 — lecture de l’inventaire', () => {
  it('résout une route par son motif, le segment statique l’emportant sur [id]', () => {
    expect(routeDeConsole('/super-admin/radar/advertisers')?.entree.id).toBe('annonceurs');
    expect(routeDeConsole('/super-admin/radar/targets/revisions')?.motif).toBe('/super-admin/radar/targets/revisions');
    expect(routeDeConsole('/super-admin/radar/targets/12')?.motif).toBe('/super-admin/radar/targets/[id]');
    expect(routeDeConsole('/super-admin/radar/42')?.entree.id).toBe('radar-annonces');
    expect(routeDeConsole('/super-admin/tags/proposals')?.onglet?.href).toBe('/super-admin/tags/proposals');
    expect(routeDeConsole('/super-admin/agencies/7?onglet=equipe')?.entree.id).toBe('agences');
    expect(routeDeConsole('/super-admin')?.entree.id).toBe('accueil');
    expect(routeDeConsole('/super-admin/inconnue')).toBeNull();
    expect(routeDeConsole('/super-admin/system')).toBeNull();
  });

  it('rend le geste d’une route, page de publication du Radar comprise', () => {
    expect(gesteDeLaRoute('/super-admin/radar/advertisers/7')).toBe('platform.radar.operate');
    expect(gesteDeLaRoute('/super-admin/radar/advertisers/7/publish')).toBe('platform.radar.publish');
    expect(gesteDeLaRoute('/super-admin/system/jobs')).toBe(GESTE_SUPER_ADMIN);
    expect(gesteDeLaRoute('/super-admin/system/scheduler')).toBe('platform.health.view');
    // TCK-3039 — « Déclenchées » au geste du journal, « Règles » au super_admin.
    expect(gesteDeLaRoute('/super-admin/alerts')).toBe('platform.health.view');
    expect(gesteDeLaRoute('/super-admin/alerts/rules')).toBe(GESTE_SUPER_ADMIN);
  });

  it('la sentinelle se juge par `can()` sans argument, jamais comme un geste porté', () => {
    const support = peutPour({ level: 'support', abilities: [...PLATFORM_ABILITIES] });
    expect(support(GESTE_SUPER_ADMIN)).toBe(false);
    expect(peutPour({ level: 'super_admin', abilities: [] })(GESTE_SUPER_ADMIN)).toBe(true);
  });

  it('une famille sans entrée ouverte disparaît ; un niveau sans geste ne voit rien', () => {
    expect(consolePour(() => false)).toEqual([]);
    const lecture = consolePour(peutPour({ level: 'viewer', abilities: ['platform.console.access', 'platform.health.view'] }));
    expect(lecture.map((f) => f.id)).toEqual(['accueil', 'plateforme']);
  });

  it('toute page rendue pour un niveau porte un geste que ce niveau a', () => {
    const viewer = peutPour({
      level: 'viewer',
      abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
    });
    const entrees: EntreeDeConsole[] = consolePour(viewer).flatMap((f) => [...f.entrees]);
    for (const entree of entrees) {
      expect(viewer(entree.geste), entree.id).toBe(true);
      for (const onglet of entree.onglets ?? []) expect(viewer(onglet.geste), onglet.href).toBe(true);
    }
  });

  it('chaque page de l’inventaire sauf la publication du Radar hérite du geste de son entrée ou de son onglet', () => {
    const differentes = pagesDeLInventaire().filter((p) => p.geste !== (p.onglet ?? p.entree).geste).map((p) => p.motif);
    expect(differentes).toEqual(['/super-admin/radar/advertisers/[id]/publish']);
  });
});

/* ───────────── TCK-3037 — toute page serveur appelle la garde de page, avant toute lecture ───────────── */

const DOSSIER_DE_LA_CONSOLE = join(process.cwd(), 'src', 'app', '(super-admin)', 'super-admin');

/** Le source du `page.tsx` qui sert `motif` (`/super-admin/agencies/[id]`). */
function sourceDeLaPage(motif: string): string {
  const reste = motif.replace(/^\/super-admin\/?/, '');
  return readFileSync(join(DOSSIER_DE_LA_CONSOLE, ...(reste ? reste.split('/') : []), 'page.tsx'), 'utf8');
}

const estCliente = (source: string) => /^\s*['"]use client['"]/.test(source);

/**
 * `true` quand la PREMIÈRE instruction de la page par défaut est la garde, avec SON motif, et que son résultat est
 * rendu tel quel : `const reservee = await garderPageDeConsole('<motif>'); if (reservee) return reservee;`. Rien ne
 * peut donc lire avant elle (ADR-0142 § 2 : « avant toute lecture »).
 */
function pageServeurGardee(source: string, motif: string): boolean {
  const echappe = motif.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const forme = new RegExp(
    `export default async function \\w*\\([^)]*\\)[^{]*\\{\\s*(?:\\/\\/[^\\n]*\\n\\s*)*` +
      `const (\\w+) = await garderPageDeConsole\\('${echappe}'\\);\\s*if \\(\\1\\) return \\1;`,
  );
  return forme.test(source);
}

describe('TCK-3037 — recensement : chaque page serveur de la console appelle la garde de page', () => {
  const redirections = new Set(REDIRECTIONS_DE_CONSOLE.map((r) => r.motif));
  const serveur = ROUTES_DE_LA_CONSOLE.filter((m) => !redirections.has(m) && !estCliente(sourceDeLaPage(m)));

  it('lit bien des pages serveur (la garde ne juge pas une liste vide)', () => {
    expect(serveur.length).toBeGreaterThanOrEqual(20);
  });

  it('chaque page serveur appelle garderPageDeConsole avec son motif, en première instruction', () => {
    expect(serveur.filter((m) => !pageServeurGardee(sourceDeLaPage(m), m))).toEqual([]);
  });

  // La garde de la garde.
  it('rougit sur une page qui lit avant la garde, qui l’oublie, ou qui passe le motif d’une autre', () => {
    const gardee = `export default async function Page() {\n  // motif\n  const reservee = await garderPageDeConsole('/super-admin/tags');\n  if (reservee) return reservee;\n  const x = await lire();\n}`;
    expect(pageServeurGardee(gardee, '/super-admin/tags')).toBe(true);
    expect(pageServeurGardee(gardee, '/super-admin/plans')).toBe(false);
    const lueAvant = `export default async function Page() {\n  const x = await lire();\n  const reservee = await garderPageDeConsole('/super-admin/tags');\n  if (reservee) return reservee;\n}`;
    expect(pageServeurGardee(lueAvant, '/super-admin/tags')).toBe(false);
    expect(pageServeurGardee('export default async function Page() {\n  return null;\n}', '/super-admin/tags')).toBe(false);
    const ignoree = `export default async function Page() {\n  const reservee = await garderPageDeConsole('/super-admin/tags');\n  void reservee;\n}`;
    expect(pageServeurGardee(ignoree, '/super-admin/tags')).toBe(false);
  });
});
