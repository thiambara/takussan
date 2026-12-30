import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';

/**
 * TCK-3510 (P286.12) — l'agence illisible n'a pas de nom : la phrase d'accueil s'en passe, et n'écrit jamais « — ».
 */
const agence = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }), redirect: vi.fn() }));
vi.mock('@/app/actions/auth', () => ({
  getMeAction: async () => ({ id: 1, first_name: 'Awa', roles: ['agency_admin'], agency_id: 7 }),
}));
vi.mock('@/app/actions/admin-agency', () => ({ fetchAgencyAction: () => agence() }));
vi.mock('@/app/actions/security', () => ({ twoFactorEnableAction: vi.fn(), twoFactorConfirmAction: vi.fn() }));
vi.mock('@/components/onboarding/OnboardingShell', () => ({
  OnboardingShell: ({ children }: { children: React.ReactNode }) => children,
}));

const { default: Page } = await import('../page');

describe('/onboarding/agency-admin — le nom de l’agence', () => {
  beforeEach(() => agence.mockReset());

  it('l’agence lue est nommée', async () => {
    agence.mockResolvedValue({ ok: true, data: { id: 7, name: 'Dakar Immo' } });
    render(withIntl(await Page()));
    expect(screen.getByText(/^L’espace de Dakar Immo est prêt\./)).toBeInTheDocument();
  });

  it('l’agence en 500 : une phrase sans nom, jamais « — »', async () => {
    agence.mockResolvedValue({ ok: false, status: 500, message: 'Server Error' });
    const { container } = render(withIntl(await Page()));
    expect(screen.getByText(/^Votre espace est prêt\./)).toBeInTheDocument();
    expect(container).not.toHaveTextContent('—');
    expect(screen.getByRole('button', { name: /Continuer/ })).toBeInTheDocument();
  });
});
