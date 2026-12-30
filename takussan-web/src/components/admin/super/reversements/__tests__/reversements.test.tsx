/**
 * TCK-3044 — « Reversements » de la console par étapes (audit 10, chantier B, décision 4a ; ADR-0039 § 4) : onglets
 * comptés lus sur `summary`, l'onglet qui attend MON geste, l'agence nommée, le panneau à chaîne nommée et geste
 * unique, les quatre yeux lisibles, la clôture en deux temps avec aperçu et empreinte, le téléphone sans geste, le
 * niveau.
 *
 * Remplace, au harnais (ADR-0140), `PayoutCloseDialog.double-facteur`, `PayoutDetailPanel.double-facteur`,
 * `PayoutDetailPanel.motif`, `reversements-plateforme.tck-594`, les cas console de `AdminPayoutsClient.pagination
 * .tck-1751` et de `rembourse-depuis-le-versement.tck-2320` : 30 par page, statuts sans « En cours » ni « Échec »,
 * référence obligatoire, motif ≥ 3, agences écartées nommées, « Remboursé depuis », second facteur.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { GardeDePageDeConsole } from '@/components/admin/super/briques';
import { GardeDoubleFacteur } from '@/components/auth/GardeDoubleFacteur';
import { useComptesDeLaConsole } from '@/components/layout/console/donnees-de-la-coque';
import { FournisseurDEnTete, useDeclarationDEnTete, type DeclarationDEnTete } from '@/components/layout/en-tete-de-la-coque';
import { ToastProvider, Toaster } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { FAMILLES_DE_CONSOLE } from '@/lib/navigation/inventaire-console';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { simulerLaFenetre } from '@/test/fenetre-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre, rendreLeHook } from '@/test/rendu';
import { attendreAucunJourAVenir } from '@/test/jours-a-venir';
import type { PlatformPayout, PlatformPayoutClosePreview, PlatformPayoutsSummaryResponse } from '@/types/super-admin';

import { Reversements } from '../Reversements';

vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/payouts' };
});
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/app/actions/security', () => ({ twoFactorEnableAction: vi.fn(), twoFactorConfirmAction: vi.fn() }));
const garde = vi.hoisted(() => ({ reponse: null as unknown }));
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({ garderPageDeConsole: async () => garde.reponse }));

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.agencies.view', 'platform.users.view'] };
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.agencies.view'] };

const MARIAMA = { id: 11, name: 'Mariama Diallo' };
const IBRAHIMA = { id: 12, name: 'Ibrahima Fall' };
const compte = (id: number) => ({ utilisateur: { id, roles: ['super_admin'] } });

/** Octobre, clos hier par Mariama Diallo : le jeu de la maquette. */
const OCTOBRE: [number, string, number, number, number][] = [
  [3, 'Dakar Immo', 6_618_557, 198_557, 6_420_000],
  [6, 'Thiès Properties', 4_120_000, 123_600, 3_996_400],
  [4, 'Saint-Louis Habitat', 3_711_340, 111_340, 3_600_000],
  [5, 'Keur Immo Mbour', 3_092_784, 92_784, 3_000_000],
  [7, 'Teranga Résidences', 1_776_907, 53_307, 1_723_600],
];

function reversement(id: number, agence: number, nom: string, brut: number, commission: number, net: number, surcharge: Partial<PlatformPayout> = {}): PlatformPayout {
  return {
    id,
    agency_id: agence,
    agency: { id: agence, name: nom },
    period_start: '2026-10-01',
    period_end: '2026-10-31',
    gross_amount: brut,
    platform_fee_amount: commission,
    net_amount: net,
    currency: 'XOF',
    status: 'pending',
    approved_by: null,
    closed_by_id: MARIAMA.id,
    closed_by: MARIAMA,
    approver: null,
    paid_by: null,
    approved_at: null,
    paid_by_id: null,
    payment_reference: null,
    processed_at: null,
    failure_reason: null,
    metadata: null,
    refunded_since_paid: [],
    created_at: '2026-12-02T17:05:00+00:00',
    updated_at: null,
    ...surcharge,
  };
}

const A_APPROUVER = OCTOBRE.map(([agence, nom, brut, commission, net], i) => reversement(100 + i, agence, nom, brut, commission, net));
const DAKAR = A_APPROUVER[0];

