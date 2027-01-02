/**
 * Échéancier du bail — TCK-505 (défaut #5) puis TCK-593.
 *
 * TCK-505 avait mesuré à 390 px une table de 396 px sous un conteneur `overflow-hidden` : la colonne
 * « Payer en ligne » coupée sans défilement. Le correctif d'alors faisait DÉFILER la table. TCK-593
 * ajoute deux gestes par échéance (quittance, pénalité réglée) : la table cède la place à une liste
 * qui se replie en carte, et le conteneur ne défile plus du tout. jsdom ne mesure rien — le
 * `scrollWidth === clientWidth` se relève au navigateur ; ici on fixe la STRUCTURE qui le permet.
 *
 * TCK-593 (Parties 2 et 3) — l'échéancier lit les montants tels que l'API les rend : la pénalité
 * appliquée (`late_fee_amount`), le montant dû (`amount_due`), la quittance (`receipt_available`).
 *
 * TCK-2645 — la ligne de la maquette `app-baux` : la pénalité se lit comme un ÉTAT, « Marquer la
 * pénalité réglée » et « Copier le lien de paiement » passent dans le menu de la ligne, « Payer »
 * n'est offert qu'au locataire du bail (décision 3 a), la caution n'est plus parmi les loyers (AC5),
 * « Payé » est en `--success`, l'échéance en cours vient en tête.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import fr from '@/messages/fr.json';
import { ApiError } from '@/lib/api';
import type { LeasePayment } from '@/types/lease';
import { LeaseSchedule } from '../LeaseSchedule';
import { partirDuJour } from '@/test/jour-de-depart';

partirDuJour();

const useLeasePayments = vi.fn();
const markLateFeePaid = vi.fn();
const issuePaymentLink = vi.fn();
const markDuplicateRefunded = vi.fn();
const providers = vi.fn<() => string[]>(() => []);

/**
 * Passe 2 (M5) — le refus que l'API rendrait au PREMIER enregistrement (sans passage outre). Rejeté
 * hors de `vi.fn()` : sous Vitest 4, une promesse rejetée rendue par un `vi.fn()` est signalée non
 * gérée même quand l'appelant l'attrape.
 */
let refusSansPassageOutre: unknown = null;

vi.mock('@/lib/queries/leases', () => ({
  useLeasePayments: (...args: unknown[]) => useLeasePayments(...args),
  useMarkLateFeePaid: () => ({
    mutateAsync: (variables: { override_open_checkout?: boolean }) =>
      refusSansPassageOutre !== null && !variables.override_open_checkout
        ? Promise.reject(refusSansPassageOutre)
        : markLateFeePaid(variables),
    isPending: false,
  }),
  useAnnulLateFee: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useIssuePaymentLink: () => ({ mutateAsync: issuePaymentLink, isPending: false }),
  useMarkDuplicateRefunded: () => ({ mutateAsync: markDuplicateRefunded, isPending: false }),
}));

const providersLus = vi.fn();
vi.mock('@/hooks/usePaymentProviders', () => ({
  usePaymentProviders: (...args: unknown[]) => {
    providersLus(...args);
    return { providers: providers() };
  },
}));

vi.mock('@/hooks/useInitiatePayment', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useInitiatePayment')>()),
  useInitiatePayment: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const toastAdd = vi.fn();
vi.mock('@/components/ui/toast', () => ({
  useToast: () => ({ add: toastAdd }),
}));

/** Le lecteur : l'utilisateur 50, et ses profils (passe 3, m3 — qui peut passer outre). */
let profils: { type: string; agency_id: number | null; status: string | null }[] = [];

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ token: 'jeton', user: { id: 50 } }),
}));

vi.mock('@/hooks/useProfiles', () => ({
  useMyProfiles: () => ({ data: { data: profils } }),
}));

const AGENT_DE_L_AGENCE = { type: 'agent', agency_id: 1, status: 'active' };

/** Espaces fines et insécables d'`Intl` ramenées à l'espace simple. */
const texte = (s: string | null | undefined) => (s ?? '').replace(/[  ]/g, ' ');

const PAYEE: LeasePayment = {
  id: 11,
  lease_id: 1,
  payer_id: 4,
  collector_id: null,
  reference_number: 'LP-2026-0011',
  amount: 250000,
  currency: 'XOF',
  payment_method: null,
  payment_type: 'rent',
  period_start: '2026-07-01',
  period_end: '2026-07-31',
  due_date: '2026-07-05',
  paid_at: '2026-07-03T00:00:00+00:00',
  status: 'paid',
  paid_amount: 250000,
  remaining_amount: 0,
  late_fee_amount: null,
  late_fee_applied_at: null,
  late_fee_paid_at: null,
  late_fee_outstanding: 0,
  late_fee_payable_online: false,
  amount_due: 0,
  receipt_available: true,
  is_overdue: false,
  notes: null,
  created_at: '2026-07-01T00:00:00+00:00',
};

