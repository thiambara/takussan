/**
 * La carte du retour de passerelle : ce qu'elle dit et ce qu'elle offre, selon le type de paiement.
 *
 * TCK-3682 (P320.06) — un paiement de réservation confirmé offre son reçu.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PaiementVerifie } from '@/hooks/useInitiatePayment';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { CarteDuRetour, type CarteDuRetourProps } from '../CarteDuRetour';
import type { TypeDePaiement } from '../issue-du-retour';

const api = doublerLApi();

const PAIEMENT: PaiementVerifie = { amount: 30_000, currency: 'XOF', provider: 'wave', reference_number: 'BPY-7K2' };

function carte(type: TypeDePaiement, props: Partial<CarteDuRetourProps>) {
  return rendre(
    <CarteDuRetour
      issue="confirme"
      lien={{ type, id: 31 }}
      paiement={PAIEMENT}
      statutServeur="paid"
      interroge={false}
      epuise={false}
      onVerifierANouveau={() => undefined}
      onReessayer={() => undefined}
      telephoneDeLAgence={null}
      {...props}
    />,
  );
}

describe('CarteDuRetour — le justificatif d’un paiement confirmé (TCK-3682)', () => {
  let noms: string[];
  beforeEach(() => {
    noms = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:recu', revokeObjectURL: () => undefined }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      noms.push(this.download);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('réservation : « Télécharger le reçu » demande le reçu de ce paiement', async () => {
    api.sur('GET', '/api/booking-payments/31/receipt', {});
    carte('booking-payments', {});

    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le reçu' }));

    await waitFor(() => expect(noms).toEqual(['recu-BPY-7K2.pdf']));
    expect(api.appels('/api/booking-payments/31/receipt')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Télécharger la quittance' })).toBeNull();
  });

  it('loyer : la quittance, pas le reçu', () => {
    carte('lease-payments', { paiement: { ...PAIEMENT, lease_id: 9 } });
    expect(screen.getByRole('button', { name: 'Télécharger la quittance' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Télécharger le reçu' })).toBeNull();
  });

  it('facture : aucun justificatif', () => {
    carte('invoices', {});
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each([
    ['attente', 'pending'],
    ['annulee', 'cancelled'],
    ['rembourse', 'refunded'],
  ] as const)('réservation, issue %s : aucun reçu', (issue, statutServeur) => {
    carte('booking-payments', { issue, statutServeur });
    expect(screen.queryByRole('button')).toBeNull();
  });
});
