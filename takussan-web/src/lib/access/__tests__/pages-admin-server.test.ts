// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { User, UserRole } from '@/types/user';

/**
 * TCK-633 (lot B) — la garde des pages d'administration, sous `/app/agency/*` depuis TCK-649.
 *
 * Trois issues, et chacune a son test : la page s'ouvre ; la page est refusée et l'on va à la
 * PREMIÈRE page accessible (`/app` s'il n'y en a aucune) ; on n'a pas pu vérifier, et l'on va à
 * `/verification-indisponible` — jamais « non » déguisé.
 */
const getMe = vi.fn();
const resolveAgency = vi.fn();
const apiRequest = vi.fn();
const getToken = vi.fn();
const getActiveProfileId = vi.fn();

vi.mock('@/app/actions/auth', () => ({ getMeAction: () => getMe() }));
vi.mock('@/lib/session', () => ({
  getToken: () => getToken(),
  getActiveProfileId: () => getActiveProfileId(),
}));
vi.mock('@/lib/access/server-guards', () => ({
  ROUTE_VERIF_INDISPONIBLE: '/verification-indisponible',
  resolveAgencyOrNull: (...a: unknown[]) => resolveAgency(...a),
}));
vi.mock('@/lib/api', () => {
  class ApiError extends Error {
    constructor(
      public readonly status: number,
      public readonly data: unknown = null,
    ) {
      super(`API error ${status}`);
    }
  }
  return { ApiError, apiRequest: (...a: unknown[]) => apiRequest(...a) };
});
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error(`NEXT_REDIRECT ${url}`), { digest: `NEXT_REDIRECT;replace;${url};307;` });
  },
}));

const { ApiError } = await import('@/lib/api');
const { accesAdmin, capacitesAmorcees, capacitesDeLectureDuProfilActif, capacitesDuProfilActif, garderPageAdmin } = await import('../pages-admin-server');

const moi = (roles: UserRole[], agency_id: number | null = 7) =>
  ({ id: 1, roles, agency_id }) as unknown as User;

function capacites(liste: string[]) {
  apiRequest.mockResolvedValue({ data: { agency_id: 7, capabilities: liste } });
}

beforeEach(() => {
  vi.clearAllMocks();
  getToken.mockResolvedValue('jeton');
  getActiveProfileId.mockResolvedValue('agency_admin:12');
  resolveAgency.mockResolvedValue({ id: 7, kind: 'standard' });
  // TCK-1274 — un admin au rôle système : les capacités de lecture des rôles et du KYC comprises,
  // et celles du rapprochement et du journal (TCK-2260).
  capacites(['agency.update_billing', 'agency.update_kyc', 'team.assign_role', 'payments.reconcile', 'reports.view_agency']);
});

