import {
  Banknote,
  Briefcase,
  Gavel,
  History,
  KeyRound,
  Landmark,
  Plug,
  Shield,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { isAdmin, isAgent } from '@/lib/roles';
import type { AgencyKind } from '@/types/agency';
import type { UserRole } from '@/types/user';

/**
 * TCK-633 (lot B, AC1) — LA table des pages d'administration d'agence. Il n'y en a qu'une.
 *
 * TCK-649 (ADR-0064 §1, §2) — ces pages vivent sous `/app/agency/*`, dans la coque de `/app`. Seuls
 * les chemins ont changé : aucune exigence n'a bougé.
 *
 * Avant ce ticket, la même question — « cette page est-elle pour vous ? » — avait cinq réponses
 * écrites séparément : `buildAdminItems` (le menu), `PRO_ROUTES` (le cadenas), l'`isAdmin` du menu
 * utilisateur, les liens codés en dur de la carte du profil et des raccourcis, et la garde de chaque
 * page. Elles divergeaient : un admin d'agence `individual` voyait « Administration » partout, et
 * chaque clic le renvoyait sur `/app`. *Un lien qui mène à une redirection est une porte peinte sur
 * un mur.*
 *
 * Tout ce qui montre ou garde une page d'administration dérive désormais de cette table : la section
 * d'agence du menu de `/app` (`entreesDeMenu`, `entreeAdmin` pour son titre « Administration » /
 * « Mon espace »), les raccourcis, la carte du profil (`liensDuProfil`) et la garde serveur
 * (`garderPageAdmin`, `./pages-admin-server`). `scripts/check-pro-routes.mjs` vérifie que chaque
 * `page.tsx` de `app/(dashboard)/app/agency` appelle la garde de SON chemin.
 *
 * ⚠ La table DÉCIDE de l'écran, jamais de la donnée : chaque API rejuge (`AgencyKindGuard`,
 * policies). Les exigences sont écrites pour suivre l'API, pas pour la remplacer.
 */

export interface ExigenceAdmin {
  /**
   * `admin` : `agency_admin` (`isAdmin`). La variante `super_admin` a disparu avec le passe-droit du rôle
   * (TCK-3091, ADR-0144 § 4) : les écrans de la plateforme sont dans la console.
   */
  readonly role: 'admin';
  /** `standard` : refusée à une agence `individual` ET à un `kind` qu'on n'a pas pu lire. */
  readonly agence?: 'standard';
  /**
   * Une valeur de `App\Models\Enums\Capability`, jugée sur `GET /api/me/capabilities`. Une liste :
   * une seule suffit (P273.06).
   */
  readonly capacite?: string | readonly string[];
  /**
   * TCK-3503 (P291.01 ; ADR-0048, amendement du 2026-12-24) — `capacite` et `ouvertePar` se jugent EN LECTURE
   * (`reading_capabilities`) : la page reste ouverte dans une agence suspendue, où l'API laisse ses lectures passer.
   * Posé sur les relevés bancaires ; les pages des rôles et du dossier, que l'ADR nomme aussi, l'attendent : leur
   * exigence est figée par `check-notification-target-audience.mjs`, à changer avec elle.
   */
  readonly enLecture?: true;
  /**
   * TCK-1412 (P148.01, P148.02) — les capacités qui ouvrent la page à un profil SANS rôle
   * d'administration : une délégation `agency_admin`, ou un rôle personnalisé de base `agent`. Une
   * seule suffit. Elles ne se posent que sur une page dont l'API juge la lecture par capacité :
   * ailleurs, l'API juge le profil, et la page ouverte ne rendrait que son état d'erreur.
   */
  readonly ouvertePar?: readonly string[];
  /**
   * TCK-2921 (ADR-0111) — la page s'ouvre aussi au PERSONNEL de l'agence (un profil `agent`), sans
   * capacité : l'API juge la lecture par `PersonnelDeLAgence::personnelActifDe`, qui n'en est pas une.
   * Une telle page n'est ni une entrée de l'administration ni un repli ({@link cheminsDEntree}) : un
   * agent l'atteint par un lien, et ne reçoit pas pour autant « Administration » dans ses menus.
   */
  readonly personnel?: true;
}

export interface PageAdmin {
  readonly chemin: string;
  readonly exige: ExigenceAdmin;
  /**
   * Place dans la section d'agence d'`AppSidebar` — `cle` sous `nav.admin`. `null` : page atteinte par un lien de page.
   * L'icône est propre à la page dans tout le menu, catalogue compris (P288.06, TCK-3506).
   */
  readonly menu: { readonly cle: string; readonly icone: LucideIcon } | null;
  /** Lien de la carte « Administration » du profil — clé sous `profile.admin`. */
  readonly profil?: 'manageAgency' | 'auditLog';
}

/** L'ORDRE est celui du menu (celui de `buildAdminItems` avant TCK-633, à l'identique). */
const TABLE = [
  // TCK-647 (ADR-0064 §3) — le tableau de bord de l'agence n'est pas dans cette table : c'est
  // la vue d'ensemble de « Rapports » (`/app/reports`, TCK-2628), gardée par `garderLaVueDEnsemble`.
  // TCK-1412 (P148.02) — la section `team` s'ouvre à qui invite, attribue un rôle ou suspend : la
  // liste de l'équipe se lit sous les mêmes capacités (`UserAdminController::index`).
  {
    chemin: '/app/agency/team',
    exige: { role: 'admin', agence: 'standard', ouvertePar: ['team.invite', 'team.assign_role', 'team.suspend'] },
    menu: { cle: 'team', icone: UserCog },
  },
  // TCK-279 — juste sous « Équipe » : on attribue un rôle là, on le définit ici.
  // TCK-1274 (P148.04) — la liste des rôles exige une capacité de lecture (`AgencyRolePolicy::viewAny`) :
  // sans aucune, l'API rend 403 et la page entière est en erreur.
  {
    // P273.06 (TCK-3333) — une seule suffit (`AgencyRolePolicy::LECTURE`). En ligne : `check-notification-target-audience.mjs` la lit.
    chemin: '/app/agency/roles',
    exige: {
      role: 'admin',
      agence: 'standard',
      capacite: ['team.assign_role', 'roles.create_custom', 'roles.edit_custom', 'roles.delete_custom'],
      ouvertePar: ['team.assign_role', 'roles.create_custom', 'roles.edit_custom', 'roles.delete_custom'],
    },
    menu: { cle: 'roles', icone: KeyRound },
  },
  {
    chemin: '/app/agency',
    exige: { role: 'admin' },
    menu: { cle: 'agency', icone: Briefcase },
    profil: 'manageAgency',
  },
  // TCK-1274 (P148.04) — le dossier KYC se lit sous `agency.update_kyc` (`KycController`).
  {
    chemin: '/app/agency/kyc',
    exige: { role: 'admin', capacite: 'agency.update_kyc', ouvertePar: ['agency.update_kyc'] },
    menu: { cle: 'kyc', icone: ShieldCheck },
  },
  // TCK-594 (AC18) — l'hôte individuel y lit ses reversements ; l'API les garde par
  // `agency.update_billing` (`AgencyPolicy::viewPlatformPayouts`). Le bloc d'abonnement, lui, reste
  // `standard` : c'est la page qui en décide.
  {
    chemin: '/app/agency/billing',
    exige: { role: 'admin', capacite: 'agency.update_billing' },
    menu: { cle: 'billing', icone: Banknote },
  },
  { chemin: '/app/agency/finances', exige: { role: 'admin' }, menu: { cle: 'finances', icone: Landmark } },
  // TCK-593 — le rapprochement vit SOUS les finances : un lien de la page, pas une entrée de menu.
  // Le détail `[statementId]` est gardé par ce chemin-ci, son plus proche ancêtre statique.
  // TCK-2260 (P116.07) — l'API l'exige de l'admin (`BankStatementPolicy::viewAny`).
  {
    chemin: '/app/agency/finances/reconciliation',
    exige: { role: 'admin', capacite: 'payments.reconcile', enLecture: true },
    menu: null,
  },
  // TCK-2832 — les réglages de bail de l'agence : atteinte par « Modifier » de l'encart du nouveau
  // bail, pas une entrée de menu. Aucune capacité ici : elle fermerait la page à l'admin principal
  // à qui l'encart montre « Modifier ».
  // TCK-2921 (ADR-0111) — la LECTURE s'ouvre au personnel actif de l'agence, agent compris
  // (`AgencyPolicy::viewLeaseSettings`) ; l'écriture reste à qui configure (`can_edit`), et c'est
  // `can_edit` seul qui choisit l'état « lecture seule » de la page.
  { chemin: '/app/agency/lease-settings', exige: { role: 'admin', personnel: true }, menu: null },
  // TCK-597 (ADR-0043 §1) — l'admin d'agence `standard` modère les avis de SON agence.
  {
    chemin: '/app/agency/moderation',
    exige: { role: 'admin', agence: 'standard' },
    menu: { cle: 'reviewModeration', icone: Shield },
  },
  // TCK-098 — la modération des biens.
  {
    chemin: '/app/agency/moderation/properties',
    exige: { role: 'admin', agence: 'standard' },
    menu: { cle: 'propertyModeration', icone: Gavel },
  },
  // TCK-2260 (P116.07) — l'API exige `reports.view_agency` de l'admin (`ActivityLogPolicy::viewAny`).
  {
    chemin: '/app/agency/audit',
    exige: { role: 'admin', agence: 'standard', capacite: 'reports.view_agency' },
    menu: { cle: 'auditLog', icone: History },
    profil: 'auditLog',
  },
  // TCK-370 — `routes/api/integrations.php` ne pose qu'`auth:sanctum`, et `IntegrationController`
  // laisse entrer un `agency_admin` sur SON agence.
  { chemin: '/app/agency/integrations', exige: { role: 'admin' }, menu: { cle: 'integrations', icone: Plug } },
  // TCK-648 (ADR-0064 §1) — les deux pages du super-admin ont quitté cette table :
  // `/super-admin/properties` et l'éditeur brut des paramètres (supprimé depuis, TCK-651).
] as const satisfies readonly PageAdmin[];

export type CheminAdmin = (typeof TABLE)[number]['chemin'];

export const PAGES_ADMIN: readonly (PageAdmin & { readonly chemin: CheminAdmin })[] = TABLE;

/**
 * Ce qu'on sait du profil actif.
 *
 *  · `agence: null` — aucune agence rattachée : l'exigence `standard` ne bloque pas (même règle
 *    que `AgencyKindGuard::ensureStandardForNonGlobal` côté API, et qu'`ensureStandardAgencyOrRedirect`
 *    avant ce ticket).
 *  · `agence: { kind: null }` — une agence dont on n'a PAS PU lire le `kind` : refus. *Un écran
 *    réservé se refuse quand on ne sait pas, pas seulement quand on sait que non.*
 *  · `capacites: null` — capacités inconnues : refus de toute page qui en exige une.
 */
export interface ContexteAdmin {
  readonly roles: UserRole[];
  readonly agence: { readonly kind: AgencyKind | null } | null;
  readonly capacites: readonly string[] | null;
  /** TCK-3503 — les mêmes, demandées en lecture. Absentes : `capacites`, qui ne peut qu'en contenir moins. */
  readonly capacitesDeLecture?: readonly string[] | null;
}

export function pageAccessible(page: PageAdmin, ctx: ContexteAdmin): boolean {
  const tenues = (page.exige.enLecture ? (ctx.capacitesDeLecture ?? ctx.capacites) : ctx.capacites) ?? [];
  // TCK-3091 (ADR-0144 § 4) — le super-admin ne passe plus l'agence ni la capacité : comme l'API hors de
  // la console, la page se juge sur le profil actif.
  // TCK-1412 — sans rôle d'administration, seule une capacité qui ouvre la page la donne
  // (délégations comprises : `/api/me/capabilities` les rend).
  if (!isAdmin(ctx.roles)) {
    // TCK-2921 — une page ouverte au personnel : un profil `agent` rattaché à une agence y entre.
    const duPersonnel = page.exige.personnel === true && isAgent(ctx.roles) && ctx.agence !== null;
    const ouvrantes = page.exige.ouvertePar ?? [];
    if (!duPersonnel && !ouvrantes.some((c) => tenues.includes(c))) return false;
  }
  if (page.exige.agence === 'standard' && ctx.agence !== null && ctx.agence.kind !== 'standard') {
    return false;
  }
  if (page.exige.capacite !== undefined) {
    const suffisantes = [page.exige.capacite].flat();
    if (!suffisantes.some((c) => tenues.includes(c))) return false;
  }
  return true;
}

/** Ce qui descend aux composants : sérialisable, sans fonction ni icône. */
export interface AccesAdmin {
  /** Les chemins accessibles, dans l'ordre de la table. */
  readonly chemins: readonly CheminAdmin[];
  /** Admin d'une agence `individual` : on lui parle de « son espace ». */
  readonly espaceIndividuel: boolean;
}

export function accesDepuis(ctx: ContexteAdmin): AccesAdmin {
  return {
    chemins: PAGES_ADMIN.filter((page) => pageAccessible(page, ctx)).map((page) => page.chemin),
    espaceIndividuel:
      isAdmin(ctx.roles) && ctx.agence?.kind === 'individual',
  };
}

export interface EntreeAdmin {
  readonly href: CheminAdmin;
  /** Clé sous `nav.admin`. */
  readonly cle: 'sectionLabel' | 'mySpace';
}

/**
 * TCK-2921 — les pages accessibles qui peuvent servir d'ENTRÉE ou de REPLI : toutes, sauf celles
 * ouvertes au personnel (`personnel`) — atteintes par un lien de page, elles ne font pas d'un agent
 * un administrateur (« Administration » au menu, repli d'une page refusée).
 */
export function cheminsDEntree(acces: AccesAdmin): CheminAdmin[] {
  return acces.chemins.filter((c) => {
    const page = pageAdmin(c);
    return page?.exige.personnel !== true;
  });
}

/** LE lien vers l'administration : la première page accessible, ou rien. */
export function entreeAdmin(acces: AccesAdmin): EntreeAdmin | null {
  const premier = cheminsDEntree(acces)[0];
  if (premier === undefined) return null;
  return { href: premier, cle: acces.espaceIndividuel ? 'mySpace' : 'sectionLabel' };
}

export function pageAdmin(chemin: string): (PageAdmin & { readonly chemin: CheminAdmin }) | undefined {
  return PAGES_ADMIN.find((page) => page.chemin === chemin);
}

export interface EntreeDeMenu {
  readonly chemin: CheminAdmin;
  /** Clé sous `nav.admin`. */
  readonly cle: string;
  readonly icone: LucideIcon;
}

export function entreesDeMenu(acces: AccesAdmin): EntreeDeMenu[] {
  const sortie: EntreeDeMenu[] = [];
  for (const page of PAGES_ADMIN) {
    if (page.menu !== null && acces.chemins.includes(page.chemin)) {
      sortie.push({ chemin: page.chemin, cle: page.menu.cle, icone: page.menu.icone });
    }
  }
  return sortie;
}

export interface LienDuProfil {
  readonly chemin: CheminAdmin;
  /** Clé sous `profile.admin`. */
  readonly cle: 'manageAgency' | 'auditLog';
}

export function liensDuProfil(acces: AccesAdmin): LienDuProfil[] {
  const sortie: LienDuProfil[] = [];
  for (const page of PAGES_ADMIN) {
    if (page.profil !== undefined && acces.chemins.includes(page.chemin)) {
      sortie.push({ chemin: page.chemin, cle: page.profil });
    }
  }
  return sortie;
}

export interface RepliAdmin {
  readonly roles: UserRole[];
  /** `null` : aucune agence rattachée. `undefined` : non transmis — le `kind` vient du drapeau. */
  readonly agencyId?: number | null;
  /** `true` standard, `false` individual, `undefined` inconnu. */
  readonly agencyIsStandard?: boolean;
}

/**
 * Le contexte qu'un composant client peut déduire SANS fournisseur — fail-closed : capacités
 * toujours inconnues, `kind` inconnu tant que le drapeau ne le dit pas.
 */
export function contexteDeRepli({ roles, agencyId, agencyIsStandard }: RepliAdmin): ContexteAdmin {
  if (agencyId === null) return { roles, agence: null, capacites: null };
  const kind: AgencyKind | null =
    agencyIsStandard === true ? 'standard' : agencyIsStandard === false ? 'individual' : null;
  return { roles, agence: { kind }, capacites: null };
}
