/**
 * TCK-2594 — les feuilles de la fiche d'une réservation (maquette `app-reservations` a : « Refuser
 * (motif) », « Enregistrer un paiement », « Rembourser ») : la feuille du bas au téléphone, le
 * panneau droit dès `xl` ; le refus motivé en pastilles, le paiement prérempli du reste à encaisser
 * avec les huit moyens de l'API en clair, le remboursement qui dit son plafond et son montant.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import fr from '@/messages/fr.json';
import type { Booking } from '@/types/booking';
import { permis } from '../../__tests__/abilities-de-test';
import { BookingPaymentDialog } from '../../BookingPaymentDialog';
import { BookingRefundPanel } from '../../BookingRefundPanel';
import { FeuilleDeDecision } from '../FeuilleDeDecision';

const ecran = vi.hoisted(() => ({ large: false }));
vi.mock('@/hooks/useMatchesMedia', () => ({ useMatchesMedia: (q: string) => (q.includes('80rem') ? ecran.large : false) }));
const appels = vi.hoisted(() => ({ paiement: vi.fn(), remboursement: vi.fn() }));
vi.mock('@/lib/queries/bookings', () => ({
  useCreateBookingPayment: () => ({ mutateAsync: appels.paiement, isPending: false }),
  useRefundBookingPayment: () => ({ mutateAsync: appels.remboursement, isPending: false }),
}));

// P349.08 — l'avertissement a sa classe (`ReferenceDejaUtilisee.test.tsx`) ; ici, pas de client de requêtes.
vi.mock('@/components/payments/ReferenceDejaUtilisee', () => ({ ReferenceDejaUtilisee: () => null }));

const F = fr.bookings.feuilles;
/** « 115 500 F » quel que soit l'espace insécable que la locale écrit. */
const montant = (texte: string) => new RegExp(texte.replace(/ /g, '[\\s\\u00a0\\u202f]'));

beforeEach(() => {
  ecran.large = false;
  appels.paiement.mockReset().mockResolvedValue({});
  appels.remboursement.mockReset().mockResolvedValue({});
});

