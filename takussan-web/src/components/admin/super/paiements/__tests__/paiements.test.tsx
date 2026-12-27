/**
 * TCK-3042 — « Paiements » de la console : la file « à suivre » honnête et nommée (30 jours et « Tout » par défaut,
 * agence, bien et locataire, retard, total, « sans fournisseur » compté), les notifications des fournisseurs en
 * onglet, le rejeu sous geste, phrase puis second facteur, le téléphone sans rejeu, le niveau.
 *
 * Remplace `PaymentsConsole.test.tsx` (TCK-602) et en reprend, au harnais (ADR-0140), les cas de non-régression :
 * filtre fournisseur côté serveur, 20 par page, restitution sous son propre motif, journal du paiement par défaut,
 * « Non appariées » côté serveur, « Non appariée » quand traitée sans correspondance, rejeu et son issue.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { GardeDePageDeConsole } from '@/components/admin/super/briques';
import { PaymentsConsole } from '@/components/admin/super/payments';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { aSuivreDuResume, CLE_RESUME_DES_PAIEMENTS } from '@/lib/queries/super-admin-coque';
import { doublerLApi } from '@/test/api-simulee';
import { simulerLaFenetre } from '@/test/fenetre-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { PaymentMetric, PaymentSummaryResponse, PaymentSupervisionRow, WebhookLog } from '@/types/super-admin';

import { NotificationsDesFournisseurs } from '../NotificationsDesFournisseurs';

vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/payments' };
});
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
const garde = vi.hoisted(() => ({ reponse: null as unknown }));
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({ garderPageDeConsole: async () => garde.reponse }));

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.agencies.view', 'platform.users.view'] };
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.agencies.view'] };
const COMPTE = { utilisateur: { id: 1, roles: ['super_admin'] } };

/** Le jeu de la maquette : neuf loyers en retard, dont « LPY-QVISQG » sans fournisseur ; aucun échec. */
const LOYERS: [string, string, string, string | null, number, number][] = [
  ['Dakar Immo', 'Appartement Mermoz', 'Moussa Diop', 'orange_money', 3_255_000, 28],
  ['Saint-Louis Habitat', 'Villa Hydrobase', 'Bineta Faye', 'wave', 2_795_000, 18],
  ['Keur Immo Mbour', 'Villa F4 Saly Portudal', 'Awa Ndiaye', 'orange_money', 1_570_000, 18],
  ['Thiès Properties', 'Duplex Mbour 4', 'Aliou Ndiaye', 'orange_money', 1_430_000, 18],
  ['Thiès Properties', 'Maison Grand Thiès', 'Ousmane Sarr', 'wave', 1_060_000, 18],
  ['Saint-Louis Habitat', 'Maison Sor', 'Coumba Diallo', 'wave', 990_000, 18],
  ['Dakar Immo', 'Studio Point E', 'Fatou Sow', 'wave', 630_000, 12],
  ['Dakar Immo', 'Appartement Ouakam', 'Cheikh Ba', null, 630_000, 9],
  ['Keur Immo Mbour', 'Studio Mbour Centre', 'Ndeye Gueye', 'wave', 280_000, 5],
];
const AGENCES: Record<string, number> = { 'Dakar Immo': 3, 'Saint-Louis Habitat': 4, 'Keur Immo Mbour': 5, 'Thiès Properties': 6 };

const RETARDS: PaymentSupervisionRow[] = LOYERS.map(([agence, bien, locataire, fournisseur, montant, retard], i) => ({
  type: 'lease_payment',
  reason: 'late',
  id: 100 + i,
  reference_number: fournisseur === null ? 'LPY-QVISQG' : `LPY-${100 + i}`,
  status: 'pending',
  provider: fournisseur,
  amount: montant,
  currency: 'XOF',
  agency_id: AGENCES[agence],
  event_at: '2026-11-05T00:00:00+00:00',
  due_date: '2026-11-05',
  agency: { id: AGENCES[agence], name: agence },
  property: { id: 200 + i, title: bien },
  counterparty: { name: locataire },
  days_late: retard,
}));