function detail(p: PlatformPayout): { data: PlatformPayout } {
  return {
    data: {
      ...p,
      breakdown: { booking: { count: 2, gross: 900_000, fees: 27_000 }, lease: { count: 12, gross: 5_718_557, fees: 171_557 } },
      payments: [
        { type: 'lease_payment', id: 1, reference_number: 'LPY-K7M2QA', property: { id: 9, title: 'Villa Almadies' }, paid_at: '2026-10-05T10:00:00Z', late_fee_only: false, gross: '1200000.00', fee: '36000.00', net: '1164000.00', currency: 'XOF' },
        { type: 'booking_payment', id: 2, reference_number: 'BPY-G1Y9QR', property: { id: 10, title: 'Villa Mamelles' }, paid_at: '2026-10-06T10:00:00Z', late_fee_only: false, gross: '950000.00', fee: '28500.00', net: '921500.00', currency: 'XOF' },
      ],
      payments_count: 14,
    },
  };
}

function resume(aMoi = { to_approve: 5, to_pay: 0 }): PlatformPayoutsSummaryResponse {
  return {
    data: {
      stages: {
        to_approve: { count: 5, net_total: [{ currency: 'XOF', net: '18740000.00' }] },
        to_pay: { count: 0, net_total: [] },
        paid: { count: 4, net_total: [{ currency: 'XOF', net: '15210000.00' }] },
        cancelled: { count: 1, net_total: [{ currency: 'XOF', net: '800000.00' }] },
      },
      actionable_by_me: aMoi,
    },
  };
}

const page = (lignes: PlatformPayout[], n = 1, dernier = 1) => ({ data: lignes, meta: { total: lignes.length, current_page: n, last_page: dernier, per_page: 30 } });

const APERCU: PlatformPayoutClosePreview = {
  would_create: OCTOBRE.map(([agence, nom, brut, commission, net]) => ({
    agency: { id: agence, name: nom },
    period_start: '2026-10-01',
    period_end: '2026-10-31',
    payments_count: 9,
    gross: `${brut}.00`,
    fee: `${commission}.00`,
    net: `${net}.00`,
    currency: 'XOF',
  })),
  excluded: [{ agency_id: 8, agency: { id: 8, name: 'Ziguinchor Logis' }, reason: 'agency_not_active' }],
  totals: [{ currency: 'XOF', payments_count: 45, gross: '19319588.00', fee: '579588.00', net: '18740000.00' }],
  fingerprint: 'empreinte-1',
};

const api = doublerLApi();
api.sur('GET', '/api/admin/payouts/summary', resume());
api.sur('GET', '/api/admin/payouts', ({ requete }) => (requete.get('filter[status]') === 'pending' ? page(A_APPROUVER) : page([])));
api.sur('GET', /^\/api\/admin\/payouts\/\d+$/, ({ chemin }) => {
  const id = Number(chemin.split('/').pop());
  return detail(A_APPROUVER.find((p) => p.id === id) ?? DAKAR);
});

function monter(url = '', options: { utilisateur?: number; gestes?: PlatformAbilities } = {}) {
  return rendre(
    <ToastProvider>
      <GardeDoubleFacteur>
        <Reversements />
      </GardeDoubleFacteur>
      <Toaster />
    </ToastProvider>,
    { compte: compte(options.utilisateur ?? IBRAHIMA.id), gestes: options.gestes ?? SUPER, url },
  );
}

const auTelephone = () => onTestFinished(simulerLaFenetre(390));

/** Un nom accessible où le format de la langue pose des espaces insécables (« 6 420 000 F CFA »). */
const espaces = (texte: string) => new RegExp(`^${texte.replace(/[.*+?^${'$'}{}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s')}$`);

