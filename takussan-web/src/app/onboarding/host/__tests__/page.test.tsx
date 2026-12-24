import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';

/**
 * TCK-3384 (P286.03) — l'assistant de l'hôte crée une agence personnelle : il ne s'ouvre qu'à qui n'en a PAS, ce que
 * seule une lecture réussie des profils établit. Page exécutée ; `redirect` lève.
 */
const refresh = vi.fn();
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
  useRouter: () => ({ refresh }),
}));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getToken: async () => 'jeton' }));
const profils = vi.hoisted(() => ({ reponse: null as unknown }));
vi.mock('@/app/actions/profiles', () => ({ getMyProfilesAction: async () => profils.reponse }));
vi.mock('@/components/onboarding/OnboardingShell', () => ({
  OnboardingShell: ({ title, children }: { title?: string; children: ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
vi.mock('@/components/onboarding/HostIndividualWizard', () => ({ HostIndividualWizard: () => <p>assistant</p> }));

const { default: Page } = await import('../page');
const monter = async () => render(withIntl(await Page()));

beforeEach(() => refresh.mockReset());

describe('/onboarding/host', () => {
  it('aucun profil d’agence : l’assistant', async () => {
    profils.reponse = { ok: true, data: { data: [{ type: 'service_provider', agency_id: null }] } };
    await monter();
    expect(screen.getByText('assistant')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('un profil d’agence : la création d’un bien, jamais l’assistant', async () => {
    profils.reponse = { ok: true, data: { data: [{ type: 'agent', agency_id: 7 }] } };
    await expect(monter()).rejects.toThrow('NEXT_REDIRECT /app/properties/new');
  });

  it('profils illisibles : ni assistant ni redirection, l’échec et « Réessayer »', async () => {
    profils.reponse = { ok: false, message: 'panne', status: 500 };
    await monter();
    expect(screen.queryByText('assistant')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Publier votre premier bien' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Une erreur est survenue');
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
