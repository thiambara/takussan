/**
 * TCK-4055 (P356.08) — un dialogue ouvert plus tard dit la même chose que s'il était monté à l'instant.
 *
 * Chaque dialogue est joué par ses vraies propriétés, deux fois : monté fermé puis ouvert après une relecture ; et
 * rempli, fermé, rouvert. Les tests des fiches doublent ces dialogues ou les montent déjà ouverts : ni l'un ni
 * l'autre ne voit l'oubli.
 */
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ConfirmActionDialog } from '@/components/admin/super/ConfirmActionDialog';
import { BookingPaymentDialog } from '@/components/bookings/BookingPaymentDialog';
import { SaisirUneDemande } from '@/components/bookings/SaisirUneDemande';
import { VersionsDuDocument } from '@/components/documents/fiche/VersionsDuDocument';
import { DepositRefundModal } from '@/components/leases/DepositRefundModal';
import { LeasePaymentDialog } from '@/components/leases/LeasePaymentDialog';
import { LeaseRenewalDialog } from '@/components/leases/LeaseRenewalDialog';
import { QuoteRejectionModal } from '@/components/maintenance/QuoteRejectionModal';
import { InviteOwnerSheet } from '@/components/owners/InviteOwnerSheet';
import { PaymentProviderPicker } from '@/components/payments/PaymentProviderPicker';
import { InviteServiceProviderSheet } from '@/components/service-providers/InviteServiceProviderSheet';
import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { Lease } from '@/types/lease';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();
const rien = () => {};

const bail = (loyer: number, fin: string, penalite: number) =>
  ({
    id: 5, start_date: '2026-07-01', end_date: fin, monthly_rent: loyer, deposit_amount: 300_000,
    late_fee_percent: penalite, late_fee_grace_days: 5, terms: null, special_conditions: null, currency: 'XOF',
  }) as unknown as Lease;

const echeance = (id: number, due: string) => ({
  id, payment_type: 'rent', period_start: due, period_end: due, due_date: due, amount: 150_000, currency: 'XOF',
  status: 'pending', abilities: { record_payment: true },
});

interface Cas {
  readonly nom: string;
  /** `apres` : les propriétés relues entre le montage et l'ouverture. */
  readonly ui: (open: boolean, apres: boolean) => ReactNode;
  /** Les propriétés changent-elles ce que le dialogue montre ? */
  readonly suitSesProps: boolean;
  /** Rien ne s'y tape à l'écran d'arrivée (deux dates, choisies au calendrier). */
  readonly sansSaisie?: true;
  /** Le bouton à presser pour atteindre l'écran jugé. */
  readonly avancer?: string;
}

const CAS: readonly Cas[] = [
  {
    nom: 'Renouveler un bail (P356.01)',
    ui: (open, apres) => <LeaseRenewalDialog open={open} onOpenChange={rien} parent={apres ? bail(165_000, '2028-06-30', 10) : bail(150_000, '2027-06-30', 5)} />,
    suitSesProps: true,
    sansSaisie: true,
  },
  {
    nom: 'Renouveler un bail, le loyer (P356.01)',
    ui: (open, apres) => <LeaseRenewalDialog open={open} onOpenChange={rien} parent={apres ? bail(165_000, '2028-06-30', 10) : bail(150_000, '2027-06-30', 5)} />,
    suitSesProps: true,
    avancer: 'Suivant',
  },
  {
    nom: 'Ajouter une version (P356.02)',
    ui: (open, apres) => (
      <VersionsDuDocument documentId={3} peutAjouter peutRestaurer={false} echeanceActuelle={apres ? '2036-11-09' : '2026-12-28'} ajoutOuvert={open} onAjoutOuvert={rien} />
    ),
    suitSesProps: true,
  },
  {
    nom: 'Enregistrer un paiement de séjour (P356.03)',
    ui: (open, apres) => <BookingPaymentDialog bookingId={7} open={open} onOpenChange={rien} restant={apres ? 60_000 : 100_000} typeParDefaut={apres ? 'advance' : 'deposit'} />,
    suitSesProps: true,
  },
  {
    nom: 'Rendre la caution (P356.04)',
    ui: (open, apres) => <DepositRefundModal open={open} onOpenChange={rien} leaseId={5} depositRemaining={apres ? 120_000 : 300_000} currency="XOF" />,
    suitSesProps: true,
  },
  {
    nom: 'Confirmer un geste lourd (P356.05)',
    ui: (open, apres) => (
      <ConfirmActionDialog open={open} onOpenChange={rien} title={apres ? 'Règle B' : 'Règle A'} description="…" confirmPhrase="SUPPRIMER" confirmLabel="Supprimer" reason={{ label: 'Motif' }} onConfirm={rien} />
    ),
    suitSesProps: true,
  },
  {
    nom: 'Encaisser un loyer (P356.06)',
    ui: (open, apres) => <LeasePaymentDialog leaseId={4} open={open} onOpenChange={rien} paiementInitial={apres ? 12 : 11} />,
    suitSesProps: true,
  },
  { nom: 'Inviter un bailleur (P356.06)', ui: (open) => <InviteOwnerSheet open={open} onOpenChange={rien} agencyId={7} />, suitSesProps: false },
  {
    nom: 'Inviter un prestataire (P356.06)',
    ui: (open, apres) => <InviteServiceProviderSheet open={open} onOpenChange={rien} agencyId={7} prefilledZones={apres ? ['Dakar'] : ['Mbour']} />,
    suitSesProps: true,
  },
  {
    nom: 'Refuser un devis (P356.06)',
    ui: (open, apres) => <QuoteRejectionModal id={4} open={open} onClose={rien} montant={apres ? '90 000 F' : '75 000 F'} />,
    suitSesProps: true,
  },
  {
    nom: 'Choisir un moyen de paiement (P356.07)',
    ui: (open, apres) => (
      <PaymentProviderPicker open={open} onOpenChange={rien} paymentType="lease-payments" paymentId={12} availableProviders={apres ? ['orange_money'] : ['wave', 'orange_money']} />
    ),
    suitSesProps: true,
  },
  {
    nom: 'Saisir une demande',
    ui: (open, apres) => <SaisirUneDemande open={open} onOpenChange={rien} client={apres ? { id: 2, nom: 'Bineta Ndoye' } : { id: 1, nom: 'Awa Fall' }} />,
    suitSesProps: true,
  },
];