describe('garderPageAdmin — une page refusée renvoie à la première accessible', () => {
  it('un solo sur /app/agency/team est renvoyé vers /app/agency', async () => {
    getMe.mockResolvedValue(moi(['agency_admin', 'customer']));
    resolveAgency.mockResolvedValue({ id: 7, kind: 'individual' });
    await expect(garderPageAdmin('/app/agency/team')).rejects.toThrow(/^NEXT_REDIRECT \/app\/agency$/);
  });

  // TCK-649, AC3 — l'exemple du ticket : `/app/agency/roles` refusé à l'admin d'une agence
  // `individual` renvoie vers SA première page accessible. Le 307 tient à l'absence de toute
  // frontière de suspension au-dessus de la page (`etats-de-route.test.ts`).
  it('AC3 — un solo sur /app/agency/roles est renvoyé vers /app/agency, sa première page', async () => {
    getMe.mockResolvedValue(moi(['agency_admin', 'owner', 'customer']));
    resolveAgency.mockResolvedValue({ id: 7, kind: 'individual' });
    await expect(garderPageAdmin('/app/agency/roles')).rejects.toMatchObject({
      digest: 'NEXT_REDIRECT;replace;/app/agency;307;',
    });
  });

  it("un solo ouvre /app/agency, sans qu'on lise ni son agence ni ses capacités", async () => {
    getMe.mockResolvedValue(moi(['agency_admin']));
    await expect(garderPageAdmin('/app/agency')).resolves.toBeUndefined();
    expect(resolveAgency).not.toHaveBeenCalled();
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it("un admin standard ouvre /app/agency/team, et l'agence est lue pour DÉCIDER", async () => {
    getMe.mockResolvedValue(moi(['agency_admin']));
    await expect(garderPageAdmin('/app/agency/team')).resolves.toBeUndefined();
    expect(resolveAgency).toHaveBeenCalledWith('jeton', 7, 'pages-admin', 'decision');
  });

  it('kind illisible : refus, vers une page qui ne l’exige pas', async () => {
    getMe.mockResolvedValue(moi(['agency_admin']));
    resolveAgency.mockResolvedValue(null);
    await expect(garderPageAdmin('/app/agency/audit')).rejects.toThrow(/^NEXT_REDIRECT \/app\/agency$/);
  });

  it('sans jeton : refus, comme un kind illisible (fail-closed)', async () => {
    getMe.mockResolvedValue(moi(['agency_admin']));
    getToken.mockResolvedValue(undefined);
    await expect(garderPageAdmin('/app/agency/team')).rejects.toThrow(/^NEXT_REDIRECT \/app\/agency$/);
    expect(resolveAgency).not.toHaveBeenCalled();
  });

  it("un compte sans aucune page d'admin est renvoyé vers /app", async () => {
    getMe.mockResolvedValue(moi(['owner', 'customer'], null));
    await expect(garderPageAdmin('/app/agency')).rejects.toThrow(/^NEXT_REDIRECT \/app$/);
  });

  it('ADR-0144 — un super-admin sans profil d’agence n’ouvre aucune page d’agence : renvoyé vers /app', async () => {
    getMe.mockResolvedValue(moi(['super_admin', 'customer'], null));
    for (const chemin of ['/app/agency/roles', '/app/agency/team', '/app/agency/audit', '/app/agency/billing'] as const) {
      await expect(garderPageAdmin(chemin)).rejects.toThrow(/^NEXT_REDIRECT \/app$/);
    }
  });
});

describe('garderPageAdmin — la capacité', () => {
  it('reversements : ouverts avec agency.update_billing, hint de profil transmis', async () => {
    getMe.mockResolvedValue(moi(['agency_admin']));
    await expect(garderPageAdmin('/app/agency/billing')).resolves.toBeUndefined();
    expect(apiRequest).toHaveBeenCalledWith('/api/me/capabilities', {
      token: 'jeton',
      activeProfileId: 'agency_admin:12',
    });
  });

  it('reversements : refusés sans la capacité', async () => {
    getMe.mockResolvedValue(moi(['agency_admin']));
    resolveAgency.mockResolvedValue({ id: 7, kind: 'individual' });
    capacites([]);
    await expect(garderPageAdmin('/app/agency/billing')).rejects.toThrow(/^NEXT_REDIRECT \/app\/agency$/);
  });

  it("capacités illisibles (500) : « je n'ai pas pu vérifier », pas « non »", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getMe.mockResolvedValue(moi(['agency_admin']));
    apiRequest.mockRejectedValue(new ApiError(500, null));
    await expect(garderPageAdmin('/app/agency/billing')).rejects.toThrow(
      /^NEXT_REDIRECT \/verification-indisponible$/,
    );
  });

  it('403 sur les capacités : un refus, silencieux', async () => {
    getMe.mockResolvedValue(moi(['agency_admin']));
    apiRequest.mockRejectedValue(new ApiError(403, null));
    // TCK-647 — la première page accessible n'est plus le tableau de bord, parti de la table.
    await expect(garderPageAdmin('/app/agency/billing')).rejects.toThrow(/^NEXT_REDIRECT \/app\/agency\/team$/);
  });
});

// TCK-1412 (P148.01, P148.02) — un profil sans rôle d'administration ouvre la page que sa capacité
// ouvre : la garde lit donc ses capacités, et ne le renvoie plus d'office.
describe('garderPageAdmin — un profil sans rôle d’admin, jugé par capacité (TCK-1412)', () => {
  it('un agent qui tient team.invite ouvre /app/agency/team, capacités lues avec le hint de profil', async () => {
    getMe.mockResolvedValue(moi(['agent', 'customer']));
    getActiveProfileId.mockResolvedValue('agent:4');
    capacites(['team.invite']);
    await expect(garderPageAdmin('/app/agency/team')).resolves.toBeUndefined();
    expect(apiRequest).toHaveBeenCalledWith('/api/me/capabilities', { token: 'jeton', activeProfileId: 'agent:4' });
    expect(resolveAgency).toHaveBeenCalled();
  });

  it('le même agent est renvoyé de /app/agency (aucune capacité ne l’ouvre) vers sa page', async () => {
    getMe.mockResolvedValue(moi(['agent', 'customer']));
    capacites(['team.invite']);
    await expect(garderPageAdmin('/app/agency')).rejects.toThrow(/^NEXT_REDIRECT \/app\/agency\/team$/);
  });

  it('un agent sans capacité qui ouvre une page est renvoyé vers /app', async () => {
    getMe.mockResolvedValue(moi(['agent', 'customer']));
    capacites(['leases.create']);
    await expect(garderPageAdmin('/app/agency/team')).rejects.toThrow(/^NEXT_REDIRECT \/app$/);
  });

  // TCK-2921 (ADR-0111) — les réglages de bail s'ouvrent au personnel, sans capacité ; ils ne servent
  // jamais de repli : un agent refusé ailleurs va sur /app, pas sur les réglages de bail.
  it('un agent sans capacité ouvre les réglages de bail (TCK-2921)', async () => {
    getMe.mockResolvedValue(moi(['agent', 'customer']));
    capacites(['leases.create']);
    await expect(garderPageAdmin('/app/agency/lease-settings')).resolves.toBeUndefined();
  });

  it('refusé sur /app/agency, il va sur /app — jamais sur les réglages de bail (TCK-2921)', async () => {
    getMe.mockResolvedValue(moi(['agent', 'customer']));
    capacites([]);
    await expect(garderPageAdmin('/app/agency')).rejects.toThrow(/^NEXT_REDIRECT \/app$/);
  });

  it("sans agence rattachée, rien n'est lu et rien ne s'ouvre", async () => {
    getMe.mockResolvedValue(moi(['customer'], null));
    expect((await accesAdmin(moi(['customer'], null))).chemins).toEqual([]);
    expect(apiRequest).not.toHaveBeenCalled();
  });
});

describe('accesAdmin', () => {
  it('rend les pages du solo et « espace individuel », agence lue pour AFFICHER', async () => {
    getMe.mockResolvedValue(moi(['agency_admin']));
    resolveAgency.mockResolvedValue({ id: 7, kind: 'individual' });
    expect(await accesAdmin()).toEqual({
      chemins: [
        '/app/agency',
        '/app/agency/kyc',
        '/app/agency/billing',
        '/app/agency/finances',
        '/app/agency/finances/reconciliation',
        '/app/agency/lease-settings',
        '/app/agency/integrations',
      ],
      espaceIndividuel: true,
    });
    expect(resolveAgency).toHaveBeenCalledWith('jeton', 7, 'pages-admin', 'affichage');
  });

  it("prend l'utilisateur qu'on lui passe, sans relire la session", async () => {
    await accesAdmin(moi(['agency_admin']));
    expect(getMe).not.toHaveBeenCalled();
  });
});

/**
 * TCK-1278 (P136.02) — la lecture des capacités du rendu, rendue au layout pour amorcer le cache du
 * navigateur. Seulement quand elle a RÉPONDU : un refus ou une panne n'amorce rien, et le navigateur
 * lit comme avant.
 */
describe('capacitesAmorcees (TCK-1278)', () => {
  it('un admin d’agence : la réponse de /api/me/capabilities, agence comprise, et son heure', async () => {
    apiRequest.mockResolvedValue({ data: { agency_id: 7, capabilities: ['invoices.create'] } });
    const avant = Date.now();
    const lecture = await capacitesAmorcees(moi(['agency_admin']));
    expect(lecture?.reponse).toEqual({
      agency_id: 7,
      capabilities: ['invoices.create'],
      reading_capabilities: ['invoices.create'],
    });
    expect(lecture?.lueA).toBeGreaterThanOrEqual(avant);
    expect(apiRequest).toHaveBeenCalledWith('/api/me/capabilities', { token: 'jeton', activeProfileId: 'agency_admin:12' });
  });

  it('ni un agent ni un super-admin sans profil d’admin : aucune lecture, rien à amorcer', async () => {
    expect(await capacitesAmorcees(moi(['agent', 'customer']))).toBeNull();
    expect(await capacitesAmorcees(moi(['super_admin', 'customer']))).toBeNull();
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it('un refus ou une panne : rien à amorcer', async () => {
    apiRequest.mockRejectedValueOnce(new ApiError(403, null));
    expect(await capacitesAmorcees(moi(['agency_admin']))).toBeNull();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    apiRequest.mockRejectedValueOnce(new ApiError(500, null));
    expect(await capacitesAmorcees(moi(['agency_admin']))).toBeNull();
  });

  it('les capacités de la garde restent celles de la même réponse', async () => {
    capacites(['agency.update_billing', 'agency.update_kyc', 'team.assign_role']);
    expect((await accesAdmin(moi(['agency_admin']))).chemins).toContain('/app/agency/billing');
  });
});

// TCK-3503 (P291.01 ; ADR-0048, amendement du 2026-12-24) — dans une agence suspendue, l'API rend sous
// `reading_capabilities` ce que `capabilities` a perdu.
describe('une agence suspendue se lit encore', () => {
  beforeEach(() => {
    getMe.mockResolvedValue(moi(['agency_admin']));
    apiRequest.mockResolvedValue({
      data: {
        agency_id: 7,
        capabilities: ['reports.export'],
        reading_capabilities: ['agency.update_billing', 'agency.update_kyc', 'team.assign_role', 'payments.reconcile', 'reports.view_agency'],
      },
    });
  });

  it.each(['/app/agency/roles', '/app/agency/kyc', '/app/agency/finances/reconciliation'] as const)('%s s’ouvre', async (chemin) => {
    await expect(garderPageAdmin(chemin)).resolves.toBeUndefined();
  });

  it('une page que l’ADR ne nomme pas garde sa règle', async () => {
    await expect(garderPageAdmin('/app/agency/audit')).rejects.toThrow(/NEXT_REDIRECT/);
  });

  it('les gestes et la lecture se demandent à part', async () => {
    expect(await capacitesDuProfilActif()).toEqual(['reports.export']);
    expect(await capacitesDeLectureDuProfilActif()).toContain('reports.view_agency');
  });
});
