import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * TCK-3040 (ADR-0142 ; maquette `console-entree`, a, « Première activation ») — l'activation d'un opérateur coopté
 * nomme le niveau qu'elle ouvre (celui de l'invitation acceptée, rendu par `enroll`) et sa phrase d'aide ; elle ne
 * parle plus de « rôle super-admin ».
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
const actions = vi.hoisted(() => ({ enroll: vi.fn(), confirm: vi.fn() }));
vi.mock('@/app/actions/super-admin-cooptation', () => ({
  superAdminTwoFactorEnrollAction: () => actions.enroll(),
  superAdminTwoFactorConfirmAction: (code: string) => actions.confirm(code),
}));

doublerLApi();

const { SuperAdminOnboardingWizard } = await import('../SuperAdminOnboardingWizard');

const COMPTE = { utilisateur: { id: 9, roles: [] as string[] } };

function inscription(level: string | null | undefined) {
  return {
    ok: true,
    data: { secret: 'JBSWY3DPEHPK3PXP', qr_url: 'otpauth://x', qr_svg: null, recovery_codes: ['a1', 'b2'], level },
  };
}

async function commencer(level: string | null | undefined) {
  actions.enroll.mockResolvedValue(inscription(level));
  rendre(<SuperAdminOnboardingWizard email="ope@takussan.sn" />, { compte: COMPTE });
  await userEvent.setup().click(screen.getByRole('button', { name: 'Configurer maintenant' }));
  await screen.findByText('Scannez le QR code');
}

beforeEach(() => {
  actions.enroll.mockReset();
  actions.confirm.mockReset();
});

describe('<SuperAdminOnboardingWizard> — le niveau activé', () => {
  it('AC3 — coopté au niveau viewer : « Activation de votre accès Lecture à la console » et l’aide du niveau', async () => {
    await commencer('viewer');

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Activation de votre accès Lecture à la console');
    expect(screen.getByText(/Consulte la console, les rapports, la santé et les agences/)).toBeInTheDocument();
    expect(document.body.textContent ?? '').not.toMatch(/super-admin/i);
  });

  it('avant l’inscription, aucun niveau n’est deviné ; nulle part « super-admin »', () => {
    rendre(<SuperAdminOnboardingWizard email="ope@takussan.sn" />, { compte: COMPTE });

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Activation de votre accès à la console');
    expect(document.body.textContent ?? '').not.toMatch(/super-admin/i);
    expect(screen.getByText('Console')).toBeInTheDocument();
  });

  it('sans niveau dans la réponse (API plus ancienne) : le titre neutre, sans pastille', async () => {
    await commencer(undefined);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Activation de votre accès à la console');
    expect(document.querySelector('[data-niveau]')).toBeNull();
  });

  it('la confirmation ne parle plus d’un rôle attaché', async () => {
    await commencer('support');
    actions.confirm.mockResolvedValue({ ok: true, data: { enabled: true, role_attached: true, level: 'support' } });

    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox'));
    await user.type(screen.getByLabelText('Code à 6 chiffres'), '123456');
    await user.click(screen.getByRole('button', { name: 'Vérifier et activer' }));

    expect(await screen.findByText('Votre accès à la console est activé.')).toBeInTheDocument();
    expect(document.body.textContent ?? '').not.toMatch(/rôle/);
  });
});