const RESTITUTION: PaymentSupervisionRow = {
  ...RETARDS[0],
  reason: 'refund_due',
  id: 300,
  reference_number: 'LPY-REST01',
  amount: 350_000,
  agency: { id: 7, name: 'Teranga Résidences' },
  property: { id: 301, title: 'Appartement Ngor' },
  counterparty: { name: 'Aïda Mbaye' },
  days_late: 8,
};

const metrique = (count: number, montant: number): PaymentMetric => ({ count, amount: count ? { XOF: `${montant}.00` } : {}, oldest_at: null });
const RESUME: PaymentSummaryResponse = {
  data: {
    last_7_days: { wave: { failed: 0, late: 1, unmatched: 0 }, orange_money: { failed: 0, late: 0, unmatched: 0 }, lemon_squeezy: { failed: 0, late: 0, unmatched: 0 }, none: { failed: 0, late: 0, unmatched: 0 } },
    last_30_days: { wave: { failed: 0, late: 5, unmatched: 1 }, orange_money: { failed: 0, late: 3, unmatched: 0 }, lemon_squeezy: { failed: 0, late: 0, unmatched: 0 }, none: { failed: 0, late: 1, unmatched: 0 } },
    totals: {
      last_7_days: { late: metrique(1, 280_000), failed: metrique(0, 0), refund_due: metrique(0, 0), unmatched: { count: 0, latest_at: null } },
      last_30_days: { late: metrique(9, 12_640_000), failed: metrique(0, 0), refund_due: metrique(1, 350_000), unmatched: { count: 1, latest_at: '2026-11-23T09:14:00+00:00' } },
    },
  },
};

function journal(overrides: Partial<WebhookLog>): WebhookLog {
  return {
    id: 1, channel: 'payment', provider: 'wave', status: 'processed', http_status: 200, error_code: null,
    external_id: 'T_1', matched_count: 1, created_at: '2026-10-08T10:00:00Z', replayable: false, ...overrides,
  };
}
const JOURNAL = [
  journal({ id: 11, status: 'failed', http_status: 500, error_code: 'exception', replayable: true, payload: { body_bytes: 70000, body_truncated: true } }),
  journal({ id: 12, status: 'rejected', http_status: 401, error_code: 'webhook.signature_invalid', replayable: false }),
  journal({
    id: 13, status: 'processed', matched_count: 0, external_id: 'T_8F2K4QWZ', replayable: true,
    payload: { body_bytes: 412, type: 'checkout.session.completed', data: { id: 'cos-1', amount: '180000', currency: 'XOF', payment_status: 'succeeded', client_reference: 'SEJ-ALM-1123' } },
  }),
];

function page(lignes: PaymentSupervisionRow[]) {
  const total = lignes.reduce((n, l) => n + (l.amount ?? 0), 0);
  return {
    data: lignes,
    meta: { total: lignes.length, current_page: 1, last_page: 1, per_page: 20, totals: lignes.length ? [{ currency: 'XOF', amount: `${total}.00`, count: lignes.length }] : [] },
  };
}

const api = doublerLApi();
api.sur('GET', '/api/admin/payments/summary', RESUME);
api.sur('GET', '/api/admin/payments', ({ requete }) => {
  const statut = requete.get('filter[status]') ?? '';
  const lignes = [
    ...(statut.split(',').includes('late') || statut === '' ? RETARDS : []),
    ...(statut === 'refund_due' || statut === '' ? [RESTITUTION] : []),
  ];
  const fournisseur = requete.get('filter[provider]');
  return page(fournisseur ? lignes.filter((l) => (l.provider ?? 'none') === fournisseur) : lignes);
});
api.sur('GET', '/api/admin/webhook-logs', ({ requete }) => ({
  data: requete.get('filter[unmatched]') === '1' ? [JOURNAL[2]] : JOURNAL,
  meta: { total: 3, current_page: 1, last_page: 1, per_page: 20 },
}));

