/**
 * TCK-587, TCK-3209 (ADR-0139) — la fiche d'un reversement offre les gestes que l'API rend pour ce lecteur
 * (`abilities`), et garde grisé, avec sa phrase, celui que les quatre yeux retiennent (`held_by_segregation`).
 *
 * Qui tient quel geste se juge côté API (`GestesDuReversementTest`) : ces tests gardent la lecture.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import fr from '@/messages/fr.json';
import { withIntl } from '@/test/intl';
import type { Payout, PayoutAbilities } from '@/types/invoice';
import { PayoutDetailDialog } from '../PayoutDetailDialog';

const mutation = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const PAYOUT = vi.hoisted(() => ({
  current: {
    id: 7,
    reference_number: 'PO-7',
    landlord_id: 42,
    issued_by_id: 9,
    approved_by_id: null as number | null,
    agency_id: 3,
    status: 'pending',
    gross_amount: 100000,
    commission_amount: 10000,
    net_amount: 90000,
    currency: 'XOF',
    payment_method: null as string | null,
    payee_role: 'landlord' as string,
    payout_method_id: null as number | null,
    payout_method_masked: null as string | null,
    approved_destination_masked: null as string | null,
    created_at: '2026-10-01T00:00:00Z',
    abilities: undefined as PayoutAbilities | undefined,
    held_by_segregation: null as Payout['held_by_segregation'],
    no_approver_left: undefined as boolean | undefined,
    other_preparer_available: undefined as boolean | undefined,
    issuer: undefined as Payout['issuer'],
    approver: undefined as Payout['approver'],
  },
}));
const DESTINATIONS = vi.hoisted(() => ({
  current: {
    isLoading: false,
    data: {
      data: [
        { id: 8, kind: 'wave', masked_identifier: '•••• 4567', is_default: true, verified: true },
        { id: 9, kind: 'wave', masked_identifier: '•••• 0000', is_default: false, verified: false },
        { id: 10, kind: 'orange_money', masked_identifier: '•••• 8899', is_default: false, verified: true },
      ] as unknown[],
    },
  },
}));
const REPONSE = vi.hoisted(() => ({ isLoading: false, isError: false, error: null, data: { data: {} } }));
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/lib/queries/payments', () => ({
  usePayout: () => {
    REPONSE.data.data = PAYOUT.current;
    return REPONSE;
  },
  usePayoutApprove: () => mutation,
  useBeneficiaryPayoutMethods: () => DESTINATIONS.current,
  usePayoutMarkProcessed: () => mutation,
  usePayoutMarkFailed: () => mutation,
  usePayoutCancel: () => mutation,
}));

const MARQUER = fr.payments.payoutDetail.markProcessed;
const ANNULER = fr.payments.payoutDetail.cancel;
const ECHOUER = fr.payments.payoutDetail.markFailed;

/** Ce que l'API rend à ce lecteur : les gestes possibles, et celui que les quatre yeux retiennent. */
function gestes(possibles: readonly (keyof PayoutAbilities)[], retenu: Payout['held_by_segregation'] = null) {
  PAYOUT.current = {
    ...PAYOUT.current,
    abilities: {
      approve: possibles.includes('approve'),
      pay: possibles.includes('pay'),
      cancel: possibles.includes('cancel'),
      mark_failed: possibles.includes('mark_failed'),
    },
    held_by_segregation: retenu,
  };
}

function rendre() {
  render(withIntl(<PayoutDetailDialog payoutId={7} onClose={() => {}} />));
}

