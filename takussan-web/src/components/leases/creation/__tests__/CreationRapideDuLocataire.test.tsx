import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CustomerForm } from '@/components/customer-form/CustomerForm';
import { rendre } from '@/test/rendu';
import { CreationRapideDuLocataire } from '../CreationRapideDuLocataire';

/**
 * TCK-3890 (P332.04) — le locataire créé depuis le bail et la fiche complète jugent la même saisie de la même façon :
 * un téléphone ou un e-mail, sans quoi l'invitation que l'écran du bail annonce est refusée (`customer.invite_no_contact`).
 */
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));
const creer = vi.hoisted(() => vi.fn());
vi.mock('@/app/actions/dashboard-customers', () => ({ createCustomerAction: creer, updateCustomerAction: vi.fn() }));

const CONTACT_REQUIS = 'Renseignez au moins un e-mail ou un téléphone.';

interface Saisie {
  readonly telephone?: string;
  readonly email?: string;
}

async function saisir(ecran: 'bail' | 'fiche', { telephone, email }: Saisie) {
  const user = userEvent.setup();
  const onCree = vi.fn();
  if (ecran === 'bail') {
    rendre(<CreationRapideDuLocataire onCree={onCree} onChoisi={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Nouveau locataire' }));
  } else {
    rendre(<CustomerForm mode="create" onSuccess={onCree} />);
  }
  await user.type(screen.getByLabelText(/^Prénom/), 'Awa');
  await user.type(screen.getByLabelText(/^Nom/), 'Diop');
  if (telephone) await user.type(screen.getByLabelText('Téléphone'), telephone);
  if (email) await user.type(screen.getByLabelText(/^E-?mail/), email);
  await user.click(screen.getByRole('button', { name: ecran === 'bail' ? 'Créer le locataire' : 'Créer le client' }));
  return onCree;
}

describe('la création rapide du locataire et la fiche complète', () => {
  beforeEach(() => {
    creer.mockReset();
    creer.mockResolvedValue({ ok: true, data: { id: 8, first_name: 'Awa', last_name: 'Diop' } });
  });

  describe.each(['bail', 'fiche'] as const)('depuis %s', (ecran) => {
    it('sans téléphone ni e-mail : rien ne part, et le champ dit ce qui manque', async () => {
      await saisir(ecran, {});

      expect(await screen.findByText(CONTACT_REQUIS)).toBeInTheDocument();
      expect(screen.getByLabelText(/^E-?mail/)).toHaveAccessibleDescription(CONTACT_REQUIS);
      expect(creer).not.toHaveBeenCalled();
    });

    it.each([
      ['le téléphone seul', { telephone: '771234567' }, { phone: '+221771234567' }],
      ['l’e-mail seul', { email: 'Awa.Diop@exemple.sn' }, { email: 'awa.diop@exemple.sn' }],
    ])('%s suffit', async (_cas, saisie, attendu) => {
      const onCree = await saisir(ecran, saisie);

      await waitFor(() => expect(onCree).toHaveBeenCalledTimes(1));
      expect(creer.mock.calls[0]![0]).toMatchObject({ first_name: 'Awa', last_name: 'Diop', ...attendu });
    });

    it('TCK-4097 — renvoyée après une réponse perdue, la fiche part sous la même clé', async () => {
      creer.mockResolvedValueOnce({ ok: false, message: 'La connexion a été interrompue.' });
      const onCree = await saisir(ecran, { telephone: '771234567' });
      await screen.findByText('La connexion a été interrompue.');
      await userEvent.click(screen.getByRole('button', { name: ecran === 'bail' ? 'Créer le locataire' : 'Créer le client' }));

      await waitFor(() => expect(onCree).toHaveBeenCalledTimes(1));
      const cles = creer.mock.calls.map((appel) => appel[2]);
      expect(cles[0]).toEqual(expect.any(String));
      expect(cles[1]).toBe(cles[0]);
    });

    it('un e-mail mal formé est refusé au champ', async () => {
      await saisir(ecran, { email: 'awa.diop' });

      await waitFor(() => expect(screen.getByLabelText(/^E-?mail/)).toBeInvalid());
      expect(creer).not.toHaveBeenCalled();
    });
  });
});
