/**
 * TCK-3070 (AC1b) — programmer et annuler une maintenance passent sous step-up (`ProtectedActions::STEP_UP`) : sur
 * l'écran tel qu'il est, un premier refus `two_factor_step_up_required` ouvre la boîte de code, puis le geste est
 * rejoué et réussit. Éprouvé avec la VRAIE garde et l'API doublée au niveau de `fetch`.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { GardeDoubleFacteur } from '@/components/auth/GardeDoubleFacteur';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { MaintenanceStatus } from '@/types/super-admin';

import { MaintenanceScheduler } from '../maintenance';

vi.mock('@/app/actions/security', () => ({ twoFactorEnableAction: vi.fn(), twoFactorConfirmAction: vi.fn() }));
// La primitive de date (bouton + popover) ramenée à un champ natif, comme dans `MaintenanceScheduler.test.tsx`.
vi.mock('@/components/ui/date-time-picker', () => ({
  DateTimePicker: ({ id, value, onValueChange }: { id?: string; value?: string; onValueChange: (v: string) => void }) => (
    <input id={id} type="datetime-local" value={value ?? ''} onChange={(e) => onValueChange(e.target.value)} />
  ),
}));

const api = doublerLApi();

const GESTE = '/api/admin/maintenance';
const STEP_UP = '/api/auth/two-factor/step-up';
const VIDE: MaintenanceStatus = { active: false, show_banner: false, window: null, generated_at: '2026-12-03T10:00:00.000Z' };
const PROGRAMMEE: MaintenanceStatus = {
  ...VIDE,
  window: {
    id: 1,
    starts_at: '2030-05-08T10:00:00.000Z',
    ends_at: '2030-05-08T11:00:00.000Z',
    mode: 'down',
    severity: 'interruption',
    messages: { fr: 'Maintenance planifiée' },
    banner_lead_minutes: 30,
  },
} as MaintenanceStatus;

/** Le geste refusé une fois pour le step-up, puis servi ; la preuve acceptée. */
function refuseUneFoisPuisSert(methode: 'POST' | 'DELETE', statut = 200) {
  let n = 0;
  api
    .sur(
      methode,
      GESTE,
      () => {
        n += 1;
        if (n === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
        return { data: VIDE };
      },
      statut,
    )
    .sur('POST', STEP_UP, { data: { valid_until: '2026-12-03T10:10:00Z' } });
}

async function prouver(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Code à 6 chiffres'), '123456');
  await user.click(screen.getByRole('button', { name: 'Confirmer' }));
}

describe('<MaintenanceScheduler> — sous step-up (TCK-3070)', () => {
  it('« Programmer » : refus step-up, boîte de code, puis rejeu réussi', async () => {
    refuseUneFoisPuisSert('POST', 201);
    const user = userEvent.setup();
    rendre(<GardeDoubleFacteur><MaintenanceScheduler status={VIDE} /></GardeDoubleFacteur>);

    await user.type(screen.getByLabelText(/Début/i), '2030-05-08T10:00');
    await user.type(screen.getByLabelText(/Fin/i), '2030-05-08T11:00');
    await user.click(screen.getByRole('button', { name: 'Programmer' }));
    await prouver(user);

    await waitFor(() => expect(api.appels(GESTE)).toHaveLength(2));
    expect(api.appels(STEP_UP)).toHaveLength(1);
    await api.auRepos();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('« Annuler la fenêtre » : refus step-up, boîte de code, puis rejeu réussi', async () => {
    refuseUneFoisPuisSert('DELETE');
    const user = userEvent.setup();
    rendre(<GardeDoubleFacteur><MaintenanceScheduler status={PROGRAMMEE} /></GardeDoubleFacteur>);

    await user.click(screen.getByRole('button', { name: 'Annuler la fenêtre' }));
    await prouver(user);

    await waitFor(() => expect(api.appels(GESTE)).toHaveLength(2));
    expect(api.appels(STEP_UP)).toHaveLength(1);
    await api.auRepos();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