describe('FeuilleDeDecision — refuser, annuler, accepter', () => {
  function ouvrir(action: 'reject' | 'cancel' | 'confirm', nature: 'application' | 'offer' | 'stay' | 'autre' = 'application', onSubmit = vi.fn().mockResolvedValue(undefined)) {
    render(withIntl(<FeuilleDeDecision action={action} nature={nature} prenom="Ousmane" pending={false} onOpenChange={() => {}} onSubmit={onSubmit} />));
    return { onSubmit, feuille: screen.getByRole('dialog') };
  }

  it('une candidature se refuse par un motif en pastilles, plus un message au client, et le geste le prévient (TCK-2877 : code et message envoyés)', async () => {
    const { onSubmit, feuille } = ouvrir('reject');
    expect(within(feuille).getByText('Refuser la candidature')).toBeInTheDocument();
    const geste = screen.getByRole('button', { name: 'Refuser et prévenir Ousmane' });
    expect(geste).toBeDisabled();
    expect(within(feuille).getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual([
      'Dossier incomplet',
      'Revenus insuffisants',
      'Bien déjà attribué',
      'Autre…',
    ]);

    fireEvent.click(within(feuille).getByRole('radio', { name: 'Bien déjà attribué' }));
    // TCK-2877 — « Message à Ousmane », et l'aide dit que le motif part avec lui.
    fireEvent.change(within(feuille).getByRole('textbox', { name: 'Message à Ousmane' }), { target: { value: 'Le F3 vient d’être attribué.' } });
    expect(within(feuille).getByText(F.decision.refuser.aide)).toHaveTextContent('Le motif lui est transmis avec ce message.');
    expect(geste).toBeEnabled();
    fireEvent.click(geste);

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        reason: 'Bien déjà attribué — Le F3 vient d’être attribué.',
        reason_code: 'property_allocated',
        message: 'Le F3 vient d’être attribué.',
      }),
    );
  });

  it('TCK-3542 — accepter dit l’avertissement donné, sans fermer le geste ; refuser ne le dit pas', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const feuille = (action: 'confirm' | 'reject') =>
      withIntl(<FeuilleDeDecision action={action} nature="application" prenom="Awa" avertissement="Bien loué" pending={false} onOpenChange={() => {}} onSubmit={onSubmit} />);
    const { rerender } = render(feuille('confirm'));
    expect(screen.getByRole('status')).toHaveTextContent('Bien loué');
    fireEvent.click(screen.getByRole('button', { name: fr.bookings.detail.decision.confirm.submit }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    rerender(feuille('reject'));
    expect(screen.queryByText('Bien loué')).toBeNull();
  });

  it('« Autre… » demande la précision avant de laisser refuser', () => {
    const { onSubmit, feuille } = ouvrir('reject');
    fireEvent.click(within(feuille).getByRole('radio', { name: 'Autre…' }));
    const geste = screen.getByRole('button', { name: 'Refuser et prévenir Ousmane' });
    expect(geste).toBeDisabled();
    fireEvent.change(within(feuille).getByRole('textbox'), { target: { value: 'Le bailleur reprend le bien.' } });
    expect(geste).toBeEnabled();
    fireEvent.click(geste);
    expect(onSubmit).toHaveBeenCalledWith({ reason: 'Le bailleur reprend le bien.', reason_code: 'other', message: 'Le bailleur reprend le bien.' });
  });

  it('TCK-2877 (AC4) — « Dossier incomplet » et « Il manque l’engagement du garant » partent en `reason_code` et `message`', async () => {
    const { onSubmit, feuille } = ouvrir('reject');
    fireEvent.click(within(feuille).getByRole('radio', { name: 'Dossier incomplet' }));
    fireEvent.change(within(feuille).getByRole('textbox', { name: 'Message à Ousmane' }), { target: { value: 'Il manque l’engagement du garant' } });
    fireEvent.click(screen.getByRole('button', { name: 'Refuser et prévenir Ousmane' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ reason_code: 'incomplete_file', message: 'Il manque l’engagement du garant' });
  });

  it('TCK-2877 — un motif sans message envoie le code, sans message vide', async () => {
    const { onSubmit, feuille } = ouvrir('reject', 'stay');
    fireEvent.click(within(feuille).getByRole('radio', { name: 'Dates indisponibles' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refuser et prévenir Ousmane' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ reason: 'Dates indisponibles', reason_code: 'dates_unavailable', message: undefined }));
  });

  it('les motifs suivent la nature : une offre se refuse « trop basse » ou « bien déjà vendu »', () => {
    const { feuille } = ouvrir('reject', 'offer');
    expect(within(feuille).getByText('Refuser l’offre')).toBeInTheDocument();
    expect(within(feuille).getByRole('radio', { name: 'Offre trop basse' })).toBeInTheDocument();
    expect(within(feuille).getByRole('radio', { name: 'Bien déjà vendu' })).toBeInTheDocument();
    expect(within(feuille).queryByRole('radio', { name: 'Revenus insuffisants' })).toBeNull();
  });

  it('l’annulation demande son motif en toutes lettres', () => {
    const { onSubmit, feuille } = ouvrir('cancel', 'stay');
    expect(within(feuille).queryByRole('radio')).toBeNull();
    const geste = screen.getByRole('button', { name: fr.bookings.detail.decision.cancel.submit });
    expect(geste).toBeDisabled();
    fireEvent.change(within(feuille).getByRole('textbox'), { target: { value: 'Indisponible' } });
    fireEvent.click(geste);
    expect(onSubmit).toHaveBeenCalledWith({ reason: 'Indisponible' });
  });

  it('accepter n’a rien à saisir : un geste, sans motif envoyé', () => {
    const { onSubmit, feuille } = ouvrir('confirm');
    expect(within(feuille).queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: fr.bookings.detail.decision.confirm.submit }));
    expect(onSubmit).toHaveBeenCalledWith({});
  });

  it('au téléphone, une feuille du bas ; dès xl, le panneau droit', () => {
    const { unmount } = render(withIntl(<FeuilleDeDecision action="reject" nature="stay" prenom="Awa" pending={false} onOpenChange={() => {}} onSubmit={vi.fn()} />));
    expect(document.querySelector('[data-slot="feuille-du-bas"]')).not.toBeNull();
    unmount();
    ecran.large = true;
    render(withIntl(<FeuilleDeDecision action="reject" nature="stay" prenom="Awa" pending={false} onOpenChange={() => {}} onSubmit={vi.fn()} />));
    expect(document.querySelector('[data-slot="panneau-droit"]')).not.toBeNull();
    expect(document.querySelector('[data-slot="feuille-du-bas"]')).toBeNull();
  });
});

describe('BookingPaymentDialog — « Enregistrer un paiement »', () => {
  it('prérempli du reste, le geste dit le montant ; les huit moyens en clair ; envoie ce qui est choisi', async () => {
    render(withIntl(<BookingPaymentDialog bookingId={7} open onOpenChange={() => {}} restant={115_500} typeParDefaut="advance" devise="XOF" />));
    const feuille = screen.getByRole('dialog');
    expect(within(feuille).getByText(F.paiement.montantAide)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: montant('Enregistrer 115 500 F') })).toBeInTheDocument();

    const moyens = within(screen.getByRole('group', { name: F.paiement.moyen })).getAllByRole('radio');
    expect(moyens.map((r) => r.closest('label')?.textContent)).toEqual([
      'Orange Money',
      'Wave',
      'Espèces',
      'Virement bancaire',
      'Chèque',
      'Free Money',
      'Mobile Money',
      'Carte bancaire',
    ]);
    expect(within(screen.getByRole('group', { name: F.paiement.type })).getByRole('radio', { name: 'Solde' })).toBeChecked();

    fireEvent.click(within(feuille).getByRole('radio', { name: 'Wave' }));
    expect(within(feuille).getByText('Le numéro de la transaction Wave.')).toBeInTheDocument();
    fireEvent.change(within(feuille).getByRole('textbox', { name: F.paiement.reference }), { target: { value: 'WV-2291-5530' } });
    fireEvent.click(screen.getByRole('button', { name: montant('Enregistrer 115 500 F') }));

    await waitFor(() => expect(appels.paiement).toHaveBeenCalledTimes(1));
    expect(appels.paiement.mock.calls[0]![0]).toMatchObject({ amount: 115_500, payment_method: 'wave', payment_type: 'advance', transaction_id: 'WV-2291-5530' });
  });

  it('TCK-2877 — les types de la maquette : Acompte, Solde, Caution, Autre (puis Frais) ; « Autre » sans note est bloqué', async () => {
    render(withIntl(<BookingPaymentDialog bookingId={7} open onOpenChange={() => {}} restant={20_000} devise="XOF" />));
    const feuille = screen.getByRole('dialog');
    const types = within(screen.getByRole('group', { name: F.paiement.type })).getAllByRole('radio');
    expect(types.map((r) => r.closest('label')?.textContent)).toEqual(['Acompte', 'Solde', 'Caution', 'Autre', 'Frais']);

    fireEvent.click(within(feuille).getByRole('radio', { name: 'Autre' }));
    fireEvent.click(screen.getByRole('button', { name: montant('Enregistrer 20 000 F') }));
    expect(await within(feuille).findByText(fr.validation.booking.notesRequiredForOther)).toBeInTheDocument();
    expect(appels.paiement).not.toHaveBeenCalled();

    fireEvent.change(within(feuille).getByRole('textbox', { name: /Notes/ }), { target: { value: 'Ménage supplémentaire' } });
    fireEvent.click(screen.getByRole('button', { name: montant('Enregistrer 20 000 F') }));
    await waitFor(() => expect(appels.paiement).toHaveBeenCalledTimes(1));
    expect(appels.paiement.mock.calls[0]![0]).toMatchObject({ amount: 20_000, payment_type: 'other', notes: 'Ménage supplémentaire' });
  });

  it('TCK-2877 — une caution s’enregistre sans note', async () => {
    render(withIntl(<BookingPaymentDialog bookingId={7} open onOpenChange={() => {}} restant={100_000} devise="XOF" />));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('radio', { name: 'Caution' }));
    fireEvent.click(screen.getByRole('button', { name: montant('Enregistrer 100 000 F') }));
    await waitFor(() => expect(appels.paiement).toHaveBeenCalledTimes(1));
    expect(appels.paiement.mock.calls[0]![0]).toMatchObject({ payment_type: 'security_deposit' });
  });

  it('sans reste connu, rien n’est prérempli et le geste ne promet pas de montant', () => {
    render(withIntl(<BookingPaymentDialog bookingId={7} open onOpenChange={() => {}} />));
    expect(screen.queryByText(F.paiement.montantAide)).toBeNull();
    expect(screen.getByRole('button', { name: F.paiement.enregistrer })).toBeInTheDocument();
  });
});

