import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import type { AccueilConsole } from '@/lib/queries/accueil-console-cles';
import { lienPermis } from '@/components/admin/super/accueil/liens';
import { autorisationDepuis } from '@/lib/navigation/inventaire-console';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * TCK-3038 (ADR-0142 § 6) — l'accueil de la console par niveau. Absorbe les tests de l'accueil d'avant (TCK-360 :
 * ordre et files ; TCK-1828 : lecture serveur amorcée ; `ConsoleQueues`, `SystemMetricsGrid`,
 * `ConsoleRecentActivity`, remplacés).
 *
 * Rien ne mène à un refus : chaque lien de la page est passé à l'inventaire de la console, et le front ne rend que ce
 * que l'API a rendu (une section omise par l'API n'est pas rendue).
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));

const { default: SuperAdminDashboardPage } = await import('../page');

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: [
    ...VIEWER.abilities,
    'platform.users.view',
    'platform.users.support',
    'platform.users.block',
    'platform.moderation.view',
    'platform.search.global',
    'platform.radar.operate',
  ],
};
const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };

const SANTE_OK = { status: 'ok', services_total: 15, failing: [], since: null, checked_at: '2026-12-03T13:59:00+00:00' };
const MOIS = {
  period: '2026-12',
  figures: [
    { key: 'collected', value: '297291670.00', previous: '275000000.00' },
    { key: 'mrr', value: '100000.00', previous: null, active_subscriptions: 4 },
    { key: 'platform_fees', value: '7188094.00', previous: '6000000.00', take_rate: 0.0242 },
    { key: 'agencies', value: 7, previous: 6, verified: 2, suspended: 1, trialing: 1 },
    { key: 'properties_published', value: 147, previous: 135 },
    { key: 'users', value: 1284, previous: 1221 },
  ],
} as const;

const file = (key: string, extra: Record<string, unknown> = {}) => ({
  key, count: 1, oldest_at: null, due_at: null, amount: null, urgency: 'normal', detail: null, unavailable: false, ...extra,
});

const SUPER_ADMIN: AccueilConsole = {
  generated_at: '2026-12-03T14:02:00+00:00',
  health: SANTE_OK,
  alerts: { to_see: 0, latest: null },
  maintenance: null,
  queues: [
    file('privacy_requests', { urgency: 'deadline', due_at: '2026-12-07T12:00:00+00:00', oldest_at: '2026-11-07T10:00:00+00:00' }),
    file('kyc', { urgency: 'high', oldest_at: '2026-11-30T10:00:00+00:00' }),
    file('payments_failed', { count: 3, urgency: 'high', amount: '412500.00', oldest_at: '2026-12-03T12:00:00+00:00' }),
    file('upgrade_requests', { oldest_at: '2026-12-02T10:00:00+00:00' }),
    file('moderation', { count: 2023, detail: { properties: 14, reviews: 2009 } }),
    file('proposals', { count: 8, urgency: 'low', detail: { neighborhoods: 5, amenities: 3 } }),
    file('failed_jobs', { count: 0 }),
    file('webhooks_unmatched', { count: 0 }),
  ] as AccueilConsole['queues'],
  month: MOIS as unknown as AccueilConsole['month'],
  team_actions: [
    {
      id: 9,
      causer: { id: 3, name: 'Pape Ndiaye' },
      event: 'personal_data_viewed',
      subject: { type: 'user', id: 12, label: 'Awa Ndiaye' },
      at: '2026-12-03T13:40:00+00:00',
    },
  ],
};

const SUPPORT_ACCUEIL: AccueilConsole = {
  generated_at: SUPER_ADMIN.generated_at,
  health: SANTE_OK,
  alerts: { to_see: 0, latest: null },
  maintenance: null,
  queues: [
    file('radar_follow_ups', { count: 5, urgency: 'high' }),
    file('moderation', { count: 2023, urgency: 'low', detail: { properties: 14, reviews: 2009 } }),
  ] as AccueilConsole['queues'],
  month: MOIS as unknown as AccueilConsole['month'],
};

const VIEWER_ACCUEIL: AccueilConsole = {
  generated_at: SUPER_ADMIN.generated_at,
  health: SANTE_OK,
  alerts: { to_see: 0, latest: null },
  maintenance: null,
  month: MOIS as unknown as AccueilConsole['month'],
};

const api = doublerLApi();
let gestes: PlatformAbilities = SUPER;
let accueil: AccueilConsole = SUPER_ADMIN;
api.sur('GET', '/api/admin/me/abilities', () => ({ data: gestes }));
api.sur('GET', '/api/admin/console/home', () => ({ data: accueil }));

