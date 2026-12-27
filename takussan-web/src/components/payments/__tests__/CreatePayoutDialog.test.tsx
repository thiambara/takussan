import { beforeEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { CreatePayoutDialog } from '../CreatePayoutDialog';

/**
 * TCK-594 (ADR-0039 §1) — préparer un reversement, c'est choisir un bailleur et une période, puis
 * LIRE le calcul. Le dialogue n'a plus aucun champ de montant, et ce qu'il envoie à la création est
 * la liste des PIÈCES lues, jamais un brut.
 *
 * TCK-3473 — passé au harnais (`doublerLApi`, `rendre`) : le test juge les requêtes que l'API reçoit.
 */
const api = doublerLApi();

const AWA = { id: 5, user_id: 42, agency_id: 3, status: 'active', metadata: null, created_at: null, user: { id: 42, first_name: 'Awa', last_name: 'Diop', email: 'awa@example.test' } };

const sansEspaces = (s: string) => s.replace(/[\s  ]/g, '');

const HORS_PLATEFORME = { settled_by_platform: false, platform_fee_rate: null, platform_fee: null, agency_received: null, commission_below_platform_fee: false };

const CALCUL = {
  agency_id: 3,
  landlord_id: 42,
  period_start: '2026-09-01',
  period_end: '2026-09-30',
  currency: 'XOF',
  lines: {
    lease_payments: [
      { id: 101, reference_number: 'LP-1', payment_type: 'rent', lease_id: 7, lease_reference: 'BAIL-7', property_id: 1, paid_at: '2026-09-05T10:00:00Z', amount: 200000, commission_rate: 10, commission_rate_source: 'lease', commission: 20000, ...HORS_PLATEFORME },
      { id: 102, reference_number: 'LP-2', payment_type: 'charges', lease_id: 7, lease_reference: 'BAIL-7', property_id: 1, paid_at: '2026-09-05T10:00:00Z', amount: 20000, commission_rate: 10, commission_rate_source: 'lease', commission: 2000, ...HORS_PLATEFORME },
    ],
    booking_payments: [] as unknown[],
    service_provider_bills: [{ id: 501, reference_number: 'SPB-1', maintenance_request_id: 9, property_id: 1, amount: 15000 }],
  },
  totals: { gross: 220000, commission: 22000, fees: 15000, clawback: 0, net: 183000, platform_fee: 0 },
  clawback_outstanding: 0,
  requires_approval: true,
  approval_threshold: 100000,
  approval_window_days: 27,
  awaiting_platform: [] as unknown[],
  held_for_refund: [] as unknown[],
  payout_methods: [
    { id: 8, kind: 'wave', masked_identifier: '•••• 4567', is_default: true, verified: true },
    { id: 9, kind: 'orange_money', masked_identifier: '•••• 8899', is_default: false, verified: false },
  ],
};

const COMPTE = { utilisateur: { id: 9, roles: ['agency_admin'], agency_id: 3 } };

function monter() {
  rendre(<CreatePayoutDialog open onOpenChange={() => {}} />, { compte: COMPTE });
}

/** Ouvert sur le bailleur et le mois du calcul : la préparation part aussitôt, et le test attend sa réponse. */
async function monterLeCalcul(calcul: object = CALCUL) {
  api.sur('GET', '/api/payouts/preparation', { data: calcul });
  rendre(
    <CreatePayoutDialog open onOpenChange={() => {}} bailleurInitial={42} periodeInitiale={{ du: '2026-09-01', au: '2026-09-30' }} />,
    { compte: COMPTE },
  );
  await screen.findByRole('heading', { name: 'Calcul du reversement' });
}

async function choisir(user: ReturnType<typeof userEvent.setup>, champ: string, option: string) {
  await user.click(screen.getByRole('combobox', { name: champ }));
  await user.click(await screen.findByRole('option', { name: option }));
}

/** Le montant sous un libellé des totaux. */
const total = (libelle: string) =>
  sansEspaces(screen.getAllByText(libelle).find((el) => el.tagName === 'DT')?.nextElementSibling?.textContent ?? '');

/** Crée, et rend le corps que l'API a reçu. */
async function creer(user: ReturnType<typeof userEvent.setup>, envoi = 1) {
  api.sur('POST', '/api/payouts', { data: { id: 31 } }, 201);
  await user.click(screen.getByRole('button', { name: 'Créer le reversement' }));
  await api.auRepos();
  const recus = api.appels('/api/payouts').filter((a) => a.methode === 'POST');
  expect(recus).toHaveLength(envoi);
  return recus[envoi - 1].corps as Record<string, unknown>;
}

const DEST_VERIFIEE = 'Wave •••• 4567 — vérifiée';
const DEST_EN_ATTENTE = 'Orange Money •••• 8899 — en attente de vérification';

beforeEach(() => {
  api.sur('GET', '/api/owners', { data: [AWA] });
});

describe('CreatePayoutDialog — le calcul se lit, il ne se saisit pas (TCK-594)', () => {
  // P346.04 (TCK-4012) — la dette que le calcul n'absorbe pas, même sans aucune pièce ; imputée en entier, rien de plus.
  it('dit ce que le bailleur doit encore quand le calcul ne le retient pas', async () => {
    const vide = { lease_payments: [], booking_payments: [], service_provider_bills: [] };
    await monterLeCalcul({ ...CALCUL, lines: vide, totals: { ...CALCUL.totals, gross: 0, commission: 0, fees: 0, net: 0 }, clawback_outstanding: 135000 });
    expect(sansEspaces(screen.getByRole('status').textContent ?? '')).toContain('Cebailleurdoitencore135000');
  });

  it('ne dit pas de dette quand le calcul la retient en entier', async () => {
    await monterLeCalcul({ ...CALCUL, totals: { ...CALCUL.totals, clawback: 45000, net: 138000 }, clawback_outstanding: 45000 });
    expect(screen.queryByText(/Ce bailleur doit encore/)).not.toBeInTheDocument();
  });

  // P362.02 (TCK-4090) — le prix d'une vente se disait « Loyer — bail », au taux « 4,44444444 % du bail ».
  it('dit la vente et le taux de son contrat', async () => {
    const vente = { reference_number: 'LP-9', lease_id: 9, lease_reference: 'VT-9', property_id: 1, paid_at: '2026-09-05T10:00:00Z', amount: 45000000, commission_rate: 4.44444444, commission_rate_source: 'lease', commission: 2000000, ...HORS_PLATEFORME };
    await monterLeCalcul({ ...CALCUL, lines: { ...CALCUL.lines, lease_payments: [{ ...vente, id: 9, payment_type: 'sale_price' }, { ...vente, id: 10, payment_type: 'deposit' }] } });
    expect(screen.getAllByText('Vente — contrat VT-9')).toHaveLength(2);
    expect(screen.getAllByText('(4.44 % du contrat)')).toHaveLength(2);
    expect(screen.queryByText(/Loyer — bail/)).not.toBeInTheDocument();
  });

  // TCK-2641 — ouvert depuis la fiche d'un bailleur : ce bailleur et ce mois, déjà choisis.
  it('ouvert depuis la fiche, prépare le calcul du bailleur et du mois donnés', async () => {
    await monterLeCalcul();
    expect(Object.fromEntries(api.appels('/api/payouts/preparation')[0].requete)).toEqual({ landlord_id: '42', period_start: '2026-09-01', period_end: '2026-09-30' });
    expect(screen.getByRole('combobox', { name: 'Bailleur' })).toHaveTextContent('Awa Diop');
  });

  // P220.06 (TCK-2136) — un bailleur lié à un compte sans nom garde le nom de son invitation.
  it("nomme un bailleur au compte sans nom par le nom saisi à l'invitation", async () => {
    api.sur('GET', '/api/owners', { data: [{ ...AWA, id: 6, user_id: 43, metadata: { first_name: 'Moussa', last_name: 'Ndiaye' }, user: { id: 43, first_name: '', last_name: '', email: null } }] });
    monter();
    await api.auRepos();
    await userEvent.setup().click(screen.getByRole('combobox', { name: 'Bailleur' }));
    expect(await screen.findByRole('option', { name: 'Moussa Ndiaye' })).toBeInTheDocument();
  });

  // P234.06 (TCK-2315) — un bailleur société est nommé par sa raison sociale, puis sa personne
  // (TCK-1323) ; un particulier reste nommé par son nom, même avec une raison sociale saisie.
  it('nomme un bailleur société par sa raison sociale, puis sa personne', async () => {
    api.sur('GET', '/api/owners', {
      data: [
        { ...AWA, id: 7, user_id: 44, metadata: { owner_type: 'company', company_name: 'SCI Baobab' }, user: { id: 44, first_name: 'Fatou', last_name: 'Sarr', email: 'fatou@example.test' } },
        { ...AWA, id: 8, metadata: { owner_type: 'individual', company_name: 'SCI Fantôme' } },
      ],
    });
    monter();
    await api.auRepos();
    await userEvent.setup().click(screen.getByRole('combobox', { name: 'Bailleur' }));
    expect(await screen.findByRole('option', { name: 'SCI Baobab — Fatou Sarr' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Awa Diop' })).toBeInTheDocument();
  });

  // P269.12 — une panne ne se lit pas comme une agence sans bailleur.
  it('dit que la liste des bailleurs ne s’est pas chargée, et la relance', async () => {
    api.sur('GET', '/api/owners', { message: 'panne' }, 500);
    monter();
    const relancer = await screen.findByRole('button', { name: 'Réessayer' });
    api.sur('GET', '/api/owners', { data: [AWA] });
    const user = userEvent.setup();
    await user.click(relancer);
    await api.auRepos();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Bailleur' }));
    expect(await screen.findByRole('option', { name: 'Awa Diop' })).toBeInTheDocument();
  });

  it('propose les bailleurs actifs et inactifs, à qui des loyers peuvent rester dus (P120.04)', async () => {
    monter();
    await api.auRepos();
    expect(api.appels('/api/owners')[0].requete.get('filter[status]')).toBe('active,inactive');
  });

  it("n'offre aucun champ de montant, et rien à créer avant le calcul", async () => {
    monter();
    await api.auRepos();
    expect(api.appels('/api/payouts/preparation')).toHaveLength(0);
    expect(screen.queryByLabelText(/Montant brut/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Commission/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Créer le reversement' })).toBeDisabled();
  });

  it('demande le calcul pour le bailleur et la période choisis', async () => {
    api.sur('GET', '/api/payouts/preparation', { data: CALCUL });
    const user = userEvent.setup();
    monter();
    await api.auRepos();

    await choisir(user, 'Bailleur', 'Awa Diop');
    await user.type(screen.getByLabelText('Début de période'), '2026-09-01');
    await user.type(screen.getByLabelText('Fin de période'), '2026-09-30');
    await api.auRepos();

    expect(Object.fromEntries(api.appels('/api/payouts/preparation').at(-1)!.requete)).toEqual({ landlord_id: '42', period_start: '2026-09-01', period_end: '2026-09-30' });
  });

  it('montre chaque pièce, les totaux et le seuil, puis crée depuis les identifiants', async () => {
    const user = userEvent.setup();
    await monterLeCalcul();

    expect(screen.getAllByText('Loyer — bail BAIL-7')).toHaveLength(1);
    expect(screen.getByText('Charges — bail BAIL-7')).toBeInTheDocument(); // TCK-4058
    expect(screen.getByText('Intervention SPB-1')).toBeInTheDocument();
    expect(total('Net')).toBe('183000FCFA');
    expect(screen.getByText(/seuil d'approbation/)).toBeInTheDocument();
    // VERIF-594 passe 2, N-3 — la fenêtre du cumul vient du serveur, pas du texte.
    expect(screen.getByText(/depuis 27 jours/)).toBeInTheDocument();

    await choisir(user, 'Destination', DEST_VERIFIEE);
    const corps = await creer(user);
    expect(corps).toMatchObject({
      landlord_id: 42,
      lease_payment_ids: [101, 102],
      booking_payment_ids: [],
      service_provider_bill_ids: [501],
      period_start: '2026-09-01',
      period_end: '2026-09-30',
      payout_method_id: 8,
      expected_net: 183000,
    });
    for (const montant of ['gross_amount', 'commission_amount', 'fees_amount', 'net_amount']) {
      expect(corps).not.toHaveProperty(montant);
    }
  });

  // P283.03 (TCK-3481) — le net a changé depuis la lecture : rien n'est créé, et le calcul se relit.
  it('relit le calcul quand le net a changé, et le dit', async () => {
    const user = userEvent.setup();
    await monterLeCalcul();
    api.refuser('POST', '/api/payouts', 409, { code: 'payout.net_changed', message: 'Le montant a changé depuis votre lecture.' });
    api.sur('GET', '/api/payouts/preparation', { data: { ...CALCUL, totals: { ...CALCUL.totals, net: 171000 } } });

    await user.click(screen.getByRole('button', { name: 'Créer le reversement' }));
    await api.auRepos();

    expect(screen.getByRole('alert')).toHaveTextContent('Le montant a changé depuis votre lecture.');
    expect(api.appels('/api/payouts/preparation')).toHaveLength(2);
    expect(total('Net')).toBe('171000FCFA');
    expect(await creer(user, 2)).toMatchObject({ expected_net: 171000 });
  });

  // P206.01 (ADR-0039, amendement du 2026-10-24, point 6) — la pénalité de retard réglée est une
  // ligne propre du reversement : montrée, et citée à la création par sa ligne de loyer.
  it('montre la pénalité de retard réglée et la cite à la création', async () => {
    const user = userEvent.setup();
    await monterLeCalcul({
      ...CALCUL,
      lines: {
        ...CALCUL.lines,
        late_fees: [
          { id: 101, reference_number: 'LP-1', lease_id: 7, lease_reference: 'BAIL-7', property_id: 1, paid_at: '2026-09-12T10:00:00Z', amount: 7500, commission_rate: 10, commission_rate_source: 'lease', commission: 750 },
        ],
      },
    });

    const ligne = screen.getByText('Pénalité de retard — bail BAIL-7').closest('tr');
    expect(sansEspaces(ligne?.textContent ?? '')).toContain('7500FCFA');
    expect(await creer(user)).toMatchObject({ lease_payment_ids: [101, 102], late_fee_lease_payment_ids: [101] });
  });

  // P355.01, P355.04 (ADR-0039) — l'indemnité de départ et la part retenue sur la caution, chacune sur sa ligne.
  it('montre l’indemnité de départ et la part retenue sur la caution, et cite leurs factures', async () => {
    const user = userEvent.setup();
    const facture = { reference_number: 'FA', lease_id: 7, lease_reference: 'BAIL-7', property_id: 1, paid_at: '2026-09-12T10:00:00Z', commission_rate_source: 'lease' as const };
    await monterLeCalcul({
      ...CALCUL,
      lines: {
        ...CALCUL.lines,
        lease_invoices: [
          { ...facture, id: 31, payment_type: 'exit_penalty', amount: 400000, commission_rate: 10, commission: 40000 },
          { ...facture, id: 32, payment_type: 'deposit_retention', amount: 300000, commission_rate: 0, commission: 0 },
        ],
      },
    });

    expect(sansEspaces(screen.getByText('Indemnité de départ — bail BAIL-7').closest('tr')?.textContent ?? '')).toContain('400000FCFA');
    expect(sansEspaces(screen.getByText('Part retenue sur la caution — bail BAIL-7').closest('tr')?.textContent ?? '')).toContain('300000FCFA');
    expect(await creer(user)).toMatchObject({ invoice_ids: [31, 32] });
  });

  // P281.01 (TCK-3473) — la reprise due explique un net plus bas que brut − commission − frais.
  it('montre la reprise imputée au net, et rien sans reprise', async () => {
    await monterLeCalcul({ ...CALCUL, totals: { ...CALCUL.totals, clawback: 108000, net: 75000 } });
    expect(total('Reprise')).toBe('108000FCFA');
    expect(total('Net')).toBe('75000FCFA');
  });

  it('ne montre pas de ligne de reprise quand rien n’est repris', async () => {
    await monterLeCalcul();
    expect(screen.queryByText('Reprise')).not.toBeInTheDocument();
  });

  // P281.10 (TCK-3477) — les pièces écartées sont dites avec leur raison ; les totaux n'en bougent pas.
  it('liste les pièces retenues sous le calcul, chacune avec sa raison', async () => {
    await monterLeCalcul({
      ...CALCUL,
      lines: { lease_payments: [], booking_payments: [], service_provider_bills: [], late_fees: [] },
      totals: { gross: 0, commission: 0, fees: 0, clawback: 0, net: 0, platform_fee: 0 },
      awaiting_platform: [
        { kind: 'lease_payment', id: 201, reference: 'BAIL-9', amount: 150000, currency: 'XOF', paid_at: '2026-09-10T10:00:00Z' },
        { kind: 'lease_payment', id: 202, payment_type: 'charges', reference: 'BAIL-9', amount: 20000, currency: 'XOF', paid_at: '2026-09-10T10:00:00Z' },
        { kind: 'late_fee', id: 201, reference: 'BAIL-9', amount: 7500, currency: 'XOF', paid_at: '2026-09-12T10:00:00Z' },
      ],
      held_for_refund: [{ id: 301, booking_id: 12, booking_reference: 'RES-12', amount: 50000, currency: 'XOF', paid_at: '2026-09-11T10:00:00Z' }],
    });

    const retenues = within(screen.getByRole('region', { name: 'Pas encore reversable, hors du calcul' })).getAllByRole('listitem').map((li) => sansEspaces(li.textContent ?? ''));
    expect(retenues).toHaveLength(4);
    expect(retenues[0]).toMatch(/^Loyer—bailBAIL-9EnattenteduversementdeTakussan.*150000FCFA$/);
    expect(retenues[1]).toMatch(/^Charges—bailBAIL-9/); // TCK-4058
    expect(retenues[2]).toMatch(/^Pénalitéderetard—bailBAIL-9EnattenteduversementdeTakussan.*7500FCFA$/);
    expect(retenues[3]).toMatch(/^RéservationRES-12Remboursementàtraiter.*50000FCFA$/);
    expect(total('Net')).toBe('0FCFA');
  });

  it('dit pourquoi un net négatif ne se reverse pas', async () => {
    await monterLeCalcul({ ...CALCUL, totals: { ...CALCUL.totals, fees: 250000, net: -52000 } });
    expect(screen.getByRole('alert')).toHaveTextContent('Les frais à déduire dépassent les encaissements de la période, commission déduite : le reversement ne peut pas être créé.');
    expect(screen.getByRole('button', { name: 'Créer le reversement' })).toBeDisabled();
  });

  it('ne parle ni de pièce retenue ni de net négatif quand il n’y en a pas', async () => {
    await monterLeCalcul();
    expect(screen.queryByRole('region', { name: 'Pas encore reversable, hors du calcul' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("propose à l'agence de vérifier une destination en attente, et seulement celle-là", async () => {
    api.sur('POST', '/api/payout-methods/9/verify', { data: {} });
    const user = userEvent.setup();
    await monterLeCalcul();

    await choisir(user, 'Destination', DEST_VERIFIEE);
    expect(screen.queryByRole('button', { name: 'Vérifier cette destination' })).not.toBeInTheDocument();

    await choisir(user, 'Destination', DEST_EN_ATTENTE);
    await user.click(screen.getByRole('button', { name: 'Vérifier cette destination' }));
    await api.auRepos();

    expect(api.appels('/api/payout-methods/9/verify')).toHaveLength(1);
  });
});

describe('CreatePayoutDialog — la destination par défaut vérifiée est présélectionnée (VERIF-594 N-1)', () => {
  it('présélectionne la destination par défaut vérifiée, et l’envoie sans geste', async () => {
    const user = userEvent.setup();
    await monterLeCalcul();

    expect(screen.getByRole('combobox', { name: 'Destination' })).toHaveTextContent(DEST_VERIFIEE);
    expect(await creer(user)).toMatchObject({ payout_method_id: 8 });
  });

  it('ne présélectionne pas une destination par défaut non vérifiée', async () => {
    const [wave, orange] = CALCUL.payout_methods;
    await monterLeCalcul({ ...CALCUL, payout_methods: [{ ...wave, verified: false }, { ...orange, verified: true }] });

    expect(screen.getByRole('combobox', { name: 'Destination' })).not.toHaveTextContent(/Wave|Orange Money/);
  });
});

describe('CreatePayoutDialog — le relevé du bailleur choisi, avant de reverser (TCK-1016, P50.04)', () => {
  it("n'offre le relevé qu'une fois le bailleur choisi, et le demande pour lui et le mois de la période", async () => {
    api.refuser('GET', '/api/owner-statements', 404, { message: 'Aucun relevé.' });
    const user = userEvent.setup();
    monter();
    await api.auRepos();

    expect(screen.queryByRole('button', { name: 'Voir le relevé du mois' })).not.toBeInTheDocument();

    await choisir(user, 'Bailleur', 'Awa Diop');
    await user.type(screen.getByLabelText('Début de période'), '2026-09-01');
    const bouton = screen.getByRole('button', { name: 'Voir le relevé du mois' });
    expect(bouton).toHaveAttribute('aria-expanded', 'false');
    await api.auRepos();
    expect(api.appels('/api/owner-statements')).toHaveLength(0);

    await user.click(bouton);
    await api.auRepos();

    expect(bouton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { name: 'Relevé de gérance' })).toBeInTheDocument();
    expect(Object.fromEntries(api.appels('/api/owner-statements').at(-1)!.requete)).toEqual({ period: '2026-09', landlord_id: '42' });
  });
});

describe("CreatePayoutDialog — la commission de la plateforme, portée par l'agence (TCK-2074, P178.03)", () => {
  const [especes] = CALCUL.lines.lease_payments;
  const enLigne = {
    ...especes, id: 103, reference_number: 'LP-3', lease_id: 8, lease_reference: 'BAIL-8', property_id: 2,
    amount: 150000, commission_rate: 0, commission: 0,
    settled_by_platform: true, platform_fee_rate: 5, platform_fee: 7500, agency_received: 142500, commission_below_platform_fee: true,
  };
  const calcul = (lignes: unknown[], platformFee: number) => ({
    ...CALCUL,
    requires_approval: false,
    lines: { lease_payments: lignes, booking_payments: [], service_provider_bills: [] },
    totals: { gross: 350000, commission: 20000, fees: 0, clawback: 0, net: 330000, platform_fee: platformFee },
  });

  it("montre la commission de la plateforme et ce que l'agence a reçu, et avertit sans bloquer", async () => {
    await monterLeCalcul(calcul([enLigne, especes], 7500));

    const ligne = screen.getByText('Loyer — bail BAIL-8').closest('tr');
    expect(sansEspaces(ligne?.textContent ?? '')).toContain(sansEspaces("Commission de la plateforme : 7 500 FCFA (5 %) · reçu par l'agence : 142 500 FCFA"));
    expect(screen.getByText('Loyer — bail BAIL-7').closest('tr')?.textContent).not.toContain('plateforme');
    expect(total("Commission de la plateforme, portée par l'agence")).toBe('7500FCFA');
    expect(screen.getByRole('status')).toHaveTextContent(/inférieure à celle de la plateforme/);
    expect(screen.getByRole('button', { name: 'Créer le reversement' })).toBeEnabled();
  });

  it("ne dit rien de la plateforme quand aucune pièce n'est passée par elle", async () => {
    await monterLeCalcul(calcul([especes], 0));

    expect(screen.queryByText(/plateforme/)).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  // TCK-2076, P178.04
  it('marque la pièce encaissée par la plateforme, et elle seule', async () => {
    await monterLeCalcul(calcul([enLigne, especes], 7500));

    expect(screen.getByText('Loyer — bail BAIL-8').closest('td')).toHaveTextContent('Encaissé par la plateforme');
    expect(screen.getByText('Loyer — bail BAIL-7').closest('td')).not.toHaveTextContent('Encaissé par la plateforme');
  });
});

// P293.07 (TCK-3583) — l'agence lit qui a vérifié la destination, et peut revenir sur cette vérification.
describe('CreatePayoutDialog — retirer la vérification d’une destination (P293.07)', () => {
  const VERIFIEE = { id: 8, kind: 'wave', masked_identifier: '•••• 4567', is_default: true, verified: true, verified_by: { id: 12, name: 'Moussa Fall' } };
  const retraits = () => api.appels('/api/payout-methods/8/verification').filter((a) => a.methode === 'DELETE');
  const demander = async () => {
    const user = userEvent.setup();
    await monterLeCalcul({ ...CALCUL, payout_methods: [VERIFIEE] });
    // Choisie à la main : la seule présélection tomberait d'elle-même avec la vérification.
    await choisir(user, 'Destination', DEST_VERIFIEE);
    expect(screen.getByText('Vérifiée par Moussa Fall.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retirer la vérification' }));
    expect(screen.getByRole('group', { name: 'Retirer la vérification' })).toHaveTextContent('même pour un reversement déjà approuvé');
    expect(retraits()).toHaveLength(0);
    return user;
  };

  it('la retire après confirmation, et ne garde pas la destination choisie', async () => {
    const user = await demander();
    api.sur('DELETE', '/api/payout-methods/8/verification', { data: { ...VERIFIEE, verified: false, verified_by: null } });
    api.sur('GET', '/api/payouts/preparation', { data: { ...CALCUL, payout_methods: [{ ...VERIFIEE, verified: false, verified_by: null }] } });
    await user.click(screen.getByRole('button', { name: 'Confirmer le retrait' }));
    await api.auRepos();

    expect(retraits()).toHaveLength(1);
    expect(screen.getByText(/^Vérification retirée/)).toHaveAttribute('role', 'status');
    expect(screen.getByRole('combobox', { name: 'Destination' })).toHaveTextContent('Aucune destination enregistrée');
    expect(await creer(user)).not.toHaveProperty('payout_method_id');
  });

  it('gardée, rien ne part', async () => {
    const user = await demander();
    await user.click(screen.getByRole('button', { name: 'Garder la vérification' }));
    expect(screen.queryByRole('button', { name: 'Confirmer le retrait' })).not.toBeInTheDocument();
    expect(retraits()).toHaveLength(0);
  });

  it('refusée, elle le dit et la destination reste choisie', async () => {
    const user = await demander();
    api.refuser('DELETE', '/api/payout-methods/8/verification', 403, { code: 'http.forbidden', message: 'Action non autorisée.' });
    await user.click(screen.getByRole('button', { name: 'Confirmer le retrait' }));
    await api.auRepos();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Destination' })).toHaveTextContent('vérifiée');
  });

  // P351.03 / P351.04 (ADR-0159) — ce que l'agence rend au bailleur suffit à un reversement ; ce qu'il a reçu se dit, sans compter.
  it('un crédit seul se reverse, sur sa ligne, et ce que le bailleur a reçu se dit hors du calcul', async () => {
    const user = userEvent.setup();
    const vide = { lease_payments: [], booking_payments: [], service_provider_bills: [] };
    await monterLeCalcul({
      ...CALCUL,
      lines: vide,
      totals: { ...CALCUL.totals, gross: 0, commission: 0, fees: 0, credit: 30000, net: 30000 },
      credits: [{ id: 4, part: 'booking_refund', reference_number: 'BK-9', credited_at: '2026-09-12T10:00:00Z', amount: 30000, currency: 'XOF' }],
      received_by_landlord: [
        { kind: 'lease_payment', id: 77, payment_type: 'rent', reference_number: 'BAIL-7', property_id: 1, paid_at: '2026-09-05T10:00:00Z', amount: 200000, commission_rate: 10, commission: 20000, currency: 'XOF' },
      ],
    });
    expect(screen.getByText('Acompte rendu par le bailleur — réservation BK-9')).toBeInTheDocument();
    expect(total('Rendu au bailleur')).toContain('30000');
    const recus = screen.getByRole('region', { name: 'Reçu par le bailleur, hors du calcul' });
    expect(sansEspaces(recus.textContent ?? '')).toMatch(/BAIL-7Commissiondueàl'agence:20000.*200000/);
    expect((await creer(user)).expected_net).toBe(30000);
  });
});
