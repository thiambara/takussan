import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import type { Profile, ProfileType } from '@/types/profile';

/**
 * TCK-589 — AC12 : les pages d'onboarding owner / agent / prestataire montent l'assistant sur le
 * profil que désigne le lien de reprise, sinon sur le premier profil À COMPLÉTER — jamais sur le
 * premier profil du type, déjà finalisé chez une autre agence. Pages EXÉCUTÉES ; `redirect` lève.
 */
const redirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const getMyProfilesAction = vi.fn();
const getSpAgenciesAction = vi.fn();

const refresh = vi.fn();

vi.mock('next/navigation', () => ({ redirect: (url: string) => redirect(url), useRouter: () => ({ refresh }) }));
vi.mock('next-intl/server', () => ({ getTranslations: async () => (cle: string) => cle }));
const session = vi.hoisted(() => ({ jeton: 'jeton' as string | undefined }));
vi.mock('@/lib/session', () => ({ getToken: async () => session.jeton }));
vi.mock('@/app/actions/profiles', () => ({ getMyProfilesAction: () => getMyProfilesAction() }));
vi.mock('@/app/actions/service-provider-onboarding', () => ({
  getSpAgenciesAction: () => getSpAgenciesAction(),
}));
// TCK-2613 — les pages agent et prestataire lisent l'API pour l'écran 2 (pièces, intervention, réglages) : hors
// ligne ici, chaque lecture échoue et l'assistant s'ouvre quand même.
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiRequest: async () => {
    throw new Error('hors ligne');
  },
}));
vi.mock('@/components/onboarding/OnboardingShell', () => ({
  OnboardingShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/onboarding/OwnerOnboardingWizard', () => ({
  OwnerOnboardingWizard: ({ ownerProfileId }: { ownerProfileId: number }) => <p>assistant {ownerProfileId}</p>,
}));
vi.mock('@/components/onboarding/AgentOnboardingWizard', () => ({
  AgentOnboardingWizard: ({ agentProfileId }: { agentProfileId: number }) => <p>assistant {agentProfileId}</p>,
}));
vi.mock('@/components/onboarding/ServiceProviderOnboardingWizard', () => ({
  ServiceProviderOnboardingWizard: ({ spProfileId }: { spProfileId: number }) => <p>assistant {spProfileId}</p>,
}));
vi.mock('@/components/onboarding/ServiceProviderMultiAgencyWelcome', () => ({
  ServiceProviderMultiAgencyWelcome: ({ spProfileId }: { spProfileId: number }) => <p>bienvenue {spProfileId}</p>,
}));

const { default: OwnerPage } = await import('../owner/page');
const { default: AgentPage } = await import('../agent/page');
const { default: SpPage } = await import('../service-provider/page');

const profil = (type: ProfileType, numeric_id: number, status: string, agency_id: number): Profile => ({
  id: `${type}:${numeric_id}`,
  type,
  numeric_id,
  agency_id,
  status,
  created_at: null,
});

type Page = (props: { searchParams: Promise<Record<string, string>> }) => Promise<React.ReactElement>;

const CAS: ReadonlyArray<readonly [string, ProfileType, string, Page]> = [
  ['bailleur', 'owner', 'owner', OwnerPage as unknown as Page],
  ['agent', 'agent', 'agent', AgentPage as unknown as Page],
  ['prestataire', 'service_provider', 'sp', SpPage as unknown as Page],
];

const CHEMINS: Readonly<Record<string, string>> = {
  owner: '/onboarding/owner',
  agent: '/onboarding/agent',
  sp: '/onboarding/service-provider',
};

async function monter(page: Page, params: Record<string, string>): Promise<string> {
  try {
    render(await page({ searchParams: Promise.resolve(params) }));
  } catch (e) {
    return (e as Error).message;
  }
  return screen.getByText(/^assistant|^bienvenue/).textContent ?? '';
}

beforeEach(() => {
  session.jeton = 'jeton';
  redirect.mockClear();
  refresh.mockClear();
  getSpAgenciesAction.mockResolvedValue({ ok: true, data: { data: [] } });
});

describe.each(CAS)('reprise de l’onboarding %s (AC12)', (_nom, type, param, page) => {
  it('deux profils (actif chez A, à compléter chez B) : le lien de reprise monte B', async () => {
    getMyProfilesAction.mockResolvedValue({
      ok: true,
      data: { data: [profil(type, 11, 'active', 1), profil(type, 22, 'draft', 2)] },
    });
    expect(await monter(page, { [param]: '22' })).toBe('assistant 22');
  });

  it('sans paramètre aussi : le profil à compléter, pas le premier du type', async () => {
    getMyProfilesAction.mockResolvedValue({
      ok: true,
      data: { data: [profil(type, 11, 'active', 1), profil(type, 22, 'draft', 2)] },
    });
    expect(await monter(page, {})).toBe('assistant 22');
  });

  it('un paramètre qui ne désigne aucun profil du compte retombe sur le profil à compléter', async () => {
    getMyProfilesAction.mockResolvedValue({
      ok: true,
      data: { data: [profil(type, 11, 'active', 1), profil(type, 22, 'draft', 2)] },
    });
    expect(await monter(page, { [param]: '999' })).toBe('assistant 22');
  });

  it('rien à compléter : /app', async () => {
    getMyProfilesAction.mockResolvedValue({ ok: true, data: { data: [profil(type, 11, 'active', 1)] } });
    expect(await monter(page, {})).toBe('NEXT_REDIRECT:/app');
  });

  // TCK-3380 (P286.01) — une panne n'est pas « rien à compléter » : `/app` perdait le lien de l'invitation.
  it('profils illisibles : la page reste, le dit, et « Réessayer » la relit sans quitter le lien', async () => {
    getMyProfilesAction.mockResolvedValue({ ok: false, message: 'panne', status: 500 });
    render(withIntl(await page({ searchParams: Promise.resolve({ [param]: '22' }) })));
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Une erreur est survenue');
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('session refusée (401) : la sortie de session, pas un « Réessayer » sans effet', async () => {
    getMyProfilesAction.mockResolvedValue({ ok: false, message: 'expirée', status: 401 });
    expect(await monter(page, { [param]: '22' })).toBe(
      `NEXT_REDIRECT:/api/auth/session-expired?redirect=${encodeURIComponent(`${CHEMINS[param]}?${param}=22`)}`,
    );
  });

  // P305.03 — le lien de l'invitation, ouvert sans session, perdait le profil qu'il nomme.
  it('sans session : la connexion ramène à la page AVEC le profil du lien', async () => {
    session.jeton = undefined;
    const connexion = (retour: string) => `NEXT_REDIRECT:/auth/login?redirect=${encodeURIComponent(retour)}`;
    expect(await monter(page, { [param]: '22' })).toBe(connexion(`${CHEMINS[param]}?${param}=22`));
    expect(await monter(page, {})).toBe(connexion(CHEMINS[param]!));
    // Le paramètre vient de l'adresse : seul un identifiant passe.
    expect(await monter(page, { [param]: '22&redirect=//evil.tld' })).toBe(connexion(CHEMINS[param]!));
  });
});

it('prestataire existant rattaché à une nouvelle agence : le panneau multi-agences reste (TCK-262)', async () => {
  getMyProfilesAction.mockResolvedValue({
    ok: true,
    data: { data: [profil('service_provider', 11, 'active', 1)] },
  });
  getSpAgenciesAction.mockResolvedValue({ ok: true, data: { data: [{ id: 1 }, { id: 2 }] } });
  expect(await monter(SpPage as unknown as Page, {})).toBe('bienvenue 11');
});
