/**
 * La carte du retour de passerelle : ce qu'elle dit et ce qu'elle offre, selon le type de paiement.
 *
 * TCK-3682 (P320.06) — un paiement de réservation confirmé offre son reçu.
 * TCK-3691 (P320.07) — une réservation annulée se dit telle, et l'argent déjà rendu n'est plus promis.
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

  it('caution : son reçu et son nom, jamais « loyer » ni « quittance » (TCK-4058)', () => {
    const paiement: PaiementVerifie = { ...PAIEMENT, lease_id: 9, payment_type: 'deposit', period_start: '2026-12-01' };
    const { container, unmount } = carte('lease-payments', { paiement });
    expect(screen.getByRole('button', { name: 'Télécharger le reçu' })).toBeInTheDocument();
    expect(screen.getByText('Caution')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/loyer|quittance/i);
    unmount();
    const { container: rendu } = carte('lease-payments', { paiement, issue: 'rembourse' });
    expect(rendu.textContent).not.toMatch(/loyer/i);
  });

  it('facture : aucun justificatif', () => {
    carte('invoices', {});
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each([
    ['attente', 'pending'],
    ['annulee', 'cancelled'],
    ['rembourse', 'cancelled'],
    ['dejaRembourse', 'refunded'],
  ] as const)('réservation, issue %s : aucun reçu', (issue, statutServeur) => {
    carte('booking-payments', { issue, statutServeur });
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('CarteDuRetour — annulé ou remboursé (TCK-3691)', () => {
  const texte = () => document.querySelector('[data-slot="carte-du-retour"]')?.textContent ?? '';

  it('réservation annulée : la réservation, jamais « échéance »', () => {
    carte('booking-payments', { issue: 'annulee', statutServeur: 'cancelled' });
    expect(screen.getByRole('heading', { name: 'Cette réservation a été annulée' })).toBeInTheDocument();
    expect(screen.getByText('Vous n’avez plus à la payer. Si vous avez été débité, l’agence vous remboursera.')).toBeInTheDocument();
    expect(screen.getByText('Réservation annulée')).toBeInTheDocument();
    expect(texte()).not.toMatch(/échéance/i);
  });

  it('réservation annulée, remboursement en attente : la réservation, et l’agence rendra', () => {
    carte('booking-payments', { issue: 'rembourse', statutServeur: 'cancelled' });
    expect(screen.getByRole('heading', { name: 'Cette réservation a été annulée : nous vous remboursons' })).toBeInTheDocument();
    expect(screen.getByText('Votre paiement est arrivé sur une réservation annulée. L’agence vous le rendra.')).toBeInTheDocument();
    expect(texte()).not.toMatch(/échéance/i);
  });

  it.each(['lease-payments', 'invoices'] as const)('%s annulé : les phrases de l’échéance ne changent pas', (type) => {
    carte(type, { issue: 'annulee', statutServeur: 'cancelled' });
    expect(screen.getByRole('heading', { name: 'Cette échéance a été annulée' })).toBeInTheDocument();
    expect(screen.getByText('Échéance annulée')).toBeInTheDocument();
  });

  it.each(['booking-payments', 'lease-payments', 'invoices'] as const)('%s déjà remboursé : l’argent est rendu, sans promesse', (type) => {
    carte(type, { issue: 'dejaRembourse', statutServeur: 'refunded', telephoneDeLAgence: '+221338212100' });
    expect(screen.getByRole('heading', { name: 'Ce paiement vous a été remboursé' })).toBeInTheDocument();
    expect(screen.getByText('Remboursé')).toBeInTheDocument();
    expect(texte()).not.toMatch(/rendra|remboursons|à venir|déjà réglé/);
    expect(screen.getByRole('link', { name: 'Contacter l’agence' })).toBeInTheDocument();
  });
});

describe('CarteDuRetour — un trop-perçu sur un séjour (TCK-4049, ADR-0160)', () => {
  it('séjour déjà réglé : la somme est à rendre, sans dire la réservation annulée', () => {
    carte('booking-payments', { issue: 'rembourse', statutServeur: 'cancelled', dejaRegle: true });
    expect(screen.getByText('Votre séjour était déjà réglé. L’agence vous rendra cette somme.')).toBeInTheDocument();
    expect(screen.queryByText(/annulée/)).toBeNull();
  });

  it('part en trop : le paiement est confirmé, et la part à rendre est dite', () => {
    carte('booking-payments', { partEnTropARembourser: true });
    expect(screen.getByText('Paiement confirmé')).toBeInTheDocument();
    expect(screen.getByText(/Une partie de ce paiement dépasse/)).toBeInTheDocument();
  });
});
