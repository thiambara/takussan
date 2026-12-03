import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import SuperAdminUsersPage from '../page';

/**
 * TCK-3082 (ADR-0142 § 2) — « Impersonifier » n'est rendu que sur une ligne que l'API accepterait : ni l'opérateur
 * connecté, ni un opérateur (`super_admin`, ou `who` d'opérateur), ni un compte non `active` (AC4) ; le refus qui
 * reste (`impersonation.target_operator`) se lit traduit dans le dialogue, sans le `message` brut (AC5).
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const ligne = (id: number, nom: string, extra: Record<string, unknown> = {}) => ({
  id,
  first_name: nom,
  last_name: 'Test',
  full_name: `${nom} Test`,
  email: `${nom.toLowerCase()}@example.test`,
  phone: null,
  status: 'active',
  email_verified_at: null,
  two_factor_enabled: false,
  last_login_at: null,
  created_at: '2026-01-01T00:00:00+00:00',
  roles: [],
  agencies: [],
  who: [{ kind: 'tenant', agency: null, level: null }],
  ...extra,
});

const LIGNES = [
  // Chaque ligne n'est refusée que par UNE règle : une règle retirée rougit seule (ablation).
  ligne(1, 'Moi'),
  ligne(2, 'Patron', { roles: ['super_admin'] }),
  ligne(3, 'Support', { who: [{ kind: 'operator', agency: null, level: 'support' }] }),
  ligne(4, 'Bloque', { status: 'blocked' }),
  ligne(5, 'Locataire'),
];

const api = doublerLApi();
api.sur('GET', '/api/admin/users', { data: LIGNES, meta: { total: 5, current_page: 1, last_page: 1 } });
api.parDefaut({ data: [], meta: { total: 0, current_page: 1, last_page: 1 } });

const monter = () =>
  rendre(
    <ToastProvider>
      <SuperAdminUsersPage />
    </ToastProvider>,
    { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPER_ADMIN, url: '' },
  );

const ligneDe = (nom: string) => screen.getByText(`${nom} Test`).closest('tr') as HTMLElement;

describe('AC4 — « Impersonifier » filtré par l’objet', () => {
  it('absent sur sa propre ligne, une ligne super_admin, un opérateur et un compte bloqué ; présent sur une locataire active', async () => {
    monter();
    await screen.findByText('Locataire Test');
    for (const nom of ['Moi', 'Patron', 'Support', 'Bloque']) {
      expect(within(ligneDe(nom)).queryByRole('button', { name: /Impersonifier/ })).toBeNull();
    }
    expect(within(ligneDe('Locataire')).getByRole('button', { name: /Impersonifier/ })).toBeInTheDocument();
  });
});

describe('AC5 — le refus de la cible se lit traduit, sans `message` brut ni « Réessayer »', () => {
  it('`impersonation.target_operator` : le libellé du front dans le dialogue', async () => {
    api.refuser('POST', '/api/impersonation/start', 422, {
      code: 'impersonation.target_operator',
      message: 'MESSAGE BRUT DE L’API',
    });
    const user = userEvent.setup();
    monter();
    await screen.findByText('Locataire Test');
    await user.click(within(ligneDe('Locataire')).getByRole('button', { name: /Impersonifier/ }));
    await user.type(screen.getByTestId('impersonate-reason'), 'Vérifier un paiement signalé.');
    await user.type(screen.getByTestId('confirm-action-input'), 'CONSULTER');
    await user.click(screen.getByTestId('confirm-action-submit'));

    const dialogue = screen.getByRole('dialog');
    expect(
      await within(dialogue).findByText('Un opérateur de la plateforme ne peut pas être consulté en impersonation.'),
    ).toBeInTheDocument();
    expect(within(dialogue).queryByText('MESSAGE BRUT DE L’API')).toBeNull();
    expect(within(dialogue).queryByRole('button', { name: 'Réessayer' })).toBeNull();
    expect(api.appels('/api/impersonation/start')).toHaveLength(1);
  });
});
