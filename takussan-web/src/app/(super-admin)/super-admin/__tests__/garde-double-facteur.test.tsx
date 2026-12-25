import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { User } from '@/types/user';

/**
 * TCK-589 — AC7 : la console de la plateforme ne s'ouvre pas sans second facteur, ni après une
 * réinitialisation par le support. Le layout est EXÉCUTÉ ; `redirect` lève, comme le vrai.
 */
const redirect = vi.fn((url: string) => {
  const e = new Error(`NEXT_REDIRECT:${url}`) as Error & { digest?: string };
  e.digest = `NEXT_REDIRECT;replace;${url};307;`;
  throw e;
});
const getMeAction = vi.fn();
const fetchPlatformAbilities = vi.fn();

vi.mock('next/navigation', () => ({ redirect: (url: string) => redirect(url) }));
// TCK-600 — la console lit avec le jeton de l'OPÉRATEUR, même pendant une impersonation.
vi.mock('@/app/actions/auth', () => ({ getMeOperateurAction: () => getMeAction() }));
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton' }));
vi.mock('@/i18n/messages', () => ({ messagesPour: async () => ({}) }));
vi.mock('@/i18n/IntlProvider', () => ({ IntlProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/layout/SuperAdminShell', () => ({ SuperAdminShell: () => null }));
vi.mock('@/components/auth/GardeDoubleFacteur', () => ({ GardeDoubleFacteur: () => null }));
// TCK-1203 — l'entrée refusée faute de second facteur rend cette page au lieu de la console.
const EntreeConsoleDoubleFacteur = vi.fn(() => null);
// P316.04 (TCK-3720) — dix codes refusés à l'entrée ferment la session : l'écran le dit, et mène à la connexion.
const SessionOuverte = vi.fn(() => null);
vi.mock('@/components/auth/SessionOuverte', () => ({ SessionOuverte }));
vi.mock('@/components/auth/EntreeConsoleDoubleFacteur', () => ({ EntreeConsoleDoubleFacteur }));
// TCK-600 (ADR-0047) — l'entrée de la console se juge sur le geste `platform.console.access`.
vi.mock('@/lib/platform-abilities', async (original) => ({
  ...(await original<typeof import('@/lib/platform-abilities')>()),
  fetchPlatformAbilities: () => fetchPlatformAbilities(),
}));

const { default: SuperAdminLayout } = await import('../layout');

function superAdmin(champs: Partial<User>): User {
  return { id: 1, roles: ['super_admin'], two_factor_enabled: true, force_2fa_at_first_login: false, ...champs } as User;
}

async function destination(user: User): Promise<string | null> {
  getMeAction.mockResolvedValue(user);
  try {
    await SuperAdminLayout({ children: null });
    return null;
  } catch (e) {
    return String((e as Error).message).replace('NEXT_REDIRECT:', '');
  }
}

describe('layout super-admin — second facteur exigé (AC7)', () => {
  beforeEach(() => {
    redirect.mockClear();
    fetchPlatformAbilities.mockResolvedValue({ level: 'super_admin', abilities: ['platform.console.access'] });
  });

  it('sans second facteur → enrôlement', async () => {
    expect(await destination(superAdmin({ two_factor_enabled: false }))).toBe('/onboarding/securite');
  });

  it('second facteur réinitialisé par le support → enrôlement', async () => {
    expect(await destination(superAdmin({ force_2fa_reconfigure: true }))).toBe('/onboarding/securite');
  });

  it('coopté pas encore enrôlé → son propre parcours, comme avant', async () => {
    expect(await destination(superAdmin({ roles: [], two_factor_enabled: false, force_2fa_at_first_login: true }))).toBe(
      '/onboarding/super-admin',
    );
  });

  it('en règle → la console se rend', async () => {
    expect(await destination(superAdmin({}))).toBeNull();
  });
});

describe('layout super-admin — entrée par le geste, pas par le rôle (TCK-600)', () => {
  beforeEach(() => {
    redirect.mockClear();
  });

  it('un viewer, sans le rôle `super_admin`, entre dans la console', async () => {
    fetchPlatformAbilities.mockResolvedValue({ level: 'viewer', abilities: ['platform.console.access'] });
    expect(await destination(superAdmin({ roles: ['customer'] }))).toBeNull();
  });

  it('sans opérateur actif (403 de l’API) → /app, même avec le rôle `super_admin` dans la session', async () => {
    fetchPlatformAbilities.mockResolvedValue(null);
    expect(await destination(superAdmin({}))).toBe('/app');
  });
});

describe('layout super-admin — entrée refusée faute de second facteur (TCK-1203)', () => {
  beforeEach(() => {
    redirect.mockClear();
  });

  async function rendu(code: 'two_factor_required' | 'two_factor_step_up_required') {
    fetchPlatformAbilities.mockResolvedValue({ doubleFacteur: code });
    getMeAction.mockResolvedValue(superAdmin({ roles: ['customer'], two_factor_enabled: false }));
    const arbre = (await SuperAdminLayout({ children: null })) as React.ReactElement<{
      children: React.ReactElement<{ children: React.ReactElement<{ code: string }> }>;
    }>;
    expect(arbre.props.children.type).toBe(SessionOuverte);
    return arbre.props.children.props.children;
  }

  it('un viewer sans 2FA : l’enrôlement lui est demandé, il ne repart pas vers /app', async () => {
    const page = await rendu('two_factor_required');
    expect(redirect).not.toHaveBeenCalled();
    expect(page.type).toBe(EntreeConsoleDoubleFacteur);
    expect(page.props.code).toBe('two_factor_required');
  });

  it('un jeton qui n’a pas vu le second facteur : le code lui est demandé', async () => {
    const page = await rendu('two_factor_step_up_required');
    expect(redirect).not.toHaveBeenCalled();
    expect(page.type).toBe(EntreeConsoleDoubleFacteur);
    expect(page.props.code).toBe('two_factor_step_up_required');
  });

  it('TCK-3040 — le niveau de l’appelant, joint au refus, est passé à l’écran ; avec qui est connecté', async () => {
    fetchPlatformAbilities.mockResolvedValue({ doubleFacteur: 'two_factor_step_up_required', niveau: 'support' });
    getMeAction.mockResolvedValue(superAdmin({ roles: [], first_name: 'Awa', last_name: 'Ndiaye', email: 'awa@takussan.sn' }));
    const arbre = (await SuperAdminLayout({ children: null })) as React.ReactElement<{
      children: React.ReactElement<{
        children: React.ReactElement<{ niveau?: string; compte?: { nom: string; email: string | null } }>;
      }>;
    }>;
    const ecran = arbre.props.children.props.children;
    expect(ecran.props.niveau).toBe('support');
    expect(ecran.props.compte).toEqual({ nom: 'Awa Ndiaye', email: 'awa@takussan.sn' });
  });
});
