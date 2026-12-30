import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { LoyersManquants } from '../LoyersManquants';

vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: vi.fn() }) }));

const api = doublerLApi();
const MOIS = ['2026-06', '2026-07', '2026-08'];

describe('Émettre des loyers manquants (ADR-0152 § 5, TCK-3758)', () => {
  it('n’envoie que les mois cochés ; rien ne l’est d’avance', async () => {
    api.sur('POST', '/api/leases/42/missing-rents', { data: { payments_created: 2 } });
    const user = userEvent.setup();
    const fermer = vi.fn();
    rendre(<LoyersManquants leaseId={42} mois={MOIS} onFermer={fermer} />);

    expect(screen.getByRole('button', { name: 'Émettre' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'juin 2026' }));
    await user.click(screen.getByRole('checkbox', { name: 'août 2026' }));
    await user.click(screen.getByRole('button', { name: 'Émettre 2 loyers' }));

    await waitFor(() => expect(fermer).toHaveBeenCalledTimes(1));
    expect(api.appels('/api/leases/42/missing-rents')[0]!.corps).toEqual({ months: ['2026-06', '2026-08'] });
  });

  it('un refus se dit, et le dialogue reste', async () => {
    api.refuser('POST', '/api/leases/42/missing-rents', 422, { code: 'lease.month_not_missing', message: 'Relisez le bail.' });
    const user = userEvent.setup();
    const fermer = vi.fn();
    rendre(<LoyersManquants leaseId={42} mois={MOIS} onFermer={fermer} />);

    await user.click(screen.getByRole('checkbox', { name: 'juillet 2026' }));
    await user.click(screen.getByRole('button', { name: 'Émettre 1 loyer' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Relisez le bail.');
    expect(fermer).not.toHaveBeenCalled();
  });
});
