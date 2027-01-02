/**
 * TCK-3049 — « Crédits » de la console (audit 10, chantier G, décision 3a) : la liste chiffrée et triable côté serveur,
 * le portefeuille à deux colonnes (lots actifs, historique replié, journal avec le solde après), l'ajustement qui montre
 * le solde après et refuse un débit négatif AVANT l'envoi, le téléphone en lecture, le niveau.
 *
 * Remplace, au harnais (ADR-0140), `boost/admin/__tests__/AdminCreditWalletDetail.test.tsx` (motif obligatoire, envoi
 * du montant et du motif, « Ajustement enregistré. ») et la ligne `AdminCreditWalletDetail` d'`ErreurDeLecture.vues`.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { GardeDePageDeConsole } from '@/components/admin/super/briques';
import { GardeDoubleFacteur } from '@/components/auth/GardeDoubleFacteur';
import { ApiError } from '@/lib/api';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import type { LotDeLaConsole, MouvementDeLaConsole, PortefeuilleDeCredits, TotauxDesCredits } from '@/lib/queries/super-admin-credits';
import { doublerLApi } from '@/test/api-simulee';
import { simulerLaFenetre } from '@/test/fenetre-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';

import { Credits } from '../Credits';
import { lireLeMontant } from '../AjusterLeSolde';
import { Portefeuille } from '../Portefeuille';
import { partirDuJour } from '@/test/jour-de-depart';

partirDuJour();

const chemin = vi.hoisted(() => ({ valeur: '/super-admin/credits' }));
vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => chemin.valeur };
});
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/app/actions/security', () => ({ twoFactorEnableAction: vi.fn(), twoFactorConfirmAction: vi.fn() }));
const garde = vi.hoisted(() => ({ reponse: null as unknown }));
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({ garderPageDeConsole: async () => garde.reponse }));

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.agencies.view', 'platform.users.view'] };
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.agencies.view'] };

const portefeuille = (id: number, name: string, balance: number, surcharge: Partial<PortefeuilleDeCredits> = {}): PortefeuilleDeCredits => ({
  id,
  name,
  status: 'active',
  balance,
  next_expiry_at: '2026-12-29T00:00:00+00:00',
  last_movement: { at: '2026-11-19T00:00:00+00:00', kind: 'expire', credits: -120 },
  ...surcharge,
});

const LISTE = [portefeuille(4, 'Dakar Immo', 50), portefeuille(5, 'Thiès Properties', 39, { last_movement: { at: '2026-11-14T15:32:00+00:00', kind: 'spend', credits: -40 } })];
const TOTAUX: TotauxDesCredits = { in_circulation: 89, agencies_with_balance: 2, next_expiry: { date: '2026-12-29', credits: 89 } };
const listeDe = (lignes: readonly PortefeuilleDeCredits[], totals: TotauxDesCredits = TOTAUX) => ({
  data: lignes,
  meta: { current_page: 1, last_page: 1, per_page: 25, total: lignes.length, totals },
});

const lot = (id: number, surcharge: Partial<LotDeLaConsole>): LotDeLaConsole => ({
  id,
  origin: 'admin_grant',
  initial_amount: 60,
  remaining_amount: 50,
  expires_at: '2026-12-29T00:00:00+00:00',
  reason: 'Lancement',
  created_at: '2026-11-01T00:00:00+00:00',
  state: 'active',
  expired_credits: 0,
  ...surcharge,
});
const LOTS = [
  lot(1, {}),
  lot(2, { origin: 'welcome', reason: 'Inscription', remaining_amount: 0, state: 'expired', expired_credits: 12, expires_at: '2026-11-19T00:00:00+00:00' }),
  lot(3, { reason: 'Geste commercial', remaining_amount: 0, state: 'consumed', expires_at: '2026-10-27T00:00:00+00:00' }),
];
const mouvement = (id: number, surcharge: Partial<MouvementDeLaConsole>): MouvementDeLaConsole => ({
  id,
  type: 'spend',
  amount: -10,
  credit_lot_id: 1,
  property_boost_id: null,
  actor_id: null,
  reason: null,
  created_at: '2026-11-14T15:32:00+00:00',
  boost: null,
  agency_spotlight_id: null,
  spotlight: null,
  balance_after: 170,
  actor: null,
  lot: { id: 1, origin: 'admin_grant' },
  ...surcharge,
});
const MOUVEMENTS = [
  mouvement(9, { type: 'expire', amount: -12, created_at: '2026-11-19T00:00:00+00:00', balance_after: 50, lot: { id: 2, origin: 'welcome' } }),
  mouvement(8, { boost: { id: 3, kind: 'featured', variant: null, property: { id: 7, title: 'Villa Almadies' } }, amount: -35, balance_after: 62 }),
  mouvement(7, { type: 'grant', amount: 20, reason: 'Vedette annulée', actor: { id: 1, name: 'Mariama Diallo' }, balance_after: 97 }),
];
const detailDe = (balance = 50) => ({
  data: { agency: { id: 4, name: 'Dakar Immo', status: 'active' }, balance, lots: LOTS },
  movements: MOUVEMENTS,
  meta: { current_page: 1, last_page: 1, per_page: 25, total: MOUVEMENTS.length },
});

const api = doublerLApi();
api.sur('GET', '/api/admin/credit-wallets', listeDe(LISTE));
api.sur('GET', '/api/admin/credit-wallets/4', detailDe());

function monterLaListe(url = '', gestes: PlatformAbilities = SUPER) {
  chemin.valeur = '/super-admin/credits';
  navigationDeTest.reinitialiser(url);
  return rendre(<Credits />, { compte: { utilisateur: { id: 1, roles: ['super_admin'] } }, gestes, url });
}

function monterLePortefeuille(gestes: PlatformAbilities = SUPER) {
  chemin.valeur = '/super-admin/credits/4';
  return rendre(
    <GardeDoubleFacteur>
      <Portefeuille agencyId={4} />
    </GardeDoubleFacteur>,
    { compte: { utilisateur: { id: 1, roles: ['super_admin'] } }, gestes },
  );
}

const auTelephone = () => onTestFinished(simulerLaFenetre(390));

const lectures = (c: string) => api.appels().filter((a) => a.methode === 'GET' && a.chemin === c);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Crédits — la liste', () => {
  it('AC4 — trois chiffres lus sur `meta.totals`, table Agence · Solde · Prochaine expiration · Dernier mouvement ; triée par solde décroissant d’emblée', async () => {
    monterLaListe();
    const table = await screen.findByTestId('credits-table');
    expect(screen.getByTestId('credits-en-circulation')).toHaveTextContent('En circulation89 crédits');
    expect(screen.getByTestId('credits-en-circulation')).toHaveTextContent('chez 2 agences');
    expect(screen.getByTestId('credits-prochaine-expiration')).toHaveTextContent('Expirent le 29 déc.89 crédits');
    expect(screen.getByTestId('credits-agences-avec-solde')).toHaveTextContent('Agences avec un solde2');
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Agence', 'Solde', 'Prochaine expiration', 'Dernier mouvement', 'Ouvrir le portefeuille']);
    expect(screen.getByTestId('portefeuille-4')).toHaveTextContent('Dakar Immo50 crédits29 déc.19 nov. · Expiration · −120');
    expect(screen.getByTestId('portefeuille-5')).toHaveTextContent('14 nov. · Mise en avant · −40');
    expect(lectures('/api/admin/credit-wallets')[0].requete.get('sort')).toBe('-balance');
    expect(screen.getByRole('link', { name: 'Dakar Immo' })).toHaveAttribute('href', '/super-admin/credits/4');
    expect(screen.getByTestId('credits-lien-mise-en-avant')).toHaveAttribute('href', '/super-admin/boosts');
  });

  it('AC4 — un tri part au serveur (`sort=`), jamais un tri local de la page', async () => {
    const user = userEvent.setup();
    monterLaListe();
    await screen.findByTestId('credits-table');
    await user.click(screen.getByRole('button', { name: 'Trier par prochaine expiration' }));
    await waitFor(() => expect(lectures('/api/admin/credit-wallets').at(-1)!.requete.get('sort')).toBe('next_expiry'));
    expect(navigationDeTest.requete()).toBe('tri=next_expiry');
    await user.click(screen.getByRole('button', { name: 'Trier par solde, du plus grand au plus petit' }));
    await waitFor(() => expect(lectures('/api/admin/credit-wallets').at(-1)!.requete.get('sort')).toBe('-balance'));
    // L'ordre affiché est celui que l'API rend.
    expect(screen.getAllByRole('link', { name: /Dakar Immo|Thiès Properties/ }).map((l) => l.textContent)).toEqual(['Dakar Immo', 'Thiès Properties']);
  });

  it('la recherche est libellée, part par le bouton, dans `search=`, page remise à 1', async () => {
    const user = userEvent.setup();
    monterLaListe('page=2');
    await screen.findByTestId('credits-table');
    await user.type(screen.getByLabelText('Rechercher une agence'), 'dakar');
    expect(lectures('/api/admin/credit-wallets').every((a) => !a.requete.has('search'))).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Rechercher' }));
    await waitFor(() => expect(lectures('/api/admin/credit-wallets').at(-1)!.requete.get('search')).toBe('dakar'));
    expect(lectures('/api/admin/credit-wallets').at(-1)!.requete.get('page')).toBe('1');
  });

  it('aucune agence : « Aucune agence n’a encore de crédits. » et ce qui en donne', async () => {
    api.sur('GET', '/api/admin/credit-wallets', listeDe([], { in_circulation: 0, agencies_with_balance: 0, next_expiry: null }));
    monterLaListe();
    expect(await screen.findByTestId('credits-vide')).toHaveTextContent('Aucune agence n’a encore de crédits.');
    expect(screen.getByTestId('credits-prochaine-expiration')).toHaveTextContent('Aucun crédit n’expire');
  });

  it('une panne : « momentanément indisponible », jamais « Aucune agence »', async () => {
    api.refuser('GET', '/api/admin/credit-wallets', 500, { message: 'Server Error' });
    monterLaListe();
    expect(await screen.findByText(/[Mm]omentanément indisponible/)).toBeInTheDocument();
    expect(screen.queryByText(/Aucune agence/)).not.toBeInTheDocument();
  });

  it('AC5 — « Agence » partout, jamais « espace »', async () => {
    const { container } = monterLaListe();
    await screen.findByTestId('credits-table');
    expect(container.textContent).not.toMatch(/espace/i);
  });

  it('au téléphone : deux chiffres, des lignes, la note — aucune table', async () => {
    auTelephone();
    monterLaListe();
    const liste = await screen.findByTestId('credits-telephone');
    expect(liste).toHaveTextContent('Dakar Immo');
    expect(liste).toHaveTextContent('50 crédits');
    expect(screen.queryByTestId('credits-table')).not.toBeInTheDocument();
    expect(screen.queryByTestId('credits-agences-avec-solde')).not.toBeInTheDocument();
    expect(screen.getByTestId('credits-note-telephone')).toHaveTextContent('Les ajustements se font depuis un ordinateur.');
  });
});

describe('Crédits — le portefeuille', () => {
  it('fil « Crédits › Dakar Immo », solde, fiche de l’agence, sa mise en avant ; `<title>` nommé', async () => {
    monterLePortefeuille();
    await screen.findByTestId('portefeuille');
    // ADR-0142 (amendement du 2026-12-03) — le fil de la console : chevron (une icône, sans texte) au lieu de « › ».
    const fil = screen.getByRole('navigation', { name: "Fil d'Ariane" });
    expect(fil).toHaveTextContent('CréditsDakar Immo');
    expect(fil.querySelector('svg.lucide-chevron-right')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Crédits' })).toHaveAttribute('href', '/super-admin/credits');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Dakar Immo');
    expect(screen.getByTestId('portefeuille-solde')).toHaveTextContent('Solde : 50 crédits · expirent le 29 déc. · Fiche de l’agence ›');
    expect(screen.getByRole('link', { name: 'Fiche de l’agence ›' })).toHaveAttribute('href', '/super-admin/agencies/4');
    expect(screen.getByTestId('portefeuille-mise-en-avant')).toHaveAttribute('href', '/super-admin/boosts?recherche=Dakar%20Immo');
    expect(screen.queryByRole('link', { name: 'Tous les portefeuilles' })).not.toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Dakar Immo · Crédits · Console Takussan'));
  });

  // TCK-3049 — remplace la ligne `AdminCreditWalletDetail` d'`ErreurDeLecture.vues.tck-2814`.
  it.each([
    [403, 'auth.super_admin_required', /réservée aux super-administrateurs/, false],
    [404, 'not_found', /n’existe pas, ou plus/, false],
    [500, 'server_error', /[Mm]omentanément indisponible/, true],
  ] as const)('une lecture refusée en %i : son état, « Réessayer » seulement sur une panne', async (statut, code, texte, reessayer) => {
    api.refuser('GET', '/api/admin/credit-wallets/4', statut, { code, message: 'Message brut de l’API' });
    monterLePortefeuille();
    expect((await screen.findAllByText(texte)).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('portefeuille')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Réessayer/ }) !== null).toBe(reessayer);
    expect(screen.queryByText('Message brut de l’API')).not.toBeInTheDocument();
  });

  it('AC3 — les lots actifs seuls à l’ouverture ; l’historique déplié dit « Expiré · 12 crédits perdus » et « Consommé »', async () => {
    const user = userEvent.setup();
    monterLePortefeuille();
    const actifs = await screen.findByTestId('lots-actifs');
    expect(within(actifs).getAllByRole('row')).toHaveLength(2);
    expect(screen.getByTestId('lot-1')).toHaveTextContent('Crédits offerts par TakussanLancement50 / 60Actif29 déc.');
    expect(screen.queryByTestId('lot-2')).not.toBeInTheDocument();
    const bascule = screen.getByRole('button', { name: /Historique des lots/ });
    expect(bascule).toHaveAttribute('aria-expanded', 'false');
    expect(bascule).toHaveTextContent('Historique des lots· 1 consommé, 1 expiré12 crédits perdus le 19 nov.');
    await user.click(bascule);
    expect(screen.getByTestId('lot-2')).toHaveTextContent('0 / 60Expiré · 12 crédits perdus');
    expect(screen.getByTestId('lot-3')).toHaveTextContent('0 / 60Consommé');
    expect(screen.getByTestId('lot-3')).not.toHaveTextContent('perdu');
  });

  it('le journal : Date · Opération · Détail · Crédits · Solde (le solde après, lu sur l’API)', async () => {
    monterLePortefeuille();
    const journal = await screen.findByTestId('journal');
    expect(within(journal).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Date', 'Opération', 'Détail', 'Crédits', 'Solde']);
    expect(screen.getByTestId('mouvement-9')).toHaveTextContent('19 nov. 00:00ExpirationLot « Offre de bienvenue »−1250');
    expect(screen.getByTestId('mouvement-8')).toHaveTextContent('Mise en avantVedette · Villa Almadies−3562');
    expect(screen.getByTestId('mouvement-7')).toHaveTextContent('Vedette annulée · Mariama Diallo+2097');
  });

  it('AC2 — solde 50, « -200 » : « Solde après » à -150 signalé, bouton inactif, aucun `POST`', async () => {
    const user = userEvent.setup();
    monterLePortefeuille();
    const panneau = await screen.findByTestId('ajuster-le-solde');
    await user.type(within(panneau).getByLabelText('Montant en crédits'), '-200');
    await user.type(within(panneau).getByLabelText('Motif (obligatoire)'), 'Crédits offerts en double');
    expect(screen.getByTestId('solde-apres')).toHaveTextContent('Solde après50-150 crédits');
    expect(screen.getByTestId('ajustement-negatif')).toHaveTextContent('Le solde ne peut pas devenir négatif : 50 crédits au plus.');
    const bouton = screen.getByTestId('ajustement-envoyer');
    expect(bouton).toBeDisabled();
    await user.click(bouton);
    await user.keyboard('{Enter}');
    await api.auRepos();
    expect(api.appels().filter((a) => a.methode === 'POST')).toHaveLength(0);
    expect(screen.queryByTestId('recapitulatif-du-geste')).not.toBeInTheDocument();
  });

  it('AC2 — « +20 » : « Solde après » 70 crédits, un bouton qui nomme Dakar Immo ; sans motif, rien ne part', async () => {
    api.sur('POST', '/api/admin/credit-wallets/4/adjustments', { data: { balance: 70, lot: null } });
    const user = userEvent.setup();
    monterLePortefeuille();
    const panneau = await screen.findByTestId('ajuster-le-solde');
    await user.type(within(panneau).getByLabelText('Montant en crédits'), '+20');
    expect(screen.getByTestId('solde-apres')).toHaveTextContent('Solde après5070 crédits');
    const bouton = screen.getByRole('button', { name: 'Créditer 20 crédits à Dakar Immo' });
    expect(bouton).toBeDisabled();
    await user.type(within(panneau).getByLabelText('Motif (obligatoire)'), 'Vedette annulée à tort');
    await user.click(bouton);
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(recap).toHaveTextContent('Le solde de Dakar Immo passe de 50 crédits à 70 crédits.');
    expect(api.appels().filter((a) => a.methode === 'POST')).toHaveLength(0);
    await user.click(within(recap).getByRole('button', { name: 'Créditer 20 crédits' }));
    await waitFor(() => expect(api.appels('/api/admin/credit-wallets/4/adjustments')).toHaveLength(1));
    expect(api.appels('/api/admin/credit-wallets/4/adjustments')[0].corps).toEqual({ amount: 20, reason: 'Vedette annulée à tort' });
    expect(await screen.findByTestId('ajustement-reussi')).toHaveTextContent('Ajustement enregistré. 20 crédits ajoutés · solde 70');
  });

  it('un refus `credits.insufficient` de l’API dit le même message, avec le solde du refus — jamais le `message` brut', async () => {
    api.refuser('POST', '/api/admin/credit-wallets/4/adjustments', 422, {
      code: 'credits.insufficient',
      message: 'Insufficient credits raw',
      params: { missing: 20, balance: 30 },
    });
    const user = userEvent.setup();
    monterLePortefeuille();
    const panneau = await screen.findByTestId('ajuster-le-solde');
    await user.type(within(panneau).getByLabelText('Montant en crédits'), '−50');
    await user.type(within(panneau).getByLabelText('Motif (obligatoire)'), 'Double prélèvement');
    await user.click(screen.getByRole('button', { name: 'Débiter 50 crédits de Dakar Immo' }));
    await user.click(within(await screen.findByTestId('recapitulatif-du-geste')).getByRole('button', { name: 'Débiter 50 crédits' }));
    expect(await screen.findByTestId('ajustement-negatif')).toHaveTextContent('Le solde ne peut pas devenir négatif : 30 crédits au plus.');
    expect(screen.queryByText(/Insufficient credits raw/)).not.toBeInTheDocument();
    expect(screen.getByTestId('ajustement-envoyer')).toBeDisabled();
  });

  it('le second facteur : un 403 step-up ouvre la boîte de code, puis l’ajustement est rejoué', async () => {
    let n = 0;
    api
      .sur('POST', '/api/admin/credit-wallets/4/adjustments', () => {
        n += 1;
        if (n === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
        return { data: { balance: 70, lot: null } };
      })
      .sur('POST', '/api/auth/two-factor/step-up', { data: { valid_until: '2026-12-03T10:10:00Z' } });
    const user = userEvent.setup();
    monterLePortefeuille();
    const panneau = await screen.findByTestId('ajuster-le-solde');
    await user.type(within(panneau).getByLabelText('Montant en crédits'), '20');
    await user.type(within(panneau).getByLabelText('Motif (obligatoire)'), 'Geste commercial');
    await user.click(screen.getByTestId('ajustement-envoyer'));
    await user.click(within(await screen.findByTestId('recapitulatif-du-geste')).getByRole('button', { name: 'Créditer 20 crédits' }));
    await waitFor(() => expect(screen.getAllByLabelText(/code/i).filter((c) => !panneau.contains(c))).toHaveLength(1));
    await user.type(screen.getAllByLabelText(/code/i).find((c) => !panneau.contains(c))!, '123456');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(n).toBe(2));
  });

  it('AC5 — aucune désignation « espace » dans le DOM', async () => {
    const { container } = monterLePortefeuille();
    await screen.findByTestId('portefeuille');
    expect(container.textContent).not.toMatch(/espace/i);
  });

  it('P338.03 (TCK-3932) — sous `xl`, le panneau passe sous les tables ; aucune table sous 36 rem', async () => {
    const user = userEvent.setup();
    monterLePortefeuille();
    // jsdom ne mesure pas une colonne : le relevé au navigateur est dans le ticket, ce test tient les classes qui le portent.
    const disposition = await screen.findByTestId('portefeuille');
    expect(disposition).toHaveClass('xl:flex');
    expect(disposition).not.toHaveClass('flex');
    const panneau = screen.getByTestId('ajuster-le-solde');
    expect(panneau).toHaveClass('xl:w-[20rem]');
    expect(panneau).not.toHaveClass('w-[20rem]');
    await user.click(screen.getByRole('button', { name: /Historique des lots/ }));
    for (const table of ['lots-actifs', 'historique-des-lots-table', 'journal']) {
      expect(screen.getByTestId(table)).toHaveClass('[&_table]:min-w-[36rem]');
    }
  });

  it('AC6 — au téléphone : ni panneau d’ajustement, ni historique ; les lots actifs en lignes, rien de coupé', async () => {
    auTelephone();
    monterLePortefeuille();
    const lots = await screen.findByTestId('lots-actifs-telephone');
    expect(lots).toHaveTextContent('Crédits offerts par TakussanLancement · 29 déc.50 / 60');
    expect(screen.queryByTestId('ajuster-le-solde')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByTestId('lots-actifs')).not.toBeInTheDocument();
    expect(screen.queryByTestId('historique-des-lots')).not.toBeInTheDocument();
    expect(screen.getByTestId('journal-telephone')).toHaveTextContent('Expiration');
    expect(screen.getByTestId('portefeuille-note-telephone')).toHaveTextContent('Historique des lots et ajustement : depuis un ordinateur.');
  });

  it('le montant se lit signé, « − » typographique compris ; zéro, décimal ou texte → illisible', () => {
    expect([lireLeMontant('+20'), lireLeMontant('-20'), lireLeMontant('−20'), lireLeMontant(' 7 ')]).toEqual([20, -20, -20, 7]);
    expect([lireLeMontant('0'), lireLeMontant('1,5'), lireLeMontant('abc'), lireLeMontant('')]).toEqual([null, null, null, null]);
  });
});

describe('Crédits — le niveau (AC1)', () => {
  it.each([
    ['support', SUPPORT],
    ['viewer', VIEWER],
  ])('%s sur `/super-admin/credits/4` : « Réservé » avec le niveau, aucune lecture du portefeuille, « profil actif » absent', async (_, gestes) => {
    chemin.valeur = '/super-admin/credits/4';
    rendre(
      <GardeDePageDeConsole>
        <Portefeuille agencyId={4} />
      </GardeDePageDeConsole>,
      { compte: { utilisateur: { id: 1, roles: [] } }, gestes },
    );
    expect(screen.getByText('Cette page est réservée aux super-administrateurs.')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/profil actif/i);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await api.auRepos();
    expect(api.appels().filter((a) => a.chemin.startsWith('/api/admin/credit-wallets'))).toHaveLength(0);
  });

  it('le panneau sans le geste `super_admin` (rendu hors garde) : rien d’ajustable', async () => {
    monterLePortefeuille(SUPPORT);
    await screen.findByTestId('portefeuille');
    expect(screen.queryByTestId('ajuster-le-solde')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Créditer|Débiter/ })).not.toBeInTheDocument();
  });

  it('pages serveur : la garde passe AVANT toute lecture ; « Crédits · Console Takussan »', async () => {
    const liste = await import('@/app/(super-admin)/super-admin/credits/page');
    const detail = await import('@/app/(super-admin)/super-admin/credits/[agencyId]/page');
    const params = Promise.resolve({ agencyId: '4' });
    garde.reponse = <p>Réservé</p>;
    expect(((await liste.default()) as { type: unknown }).type).toBe('p');
    expect(((await detail.default({ params })) as { type: unknown }).type).toBe('p');
    garde.reponse = null;
    expect(((await liste.default()) as { type: unknown }).type).toBe(Credits);
    expect(((await detail.default({ params })) as { type: unknown }).type).toBe(Portefeuille);
    expect((await liste.generateMetadata()).title).toBe('Crédits · Console Takussan');
    expect((await detail.generateMetadata()).title).toBe('Portefeuille · Crédits · Console Takussan');
  });
});
