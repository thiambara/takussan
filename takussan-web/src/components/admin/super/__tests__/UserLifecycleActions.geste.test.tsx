import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import { UserLifecycleActions } from '@/components/admin/super/UserLifecycleActions';

/**
 * TCK-3087, TCK-3037 — le dialogue d'un geste grave juge LUI-MÊME son geste (`useAutorisation`) : l'appelant qui le
 * monte avec une action que l'opérateur ne porte pas n'ouvre rien. Le menu « ⋯ » filtre déjà ; ce test garde la
 * seconde ligne, pour qu'un appelant neuf ne puisse pas la court-circuiter.
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

// La matrice de l'ADR-0047 : le support porte `users.block`, jamais `users.erase`.
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.users.view', 'platform.users.support', 'platform.users.block'],
};

function monter(gestes: PlatformAbilities, action: 'block' | 'erase') {
  return rendre(
    <ToastProvider>
      <UserLifecycleActions userId={2} action={action} onClose={() => {}} />
    </ToastProvider>,
    { compte: { utilisateur: { id: 1, roles: [] } }, gestes },
  );
}

describe('UserLifecycleActions — le geste jugé par le dialogue', () => {
  it('support : « effacer » n’ouvre aucun dialogue', () => {
    monter(SUPPORT, 'erase');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('support : « bloquer » ouvre son dialogue', async () => {
    monter(SUPPORT, 'block');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('super_admin : « effacer » ouvre son dialogue', async () => {
    monter(SUPER_ADMIN, 'erase');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