function monter(url = '', gestes: PlatformAbilities = SUPER) {
  return rendre(<PaymentsConsole />, { compte: COMPTE, gestes, url });
}

const auTelephone = () => onTestFinished(simulerLaFenetre(390));

const lectures = () => api.appels().filter((a) => a.methode === 'GET' && a.chemin === '/api/admin/payments');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Paiements — la file « à suivre »', () => {
  it('s’ouvre sur « Tout », 30 jours : 9 lignes, « En retard 9 », le total, et pas « Rien à suivre » (AC1)', async () => {
    monter();
    const table = await screen.findByTestId('paiements-table');
    expect(within(table).getAllByRole('row').filter((r) => r.dataset.testid?.startsWith('paiement-'))).toHaveLength(9);
    // « Tout » = en retard + en échec, sur la fenêtre du résumé, trié par retard : sans clic.
    const lecture = lectures().at(-1)!;
    expect(lecture.requete.get('filter[status]')).toBe('failed,late');
    expect(lecture.requete.get('filter[days]')).toBe('30');
    expect(lecture.requete.get('sort')).toBe('-days_late');
    expect(lecture.requete.get('per_page')).toBe('20');

    const retard = await screen.findByTestId('chiffre-late');
    expect(retard).toHaveTextContent('En retard');
    expect(retard).toHaveTextContent('9');
    expect(retard).toHaveTextContent('12 640 000 F');
    expect(retard).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('paiements-total')).toHaveTextContent('12 640 000 F');
    expect(screen.getByText('Total des 9 lignes')).toBeInTheDocument();
    expect(screen.queryByText(/Rien à suivre|Rien en retard/)).not.toBeInTheDocument();
  });

  it('nomme chaque ligne et la lie à la fiche de l’agence ; « LPY-QVISQG » dit « Sans fournisseur » (AC2, AC3)', async () => {
    monter();
    const mermoz = await screen.findByTestId('paiement-lease_payment-100');
    expect(mermoz).toHaveTextContent('Dakar Immo');
    expect(mermoz).toHaveTextContent('Appartement Mermoz · Moussa Diop');
    expect(mermoz).toHaveTextContent('28 j');
    expect(mermoz).toHaveTextContent('3 255 000 F');
    expect(within(mermoz).getByRole('link', { name: 'Dakar Immo' })).toHaveAttribute('href', '/super-admin/agencies/3');

    const sans = screen.getByTestId('paiement-lease_payment-107');
    expect(within(sans).getByText('Sans fournisseur')).toHaveClass('italic');
    // Compté dans « En retard » : 9, pas 8.
    expect(screen.getByTestId('chiffre-late')).toHaveTextContent('9');

    const table = screen.getByTestId('paiements-table');
    const cellules = within(table).getAllByRole('cell').map((c) => c.textContent?.trim());
    expect(cellules).not.toContain('late');
    expect(cellules).not.toContain('failed');
    expect(cellules).not.toContain('pending');
    expect(table.textContent).not.toMatch(/Agence #/);
  });

  it('« En échec » sans résultat dit ce qui a été cherché, jamais « ni en retard » ; un second clic revient à « Tout » (AC4)', async () => {
    const user = userEvent.setup();
    monter();
    await screen.findByTestId('paiements-table');
    await user.click(screen.getByTestId('chiffre-failed'));
    expect(await screen.findByText('Aucun paiement en échec sur les 30 derniers jours')).toBeInTheDocument();
    expect(screen.queryByText(/ni en retard/)).not.toBeInTheDocument();
    expect(navigationDeTest.requete()).toBe('motif=failed');
    expect(lectures().at(-1)!.requete.get('filter[status]')).toBe('failed');

    await user.click(screen.getByTestId('chiffre-failed'));
    await screen.findByTestId('paiements-table');
    expect(navigationDeTest.requete()).toBe('');
  });

  it('« Rien à suivre » sous « Tout » seulement, et il nomme la fenêtre', async () => {
    api.sur('GET', '/api/admin/payments', page([]));
    monter('jours=7');
    expect(await screen.findByText('Rien en retard ni en échec sur les 7 derniers jours.')).toBeInTheDocument();
    expect(lectures().at(-1)!.requete.get('filter[days]')).toBe('7');
  });

  it('les restitutions échues sous leur propre chiffre, comptées à part du total à suivre (P198.05)', async () => {
    const user = userEvent.setup();
    monter();
    await screen.findByTestId('paiements-table');
    expect(screen.getByTestId('chiffre-refund_due')).toHaveTextContent('350 000 F');
    expect(screen.queryByTestId('paiement-lease_payment-300')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('chiffre-refund_due'));
    const ligne = await screen.findByTestId('paiement-lease_payment-300');
    expect(ligne).toHaveTextContent('Caution');
    expect(ligne).toHaveTextContent('Teranga Résidences');
    expect(screen.getByText(/1 caution à rendre, comptée à part du total à suivre/)).toBeInTheDocument();
  });

  it('les trop-payés encaissés par Takussan : un chiffre quand il y en a, et « Doublon remboursé » qui les constate (P352.01)', async () => {
    const user = userEvent.setup();
    const { unmount } = monter();
    await screen.findByTestId('paiements-table');
    expect(screen.queryByTestId('chiffre-duplicate_refund')).not.toBeInTheDocument();
    unmount();

    const totaux = RESUME.data.totals!;
    api.sur('GET', '/api/admin/payments/summary', {
      data: { ...RESUME.data, totals: { last_7_days: totaux.last_7_days, last_30_days: { ...totaux.last_30_days, duplicate_refund: metrique(1, 100_000) } } },
    });
    const tropPaye: PaymentSupervisionRow = { ...RETARDS[0], type: 'invoice', reason: 'duplicate_refund', id: 400, reference_number: 'FA-352', amount: 100_000, due_date: null, days_late: null };
    api.sur('GET', '/api/admin/payments', ({ requete }) => page(requete.get('filter[status]') === 'duplicate_refund' ? [tropPaye] : RETARDS));
    api.sur('POST', '/api/admin/payments/duplicate-refunded', { data: { duplicate_refund_pending: false } });
    monter('motif=duplicate_refund');

    const ligne = await screen.findByTestId('paiement-invoice-400');
    expect(ligne).toHaveTextContent('Facture');
    expect(ligne).toHaveTextContent('100 000 F');
    expect(await screen.findByTestId('chiffre-duplicate_refund')).toHaveTextContent('Trop-payés à rembourser');
    await user.click(within(ligne).getByRole('button', { name: 'Doublon remboursé' }));
    const dialogue = await screen.findByRole('dialog');
    expect(dialogue).toHaveTextContent(/100\s000\sF payés en trop par Moussa Diop pour FA-352/);
    await user.click(within(dialogue).getByRole('button', { name: 'Doublon remboursé' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const envois = api.appels('/api/admin/payments/duplicate-refunded');
    expect(envois).toHaveLength(1);
    expect(envois[0].corps).toEqual({ payable_type: 'invoice', payable_id: 400 });
  });

  it('le fournisseur est une liste libellée, filtrée côté serveur ; une valeur inconnue de l’URL retombe sur « Tous »', async () => {
    monter('fournisseur=none&motif=bidon');
    await screen.findByTestId('paiements-table');
    expect(lectures().at(-1)!.requete.get('filter[provider]')).toBe('none');
    expect(lectures().at(-1)!.requete.get('filter[status]')).toBe('failed,late');
    expect(screen.getByTestId('paiements-fournisseur')).toHaveTextContent('Fournisseur :');
  });

  it('l’onglet « À suivre » et la pastille de la colonne lisent la MÊME entrée du résumé (un appel)', async () => {
    const { client } = monter();
    await waitFor(() => expect(screen.getByTestId('paiements-compte-a-suivre')).toHaveTextContent('9'));
    expect(screen.getByTestId('paiements-compte-notifications')).toHaveTextContent('1');
    expect(aSuivreDuResume(client.getQueryData(CLE_RESUME_DES_PAIEMENTS))).toBe(9);
    expect(api.appels('/api/admin/payments/summary')).toHaveLength(1);
  });
});

describe('Paiements — les notifications des fournisseurs', () => {
  it('lit le canal paiement par défaut, et « Non appariées » côté serveur', async () => {
    const user = userEvent.setup();
    monter('onglet=notifications');
    await screen.findByTestId('webhook-log-11');
    expect(api.appels('/api/admin/webhook-logs').at(-1)!.requete.get('filter[channel]')).toBe('payment');
    expect(within(screen.getByTestId('webhook-log-13')).getByText('Non appariée')).toBeInTheDocument();
    expect(within(screen.getByTestId('webhook-log-12')).queryByRole('button', { name: /Rejouer/ })).toBeNull();

    await user.click(screen.getByRole('button', { name: /Non appariées/ }));
    await waitFor(() => expect(api.appels('/api/admin/webhook-logs').at(-1)!.requete.get('filter[unmatched]')).toBe('1'));
  });

  it('TCK-3320 — une notification refusée par un arrêt complet se dit telle, et se rejoue ; une vraie panne reste une erreur', async () => {
    api.sur('GET', '/api/admin/webhook-logs', {
      data: [JOURNAL[0]!, journal({ id: 14, status: 'failed', http_status: 503, error_code: 'maintenance.in_progress', matched_count: null, replayable: true })],
      meta: { total: 2, per_page: 20, current_page: 1, last_page: 1 },
    });
    monter('onglet=notifications');
    const refusee = await screen.findByTestId('webhook-log-14');
    expect(refusee).toHaveTextContent('Refusée pendant une maintenance, à rejouer');
    expect(within(refusee).getByRole('button', { name: /Rejouer/ })).toBeInTheDocument();
    expect(screen.getByTestId('webhook-log-11')).toHaveTextContent('Erreur au traitement');
  });

  it('« Rejouer » exige la phrase, puis rejoue (second facteur par la garde) et dit l’issue (AC6)', async () => {
    api.sur('POST', '/api/admin/webhook-logs/13/replay', { data: journal({ id: 13, status: 'processed', matched_count: 1 }) });
    const user = userEvent.setup();
    monter('onglet=notifications');
    await user.click(within(await screen.findByTestId('webhook-log-13')).getByRole('button', { name: /Rejouer/ }));
    const dialogue = await screen.findByRole('dialog');
    expect(dialogue).toHaveTextContent('Un paiement déjà réglé ne l’est pas deux fois.');
    const confirmer = within(dialogue).getByRole('button', { name: 'Rejouer la notification' });
    expect(confirmer).toBeDisabled();
    await user.type(within(dialogue).getByRole('textbox'), 'REJOUER');
    await user.click(confirmer);
    expect((await screen.findByTestId('webhook-replay-outcome')).textContent).toBe('Webhook rejoué : Traité.');
    expect(api.appels('/api/admin/webhook-logs/13/replay')).toHaveLength(1);
  });

  it('le dialogue de rejeu dit ce que le fournisseur a annoncé — montant, référence marchande, sans correspondance — lu dans la vue expurgée (fidélité TCK-3042, a-4)', async () => {
    const user = userEvent.setup();
    monter('onglet=notifications');
    await user.click(within(await screen.findByTestId('webhook-log-13')).getByRole('button', { name: /Rejouer/ }));
    const annonce = within(await screen.findByRole('dialog')).getByTestId('annonce-du-fournisseur');
    expect(annonce).toHaveTextContent('Ce que Wave a annoncé');
    expect(annonce.textContent).toMatch(/Paiement reçu de 180\s000\sF\sCFA · référence marchande « SEJ-ALM-1123 » · aucun paiement ne lui correspondait à la réception/u);
    expect(api.appels('/api/admin/webhook-logs').at(-1)!.requete.get('fields[integration_webhook_logs]')).toContain('payload');
  });

  it('une notification dont le corps a été tronqué n\'annonce rien : pas de bloc vide', async () => {
    const user = userEvent.setup();
    monter('onglet=notifications');
    await user.click(within(await screen.findByTestId('webhook-log-11')).getByRole('button', { name: /Rejouer/ }));
    expect(within(await screen.findByRole('dialog')).queryByTestId('annonce-du-fournisseur')).toBeNull();
  });

  it('sans le geste `super_admin`, aucun bouton « Rejouer » (garde du geste)', async () => {
    rendre(<NotificationsDesFournisseurs nonAppariees={1} />, { compte: COMPTE, gestes: SUPPORT });
    await screen.findByTestId('webhook-log-13');
    expect(screen.queryByRole('button', { name: /Rejouer/ })).not.toBeInTheDocument();
  });

  it('au téléphone : la file seule, ni onglets, ni notifications, ni rejeu — même par l’URL (AC6)', async () => {
    auTelephone();
    monter('onglet=notifications');
    expect(await screen.findByTestId('paiements-telephone')).toHaveTextContent('Dakar Immo');
    expect(screen.queryByTestId('paiements-onglets')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rejouer/ })).not.toBeInTheDocument();
    await api.auRepos();
    expect(api.appels('/api/admin/webhook-logs')).toHaveLength(0);
    expect(screen.getByText('9 à suivre')).toBeInTheDocument();
    expect(screen.getByTestId('paiements-telephone')).toHaveTextContent('Loyer · en retard de 28 j · Orange Money');
  });
});

