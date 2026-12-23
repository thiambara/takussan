/**
 * P228.04 (TCK-2216) — trois gestes de la console plateforme disent leur refus dans un
 * `role="alert"`, par `useMessageErreurApi()` (ADR-0019), comme les dialogues voisins des mêmes
 * fichiers : la bascule de session d'un drapeau, le test d'une intégration et
 * l'annulation d'une maintenance. (TCK-3039 : la suppression et le test d'une règle d'alerte sont éprouvés par
 * `alertes/__tests__/alertes.test.tsx`, avec la page qui les porte.)
 * Avant, chaque `useMutation` n'avait qu'un `onSuccess`, et l'écran ne lisait pas son erreur.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { overrideAdminFeatureFlag, testAdminIntegration } from '@/lib/queries/super-admin';
import type { AdminFeatureFlag } from '@/types/super-admin';
import { withIntl } from '@/test/intl';
import { SessionOverrideToggle } from '../feature-flags';
import { IntegrationTestButton } from '../integrations';

vi.mock('@/lib/queries/super-admin', () => ({
  cancelMaintenance: vi.fn(),
  createAlertRule: vi.fn(),
  deleteAlertRule: vi.fn(),
  overrideAdminFeatureFlag: vi.fn(),
  patchAdminFeatureFlag: vi.fn(),
  patchAlertRule: vi.fn(),
  scheduleMaintenance: vi.fn(),
  testAdminIntegration: vi.fn(),
  testAlertRule: vi.fn(),
}));

const MESSAGE_API = 'Refusé par l’API';
const refus = () => new ApiError(422, { message: MESSAGE_API });

function rendre(node: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(withIntl(<QueryClientProvider client={client}>{node}</QueryClientProvider>));
}

const drapeau: AdminFeatureFlag = {
  key: 'nouvelle_recherche',
  client_visible: true,
  enabled: false,
  segments: {},
  updated_at: null,
  enabled_for_me: false,
};

describe('console plateforme — les gestes refusés se disent (P228.04)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // TCK-3055 — l'arrêt refusé d'une annonce se lit sous sa ligne : `announcements-console.test.tsx` (P228.04).

  it('bascule de session d’un drapeau', async () => {
    vi.mocked(overrideAdminFeatureFlag).mockRejectedValue(refus());
    rendre(<SessionOverrideToggle flag={drapeau} />);

    // TCK-3075 — « Pour vous » : « Essayer pour moi ».
    await userEvent.click(screen.getByRole('button', { name: 'Essayer pour moi' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(MESSAGE_API);
  });

  it('test d’une intégration', async () => {
    vi.mocked(testAdminIntegration).mockRejectedValue(refus());
    rendre(<IntegrationTestButton integrationId={3} />);

    // TCK-3076 — « Tester la connexion », dans le panneau de l'intégration.
    await userEvent.click(screen.getByRole('button', { name: 'Tester la connexion' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(MESSAGE_API);
  });
  // TCK-3074 — l'annulation d'une maintenance se lit DANS son récapitulatif : `maintenance.test.tsx` (P228.04).
});
