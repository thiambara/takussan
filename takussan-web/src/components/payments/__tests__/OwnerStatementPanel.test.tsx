/**
 * TCK-594 (ADR-0039 §3) — le relevé de gérance du bailleur : ce qui a été encaissé, retenu, versé,
 * pour un mois ou pour l'année. Le PDF part avec le jeton de session — l'URL seule rendrait 401.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import { OwnerStatementPanel } from '../OwnerStatementPanel';

const PERIODES = vi.hoisted(() => [] as string[]);
const BAILLEURS = vi.hoisted(() => [] as (number | undefined)[]);
const REPONSE = vi.hoisted(() => ({
  isLoading: false,
  isError: false,
  error: null,
  data: {
    data: {
      period: '2026-09',
      annual: false,
      currency: 'XOF',
      totals: { gross: 220000, commission: 22000, fees: 15000, net: 183000, paid_out: 183000 },
      payouts: [],
    },
  },
}));
vi.mock('@/lib/queries/payments', () => ({
  useOwnerStatement: (period: string, landlordId?: number) => {
    PERIODES.push(period);
    BAILLEURS.push(landlordId);
    return REPONSE;
  },
}));
const AUTH = vi.hoisted(() => ({ token: 'jeton-de-session' }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => AUTH }));

const sansEspaces = (s: string | null | undefined) => (s ?? '').replace(/[\s  ]/g, '');

describe('OwnerStatementPanel — le relevé à côté des versements (TCK-594)', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    PERIODES.length = 0;
    BAILLEURS.length = 0;
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    URL.createObjectURL = vi.fn(() => 'blob:releve');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lit le net et ce qui a été retenu, et passe à l’année sur demande', () => {
    render(withIntl(<OwnerStatementPanel />));

    const net = screen.getByText('Net').nextElementSibling;
    expect(sansEspaces(net?.textContent)).toBe('183000FCFA');
    expect(PERIODES.at(-1)).toMatch(/^\d{4}-\d{2}$/);

    fireEvent.change(screen.getByLabelText('Mois'), { target: { value: '2026-09' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Toute l'année/ }));

    expect(PERIODES.at(-1)).toBe('2026');
  });

  // P355.01, P355.04 (TCK-4053) — comprises dans l'encaissé, dites chacune sur sa ligne.
  it('dit l’indemnité de départ et la part retenue sur la caution, chacune sur sa ligne', () => {
    const avant = REPONSE.data.data;
    const facture = { lease_id: 7, lease_reference: 'BAIL-7', currency: 'XOF' };
    REPONSE.data.data = {
      ...avant,
      lines: { lease_invoices: [{ ...facture, id: 31, payment_type: 'exit_penalty', amount: 400000 }, { ...facture, id: 32, payment_type: 'deposit_retention', amount: 300000 }] },
    } as unknown as typeof avant;
    try {
      render(withIntl(<OwnerStatementPanel />));
      expect(sansEspaces(screen.getByText(/indemnité de départ/i).textContent)).toContain('400000FCFA');
      expect(sansEspaces(screen.getByText(/part retenue sur la caution/i).textContent)).toContain('300000FCFA');
    } finally {
      REPONSE.data.data = avant;
    }
  });

  // P206.03 (ADR-0057, amendement du 2026-10-24) — les pénalités à recouvrer, à part de l'impayé.
  it('montre les pénalités à recouvrer de la période, et rien quand il n’y en a pas', () => {
    const { unmount } = render(withIntl(<OwnerStatementPanel />));
    expect(screen.queryByText('Pénalités à recouvrer')).toBeNull();
    unmount();

    const avant = REPONSE.data.data;
    REPONSE.data.data = { ...avant, late_fees_outstanding: { count: 1, amount: 5000 } } as typeof avant;
    try {
      render(withIntl(<OwnerStatementPanel />));
      expect(sansEspaces(screen.getByText('Pénalités à recouvrer').nextElementSibling?.textContent)).toBe('5000FCFA');
    } finally {
      REPONSE.data.data = avant;
    }
  });

  it('télécharge le PDF avec le jeton de session', async () => {
    fetchMock.mockResolvedValue(new Response(new Blob(['%PDF']), { status: 200 }));
    render(withIntl(<OwnerStatementPanel />));
    fireEvent.change(screen.getByLabelText('Mois'), { target: { value: '2026-09' } });

    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le PDF' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/owner-statements\/pdf\?period=2026-09$/);
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jeton-de-session');
  });

  it('lit et télécharge le relevé du bailleur désigné, pour le personnel (TCK-1016)', async () => {
    fetchMock.mockResolvedValue(new Response(new Blob(['%PDF']), { status: 200 }));
    render(withIntl(<OwnerStatementPanel landlordId={42} initialMonth="2026-09" />));

    expect(PERIODES.at(-1)).toBe('2026-09');
    expect(BAILLEURS.at(-1)).toBe(42);

    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le PDF' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/owner-statements\/pdf\?period=2026-09&landlord_id=42$/);
  });

  it('dit pourquoi le téléchargement échoue', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ message: 'Ce relevé ne vous est pas ouvert.', code: 'http.forbidden' }), { status: 403 }),
    );
    render(withIntl(<OwnerStatementPanel />));

    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le CSV' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ce relevé ne vous est pas ouvert.');
  });

  it('P351.01 — dit ce que le bailleur a reçu lui-même, à lui comme à l’agence, et rien sans', () => {
    const avant = REPONSE.data.data;
    const { rerender } = render(withIntl(<OwnerStatementPanel />));
    expect(screen.queryByText(/Reçu par/)).not.toBeInTheDocument();

    REPONSE.data.data = {
      ...avant,
      totals: { ...avant.totals, credit: 5000 },
      lines: { received_by_landlord: [{ amount: 200000, commission: 20000, currency: 'XOF' }, { amount: 100000, commission: 10000, currency: 'XOF' }] },
    } as typeof avant;
    try {
      rerender(withIntl(<OwnerStatementPanel key="lui" />));
      expect(sansEspaces(screen.getByText(/^Reçu par vous/).textContent)).toMatch(/300000.*30000/);
      expect(sansEspaces(screen.getByText("Rendu par l'agence").nextElementSibling?.textContent)).toBe('5000FCFA');
      rerender(withIntl(<OwnerStatementPanel key="agence" landlordId={42} />));
      expect(screen.getByText(/^Reçu par le bailleur/)).toBeInTheDocument();
    } finally {
      REPONSE.data.data = avant;
    }
  });
});
