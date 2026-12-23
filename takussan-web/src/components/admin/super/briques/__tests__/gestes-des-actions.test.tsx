import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
// TCK-3083 — la page est serveur (garde, `<title>`) : le test monte sa liste client.
import { ListeDesAgences as SuperAdminAgenciesPage } from '@/components/admin/super/agences/ListeDesAgences';

/**
 * TCK-3037 (ADR-0142 § 2) — une action sans le geste de sa route n'est pas rendue (AC4), et les deux barres
 * d'onglets locales ont laissé la place à la brique (AC7).
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };

const api = doublerLApi();
api.parDefaut({ data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 15 } });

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

// TCK-3052 — le support lit la file de modération sans aucun geste de décision : le cas vit désormais avec la
// page refaite, `components/admin/super/moderation/__tests__/moderation-niveaux.test.tsx` (AC3), qui le remplace.

describe('AC7 — les barres d’onglets locales ont disparu', () => {
  it.each(['src/components/admin/super/radar/RadarNav.tsx', 'src/components/boost/admin/BoostsNav.tsx'])('%s n’existe plus', (fichier) => {
    expect(existsSync(join(process.cwd(), fichier))).toBe(false);
  });
});
