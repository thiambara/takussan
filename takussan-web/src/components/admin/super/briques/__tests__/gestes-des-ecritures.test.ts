import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { GESTE_SUPER_ADMIN, gesteDeLaRoute } from '@/lib/navigation/inventaire-console';

/**
 * TCK-3037 (ADR-0142 § 2) — garde de recensement : tout fichier de la console qui ÉCRIT (une mutation, ou un appel
 * `POST|PATCH|PUT|DELETE`) juge le geste de son action par la brique (`usePeutAgir`, `useAutorisation`, `<Geste>`),
 * ou figure ci-dessous parce que SEULE une page réservée au `super_admin` le monte — la garde de page ferme alors
 * l'écran entier à tout autre niveau, et le bouton n'a personne à tromper.
 *
 * Cliquet : la liste ne grossit pas (`PLAFOND`). Un composant neuf qui écrit passe par la brique. Une exception
 * périmée (le fichier juge désormais son geste, n'écrit plus, ou n'est plus monté par sa page) rougit, pour être retirée.
 */

/** Exception → la page qui la monte. Jugé : cette page n'est ouverte qu'au `super_admin`. */
const MONTES_PAR_UNE_PAGE_DU_SUPER_ADMIN: Readonly<Record<string, string>> = {
  'src/components/admin/super/ai/AiChainDialog.tsx': '/super-admin/ai',
  'src/components/admin/super/ai/AiModelsPanel.tsx': '/super-admin/ai',
  'src/components/admin/super/ai/AiProvidersPanel.tsx': '/super-admin/ai',
  'src/components/admin/super/ai/AiRolesPanel.tsx': '/super-admin/ai',
  'src/components/admin/super/ai/AiUsagesPanel.tsx': '/super-admin/ai',
  'src/components/admin/super/FileDePropositions.tsx': '/super-admin/tags/proposals',
  'src/components/admin/super/PhotosDeQuartiers.tsx': '/super-admin/geo',
  'src/components/admin/super/TextesDuLieu.tsx': '/super-admin/geo',
  'src/components/boost/admin/AdminAgencySpotlights.tsx': '/super-admin/boosts/agences',
  'src/components/boost/admin/AdminBoostCatalogue.tsx': '/super-admin/boosts/catalogue',
  'src/components/boost/admin/AdminBoosts.tsx': '/super-admin/boosts',
  'src/components/boost/admin/AdminCreditWalletDetail.tsx': '/super-admin/credits/[agencyId]',
  'src/components/boost/admin/api.ts': '/super-admin/boosts',
};

/** Le cliquet : ce nombre ne monte pas. Il descend quand une exception passe par la brique. */
const PLAFOND = 13; // TCK-3039 — `alerts.tsx` retiré : la page « Alertes » juge ses gestes.
// TCK-3089 — `PrivacyRequestsConsole.tsx` et `CreatePrivacyRequestForm.tsx` retirés (22 → 20) : leurs gestes passent par `<Geste>` et `usePeutAgir(GESTE_SUPER_ADMIN)`.
// TCK-3088 — `super-admins/page.tsx` et `InviteSuperAdminModal.tsx` retirés : la page des opérateurs (`operateurs/`) juge ses gestes (`useAutorisation`, `usePeutAgir`).
// TCK-3074 — `maintenance.tsx` retiré (20 → 19) : ses gestes passent par `RecapitulatifDuGeste` et `usePeutAgir(GESTE_SUPER_ADMIN)`.
// TCK-3058 — `notification-templates.tsx` retiré (19 → 18) : « Enregistrer », la bascule et « Revenir au texte par défaut » passent par `<Geste geste={GESTE_SUPER_ADMIN}>`.
// TCK-3075 — `platform-settings.tsx` et `feature-flags.tsx` retirés (18 → 16) : leurs gestes passent par `RecapitulatifDuGeste` et `usePeutAgir(GESTE_SUPER_ADMIN)`.
// TCK-3053 — `SuperAdminPropertiesTable.tsx` retiré (16 → 15) : le catalogue des biens (`biens/`) juge ses gestes par `<Geste>`.
// TCK-3076 — `integrations.tsx` retiré (15 → 14) : tester et remplacer passent par `usePeutAgir(GESTE_SUPER_ADMIN)` et `RecapitulatifDuGeste`.
// TCK-3055 — `announcements.tsx` retiré (14 → 13) : « Nouvelle annonce », Modifier, Dupliquer, Arrêter, Relancer et le composeur passent par `<Geste geste={GESTE_SUPER_ADMIN}>` ; publier et programmer par `RecapitulatifDuGeste`.
// TCK-3077 — `CrossTenantAuditTable.tsx` remplacé par `journal/JournalDAudit.tsx`, qui juge l'export par `<Geste>`.
// TCK-3042 — `payments.tsx` retiré : le rejeu d'une notification (`paiements/NotificationsDesFournisseurs.tsx`) passe par `<Geste>`.
// TCK-3072 — `failed-jobs.tsx` retiré : ses gestes passent par `RecapitulatifDuGeste` et le geste du `super_admin` (`usePeutAgir`).
// TCK-3085 — `kyc-queue.tsx` retiré : la file KYC juge ses trois gestes (`verify`, `reject`, `remind`) par `<Geste>`.

