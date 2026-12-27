/**
 * TCK-593 (passe 2, N2) — un checkout vit déjà à un autre montant : l'API rend 409 avec ce checkout,
 * et le sélecteur dit lequel et jusqu'à quand, au lieu d'un refus nu.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import fr from '@/messages/fr.json';
import { rememberProviderPreference } from '@/hooks/useInitiatePayment';
import { ApiError } from '@/lib/api';
import { PaymentProviderPicker } from '../PaymentProviderPicker';

let refus: ApiError | null = null;
const appels: Array<Record<string, unknown>> = [];
vi.mock('@/hooks/useInitiatePayment', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useInitiatePayment')>()),
  useInitiatePayment: () => ({
    mutateAsync: (variables: Record<string, unknown>) => {
      appels.push(variables);
      return refus ? Promise.reject(refus) : Promise.resolve({ data: {} });
    },
    isPending: false,
  }),
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ token: 'jeton' }) }));

const texte = (s: string | null | undefined) => (s ?? '').replace(/[\u00a0\u202f]/g, " ");

function rendre() {
  render(
    withIntl(
      <PaymentProviderPicker open onOpenChange={() => {}} paymentType="lease-payments" paymentId={12} currency="XOF" />,
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: new RegExp(fr.payments.gateway.picker.providers.wave) }));
  fireEvent.click(screen.getByRole('button', { name: fr.payments.gateway.picker.confirm }));
}

beforeEach(() => {
  refus = null;
  appels.length = 0;
});

function refuser(erreur: ApiError) {
  refus = erreur;
}

describe('PaymentProviderPicker — checkout déjà en cours (N2)', () => {
  it('dit le montant du checkout en cours et l’heure où réessayer', async () => {
    refuser(
      new ApiError(409, {
        message: 'Un paiement en ligne est en cours sur cette échéance : réessayez dans quelques minutes.',
        code: 'payment.checkout_in_progress',
        checkout: { amount: 150000, currency: 'XOF', provider: 'wave', retry_after: '2026-10-07T10:30:00+00:00' },
      }),
    );
    rendre();

    const alerte = texte((await screen.findByRole('alert')).textContent);
    expect(alerte).toContain('Un paiement en ligne de 150 000 F CFA est déjà en cours');
    expect(alerte).toContain('réessayez après 10:30');
  });

  it('bien supprimé (TCK-3245) : le client lit que le bien n’est plus disponible, pas la consigne de l’agence', async () => {
    refuser(new ApiError(422, { message: 'Refusez-la pour prévenir le client.', code: 'booking.property_deleted' }));
    rendre();

    const alerte = (await screen.findByRole('alert')).textContent;
    expect(alerte).toContain(fr.payments.gateway.bienSupprime);
    expect(alerte).not.toContain('Refusez-la');
  });

  it('un autre refus garde son message', async () => {
    refuser(new ApiError(409, { message: 'Ce paiement n’est plus payable en ligne.' }));
    rendre();

    expect(texte((await screen.findByRole('alert')).textContent)).toBe('Ce paiement n’est plus payable en ligne.');
  });
});

/**
 * TCK-1291 (P131.01) — sans adresse d'annulation, Wave et Orange Money ramenaient l'annulation ou
 * l'échec sur leur repli `…/app/payments/return?status=failed`, sans référence du paiement : la page
 * de retour rendait « Lien de retour incorrect ».
 */
describe('PaymentProviderPicker — adresses de retour', () => {
  it('envoie une adresse d’annulation qui porte la référence du paiement', async () => {
    rendre();
    await vi.waitFor(() => expect(appels).toHaveLength(1));

    const origine = window.location.origin;
    expect(appels[0]).toMatchObject({
      provider: 'wave',
      returnUrl: `${origine}/app/payments/return?status=pending&payment_type=lease-payments&payment_id=12`,
      cancelUrl: `${origine}/app/payments/return?status=failed&payment_type=lease-payments&payment_id=12`,
    });
  });
});

describe('PaymentProviderPicker — le moyen coché au départ (P356.07)', () => {
  const moyen = (cle: 'wave' | 'orange_money') => screen.getByRole('button', { name: new RegExp(fr.payments.gateway.picker.providers[cle]) });
  const ouvrir = (acceptes: readonly ('wave' | 'orange_money')[]) =>
    render(withIntl(<PaymentProviderPicker open onOpenChange={() => {}} paymentType="lease-payments" paymentId={12} currency="XOF" availableProviders={acceptes} />));

  beforeEach(() => rememberProviderPreference('wave'));
  afterEach(() => window.localStorage.clear());

  it('refusé par l’agence, le moyen retenu cède la place au premier accepté', () => {
    ouvrir(['orange_money']);
    expect(moyen('wave')).toHaveAttribute('aria-pressed', 'false');
    expect(moyen('orange_money')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: fr.payments.gateway.picker.confirm })).toBeEnabled();
  });

  it('accepté, il reste coché', () => {
    ouvrir(['orange_money', 'wave']);
    expect(moyen('wave')).toHaveAttribute('aria-pressed', 'true');
  });
});
