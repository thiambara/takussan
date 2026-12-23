import {
  Activity,
  BarChart3,
  Bell,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  Coins,
  Contact,
  CreditCard,
  Crosshair,
  Download,
  FlaskConical,
  History,
  Gauge,
  House,
  IdCard,
  Landmark,
  ListChecks,
  ListTree,
  ListX,
  MailOpen,
  MapPinned,
  Megaphone,
  MessageSquareWarning, // TCK-3052
  MessagesSquare, // TCK-3059
  Newspaper,
  Package,
  PlugZap,
  Radar,
  Repeat,
  Rocket,
  Scale,
  ScrollText,
  Server,
  ShieldAlert,
  ShieldCheck,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Tags,
  Telescope,
  UserCog,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { PLATFORM_ABILITIES, type PlatformAbility } from '@/lib/platform-abilities';
import type { CompteurDeColonne } from '@/lib/queries/super-admin-queues'; // TCK-3039

/**
 * TCK-3035 (ADR-0142 §§ 1, 2, 4) — **l'inventaire de la console**, et la seule liste de ses pages.
 *
 * Six familles → leurs entrées → leurs onglets → leurs pages, chacune avec le geste qu'elle exige. La colonne
 * (`SuperAdminSidebar`), puis la coque (rail, « Aller à », onglets du téléphone — TCK-3036), les onglets de page
 * (`SousNavigation`, TCK-3037), la garde de page (TCK-3037) et l'accueil (TCK-3038) LISENT cette table : aucun d'eux
 * ne tient sa propre liste de liens, donc aucun ne peut tendre un lien vers une page que le niveau n'ouvre pas.
 *
 * ── Le geste avant le lien ─────────────────────────────────────────────────────────────────────────────────────
 *
 * Le geste est OBLIGATOIRE sur une entrée et sur un onglet (le type l'exige, la garde de recensement le revérifie à
 * l'exécution : Vitest efface les types). Une page qu'aucun geste de route n'ouvre au-dessous du `super_admin`
 * déclare la sentinelle EXPLICITE {@link GESTE_SUPER_ADMIN} — jamais une absence : avant cet inventaire, `ability`
 * était facultative, et `can(undefined)` voulait dire « `super_admin` seul » sans que rien ne le dise.
 *
 * Le geste d'une ligne est celui de la route d'API que la page LIT (`routes/api/admin*.php`, relevé du
 * 2026-12-03). La matrice niveau → gestes n'est jamais recopiée ici (ADR-0047 § 2) : elle est lue sur l'API
 * (`fetchPlatformAbilities`) et jugée par {@link autorisationDepuis}.
 *
 * ── Les pages ───────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Toute page sous `app/(super-admin)/super-admin/` appartient à une entrée ou à un onglet (par son MOTIF de route,
 * `[id]` compris), ou est déclarée {@link REDIRECTIONS_DE_CONSOLE}. Le `href` d'une entrée sans onglet, et celui de
 * chaque onglet, est une page ; `pages` ajoute les autres (fiches, sous-pages). Une entrée à onglets a pour `href`
 * celui de son premier onglet, et pour geste le sien. La garde `__tests__/inventaire-console.test.ts` parcourt le
 * disque et rougit sur tout écart ({@link ecartsDuRecensement}).
 */

/** La sentinelle : la page n'est ouverte qu'au `super_admin` (aucune route qu'elle lit ne déclare de geste). */
export const GESTE_SUPER_ADMIN = 'super_admin' as const;

/** Le geste d'une entrée, d'un onglet ou d'une page : un geste `platform.*`, ou la sentinelle explicite. */
export type GesteDeConsole = PlatformAbility | typeof GESTE_SUPER_ADMIN;

/** Les gestes valides, pour la vérification à l'exécution (la garde, et tout lecteur prudent). */
export const GESTES_DE_CONSOLE: ReadonlySet<string> = new Set<string>([...PLATFORM_ABILITIES, GESTE_SUPER_ADMIN]);

/** Les six familles, dans l'ordre du rail (ADR-0142 § 1). */
export type IdDeFamille = 'accueil' | 'comptes' | 'argent' | 'confiance' | 'radar' | 'plateforme';

/** Une page de plus, rattachée à une entrée ou à un onglet. Sans `geste`, elle hérite de son parent. */
export interface PageRattachee {
  /** Motif de route, segments dynamiques compris : `/super-admin/agencies/[id]`. */
  readonly motif: string;
  readonly geste?: GesteDeConsole;
}

/** Un onglet : une page sœur, atteinte par `SousNavigation` (TCK-3037), avec SON geste. */
export interface OngletDeConsole {
  readonly href: string;
  /** Clé sous `nav.superAdmin.items`. */
  readonly cleLibelle: string;
  readonly icone: LucideIcon;
  readonly geste: GesteDeConsole;
  readonly pages?: readonly PageRattachee[];
  // TCK-3059 — le compte que porte l'onglet (`SousNavigation`), lu SEULEMENT si le niveau porte le geste de l'onglet.
  readonly compteur?: CompteurDeColonne;
}

export interface EntreeDeConsole {
  /** Identifiant stable (celui des maquettes, `chrome-console.tsx`) : clé React, onglet du téléphone, tests. */
  readonly id: string;
  readonly href: string;
  /** Clé sous `nav.superAdmin.items`. */
  readonly cleLibelle: string;
  readonly icone: LucideIcon;
  readonly geste: GesteDeConsole;
  /** La file dont la pastille porte le compte (`@/lib/queries/super-admin-queues`) — ou les alertes « à voir » (TCK-3039). */
  readonly compteur?: CompteurDeColonne;
  /** Les pages de l'entrée hors de son `href` (sans onglets). */
  readonly pages?: readonly PageRattachee[];
  /** Les onglets ; le premier porte le `href` et le geste de l'entrée. */
  readonly onglets?: readonly OngletDeConsole[];
}

export interface FamilleDeConsole {
  readonly id: IdDeFamille;
  /** Clé sous `nav.superAdmin.familles`. */
  readonly cleLibelle: string;
  readonly icone: LucideIcon;
  readonly entrees: readonly EntreeDeConsole[];
}

/** Une page qui n'existe plus que pour renvoyer ailleurs, requête conservée. */
export interface RedirectionDeConsole {
  readonly motif: string;
  readonly vers: string;
}

const SA = GESTE_SUPER_ADMIN;

export const FAMILLES_DE_CONSOLE: readonly FamilleDeConsole[] = [
  {
    id: 'accueil',
    cleLibelle: 'accueil',
    icone: House,
    entrees: [
      { id: 'accueil', href: '/super-admin', cleLibelle: 'home', icone: House, geste: 'platform.console.access' },
      // TCK-3039 (ADR-0142 § 7) — « Déclenchées » se lit au geste de `GET admin/alert-triggers` (`platform.health.view`),
      // réduit par famille par l'API ; « Règles » reste au `super_admin` (`admin/alert-rules`, aucun geste déclaré).
      {
        id: 'alertes',
        href: '/super-admin/alerts',
        cleLibelle: 'alerts',
        icone: Bell,
        geste: 'platform.health.view',
        compteur: 'alerts-to-see',
        onglets: [
          { href: '/super-admin/alerts', cleLibelle: 'alertsTriggered', icone: Bell, geste: 'platform.health.view' },
          { href: '/super-admin/alerts/rules', cleLibelle: 'alertsRules', icone: SlidersHorizontal, geste: SA },
        ],
      },
      {
        id: 'rapports',
        href: '/super-admin/reports',
        cleLibelle: 'reports',
        icone: BarChart3,
        geste: 'platform.reports.view',
        onglets: [
          { href: '/super-admin/reports', cleLibelle: 'reports', icone: BarChart3, geste: 'platform.reports.view' },
          // TCK-3025 (ADR-0141 § 6) — `admin/web-vitals` est dans le groupe `ReportsView`.
          { href: '/super-admin/web-vitals', cleLibelle: 'webVitals', icone: Gauge, geste: 'platform.reports.view' },
        ],
      },
    ],
  },
  {
    id: 'comptes',
    cleLibelle: 'comptes',
    icone: Users,
    entrees: [
      {
        id: 'agences',
        href: '/super-admin/agencies',
        cleLibelle: 'agencies',
        icone: Building2,
        geste: 'platform.agencies.view',
        pages: [{ motif: '/super-admin/agencies/[id]' }],
      },
      {
        id: 'passages',
        href: '/super-admin/agency-upgrade-requests',
        cleLibelle: 'upgradeRequests',
        icone: BriefcaseBusiness,
        geste: SA,
        compteur: 'upgrade-requests-pending',
        pages: [{ motif: '/super-admin/agency-upgrade-requests/[id]' }],
      },
      // `admin/kyc` ne déclare aucun geste (refus par défaut) : la sentinelle, pas `platform.kyc.view`.
      { id: 'kyc', href: '/super-admin/kyc', cleLibelle: 'kyc', icone: IdCard, geste: SA, compteur: 'kyc-pending' },
      {
        id: 'utilisateurs',
        href: '/super-admin/users',
        cleLibelle: 'users',
        icone: Users,
        geste: 'platform.users.view',
        pages: [{ motif: '/super-admin/users/[id]' }],
      },
      // `GET admin/super-admins` ne déclare aucun geste ; `platform.operators.manage` ne garde que la révocation.
      { id: 'operateurs', href: '/super-admin/super-admins', cleLibelle: 'superAdmins', icone: UserCog, geste: SA },
      { id: 'droits', href: '/super-admin/privacy-requests', cleLibelle: 'privacyRequests', icone: Scale, geste: SA },
    ],
  },
  {
    id: 'argent',
    cleLibelle: 'argent',
    icone: Wallet,
    entrees: [
      { id: 'paiements', href: '/super-admin/payments', cleLibelle: 'payments', icone: CreditCard, geste: SA },
      { id: 'reversements', href: '/super-admin/payouts', cleLibelle: 'payouts', icone: Landmark, geste: SA },
      { id: 'abonnements', href: '/super-admin/plans', cleLibelle: 'plans', icone: Repeat, geste: SA },
      {
        id: 'credits',
        href: '/super-admin/credits',
        cleLibelle: 'credits',
        icone: Coins,
        geste: SA,
        pages: [{ motif: '/super-admin/credits/[agencyId]' }],
      },
      {
        id: 'mise-en-avant',
        href: '/super-admin/boosts',
        cleLibelle: 'boosts',
        icone: Rocket,
        geste: SA,
        // TCK-3048 — l'ordre et les libellés de la maquette : Annonces · Agences dans l'annuaire · Offres et prix · Mesure.
        onglets: [
          { href: '/super-admin/boosts', cleLibelle: 'boostsList', icone: Rocket, geste: SA },
          { href: '/super-admin/boosts/agences', cleLibelle: 'boostsAgencies', icone: Building2, geste: SA },
          { href: '/super-admin/boosts/catalogue', cleLibelle: 'boostsCatalogue', icone: Package, geste: SA },
          { href: '/super-admin/boosts/stats', cleLibelle: 'boostsStats', icone: BarChart3, geste: SA },
        ],
      },
    ],
  },
  {
    id: 'confiance',
    cleLibelle: 'confiance',
    icone: ShieldCheck,
    entrees: [
      {
        id: 'moderation',
        href: '/super-admin/moderation',
        cleLibelle: 'moderation',
        icone: ShieldAlert,
        geste: 'platform.moderation.view',
        compteur: 'moderation-pending',
        // TCK-3052, TCK-3059 — trois onglets, trois routes (un onglet = une route) : Biens, Avis, Conversations.
        onglets: [
          { href: '/super-admin/moderation', cleLibelle: 'moderationProperties', icone: Building2, geste: 'platform.moderation.view' },
          { href: '/super-admin/moderation/avis', cleLibelle: 'moderationReviews', icone: MessageSquareWarning, geste: 'platform.moderation.view' },
          // TCK-3059 (ADR-0142 § 5) — les conversations signalées : `admin/conversation-reports` ne déclare aucun geste,
          // donc au seul `super_admin` (le `support` ne voit ni l'onglet ni son compte, et l'URL lui rend « Réservé »).
          {
            href: '/super-admin/moderation/conversations',
            cleLibelle: 'moderationConversations',
            icone: MessagesSquare,
            geste: SA,
            compteur: 'conversation-reports-open',
          },
        ],
      },
      { id: 'biens', href: '/super-admin/properties', cleLibelle: 'properties', icone: Building2, geste: SA },
      {
        id: 'referentiels',
        href: '/super-admin/tags',
        cleLibelle: 'referentiels',
        icone: ListTree,
        geste: SA,
        onglets: [
          { href: '/super-admin/tags', cleLibelle: 'tags', icone: Tags, geste: SA },
          { href: '/super-admin/geo', cleLibelle: 'geo', icone: MapPinned, geste: SA },
          { href: '/super-admin/tags/proposals', cleLibelle: 'tagProposals', icone: ListChecks, geste: SA },
          { href: '/super-admin/enums', cleLibelle: 'enums', icone: ListTree, geste: SA },
        ],
      },
      { id: 'annonces', href: '/super-admin/announcements', cleLibelle: 'announcements', icone: Megaphone, geste: SA },
      { id: 'modeles', href: '/super-admin/templates', cleLibelle: 'templates', icone: MailOpen, geste: SA },
    ],
  },
  {
    id: 'radar',
    cleLibelle: 'radar',
    icone: Radar,
    entrees: [
      {
        id: 'radar-annonces',
        href: '/super-admin/radar',
        cleLibelle: 'radarListings',
        icone: Newspaper,
        geste: 'platform.radar.operate',
        pages: [{ motif: '/super-admin/radar/[id]' }],
      },
      {
        id: 'annonceurs',
        href: '/super-admin/radar/advertisers',
        cleLibelle: 'radarAdvertisers',
        icone: Contact,
        geste: 'platform.radar.operate',
        pages: [
          { motif: '/super-admin/radar/advertisers/[id]' },
          // `publication-preview` et `publish` sont dans les groupes `RadarPublish` d'`admin-radar.php`.
          { motif: '/super-admin/radar/advertisers/[id]/publish', geste: 'platform.radar.publish' },
        ],
      },
      // Audit 12, décision 2a (ADR-0142 § 4 amendé) : Cibles et Révisions de l'IA sont des onglets de Collecte —
      // une cible ne sert qu'à borner la collecte. Les URL restent ; seule la colonne les range ici.
      {
        id: 'collecte',
        href: '/super-admin/radar/collecte',
        cleLibelle: 'radarCollecte',
        icone: Download,
        geste: 'platform.radar.operate',
        onglets: [
          { href: '/super-admin/radar/collecte', cleLibelle: 'radarSites', icone: Download, geste: 'platform.radar.operate' },
          {
            href: '/super-admin/radar/targets',
            cleLibelle: 'radarTargets',
            icone: Crosshair,
            geste: 'platform.radar.operate',
            pages: [{ motif: '/super-admin/radar/targets/[id]' }],
          },
          { href: '/super-admin/radar/targets/revisions', cleLibelle: 'radarRevisions', icone: History, geste: 'platform.radar.operate' },
        ],
      },
      {
        id: 'observatoire',
        href: '/super-admin/radar/observatory',
        cleLibelle: 'radarObservatory',
        icone: Telescope,
        geste: 'platform.radar.operate',
      },
    ],
  },
  {
    id: 'plateforme',
    cleLibelle: 'plateforme',
    icone: Server,
    entrees: [
      {
        id: 'sante',
        href: '/super-admin/system/health',
        cleLibelle: 'health',
        icone: Activity,
        geste: 'platform.health.view',
        onglets: [
          { href: '/super-admin/system/health', cleLibelle: 'healthState', icone: Activity, geste: 'platform.health.view' },
          // `admin/jobs/failed` ne déclare aucun geste.
          { href: '/super-admin/system/jobs', cleLibelle: 'failedJobs', icone: ListX, geste: SA },
          { href: '/super-admin/system/scheduler', cleLibelle: 'scheduler', icone: CalendarClock, geste: 'platform.health.view' },
        ],
      },
      { id: 'maintenance', href: '/super-admin/system/maintenance', cleLibelle: 'maintenance', icone: Wrench, geste: SA },
      {
        id: 'parametres',
        href: '/super-admin/settings',
        cleLibelle: 'settings',
        // Clôture finale (2026-12-04) — la colonne des maquettes `console-f13-*` dessine `settings`, pas `sliders`.
        icone: Settings,
        // `GET admin/settings` ne déclare aucun geste ; `platform.settings.manage` ne garde que les réglages de
        // recherche lus par la même page. La page s'ouvre donc au `super_admin` seul.
        geste: SA,
        onglets: [
          { href: '/super-admin/settings', cleLibelle: 'settingsPlatform', icone: SlidersHorizontal, geste: SA },
          { href: '/super-admin/feature-flags', cleLibelle: 'featureFlags', icone: FlaskConical, geste: SA },
          { href: '/super-admin/integrations', cleLibelle: 'integrations', icone: PlugZap, geste: SA },
        ],
      },
      // TCK-2385 (ADR-0076 § 12) — `admin-ai.php`, groupe `AiView`.
      // TCK-3078 — quatre onglets adressables (Rôles · Usages · Fournisseurs et modèles · Coûts), tous lus sous `platform.ai.view`.
      {
        id: 'ia',
        href: '/super-admin/ai/roles',
        cleLibelle: 'ai',
        icone: Sparkles,
        geste: 'platform.ai.view',
        onglets: [
          { href: '/super-admin/ai/roles', cleLibelle: 'aiRoles', icone: Sparkles, geste: 'platform.ai.view' },
          { href: '/super-admin/ai/usages', cleLibelle: 'aiUsages', icone: ListChecks, geste: 'platform.ai.view' },
          { href: '/super-admin/ai/providers', cleLibelle: 'aiProviders', icone: PlugZap, geste: 'platform.ai.view' },
          { href: '/super-admin/ai/costs', cleLibelle: 'aiCosts', icone: Coins, geste: 'platform.ai.view' },
        ],
      },
      { id: 'journal', href: '/super-admin/audit', cleLibelle: 'audit', icone: ScrollText, geste: SA },
    ],
  },
];

/**
 * Les pages qui ne rendent qu'une redirection. Seule redirige une page qui DISPARAÎT : les onglets se font par
 * route, et toute URL existante garde sa place. Les familles 9 à 13 ajoutent ici les leurs si elles déplacent une
 * page.
 */
export const REDIRECTIONS_DE_CONSOLE: readonly RedirectionDeConsole[] = [
  // L'index de quatre liens de « Système » : Santé est désormais l'entrée (ADR-0142 § 4).
  { motif: '/super-admin/system', vers: '/super-admin/system/health' },
  // TCK-3078 — l'IA en quatre onglets adressables : `/super-admin/ai` renvoie vers Rôles, requête conservée.
  { motif: '/super-admin/ai', vers: '/super-admin/ai/roles' },
];

/* ─────────────────────────────────────────── Lecture ─────────────────────────────────────────── */

/** Le jugement d'un geste pour l'opérateur courant. */
export type Autorisation = (geste: GesteDeConsole) => boolean;

/**
 * Le pont avec `usePlatformAbilities().can` : la sentinelle se juge par `can()` sans argument, qui vaut
 * `level === 'super_admin'` (`PlatformAbilitiesProvider`), un geste `platform.*` par `can(geste)`.
 */
export function autorisationDepuis(can: (geste?: PlatformAbility) => boolean): Autorisation {
  return (geste) => (geste === GESTE_SUPER_ADMIN ? can() : can(geste));
}

/** Les onglets d'une entrée que l'opérateur peut ouvrir (aucun pour une entrée sans onglets). */
export function ongletsDe(entree: EntreeDeConsole, peut: Autorisation): readonly OngletDeConsole[] {
  return (entree.onglets ?? []).filter((onglet) => peut(onglet.geste));
}

/**
 * La console d'un opérateur : ses seules entrées, leurs seuls onglets, et les familles qui en gardent au moins une
 * (une famille vide disparaît, ADR-0142 § 1). Pure : la même entrée rend la même sortie.
 */
export function consolePour(peut: Autorisation): readonly FamilleDeConsole[] {
  return FAMILLES_DE_CONSOLE.map((famille) => ({
    ...famille,
    entrees: famille.entrees
      .filter((entree) => peut(entree.geste))
      .map((entree) => (entree.onglets ? { ...entree, onglets: ongletsDe(entree, peut) } : entree)),
  })).filter((famille) => famille.entrees.length > 0);
}

/** Une page de l'inventaire, à plat, avec sa place et son geste résolu. */
export interface PageInventoriee {
  readonly motif: string;
  readonly geste: GesteDeConsole;
  readonly famille: FamilleDeConsole;
  readonly entree: EntreeDeConsole;
  /** L'onglet qui porte la page, `null` pour une entrée sans onglets. */
  readonly onglet: OngletDeConsole | null;
}

/** Toutes les pages de l'inventaire, dans l'ordre des familles (redirections exclues). */
export function pagesDeLInventaire(): readonly PageInventoriee[] {
  const pages: PageInventoriee[] = [];
  for (const famille of FAMILLES_DE_CONSOLE) {
    for (const entree of famille.entrees) {
      if (entree.onglets?.length) {
        for (const onglet of entree.onglets) {
          for (const page of [{ motif: onglet.href }, ...(onglet.pages ?? [])] as PageRattachee[]) {
            pages.push({ motif: page.motif, geste: page.geste ?? onglet.geste, famille, entree, onglet });
          }
        }
      } else {
        for (const page of [{ motif: entree.href }, ...(entree.pages ?? [])] as PageRattachee[]) {
          pages.push({ motif: page.motif, geste: page.geste ?? entree.geste, famille, entree, onglet: null });
        }
      }
    }
  }
  return pages;
}

const segments = (chemin: string) => chemin.split('/').filter(Boolean);
const estDynamique = (segment: string) => /^\[.+\]$/.test(segment);

/** `true` quand `chemin` (sans requête) est une instance de `motif` : `[id]` vaut un segment non vide. */
export function motifCorrespond(motif: string, chemin: string): boolean {
  const attendus = segments(motif);
  const recus = segments(chemin);
  return attendus.length === recus.length && attendus.every((s, i) => estDynamique(s) || s === recus[i]);
}

const nettoyer = (chemin: string) => chemin.replace(/[?#].*$/, '');

/**
 * La page de l'inventaire qui sert `chemin` (`/super-admin/radar/advertisers/7/publish`), requête ignorée ; `null`
 * hors inventaire. Un segment statique l'emporte sur un `[id]` : `/radar/targets/revisions` est la page des
 * révisions, pas la fiche d'une cible nommée « revisions ».
 */
export function routeDeConsole(chemin: string | null): PageInventoriee | null {
  if (!chemin) return null;
  const propre = nettoyer(chemin);
  let meilleure: PageInventoriee | null = null;
  let dynamiques = Infinity;
  for (const page of pagesDeLInventaire()) {
    if (!motifCorrespond(page.motif, propre)) continue;
    const n = segments(page.motif).filter(estDynamique).length;
    if (n < dynamiques) {
      meilleure = page;
      dynamiques = n;
    }
  }
  return meilleure;
}

/** Le geste qu'exige `chemin` ; `null` hors inventaire (une redirection n'en exige aucun : elle renvoie ailleurs). */
export function gesteDeLaRoute(chemin: string | null): GesteDeConsole | null {
  return routeDeConsole(chemin)?.geste ?? null;
}

/* ─────────────────────────────────────────── Recensement ─────────────────────────────────────────── */

/**
 * Les écarts entre l'inventaire et les routes servies (`/super-admin/agencies/[id]`, lues sur le disque par la
 * garde). Vide quand tout est rangé. Chaque écart nomme la route ou l'entrée fautive.
 */
export function ecartsDuRecensement(routesServies: readonly string[]): string[] {
  const ecarts: string[] = [];
  const pages = pagesDeLInventaire();
  const motifs = new Map<string, number>();
  for (const { motif } of [...pages, ...REDIRECTIONS_DE_CONSOLE]) motifs.set(motif, (motifs.get(motif) ?? 0) + 1);

  for (const route of routesServies) {
    if (!motifs.has(route)) ecarts.push(`page non rangée : ${route} n'appartient à aucune entrée de l'inventaire ni à aucune redirection`);
  }
  for (const [motif, fois] of motifs) {
    if (!routesServies.includes(motif)) ecarts.push(`route sans page : ${motif} est dans l'inventaire, aucun page.tsx ne la sert`);
    if (fois > 1) ecarts.push(`route rangée ${fois} fois : ${motif}`);
  }

  const gesteInvalide = (geste: unknown) => typeof geste !== 'string' || !GESTES_DE_CONSOLE.has(geste);
  for (const famille of FAMILLES_DE_CONSOLE) {
    if (famille.entrees.length === 0) ecarts.push(`famille vide : ${famille.id}`);
    for (const entree of famille.entrees) {
      if (gesteInvalide(entree.geste)) ecarts.push(`entrée sans geste valide : ${entree.id} (${String(entree.geste)})`);
      for (const onglet of entree.onglets ?? []) {
        if (gesteInvalide(onglet.geste)) ecarts.push(`onglet sans geste valide : ${onglet.href} (${String(onglet.geste)})`);
      }
      const [premier] = entree.onglets ?? [];
      if (premier && (premier.href !== entree.href || premier.geste !== entree.geste)) {
        ecarts.push(`entrée ${entree.id} : son href et son geste doivent être ceux de son premier onglet`);
      }
    }
  }
  for (const page of pages) {
    if (gesteInvalide(page.geste)) ecarts.push(`page sans geste valide : ${page.motif}`);
  }
  return ecarts;
}