describe('PayoutDetailDialog — les gestes que l’API rend (TCK-587, TCK-3209)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    PAYOUT.current = { ...PAYOUT.current, status: 'pending', approved_by_id: null, payment_method: null };
  });

  it('ne propose aucun geste à qui l’API n’en rend aucun', () => {
    gestes([]);
    rendre();

    expect(screen.getByText('PO-7', { exact: false })).toBeInTheDocument();
    for (const name of [MARQUER, ANNULER, ECHOUER]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('sans `abilities`, aucun geste : l’écran ne devine rien du statut', () => {
    PAYOUT.current = { ...PAYOUT.current, abilities: undefined };
    rendre();

    expect(screen.queryByRole('button', { name: MARQUER })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ANNULER })).not.toBeInTheDocument();
  });

  it('propose les trois gestes d’un reversement à payer', () => {
    gestes(['pay', 'cancel', 'mark_failed']);
    rendre();

    for (const name of [MARQUER, ANNULER, ECHOUER]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it.each(['failed', 'awaiting_approval'])('un reversement « %s » s’annule, sans rien d’un paiement', async (status) => {
    PAYOUT.current = { ...PAYOUT.current, status };
    gestes(['cancel']);
    rendre();

    expect(screen.queryByRole('button', { name: MARQUER })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ECHOUER })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(fr.payments.payoutDetail.transactionId)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: ANNULER }));
    // TCK-4091 (P391.03) — comme « Refuser » de la file : un motif d'abord, l'API n'annule pas sans lui.
    const confirmer = await screen.findByRole('button', { name: 'Annuler le reversement' });
    expect(confirmer).toBeDisabled();
    expect(mutation.mutateAsync).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(fr.payments.saisie.motif), { target: { value: ' Montant à revoir ' } });
    fireEvent.click(confirmer);
    await waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledWith({ reason: 'Montant à revoir' }));
  });
});

const APPROUVER = fr.payments.payoutDetail.approve;

describe('PayoutDetailDialog — les quatre yeux se disent (TCK-594, ADR-0039 §4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    PAYOUT.current = { ...PAYOUT.current, status: 'awaiting_approval', approved_by_id: null, payment_method: null };
  });

  it("refuse VISIBLEMENT l'approbation à celui qui a préparé", () => {
    gestes(['cancel'], 'approve');
    rendre();

    expect(screen.getByText(fr.payments.payoutDetail.approveSelfRefused)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: APPROUVER })).toBeDisabled();
  });

  it('laisse approuver un second membre', () => {
    gestes(['approve', 'cancel']);
    rendre();

    expect(screen.getByRole('button', { name: APPROUVER })).toBeEnabled();
    expect(screen.queryByText(fr.payments.payoutDetail.approveSelfRefused)).not.toBeInTheDocument();
  });

  it("dit à l'approbateur qu'il ne paie pas, et exige la référence hors espèces", () => {
    PAYOUT.current = { ...PAYOUT.current, status: 'pending', approved_by_id: 11, payment_method: 'wave' };
    gestes(['cancel', 'mark_failed'], 'pay');
    rendre();

    expect(screen.getByText(fr.payments.payoutDetail.paySelfRefused)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: MARQUER })).toBeDisabled();
  });

  it('le payeur ne marque payé qu’avec la référence de la transaction', async () => {
    PAYOUT.current = { ...PAYOUT.current, status: 'pending', approved_by_id: 11, payment_method: 'wave', payout_method_id: 8 };
    gestes(['pay', 'cancel', 'mark_failed']);
    rendre();

    const bouton = screen.getByRole('button', { name: MARQUER });
    expect(bouton).toBeDisabled();
    fireEvent.change(screen.getByLabelText(fr.payments.payoutDetail.transactionId), { target: { value: 'WAVE-778' } });
    expect(bouton).toBeEnabled();
  });
});

// P293.02, P293.03 (TCK-3451) — quand personne ne peut approuver, la fiche le dit et cite les sorties.
describe('PayoutDetailDialog — plus personne pour approuver (P293.02)', () => {
  const PERSONNE = "Aucun autre membre de l'agence ne peut approuver ce reversement aujourd'hui. Nommez un second administrateur ou déléguez ce rôle.";
  const REFAIRE = 'Vous pouvez aussi l\'annuler et le faire préparer par un autre membre : vous l\'approuverez.';
  const constat = (no_approver_left?: boolean, other_preparer_available?: boolean) => {
    PAYOUT.current = { ...PAYOUT.current, status: 'awaiting_approval', approved_by_id: null, payment_method: null, no_approver_left, other_preparer_available };
  };
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => constat());

  it('au préparateur, à la place de « un autre membre doit l’approuver », avec les deux sorties', () => {
    constat(true, true);
    gestes(['cancel'], 'approve');
    rendre();

    expect(screen.getByText(PERSONNE, { exact: false })).toHaveTextContent(`${PERSONNE} ${REFAIRE}`);
    expect(screen.queryByText(fr.payments.payoutDetail.approveSelfRefused)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: APPROUVER })).toBeDisabled();
  });

  it('sans autre préparateur, ou à qui n’approuverait pas : le constat seul, une fois', () => {
    constat(true, false);
    gestes(['cancel']);
    rendre();

    expect(screen.getAllByText(PERSONNE)).toHaveLength(1);
    expect(screen.queryByText(REFAIRE, { exact: false })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: APPROUVER })).not.toBeInTheDocument();
  });

  it.each([false, undefined])('drapeau %s : la phrase d’aujourd’hui', (drapeau) => {
    constat(drapeau, false);
    gestes(['cancel'], 'approve');
    rendre();

    expect(screen.getByText(fr.payments.payoutDetail.approveSelfRefused)).toBeInTheDocument();
    expect(screen.queryByText(PERSONNE, { exact: false })).not.toBeInTheDocument();
  });
});