const RACINE = process.cwd();
const PERIMETRE = [
  'src/components/admin/super',
  'src/components/super-admin',
  'src/components/boost/admin',
  'src/app/(super-admin)',
];

const ECRIT = /\buse(?:Api)?Mutation\b|method:\s*'(?:POST|PATCH|PUT|DELETE)'/;
const JUGE_SON_GESTE = /from '@\/components\/admin\/super\/briques(?:\/Geste)?'|from '\.\.?\/Geste'/;

function fichiersDe(dossier: string): string[] {
  const absolu = join(RACINE, dossier);
  if (!existsSync(absolu)) return [];
  return readdirSync(absolu).flatMap((nom) => {
    const chemin = join(absolu, nom);
    if (statSync(chemin).isDirectory()) return nom === '__tests__' ? [] : fichiersDe(join(dossier, nom));
    return /\.tsx?$/.test(nom) && !/\.test\.tsx?$/.test(nom) ? [join(dossier, nom)] : [];
  });
}

/** Les fichiers du périmètre qui écrivent, et s'ils jugent leur geste. */
function ecritures(sources: ReadonlyMap<string, string>): { fichier: string; juge: boolean }[] {
  return [...sources]
    .filter(([fichier, source]) => PERIMETRE.some((d) => fichier.startsWith(`${d}/`)) && ECRIT.test(source))
    .map(([fichier, source]) => ({ fichier, juge: JUGE_SON_GESTE.test(source) }));
}

/** Le verdict de la garde, sur des sources données (la garde de la garde l'éprouve sur des sources fabriquées). */
function ecarts(sources: ReadonlyMap<string, string>, exceptions: Readonly<Record<string, string>>): string[] {
  const trouves = ecritures(sources);
  const parFichier = new Map(trouves.map((e) => [e.fichier, e.juge]));
  const sortie: string[] = [];
  for (const { fichier, juge } of trouves) {
    if (!juge && !(fichier in exceptions)) {
      sortie.push(`${fichier} écrit sans juger son geste : usePeutAgir / <Geste> (briques de la console)`);
    }
  }
  for (const fichier of Object.keys(exceptions)) {
    if (!parFichier.has(fichier)) sortie.push(`${fichier} : exception périmée (n'écrit plus, ou n'existe plus)`);
    else if (parFichier.get(fichier)) sortie.push(`${fichier} : exception périmée (juge désormais son geste)`);
  }
  return sortie;
}

// ── Le graphe d'import, pour vérifier qu'une exception est bien montée par la page qu'elle nomme ──────────────────
const TOUTES_LES_SOURCES = new Map(fichiersDe('src').map((f) => [f, readFileSync(join(RACINE, f), 'utf8')]));

