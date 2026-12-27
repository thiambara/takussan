/**
 * TCK-2764 (AC9) — abandonner un brouillon de bail : l'action n'existe que sur un brouillon, cède la
 * place à sa raison quand une échéance est saisie, et son dialogue nomme la candidature d'origine
 * avec une case DÉCOCHÉE. Décochée, un seul `DELETE` ; cochée, le geste de la candidature suit, sur
 * le statut que la réponse du `DELETE` rend.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ContexteGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import type { GardeDoubleFacteurFn } from '@/lib/double-facteur';
import type { LeaseWithRelations } from '@/lib/queries/leases';
import { withIntl } from '@/test/intl';
import type { BookingStatus } from '@/types/booking';
import type { LeaseAbilities, LeasePayment } from '@/types/lease';
import { AbandonnerLeBrouillon } from '../AbandonnerLeBrouillon';
import { abandonEmpeche, gestesSecondaires, raisonDAbandonEmpeche } from '../gestes';

const apiRequestMock = vi.fn();
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiRequest: (...args: unknown[]) => apiRequestMock(...args),
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ token: 'jeton' }) }));
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const toastAdd = vi.fn();
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: toastAdd }) }));

const GESTION: LeaseAbilities = {
  renew: false,
  review_rent: false,
  record_payment: true,
  refund_deposit: false,
  request_early_termination: false,
  update: true,
  add_document: true,
  download_contract: true,
  leave_review: false,
  give_notice: false,
  abandon: true,
};

function bail(partiel: Partial<LeaseWithRelations> = {}): LeaseWithRelations {
  return {
    id: 7,
    status: 'draft',
    type: 'residential_rent',
    booking_id: 31,
    abilities: GESTION,
    tenant: { id: 3, first_name: 'Awa', last_name: 'Ndiaye' },
    origin_booking: { id: 31, status: 'confirmed' },
    ...partiel,
  } as LeaseWithRelations;
}

function echeance(partiel: Partial<LeasePayment>): LeasePayment {
  return { id: 1, payment_type: 'deposit', status: 'pending', ...partiel } as LeasePayment;
}

describe('gestesSecondaires — l’abandon (TCK-3011 : l’API juge le brouillon, l’échéance, l’état des lieux)', () => {
  it('`abandon` vrai : l’abandon est le dernier geste, sans raison', () => {
    expect(gestesSecondaires(bail()).at(-1)).toBe('abandonner');
    expect(abandonEmpeche(bail(), [])).toBe(false);
  });

  it('`abandon` faux : pas de geste, quel que soit le statut servi', () => {
    for (const status of ['draft', 'pending_signature', 'active', 'terminating', 'terminated'] as const) {
      expect(gestesSecondaires(bail({ status, abilities: { ...GESTION, abandon: false } }))).not.toContain('abandonner');
    }
  });

  it('refusé par une échéance saisie : la raison se nomme ; annulée, elle ne compte pas', () => {
    const refuse = bail({ abilities: { ...GESTION, abandon: false }, has_inventory: false });
    expect(raisonDAbandonEmpeche(refuse, [echeance({ status: 'pending' })])).toBe('echeance');
    expect(raisonDAbandonEmpeche(refuse, [echeance({ status: 'cancelled' })])).toBeNull();
    // Pendant que les échéances chargent, rien n'est dit.
    expect(raisonDAbandonEmpeche(refuse, undefined)).toBeNull();
  });

  it('refusé par un état des lieux engagé ; l’échéance passe d’abord', () => {
    const avecEdl = bail({ abilities: { ...GESTION, abandon: false }, has_inventory: true });
    expect(gestesSecondaires(avecEdl)).not.toContain('abandonner');
    expect(raisonDAbandonEmpeche(avecEdl, [])).toBe('etatDesLieux');
    expect(raisonDAbandonEmpeche(avecEdl, [echeance({ status: 'pending' })])).toBe('echeance');
  });

  it('à qui ne peut pas abandonner (`has_inventory` non servi), aucune raison', () => {
    expect(raisonDAbandonEmpeche(bail({ abilities: { ...GESTION, abandon: false } }), [echeance({ status: 'pending' })])).toBeNull();
  });
});

function monter(lease: LeaseWithRelations = bail()) {
  const garde = vi.fn<GardeDoubleFacteurFn>(async () => true);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onOpenChange = vi.fn();
  render(
    withIntl(
      <QueryClientProvider client={client}>
        <ContexteGardeDoubleFacteur.Provider value={garde}>
          <AbandonnerLeBrouillon lease={lease} open onOpenChange={onOpenChange} />
        </ContexteGardeDoubleFacteur.Provider>
      </QueryClientProvider>,
    ),
  );
  return { onOpenChange };
}

function reponseDuDelete(status: BookingStatus | null) {
  return { data: { id: 7, abandoned_at: '2026-11-13T09:30:00+00:00', origin_booking: status ? { id: 31, status } : null } };
}

const confirmer = () => fireEvent.click(screen.getByRole('button', { name: 'Abandonner le brouillon' }));
/** TCK-4091 (P391.04) — fermer aussi la candidature demande le motif, comme la feuille de décision. */
const fermerAussi = (motif = 'Dossier retiré') => {
  fireEvent.click(screen.getByRole('checkbox', { name: /Fermer aussi cette candidature/ }));
  fireEvent.change(screen.getByLabelText('Motif de la fermeture'), { target: { value: motif } });
};
const appels = () => apiRequestMock.mock.calls.map(([chemin, options]) => `${(options as { method: string }).method} ${chemin as string}`);

