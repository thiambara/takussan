/** P351.07 (ADR-0049, amendement du 2026-12-26) — l'administrateur complète la commission d'un bail activé par le bailleur. */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import fr from '@/messages/fr.json';
import type { LeaseWithRelations } from '@/lib/queries/leases';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { FeuilleDeLaCommission } from '../FeuilleDeLaCommission';

vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: vi.fn() }) }));

const api = doublerLApi();
const onFermer = vi.fn();
const T = fr.lease.fiche.commission;
const BAIL = { id: 7, agency_id: 3, currency: 'XOF', type: 'residential_rent' } as unknown as LeaseWithRelations;
const montant = () => screen.getByLabelText(new RegExp(`^${fr.lease.form.commission.titre}`));
const enregistrer = () => fireEvent.click(screen.getByRole('button', { name: T.enregistrer }));

beforeEach(() => {
  onFermer.mockReset();
  api.sur('GET', '/api/agencies/3/members', { data: [{ id: 55, first_name: 'Awa', last_name: 'Ndiaye' }], meta: { current_page: 1, last_page: 1, per_page: 100, total: 1 } });
  api.sur('PATCH', '/api/leases/7', { data: { id: 7 } });
});

describe('FeuilleDeLaCommission (P351.07)', () => {
  it('envoie la commission et l’agent choisi', async () => {
    const user = userEvent.setup();
    rendre(<FeuilleDeLaCommission lease={BAIL} onFermer={onFermer} />);
    await api.auRepos();
    fireEvent.change(montant(), { target: { value: '150000' } });
    await user.click(screen.getByRole('combobox', { name: T.agent }));
    await user.click(await screen.findByRole('option', { name: 'Awa Ndiaye' }));
    enregistrer();
    await waitFor(() => expect(onFermer).toHaveBeenCalledTimes(1));
    expect(api.appels('/api/leases/7').map((a) => [a.methode, a.corps])).toEqual([['PATCH', { commission_amount: 150000, agent_id: 55 }]]);
  });

  it('exige un montant, admet 0, et ne nomme aucun agent sans choix', async () => {
    rendre(<FeuilleDeLaCommission lease={BAIL} onFermer={onFermer} />);
    enregistrer();
    expect(await screen.findByText(fr.validation.lease.commissionRequired)).toBeInTheDocument();
    expect(api.appels('/api/leases/7')).toHaveLength(0);

    fireEvent.change(montant(), { target: { value: '0' } });
    enregistrer();
    await waitFor(() => expect(onFermer).toHaveBeenCalledTimes(1));
    expect(api.appels('/api/leases/7')[0]!.corps).toEqual({ commission_amount: 0 });
  });
});
