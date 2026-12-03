import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import type { AdminModerationItem } from '@/types/super-admin';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
// TCK-3083 — la page est serveur (garde, `<title>`) : le test monte sa liste client.
import { ListeDesAgences as SuperAdminAgenciesPage } from '@/components/admin/super/agences/ListeDesAgences';
import SuperAdminModerationPage from '@/app/(super-admin)/super-admin/moderation/page';

/**
 * TCK-3037 (ADR-0142 § 2) — une action sans le geste de sa route n'est pas rendue (AC4), et les deux barres
 * d'onglets locales ont laissé la place à la brique (AC7).
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: [...VIEWER.abilities, 'platform.users.view', 'platform.users.support', 'platform.users.block', 'platform.moderation.view', 'platform.search.global', 'platform.radar.operate'],
};
const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };

const ELEMENT: AdminModerationItem = {
  id: 'review:12',
  type: 'review',
  source_type: 'review',
  decisions: ['approve', 'hide', 'remove'],
  status: 'flagged',
  subject_type: 'review',
  subject_id: 12,
  subject: { id: 12, title: 'Avis injurieux', subtitle: 'Villa Almadies', href: '/super-admin/moderation?filter%5Btype%5D=review' },
  reporter: { id: 4, name: 'Awa Ndiaye', email: 'awa@example.test' },
  agency: { id: 2, name: 'Dakar Immo', slug: 'dakar-immo' },
  reason: 'Spam',
  reported_count: 2,
  suspicious: false,
  duplicate: null,
  claim: null,
  reported_at: new Date().toISOString(),
  created_at: new Date().toISOString(),
  age_minutes: 90,
} as AdminModerationItem;

const api = doublerLApi();
api.parDefaut({ data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 15 } });
api.sur('GET', '/api/admin/moderation', { data: [ELEMENT], meta: { total: 1, current_page: 1, last_page: 1, per_page: 20 } });

const monter = (ui: React.ReactElement, gestes: PlatformAbilities) =>
  rendre(<ToastProvider>{ui}</ToastProvider>, { compte: { utilisateur: { id: 1, roles: [] } }, gestes });

describe('AC4 — « Nouvelle agence » n’existe que pour le super_admin', () => {
  it('viewer : la liste se lit, le bouton n’existe pas', async () => {
    monter(<SuperAdminAgenciesPage />, VIEWER);
    await api.auRepos();
    expect(screen.queryByRole('button', { name: /Nouvelle agence/ })).toBeNull();
  });

  it('super_admin : le bouton est là', async () => {
    monter(<SuperAdminAgenciesPage />, SUPER);
    expect(await screen.findByRole('button', { name: /Nouvelle agence/ })).toBeInTheDocument();
  });
});

describe('AC4 — le support lit la file de modération, sans aucun geste de décision', () => {
  it('support : l’élément se lit et s’ouvre, sans case à cocher, prise en charge ni décision', async () => {
    const user = userEvent.setup();
    monter(<SuperAdminModerationPage />, SUPPORT);
    const table = await screen.findByTestId('moderation-queue-table');
    expect(within(table).getByText('Avis injurieux')).toBeInTheDocument();
    expect(within(table).queryByRole('checkbox')).toBeNull();

    await user.click(within(table).getByRole('button', { name: 'Traiter' }));
    const panneau = await screen.findByTestId('moderation-decision-panel');
    expect(within(panneau).getByText('Spam')).toBeInTheDocument();
    expect(within(panneau).queryAllByRole('button')).toEqual([]);
    expect(within(panneau).queryByRole('combobox')).toBeNull();
    expect(screen.queryByTestId('moderation-batch-bar')).toBeNull();
    await api.auRepos();
    expect(api.appels().filter((a) => a.methode !== 'GET')).toEqual([]);
  });

  it('super_admin : cases à cocher, prise en charge et décisions', async () => {
    const user = userEvent.setup();
    monter(<SuperAdminModerationPage />, SUPER);
    const table = await screen.findByTestId('moderation-queue-table');
    expect(within(table).getAllByRole('checkbox').length).toBeGreaterThan(0);
    await user.click(within(table).getByRole('button', { name: 'Traiter' }));
    const panneau = await screen.findByTestId('moderation-decision-panel');
    await waitFor(() => expect(within(panneau).getAllByRole('button')).toHaveLength(4));
  });
});

describe('AC7 — les barres d’onglets locales ont disparu', () => {
  it.each(['src/components/admin/super/radar/RadarNav.tsx', 'src/components/boost/admin/BoostsNav.tsx'])('%s n’existe plus', (fichier) => {
    expect(existsSync(join(process.cwd(), fichier))).toBe(false);
  });
});