// P293.06 (TCK-3581) — le personnel lit qui a approuvé, et qui n'est plus membre ; le bailleur ne reçoit ni l'un ni l'autre.
describe('PayoutDetailDialog — qui a préparé, qui a approuvé (P293.06)', () => {
  const auteurs = (issuer: Payout['issuer'], approver?: Payout['approver']) => {
    PAYOUT.current = { ...PAYOUT.current, status: 'pending', approved_by_id: 11, issuer, approver };
    gestes([]);
    rendre();
  };
  const valeur = (libelle: string) => screen.getByText(libelle).nextElementSibling;
  afterEach(() => {
    PAYOUT.current = { ...PAYOUT.current, approved_by_id: null, issuer: undefined, approver: undefined };
  });

  it('nomme l’approbateur, et dit parti celui des deux qui l’est', () => {
    auteurs({ id: 9, name: 'Awa Diop', no_longer_member: true }, { id: 11, name: 'Moussa Fall', no_longer_member: false });
    expect(valeur('Préparé par')).toHaveTextContent(/^Awa Diop, qui n'est plus membre de l'agence$/);
    expect(valeur('Approuvé par')).toHaveTextContent(/^Moussa Fall$/);
  });

  it('sans `approver`, ni approbateur ni départ', () => {
    auteurs({ id: 9, name: 'Awa Diop' });
    expect(valeur('Préparé par')).toHaveTextContent(/^Awa Diop$/);
    expect(screen.queryByText('Approuvé par')).not.toBeInTheDocument();
  });
});

describe('PayoutDetailDialog — le paiement part vers une destination vérifiée (TCK-594, ADR-0039 §6)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    PAYOUT.current = { ...PAYOUT.current, status: 'pending', approved_by_id: null, payment_method: 'wave', payee_role: 'landlord', payout_method_id: null };
    DESTINATIONS.current = { ...DESTINATIONS.current };
  });

  it('ne propose que les destinations vérifiées du moyen choisi, et envoie celle retenue', async () => {
    gestes(['pay', 'cancel', 'mark_failed']);
    rendre();

    await userEvent.click(screen.getByRole('combobox', { name: fr.payments.payoutDetail.payDestination }));
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['Wave · •••• 4567']);
    await userEvent.click(screen.getByRole('option', { name: 'Wave · •••• 4567' }));
    fireEvent.change(screen.getByLabelText(fr.payments.payoutDetail.transactionId), { target: { value: 'WAVE-778' } });
    fireEvent.click(screen.getByRole('button', { name: MARQUER }));

    await waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutation.mutateAsync.mock.calls[0][0]).toMatchObject({ payment_method: 'wave', payout_method_id: 8 });
  });

  it('refuse le paiement sans destination vérifiée, et dit pourquoi', () => {
    DESTINATIONS.current = { isLoading: false, data: { data: [] } };
    gestes(['pay', 'cancel', 'mark_failed']);
    rendre();

    fireEvent.change(screen.getByLabelText(fr.payments.payoutDetail.transactionId), { target: { value: 'WAVE-778' } });
    expect(screen.getByRole('button', { name: MARQUER })).toBeDisabled();
    expect(screen.getByText(fr.payments.payoutDetail.noVerifiedDestination)).toBeInTheDocument();
  });

  it('la caution rendue au locataire ne demande aucune destination', () => {
    DESTINATIONS.current = { isLoading: false, data: { data: [] } };
    PAYOUT.current = { ...PAYOUT.current, payee_role: 'tenant' };
    gestes(['pay', 'cancel', 'mark_failed']);
    rendre();

    fireEvent.change(screen.getByLabelText(fr.payments.payoutDetail.transactionId), { target: { value: 'WAVE-778' } });
    expect(screen.getByRole('button', { name: MARQUER })).toBeEnabled();
  });
});

