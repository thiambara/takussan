/**
 * TCK-593 (Partie 4, AC18) — l'écran de rapprochement bancaire.
 *
 * Ce qui doit se VOIR : un relevé en échec ou dont l'analyse a sauté des lignes, avec le compte ;
 * l'avancement « X / Y rapprochées » ; le sens de chaque ligne et la suggestion avec sa confiance.
 * Ce qui doit PARTIR : le séparateur décimal CHOISI, la suggestion validée d'un geste, le sens de la
 * ligne avec la recherche manuelle.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { ApiError } from '@/lib/api';
import { withIntl } from '@/test/intl';
import fr from '@/messages/fr.json';
import type { BankStatement, BankStatementLine, CsvMapping } from '@/types/reconciliation';
import { CsvMappingForm } from '../CsvMappingForm';
import { StatementsList } from '../StatementsList';
import { StatementDetail } from '../StatementDetail';

const q = vi.hoisted(() => ({
  useBankStatements: vi.fn(),
  useBankStatement: vi.fn(),
  useBankStatementLines: vi.fn(),
  usePaymentSearch: vi.fn(),
  saveMapping: vi.fn(),
  match: vi.fn(),
  unmatch: vi.fn(),
  ignore: vi.fn(),
  finalize: vi.fn(),
}));

// TCK-2675 — le détail rend des cartes au téléphone, le tableau dès `md` : la largeur se choisit.
vi.mock('@/hooks/useMatchesMedia', () => ({ useMatchesMedia: vi.fn(() => false) }));

vi.mock('@/lib/queries/reconciliation', () => ({
  useBankStatements: q.useBankStatements,
  useBankStatement: q.useBankStatement,
  useBankStatementLines: q.useBankStatementLines,
  usePaymentSearch: q.usePaymentSearch,
  useSaveCsvMapping: () => ({ mutateAsync: q.saveMapping, isPending: false }),
  useMatchLine: () => ({ mutateAsync: q.match, isPending: false }),
  useUnmatchLine: () => ({ mutateAsync: q.unmatch, isPending: false }),
  useIgnoreLine: () => ({ mutateAsync: q.ignore, isPending: false }),
  useFinalizeStatement: () => ({ mutateAsync: q.finalize, isPending: false }),
}));

const texte = (s: string | null | undefined) => (s ?? '').replace(/[  ]/g, ' ');

function releve(surcharge: Partial<BankStatement>): BankStatement {
  return {
    id: 1,
    agency_id: 3,
    source_format: 'csv',
    bank_name: 'CBAO',
    account_iban_masked: null,
    period_start: '2026-09-01',
    period_end: '2026-09-30',
    lines_count: 5,
    skipped_lines_count: 0,
    status: 'ready_for_review',
    finalized_at: null,
    reconciled_ratio: { confirmed: 2, ignored: 1, remaining: 2, total: 5 },
    created_at: '2026-10-01T00:00:00Z',
    ...surcharge,
  };
}

const ok = <T,>(data: T) => ({ data, isLoading: false, isError: false, refetch: vi.fn() });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useMatchesMedia).mockReturnValue(false);
  q.usePaymentSearch.mockReturnValue({ data: undefined, isLoading: false, isError: false });
});

describe('StatementsList — échecs et lignes sautées visibles (AC18)', () => {
  it('affiche le compte de lignes non lues et l’invitation à vérifier le mapping', () => {
    q.useBankStatements.mockReturnValue(ok({ data: [releve({ id: 7, skipped_lines_count: 3 })] }));
    render(withIntl(<StatementsList agencyId={3} />));
    expect(screen.getByTestId('releve-7-a-verifier')).toHaveTextContent(
      '3 lignes non lues — vérifiez le paramétrage CSV.',
    );
  });

  it('un relevé en échec le dit, avec son statut', () => {
    q.useBankStatements.mockReturnValue(ok({ data: [releve({ id: 8, status: 'failed', reconciled_ratio: null })] }));
    render(withIntl(<StatementsList agencyId={3} />));
    expect(screen.getByTestId('releve-8-a-verifier')).toHaveTextContent(fr.admin.reconciliation.list.failed);
    expect(screen.getByText(fr.admin.reconciliation.status.failed)).toBeInTheDocument();
  });

  it('un relevé sain ne porte aucune alerte, et montre « X / Y rapprochées »', () => {
    q.useBankStatements.mockReturnValue(ok({ data: [releve({ id: 9 })] }));
    render(withIntl(<StatementsList agencyId={3} />));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('2 / 5 rapprochées')).toBeInTheDocument();
  });

  it('chaque relevé ouvre son détail sous `/app/agency` (TCK-649)', () => {
    q.useBankStatements.mockReturnValue(ok({ data: [releve({ id: 9 })] }));
    render(withIntl(<StatementsList agencyId={3} />));
    expect(screen.getByRole('link', { name: 'CBAO' })).toHaveAttribute(
      'href',
      '/app/agency/finances/reconciliation/9',
    );
  });
});

const MAPPING: CsvMapping = {
  delimiter: ';',
  has_header: true,
  date_column: 'Date',
  date_format: 'd/m/Y',
  amount_column: 'Montant',
  label_column: 'Libellé',
  reference_column: null,
  counterparty_column: null,
  currency_column: null,
  sign_convention: 'amount_signed',
  direction_column: null,
  decimal_separator: null,
  thousands_separator: ' ',
};

describe('CsvMappingForm — le séparateur décimal est choisi et envoyé (AC18)', () => {
  it('envoie le séparateur décimal choisi', async () => {
    q.saveMapping.mockResolvedValue({});
    render(withIntl(<CsvMappingForm agencyId={3} initial={MAPPING} />));

    fireEvent.click(screen.getByRole('radio', { name: fr.admin.reconciliation.mapping.decimals.comma }));
    fireEvent.click(screen.getByRole('button', { name: fr.admin.reconciliation.mapping.save }));

    await waitFor(() => expect(q.saveMapping).toHaveBeenCalledTimes(1));
    expect(q.saveMapping.mock.calls[0][0]).toMatchObject({
      decimal_separator: ',',
      thousands_separator: ' ',
      delimiter: ';',
      amount_column: 'Montant',
    });
  });

  it('refuse d’enregistrer sans séparateur décimal, et le dit', async () => {
    render(withIntl(<CsvMappingForm agencyId={3} initial={MAPPING} />));
    fireEvent.click(screen.getByRole('button', { name: fr.admin.reconciliation.mapping.save }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      fr.admin.reconciliation.mapping.decimalRequired,
    );
    expect(q.saveMapping).not.toHaveBeenCalled();
  });

  it('reprend le séparateur que l’API rend', () => {
    render(withIntl(<CsvMappingForm agencyId={3} initial={{ ...MAPPING, decimal_separator: '.' }} />));
    expect(screen.getByRole('radio', { name: fr.admin.reconciliation.mapping.decimals.dot })).toBeChecked();
  });
});

function ligne(surcharge: Partial<BankStatementLine>): BankStatementLine {
  return {
    id: 100,
    bank_statement_id: 1,
    posted_at: '2026-09-06',
    amount: '150000.00',
    direction: 'credit',
    currency: 'XOF',
    label: 'VIR LOYER SEPT',
    reference: 'LP-2026-0012',
    counterparty: 'M. Diop',
    match_status: 'suggested',
    matched_payment_type: 'lease_payment',
    matched_payment_id: 12,
    matched_payment_status: 'pending',
    match_confidence: 0.92,
    ...surcharge,
  };
}

describe('StatementDetail — rapprocher ligne à ligne', () => {
  beforeEach(() => {
    q.useBankStatement.mockReturnValue(ok({ data: releve({}) }));
    q.useBankStatementLines.mockReturnValue(
      ok({
        data: [
          ligne({}),
          ligne({ id: 101, direction: 'debit', match_status: 'unmatched', matched_payment_type: null, matched_payment_id: null, match_confidence: null, amount: '50000.00' }),
          ligne({ id: 102, match_status: 'confirmed', match_confidence: null }),
        ],
        meta: { current_page: 1, last_page: 1, per_page: 50, total: 3 },
      }),
    );
  });

  // TCK-2617 — le lien « ← Retour » a cédé la place au fil d'Ariane (dès `md`) et à la flèche de
  // l'en-tête de la coque (au téléphone) : la destination ne change pas.
  it('le fil d’Ariane mène à la liste des relevés, sous `/app/agency` (TCK-649)', () => {
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    const fil = screen.getByRole('navigation', { name: fr.console.pageHeader.breadcrumb });
    expect(within(fil).getByRole('link', { name: fr.admin.reconciliation.title })).toHaveAttribute(
      'href',
      '/app/agency/finances/reconciliation',
    );
  });

  // TCK-1919 (P157.06, décision du porteur : marquer, ne pas sauter) — une ligne déjà importée par
  // un autre relevé de l'agence porte un badge ; les autres non.
  it('signale la ligne déjà importée par un autre relevé', () => {
    q.useBankStatementLines.mockReturnValue(
      ok({
        data: [ligne({ duplicate_of_line_id: 55 }), ligne({ id: 101, duplicate_of_line_id: null })],
        meta: { current_page: 1, last_page: 1, per_page: 50, total: 2 },
      }),
    );
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    expect(within(screen.getByTestId('ligne-100')).getByTestId('doublon-100')).toHaveTextContent(
      fr.admin.reconciliation.detail.duplicate,
    );
    expect(within(screen.getByTestId('ligne-101')).queryByTestId('doublon-101')).toBeNull();
  });

  it('montre le sens, la suggestion et sa confiance', () => {
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    const suggeree = screen.getByTestId('ligne-100');
    expect(within(suggeree).getByText(fr.admin.reconciliation.directions.credit)).toBeInTheDocument();
    expect(within(suggeree).getByText('Loyer n° 12')).toBeInTheDocument();
    expect(texte(within(suggeree).getByText(/Confiance/).textContent)).toBe('Confiance : 92 %');
    expect(within(screen.getByTestId('ligne-101')).getByText(fr.admin.reconciliation.directions.debit)).toBeInTheDocument();
  });

  // TCK-1522 (P110.02) — un encaissement rapproché puis remboursé garde sa ligne : la ligne le dit.
  it('montre le statut du payable rapproché, remboursé compris', () => {
    q.useBankStatementLines.mockReturnValue(
      ok({
        data: [
          ligne({ id: 102, match_status: 'confirmed', match_confidence: null, matched_payment_type: 'booking_payment', matched_payment_status: 'refunded' }),
          ligne({ id: 103, match_status: 'confirmed', match_confidence: null, matched_payment_type: 'invoice', matched_payment_status: 'paid' }),
          ligne({ id: 104, match_status: 'unmatched', matched_payment_type: null, matched_payment_id: null, matched_payment_status: null }),
        ],
        meta: { current_page: 1, last_page: 1, per_page: 50, total: 3 },
      }),
    );
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    expect(within(screen.getByTestId('ligne-102')).getByTestId('statut-payable-102')).toHaveTextContent(fr.payments.status.refunded);
    expect(within(screen.getByTestId('ligne-103')).getByTestId('statut-payable-103')).toHaveTextContent(fr.payments.invoiceStatus.paid);
    expect(within(screen.getByTestId('ligne-104')).queryByTestId('statut-payable-104')).toBeNull();
  });

  it('valide la suggestion d’un geste', async () => {
    q.match.mockResolvedValue({});
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    fireEvent.click(within(screen.getByTestId('ligne-100')).getByRole('button', { name: fr.admin.reconciliation.detail.validate }));
    await waitFor(() =>
      expect(q.match).toHaveBeenCalledWith({ lineId: 100, payment_type: 'lease_payment', payment_id: 12 }),
    );
  });

  it('un doublon se dit « payé en trop, à rembourser », et sa part repart à la confirmation (P352.03)', async () => {
    q.match.mockResolvedValue({});
    q.useBankStatementLines.mockReturnValue(
      ok({
        data: [ligne({ id: 105, matched_payment_type: 'lease_payment_duplicate', matched_part: 'duplicate:0', matched_payment_status: 'to_refund' })],
        meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 },
      }),
    );
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    expect(screen.getByTestId('statut-payable-105')).toHaveTextContent('Payé en trop, à rembourser');
    fireEvent.click(within(screen.getByTestId('ligne-105')).getByRole('button', { name: fr.admin.reconciliation.detail.validate }));
    await waitFor(() => expect(q.match).toHaveBeenCalledWith({ lineId: 105, payment_type: 'lease_payment_duplicate', payment_id: 12, part: 'duplicate:0' }));
  });

  it('ignore, délie, finalise', async () => {
    q.ignore.mockResolvedValue({});
    q.unmatch.mockResolvedValue({});
    q.finalize.mockResolvedValue({});
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    const d = fr.admin.reconciliation.detail;

    fireEvent.click(within(screen.getByTestId('ligne-101')).getByRole('button', { name: d.ignore }));
    await waitFor(() => expect(q.ignore).toHaveBeenCalledWith(101));
    fireEvent.click(within(screen.getByTestId('ligne-102')).getByRole('button', { name: d.unmatch }));
    await waitFor(() => expect(q.unmatch).toHaveBeenCalledWith(102));
    fireEvent.click(screen.getByRole('button', { name: d.finalize }));
    await waitFor(() => expect(q.finalize).toHaveBeenCalled());
  });

  it('la recherche manuelle porte le sens de la ligne, et rapproche le candidat choisi', async () => {
    q.match.mockResolvedValue({});
    q.usePaymentSearch.mockImplementation((_a: number, _q: string, _m: number | null, _d: string, _c: string | null, enabled: boolean) =>
      enabled
        ? ok({ data: [{ id: 5, type: 'payout', label: null, amount: '50000.00', currency: 'XOF', reference: 'PO-5', paid_at: null, payer_name: null }] })
        : { data: undefined, isLoading: false, isError: false },
    );
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));

    fireEvent.click(within(screen.getByTestId('ligne-101')).getByRole('button', { name: fr.admin.reconciliation.detail.search }));
    const dialogue = await screen.findByRole('dialog');
    fireEvent.click(within(dialogue).getByRole('button', { name: fr.admin.reconciliation.search.submit }));

    const appels = q.usePaymentSearch.mock.calls.filter((c) => c[5] === true);
    // P157.01 (TCK-1917) — la devise de la ligne part avec la recherche.
    expect(appels.at(-1)?.slice(0, 5)).toEqual([3, 'LP-2026-0012', 50000, 'debit', 'XOF']);

    fireEvent.click(await within(dialogue).findByRole('button', { name: fr.admin.reconciliation.search.choose }));
    await waitFor(() => expect(q.match).toHaveBeenCalledWith({ lineId: 101, payment_type: 'payout', payment_id: 5 }));
  });

  // TCK-1526 (P110.04) — un acompte remboursé reste candidat, et le dit ; il reste choisissable.
  it('la recherche manuelle montre le statut de chaque candidat, sans l’écarter', async () => {
    q.match.mockResolvedValue({});
    q.usePaymentSearch.mockImplementation((_a: number, _q: string, _m: number | null, _d: string, _c: string | null, enabled: boolean) =>
      enabled
        ? ok({
            data: [
              { id: 7, type: 'booking_payment', label: null, amount: '70000.00', currency: 'XOF', reference: 'BP-7', paid_at: null, payer_name: null, status: 'refunded' },
              { id: 8, type: 'invoice', label: null, amount: '70000.00', currency: 'XOF', reference: 'FA-8', paid_at: null, payer_name: null, status: 'sent' },
            ],
          })
        : { data: undefined, isLoading: false, isError: false },
    );
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));

    fireEvent.click(within(screen.getByTestId('ligne-100')).getByRole('button', { name: fr.admin.reconciliation.detail.search }));
    const dialogue = await screen.findByRole('dialog');
    fireEvent.click(within(dialogue).getByRole('button', { name: fr.admin.reconciliation.search.submit }));

    expect(await within(dialogue).findByTestId('statut-candidat-booking_payment-7')).toHaveTextContent(fr.payments.status.refunded);
    expect(within(dialogue).getByTestId('statut-candidat-invoice-8')).toHaveTextContent(fr.payments.invoiceStatus.sent);

    fireEvent.click(within(dialogue).getAllByRole('button', { name: fr.admin.reconciliation.search.choose })[0]);
    await waitFor(() => expect(q.match).toHaveBeenCalledWith({ lineId: 100, payment_type: 'booking_payment', payment_id: 7 }));
  });

  // Ajouté après vérification adverse (AC18b) : seule la LISTE était éprouvée — forcer le compte
  // à 0 dans le détail laissait la suite verte.
  it('le détail dit combien de lignes ont été sautées, et qu’un relevé a échoué', () => {
    q.useBankStatement.mockReturnValue(ok({ data: releve({ skipped_lines_count: 3 }) }));
    const { unmount } = render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    expect(screen.getByRole('alert')).toHaveTextContent('3 lignes non lues — vérifiez le paramétrage CSV.');
    unmount();

    q.useBankStatement.mockReturnValue(ok({ data: releve({ status: 'failed', reconciled_ratio: null }) }));
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    expect(screen.getByRole('alert')).toHaveTextContent(fr.admin.reconciliation.list.failed);
  });

  it('un relevé finalisé ne propose plus aucun geste', () => {
    q.useBankStatement.mockReturnValue(ok({ data: releve({ status: 'reconciled', finalized_at: '2026-10-02T00:00:00Z' }) }));
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    expect(screen.queryByRole('button', { name: fr.admin.reconciliation.detail.finalize })).toBeNull();
    expect(screen.queryByRole('button', { name: fr.admin.reconciliation.detail.validate })).toBeNull();
  });
});

describe('P394.04 (TCK-4094) — un relevé finalisé dit quand et par qui', () => {
  it('la date et le nom, puis la date seule quand le nom manque', () => {
    const fini = { status: 'reconciled', finalized_at: '2026-10-02T09:00:00Z' } as const;
    q.useBankStatement.mockReturnValue(ok({ data: releve({ ...fini, finalized_by: { id: 4, first_name: 'Awa', last_name: 'Diop' } }) }));
    const { unmount } = render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    expect(screen.getByText(/^Finalisé le .*2026 par Awa Diop$/)).toBeInTheDocument();
    unmount();

    q.useBankStatement.mockReturnValue(ok({ data: releve(fini) }));
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    expect(screen.getByText(/^Finalisé le .*2026$/)).toBeInTheDocument();
  });
});

describe('TCK-2675 — un relevé introuvable', () => {
  it.each([404, 403])('AC3 — %i : « Ce relevé n’existe pas », un lien vers la liste, sans « Réessayer »', (statut) => {
    q.useBankStatement.mockReturnValue({ data: undefined, isLoading: false, isError: true, error: new ApiError(statut, { message: 'x' }), refetch: vi.fn() });
    q.useBankStatementLines.mockReturnValue(ok({ data: [], meta: { current_page: 1, last_page: 1, per_page: 50, total: 0 } }));
    render(withIntl(<StatementDetail agencyId={3} statementId={999} />));
    expect(screen.getByRole('heading', { name: 'Ce relevé n’existe pas' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour au rapprochement' })).toHaveAttribute('href', '/app/agency/finances/reconciliation');
    expect(screen.queryByRole('button', { name: fr.common.actions.retry })).toBeNull();
  });

  it('une panne (500) garde « Réessayer »', () => {
    q.useBankStatement.mockReturnValue({ data: undefined, isLoading: false, isError: true, error: new ApiError(500, { message: 'x' }), refetch: vi.fn() });
    q.useBankStatementLines.mockReturnValue(ok({ data: [], meta: { current_page: 1, last_page: 1, per_page: 50, total: 0 } }));
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    expect(screen.getByRole('button', { name: fr.common.actions.retry })).toBeInTheDocument();
    expect(screen.queryByText('Ce relevé n’existe pas')).toBeNull();
  });
});

describe('TCK-2675 — le détail au téléphone, en cartes', () => {
  beforeEach(() => {
    q.useBankStatement.mockReturnValue(ok({ data: releve({}) }));
    q.useBankStatementLines.mockReturnValue(ok({ data: [ligne({})], meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 } }));
  });

  it('AC4 — une carte par ligne, « Valider » dans la carte, aucun tableau', () => {
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    expect(screen.queryByRole('table')).toBeNull();
    const carte = screen.getByTestId('ligne-100');
    expect(carte.tagName).toBe('LI');
    expect(within(carte).getByRole('button', { name: fr.admin.reconciliation.detail.validate })).toBeInTheDocument();
  });

  it('dès `md`, le tableau', () => {
    vi.mocked(useMatchesMedia).mockReturnValue(true);
    render(withIntl(<StatementDetail agencyId={3} statementId={1} />));
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByTestId('ligne-100').tagName).toBe('TR');
  });
});

/** Le paramétrage que l'API rend quand l'agence n'a rien réglé (`CsvDriver::DEFAULT_MAPPING`). */
const PAR_DEFAUT: CsvMapping = {
  delimiter: ',',
  has_header: true,
  date_column: 'date',
  date_format: 'd/m/Y',
  amount_column: 'amount',
  label_column: 'label',
  reference_column: 'reference',
  counterparty_column: 'counterparty',
  currency_column: null,
  sign_convention: 'amount_signed',
  direction_column: null,
  decimal_separator: ',',
  thousands_separator: null,
};