/** L'échéance des AC : 150 000 de loyer, 7 500 de pénalité appliquée et non réglée. */
function enRetard(surcharge: Partial<LeasePayment> = {}): LeasePayment {
  return {
    ...PAYEE,
    id: 12,
    reference_number: 'LP-2026-0012',
    amount: 150000,
    period_start: '2026-08-01',
    period_end: '2026-08-31',
    due_date: '2026-08-05',
    paid_at: null,
    status: 'late',
    paid_amount: 0,
    remaining_amount: 150000,
    late_fee_amount: 7500,
    late_fee_applied_at: '2026-08-15T00:00:00+00:00',
    late_fee_outstanding: 7500,
    late_fee_payable_online: false,
    amount_due: 150000,
    receipt_available: false,
    is_overdue: true,
    // TCK-3011 (D2) — la ligne dit si l'API l'encaisse.
    abilities: { pay: false, remind: false, record_payment: true },
    ...surcharge,
  };
}

function avecEcheances(echeances: LeasePayment[]) {
  useLeasePayments.mockReturnValue({
    data: { data: echeances },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
}

/** Sans gestion, le lecteur est le locataire du bail (TCK-2645 : lui seul a « Payer »). */
function rendre(
  canManage = false,
  bail: { agencyId?: number | null; landlordId?: number } = {},
  options: { locataire?: boolean; limite?: number; toutes?: boolean; aujourdhui?: string; onEncaisser?: (id: number) => void } = {},
) {
  const { agencyId = 1, landlordId = 7 } = bail;
  const { locataire = !canManage, limite, toutes, aujourdhui, onEncaisser } = options;
  return render(
    withIntl(
      <LeaseSchedule
        leaseId={1}
        agencyId={agencyId}
        landlordId={landlordId}
        canManage={canManage}
        canRecordPayment={canManage}
        locataire={locataire}
        limite={limite}
        toutes={toutes}
        aujourdhui={aujourdhui}
        onEncaisser={onEncaisser}
      />,
    ),
  );
}

/** TCK-2645 — « Marquer la pénalité réglée », dans le menu de la ligne d'août, puis sa feuille (P349.04), validée. */
async function marquerLaPenalite() {
  await userEvent.setup().click(screen.getByRole('button', { name: /Autres gestes pour Loyer · août 2026/ }));
  await userEvent.setup().click(await screen.findByRole('menuitem', { name: fr.lease.fiche.echeancier.marquerPenalite }));
  await userEvent.setup().click(await screen.findByRole('button', { name: fr.lease.schedule.lateFee.enregistrer }));
  await waitFor(() => expect(screen.queryByRole('button', { name: fr.lease.schedule.lateFee.enregistrer, busy: true })).toBeNull());
}

/** Le 409 que l'API rend tant qu'un checkout incluant la pénalité vit. */
function refusCheckoutEnCours() {
  return new ApiError(409, {
    message: 'Un paiement en ligne est en cours sur cette échéance.',
    code: 'payment.checkout_in_progress',
    checkout: { amount: 157500, currency: 'XOF', retry_after: '2026-10-07T10:30:00+00:00' },
  });
}

function ligne(reference: RegExp) {
  return screen.getAllByRole('listitem').find((li) => reference.test(texte(li.textContent)))!;
}

beforeEach(() => {
  refusSansPassageOutre = null;
  profils = [AGENT_DE_L_AGENCE];
  vi.clearAllMocks();
  providers.mockReturnValue([]);
  avecEcheances([PAYEE]);
});

describe('LeaseSchedule — utilisable sur téléphone (TCK-505 #5, TCK-593 Partie 2)', () => {
  it('rend une LISTE d’échéances, plus une table à faire défiler', () => {
    rendre();
    expect(screen.queryByRole('table')).toBeNull();
    const liste = screen.getByRole('list', { name: fr.lease.schedule.listLabel });
    expect(within(liste).getAllByRole('listitem')).toHaveLength(1);
  });

  it('ne force aucune largeur : rien ne refuse de revenir à la ligne ni ne fixe de minimum', () => {
    avecEcheances([PAYEE, enRetard()]);
    providers.mockReturnValue(['wave']);
    rendre(true);
    const liste = screen.getByTestId('echeancier');

    expect(liste.className).not.toMatch(/overflow-x-(auto|scroll)/);
    // Les blocs de mise en page — pas les badges ni les boutons, courts par construction.
    for (const el of [liste, ...liste.querySelectorAll(':scope > li, :scope > li > div, :scope > li > div > p')]) {
      expect(String(el.getAttribute('class') ?? '')).not.toMatch(/whitespace-nowrap|min-w-\[|(^|\s)w-\[/);
    }
    // Une ligne est une carte empilée sous `lg`, une rangée au-delà — depuis TCK-2645 (lot 3), une
    // rangée de la grille commune, sous l'en-tête de la table de la maquette.
    for (const li of within(liste).getAllByRole('listitem')) {
      expect(li).toHaveClass('flex-col', 'lg:grid', 'lg:grid-cols-subgrid');
    }
  });
});

describe('LeaseSchedule — montants lus tels que l’API les rend (TCK-593 Partie 3)', () => {
  it('la pénalité appliquée se lit comme un état : « Pénalité 7 500 F · due » (TCK-2645)', () => {
    avecEcheances([enRetard({ late_fee_payable_online: true })]);
    rendre();
    expect(texte(screen.getByTestId('penalite').textContent)).toBe('Pénalité 7 500 F · due');
  });

  it('rappelle à part une pénalité que l’agence n’encaisse pas en ligne', () => {
    avecEcheances([enRetard({ late_fee_payable_online: false })]);
    rendre();
    expect(texte(screen.getByTestId('penalite').textContent)).toBe('Pénalité 7 500 F · à régler à l’agence');
  });

  it('une pénalité réglée dit quand', () => {
    avecEcheances([enRetard({ status: 'paid', late_fee_outstanding: 0, late_fee_paid_at: '2026-10-12T09:00:00+00:00', is_overdue: false, amount_due: 0 })]);
    rendre();
    expect(texte(screen.getByTestId('penalite').textContent)).toMatch(/^Pénalité 7 500 F · réglée le 12 oct\./);
  });

  // P346.06 (TCK-4016) — la part de pénalité rendue est remise, jamais réglée.
  it.each([
    [7500, /^Pénalité 7 500 F · remise$/],
    [3000, /^Pénalité 4 500 F · réglée le 12 oct\.?.* · 3 000 F remise$/],
  ])('une pénalité rendue de %d se dit remise', (rendu, attendu) => {
    avecEcheances([enRetard({ status: 'paid', late_fee_outstanding: 0, late_fee_paid_at: '2026-10-12T09:00:00+00:00', late_fee_refund_amount: rendu, is_overdue: false, amount_due: 0 })]);
    rendre();
    expect(texte(screen.getByTestId('penalite').textContent)).toMatch(attendu);
  });

  it('le type ne réintroduit pas `late_fee` : la clé n’existe pas dans la ressource', () => {
    const source = readFileSync(resolve(__dirname, '../../../types/lease.ts'), 'utf8');
    expect(source).not.toMatch(/^\s*late_fee\??\s*:/m);
    expect(source).toMatch(/^\s*late_fee_amount\s*:/m);
  });
});

describe('LeaseSchedule — gestes par échéance (TCK-593 Partie 2)', () => {
  it('« Payer » seulement quand amount_due > 0 : jamais sur une payée, toujours sur une échouée', () => {
    providers.mockReturnValue(['wave']);
    avecEcheances([
      PAYEE,
      enRetard(),
      enRetard({ id: 13, reference_number: 'LP-2026-0013', status: 'failed', late_fee_amount: null, late_fee_outstanding: 0 }),
      enRetard({ id: 14, reference_number: 'LP-2026-0014', status: 'refunded', amount_due: 0, late_fee_amount: null, late_fee_outstanding: 0 }),
    ]);
    rendre();
    const payer = /^Payer /;

    expect(within(ligne(/juillet 2026/)).queryByRole('button', { name: payer })).toBeNull();
    expect(within(ligne(/août 2026.*Pénalité 7 500/)).getByRole('button', { name: payer })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: payer })).toHaveLength(2);
  });

  it('« Quittance PDF » sur une échéance dont la quittance est disponible, et seulement elle', () => {
    avecEcheances([PAYEE, enRetard()]);
    rendre();
    expect(screen.getAllByRole('button', { name: fr.lease.fiche.echeancier.quittance })).toHaveLength(1);
  });

  it('« Marquer la pénalité réglée », dans le menu de la ligne, pour qui gère le bail ; la mutation vise l’échéance', async () => {
    avecEcheances([PAYEE, enRetard()]);
    markLateFeePaid.mockResolvedValue({});
    rendre(true);

    await marquerLaPenalite();
    expect(markLateFeePaid).toHaveBeenCalledWith({ paymentId: 12, payment_method: 'cash' });
  });

  it('un checkout en ligne en cours : passer outre exige la confirmation et un motif (M5)', async () => {
    avecEcheances([enRetard()]);
    markLateFeePaid.mockResolvedValue({});
    refusSansPassageOutre = new ApiError(409, {
      message: 'Un paiement en ligne est en cours sur cette échéance.',
      code: 'payment.checkout_in_progress',
      checkout: { amount: 157500, currency: 'XOF', retry_after: '2026-10-07T10:30:00+00:00' },
    });
    rendre(true);

    await marquerLaPenalite();
    const dialogue = await screen.findByRole('dialog');
    const o = fr.lease.schedule.lateFee.override;
    expect(texte(within(dialogue).getByText(/Un paiement en ligne de/).textContent)).toContain('157 500 F CFA');
    expect(markLateFeePaid).not.toHaveBeenCalled();

    const enregistrer = within(dialogue).getByRole('button', { name: o.submit });
    expect(enregistrer).toBeDisabled();
    // Le motif seul ne suffit pas : la case de confirmation est requise.
    fireEvent.change(within(dialogue).getByLabelText(o.reason), { target: { value: ' Espèces au guichet ' } });
    expect(enregistrer).toBeDisabled();
    fireEvent.click(within(dialogue).getByRole('checkbox', { name: o.confirm }));
    expect(enregistrer).toBeEnabled();
    // La case seule non plus : sans motif, rien ne part.
    fireEvent.change(within(dialogue).getByLabelText(o.reason), { target: { value: '   ' } });
    expect(enregistrer).toBeDisabled();
    fireEvent.change(within(dialogue).getByLabelText(o.reason), { target: { value: ' Espèces au guichet ' } });

    fireEvent.click(enregistrer);
    await waitFor(() =>
      expect(markLateFeePaid).toHaveBeenCalledWith({
        paymentId: 12,
        payment_method: 'cash',
        override_open_checkout: true,
        override_reason: 'Espèces au guichet',
      }),
    );
    refusSansPassageOutre = null;
  });

  it('le passage outre refusé se dit dans son dialogue, sans toast ; un nouvel essai et la fermeture l’effacent (P287.03)', async () => {
    avecEcheances([enRetard()]);
    refusSansPassageOutre = refusCheckoutEnCours();
    const REFUS = 'Cette pénalité est déjà réglée.';
    let refuser: (raison: unknown) => void = () => {};
    markLateFeePaid.mockImplementation(() => new Promise((_, reject) => (refuser = reject)));
    rendre(true);

    await marquerLaPenalite();
    const dialogue = await screen.findByRole('dialog');
    const o = fr.lease.schedule.lateFee.override;
    fireEvent.click(within(dialogue).getByRole('checkbox', { name: o.confirm }));
    fireEvent.change(within(dialogue).getByLabelText(o.reason), { target: { value: 'Espèces au guichet' } });
    const enregistrer = within(dialogue).getByRole('button', { name: o.submit });
    for (let essai = 1; essai <= 2; essai++) {
      fireEvent.click(enregistrer);
      await waitFor(() => expect(markLateFeePaid).toHaveBeenCalledTimes(essai));
      await waitFor(() => expect(within(dialogue).queryByRole('alert')).toBeNull());
      refuser(new ApiError(422, { message: REFUS }));
      const alerte = await within(dialogue).findByRole('alert');
      expect(alerte).toHaveTextContent(REFUS);
      expect(alerte.compareDocumentPosition(enregistrer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(within(dialogue).getByLabelText(o.reason)).toHaveValue('Espèces au guichet');
    expect(toastAdd).not.toHaveBeenCalled();

    fireEvent.click(within(dialogue).getByRole('button', { name: o.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await marquerLaPenalite();
    expect(within(await screen.findByRole('dialog')).queryByRole('alert')).toBeNull();
    refusSansPassageOutre = null;
  });

  it('qui ne peut pas passer outre lit le 409, sans offre de passer outre (passe 3, m3)', async () => {
    const lecteurs: [string, typeof profils][] = [
      ['le bailleur du bail d’agence', [{ type: 'owner', agency_id: 1, status: 'active' }]],
      ['l’agent d’une autre agence', [{ type: 'agent', agency_id: 2, status: 'active' }]],
      ['l’agent suspendu', [{ type: 'agent', agency_id: 1, status: 'suspended' }]],
    ];
    for (const [qui, ses] of lecteurs) {
      profils = ses;
      toastAdd.mockClear();
      avecEcheances([enRetard()]);
      refusSansPassageOutre = refusCheckoutEnCours();
      // Le bailleur du bail (50) — c'est un bail D'AGENCE : il n'y passe pas outre.
      const { unmount } = rendre(true, { landlordId: 50 });

      await marquerLaPenalite();
      const alerte = await within(screen.getByRole('dialog')).findByRole('alert');
      expect(texte(alerte.textContent), qui).toMatch(/^Un paiement en ligne de 157 500 F CFA est déjà en cours/);
      expect(screen.queryByText(fr.lease.schedule.lateFee.override.title), qui).toBeNull();
      expect(toastAdd, qui).not.toHaveBeenCalled();
      unmount();
    }
  });

  it('sur un bail sans agence, son bailleur se voit offrir de passer outre (passe 3, m2)', async () => {
    profils = [];
    avecEcheances([enRetard()]);
    refusSansPassageOutre = refusCheckoutEnCours();
    rendre(true, { agencyId: null, landlordId: 50 });

    await marquerLaPenalite();
    expect(await screen.findByText(fr.lease.schedule.lateFee.override.title)).toBeTruthy();
    expect(toastAdd).not.toHaveBeenCalled();
  });

  it('sur un bail sans agence, un autre que son bailleur lit le 409 (passe 3, m3)', async () => {
    profils = [AGENT_DE_L_AGENCE];
    avecEcheances([enRetard()]);
    refusSansPassageOutre = refusCheckoutEnCours();
    rendre(true, { agencyId: null, landlordId: 7 });

    await marquerLaPenalite();
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent(/déjà en cours/);
    expect(screen.queryByText(fr.lease.schedule.lateFee.override.title)).toBeNull();
  });

  it('une échéance annulée par un renouvellement : « Annulée », ni paiement ni pénalité (VERIF-596 passe 6, m-i)', () => {
    // Montants encore dus, pénalité comprise : la ressource d'avant m-h (sonde E4). Le statut seul
    // doit suffire à retirer les gestes.
    avecEcheances([enRetard({ status: 'cancelled' })]);
    providers.mockReturnValue(['wave']);
    rendre(true);

    const annulee = ligne(/août 2026/);
    expect(within(annulee).getByText(fr.lease.schedule.status.cancelled)).toBeTruthy();
    expect(within(annulee).queryByText(fr.lease.schedule.status.other)).toBeNull();
    expect(within(annulee).queryByText(fr.lease.schedule.status.late)).toBeNull();
    expect(within(annulee).queryAllByRole('button')).toHaveLength(0);
    expect(within(annulee).queryByTestId('penalite')).toBeNull();
    expect(texte(annulee.textContent)).not.toContain(fr.lease.schedule.lateFee.atAgency);
  });

  it('pas de « Pénalité réglée » pour le locataire : ni menu, ni geste', () => {
    avecEcheances([enRetard()]);
    rendre(false);
    expect(screen.queryByRole('button', { name: /Autres gestes pour/ })).toBeNull();
  });

  it('la gestion n’a pas « Payer » sur la ligne (décision 3 a) : « Encaisser » ouvre le paiement reçu de CETTE échéance', () => {
    providers.mockReturnValue(['wave']);
    avecEcheances([PAYEE, enRetard()]);
    const onEncaisser = vi.fn();
    rendre(true, {}, { onEncaisser });
    expect(screen.queryByRole('button', { name: /^Payer / })).toBeNull();
    expect(within(ligne(/juillet 2026/)).queryByRole('button', { name: fr.lease.fiche.echeancier.encaisser })).toBeNull();
    fireEvent.click(within(ligne(/août 2026/)).getByRole('button', { name: fr.lease.fiche.echeancier.encaisser }));
    expect(onEncaisser).toHaveBeenCalledWith(12);
  });

  it('TCK-3011 (D2) — « Encaisser » suit la LIGNE : une échéance en échec que l’API n’encaisse pas ne l’offre pas', () => {
    avecEcheances([enRetard({ status: 'failed', abilities: { pay: false, remind: false, record_payment: false } })]);
    const onEncaisser = vi.fn();
    const { unmount } = rendre(true, {}, { onEncaisser });
    expect(within(ligne(/août 2026/)).queryByRole('button', { name: fr.lease.fiche.echeancier.encaisser })).toBeNull();
    unmount();

    avecEcheances([enRetard({ abilities: { pay: false, remind: false, record_payment: true } })]);
    rendre(true, {}, { onEncaisser });
    expect(within(ligne(/août 2026/)).getByRole('button', { name: fr.lease.fiche.echeancier.encaisser })).toBeTruthy();
  });
});

describe('LeaseSchedule — le montant annoncé est celui que la passerelle encaissera (AC12)', () => {
  it('pénalité NON encaissée en ligne : bouton à 150 000, pénalité rappelée à part', async () => {
    providers.mockReturnValue(['wave']);
    avecEcheances([enRetard({ late_fee_payable_online: false, amount_due: 150000 })]);
    rendre();

    const bouton = screen.getByRole('button', { name: /^Payer / });
    expect(texte(bouton.textContent)).toBe('Payer 150 000 F CFA');

    fireEvent.click(bouton);
    const dialogue = await screen.findByRole('dialog');
    expect(texte(within(dialogue).getByTestId('montant-total').textContent)).toBe('150 000 F CFA');
    expect(within(dialogue).queryByText(fr.payments.gateway.breakdown.lateFee)).toBeNull();
    expect(texte(within(dialogue).getByText(/auprès de l’agence/).textContent)).toContain('7 500 F CFA');
  });

  it('pénalité encaissée en ligne : loyer, puis pénalité, puis le total rendu par l’API', async () => {
    providers.mockReturnValue(['wave']);
    avecEcheances([enRetard({ late_fee_payable_online: true, amount_due: 157500 })]);
    rendre();

    fireEvent.click(screen.getByRole('button', { name: /^Payer / }));
    const dialogue = await screen.findByRole('dialog');
    const termes = within(dialogue).getAllByRole('term').map((dt) => dt.textContent);
    expect(termes).toEqual([
      fr.payments.gateway.breakdown.rent,
      fr.payments.gateway.breakdown.lateFee,
      fr.payments.gateway.breakdown.total,
    ]);
    const valeurs = within(dialogue).getAllByRole('definition').map((dd) => texte(dd.textContent));
    expect(valeurs).toEqual(['150 000 F CFA', '7 500 F CFA', '157 500 F CFA']);
    expect(within(dialogue).queryByText(/auprès de l’agence/)).toBeNull();
  });
});

describe('LeaseSchedule — lien de paiement (TCK-602)', () => {
  it('qui gère le bail obtient le lien d’une échéance due, et il part au presse-papiers', async () => {
    avecEcheances([PAYEE, enRetard()]);
    const url = 'https://www.takussan.com/pay/' + 'a'.repeat(43);
    issuePaymentLink.mockResolvedValue({ data: { url, expires_at: null } });
    // `userEvent.setup()` pose son propre presse-papiers : le nôtre se pose APRÈS.
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    rendre(true);

    expect(within(ligne(/juillet 2026/)).queryByRole('button', { name: /Autres gestes pour/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /Autres gestes pour Loyer · août 2026/ }));
    fireEvent.click(await screen.findByTestId('lien-de-paiement'));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(url));
    expect(issuePaymentLink).toHaveBeenCalledWith({ paymentId: 12 });
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: fr.lease.schedule.paymentLink.copied, type: 'success' }));
  });

  // TCK-3186 (P264.06) — l'agence sait si son lien a été ouvert, là où elle le copie.
  it.each([
    ['ouvert', '2026-08-12T09:30:00+00:00', /Copier le lien de paiement\s*Ouvert le 12 août/],
    ['jamais ouvert', null, /^Copier le lien de paiement$/],
  ])('le geste dit quand le lien a été ouvert — %s', async (_cas, ouvertLe, attendu) => {
    avecEcheances([enRetard({ payment_link_opened_at: ouvertLe })]);
    rendre(true);

    await userEvent.setup().click(screen.getByRole('button', { name: /Autres gestes pour Loyer · août 2026/ }));
    expect(await screen.findByTestId('lien-de-paiement')).toHaveTextContent(attendu);
  });

  it('le locataire ne voit pas l’action', () => {
    avecEcheances([enRetard()]);
    rendre(false);
    expect(screen.queryByTestId('lien-de-paiement')).toBeNull();
  });
});

describe('LeaseSchedule — fournisseurs lus sur le paiement (TCK-602, AC24)', () => {
  it('le locataire voit « Payer » quand le point d’entrée rend ["wave"], lu sur la première échéance due', () => {
    avecEcheances([PAYEE, enRetard()]);
    providers.mockReturnValue(['wave']);
    rendre(false);

    expect(providersLus).toHaveBeenLastCalledWith('lease-payments', 12);
    expect(screen.getByRole('button', { name: /^Payer / })).toBeInTheDocument();
  });

  it('une échéance annulée ne sert pas à lire les fournisseurs (raccord TCK-596)', () => {
    avecEcheances([enRetard({ status: 'cancelled' })]);
    providers.mockReturnValue(['wave']);
    rendre(false);

    expect(providersLus).toHaveBeenLastCalledWith('lease-payments', null);
  });

  it('et ne le voit pas quand il rend []', () => {
    avecEcheances([PAYEE, enRetard()]);
    providers.mockReturnValue([]);
    rendre(false);

    expect(screen.queryByRole('button', { name: /^Payer / })).toBeNull();
  });
});

/**
 * TCK-1264 (P146.02) — `displayStatus` suit chaque cas de `PaymentStatus` de l'API : une échéance
 * remboursée ou en échec ne s'affiche plus « Autre ». Libellés repris de `payments.status`.
 */
describe('LeaseSchedule — un libellé par statut de PaymentStatus (TCK-1264, P146.02)', () => {
  const DANS_UN_AN = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().slice(0, 10);

  it.each([
    ['pending', DANS_UN_AN, fr.lease.schedule.status.pending],
    // TCK-2645 (lot 3) — « Payé le 3 juil. », « En retard de N j » : l'état et sa date.
    ['paid', '2026-07-05', /^Payé le 3 juil\.$/],
    ['late', '2026-07-05', /^En retard de \d+ j$/],
    ['partially_paid', '2026-07-05', fr.payments.status.partially_paid],
    ['failed', '2026-07-05', fr.payments.status.failed],
    ['refunded', '2026-07-05', fr.payments.status.refunded],
    ['cancelled', '2026-07-05', fr.lease.schedule.status.cancelled],
  ] as const)('« %s » s’affiche par son libellé, jamais « Autre »', (status, due_date, libelle) => {
    avecEcheances([{ ...PAYEE, status, due_date }]);
    rendre();

    const echeance = ligne(/juillet 2026|250 000/);
    expect(within(echeance).getByText(libelle)).toBeTruthy();
    expect(within(echeance).queryByText(fr.lease.schedule.status.other)).toBeNull();
  });

  it('une restitution de dépôt `pending` échue n’est jamais « En retard » : elle n’est plus parmi les loyers (TCK-2645)', () => {
    avecEcheances([
      { ...PAYEE, payment_type: 'deposit_refund', status: 'pending', due_date: '2026-07-05', paid_at: null },
      { ...PAYEE, id: 15, reference_number: 'LP-2026-0015', period_start: '2026-09-01', period_end: '2026-09-30' },
    ]);
    rendre();

    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByText(fr.lease.schedule.status.late)).toBeNull();
  });
});

describe('LeaseSchedule — la ligne de la maquette (TCK-2645)', () => {
  it('AC5 — la caution n’est pas parmi les loyers ; « Payé » porte `--success`', () => {
    avecEcheances([{ ...PAYEE, id: 20, payment_type: 'deposit', period_start: '2026-06-25' }, PAYEE]);
    rendre();
    const lignes = screen.getAllByRole('listitem');
    expect(lignes).toHaveLength(1);
    expect(texte(lignes[0].textContent)).toMatch(/^Loyer · juillet 2026/);
    const paye = within(lignes[0]).getByText(/^Payé le 3 juil\.$/);
    expect(paye.closest('[class*="text-success"]')).not.toBeNull();
    expect(paye.closest('[class*="text-primary"]')).toBeNull();
  });

  it('l’échéance en cours en tête : les retards, puis les dues, puis le passé du plus récent au plus ancien', () => {
    avecEcheances([
      PAYEE,
      { ...PAYEE, id: 16, period_start: '2026-06-01', period_end: '2026-06-30', due_date: '2026-06-05' },
      enRetard(),
      { ...enRetard({ id: 17 }), status: 'pending', is_overdue: false, late_fee_amount: null, late_fee_outstanding: 0, period_start: '2026-09-01', period_end: '2026-09-30', due_date: '2026-09-05' },
      { ...PAYEE, id: 18, payment_type: 'charges', period_start: '2026-08-01', period_end: '2026-08-31', due_date: '2026-08-05', status: 'paid' },
    ]);
    rendre();
    const ordre = screen.getAllByRole('listitem').map((li) => li.getAttribute('data-testid'));
    expect(ordre).toEqual(['echeance-12', 'echeance-17', 'echeance-18', 'echeance-11', 'echeance-16']);
    expect(texte(screen.getByTestId('echeance-18').querySelector('p')?.textContent)).toBe('Charges · août 2026');
  });

  it('`limite` montre les N prochaines, puis « Les n échéances » déplie', () => {
    avecEcheances([PAYEE, enRetard(), { ...PAYEE, id: 16, period_start: '2026-06-01', due_date: '2026-06-05' }]);
    rendre(false, {}, { limite: 2 });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Les 3 échéances' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('l’état vide du locataire parle de son logement, jamais « Générez l’échéancier »', () => {
    avecEcheances([]);
    rendre(false, {}, { locataire: true });
    expect(screen.getByText(fr.lease.fiche.echeancier.videLocataireTitre)).toBeInTheDocument();
    expect(screen.queryByText(fr.lease.schedule.empty_description)).toBeNull();
  });
});

/**
 * TCK-1831 (P183.01) — le retard affiché est celui que sert l'API (`is_overdue`, règle de
 * `scopeOverdue`) : l'échéance du jour reste « En attente », quelle que soit l'heure UTC où le
 * navigateur la lit. Avant, `new Date(due_date) < new Date()` la passait « En retard » dès minuit UTC.
 */
describe('LeaseSchedule — le retard est celui de l’API (TCK-1831, P183.01)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-23T09:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('une échéance `pending` due le jour même s’affiche « En attente »', () => {
    avecEcheances([{ ...PAYEE, status: 'pending', due_date: '2026-10-23', paid_at: null, is_overdue: false }]);
    rendre();

    const echeance = ligne(/juillet 2026|250 000/);
    expect(within(echeance).getByText(fr.lease.schedule.status.pending)).toBeTruthy();
    expect(within(echeance).queryByText(fr.lease.schedule.status.late)).toBeNull();
    expect(echeance.className).not.toContain('bg-destructive');
  });

  it('une échéance `pending` que l’API dit échue s’affiche « En retard »', () => {
    avecEcheances([{ ...PAYEE, status: 'pending', due_date: '2026-10-22', paid_at: null, is_overdue: true }]);
    rendre();

    const echeance = ligne(/juillet 2026|250 000/);
    // TCK-2645 (lot 3) — le compte des jours part d'aujourd'hui à Dakar, une fois l'échéance dite échue.
    expect(within(echeance).getByText('En retard de 1 j')).toBeTruthy();
  });
});