describe("PayoutDetailDialog — l'approbation couvre la destination (VERIF-594 M-4)", () => {
  const TOUTES = DESTINATIONS.current;
  beforeEach(() => {
    vi.clearAllMocks();
    PAYOUT.current = { ...PAYOUT.current, payee_role: 'landlord' };
    DESTINATIONS.current = {
      isLoading: false,
      data: {
        data: [
          ...TOUTES.data.data,
          { id: 12, kind: 'wave', masked_identifier: '•••• 2222', is_default: false, verified: true },
        ],
      },
    };
  });

  it("montre à l'approbateur la destination qu'il approuve", () => {
    PAYOUT.current = {
      ...PAYOUT.current, status: 'awaiting_approval', approved_by_id: null, payment_method: 'wave',
      payout_method_id: 8, payout_method_masked: '•••• 4567',
    };
    gestes(['approve', 'cancel']);
    rendre();

    expect(screen.getByText(fr.payments.payoutDetail.plannedDestination)).toBeInTheDocument();
    expect(screen.getByText('•••• 4567')).toBeInTheDocument();
    expect(screen.queryByText(fr.payments.payoutDetail.approveWithoutDestination)).not.toBeInTheDocument();
  });

  it('approuvé, le paiement ne propose que la destination approuvée', async () => {
    PAYOUT.current = {
      ...PAYOUT.current, status: 'pending', approved_by_id: 11, payment_method: 'wave',
      payout_method_id: 8, approved_destination_masked: '•••• 4567',
    };
    gestes(['pay', 'cancel', 'mark_failed']);
    rendre();

    await userEvent.click(screen.getByRole('combobox', { name: fr.payments.payoutDetail.payDestination }));
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['Wave · •••• 4567']);
    expect(screen.getByText(fr.payments.payoutDetail.approvedDestination)).toBeInTheDocument();
  });

  it('approuvé sans destination, il ne se paie vers aucune, et le dit', () => {
    PAYOUT.current = {
      ...PAYOUT.current, status: 'pending', approved_by_id: 11, payment_method: 'wave',
      payout_method_id: null, payout_method_masked: null, approved_destination_masked: null,
    };
    gestes(['pay', 'cancel', 'mark_failed']);
    rendre();

    fireEvent.change(screen.getByLabelText(fr.payments.payoutDetail.transactionId), { target: { value: 'WAVE-778' } });
    expect(screen.getByRole('button', { name: MARQUER })).toBeDisabled();
    expect(screen.getByText(fr.payments.payoutDetail.approvedDestinationOnly)).toBeInTheDocument();
  });
});

