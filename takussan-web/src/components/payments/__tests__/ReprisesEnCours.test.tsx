import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { ReprisesEnCours } from '../ReprisesEnCours';

/** TCK-4012 (P346.04 ; ADR-0039, point 2.9) — lire ce qu'un bailleur doit encore, et le solder avec une note. */
const api = doublerLApi();

const REPRISE = {
  id: 12, landlord_id: 42, landlord_name: 'Awa Diop', source_payout_id: 31, part: 'payment',
  lease_reference: 'BAIL-7', booking_reference: null, property_title: 'Villa Almadies',
  refunded_at: '2026-10-20T11:00:00+00:00', amount: 135000, remaining: 45000, currency: 'XOF',
  held_by_payout: false, abilities: { settle: true },
};
const page = (...data: object[]) => ({ data, meta: { total: data.length, per_page: 20, current_page: 1, last_page: 1 } });
const sansEspaces = (el: HTMLElement) => (el.textContent ?? '').replace(/\s/g, '');

async function ouvrirLeSolde(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Solder la reprise de Awa Diop' }));
  return screen.findByRole('dialog', { name: 'Solder la reprise' });
}

describe('ReprisesEnCours', () => {
  it('dit ce que le bailleur doit encore, et ne le solde qu’avec une note', async () => {
    api.sur('GET', '/api/payout-clawbacks', page(REPRISE));
    api.sur('POST', '/api/payout-clawbacks/12/settle', { data: { id: 12, settled_amount: 45000 } });
    const user = userEvent.setup();
    rendre(<ReprisesEnCours />);

    const ligne = await screen.findByRole('listitem');
    expect(sansEspaces(ligne)).toContain('Restedû:45000');
    expect(sansEspaces(ligne)).toContain('sur135000');
    expect(ligne).toHaveTextContent('Villa Almadies');

    const dialogue = await ouvrirLeSolde(user);
    expect(sansEspaces(dialogue)).toContain('AwaDiopnedevraplus45000');
    const confirmer = within(dialogue).getByRole('button', { name: 'Solder' });
    await user.type(within(dialogue).getByLabelText('Référence du règlement reçu, ou motif'), '   ');
    expect(confirmer).toBeDisabled();
    await user.type(within(dialogue).getByLabelText('Référence du règlement reçu, ou motif'), 'Virement VIR-12 ');

    api.sur('GET', '/api/payout-clawbacks', page());
    await user.click(confirmer);
    await api.auRepos();
    expect(api.appels('/api/payout-clawbacks/12/settle').map((a) => a.corps)).toEqual([{ note: 'Virement VIR-12' }]);
    expect(screen.queryByRole('heading', { name: 'Reprises en cours' })).not.toBeInTheDocument();
  });

  it('ne propose pas de solder une reprise qu’un reversement pas encore versé retient', async () => {
    api.sur('GET', '/api/payout-clawbacks', page({ ...REPRISE, held_by_payout: true, abilities: { settle: false } }));
    rendre(<ReprisesEnCours />);
    expect(await screen.findByText('Un reversement pas encore versé en retient une part.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('garde la note et dit le refus de l’API', async () => {
    api.sur('GET', '/api/payout-clawbacks', page(REPRISE));
    api.sur('POST', '/api/payout-clawbacks/12/settle', { message: 'Cette reprise n’est plus due.', code: 'payout.clawback_not_due' }, 422);
    const user = userEvent.setup();
    rendre(<ReprisesEnCours />);
    const dialogue = await ouvrirLeSolde(user);
    await user.type(within(dialogue).getByRole('textbox'), 'Reçu');
    await user.click(within(dialogue).getByRole('button', { name: 'Solder' }));
    expect(await within(dialogue).findByRole('alert')).toHaveTextContent('Cette reprise n’est plus due.');
    expect(within(dialogue).getByRole('textbox')).toHaveValue('Reçu');
  });

  it('n’affiche rien sans reprise, et dit une lecture en panne', async () => {
    api.sur('GET', '/api/payout-clawbacks', page());
    const { unmount } = rendre(<ReprisesEnCours />);
    await api.auRepos();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    unmount();
    api.sur('GET', '/api/payout-clawbacks', { message: 'panne' }, 500);
    rendre(<ReprisesEnCours />);
    expect(await screen.findByText("Les reprises en cours n'ont pas pu être lues.")).toBeInTheDocument();
  });

  it('P351.01 — nomme la commission due sur une somme que le bailleur a reçue lui-même', async () => {
    api.sur('GET', '/api/payout-clawbacks', page({ ...REPRISE, part: 'commission', source_payout_id: null }));
    rendre(<ReprisesEnCours />);
    expect(await screen.findByText(/Villa Almadies · commission d'une somme reçue par le bailleur le/)).toBeInTheDocument();
  });
});