function resoudre(depuis: string, specifieur: string): string | null {
  let base: string;
  if (specifieur.startsWith('@/')) base = join('src', specifieur.slice(2));
  else if (specifieur.startsWith('.')) base = relative(RACINE, resolve(RACINE, dirname(depuis), specifieur));
  else return null;
  for (const c of [`${base}.tsx`, `${base}.ts`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (TOUTES_LES_SOURCES.has(c)) return c;
  }
  return null;
}

function importsDe(fichier: string): string[] {
  const source = TOUTES_LES_SOURCES.get(fichier) ?? '';
  return [...source.matchAll(/(?:from |import\()'([^']+)'/g)].flatMap((m) => resoudre(fichier, m[1]) ?? []);
}

function monte(page: string, cible: string): boolean {
  const vus = new Set<string>();
  const pile = [page];
  while (pile.length > 0) {
    const f = pile.pop() as string;
    if (f === cible) return true;
    if (vus.has(f)) continue;
    vus.add(f);
    pile.push(...importsDe(f));
  }
  return false;
}

function fichierDeLaPage(route: string): string {
  return `src/app/(super-admin)${route}/page.tsx`;
}

/** Les gestes que porte au moins le `support` (donc pas réservés au `super_admin`), lus dans la matrice PHP. */
function gestesHorsSuperAdmin(): Set<string> {
  const php = readFileSync(join(RACINE, '../takussan-api/app/Models/Enums/PlatformAbility.php'), 'utf8');
  const cas = new Map([...php.matchAll(/case (\w+) = '([^']+)';/g)].map((m) => [m[1], m[2]]));
  const support = /\$support = \[([^\]]*)\]/.exec(php)?.[1] ?? '';
  const viewer = /\$viewer = \[([^\]]*)\]/.exec(php)?.[1] ?? '';
  return new Set([...`${viewer},${support}`.matchAll(/self::(\w+)/g)].flatMap((m) => cas.get(m[1]) ?? []));
}

describe('TCK-3037 — toute écriture de la console juge son geste', () => {
  const sources = new Map([...TOUTES_LES_SOURCES].filter(([f]) => PERIMETRE.some((d) => f.startsWith(`${d}/`))));

  it('lit bien le périmètre (la garde ne juge pas une liste vide)', () => {
    const trouves = ecritures(sources);
    expect(trouves.length).toBeGreaterThan(45);
    expect(trouves.filter((e) => e.juge).length).toBeGreaterThan(20);
  });

  it('aucun fichier n’écrit sans juger son geste, hors exceptions — et aucune exception n’est périmée', () => {
    expect(ecarts(sources, MONTES_PAR_UNE_PAGE_DU_SUPER_ADMIN)).toEqual([]);
  });

  it('le cliquet : la liste des exceptions ne grossit pas', () => {
    expect(Object.keys(MONTES_PAR_UNE_PAGE_DU_SUPER_ADMIN).length).toBeLessThanOrEqual(PLAFOND);
  });

  it('chaque exception est montée par sa page, et cette page n’est ouverte qu’au super_admin', () => {
    const horsSuperAdmin = gestesHorsSuperAdmin();
    expect(horsSuperAdmin.has('platform.radar.operate')).toBe(true);
    const fautes = Object.entries(MONTES_PAR_UNE_PAGE_DU_SUPER_ADMIN).flatMap(([fichier, route]) => {
      const geste = gesteDeLaRoute(route.replace('[agencyId]', '1'));
      const page = fichierDeLaPage(route);
      const f: string[] = [];
      if (geste === null) f.push(`${route} : hors de l'inventaire`);
      else if (geste !== GESTE_SUPER_ADMIN && horsSuperAdmin.has(geste)) f.push(`${route} : ouverte à « ${geste} », pas au seul super_admin`);
      if (!TOUTES_LES_SOURCES.has(page) || !monte(page, fichier)) f.push(`${fichier} : ${route} ne le monte pas`);
      return f;
    });
    expect(fautes).toEqual([]);
  });

  it('garde de la garde : une mutation neuve sans geste, une exception périmée', () => {
    const neuve = new Map([['src/components/admin/super/Neuve.tsx', "import { useMutation } from '@tanstack/react-query';"]]);
    expect(ecarts(neuve, {})).toEqual([expect.stringContaining('Neuve.tsx écrit sans juger son geste')]);
    const jugee = new Map([['src/components/admin/super/Jugee.tsx', "import { usePeutAgir } from '@/components/admin/super/briques/Geste';\nfetch(u, { method: 'DELETE' })"]]);
    expect(ecarts(jugee, {})).toEqual([]);
    expect(ecarts(jugee, { 'src/components/admin/super/Jugee.tsx': '/super-admin/x' })).toEqual([expect.stringContaining('juge désormais')]);
    expect(ecarts(new Map(), { 'src/components/admin/super/Partie.tsx': '/super-admin/x' })).toEqual([expect.stringContaining('n\'existe plus')]);
  });
});