describe('BookingRefundPanel — « Rembourser Awa Diop »', () => {
  const booking = {
    id: 3,
    status: 'cancelled',
    currency: 'XOF',
    refund_status: 'pending',
    abilities: permis('refund'),
    customer_id: 12,
    customer: { id: 12, user_id: 40, first_name: 'Awa', last_name: 'Diop' },
    booking_payments: [
      { id: 41, booking_id: 3, amount: 49_500, currency: 'XOF', payment_type: 'deposit', payment_method: 'wave', status: 'paid', refundable: true, paid_out: { processed_at: '2026-11-02T10:00:00Z', reference_number: 'PO-2026-11' } },
    ],
  } as unknown as Booking;

  it('nomme le client, dit le plafond, avertit des fonds reversés et rembourse le montant dit', async () => {
    render(withIntl(<BookingRefundPanel booking={booking} locale="fr" isCustomer={false} />));
    fireEvent.click(screen.getByRole('button', { name: fr.bookings.detail.refund.action }));
    const feuille = screen.getByRole('dialog');

    expect(within(feuille).getByText('Rembourser Awa Diop')).toBeInTheDocument();
    expect(within(feuille).getByText(montant('Au plus 49 500 F : ce que Awa a payé.'))).toBeInTheDocument();
    expect(within(feuille).getByRole('alert')).toHaveTextContent(/PO-2026-11/);

    fireEvent.change(within(feuille).getByRole('textbox', { name: fr.bookings.detail.refund.fields.reason }), { target: { value: 'Séjour annulé deux jours avant.' } });
    fireEvent.click(screen.getByRole('button', { name: montant('Rembourser 49 500 F') }));

    await waitFor(() => expect(appels.remboursement).toHaveBeenCalledTimes(1));
    expect(appels.remboursement.mock.calls[0]![0]).toMatchObject({ paymentId: 41, refund_amount: 49_500, refund_reason: 'Séjour annulé deux jours avant.' });
  });

  it('TCK-2877 — le plafond est ce qui reste à rendre : payé − déjà remboursé', () => {
    const partiel = {
      ...booking,
      booking_payments: [{ ...booking.booking_payments![0]!, refund_amount: 9_500, paid_out: null }],
    } as unknown as Booking;
    render(withIntl(<BookingRefundPanel booking={partiel} locale="fr" isCustomer={false} />));
    fireEvent.click(screen.getByRole('button', { name: fr.bookings.detail.refund.action }));
    const feuille = screen.getByRole('dialog');
    expect(within(feuille).getByText(montant('Au plus 40 000 F : ce que Awa a payé.'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: montant('Rembourser 40 000 F') })).toBeInTheDocument();
  });

  it('P351.03 — le bailleur dit qui rend l’argent : rien ne part sans réponse, puis `returned_by` part', async () => {
    const duBailleur = { ...booking, abilities: permis('refund', 'choose_refund_payer') } as unknown as Booking;
    render(withIntl(<BookingRefundPanel booking={duBailleur} locale="fr" isCustomer={false} />));
    fireEvent.click(screen.getByRole('button', { name: fr.bookings.detail.refund.action }));
    const feuille = screen.getByRole('dialog');
    const R = fr.bookings.feuilles.rembourser;

    fireEvent.click(screen.getByRole('button', { name: montant('Rembourser 49 500 F') }));
    expect(await within(feuille).findByText(R.quiRendManque)).toBeInTheDocument();
    expect(appels.remboursement).not.toHaveBeenCalled();

    fireEvent.click(within(feuille).getByRole('radio', { name: R.moi }));
    expect(within(feuille).getByText(R.moiAide)).toBeInTheDocument();
    // Rendu par lui, l'acompte reversé ne se reprend pas : l'avertissement de reprise s'efface.
    expect(within(feuille).queryByText(/PO-2026-11/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: montant('Rembourser 49 500 F') }));

    await waitFor(() => expect(appels.remboursement).toHaveBeenCalledTimes(1));
    expect(appels.remboursement.mock.calls[0]![0]).toMatchObject({ paymentId: 41, returned_by: 'landlord' });
  });

  it('P351.03 — au personnel, la question ne se pose pas et `returned_by` ne part pas', async () => {
    render(withIntl(<BookingRefundPanel booking={booking} locale="fr" isCustomer={false} />));
    fireEvent.click(screen.getByRole('button', { name: fr.bookings.detail.refund.action }));
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: montant('Rembourser 49 500 F') }));
    await waitFor(() => expect(appels.remboursement).toHaveBeenCalledTimes(1));
    expect(appels.remboursement.mock.calls[0]![0]).not.toHaveProperty('returned_by');
  });
});