/**
 * Tout ce que le DOM MONTRE ou envoie : le texte, la valeur de chaque champ (masqués du Select
 * compris), et les attributs lus par l'utilisateur ou son lecteur d'écran. Pas les attributs
 * techniques (`data-slot="label"` est le nom d'une primitive, pas un libellé).
 */
const ATTRIBUTS_LUS = ['value', 'placeholder', 'aria-label', 'aria-valuetext', 'title', 'id', 'name'];
function toutLeDom(racine: HTMLElement): string[] {
  const sortie: string[] = [racine.textContent ?? ''];
  for (const el of Array.from(racine.querySelectorAll('*'))) {
    for (const a of ATTRIBUTS_LUS) {
      const v = el.getAttribute(a);
      if (v !== null) sortie.push(v);
    }
    if (el instanceof HTMLInputElement) sortie.push(el.value);
  }
  return sortie;
}

describe('TCK-2675 — les réglages de l’import, en français', () => {
  it('AC5 — ni `date`, ni `amount`, ni `label`, ni `d/m/Y` dans le DOM', () => {
    const { container } = render(withIntl(<CsvMappingForm agencyId={3} initial={PAR_DEFAUT} />));
    const dom = toutLeDom(container);
    for (const interdit of ['amount', 'label', 'd/m/Y', 'counterparty']) {
      expect(dom.filter((v) => v.includes(interdit)), interdit).toEqual([]);
    }
    // « date » est aussi un mot français (« Format de date ») : c'est la VALEUR anglaise qui est interdite.
    expect(dom.filter((v) => v.trim() === 'date')).toEqual([]);
    expect(screen.getByLabelText('Date')).toHaveValue('');
    expect(screen.getByLabelText('Montant')).toHaveAttribute('placeholder', 'Ex. : Montant');
    expect(screen.getByLabelText('Format de date')).toHaveTextContent('25/11/2026');
  });

  it('un champ obligatoire vide refuse l’enregistrement, et le dit sur le champ', async () => {
    render(withIntl(<CsvMappingForm agencyId={3} initial={PAR_DEFAUT} />));
    fireEvent.click(screen.getByRole('button', { name: fr.admin.reconciliation.mapping.save }));
    await waitFor(() => expect(screen.getByLabelText('Date')).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByLabelText('Montant')).toHaveAccessibleDescription('Indiquez cette colonne : l’import ne peut pas s’en passer.');
    expect(q.saveMapping).not.toHaveBeenCalled();
  });

  it('le format choisi sur l’exemple part au format de l’API', async () => {
    q.saveMapping.mockResolvedValue({});
    render(withIntl(<CsvMappingForm agencyId={3} initial={PAR_DEFAUT} />));
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: 'Date opération' } });
    fireEvent.change(screen.getByLabelText('Montant'), { target: { value: 'Montant' } });
    fireEvent.click(screen.getByRole('button', { name: fr.admin.reconciliation.mapping.save }));
    await waitFor(() => expect(q.saveMapping).toHaveBeenCalledTimes(1));
    expect(q.saveMapping.mock.calls[0][0]).toMatchObject({ date_column: 'Date opération', amount_column: 'Montant', label_column: null, date_format: 'd/m/Y' });
  });

  it('un format enregistré hors de la liste reste proposé, sur son exemple', async () => {
    q.saveMapping.mockResolvedValue({});
    render(withIntl(<CsvMappingForm agencyId={3} initial={{ ...MAPPING, date_format: 'Y.m.d', decimal_separator: ',' }} />));
    expect(screen.getByLabelText('Format de date')).toHaveTextContent('Autre forme : 2026.11.25');
    fireEvent.click(screen.getByRole('button', { name: fr.admin.reconciliation.mapping.save }));
    await waitFor(() => expect(q.saveMapping).toHaveBeenCalledTimes(1));
    expect(q.saveMapping.mock.calls[0][0]).toMatchObject({ date_format: 'Y.m.d' });
  });
});
