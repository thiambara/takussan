import { describe, expect, it } from 'vitest';

import {
  PAGES_ADMIN,
  accesDepuis,
  cheminsDEntree,
  contexteDeRepli,
  entreeAdmin,
  entreesDeMenu,
  liensDuProfil,
  pageAccessible,
  type ContexteAdmin,
} from '../pages-admin';

/**
 * TCK-633 (lot B, AC1) — la table des pages d'administration et ce qu'on en tire. TCK-649 — leurs
 * chemins vivent sous `/app/agency` (ADR-0064 §1) ; aucune exigence n'a bougé.
 *
 * Chaque propriété est écrite pour rougir sur la régression qu'elle garde : une ligne qui perd son
 * exigence `standard`, un super-admin dont le rôle rouvrirait tout, un « je ne sais pas » lu comme « oui ».
 */
const SOLO: ContexteAdmin = {
  roles: ['agency_admin', 'owner', 'customer'],
  agence: { kind: 'individual' },
  capacites: ['agency.update_billing', 'agency.update_kyc', 'team.assign_role', 'payments.reconcile', 'reports.view_agency'],
};
const STANDARD: ContexteAdmin = {
  roles: ['agency_admin', 'customer'],
  agence: { kind: 'standard' },
  capacites: ['agency.update_billing', 'agency.update_kyc', 'team.assign_role', 'payments.reconcile', 'reports.view_agency'],
};
const SUPER_ADMIN: ContexteAdmin = { roles: ['super_admin'], agence: null, capacites: [] };

const PAGES_DU_SOLO = [
  '/app/agency',
  '/app/agency/kyc',
  '/app/agency/billing',
  '/app/agency/finances',
  '/app/agency/finances/reconciliation',
  '/app/agency/lease-settings',
  '/app/agency/integrations',
];

const LIRE_LES_ROLES = ['team.assign_role', 'roles.create_custom', 'roles.edit_custom', 'roles.delete_custom'];

describe('PAGES_ADMIN', () => {
  it('déclare chaque chemin une fois, tous dans la section d’agence de /app (TCK-649)', () => {
    const chemins = PAGES_ADMIN.map((p) => p.chemin as string);
    expect(new Set(chemins).size).toBe(chemins.length);
    for (const c of chemins) expect(c === '/app/agency' || c.startsWith('/app/agency/')).toBe(true);
  });

  // TCK-649 (ADR-0064 §1) — la correspondance de l'ADR, ligne à ligne, ET les exigences de TCK-633
  // inchangées : un déplacement qui changerait une règle au passage rougit ici.
  it('suit la table de l’ADR-0064 §1 sans changer une exigence', () => {
    expect(PAGES_ADMIN.map((p) => [p.chemin, p.exige])).toEqual([
      [
        '/app/agency/team',
        { role: 'admin', agence: 'standard', ouvertePar: ['team.invite', 'team.assign_role', 'team.suspend'] },
      ],
      [
        '/app/agency/roles',
        { role: 'admin', agence: 'standard', capacite: LIRE_LES_ROLES, ouvertePar: LIRE_LES_ROLES, enLecture: true },
      ],
      ['/app/agency', { role: 'admin' }],
      ['/app/agency/kyc', { role: 'admin', capacite: 'agency.update_kyc', ouvertePar: ['agency.update_kyc'], enLecture: true }],
      ['/app/agency/billing', { role: 'admin', capacite: 'agency.update_billing' }],
      ['/app/agency/finances', { role: 'admin' }],
      ['/app/agency/finances/reconciliation', { role: 'admin', capacite: 'payments.reconcile', enLecture: true }],
      ['/app/agency/lease-settings', { role: 'admin', personnel: true }], // TCK-2921 (ADR-0111)
      ['/app/agency/moderation', { role: 'admin', agence: 'standard' }],
      ['/app/agency/moderation/properties', { role: 'admin', agence: 'standard' }],
      ['/app/agency/audit', { role: 'admin', agence: 'standard', capacite: 'reports.view_agency' }],
      ['/app/agency/integrations', { role: 'admin' }],
    ]);
  });

  it("garde l'ordre du menu d'avant TCK-633", () => {
    expect(PAGES_ADMIN.filter((p) => p.menu !== null).map((p) => p.chemin)).toEqual([
      '/app/agency/team',
      '/app/agency/roles',
      '/app/agency',
      '/app/agency/kyc',
      '/app/agency/billing',
      '/app/agency/finances',
      '/app/agency/moderation',
      '/app/agency/moderation/properties',
      '/app/agency/audit',
      '/app/agency/integrations',
    ]);
  });

  // TCK-648 (ADR-0064 §1) — les deux pages du super-admin ont quitté la table : l'éditeur de la
  // table `settings` (supprimé depuis, TCK-651), la liste transverse des biens à
  // `/super-admin/properties`. Plus aucune ligne de la table n'exige `super_admin`.
  it("ne porte que des pages d'admin d'agence (TCK-648, ADR-0144)", () => {
    expect(PAGES_ADMIN.filter((p) => p.exige.role !== 'admin')).toEqual([]);
  });
});

