/**
 * TCK-3073 (AC1, décision 2a) — « Tâches en échec sur 24 h » : le nombre se lit à tous les niveaux, le LIEN vers les
 * tâches en échec n'existe qu'au `super_admin`. Un `viewer` ou un `support` ne clique plus sur un chiffre qui mène à
 * « Réservé ».
 */
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { VIEWER, SUPPORT } from '@/components/layout/__tests__/niveaux-de-console';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { PlatformHealth } from '@/types/super-admin';

import { HealthDashboard } from '../system-health';

const api = doublerLApi();

const A = '2026-12-03T10:00:00.000Z';
const SANTE: PlatformHealth = {
  db: { status: 'ok', latency_ms: 3, checked_at: A },
  cache: { status: 'ok', value: 'ok', checked_at: A },
  storage: { status: 'ok', value: 'ok', checked_at: A },
  mail: { status: 'ok', driver: 'smtp', checked_at: A },
  sms: { status: 'ok', driver: 'mtarget', checked_at: A },
  queue: { status: 'ok', pending: 0, processing: 0, failed_24h: 4, oldest_pending_seconds: 0, checked_at: A },
  status: 'ok',
  generated_at: A,
};

async function monter(gestes: PlatformAbilities) {
  api.sur('GET', '/api/admin/health', { data: SANTE });
  const rendu = rendre(<HealthDashboard />, { gestes });
  expect(await screen.findByText('Tâches en échec sur 24 h')).toBeInTheDocument();
  expect(await screen.findByText('4')).toBeInTheDocument();
  return rendu;
}

describe('Santé · État — le geste avant le lien (TCK-3073, AC1)', () => {
  it.each([
    ['viewer', VIEWER],
    ['support', SUPPORT],
  ])('%s : le nombre est rendu, aucun lien vers les tâches en échec', async (_, gestes) => {
    const { container } = await monter(gestes);
    expect(container.querySelector('a[href*="/system/jobs"]')).toBeNull();
  });

  it('super_admin : la tuile mène aux tâches en échec', async () => {
    const { container } = await monter(SUPER_ADMIN);
    expect(container.querySelector('a[href="/super-admin/system/jobs"]')).not.toBeNull();
  });
});
