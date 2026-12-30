/**
 * TCK-3046 — « Abonnements » de la console (audit 10, chantier C, décisions 2a et 8a) : deux onglets en URL, la liste
 * des abonnements des agences (états lus, filtres et recherche côté serveur), la table des plans lisible, le panneau
 * d'un plan (champs libellés, impact, avant / après, second facteur), la suppression dite, la création sans quota
 * inventé, le téléphone en lecture, le niveau.
 *
 * Remplace, au harnais (ADR-0140), `billing/__tests__/AdminPlansClient.tck-505.test.tsx` : le code figé et absent du
 * `PATCH` (TCK-3045) y est repris ; les grilles en colonnes dès `xl` (TCK-505 #7) n'existent plus (panneau).
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { GardeDePageDeConsole } from '@/components/admin/super/briques';
import { GardeDoubleFacteur } from '@/components/auth/GardeDoubleFacteur';
import { ToastProvider, Toaster } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { simulerLaFenetre } from '@/test/fenetre-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { AdminSubscriptionRow, Plan } from '@/types/super-admin';

import { Abonnements } from '../Abonnements';
import { PanneauDuPlan } from '../PanneauDuPlan';
import { CLE_DES_PLANS } from '../plans';

vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/plans' };
});
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/app/actions/security', () => ({ twoFactorEnableAction: vi.fn(), twoFactorConfirmAction: vi.fn() }));
const garde = vi.hoisted(() => ({ reponse: null as unknown }));
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({ garderPageDeConsole: async () => garde.reponse }));

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.agencies.view', 'platform.users.view'] };
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.agencies.view'] };

function plan(id: number, surcharge: Partial<Plan> = {}): Plan {
  return {
    id,
    code: 'pro',
    label: 'Pro',
    description: null,
    monthly_price_xof: 50_000,
    platform_fee_pct: 3,
    trial_days: 0,
    limits: { max_active_listings: 100, max_agents: 15, max_branches: 3 },
    is_active: true,
    sort_order: 1,
    agencies_count: 3,
    trialing_count: 0,
    past_due_count: 1,
    fee_override_count: 0,
    monthly_revenue: '150000.00',
    created_at: null,
    updated_at: null,
    ...surcharge,
  };
}

const PRO = plan(1);
const ESSAI = plan(2, { code: 'essai', label: 'Essai', monthly_price_xof: 0, trial_days: 30, limits: { max_active_listings: 20 }, agencies_count: 2, monthly_revenue: '0.00', sort_order: 2 });
const VIDE = plan(3, { code: 'vieux', label: 'Ancien', agencies_count: 0, is_active: false, monthly_revenue: '0.00', sort_order: 3 });

function ligne(id: number, nom: string, surcharge: Partial<AdminSubscriptionRow> = {}): AdminSubscriptionRow {
  return {
    id,
    agency: { id: id + 10, name: nom },
    plan: { id: 1, code: 'pro', label: 'Pro' },
    status: 'active',
    started_at: '2026-10-01T00:00:00Z',
    trial_ends_at: null,
    current_period_end: '2026-12-01T00:00:00Z',
    monthly_amount: '50000.00',
    currency: 'XOF',
    fee_pct_effective: 3,
    ...surcharge,
  };
}

const ABONNEMENTS: AdminSubscriptionRow[] = [
  ligne(1, 'Ziguinchor Logis', { status: 'past_due', current_period_end: '2026-11-01T00:00:00Z' }),
  ligne(2, 'Teranga Résidences', { status: 'trialing', trial_ends_at: '2026-11-30T00:00:00Z', plan: { id: 2, code: 'essai', label: 'Essai' }, monthly_amount: '0.00' }),
  ligne(3, 'Dakar Immo'),
  ligne(4, 'Kaolack Toit', { plan: { id: 9, code: 'gratuit', label: 'Gratuit' }, monthly_amount: '0.00' }),
];

const listeAbonnements = (lignes: AdminSubscriptionRow[]) => ({
  data: lignes,
  meta: { current_page: 1, last_page: 1, per_page: 25, total: lignes.length, counts: { active: 2, trialing: 1, past_due: 1, suspended: 0 } },
});

const api = doublerLApi();
api.sur('GET', '/api/admin/plans', { data: [PRO, ESSAI, VIDE] });
api.sur('GET', '/api/admin/subscriptions', listeAbonnements(ABONNEMENTS));

function monter(url = '', gestes: PlatformAbilities = SUPER) {
  return rendre(
    <ToastProvider>
      <GardeDoubleFacteur>
        <Abonnements />
      </GardeDoubleFacteur>
      <Toaster />
    </ToastProvider>,
    { compte: { utilisateur: { id: 1, roles: ['super_admin'] } }, gestes, url },
  );
}

const auTelephone = () => onTestFinished(simulerLaFenetre(390));

const panneau = () => screen.getByTestId('panneau-plan');
const lectures = (chemin: string) => api.appels().filter((a) => a.methode === 'GET' && a.chemin === chemin);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Abonnements — les abonnements des agences (onglet par défaut)', () => {
  it('qui paie : agence, plan, échéance, état (impayé, essai « fin le … », actif, gratuit), par mois ; chiffres lus sur `meta.counts`', async () => {
    monter();
    const table = await screen.findByTestId('abonnements-table');
    expect(screen.getByRole('link', { name: /Abonnements des agences/ })).toHaveAttribute('aria-current', 'page');
    expect(within(screen.getByTestId('abonnement-1')).getByText('Impayé')).toBeInTheDocument();
    expect(screen.getByTestId('abonnement-1')).toHaveTextContent('Due le 1 nov.');
    expect(screen.getByTestId('abonnement-etat-2')).toHaveTextContent('Essai, fin le 30 nov.');
    expect(screen.getByTestId('abonnement-etat-3')).toHaveTextContent('Actif');
    expect(screen.getByTestId('abonnement-etat-4')).toHaveTextContent('Gratuit');
    expect(screen.getByTestId('abonnement-3')).toHaveTextContent('50 000 F');
    expect(within(table).getByRole('link', { name: 'Dakar Immo' })).toHaveAttribute('href', '/super-admin/agencies/13');
    expect(screen.getByTestId('abonnements-chiffre-active')).toHaveTextContent('2');
    expect(screen.getByTestId('abonnements-chiffre-past_due')).toHaveTextContent('1');
    expect(lectures('/api/admin/subscriptions').at(-1)!.requete.get('filter[status]')).toBeNull();
  });

  it('un chiffre filtre côté serveur ; la recherche part dans `filter[search]`', async () => {
    const user = userEvent.setup();
    monter();
    await user.click(await screen.findByTestId('abonnements-chiffre-past_due'));
    await waitFor(() => expect(lectures('/api/admin/subscriptions').at(-1)!.requete.get('filter[status]')).toBe('past_due'));
    expect(navigationDeTest.requete()).toBe('etat=past_due');
    await user.type(screen.getByRole('searchbox', { name: 'Rechercher une agence' }), 'dakar');
    await waitFor(() => expect(lectures('/api/admin/subscriptions').at(-1)!.requete.get('filter[search]')).toBe('dakar'));
  });

  it('une lecture en 500 : « momentanément indisponible », jamais « Aucune agence »', async () => {
    api.refuser('GET', '/api/admin/subscriptions', 500, { message: 'Server Error' });
    monter();
    expect(await screen.findByTestId('lecture-indisponible')).toHaveTextContent('momentanément indisponible');
    expect(document.body.textContent).not.toMatch(/Aucune agence/);
  });
});

describe('Abonnements — les plans', () => {
  it('table lisible : « 50 000 F », « Gratuit », « 3 % », essai, quotas, agences, revenu, actif (AC5)', async () => {
    monter('onglet=plans');
    const ligneDuPro = await screen.findByTestId('plan-1');
    expect(ligneDuPro).toHaveTextContent('50 000 F');
    expect(ligneDuPro).toHaveTextContent('3 %');
    expect(ligneDuPro).toHaveTextContent('Sans essai');
    expect(ligneDuPro).toHaveTextContent('100 · 15 · 3');
    expect(ligneDuPro).toHaveTextContent('150 000 F');
    const essai = screen.getByTestId('plan-2');
    expect(essai).toHaveTextContent('Gratuit');
    expect(essai).toHaveTextContent('30 jours');
    expect(essai).toHaveTextContent('20 · ∞ · ∞');
    expect(document.body.textContent).not.toMatch(/XOF|Free\b/);
    expect(screen.getByTestId('abonnements-compte-plans')).toHaveTextContent('3');
    // Le compte de l'onglet « Abonnements des agences » (maquette) : une seule lecture, celle de la vue par défaut.
    await api.auRepos();
    expect(lectures('/api/admin/subscriptions')).toHaveLength(1);
    expect(screen.getByTestId('abonnements-compte-agences')).toBeInTheDocument();
  });

  it('aucun plan : le vide dit quoi faire', async () => {
    api.sur('GET', '/api/admin/plans', { data: [] });
    monter('onglet=plans');
    expect(await screen.findByTestId('plans-vide')).toHaveTextContent('Aucun plan.');
  });

  it('panneau : chaque champ a son libellé, le code est en lecture seule (AC5)', async () => {
    const user = userEvent.setup();
    monter('onglet=plans');
    await user.click(await screen.findByRole('button', { name: 'Pro' }));
    expect(navigationDeTest.requete()).toBe('onglet=plans&plan=1');
    const p = panneau();
    for (const libelle of ['Nom', 'Code', 'Prix par mois (F)', 'Commission sur les paiements (%)', 'Annonces actives', 'Agents', 'Agences', 'Description', 'Ordre']) {
      expect(within(p).getByLabelText(libelle)).toBeInTheDocument();
    }
    expect(within(p).getByLabelText('Code')).toHaveAttribute('readonly');
    expect(within(p).getByRole('switch', { name: /Actif/ })).toBeChecked();
    expect(within(p).getByRole('radio', { name: 'Sans essai' })).toBeChecked();
    expect(within(p).getByTestId('plan-impact')).toHaveTextContent('S’applique aux 3 agences du plan, sur les paiements encaissés après l’enregistrement.');
    // Panneau ouvert, la table ne garde que Plan, Prix, Commission, Agences (AC-F6).
    const entetes = within(screen.getByTestId('plans-table')).getAllByRole('columnheader').map((h) => h.textContent);
    expect(entetes).toEqual(['Plan', 'Prix par mois', 'Commission', 'Agences']);
  });

  it('AC2 — commission 3 → 4 : rien ne part avant la confirmation ; l’avant / après et l’impact ; le `PATCH` ne porte que la commission, jamais `code`', async () => {
    api.sur('PATCH', '/api/admin/plans/1', { data: { ...PRO, platform_fee_pct: 4 } });
    api.sur('GET', '/api/admin/plans', { data: [plan(1, { fee_override_count: 1 }), ESSAI, VIDE] });
    const user = userEvent.setup();
    monter('onglet=plans&plan=1');
    const p = await screen.findByTestId('panneau-plan');
    const enregistrer = within(p).getByRole('button', { name: 'Enregistrer…' });
    expect(enregistrer).toBeDisabled();
    const commission = within(p).getByLabelText('Commission sur les paiements (%)');
    await user.clear(commission);
    await user.type(commission, '4');
    expect(within(p).getByText('Était 3 %.')).toBeInTheDocument();
    expect(within(p).getByTestId('plan-impact')).toHaveTextContent('1 a une commission négociée : non touchée.');
    await user.click(enregistrer);

    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(within(recap).getByText('Enregistrer le plan Pro ?')).toBeInTheDocument();
    expect(recap).toHaveTextContent(/Commission sur les paiements.*3 %.*4 %/);
    expect(recap).toHaveTextContent('Les 2 agences du plan paieront 4 % au lieu de 3 % sur chaque paiement encaissé après l’enregistrement.');
    expect(recap).toHaveTextContent('S’applique à 3 agences.');
    await api.auRepos();
    expect(api.appels('/api/admin/plans/1')).toHaveLength(0);

    await user.click(within(recap).getByRole('button', { name: 'Enregistrer le plan' }));
    await waitFor(() => expect(api.appels('/api/admin/plans/1')).toHaveLength(1));
    expect(api.appels('/api/admin/plans/1')[0].corps).toEqual({ platform_fee_pct: 4 });
    expect(await screen.findByText('Plan Pro enregistré')).toBeInTheDocument();
  });

  it('TCK-4098 — la commission se plafonne par paiement : la table le dit ; 0 est refusé ; vidé, le plafond part à `null`', async () => {
    api.sur('PATCH', '/api/admin/plans/1', { data: PRO });
    api.sur('GET', '/api/admin/plans', { data: [plan(1, { platform_fee_cap_xof: 5_000 }), ESSAI, VIDE] });
    const user = userEvent.setup();
    monter('onglet=plans&plan=1');
    const p = await screen.findByTestId('panneau-plan');
    expect(screen.getByTestId('plan-1').textContent).toMatch(/3\s%\s·\smax\s5\s000\sF/);
    const plafond = within(p).getByLabelText('Commission maximale par paiement (F)');
    expect(plafond).toHaveValue('5000');
    await user.clear(plafond);
    await user.type(plafond, '0');
    expect(within(p).getByText('Écrivez un montant entier d’au moins 1 F, ou laissez vide.')).toBeInTheDocument();
    expect(within(p).getByRole('button', { name: 'Enregistrer…' })).toBeDisabled();
    await user.clear(plafond);
    await user.click(within(p).getByRole('button', { name: 'Enregistrer…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(recap.textContent).toMatch(/Commission maximale par paiement.*5\s000\sF\sCFA.*Sans plafond/);
    await user.click(within(recap).getByRole('button', { name: 'Enregistrer le plan' }));
    await waitFor(() => expect(api.appels('/api/admin/plans/1')).toHaveLength(1));
    expect(api.appels('/api/admin/plans/1')[0].corps).toEqual({ platform_fee_cap_xof: null });
  });

  it('un quota vidé part à `null` (l’API fusionne `limits` clé par clé) ; le prix se dit en « F CFA »', async () => {
    api.sur('PATCH', '/api/admin/plans/1', { data: PRO });
    const user = userEvent.setup();
    monter('onglet=plans&plan=1');
    const p = await screen.findByTestId('panneau-plan');
    await user.clear(within(p).getByLabelText('Agents'));
    const prix = within(p).getByLabelText('Prix par mois (F)');
    await user.clear(prix);
    await user.type(prix, '60 000');
    await user.click(within(p).getByRole('button', { name: 'Enregistrer…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(recap.textContent).toMatch(/50\s000\sF\sCFA.*60\s000\sF\sCFA/);
    expect(recap).toHaveTextContent(/100 · 15 · 3.*100 · ∞ · 3/);
    await user.click(within(recap).getByRole('button', { name: 'Enregistrer le plan' }));
    await waitFor(() => expect(api.appels('/api/admin/plans/1')).toHaveLength(1));
    expect(api.appels('/api/admin/plans/1')[0].corps).toEqual({ monthly_price_xof: 60_000, limits: { max_agents: null } });
  });

  it('une saisie illisible bloque « Enregistrer… » et se dit ; « 12, » reste à l’écran (ADR-0135)', async () => {
    const user = userEvent.setup();
    monter('onglet=plans&plan=1');
    const p = await screen.findByTestId('panneau-plan');
    const commission = within(p).getByLabelText('Commission sur les paiements (%)');
    await user.clear(commission);
    await user.type(commission, '12,');
    expect(commission).toHaveValue('12,');
    await user.clear(commission);
    await user.type(commission, 'abc');
    expect(within(p).getByText('Nombre illisible.')).toBeInTheDocument();
    expect(within(p).getByRole('button', { name: 'Enregistrer…' })).toBeDisabled();
  });

  it('le second facteur : un 403 step-up ouvre la boîte de code, puis le `PATCH` est rejoué', async () => {
    let n = 0;
    api
      .sur('PATCH', '/api/admin/plans/1', () => {
        n += 1;
        if (n === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
        return { data: PRO };
      })
      .sur('POST', '/api/auth/two-factor/step-up', { data: { valid_until: '2026-12-03T10:10:00Z' } });
    const user = userEvent.setup();
    monter('onglet=plans&plan=1');
    const p = await screen.findByTestId('panneau-plan');
    await user.clear(within(p).getByLabelText('Nom'));
    await user.type(within(p).getByLabelText('Nom'), 'Pro+');
    await user.click(within(p).getByRole('button', { name: 'Enregistrer…' }));
    await user.click(within(await screen.findByTestId('recapitulatif-du-geste')).getByRole('button', { name: 'Enregistrer le plan' }));
    // La boîte du second facteur : le champ « code » qui n'est pas celui du plan.
    await waitFor(() => expect(screen.getAllByLabelText(/code/i).filter((c) => !panneau().contains(c))).toHaveLength(1));
    await user.type(screen.getAllByLabelText(/code/i).find((c) => !panneau().contains(c))!, '123456');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(n).toBe(2));
    expect(api.appels('/api/admin/plans/1')[1].corps).toEqual({ label: 'Pro+' });
  });
  it('toutes les agences du plan ont une commission négociée : le récapitulatif le dit, sans « aucune agence »', async () => {
    api.sur('GET', '/api/admin/plans', { data: [plan(1, { agencies_count: 2, fee_override_count: 2 }), ESSAI, VIDE] });
    const user = userEvent.setup();
    monter('onglet=plans&plan=1');
    const p = await screen.findByTestId('panneau-plan');
    const commission = within(p).getByLabelText('Commission sur les paiements (%)');
    await user.clear(commission);
    await user.type(commission, '4');
    await user.click(within(p).getByRole('button', { name: 'Enregistrer…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(recap).toHaveTextContent('Les 2 agences du plan ont une commission négociée : elle ne change pas.');
    expect(recap.textContent).not.toMatch(/Aucune agence/);
  });
});

describe('Abonnements — un plan changé par un collègue pendant que son panneau est ouvert (TCK-3631, P303.03)', () => {
  const LIGNE = /La valeur enregistrée a changé entre-temps/;

  async function ouvrir() {
    let lu = PRO;
    api.sur('GET', '/api/admin/plans', () => ({ data: [lu, ESSAI, VIDE] }));
    const user = userEvent.setup();
    const { client } = monter('onglet=plans&plan=1');
    const p = within(await screen.findByTestId('panneau-plan'));
    const relire = async (surcharge: Partial<Plan>) => {
      lu = plan(1, surcharge);
      await act(() => client.refetchQueries({ queryKey: CLE_DES_PLANS }));
    };
    return { user, p, relire };
  }
  const enregistrer = (p: ReturnType<typeof within>) => p.getByRole('button', { name: 'Enregistrer…' });

  it('sans saisie : prix, commission, essai et quota suivent ; aucun « modifié », « Enregistrer… » inactif', async () => {
    const { p, relire } = await ouvrir();
    await relire({ monthly_price_xof: 65_000, platform_fee_pct: 4, trial_days: 14, limits: { max_active_listings: 200, max_branches: 3 } });
    await waitFor(() => expect(p.getByLabelText('Prix par mois (F)')).toHaveValue('65000'));
    expect(p.getByLabelText('Commission sur les paiements (%)')).toHaveValue('4');
    expect(p.getByRole('radio', { name: 'Sans essai' })).not.toBeChecked();
    expect(p.getByLabelText('Annonces actives')).toHaveValue('200');
    expect(p.getByLabelText('Agents')).toHaveValue('');
    expect(panneau()).not.toHaveTextContent('modifié');
    expect(enregistrer(p)).toBeDisabled();
    expect(p.queryByText(LIGNE)).toBeNull();
  });

  it('nom seul changé : le `PATCH` ne porte ni le prix ni une autre clé', async () => {
    api.sur('PATCH', '/api/admin/plans/1', { data: PRO });
    const { user, p, relire } = await ouvrir();
    await user.type(p.getByLabelText('Nom'), ' +');
    await relire({ monthly_price_xof: 65_000, limits: { max_active_listings: 200, max_agents: 15, max_branches: 3 } });
    await waitFor(() => expect(p.getByLabelText('Annonces actives')).toHaveValue('200'));
    await user.click(enregistrer(p));
    await user.click(within(await screen.findByTestId('recapitulatif-du-geste')).getByRole('button', { name: 'Enregistrer le plan' }));
    await waitFor(() => expect(api.appels('/api/admin/plans/1')).toHaveLength(1));
    expect(api.appels('/api/admin/plans/1')[0].corps).toEqual({ label: 'Pro +' });
  });

  it('prix touché et changé ailleurs : la saisie reste, la ligne dit le nouveau prix, le geste le reprend', async () => {
    const { user, p, relire } = await ouvrir();
    const prix = p.getByLabelText('Prix par mois (F)');
    await user.clear(prix);
    await user.type(prix, '60 000');
    await relire({ monthly_price_xof: 65_000 });
    expect((await p.findByText(LIGNE)).textContent).toMatch(/65\s000\sF/);
    expect(prix).toHaveValue('60 000');
    expect(enregistrer(p)).toBeEnabled();
    await user.click(p.getByRole('button', { name: 'Reprendre cette valeur' }));
    expect(prix).toHaveValue('65000');
    expect(enregistrer(p)).toBeDisabled();
  });

  it('prix retapé à la même valeur (« 50 000 ») : ce n’est pas une saisie, il suit', async () => {
    const { user, p, relire } = await ouvrir();
    const prix = p.getByLabelText('Prix par mois (F)');
    await user.clear(prix);
    await user.type(prix, '50 000');
    await relire({ monthly_price_xof: 65_000 });
    await waitFor(() => expect(prix).toHaveValue('65000'));
    expect(p.queryByText(LIGNE)).toBeNull();
  });

  it('essai et quota touchés et changés ailleurs : chacun a sa ligne, et la reprise de l’un garde l’autre', async () => {
    const { user, p, relire } = await ouvrir();
    await user.click(p.getByRole('radio', { name: 'Essai de … jours' }));
    await user.type(p.getByLabelText('Durée de l’essai, en jours'), '7');
    await user.clear(p.getByLabelText('Agents'));
    await relire({ trial_days: 30, limits: { max_active_listings: 100, max_agents: 25, max_branches: 3 } });
    expect((await p.findAllByText(LIGNE)).map((l) => l.textContent)).toEqual([expect.stringContaining('30 jours'), expect.stringContaining('25')]);
    await user.click(p.getAllByRole('button', { name: 'Reprendre cette valeur' })[0]);
    expect(p.getByLabelText('Durée de l’essai, en jours')).toHaveValue('30');
    expect(p.getByRole('radio', { name: 'Essai de … jours' })).toHaveFocus();
    expect(p.getByLabelText('Agents')).toHaveValue('');
    expect(p.getAllByText(LIGNE)).toHaveLength(1);
  });
});

describe('Abonnements — un plan modifié, puis un geste qui le ferme (TCK-3807, P331.08)', () => {
  const nom = () => within(panneau()).getByLabelText<HTMLInputElement>('Nom');
  const sortie = () => screen.findByRole('dialog', { name: 'Quitter sans enregistrer ?' });
  const ligneDuPlan = (id: number) => document.querySelector<HTMLElement>(`[data-plan-ligne="${id}"]`)!;
  const fermetureRetenue = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  async function ouvrir(url = '?onglet=plans&plan=1') {
    const user = userEvent.setup();
    monter(url);
    await screen.findByTestId('panneau-plan');
    return user;
  }

  it.each([
    ['Échap', (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
    ['la croix', (user: ReturnType<typeof userEvent.setup>) => user.click(within(panneau()).getByRole('button', { name: 'Fermer le panneau' }))],
  ])('%s : le dialogue s’ouvre ; « Rester » garde la saisie, « Abandonner » ferme le panneau', async (_cas, fermer) => {
    const user = await ouvrir();
    await user.type(nom(), ' plus');
    await fermer(user);
    await sortie();
    await user.click(screen.getByRole('button', { name: 'Rester' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(nom()).toHaveValue('Pro plus');
    expect(fermetureRetenue()).toBe(true);

    await fermer(user);
    await sortie();
    await user.click(screen.getByRole('button', { name: 'Abandonner les modifications' }));
    await waitFor(() => expect(screen.queryByTestId('panneau-plan')).toBeNull());
    await waitFor(() => expect(ligneDuPlan(1)).toHaveFocus());
    expect(fermetureRetenue()).toBe(false);
  });

  it('un autre plan : « Rester » garde le premier, « Abandonner » ouvre l’autre', async () => {
    const user = await ouvrir();
    await user.type(nom(), ' plus');
    await user.click(ligneDuPlan(1));
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(ligneDuPlan(2));
    await sortie();
    expect(screen.getByDisplayValue('Pro plus')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abandonner les modifications' }));
    await waitFor(() => expect(nom()).toHaveValue('Essai'));
  });

  it('« Nouveau plan… » demande aussi ; un plan neuf commencé se garde de même', async () => {
    const user = await ouvrir();
    await user.type(nom(), ' plus');
    await user.click(screen.getByTestId('abonnements-nouveau-plan'));
    await sortie();
    await user.click(screen.getByRole('button', { name: 'Abandonner les modifications' }));
    await waitFor(() => expect(nom()).toHaveValue(''));

    await user.type(nom(), 'Solo');
    await user.keyboard('{Escape}');
    await sortie();
  });

  it('un prix illisible compte comme une modification', async () => {
    const user = await ouvrir();
    await user.type(within(panneau()).getByLabelText(/^Prix/), 'abc');
    await user.keyboard('{Escape}');
    await sortie();
  });

  it('« Annuler » ferme sans demander, même modifié ; rien de modifié, Échap ferme aussi', async () => {
    const user = await ouvrir();
    await user.type(nom(), ' plus');
    await user.click(within(panneau()).getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByTestId('panneau-plan')).toBeNull());

    await user.click(ligneDuPlan(1));
    await screen.findByTestId('panneau-plan');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('panneau-plan')).toBeNull());
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Abonnements — supprimer un plan (AC3)', () => {
  it('2 agences : « Supprimer le plan » désactivé et dit « 2 agences l’utilisent »', async () => {
    monter('onglet=plans&plan=2');
    const p = await screen.findByTestId('panneau-plan');
    expect(within(p).getByRole('button', { name: 'Supprimer le plan' })).toBeDisabled();
    expect(within(p).getByTestId('plan-supprimer-bloque')).toHaveTextContent('2 agences l’utilisent');
  });

  it('0 agence : confirmation, puis le `DELETE`', async () => {
    api.sur('DELETE', '/api/admin/plans/3', { data: { deleted: true } });
    const user = userEvent.setup();
    monter('onglet=plans&plan=3');
    await user.click(within(await screen.findByTestId('panneau-plan')).getByRole('button', { name: 'Supprimer le plan' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    await api.auRepos();
    expect(api.appels('/api/admin/plans/3')).toHaveLength(0);
    await user.click(within(recap).getByRole('button', { name: 'Supprimer le plan' }));
    await waitFor(() => expect(api.appels('/api/admin/plans/3')).toHaveLength(1));
    expect(api.appels('/api/admin/plans/3')[0].methode).toBe('DELETE');
    expect(await screen.findByText('Plan Ancien supprimé')).toBeInTheDocument();
  });

  it('un 409 `plan.in_use` (des abonnements terminés) est dit, traduit — jamais le message brut', async () => {
    api.refuser('DELETE', '/api/admin/plans/3', 409, { code: 'plan.in_use', message: 'Plan in use (raw).' });
    const user = userEvent.setup();
    monter('onglet=plans&plan=3');
    await user.click(within(await screen.findByTestId('panneau-plan')).getByRole('button', { name: 'Supprimer le plan' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    await user.click(within(recap).getByRole('button', { name: 'Supprimer le plan' }));
    expect(await within(recap).findByTestId('plan-en-usage')).toHaveTextContent('il reste dans leur historique');
    expect(recap.textContent).not.toMatch(/raw/);
  });
});

describe('Abonnements — nouveau plan (AC4)', () => {
  async function ouvrirEtRemplir(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: 'Nouveau plan…' }));
    const p = await screen.findByTestId('panneau-plan');
    const creer = within(p).getByRole('button', { name: 'Créer le plan…' });
    expect(creer).toBeDisabled();
    await user.type(within(p).getByLabelText('Nom'), 'Premium');
    await user.type(within(p).getByLabelText('Code'), 'premium');
    await user.type(within(p).getByLabelText('Prix par mois (F)'), '75 000');
    expect(creer).toBeDisabled();
    await user.type(within(p).getByLabelText('Commission sur les paiements (%)'), '2,5');
    expect(creer).toBeEnabled();
    return { p, creer };
  }

  it('sans quota saisi, `limits` est absent du `POST` (rien d’inventé)', async () => {
    api.sur('POST', '/api/admin/plans', { data: plan(9, { code: 'premium', label: 'Premium' }) }, 201);
    const user = userEvent.setup();
    monter('onglet=plans');
    const { creer } = await ouvrirEtRemplir(user);
    await user.click(creer);
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    await api.auRepos();
    expect(api.appels().filter((a) => a.methode === 'POST')).toHaveLength(0);
    await user.click(within(recap).getByRole('button', { name: 'Créer le plan' }));
    await waitFor(() => expect(api.appels().filter((a) => a.methode === 'POST' && a.chemin === '/api/admin/plans')).toHaveLength(1));
    const corps = api.appels().find((a) => a.methode === 'POST' && a.chemin === '/api/admin/plans')!.corps as Record<string, unknown>;
    expect(corps).toEqual({ code: 'premium', label: 'Premium', monthly_price_xof: 75_000, platform_fee_pct: 2.5, is_active: true });
    expect(corps).not.toHaveProperty('limits');
  });

  it('les quotas saisis partent tels quels', async () => {
    api.sur('POST', '/api/admin/plans', { data: plan(9, { code: 'premium', label: 'Premium' }) }, 201);
    const user = userEvent.setup();
    monter('onglet=plans');
    const { p, creer } = await ouvrirEtRemplir(user);
    await user.type(within(p).getByLabelText('Annonces actives'), '250');
    await user.type(within(p).getByLabelText('Agents'), '20');
    await user.click(creer);
    await user.click(within(await screen.findByTestId('recapitulatif-du-geste')).getByRole('button', { name: 'Créer le plan' }));
    await waitFor(() => expect(api.appels().filter((a) => a.methode === 'POST' && a.chemin === '/api/admin/plans')).toHaveLength(1));
    const corps = api.appels().find((a) => a.methode === 'POST' && a.chemin === '/api/admin/plans')!.corps as Record<string, unknown>;
    expect(corps.limits).toEqual({ max_active_listings: 250, max_agents: 20 });
  });
});

describe('Abonnements — le téléphone (AC6)', () => {
  it('plans en lignes libellées ; aucun champ ni bouton de plan, même avec `?plan=`', async () => {
    auTelephone();
    monter('onglet=plans&plan=1');
    const liste = await screen.findByTestId('plans-telephone');
    expect(liste).toHaveTextContent('Pro');
    expect(liste).toHaveTextContent('50 000 F / mois');
    expect(liste).toHaveTextContent('3 % · sans essai · 3 agences · quotas 100 · 15 · 3');
    expect(screen.queryByTestId('panneau-plan')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nouveau plan|Enregistrer|Supprimer/ })).not.toBeInTheDocument();
    expect(screen.getByTestId('plans-note')).toHaveTextContent('Les plans se modifient depuis un ordinateur');
  });

  it('abonnements en lignes : agence, plan, état', async () => {
    auTelephone();
    monter();
    const liste = await screen.findByTestId('abonnements-telephone');
    expect(liste).toHaveTextContent('Ziguinchor Logis');
    expect(liste).toHaveTextContent('Pro · impayé');
  });
});

describe('Abonnements — le niveau (AC1)', () => {
  it.each([
    ['support', SUPPORT],
    ['viewer', VIEWER],
  ])('%s : « Réservé », aucun champ ni « Nouveau plan », aucune lecture de plans ni d’abonnements', async (_, gestes) => {
    rendre(
      <GardeDePageDeConsole>
        <Abonnements />
      </GardeDePageDeConsole>,
      { compte: { utilisateur: { id: 1, roles: [] } }, gestes, url: 'onglet=plans' },
    );
    expect(screen.getByText('Cette page est réservée aux super-administrateurs.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nouveau plan|Créer/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await api.auRepos();
    expect(api.appels().filter((a) => a.chemin.startsWith('/api/admin/plans') || a.chemin.startsWith('/api/admin/subscriptions'))).toHaveLength(0);
  });

  it('sans le geste `super_admin` (rendu hors garde) : ni « Nouveau plan… », ni panneau, ni ligne qui l’ouvre', async () => {
    monter('onglet=plans&plan=1', SUPPORT);
    await screen.findByTestId('plans-table');
    expect(screen.queryByRole('button', { name: /Nouveau plan/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId('panneau-plan')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pro' })).not.toBeInTheDocument();
  });

  it('sans le geste, le vide de « Plans » ne propose pas « Nouveau plan… »', async () => {
    api.sur('GET', '/api/admin/plans', { data: [] });
    monter('onglet=plans', SUPPORT);
    expect(await screen.findByTestId('plans-vide')).toHaveTextContent('Aucun plan.');
    expect(screen.queryByRole('button', { name: /Nouveau plan/ })).not.toBeInTheDocument();
  });

  it.each([
    ['un plan', VIDE],
    ['un plan neuf', null],
  ])('le panneau monté seul sans le geste (%s) : ni « Enregistrer… », ni « Créer… », ni « Supprimer »', async (_, lePlan) => {
    rendre(<ToastProvider><PanneauDuPlan plan={lePlan} surFermer={() => {}} /></ToastProvider>, { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPPORT });
    await screen.findByTestId('panneau-plan');
    expect(screen.queryByRole('button', { name: /Enregistrer|Créer le plan|Supprimer le plan/ })).not.toBeInTheDocument();
  });

  it('page serveur : la garde passe AVANT toute lecture, et le titre est « Abonnements · Console Takussan »', async () => {
    const pageServeur = await import('@/app/(super-admin)/super-admin/plans/page');
    garde.reponse = <p>Réservé</p>;
    expect(((await pageServeur.default()) as { type: unknown }).type).toBe('p');
    garde.reponse = null;
    expect(((await pageServeur.default()) as { type: unknown }).type).toBe(Abonnements);
    expect((await pageServeur.generateMetadata()).title).toBe('Abonnements · Console Takussan');
  });
});