// TCK-647 (ADR-0064 §3) — le tableau de bord de l'agence est `/app/overview/agency`, gardé par son
// layout : il n'est pas une ligne de la table.
it("ne porte pas le tableau de bord de l'agence (TCK-647)", () => {
  expect(PAGES_ADMIN.map((p) => p.chemin as string)).not.toContain('/app/overview/agency');
});

describe('pageAccessible / accesDepuis', () => {
  it('une page « standard » est refusée au solo', () => {
    expect(pageAccessible(PAGES_ADMIN.find((p) => p.chemin === '/app/agency/team')!, SOLO)).toBe(false);
  });

  it("un solo n'a que les pages sans exigence « standard », et c'est un espace individuel", () => {
    expect(accesDepuis(SOLO)).toEqual({ chemins: PAGES_DU_SOLO, espaceIndividuel: true });
  });

  it("un admin standard garde toutes les pages d'admin", () => {
    const acces = accesDepuis(STANDARD);
    expect(acces.chemins).toEqual(
      PAGES_ADMIN.filter((p) => p.exige.role === 'admin').map((p) => p.chemin),
    );
    expect(acces.espaceIndividuel).toBe(false);
  });

  // ADR-0144 § 4 — le rôle n'ouvre plus rien : sans profil d'admin aucune page, avec, celles de l'admin.
  it('le super-admin a les pages de son profil, ni plus ni moins', () => {
    expect(accesDepuis(SUPER_ADMIN).chemins).toEqual([]);
    expect(accesDepuis({ ...SOLO, roles: [...SOLO.roles, 'super_admin'] })).toEqual(accesDepuis(SOLO));
    expect(accesDepuis({ ...STANDARD, roles: [...STANDARD.roles, 'super_admin'] })).toEqual(accesDepuis(STANDARD));
  });

  it('kind inconnu : les pages « standard » sont refusées (fail-closed)', () => {
    const chemins = accesDepuis({ ...STANDARD, agence: { kind: null } }).chemins;
    expect(chemins).not.toContain('/app/agency/team');
    expect(chemins[0]).toBe('/app/agency');
  });

  // P273.06 (TCK-3333) — `AgencyRolePolicy::viewAny` : qui définit les rôles les lit, sans les attribuer.
  it.each(LIRE_LES_ROLES)('%s seule ouvre la page des rôles et son entrée de menu, à l’admin comme au non-admin', (seule) => {
    for (const roles of [STANDARD.roles, ['agent'] as typeof STANDARD.roles]) {
      const acces = accesDepuis({ ...STANDARD, roles, capacites: [seule] });
      expect(acces.chemins).toContain('/app/agency/roles');
      expect(entreesDeMenu(acces).map((e) => e.chemin)).toContain('/app/agency/roles');
      expect(accesDepuis({ ...STANDARD, roles, capacites: ['agency.update_kyc'] }).chemins).not.toContain('/app/agency/roles');
    }
  });

  // TCK-1274 (P148.04) — la lecture des rôles exige une capacité de lecture (`AgencyRolePolicy::viewAny`),
  // celle du dossier KYC `agency.update_kyc` (`KycController`) : sans elles, l'API rend 403 et la
  // page entière tombait dans son état d'erreur.
  it('un admin au rôle personnalisé sans la capacité de lecture n’a ni les rôles ni le KYC (TCK-1274)', () => {
    const chemins = accesDepuis({ ...STANDARD, capacites: ['agency.update_billing'] }).chemins;
    expect(chemins).not.toContain('/app/agency/roles');
    expect(chemins).not.toContain('/app/agency/kyc');
    expect(chemins).toContain('/app/agency/team');
    const avecLaLecture = accesDepuis({ ...STANDARD, capacites: ['team.assign_role', 'agency.update_kyc'] }).chemins;
    expect(avecLaLecture).toContain('/app/agency/roles');
    expect(avecLaLecture).toContain('/app/agency/kyc');
  });

  // TCK-2260 (P116.07) — le rapprochement exige `payments.reconcile` (`BankStatementPolicy::viewAny`),
  // le journal `reports.view_agency` (`ActivityLogPolicy::viewAny`) : sans elles, l'API rend 403.
  it('un admin au rôle personnalisé sans payments.reconcile ni reports.view_agency n’a ni le rapprochement ni le journal (TCK-2260)', () => {
    const sans = accesDepuis({ ...STANDARD, capacites: ['agency.update_billing'] }).chemins;
    expect(sans).not.toContain('/app/agency/finances/reconciliation');
    expect(sans).not.toContain('/app/agency/audit');
    expect(sans).toContain('/app/agency/finances');
    const avec = accesDepuis({ ...STANDARD, capacites: ['payments.reconcile', 'reports.view_agency'] }).chemins;
    expect(avec).toContain('/app/agency/finances/reconciliation');
    expect(avec).toContain('/app/agency/audit');
  });

  it('capacités inconnues : la page à capacité est refusée', () => {
    expect(accesDepuis({ ...STANDARD, capacites: null }).chemins).not.toContain('/app/agency/billing');
  });

  it("sans agence rattachée, l'exigence « standard » ne bloque pas (comme AgencyKindGuard)", () => {
    expect(accesDepuis({ ...STANDARD, agence: null }).chemins).toContain('/app/agency/team');
  });

  it("un compte sans rôle d'admin n'a rien", () => {
    expect(accesDepuis({ roles: ['owner', 'customer'], agence: null, capacites: [] })).toEqual({
      chemins: [],
      espaceIndividuel: false,
    });
  });
});

