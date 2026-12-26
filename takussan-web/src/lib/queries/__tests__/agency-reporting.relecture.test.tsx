/**
 * La famille `finance` d'une agence (synthèse du mois, balance âgée) se relit après tout geste qui en change un
 * chiffre : encaisser un loyer ou une pénalité, une facture, un reversement (P258.04, TCK-3140). Un RECENSEMENT :
 * un geste d'argent neuf s'ajoute à la table, pas dans un test à lui.
 */
import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { clesDeLObjet, useGesteDeLaCarte } from '@/components/messages/cartes/useGesteDeLaCarte';
import { useGenerateSchedule, useIssueMissingRents, useMarkLateFeePaid, useMarkLeasePaymentPaid } from '@/lib/queries/leases';
import {
  useCreateInvoice,
  useCreatePayout,
  useInvoiceCancel,
  useInvoiceMarkPaid,
  useInvoiceReopen,
  useInvoiceSend,
  usePaymentsHistory,
  usePayoutApprove,
  usePayoutCancel,
  usePayoutMarkFailed,
  usePayoutMarkProcessed,
  usePayServiceProviderBill,
} from '@/lib/queries/payments';
import { doublerLApi } from '@/test/api-simulee';
import { rendreLeHook } from '@/test/rendu';

import { useAgingBalance, useFinanceSummary } from '../agency-reporting';

const SYNTHESE = '/api/agencies/1/finance/summary';
const BALANCE = '/api/agencies/1/finance/aging';

const HISTORIQUE = '/api/payments/history';

const api = doublerLApi();
api.sur('GET', SYNTHESE, { data: {} });
api.sur('GET', BALANCE, { data: {} });
api.sur('GET', HISTORIQUE, { data: [], meta: { total: 0 } });
api.sur('POST', /^\/api\//, { data: {} });

/** Un geste d'argent : le hook qui l'écrit, et ce qu'il reçoit. */
type Geste = () => () => Promise<unknown>;

const GESTES: readonly (readonly [string, Geste])[] = [
  ['encaisser une échéance', () => { const m = useMarkLeasePaymentPaid(7); return () => m.mutateAsync({ paymentId: 13 }); }],
  ['encaisser une échéance depuis sa carte du fil', () => { const m = useGesteDeLaCarte(3, clesDeLObjet.echeance(7)); return () => m.mutateAsync({ chemin: '/api/lease-payments/13/mark-paid', corps: {} }); }],
  ['régler une pénalité', () => { const m = useMarkLateFeePaid(7); return () => m.mutateAsync({ paymentId: 13 }); }],
  ['créer une facture', () => { const m = useCreateInvoice(); return () => m.mutateAsync({ customer_id: 1, issue_date: '2026-11-01' }); }],
  ['envoyer une facture', () => { const m = useInvoiceSend(5); return () => m.mutateAsync(); }],
  ['marquer une facture payée', () => { const m = useInvoiceMarkPaid(5); return () => m.mutateAsync({ payment_method: 'cash' }); }],
  ['remettre une facture à payer', () => { const m = useInvoiceReopen(5); return () => m.mutateAsync({ reason: 'Erreur' }); }],
  ['annuler une facture', () => { const m = useInvoiceCancel(5); return () => m.mutateAsync(); }],
  ['créer un reversement', () => { const m = useCreatePayout(); return () => m.mutateAsync({ landlord_id: 1 }); }],
  ['approuver un reversement', () => { const m = usePayoutApprove(4); return () => m.mutateAsync(undefined); }],
  ['verser un reversement', () => { const m = usePayoutMarkProcessed(4); return () => m.mutateAsync({}); }],
  ['noter un reversement échoué', () => { const m = usePayoutMarkFailed(4); return () => m.mutateAsync({ failed_reason: 'x' }); }],
  ['annuler un reversement', () => { const m = usePayoutCancel(4); return () => m.mutateAsync({ reason: 'x' }); }],
  ['payer une facture d’intervention', () => { const m = usePayServiceProviderBill(); return () => m.mutateAsync({ id: 9 }); }],
];

describe('la synthèse et la balance âgée se relisent après un geste d’argent (P258.04)', () => {
  it.each(GESTES)('%s', async (_nom, useGeste) => {
    const { result } = rendreLeHook(() => {
      const synthese = useFinanceSummary(1, '2026-11');
      const balance = useAgingBalance(1, 'tenant');
      return { lues: synthese.isSuccess && balance.isSuccess, geste: useGeste() };
    });
    await waitFor(() => expect(result.current.lues).toBe(true));
    api.oublierLesAppels();

    await result.current.geste();
    await api.auRepos();

    expect(api.appels(SYNTHESE)).toHaveLength(1);
    expect(api.appels(BALANCE)).toHaveLength(1);
  });
});

/** Les gestes qui changent une échéance : l'historique (accueil, fiche du bien, impayés) la montre encore telle qu'avant. */
const GESTES_D_ECHEANCE: readonly (readonly [string, Geste])[] = [
  ['encaisser une échéance', () => { const m = useMarkLeasePaymentPaid(7); return () => m.mutateAsync({ paymentId: 13 }); }],
  ['encaisser une échéance depuis sa carte du fil', () => { const m = useGesteDeLaCarte(3, clesDeLObjet.echeance(7)); return () => m.mutateAsync({ chemin: '/api/lease-payments/13/mark-paid', corps: {} }); }],
  ['régler une pénalité', () => { const m = useMarkLateFeePaid(7); return () => m.mutateAsync({ paymentId: 13 }); }],
  ['générer l’échéancier', () => { const m = useGenerateSchedule(7); return () => m.mutateAsync({}); }],
  ['émettre les loyers des mois manquants', () => { const m = useIssueMissingRents(7); return () => m.mutateAsync({ months: ['2026-11'] }); }],
];

describe('l’historique des paiements se relit après un geste sur une échéance (P322.05)', () => {
  it.each(GESTES_D_ECHEANCE)('%s', async (_nom, useGeste) => {
    const { result } = rendreLeHook(() => {
      const historique = usePaymentsHistory({ status: 'late' });
      return { lu: historique.isSuccess, geste: useGeste() };
    });
    await waitFor(() => expect(result.current.lu).toBe(true));
    api.oublierLesAppels();

    await result.current.geste();
    await api.auRepos();

    expect(api.appels(HISTORIQUE)).toHaveLength(1);
  });
});