describe('P338.02 (TCK-3928) — la file se lit à toute police : ses lignes sont en cartes sous `md`, en table dès `md`', () => {
  // La table est `hidden md:block` : sous 48 rem, seules les cartes se voient.
  it.each([
    [700, 16],
    [800, 20],
    [1000, 24],
    [1151, 24],
  ])('%i px, police %i : les cartes, la fenêtre et l’heure du téléphone', async (largeur, police) => {
    onTestFinished(simulerLaFenetre(largeur, { police }));
    monter();
    const cartes = await screen.findByTestId('paiements-telephone');
    expect(within(cartes).getAllByRole('listitem')).toHaveLength(9);
    expect(await screen.findByText(/^30 derniers jours · à jour à/)).toBeInTheDocument();
  });

  it.each([
    [768, 16],
    [1152, 24],
  ])('%i px, police %i : la table seule', async (largeur, police) => {
    onTestFinished(simulerLaFenetre(largeur, { police }));
    monter();
    await screen.findByTestId('paiements-table');
    expect(screen.queryByTestId('paiements-telephone')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Période' })).toBeInTheDocument();
  });
});

describe('Paiements — le niveau (AC5)', () => {
  it.each([
    ['support', SUPPORT],
    ['viewer', VIEWER],
  ])('%s : « Réservé », ni filtre ni requête vers `admin/payments*` ou `webhook-logs`', async (_, gestes) => {
    rendre(
      <GardeDePageDeConsole>
        <PaymentsConsole />
      </GardeDePageDeConsole>,
      { compte: COMPTE, gestes },
    );
    expect(screen.getByText('Cette page est réservée aux super-administrateurs.')).toBeInTheDocument();
    expect(screen.queryByTestId('paiements-chiffres')).not.toBeInTheDocument();
    await api.auRepos();
    expect(api.appels().filter((a) => a.chemin.startsWith('/api/admin/payments') || a.chemin.startsWith('/api/admin/webhook-logs'))).toHaveLength(0);
  });

  it('page serveur : la garde passe AVANT toute lecture, et le titre est « Paiements · Console Takussan »', async () => {
    const pageServeur = await import('@/app/(super-admin)/super-admin/payments/page');
    garde.reponse = <p>Réservé</p>;
    expect(((await pageServeur.default()) as { type: unknown }).type).toBe('p');
    garde.reponse = null;
    expect(((await pageServeur.default()) as { type: unknown }).type).toBe(PaymentsConsole);
    expect((await pageServeur.generateMetadata()).title).toBe('Paiements · Console Takussan');
  });
});