// TCK-1412 (P148.01, P148.02) — la section se juge par capacité (`/api/me/capabilities`),
// délégations comprises : un profil sans rôle d'administration ouvre la page que sa capacité
// ouvre (`ouvertePar`), et seulement celle-là. Avant ce ticket, `isAdmin(roles)` lui fermait tout.
describe('pageAccessible — la section ouverte par capacité (TCK-1412)', () => {
  const DELEGATAIRE: ContexteAdmin = {
    roles: ['agent', 'customer'],
    agence: { kind: 'standard' },
    // Ce que `/api/me/capabilities` rend à un délégataire `agency_admin` (mesuré, P148.01).
    capacites: ['team.invite', 'team.assign_role', 'team.suspend', 'agency.update_kyc', 'agency.update_billing'],
  };

  it("un délégataire agency_admin ouvre l'équipe, les rôles et le KYC, et rien que l'API lui refuse", () => {
    expect(accesDepuis(DELEGATAIRE)).toEqual({
      // TCK-2921 — et, agent de l'agence, les réglages de bail en lecture.
      chemins: ['/app/agency/team', '/app/agency/roles', '/app/agency/kyc', '/app/agency/lease-settings'],
      espaceIndividuel: false,
    });
  });

  it.each(['team.invite', 'team.assign_role', 'team.suspend'])(
    "un agent dont le rôle porte %s ouvre la section team (P148.02)",
    (capacite) => {
      const chemins = accesDepuis({ ...DELEGATAIRE, capacites: [capacite] }).chemins;
      expect(chemins).toContain('/app/agency/team');
      expect(chemins).not.toContain('/app/agency');
    },
  );

  it("l'exigence « standard » vaut aussi pour lui, et des capacités inconnues n'ouvrent rien", () => {
    expect(accesDepuis({ ...DELEGATAIRE, agence: { kind: 'individual' } }).chemins).toEqual(['/app/agency/kyc', '/app/agency/lease-settings']);
    // TCK-2921 — les réglages de bail ne tiennent à aucune capacité : seuls eux restent.
    expect(accesDepuis({ ...DELEGATAIRE, capacites: null }).chemins).toEqual(['/app/agency/lease-settings']);
  });

  it("une capacité qui n'ouvre aucune page ne lui ouvre rien (hors les réglages de bail, TCK-2921)", () => {
    expect(accesDepuis({ ...DELEGATAIRE, capacites: ['agency.update', 'leases.create'] }).chemins).toEqual(['/app/agency/lease-settings']);
  });
});