const repos = () => act(() => api.auRepos());

/** Ce que la personne voit : le texte, la valeur de chaque champ, l'état de chaque bouton. */
async function photographie(avancer?: string) {
  await repos();
  if (avancer) fireEvent.click(screen.getByRole('button', { name: avancer }));
  const dialogue = screen.getByRole('dialog');
  return {
    texte: dialogue.textContent,
    champs: [...dialogue.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].map((c) => [c.type, c.value, 'checked' in c && c.checked]),
    boutons: [...dialogue.querySelectorAll('button')].map((b) => [b.textContent, b.disabled, b.getAttribute('aria-pressed'), b.getAttribute('aria-checked')]),
  };
}

function toutRemplir() {
  for (const champ of screen.getByRole('dialog').querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type=radio]):not([type=file]):not([type=checkbox]):not([aria-hidden=true]), textarea')) {
    fireEvent.change(champ, { target: { value: champ.getAttribute('type') === 'email' ? 'abandon@exemple.sn' : '777' } });
  }
  for (const bouton of screen.getByRole('dialog').querySelectorAll('button[aria-pressed]:not(:disabled)')) fireEvent.click(bouton);
}

describe('neufAChaqueOuverture — les dialogues qui la prennent', () => {
  beforeEach(() => {
    window.localStorage.clear();
    api.parDefaut({ data: [] });
    api.sur('GET', '/api/leases/4/payments', { data: [echeance(11, '2026-11-05'), echeance(12, '2026-12-05')] });
  });

  it.each(CAS)('$nom : ouvert après une relecture, il dit les valeurs relues', async ({ ui, suitSesProps, avancer }) => {
    rendre(ui(true, true));
    const attendu = await photographie(avancer);
    cleanup();
    if (suitSesProps) {
      rendre(ui(true, false));
      expect(await photographie(avancer)).not.toEqual(attendu);
      cleanup();
    }

    const { rerender } = rendre(ui(false, false));
    await repos();
    rerender(ui(false, true));
    await repos();
    rerender(ui(true, true));
    expect(await photographie(avancer)).toEqual(attendu);
  });

  it.each(CAS.filter((c) => !c.sansSaisie))('$nom : rempli, fermé par l’appelant, rouvert, il est vide', async ({ ui, avancer }) => {
    const { rerender } = rendre(ui(true, false));
    const attendu = await photographie(avancer);
    toutRemplir();
    await repos();
    expect(await photographie()).not.toEqual(attendu);
    rerender(ui(false, false));
    await repos();
    rerender(ui(true, false));
    expect(await photographie(avancer)).toEqual(attendu);
  });

  // Une session neuve ne sait rien de l'envoi parti de la précédente : fermer puis rouvrir laisserait payer deux fois.
  it.each([
    { nom: 'un paiement de séjour', bouton: /^Enregistrer 60/, ui: (fermer: () => void) => <BookingPaymentDialog bookingId={7} open onOpenChange={fermer} restant={60_000} /> },
    { nom: 'un loyer', bouton: 'Enregistrer', ui: (fermer: () => void) => <LeasePaymentDialog leaseId={4} open onOpenChange={fermer} paiementInitial={12} /> },
    { nom: 'une caution', bouton: fr.lease.deposit.modal.submit, ui: (fermer: () => void) => <DepositRefundModal open onOpenChange={fermer} leaseId={5} depositRemaining={120_000} currency="XOF" /> },
  ])('pendant l’envoi, Échap ne ferme pas : $nom', async ({ bouton, ui }) => {
    const enAttente = () => new Promise<never>(() => {});
    api.sur('POST', /./, enAttente);
    api.sur('PATCH', /./, enAttente);
    const fermer = vi.fn();
    rendre(ui(fermer));
    await repos();
    fireEvent.click(screen.getByRole('button', { name: bouton }));
    await waitFor(() => expect(api.appels().some((a) => a.methode !== 'GET')).toBe(true));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(fermer).not.toHaveBeenCalled();
  });
});