async function monter(niveau: PlatformAbilities, donnees: AccueilConsole) {
  gestes = niveau;
  accueil = donnees;
  const ui = await SuperAdminDashboardPage();
  return rendre(ui, { gestes: niveau, compte: { utilisateur: { id: 3, first_name: 'Pape' } }, url: '/super-admin' });
}

/** La règle de l'inventaire pour un niveau donné : un geste `platform.*` porté, ou la sentinelle du `super_admin`. */
const peutPour = (g: PlatformAbilities) =>
  autorisationDepuis((geste) => (geste === undefined ? g.level === 'super_admin' : g.abilities.includes(geste)));

/** Rien ne mène à un refus : chaque lien de la page est une page de l'inventaire que le niveau ouvre. */
function liensTousPermis(g: PlatformAbilities) {
  const peut = peutPour(g);
  const refuses = liens().filter((href) => lienPermis(href, peut) === null);
  expect(refuses).toEqual([]);
}

const liens = () => [...document.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');

describe('/super-admin — l’accueil de la console par niveau (TCK-3038)', () => {
  beforeEach(() => {
    gestes = SUPER;
    accueil = SUPER_ADMIN;
  });

  it('TCK-1828, AC7 — une seule lecture, faite par le serveur et amorcée : aucun appel du navigateur', async () => {
    await monter(SUPER, SUPER_ADMIN);

    expect(screen.getByText('Bonjour Pape')).toBeInTheDocument();
    expect(screen.getByTestId('compte-kyc')).toHaveTextContent('1');
    await api.auRepos();
    expect(api.appels('/api/admin/console/home')).toHaveLength(1);
    expect(api.appels().map((a) => a.chemin).filter((c) => c !== '/api/admin/me/abilities')).toEqual(['/api/admin/console/home']);
  });

  it('une lecture serveur en échec est reprise par le navigateur', async () => {
    let premiere = true;
    api.sur('GET', '/api/admin/console/home', () => {
      if (premiere) {
        premiere = false;
        throw new ApiError(503, { message: 'panne' });
      }
      return { data: SUPER_ADMIN };
    });

    await monter(SUPER, SUPER_ADMIN);

    expect(await screen.findByTestId('compte-kyc')).toHaveTextContent('1');
    expect(api.appels('/api/admin/console/home')).toHaveLength(2);
  });

  it('maquette a-2 — toutes les files vides : « Rien à traiter », avec l’heure de la dernière vérification', async () => {
    await monter(SUPER, { ...SUPER_ADMIN, queues: (SUPER_ADMIN.queues ?? []).map((f) => ({ ...f, count: 0, unavailable: false })) });

    expect(screen.getByTestId('a-traiter-vide')).toHaveTextContent('Rien à traiter. Tout fonctionne.');
    expect(screen.getByTestId('a-traiter-vide')).toHaveTextContent(/Dernière vérification à \d{2}:\d{2}\. Les nouvelles files apparaîtront ici\./);
    expect(screen.getByTestId('bandeau-sante')).toHaveTextContent('Tout fonctionne · 15 services · dernière vérification à 13:59');
  });

  it('« À traiter » garde l’ordre de l’API, replie les files vides, et chaque file mène à sa liste', async () => {
    await monter(SUPER, SUPER_ADMIN);

    const ordre = [...screen.getByTestId('a-traiter').querySelectorAll('li[data-file]')].map((li) => li.getAttribute('data-file'));
    expect(ordre).toEqual(['privacy_requests', 'kyc', 'payments_failed', 'upgrade_requests', 'moderation', 'proposals']);
    expect(screen.getByTestId('files-vides')).toHaveTextContent('Rien en attente : Tâches en échec · Webhooks non appariés');
    const ligne = screen.getByTestId('a-traiter').querySelector('li[data-file="upgrade_requests"]') as HTMLElement;
    expect(within(ligne).getByRole('link', { name: 'Examiner' })).toHaveAttribute('href', '/super-admin/agency-upgrade-requests?status=pending');
    expect(screen.getByTestId('a-traiter').querySelector('li[data-file="privacy_requests"]')).toHaveTextContent(/Échéance légale dans \d+ j/);
  });

  it('AC3 — les actions de l’équipe nomment l’auteur et l’objet, jamais « User # »', async () => {
    await monter(SUPER, SUPER_ADMIN);

    const action = screen.getByTestId('action-equipe');
    expect(action).toHaveTextContent('Pape Ndiaye a ouvert la fiche d’Awa Ndiaye'); // TCK-3077 — la phrase du journal (`PhraseDAction`)
    expect(document.body.textContent).not.toMatch(/User #/);
    expect(screen.getByRole('link', { name: /Tout le journal/ })).toHaveAttribute('href', '/super-admin/audit');
    liensTousPermis(SUPER);
  });

  it('AC4 — le viewer : aucune file, « Rapports » à la place, aucun lien hors de son niveau ; « Utilisateurs » mène aux rapports', async () => {
    await monter(VIEWER, VIEWER_ACCUEIL);

    expect(screen.queryByTestId('a-traiter')).toBeNull();
    expect(screen.queryByTestId('actions-equipe')).toBeNull();
    expect(screen.getByTestId('carte-rapports')).toBeInTheDocument();
    for (const interdit of ['/users', '/properties', '/payouts', '/settings', '/plans', '/payments', '/audit']) {
      expect(liens().filter((href) => href.startsWith(`/super-admin${interdit}`))).toEqual([]);
    }
    expect(document.querySelector('[data-chiffre="users"]')).toHaveAttribute('href', '/super-admin/reports');
    expect(document.querySelector('[data-chiffre="agencies"]')).toHaveAttribute('href', '/super-admin/agencies');
    liensTousPermis(VIEWER);
  });

  it('AC5 — le support : la modération « à lire » avec « Lire », aucune décision, aucun « Tout le journal »', async () => {
    await monter(SUPPORT, SUPPORT_ACCUEIL);

    const moderation = screen.getByTestId('a-traiter').querySelector('li[data-file="moderation"]') as HTMLElement;
    expect(moderation).toHaveTextContent('2 023 à lire · décision réservée aux super-administrateurs');
    expect(within(moderation).getByRole('link', { name: 'Lire' })).toHaveAttribute('href', '/super-admin/moderation');
    expect(screen.queryByRole('link', { name: /Ouvrir|Approuver|Examiner/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Tout le journal/ })).toBeNull();
    expect(document.querySelector('[data-chiffre="users"]')).toHaveAttribute('href', '/super-admin/users');
    expect(document.querySelector('[data-chiffre="collected"]')).toHaveAttribute('href', '/super-admin/reports');
    liensTousPermis(SUPPORT);
  });

  // Passe de fidélité 08 (maquette `console-accueil` a-0, a-5) : un chiffre de « Ce mois » nomme la page où il mène,
  // sauf « Agences » et « Utilisateurs », qui mènent à la leur.
  it.each([
    ['super_admin', SUPER, SUPER_ADMIN, { collected: 'Paiements', mrr: 'Abonnements', platform_fees: 'Paiements', properties_published: 'Biens' }],
    ['support', SUPPORT, SUPPORT_ACCUEIL, { collected: 'Rapports', mrr: 'Rapports', platform_fees: 'Rapports', properties_published: 'Rapports' }],
  ] as const)('%s : chaque chiffre de « Ce mois » nomme sa destination', async (_niveau, niveau, donnees, attendus) => {
    await monter(niveau, donnees);
    const destinationDe = (cle: string) => document.querySelector(`[data-chiffre="${cle}"] [data-slot="destination"]`)?.textContent ?? null;
    for (const [cle, libelle] of Object.entries(attendus)) expect(destinationDe(cle)).toBe(libelle);
    expect(destinationDe('agencies')).toBeNull();
    expect(destinationDe('users')).toBeNull();
  });

  it('AC6 — santé dégradée (SMS) : bandeau destructive « SMS dégradé depuis HH:MM » en tête', async () => {
    await monter(VIEWER, {
      ...VIEWER_ACCUEIL,
      health: { ...SANTE_OK, status: 'degraded', failing: [{ probe: 'sms', status: 'degraded' }], since: '2026-12-03T13:50:00+00:00' },
      alerts: { to_see: 2, latest: { id: 1, event: 'ops_health_degraded', family: 'exploitation', triggered_at: '2026-12-03T13:50:00+00:00' } },
    });

    const bandeau = screen.getByTestId('bandeau-sante');
    expect(bandeau).toHaveAttribute('data-etat', 'incident');
    expect(bandeau).toHaveTextContent('SMS dégradé depuis 13:50 · 2 alertes à voir');
    // Le lien « Alertes » n'existe que si la page est ouverte au niveau (l'inventaire en décide, pas ce test).
    // Deux liens « Alertes » au même endroit : sur la ligne de l'incident au bureau, sur la ligne des alertes au
    // téléphone (passe de fidélité 08, maquette a-6) ; la feuille de style les départage, pas jsdom.
    const alertes = within(bandeau).queryAllByRole('link', { name: /Alertes/ }).map((a) => a.getAttribute('href'));
    const permis = lienPermis('/super-admin/alerts', peutPour(VIEWER));
    expect(alertes).toEqual(permis === null ? [] : [permis, permis]);
    expect(within(bandeau).getByTestId('bandeau-alertes').parentElement).toHaveClass('md:hidden');
    expect(within(bandeau).getByRole('link', { name: /Santé/ })).toHaveAttribute('href', '/super-admin/system/health');
  });

  it('AC6 — santé ok et zéro alerte : « Tout fonctionne · 15 services », sans ligne d’alerte', async () => {
    await monter(SUPER, SUPER_ADMIN);

    const bandeau = screen.getByTestId('bandeau-sante');
    expect(bandeau).toHaveTextContent('Tout fonctionne · 15 services');
    expect(screen.queryByTestId('bandeau-alertes')).toBeNull();
  });

  it('une file indisponible reste à sa place, grise, avec « Réessayer »', async () => {
    await monter(SUPER, { ...SUPER_ADMIN, queues: [file('payments_failed', { count: null, unavailable: true })] as AccueilConsole['queues'] });

    const ligne = screen.getByTestId('a-traiter').querySelector('li[data-file="payments_failed"]') as HTMLElement;
    expect(ligne).toHaveTextContent('Compte momentanément indisponible');
    expect(within(ligne).getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });

  it('P328.02 (TCK-3796) — « Ce mois » dit l’encaissé et les frais de chaque devise, au bureau et au téléphone', async () => {
    const enDeuxDevises = {
      ...MOIS,
      figures: MOIS.figures.map((c) => {
        if (c.key === 'collected') return { ...c, value: '50000.00', previous: '40000.00', other_currencies: [{ currency: 'EUR', value: '2700.00', previous: '0.00' }] };
        if (c.key === 'platform_fees') return { ...c, value: '2500.00', other_currencies: [{ currency: 'EUR', value: '50.00', previous: '0.00' }] };
        return c;
      }),
    } as unknown as AccueilConsole['month'];
    await monter(SUPER, { ...SUPER_ADMIN, month: enDeuxDevises });

    expect(screen.getByTestId('chiffre-collected')).toHaveTextContent(/^50\s000\sF\sCFA \+ 2\s700,00\s€$/);
    expect(screen.getByTestId('chiffre-platform_fees')).toHaveTextContent(/^2\s500\sF\sCFA \+ 50,00\s€$/);
    // La variation reste celle des francs, comme dans les Rapports ; un chiffre sans autre devise ne change pas.
    expect(document.querySelector('[data-chiffre="collected"]')).toHaveTextContent(/\+25\s%/);
    expect(screen.getByTestId('chiffre-mrr')).toHaveTextContent(/^100\s000\sF\sCFA$/);
    expect(document.body.textContent).toMatch(/50\sk\sF \+ 2,7\sk\s€ encaissés/);
  });

  it('P328.04 (TCK-3854) — les deux files d’argent disent un montant par devise, jamais leur somme', async () => {
    const deuxDevises = { count: 2, amount: '50000.00', other_currencies: [{ currency: 'EUR', amount: '1000.00' }] };
    const reversements = { agencies: 2, period: '2026-08' };
    const ligne = (cle: string) => screen.getByTestId('a-traiter').querySelector(`li[data-file="${cle}"]`) as HTMLElement;

    await monter(SUPER, { ...SUPER_ADMIN, queues: [file('payments_failed', deuxDevises), file('payouts_to_approve', { ...deuxDevises, detail: reversements })] as AccueilConsole['queues'] });
    expect(ligne('payments_failed')).toHaveTextContent(/2 paiements · 50\s000\sF \+ 1\s000,00\s€/);
    expect(ligne('payouts_to_approve')).toHaveTextContent(/août 2026 clos · 2 agences · 50\s000\sF \+ 1\s000,00\s€/);
  });

  it('P328.04 (TCK-3854) — une file en francs seuls s’écrit comme avant', async () => {
    await monter(SUPER, SUPER_ADMIN);
    expect(screen.getByTestId('a-traiter').querySelector('li[data-file="payments_failed"]')).toHaveTextContent(/3 paiements · 412\s500\sF(?! \+)/);
  });
});
