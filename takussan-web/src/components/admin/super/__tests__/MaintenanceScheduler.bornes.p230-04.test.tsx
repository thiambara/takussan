/**
 * P230.04 (TCK-2234) — la fenêtre de maintenance ne se programme plus dans le passé :
 * `StoreMaintenanceRequest` exige `starts_at` `after_or_equal:now` (TCK-218). Le début a pour `min`
 * l'instant présent, la fin le début choisi, à défaut l'instant présent. La primitive ne grise que
 * des JOURS (`date-time-picker.tsx`) : la minute en cours reste choisissable, et c'est le reste de
 * la piste.
 *
 * TCK-3074 — les champs vivent désormais dans la première étape de l'assistant (« Quand ») ; le test passe au harnais.
 */
process.env.TZ = 'Africa/Dakar';

import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PLATFORM_ABILITIES } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { MaintenanceConsole } from '../maintenance';

vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/system/maintenance' };
});

const api = doublerLApi();

async function monter(user: ReturnType<typeof userEvent.setup>) {
  api.sur('GET', '/api/admin/maintenance', {
    data: { active: false, show_banner: false, window: null, generated_at: '2026-10-25T10:00:00+00:00', current: null, history: [] },
  });
  rendre(<MaintenanceConsole />, {
    compte: { utilisateur: { id: 1, roles: ['super_admin'] } },
    gestes: { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] },
  });
  await user.click(await screen.findByRole('button', { name: 'Programmer une maintenance' }));
  await screen.findByTestId('assistant-maintenance');
}

async function ouvrir(user: ReturnType<typeof userEvent.setup>, id: string): Promise<HTMLElement> {
  await user.click(document.getElementById(id) as HTMLElement);
  const dialogues = await screen.findAllByRole('dialog');
  return dialogues[dialogues.length - 1];
}

describe('MaintenanceConsole — bornes de la fenêtre (P230.04)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-10-25T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('la veille est grisée dans le début et dans la fin', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await monter(user);

    const debut = await ouvrir(user, 'maintenance-start');
    expect(within(debut).getByRole('button', { name: /24 octobre 2026/i })).toBeDisabled();
    expect(within(debut).getByRole('button', { name: /25 octobre 2026/i })).toBeEnabled();
    await user.keyboard('{Escape}');

    const fin = await ouvrir(user, 'maintenance-end');
    expect(within(fin).getByRole('button', { name: /24 octobre 2026/i })).toBeDisabled();
    expect(within(fin).getByRole('button', { name: /25 octobre 2026/i })).toBeEnabled();
  });

  it('la fin commence au jour du début choisi', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await monter(user);

    const debut = await ouvrir(user, 'maintenance-start');
    await user.click(within(debut).getByRole('button', { name: /28 octobre 2026/i }));
    await user.keyboard('{Escape}');

    const fin = await ouvrir(user, 'maintenance-end');
    expect(within(fin).getByRole('button', { name: /27 octobre 2026/i })).toBeDisabled();
    expect(within(fin).getByRole('button', { name: /28 octobre 2026/i })).toBeEnabled();
  });
});