const listes = () => api.appels().filter((a) => a.methode === 'GET' && a.chemin === '/api/admin/payouts');
const panneau = () => screen.getByTestId('panneau-reversement');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Reversements — les étapes', () => {
  it('s’ouvre sur « À approuver » : agences nommées, comptes et totaux lus sur le résumé, 30 par page, total en pied', async () => {
    monter();
    const table = await screen.findByTestId('reversements-table');
    expect(within(table).getByRole('button', { name: 'Dakar Immo' })).toBeInTheDocument();
    expect(table.textContent).not.toMatch(/Agence #|#3/);
    expect(within(screen.getByTestId('reversement-100')).getByText('6 420 000 F')).toBeInTheDocument();
    expect(within(screen.getByTestId('reversement-100')).getByText('Mariama Diallo')).toBeInTheDocument();

    const lecture = listes().at(-1)!;
    expect(lecture.requete.get('filter[status]')).toBe('pending');
    expect(lecture.requete.get('per_page')).toBe('30');
    expect(screen.getByTestId('reversements-compte-a-approuver')).toHaveTextContent('5');
    expect(screen.getByTestId('reversements-net-a-approuver')).toHaveTextContent('18 740 000 F');
    expect(screen.getByTestId('reversements-total')).toHaveTextContent('18 740 000 F');
    expect(screen.getByText('Total net à approuver')).toBeInTheDocument();
  });

  it('cinq onglets, aucun « En cours » ni « Échec » (TCK-2078)', async () => {
    monter();
    const onglets = await screen.findByTestId('reversements-onglets');
    const libelles = within(onglets).getAllByRole('link').map((l) => l.getAttribute('data-onglet'));
    expect(libelles).toEqual(['a-approuver', 'a-payer', 'payes', 'annules', 'tous']);
    expect(onglets.textContent).not.toMatch(/En cours|Échec/);
  });

  it('AC7 — `actionable_by_me` = {0, 2} : « À payer » par défaut, et « À approuver » n’est jamais lu avant', async () => {
    api.sur('GET', '/api/admin/payouts/summary', resume({ to_approve: 0, to_pay: 2 }));
    monter();
    await waitFor(() => expect(listes().length).toBeGreaterThan(0));
    await api.auRepos();
    expect(listes().map((a) => a.requete.get('filter[status]'))).toEqual(['approved']);
    expect(screen.getByRole('link', { name: /À payer/ })).toHaveAttribute('aria-current', 'page');
  });

  it('AC2 — une lecture en 500 : « momentanément indisponible » et « Réessayer », jamais « Aucun reversement »', async () => {
    api.refuser('GET', '/api/admin/payouts', 500, { message: 'Server Error' });
    monter();
    expect(await screen.findByTestId('lecture-indisponible')).toHaveTextContent('momentanément indisponible');
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Aucun reversement/);
  });

  it('le filtre agence part côté serveur, par son nom ; les comptes de toutes les agences se taisent', async () => {
    api.sur('GET', '/api/admin/agencies/5', { data: { id: 5, name: 'Keur Immo Mbour' } });
    monter('agence=5');
    await screen.findByTestId('reversements-table');
    expect(listes().at(-1)!.requete.get('filter[agency_id]')).toBe('5');
    expect(screen.queryByTestId('reversements-total')).not.toBeInTheDocument();
    expect(screen.queryByTestId('reversements-compte-a-approuver')).not.toBeInTheDocument();
  });

  it('« Payés » : référence du virement, approuvé par, payé par, payé le ; « Remboursé depuis » signalé', async () => {
    const paye = reversement(200, 3, 'Dakar Immo', 6_618_557, 198_557, 6_420_000, {
      status: 'paid', approved_by: IBRAHIMA.id, approver: IBRAHIMA, paid_by_id: 13, paid_by: { id: 13, name: 'Awa Sow' },
      payment_reference: 'WAVE-BUS-7731', processed_at: '2026-10-03T10:00:00Z', period_start: '2026-09-01', period_end: '2026-09-30',
      refunded_since_paid: [{ payment_type: 'lease_payment', payment_id: 11, reference_number: 'LPY-AAA', refunded_at: '2026-10-12T10:00:00Z' }],
    });
    api.sur('GET', '/api/admin/payouts', page([paye]));
    monter('etape=payes');
    const ligne = await screen.findByTestId('reversement-200');
    for (const texte of ['WAVE-BUS-7731', 'Ibrahima Fall', 'Awa Sow', '3 oct.', '1–30 sept.', 'Remboursé depuis']) expect(ligne).toHaveTextContent(texte);
    expect(listes().at(-1)!.requete.get('filter[status]')).toBe('paid');
    expect(screen.getByText('Total net payé')).toBeInTheDocument();
  });
});