describe("PayoutDetailDialog — l'approbateur fixe la destination (VERIF-594 N-1)", () => {
  const CHOIX = fr.payments.payoutDetail.approveDestination;
  beforeEach(() => {
    vi.clearAllMocks();
    PAYOUT.current = {
      ...PAYOUT.current, status: 'awaiting_approval', approved_by_id: null, payment_method: null, payee_role: 'landlord',
      payout_method_id: null, payout_method_masked: null, approved_destination_masked: null,
    };
    DESTINATIONS.current = {
      isLoading: false,
      data: {
        data: [
          { id: 8, kind: 'wave', masked_identifier: '•••• 4567', is_default: true, verified: true },
          { id: 9, kind: 'wave', masked_identifier: '•••• 0000', is_default: false, verified: false },
          { id: 10, kind: 'orange_money', masked_identifier: '•••• 8899', is_default: false, verified: true },
        ],
      },
    };
  });

  it('propose les seules destinations vérifiées, présélectionne celle par défaut, et l’envoie', async () => {
    gestes(['approve', 'cancel']);
    rendre();

    const choix = screen.getByRole('combobox', { name: CHOIX });
    expect(choix).toHaveTextContent('Wave · •••• 4567 (vérifiée)');
    await userEvent.click(choix);
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual([
      'Sans destination (espèces ou chèque)',
      'Wave · •••• 4567 (vérifiée)',
      'Orange Money · •••• 8899 (vérifiée)',
    ]);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByText(fr.payments.payoutDetail.approveWithoutDestination)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: APPROUVER }));
    await waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledWith({ payout_method_id: 8 }));
  });

  it('approuver sans destination se dit, et n’en envoie aucune', async () => {
    gestes(['approve', 'cancel']);
    rendre();

    await userEvent.click(screen.getByRole('combobox', { name: CHOIX }));
    await userEvent.click(await screen.findByRole('option', { name: 'Sans destination (espèces ou chèque)' }));
    expect(screen.getByText(fr.payments.payoutDetail.approveWithoutDestination)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: APPROUVER }));
    await waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledWith(undefined));
  });

  it('la caution rendue au locataire ne propose aucune destination', () => {
    PAYOUT.current = { ...PAYOUT.current, payee_role: 'tenant' };
    gestes(['approve', 'cancel']);
    rendre();

    expect(screen.queryByRole('combobox', { name: CHOIX })).not.toBeInTheDocument();
  });
});

// P269.03 (TCK-3269) — décision du porteur : tant que les destinations ne sont pas lues, l'approbation est fermée.
describe('PayoutDetailDialog — destinations non lues (P269.03)', () => {
  const SANS = fr.payments.payoutDetail.approveWithoutDestination;
  const relire = vi.fn();
  const lecture = (etat: object) => {
    DESTINATIONS.current = { isLoading: false, data: undefined, ...etat } as unknown as typeof DESTINATIONS.current;
  };
  const EN_ECHEC = { isError: true, error: new ApiError(500, {}), refetch: relire };

  beforeEach(() => {
    vi.clearAllMocks();
    PAYOUT.current = {
      ...PAYOUT.current, status: 'awaiting_approval', approved_by_id: null, payment_method: null, payee_role: 'landlord',
      payout_method_id: null, payout_method_masked: null, approved_destination_masked: null,
    };
  });

  it('lecture en échec : « Approuver » est fermé, l’échec se dit et se relance, rien n’est affirmé', () => {
    lecture(EN_ECHEC);
    gestes(['approve', 'cancel']);
    rendre();

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(SANS)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: APPROUVER })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: APPROUVER }));
    expect(mutation.mutateAsync).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(relire).toHaveBeenCalledTimes(1);
  });

  it('lecture en cours : « Approuver » est fermé, sans alerte ni « Aucune destination »', () => {
    lecture({ isLoading: true });
    gestes(['approve', 'cancel']);
    rendre();

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(SANS)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: APPROUVER })).toBeDisabled();
  });

  it('liste lue et vide : le texte et l’approbation d’aujourd’hui', async () => {
    lecture({ data: { data: [] } });
    gestes(['approve', 'cancel']);
    rendre();

    expect(screen.getByText(SANS)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: APPROUVER }));
    await waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledWith(undefined));
  });

  it('la caution d’un locataire n’a pas de destination : elle s’approuve sans cette lecture', () => {
    lecture({});
    PAYOUT.current = { ...PAYOUT.current, payee_role: 'tenant' };
    gestes(['approve', 'cancel']);
    rendre();

    expect(screen.getByRole('button', { name: APPROUVER })).toBeEnabled();
  });

  it('au paiement, un échec ne dit pas « aucune destination vérifiée », et rien ne part', () => {
    lecture(EN_ECHEC);
    PAYOUT.current = { ...PAYOUT.current, status: 'pending', payment_method: 'wave' };
    gestes(['pay', 'cancel', 'mark_failed']);
    rendre();

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(fr.payments.payoutDetail.noVerifiedDestination)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(fr.payments.payoutDetail.transactionId), { target: { value: 'WAVE-778' } });
    expect(screen.getByRole('button', { name: MARQUER })).toBeDisabled();
  });
});