/**
 * TCK-2645 (lot 3) — maquette a-1, bureau : l'échéancier est la TABLE de la maquette (Période ·
 * Échéance · Montant · Pénalité · Statut), sans quitter la liste. jsdom n'applique aucune media-query :
 * on fixe ici la structure (en-tête commun, sous-grilles, libellés masqués à l'œil seulement), la
 * mise en page se relève au navigateur (`fidelite compare`, balayage 768-1440).
 */
describe('LeaseSchedule — la table de la maquette au bureau (TCK-2645, lot 3)', () => {
  const NOVEMBRE = enRetard({ id: 30, period_start: '2026-11-01', period_end: '2026-11-30', due_date: '2026-11-05', late_fee_payable_online: true });

  it('« En retard de 6 j » compté depuis l’échéance que l’API dit échue ; jamais sans elle', () => {
    avecEcheances([NOVEMBRE, { ...NOVEMBRE, id: 31, status: 'pending', is_overdue: false, period_start: '2026-10-01', due_date: '2026-10-05', late_fee_amount: null, late_fee_outstanding: 0 }]);
    rendre(true, {}, { aujourdhui: '2026-11-11' });
    expect(within(screen.getByTestId('echeance-30')).getByText('En retard de 6 j')).toBeTruthy();
    // Échue d'après l'horloge, mais l'API ne la dit pas en retard : « À venir », sans compte.
    expect(within(screen.getByTestId('echeance-31')).getByText(fr.lease.schedule.status.pending)).toBeTruthy();
    expect(within(screen.getByTestId('echeance-31')).queryByText(/En retard/)).toBeNull();
  });

  it('« Payé le 29 oct. » d’une échéance qui a porté une pénalité : en attention ; dans le délai de grâce : en succès', () => {
    avecEcheances([
      { ...PAYEE, id: 40, period_start: '2026-10-01', due_date: '2026-10-05', paid_at: '2026-10-29T10:00:00+00:00', late_fee_amount: 7500, late_fee_paid_at: '2026-10-29T10:00:00+00:00' },
      // Réglée après l'échéance mais sans pénalité (délai de grâce) : pas un retard.
      { ...PAYEE, id: 41, period_start: '2026-09-01', due_date: '2026-09-05', paid_at: '2026-09-08T10:00:00+00:00' },
    ]);
    rendre(true);
    expect(within(screen.getByTestId('echeance-40')).getByText('Payé le 29 oct.').closest('[data-tone]')?.getAttribute('data-tone')).toBe('attention');
    expect(within(screen.getByTestId('echeance-41')).getByText('Payé le 8 sept.').closest('[data-tone]')?.getAttribute('data-tone')).toBe('success');
  });

  it('un en-tête commun, visuel seulement, et des lignes qui en suivent les colonnes', () => {
    avecEcheances([NOVEMBRE, PAYEE]);
    rendre(true);
    const entete = screen.getByTestId('entete-echeancier');
    expect(entete.getAttribute('aria-hidden')).toBe('true');
    expect(entete).toHaveClass('max-lg:hidden', 'lg:grid-cols-subgrid');
    expect([...entete.children].map((c) => c.textContent)).toEqual(['Période', 'Échéance', 'Montant', 'Pénalité', 'Statut', '']);
    // Plus large que sa carte (1024-1280, bail de 22 échéances mesuré) : la grille défile dans la carte, jamais rognée.
    expect(screen.getByTestId('grille-echeancier')).toHaveClass('lg:grid', 'lg:overflow-x-auto');
    expect(screen.getByTestId('echeancier')).toHaveClass('lg:col-span-full', 'lg:grid-cols-subgrid');
    // La ligne garde l'écart de colonnes de la grille : son `gap-2` du téléphone ne doit pas le réduire au bureau.
    expect(screen.getByTestId('grille-echeancier')).toHaveClass('lg:gap-x-6');
    for (const li of screen.getAllByRole('listitem')) expect(li).toHaveClass('lg:gap-x-6');
  });

  it('chaque cellule garde son libellé pour qui écoute : masqué à l’œil au bureau, jamais retiré', () => {
    avecEcheances([NOVEMBRE, PAYEE]);
    rendre(true);
    const retard = screen.getByTestId('echeance-30');
    expect(texte(retard.textContent)).toContain('Loyer · novembre 2026');
    expect(texte(retard.textContent)).toContain('Échéance : 5 nov.');
    expect(texte(screen.getByTestId('penalite').textContent)).toBe('Pénalité 7 500 F · due');
    const masques = [...retard.querySelectorAll('.lg\\:sr-only')].map((e) => texte(e.textContent));
    expect(masques).toEqual(['Loyer · ', 'Échéance : ', 'Pénalité ', ' · due']);
    // Le mois s'écrit avec sa capitale au bureau (« Novembre 2026 ») ; la ligne payée n'a pas de pénalité : un tiret, muet.
    expect(retard.querySelector('.lg\\:capitalize')?.textContent).toBe('novembre 2026');
    const tiret = within(screen.getByTestId('echeance-11')).getByText('—');
    expect(tiret.getAttribute('aria-hidden')).toBe('true');
    expect(tiret).toHaveClass('max-lg:hidden');
  });

  it('« Les n échéances » tenu par la fiche : ni bouton sous la liste, ni repli sans elle', () => {
    avecEcheances([PAYEE, enRetard(), { ...PAYEE, id: 16, period_start: '2026-06-01', due_date: '2026-06-05' }]);
    const { rerender } = rendre(false, {}, { limite: 2, toutes: false });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Les 3 échéances' })).toBeNull();
    rerender(withIntl(<LeaseSchedule leaseId={1} agencyId={1} landlordId={7} limite={2} toutes />));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('TCK-608 — « Doublon remboursé » dans le menu d’une échéance dont un encaissement en double reste à rendre', async () => {
    avecEcheances([{ ...PAYEE, duplicate_refund_pending: true }]);
    markDuplicateRefunded.mockResolvedValue({});
    rendre(true);

    await userEvent.setup().click(screen.getByRole('button', { name: /Autres gestes pour Loyer · juillet 2026/ }));
    await userEvent.setup().click(await screen.findByRole('menuitem', { name: fr.lease.fiche.echeancier.doublonRembourse.action }));
    expect(markDuplicateRefunded).toHaveBeenCalledWith({ paymentId: 11 });
    await waitFor(() => expect(toastAdd).toHaveBeenCalledWith({ title: fr.lease.fiche.echeancier.doublonRembourse.fait, type: 'success' }));
  });

  it('P352.01, P352.07 — le reste à rembourser se lit sur la ligne ; encaissé par Takussan, l’agence n’a pas de geste', () => {
    avecEcheances([{ ...PAYEE, duplicate_refund_pending: true, duplicate_refund_amount: 100000 }]);
    const { unmount } = rendre(true);
    expect(screen.getByTestId('trop-paye')).toHaveTextContent(/^Payé en trop, à rembourser : 100\s000/);
    unmount();

    avecEcheances([{ ...PAYEE, duplicate_refund_pending: true, duplicate_refund_amount: 100000, duplicate_refund_by_platform: true }]);
    rendre(true);
    expect(screen.getByTestId('trop-paye')).toHaveTextContent('Le remboursement passe par Takussan.');
    expect(screen.queryByRole('button', { name: /Autres gestes pour Loyer · juillet 2026/ })).toBeNull();
  });

  it('TCK-608 — ni sans doublon à rendre, ni pour le locataire', () => {
    avecEcheances([PAYEE]);
    const { unmount } = rendre(true);
    expect(screen.queryByRole('button', { name: /Autres gestes pour Loyer · juillet 2026/ })).toBeNull();
    unmount();

    avecEcheances([{ ...PAYEE, duplicate_refund_pending: true }]);
    rendre(false);
    expect(screen.queryByRole('button', { name: /Autres gestes pour Loyer · juillet 2026/ })).toBeNull();
  });
});