describe('Reversements — le panneau et les quatre yeux (AC3, AC5, AC6)', () => {
  it('Mariama (a clôturé) : pas de bouton « Approuver », la chaîne nomme qui peut le faire', async () => {
    const user = userEvent.setup();
    monter('', { utilisateur: MARIAMA.id });
    await user.click(await screen.findByRole('button', { name: 'Dakar Immo' }));
    expect(await within(panneau()).findByText('Clôturé par Mariama Diallo')).toBeInTheDocument();
    expect(within(panneau()).getByText('Par une autre personne que Mariama Diallo')).toBeInTheDocument();
    expect(within(panneau()).getByTestId('reversement-quatre-yeux')).toHaveTextContent('Vous avez clôturé cette période');
    expect(within(panneau()).queryByRole('button', { name: /Approuver/ })).not.toBeInTheDocument();
    expect(navigationDeTest.requete()).toBe('reversement=100');
  });

  // TCK-3455 (P293.08) — la règle n'a plus de seconde personne : la phrase cite la sortie.
  it.each([
    ['qui a clôturé', MARIAMA.id],
    ['qui est de l’agence', IBRAHIMA.id],
  ])('personne ne peut approuver : %s lit la sortie, sans bouton « Approuver »', async (_, utilisateur) => {
    api.sur('GET', '/api/admin/payouts/100', detail({ ...DAKAR, no_approver_left: true }));
    const user = userEvent.setup();
    monter('', { utilisateur });
    await user.click(await screen.findByRole('button', { name: 'Dakar Immo' }));
    const phrase = await within(panneau()).findByTestId('reversement-quatre-yeux');
    expect(phrase).toHaveTextContent('Personne d’autre ne peut approuver ce reversement aujourd’hui : cooptez un second super-administrateur depuis la page Opérateurs.');
    expect(panneau()).not.toHaveTextContent('une autre personne doit approuver');
    expect(within(panneau()).queryByRole('button', { name: /Approuver/ })).not.toBeInTheDocument();
    expect(within(panneau()).getByRole('button', { name: 'Annuler ce reversement…' })).toBeInTheDocument();
  });

  it('Ibrahima approuve (récapitulatif, puis l’API) ; après, il ne voit pas « Marquer payé »', async () => {
    let approuve = false;
    api.sur('GET', '/api/admin/payouts/100', () =>
      detail(approuve ? { ...DAKAR, status: 'approved', approved_by: IBRAHIMA.id, approver: IBRAHIMA, approved_at: '2026-12-03T13:48:00Z' } : DAKAR),
    );
    api.sur('POST', '/api/admin/payouts/100/approve', () => {
      approuve = true;
      return detail({ ...DAKAR, status: 'approved', approved_by: IBRAHIMA.id });
    });
    const user = userEvent.setup();
    monter('reversement=100');
    await user.click(await within(await screen.findByTestId('panneau-reversement')).findByRole('button', { name: espaces('Approuver le reversement de 6 420 000 F CFA') }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    await api.auRepos();
    expect(api.appels('/api/admin/payouts/100/approve')).toHaveLength(0);
    await user.click(within(recap).getByRole('button', { name: 'Approuver le reversement' }));
    await waitFor(() => expect(api.appels('/api/admin/payouts/100/approve')).toHaveLength(1));
    expect(await within(panneau()).findByText('Approuvé par Ibrahima Fall')).toBeInTheDocument();
    expect(within(panneau()).queryByRole('button', { name: /Marquer payé/ })).not.toBeInTheDocument();
    expect(within(panneau()).getByTestId('reversement-quatre-yeux')).toHaveTextContent('Vous avez approuvé ce reversement');
  });

  it('un autre marque payé : la référence est exigée, puis envoyée', async () => {
    const aPayer = { ...DAKAR, status: 'approved' as const, approved_by: IBRAHIMA.id, approver: IBRAHIMA, approved_at: '2026-12-03T13:48:00Z' };
    api.sur('GET', '/api/admin/payouts/100', detail(aPayer));
    api.sur('POST', '/api/admin/payouts/100/mark-paid', detail({ ...aPayer, status: 'paid' }));
    const user = userEvent.setup();
    monter('reversement=100', { utilisateur: 13 });
    const bouton = await within(await screen.findByTestId('panneau-reversement')).findByRole('button', { name: espaces('Marquer payé : 6 420 000 F CFA') });
    expect(bouton).toBeDisabled();
    expect(within(panneau()).getByText(/Ibrahima Fall a approuvé/)).toBeInTheDocument();
    await user.type(within(panneau()).getByRole('textbox', { name: 'Référence du virement (obligatoire)' }), 'WAVE-BUS-7790');
    await user.click(bouton);
    await user.click(within(await screen.findByTestId('recapitulatif-du-geste')).getByRole('button', { name: 'Marquer payé' }));
    await waitFor(() => expect(api.appels('/api/admin/payouts/100/mark-paid')).toHaveLength(1));
    expect(api.appels('/api/admin/payouts/100/mark-paid')[0].corps).toMatchObject({ payment_reference: 'WAVE-BUS-7790' });
  });

  it('TCK-4095 (P395.01) — la date du virement s’arrête à aujourd’hui', async () => {
    api.sur('GET', '/api/admin/payouts/100', detail({ ...DAKAR, status: 'approved', approved_by: IBRAHIMA.id, approver: IBRAHIMA, approved_at: '2026-12-03T13:48:00Z' }));
    const user = userEvent.setup();
    monter('reversement=100', { utilisateur: 13 });
    await attendreAucunJourAVenir(user, await screen.findByRole('button', { name: 'Date du virement' }));
  });

  it('annuler : le motif de 3 caractères utiles, puis la raison envoyée (TCK-1370)', async () => {
    api.sur('POST', '/api/admin/payouts/100/cancel', detail({ ...DAKAR, status: 'cancelled', failure_reason: 'Loyer remboursé' }));
    const user = userEvent.setup();
    monter('reversement=100');
    await user.click(await within(await screen.findByTestId('panneau-reversement')).findByRole('button', { name: 'Annuler ce reversement…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(recap).toHaveTextContent('Les 14 paiements redeviennent éligibles à la prochaine clôture.');
    const verbe = within(recap).getByRole('button', { name: 'Annuler le reversement' });
    await user.type(within(recap).getByTestId('reversement-motif'), ' ab ');
    expect(verbe).toBeDisabled();
    await user.type(within(recap).getByTestId('reversement-motif'), 'c');
    expect(verbe).toBeEnabled();
    await user.click(verbe);
    await waitFor(() => expect(api.appels('/api/admin/payouts/100/cancel')).toHaveLength(1));
    expect(api.appels('/api/admin/payouts/100/cancel')[0].corps).toEqual({ reason: 'ab c' });
  });

  it('le second facteur : un 403 step-up ouvre la boîte de code, puis l’approbation est rejouée une fois', async () => {
    let n = 0;
    api
      .sur('POST', '/api/admin/payouts/100/approve', () => {
        n += 1;
        if (n === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
        return detail({ ...DAKAR, status: 'approved', approved_by: IBRAHIMA.id });
      })
      .sur('POST', '/api/auth/two-factor/step-up', { data: { valid_until: '2026-12-03T10:10:00Z' } });
    const user = userEvent.setup();
    monter('reversement=100');
    await user.click(await within(await screen.findByTestId('panneau-reversement')).findByRole('button', { name: /Approuver le reversement de/ }));
    await user.click(within(await screen.findByTestId('recapitulatif-du-geste')).getByRole('button', { name: 'Approuver le reversement' }));
    const code = await screen.findByLabelText(/code/i);
    await user.type(code, '123456');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(api.appels('/api/admin/payouts/100/approve')).toHaveLength(2));
  });

  it('TCK-4098 — les factures payées en ligne se comptent et se lisent à part', async () => {
    const lu = detail(DAKAR).data;
    api.sur('GET', '/api/admin/payouts/100', {
      data: {
        ...lu,
        breakdown: { ...lu.breakdown!, invoice: { count: 1, gross: 100_000, fees: 5_000 } },
        payments: [{ type: 'invoice', id: 3, reference_number: 'INV-1', property: null, paid_at: '2026-10-07T10:00:00Z', late_fee_only: false, gross: '100000.00', fee: '5000.00', net: '95000.00', currency: 'XOF' }],
      },
    });
    monter('reversement=100');
    const p = await screen.findByTestId('panneau-reversement');
    const paiements = await within(p).findByTestId('reversement-paiements');
    expect(paiements).toHaveTextContent('12 loyers · 2 séjours · 1 facture');
    expect(paiements).toHaveTextContent('INV-1Facture');
    expect(within(p).getByTestId('reversement-ventilation').textContent).toMatch(/Factures1 paiement · 100\s000\sF brut · −5\s000\sF de commission/);
  });

  it('le panneau : chiffres, paiements, ventilation, « Remboursé depuis » sans montant — et aucun vocabulaire d’avant (AC5)', async () => {
    api.sur('GET', '/api/admin/payouts/100', detail({ ...DAKAR, refunded_since_paid: [{ payment_type: 'lease_payment', payment_id: 11, reference_number: 'LPY-AAA', refunded_at: '2026-10-12T10:00:00Z' }] }));
    monter('reversement=100');
    const p = await screen.findByTestId('panneau-reversement');
    expect(await within(p).findByText('Dakar Immo · octobre 2026')).toBeInTheDocument();
    expect(within(p).getByRole('link', { name: /Fiche de l’agence/ })).toHaveAttribute('href', '/super-admin/agencies/3');
    expect(within(p).getByTestId('reversement-chiffres')).toHaveTextContent('6 618 557 F');
    expect(within(p).getByTestId('reversement-paiements')).toHaveTextContent('Les 2 premiers sur 14');
    expect(within(p).getByTestId('reversement-paiements')).toHaveTextContent('12 loyers · 2 séjours');
    expect(within(p).getByTestId('reversement-paiements')).toHaveTextContent('LPY-K7M2QA');
    expect(within(p).getByTestId('reversement-ventilation')).toHaveTextContent('Réservations');
    expect(within(p).getByTestId('reversement-ventilation')).toHaveTextContent('Baux');
    expect(within(p).getByTestId('reversement-rembourse')).toHaveTextContent('Une ligne a été remboursée depuis le versement : LPY-AAA.');
    expect(within(p).getByTestId('reversement-rembourse')).toHaveTextContent('Aucun montant n’est retenu automatiquement.');
    // AC5 — la page et le panneau ouverts, puis l'annulation et la clôture.
    const user = userEvent.setup();
    await user.click(within(p).getByRole('button', { name: 'Annuler ce reversement…' }));
    await screen.findByTestId('recapitulatif-du-geste');
    expect(document.body.textContent).not.toMatch(/Agence #|Breakdown|payouts|com\./);
  });

  it('AC6 — le focus entre dans le panneau ; `Échap` le ferme et rend le focus à la ligne', async () => {
    const user = userEvent.setup();
    monter();
    await user.click(await screen.findByRole('button', { name: 'Dakar Immo' }));
    await waitFor(() => expect(panneau().contains(document.activeElement)).toBe(true));
    // Panneau ouvert : la table ne garde qu'Agence, Période, Net, Clôturé par.
    const entetes = within(screen.getByTestId('reversements-table')).getAllByRole('columnheader').map((h) => h.textContent);
    expect(entetes).toEqual(['Agence', 'Période', 'Net', 'Clôturé par']);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('panneau-reversement')).not.toBeInTheDocument());
    await act(() => new Promise((r) => requestAnimationFrame(() => r(null))));
    expect(document.activeElement).toHaveAttribute('data-reversement-ligne', '100');
  });

  // AC6, première moitié — « visible sans défilement ». jsdom ne met rien en page : on tient le CONTRAT de mise en page
  // qui le garantit (panneau collant en haut, borné à la hauteur de l'écran, à côté de la table et non dessous). La
  // mesure au navigateur reste à prendre sur une base qui porte un reversement.
  it('AC6 / AC-F6 — dès xl, le panneau est collant et borné, à côté de la table ; en dessous, il prend la ligne', async () => {
    // AC-F6 mesuré à 1024 et 768 (2026-12-04) : posé à côté, il laissait 306 et 282 px à la table et 0 px à « Agence ».
    const user = userEvent.setup();
    monter();
    await user.click(await screen.findByRole('button', { name: 'Dakar Immo' }));
    const p = panneau();
    expect(p).toHaveClass('w-full', 'xl:sticky', 'xl:top-4', 'xl:self-start', 'xl:max-h-[calc(100dvh-8rem)]', 'xl:w-[22.5rem]', 'xl:flex-none');
    expect(p).not.toHaveClass('sticky', 'w-[22.5rem]');
    const rangee = p.parentElement!;
    expect(rangee).toHaveClass('xl:flex', 'xl:items-start');
    expect(rangee).not.toHaveClass('flex');
    expect(rangee).toContainElement(screen.getByTestId('reversements-table'));
  });
});

describe('Reversements — la clôture en deux temps (AC4)', () => {
  it('l’aperçu d’abord, rien d’écrit ; puis la clôture part avec l’empreinte ; le verbe dit le nombre et le net', async () => {
    api.sur('POST', '/api/admin/payouts/close-period/preview', APERCU);
    api.sur('POST', '/api/admin/payouts/close-period', { data: A_APPROUVER, excluded: APERCU.excluded }, 201);
    const user = userEvent.setup();
    monter();
    await user.click(await screen.findByRole('button', { name: 'Clôturer une période…' }));
    const etape1 = await screen.findByTestId('cloture-etape-1');
    expect(etape1).toHaveTextContent('Étape 1 sur 2 · ce qui sera clôturé');
    expect(within(etape1).getByRole('radio', { name: 'Toutes les agences actives' })).toBeChecked();
    await api.auRepos();
    expect(api.appels('/api/admin/payouts/close-period/preview')).toHaveLength(0);

    await user.click(within(etape1).getByRole('button', { name: 'Voir ce qui sera clôturé' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(await within(recap).findByTestId('cloture-apercu')).toHaveTextContent('5 agences · 45 paiements · 18 740 000 F CFA net');
    expect(within(recap).getByTestId('cloture-ecartees')).toHaveTextContent('Ziguinchor Logis');
    expect(within(recap).getByTestId('cloture-ecartees')).toHaveTextContent('agence suspendue ou non active');
    expect(api.appels('/api/admin/payouts/close-period/preview')[0].corps).toMatchObject({ period_end: new Date().toISOString().slice(0, 10), agency_id: null });
    expect(api.appels('/api/admin/payouts/close-period')).toHaveLength(0);

    await user.click(within(recap).getByRole('button', { name: espaces('Clôturer et créer 5 reversements · 18 740 000 F CFA') }));
    await waitFor(() => expect(api.appels('/api/admin/payouts/close-period')).toHaveLength(1));
    expect(api.appels('/api/admin/payouts/close-period')[0].corps).toMatchObject({ expected_fingerprint: 'empreinte-1' });
    expect(await screen.findByText('5 reversements créés')).toBeInTheDocument();
    // Après la création, l'onglet « À approuver » et la page close.
    await waitFor(() => expect(screen.queryByTestId('recapitulatif-du-geste')).not.toBeInTheDocument());
    expect(navigationDeTest.requete()).toBe('etape=a-approuver');
  });

  it('TCK-4095 (P395.02) — la fin de période s’arrête à aujourd’hui', async () => {
    const user = userEvent.setup();
    monter();
    await user.click(await screen.findByRole('button', { name: 'Clôturer une période…' }));
    await attendreAucunJourAVenir(user, within(await screen.findByTestId('cloture-etape-1')).getByRole('button', { name: 'Fin de période' }));
  });

  it('un 409 `platform_payout.preview_stale` rend l’aperçu recalculé, sans erreur ; la suite part avec la nouvelle empreinte', async () => {
    let lectures = 0;
    api.sur('POST', '/api/admin/payouts/close-period/preview', () => {
      lectures += 1;
      return lectures === 1 ? APERCU : { ...APERCU, would_create: APERCU.would_create.slice(0, 4), totals: [{ ...APERCU.totals[0], net: '17016400.00' }], fingerprint: 'empreinte-2' };
    });
    let clotures = 0;
    api.sur('POST', '/api/admin/payouts/close-period', () => {
      clotures += 1;
      if (clotures === 1) throw new ApiError(409, { code: 'platform_payout.preview_stale', message: 'Stale.' });
      return { data: A_APPROUVER.slice(0, 4), excluded: [] };
    });
    const user = userEvent.setup();
    monter();
    await user.click(await screen.findByRole('button', { name: 'Clôturer une période…' }));
    await user.click(within(await screen.findByTestId('cloture-etape-1')).getByRole('button', { name: 'Voir ce qui sera clôturé' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    await user.click(await within(recap).findByRole('button', { name: /Clôturer et créer 5 reversements/ }));

    expect(await within(recap).findByTestId('cloture-perime')).toHaveTextContent('Les paiements ont changé depuis l’aperçu');
    expect(await within(recap).findByRole('button', { name: espaces('Clôturer et créer 4 reversements · 17 016 400 F CFA') })).toBeInTheDocument();
    expect(within(recap).queryByRole('alert')).not.toBeInTheDocument();
    expect(lectures).toBe(2);

    await user.click(within(recap).getByRole('button', { name: /Clôturer et créer 4 reversements/ }));
    await waitFor(() => expect(clotures).toBe(2));
    expect(api.appels('/api/admin/payouts/close-period')[1].corps).toMatchObject({ expected_fingerprint: 'empreinte-2' });
  });
});

describe('Reversements — le téléphone (AC8)', () => {
  it('onglets et liste en lignes, détail en lecture : aucun bouton de geste de reversement', async () => {
    auTelephone();
    const user = userEvent.setup();
    monter('', { utilisateur: 13 });
    const liste = await screen.findByTestId('reversements-telephone');
    expect(liste).toHaveTextContent('Dakar Immo');
    expect(liste).toHaveTextContent('6 420 000 F');
    expect(screen.getByTestId('reversements-note-telephone')).toHaveTextContent('Clôturer, approuver et marquer payé se font depuis un ordinateur.');
    expect(screen.queryByRole('button', { name: /Clôturer une période/ })).not.toBeInTheDocument();

    await user.click(within(liste).getByText('Dakar Immo'));
    expect(await screen.findByTestId('reversement-lecture-seule')).toBeInTheDocument();
    await within(panneau()).findByText('Clôturé par Mariama Diallo');
    expect(screen.queryByRole('button', { name: /Approuver|Marquer payé|Annuler ce reversement|Clôturer/ })).not.toBeInTheDocument();
  });

  it('TCK-3455 — personne ne peut approuver : l’écran de lecture le dit aussi', async () => {
    api.sur('GET', '/api/admin/payouts/100', detail({ ...DAKAR, no_approver_left: true }));
    auTelephone();
    const user = userEvent.setup();
    monter('', { utilisateur: MARIAMA.id });
    await user.click(within(await screen.findByTestId('reversements-telephone')).getByText('Dakar Immo'));
    expect(await screen.findByTestId('reversement-quatre-yeux')).toHaveTextContent('cooptez un second super-administrateur');
  });

  it('le détail est un écran à part : la liste quitte l’écran, la barre de la coque reçoit « ← Dakar Immo · oct. », pastille et net en tête (fidélité a-1)', async () => {
    auTelephone();
    const user = userEvent.setup();
    const declarations: DeclarationDEnTete[] = [];
    function Sonde() {
      declarations.push(useDeclarationDEnTete());
      return null;
    }
    rendre(
      <FournisseurDEnTete>
        <ToastProvider>
          <Reversements />
        </ToastProvider>
        <Sonde />
      </FournisseurDEnTete>,
      { compte: compte(13), gestes: SUPER, url: 'etape=a-approuver' },
    );
    await user.click(within(await screen.findByTestId('reversements-telephone')).getByText('Dakar Immo'));
    const tete = await screen.findByTestId('reversement-tete-telephone');
    expect(within(tete).getByTestId('reversement-statut-pending')).toBeInTheDocument();
    expect(tete).toHaveTextContent(/6\s420\s000\sF net/u);
    // Un écran à part : ni la liste dessous, ni le lien « ← Retour » de l'ancien dépli.
    expect(screen.queryByTestId('reversements-telephone')).toBeNull();
    expect(screen.queryByText(/← Retour aux reversements/)).toBeNull();
    expect(screen.queryByRole('link', { name: /À payer/ })).toBeNull();
    expect(within(panneau()).getByRole('link', { name: /Fiche de l’agence/ })).toHaveAttribute('href', '/super-admin/agencies/3');
    // La barre est celle de la coque : le détail la déclare (forme, titre, repli vers la liste quittée).
    await waitFor(() => expect(declarations.at(-1)).toMatchObject({ forme: 'detail', titre: 'Dakar Immo · oct.', repli: '/super-admin/payouts?etape=a-approuver' }));
  });
});

describe('Reversements — le niveau (AC1)', () => {
  it.each([
    ['support', SUPPORT],
    ['viewer', VIEWER],
  ])('%s : « Réservé », aucun « Clôturer », aucune lecture de reversements', async (_, gestes) => {
    rendre(
      <GardeDePageDeConsole>
        <Reversements />
      </GardeDePageDeConsole>,
      { compte: compte(IBRAHIMA.id), gestes },
    );
    expect(screen.getByText('Cette page est réservée aux super-administrateurs.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Clôturer/ })).not.toBeInTheDocument();
    await api.auRepos();
    expect(api.appels().filter((a) => a.chemin.startsWith('/api/admin/payouts'))).toHaveLength(0);
  });

  it('sans le geste `super_admin` (rendu hors garde), ni « Clôturer » ni « Approuver » ni « Annuler »', async () => {
    monter('reversement=100', { gestes: SUPPORT });
    await within(await screen.findByTestId('panneau-reversement')).findByText('Clôturé par Mariama Diallo');
    expect(screen.queryByRole('button', { name: /Clôturer une période|Approuver le reversement|Annuler ce reversement/ })).not.toBeInTheDocument();
  });

  it('page serveur : la garde passe AVANT toute lecture, et le titre est « Reversements · Console Takussan »', async () => {
    const pageServeur = await import('@/app/(super-admin)/super-admin/payouts/page');
    garde.reponse = <p>Réservé</p>;
    expect(((await pageServeur.default()) as { type: unknown }).type).toBe('p');
    garde.reponse = null;
    expect(((await pageServeur.default()) as { type: unknown }).type).toBe(Reversements);
    expect((await pageServeur.generateMetadata()).title).toBe('Reversements · Console Takussan');
  });
});

// TCK-3038 — la pastille « Reversements » de la colonne : la file `payouts_to_approve` de l'accueil, du MÊME cache.
describe('Reversements — la pastille de la colonne (TCK-3038)', () => {
  const familles = FAMILLES_DE_CONSOLE.filter((f) => f.entrees.some((e) => e.id === 'reversements')).map((f) => ({
    ...f,
    entrees: f.entrees.filter((e) => e.id === 'reversements'),
  }));
  const ACCUEIL = {
    data: {
      generated_at: '2026-12-03T10:00:00+00:00',
      queues: [{ key: 'payouts_to_approve', count: 3, oldest_at: null, due_at: null, amount: '12000000.00', urgency: 'normal', detail: null, unavailable: false }],
    },
  };

  it('lit le compte de la file `payouts_to_approve` de l\'accueil, une seule lecture de `console/home`', async () => {
    api.sur('GET', '/api/admin/console/home', ACCUEIL);
    const { result } = rendreLeHook(() => useComptesDeLaConsole(familles), { compte: compte(IBRAHIMA.id), gestes: SUPER });
    await waitFor(() => expect(result.current.get('reversements')).toBe(3));
    expect(api.appels('/api/admin/console/home')).toHaveLength(1);
    expect(api.appels('/api/admin/payouts/summary')).toHaveLength(0);
  });

  it('sans le geste du `super_admin`, aucune lecture', async () => {
    api.sur('GET', '/api/admin/console/home', ACCUEIL);
    const { result } = rendreLeHook(() => useComptesDeLaConsole(familles), { compte: compte(IBRAHIMA.id), gestes: SUPPORT });
    await api.auRepos();
    expect(result.current.get('reversements')).toBeUndefined();
    expect(api.appels('/api/admin/console/home')).toHaveLength(0);
  });
});
