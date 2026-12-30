import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ContexteGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { rendre } from '@/test/rendu';

import { TwoFactorSection } from '../security/TwoFactorSection';

/** TCK-3998 (P340.08, 3) — le secret du nouvel appareil a expiré : en générer un autre, sans tout reprendre ni alléger la preuve. */
const actions = vi.hoisted(() => ({ activer: vi.fn(), confirmer: vi.fn() }));
vi.mock('@/app/actions/security', () => ({
  twoFactorEnableAction: actions.activer,
  twoFactorConfirmAction: actions.confirmer,
  twoFactorDisableAction: vi.fn(),
  twoFactorRegenerateAction: vi.fn(),
}));

const secret = (valeur: string) => ({ ok: true, data: { secret: valeur, qr_url: 'otpauth://totp/x' } });
const NOUVEAU = 'Générer un nouveau secret';

beforeEach(() => {
  actions.activer.mockReset().mockResolvedValue(secret('ANCIEN'));
  actions.confirmer.mockReset().mockResolvedValue({ ok: false, code: 'two_factor_renewal_missing', message: 'Ce secret a expiré.' });
});

async function confirmerUnRemplacement() {
  fireEvent.click(screen.getByRole('button', { name: "Remplacer l'appareil" }));
  fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
  await screen.findByText('ANCIEN');
  fireEvent.change(screen.getByLabelText('Code à 6 chiffres'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmer le nouvel appareil' }));
  await screen.findByRole('alert');
}

async function generer() {
  const bouton = screen.getByRole('button', { name: NOUVEAU });
  await waitFor(() => expect(bouton).toBeEnabled());
  fireEvent.click(bouton);
}

describe('TCK-3998 — le secret du nouvel appareil a expiré', () => {
  it('« Générer un nouveau secret » en montre un autre, le code à ressaisir', async () => {
    rendre(<TwoFactorSection enabled />);
    await confirmerUnRemplacement();
    actions.activer.mockResolvedValue(secret('NEUF'));
    await generer();

    expect(await screen.findByText('NEUF')).toBeInTheDocument();
    expect(screen.queryByText('ANCIEN')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Code à 6 chiffres')).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: NOUVEAU })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Confirmer le nouvel appareil' })).toBeInTheDocument();
  });

  it('un code faux ne propose pas de nouveau secret', async () => {
    actions.confirmer.mockResolvedValue({ ok: false, code: 'two_factor.code_invalid', message: 'Code invalide.' });
    rendre(<TwoFactorSection enabled />);
    await confirmerUnRemplacement();
    expect(screen.queryByRole('button', { name: NOUVEAU })).not.toBeInTheDocument();
  });

  it('la même preuve est demandée : la garde du second facteur, comme au premier secret', async () => {
    const demander = vi.fn().mockResolvedValue(false);
    rendre(
      <ContexteGardeDoubleFacteur.Provider value={demander}>
        <TwoFactorSection enabled />
      </ContexteGardeDoubleFacteur.Provider>,
    );
    await confirmerUnRemplacement();
    actions.activer.mockResolvedValue({ ok: false, code: 'two_factor_step_up_required', message: 'Code requis.' });
    await generer();
    expect(await screen.findByText('Code requis.')).toBeInTheDocument();
    expect(demander).toHaveBeenCalledTimes(1);
    expect(screen.getByText('ANCIEN')).toBeInTheDocument();
  });
});