describe('<AbandonnerLeBrouillon>', () => {
  beforeEach(() => {
    apiRequestMock.mockReset();
    push.mockReset();
    toastAdd.mockReset();
  });

  it.each([
    ['confirmed', 'none', 'Elle sera annulée. Ce client n\'a pas de compte : prévenez-le vous-même.'],
    ['pending', 'none', 'Elle sera refusée. Ce client n\'a pas de compte : prévenez-le vous-même.'],
    ['confirmed', 'sms', 'Elle sera annulée, et le candidat prévenu.'],
    ['pending', 'account', 'Elle sera refusée, et le candidat prévenu.'],
  ] as const)('TCK-3619 — candidature %s, client joint par « %s » : %s', (status, customer_reach, aide) => {
    monter(bail({ origin_booking: { id: 31, status, customer_reach } }));
    expect(screen.getByText(aide)).toBeInTheDocument();
  });

  it('dit l’effet, nomme la candidature d’origine, et sa case est décochée', () => {
    monter();

    expect(screen.getByText(/Le brouillon disparaît des listes/)).toBeInTheDocument();
    expect(screen.getByText('Candidature de Awa Ndiaye, acceptée')).toBeInTheDocument();
    expect(screen.getByText(/aucune autre candidature sur ce logement ne peut l'être/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Fermer aussi cette candidature/ })).not.toBeChecked();
  });

  it('décochée : un seul DELETE, avec le motif, puis retour à la liste et confirmation', async () => {
    apiRequestMock.mockResolvedValueOnce(reponseDuDelete('confirmed'));
    monter();
    fireEvent.change(screen.getByLabelText('Motif (facultatif)'), { target: { value: ' Le candidat se désiste ' } });
    confirmer();

    await waitFor(() => expect(push).toHaveBeenCalledWith('/app/leases'));
    expect(appels()).toEqual(['DELETE /api/leases/7']);
    expect(apiRequestMock.mock.calls[0][1].body).toEqual({ reason: 'Le candidat se désiste' });
    expect(toastAdd).toHaveBeenCalledWith({ title: 'Brouillon abandonné.', type: 'success' });
  });

  it('cochée sur une candidature acceptée : DELETE puis POST …/cancel', async () => {
    apiRequestMock.mockResolvedValueOnce(reponseDuDelete('confirmed')).mockResolvedValueOnce({ data: {} });
    monter();
    fermerAussi();
    confirmer();

    await waitFor(() => expect(push).toHaveBeenCalledWith('/app/leases'));
    expect(appels()).toEqual(['DELETE /api/leases/7', 'POST /api/bookings/31/cancel']);
    expect(apiRequestMock.mock.calls[1][1].body).toEqual({ reason: 'Dossier retiré' });
    expect(toastAdd).toHaveBeenCalledWith({ title: 'Brouillon abandonné, et candidature fermée.', type: 'success' });
  });

  it('TCK-4091 (P391.04) — cochée sans motif : rien ne part ; décochée, le motif n’est plus demandé', () => {
    monter();
    fermerAussi('  ');
    expect(screen.getByRole('button', { name: 'Abandonner le brouillon' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: /Fermer aussi cette candidature/ }));
    expect(screen.queryByLabelText('Motif de la fermeture')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abandonner le brouillon' })).toBeEnabled();
  });

  it('cochée sur une candidature en attente : DELETE puis POST …/reject', async () => {
    apiRequestMock.mockResolvedValueOnce(reponseDuDelete('pending')).mockResolvedValueOnce({ data: {} });
    monter(bail({ origin_booking: { id: 31, status: 'pending' } }));
    expect(screen.getByText('Candidature de Awa Ndiaye, en attente')).toBeInTheDocument();
    fermerAussi();
    confirmer();

    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(appels()).toEqual(['DELETE /api/leases/7', 'POST /api/bookings/31/reject']);
    expect(apiRequestMock.mock.calls[1][1].body).toEqual({ reason_code: 'other', message: 'Dossier retiré' });
  });

  it('cochée : le geste suit le statut RENDU par le DELETE, pas celui que la fiche a lu', async () => {
    // La fiche a lu « acceptée » ; entre-temps, la candidature est revenue en attente.
    apiRequestMock.mockResolvedValueOnce(reponseDuDelete('pending')).mockResolvedValueOnce({ data: {} });
    monter();
    fermerAussi();
    confirmer();

    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(appels()).toEqual(['DELETE /api/leases/7', 'POST /api/bookings/31/reject']);
  });

  it('la fermeture échoue : le brouillon reste abandonné, et l’échec se dit', async () => {
    apiRequestMock.mockResolvedValueOnce(reponseDuDelete('confirmed')).mockRejectedValueOnce(new Error('panne'));
    monter();
    fermerAussi();
    confirmer();

    await waitFor(() => expect(push).toHaveBeenCalledWith('/app/leases'));
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringContaining('la candidature n'), type: 'error' }));
    expect(toastAdd).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
  });

  it('le DELETE échoue : l’erreur se dit dans le dialogue, rien d’autre ne part, on reste sur la fiche', async () => {
    apiRequestMock.mockRejectedValueOnce(new Error('refus'));
    monter();
    fermerAussi();
    confirmer();

    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(appels()).toEqual(['DELETE /api/leases/7']);
    expect(push).not.toHaveBeenCalled();
  });

  it('sans candidature ouverte, ni nom ni case', () => {
    monter(bail({ booking_id: null, origin_booking: null }));
    expect(screen.queryByTestId('candidature-d-origine')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