// TCK-2921 (ADR-0111, AC4) — les réglages de bail s'ouvrent au personnel de l'agence, agent compris,
// sans capacité ; ils ne font pas pour autant de lui un administrateur (entrée, menu, repli).
describe('pageAccessible — les réglages de bail ouverts au personnel (TCK-2921)', () => {
  const AGENT: ContexteAdmin = { roles: ['agent', 'customer'], agence: { kind: null }, capacites: [] };
  const reglages = PAGES_ADMIN.find((p) => p.chemin === '/app/agency/lease-settings')!;

  it('un agent rattaché à une agence ouvre les réglages de bail, et rien d’autre', () => {
    expect(accesDepuis(AGENT).chemins).toEqual(['/app/agency/lease-settings']);
  });

  it('ni « Administration », ni entrée de menu, ni repli pour autant', () => {
    const acces = accesDepuis(AGENT);
    expect(entreeAdmin(acces)).toBeNull();
    expect(entreesDeMenu(acces)).toEqual([]);
    expect(liensDuProfil(acces)).toEqual([]);
    expect(cheminsDEntree(acces)).toEqual([]);
  });

  it('un admin garde son entrée : les réglages de bail ne la déplacent pas', () => {
    expect(cheminsDEntree(accesDepuis(STANDARD))).not.toContain('/app/agency/lease-settings');
    expect(entreeAdmin(accesDepuis(STANDARD))).toEqual({ href: '/app/agency/team', cle: 'sectionLabel' });
  });

  it('ni un agent sans agence, ni un bailleur, ni un client', () => {
    expect(pageAccessible(reglages, { ...AGENT, agence: null })).toBe(false);
    expect(pageAccessible(reglages, { roles: ['owner', 'customer'], agence: { kind: null }, capacites: [] })).toBe(false);
    expect(pageAccessible(reglages, { roles: ['customer'], agence: null, capacites: [] })).toBe(false);
  });

  it('la même règle sans fournisseur (contexte de repli, capacités inconnues)', () => {
    expect(pageAccessible(reglages, contexteDeRepli({ roles: ['agent', 'customer'], agencyId: 7 }))).toBe(true);
  });
});

describe('entreeAdmin', () => {
  it('solo : « Mon espace » vers sa première page', () => {
    expect(entreeAdmin(accesDepuis(SOLO))).toEqual({ href: '/app/agency', cle: 'mySpace' });
  });

  // TCK-647 — le tableau de bord a quitté la table : l'entrée mène à la première page restante.
  it('standard : « Administration » vers sa première page, /app/agency/team', () => {
    expect(entreeAdmin(accesDepuis(STANDARD))).toEqual({ href: '/app/agency/team', cle: 'sectionLabel' });
  });

  it('aucune page : aucune entrée', () => {
    expect(entreeAdmin({ chemins: [], espaceIndividuel: false })).toBeNull();
  });
});

describe('entreesDeMenu / liensDuProfil', () => {
  it("le menu du solo, sans la page qui n'a pas d'entrée (rapprochement)", () => {
    expect(entreesDeMenu(accesDepuis(SOLO)).map((e) => [e.chemin, e.cle])).toEqual([
      ['/app/agency', 'agency'],
      ['/app/agency/kyc', 'kyc'],
      ['/app/agency/billing', 'billing'],
      ['/app/agency/finances', 'finances'],
      ['/app/agency/integrations', 'integrations'],
    ]);
  });

  it('les liens du profil ne mènent qu’à des pages accessibles', () => {
    expect(liensDuProfil(accesDepuis(SOLO))).toEqual([{ chemin: '/app/agency', cle: 'manageAgency' }]);
    expect(liensDuProfil(accesDepuis(STANDARD))).toEqual([
      { chemin: '/app/agency', cle: 'manageAgency' },
      { chemin: '/app/agency/audit', cle: 'auditLog' },
    ]);
  });
});

describe('contexteDeRepli — ce que les composants client déduisent sans fournisseur', () => {
  it('pas d’agence : agence nulle, capacités inconnues', () => {
    expect(contexteDeRepli({ roles: ['agency_admin'], agencyId: null })).toEqual({
      roles: ['agency_admin'],
      agence: null,
      capacites: null,
    });
  });

  it('le kind vient du drapeau, et « inconnu » reste inconnu', () => {
    expect(contexteDeRepli({ roles: ['agency_admin'], agencyId: 7, agencyIsStandard: true }).agence)
      .toEqual({ kind: 'standard' });
    expect(contexteDeRepli({ roles: ['agency_admin'], agencyIsStandard: false }).agence)
      .toEqual({ kind: 'individual' });
    expect(contexteDeRepli({ roles: ['agency_admin'], agencyId: 7 }).agence).toEqual({ kind: null });
  });
});
