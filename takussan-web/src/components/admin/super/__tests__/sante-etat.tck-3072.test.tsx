/**
 * TCK-3072 — l'onglet État de Santé (décision 2a de l'audit 13) : verdict en phrase, « À regarder », files, le reste
 * replié ; l'en-tête (une heure, « Relancer les sondes ») et les onglets (compteur, point).
 *
 * Remplace (ADR-0140) les tests de l'ancien tableau de tuiles — `system-health.{etats,i18n,sondes,motifs}` et
 * `system-health.geste.tck-3073` — dont les preuves restent ici : chaque sonde datée, un motif inconnu rendu brut, une
 * sonde en panne visible (TCK-2129), le lien des échecs au `super_admin` seul (TCK-3073), l'anglais.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SUPPORT, VIEWER } from '@/components/layout/__tests__/niveaux-de-console';
import { ApiError } from '@/lib/api';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { optionsDeLaSante } from '@/lib/queries/super-admin-sante';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { HealthcheckStatus, PlatformHealth, SchedulerResponse } from '@/types/super-admin';

import { ActionsDeLaSante, OngletsDeLaSante } from '../sante/EnTeteDeLaSante';
import { HealthDashboard } from '../system-health';

// La rangée d'onglets lit la page courante (`usePathname`).
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/system/health',
}));

const api = doublerLApi();

const SANTE = '/api/admin/health';
const RELANCE = '/api/admin/health/refresh';
const PLANIF = '/api/admin/scheduler';
const GROUPES = '/api/admin/jobs/failed/groups';

const A = '2026-12-03T14:02:00.000Z';
const ok = (domain: HealthcheckStatus['domain']): HealthcheckStatus => ({ status: 'ok', checked_at: A, latency_ms: 3, domain, since: null, reason: null });

/** Quinze sondes `ok` ; `sms` remplacée par l'appelant. */
function sante(sms: HealthcheckStatus = ok('delivery'), echecs24h = 0, generee = A): PlatformHealth {
  return {
    db: ok('data'),
    cache: ok('data'),
    storage: ok('data'),
    media_storage: ok('data'),
    search: ok('data'),
    mail: ok('delivery'),
    sms,
    whatsapp: ok('delivery'),
    queue: {
      ...ok('processing'),
      pending: 3,
      processing: 2,
      failed_24h: echecs24h,
      queues: [
        { name: 'default', status: 'ok', pending: 3, oldest_at: '2026-12-03T13:58:00Z', oldest_pending_seconds: 240 },
        { name: 'long', status: 'ok', pending: 1, oldest_at: '2026-12-03T12:32:00Z', oldest_pending_seconds: 5400 },
        { name: 'media', status: 'ok', pending: 0, oldest_at: null, oldest_pending_seconds: 0 },
      ],
    },
    workers: ok('processing'),
    scheduler: ok('processing'),
    proxies: ok('configuration'),
    lemon_squeezy_webhook: ok('configuration'),
    radar_phone_key: ok('configuration'),
    ai_providers: ok('configuration'),
    status: sms.status,
    generated_at: generee,
  };
}

const SMS_DEGRADE: HealthcheckStatus = {
  status: 'degraded',
  checked_at: A,
  domain: 'delivery',
  reason: 'unreachable',
  since: '2026-12-03T13:50:00.000Z',
  error: 'cURL error 28: host sms-gw.internal:443',
};

const PLANIF_CALME: SchedulerResponse = {
  data: [],
  meta: { total: 0, on_time: 0, late: 0, failed: 0, never_run: 0, running: 0, catalogue_at: A, catalogue_stale: false },
};

function servir(etat: PlatformHealth, gestes: PlatformAbilities = SUPER_ADMIN) {
  api.sur('GET', SANTE, { data: etat }).sur('GET', PLANIF, PLANIF_CALME);
  if (gestes === SUPER_ADMIN) api.sur('GET', GROUPES, { data: [], meta: { total: 0, types: 0, oldest_failed_at: null } });
}

/** Le texte du verdict, espaces normalisés. */
async function verdict() {
  const v = await screen.findByTestId('verdict');
  return v.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

describe('État — verdict et « À regarder » (AC1, AC2)', () => {
  it('SMS dégradé depuis 13:50, 14 `ok`, lu à 14:02 : le verdict en tête, une ligne à regarder, le reste replié', async () => {
    servir(sante(SMS_DEGRADE));
    const { container } = rendre(
      <>
        <ActionsDeLaSante />
        <HealthDashboard />
      </>,
      { gestes: SUPER_ADMIN },
    );

    const texte = await verdict();
    expect(texte.startsWith('1 service dégradé : SMS')).toBe(true);
    expect(texte).toContain('Serveur injoignable');
    expect(texte).toContain('depuis 13:50 (12 min)');
    expect(texte).toContain('14 services sur 15 fonctionnent');
    // Le verdict est le PREMIER texte de la zone de contenu.
    expect(within(screen.getByTestId('sante-etat')).getAllByText(/./)[0]!.closest('[data-testid="verdict"]')).not.toBeNull();

    const aRegarder = screen.getByTestId('a-regarder');
    expect(aRegarder.children).toHaveLength(1);
    expect(within(aRegarder).getByText('Dégradé')).toBeInTheDocument();
    // Aucune tuile : les 14 autres sont repliées par domaine, sans détail rendu.
    expect(screen.queryByTestId('sonde-db')).toBeNull();
    expect(screen.getByText('Tout le reste fonctionne · 14 services')).toBeInTheDocument();
    // UNE heure.
    expect(screen.getAllByText(/À jour à 14:02/)).toHaveLength(1);
    // Les files en durée lisible, jamais en secondes brutes.
    expect(within(screen.getByTestId('file-default')).getByText('4 min')).toBeInTheDocument();
    expect(within(screen.getByTestId('file-long')).getByText('1 h 30')).toBeInTheDocument();
    expect(within(screen.getByTestId('file-media')).getByText('—')).toBeInTheDocument();
    // mail/sms/whatsapp : aucun lien (aucune page de la console ne liste les envois).
    expect(within(aRegarder).queryByRole('link')).toBeNull();
    expect(container.querySelector('a[href*="envois"]')).toBeNull();
  });

  it('`since: null` : le verdict ne dit pas « depuis »', async () => {
    servir(sante({ ...SMS_DEGRADE, since: null }));
    rendre(<HealthDashboard />, { gestes: SUPER_ADMIN });
    const texte = await verdict();
    expect(texte).toContain('1 service dégradé : SMS');
    expect(texte).not.toContain('depuis');
  });

  it('tout `ok` : « Tout fonctionne · 15 services », aucun bloc « À regarder »', async () => {
    servir(sante());
    rendre(<HealthDashboard />, { gestes: SUPER_ADMIN });
    expect(await verdict()).toContain('Tout fonctionne · 15 services');
    expect(screen.queryByTestId('a-regarder')).toBeNull();
    expect(screen.getByText(/Rien à regarder/)).toBeInTheDocument();
    expect(screen.getByText('Les 15 services')).toBeInTheDocument();
  });

  it('une sonde en panne se lit en tête, rouge, avant une dégradée (TCK-2129)', async () => {
    const etat = sante(SMS_DEGRADE);
    etat.scheduler = { status: 'failed', checked_at: A, domain: 'processing', reason: null, since: null };
    servir(etat);
    rendre(<HealthDashboard />, { gestes: SUPER_ADMIN });
    expect(await verdict()).toContain('2 services en faute : Planificateur, SMS');
    const lignes = screen.getByTestId('a-regarder').children;
    expect(lignes[0]).toHaveAttribute('data-testid', 'a-regarder-scheduler');
    // Le planificateur mène à son onglet (geste `platform.health.view`).
    expect(within(lignes[0] as HTMLElement).getByRole('link')).toHaveAttribute('href', '/super-admin/system/scheduler');
  });

  it('un motif inconnu du dictionnaire s’affiche brut (TCK-2131), et chaque sonde est datée au survol', async () => {
    servir(sante({ ...SMS_DEGRADE, reason: 'nouveau_motif' as HealthcheckStatus['reason'] }));
    const user = userEvent.setup();
    rendre(<HealthDashboard />, { gestes: SUPER_ADMIN });
    expect(await verdict()).toContain('nouveau_motif');
    expect(within(screen.getByTestId('a-regarder-sms')).getByText('depuis 13:50')).toHaveAttribute('title', expect.stringMatching(/^Sondé à .*14:02/));
    await user.click(screen.getByRole('button', { name: 'Tout déplier' }));
    expect(screen.getByTestId('sonde-db')).toHaveTextContent(/Sondé à .*14:02/);
  });

  it('en anglais', async () => {
    servir(sante(SMS_DEGRADE));
    rendre(<HealthDashboard />, { gestes: SUPER_ADMIN, locale: 'en' });
    expect(await verdict()).toContain('1 service degraded');
    expect(screen.getByText('Everything else works · 14 services')).toBeInTheDocument();
  });
});

describe('État — par niveau (AC3)', () => {
  it.each([
    ['viewer', VIEWER],
    ['support', SUPPORT],
  ])('%s : ni relance, ni détail technique, ni lien vers les tâches en échec — et aucune lecture des groupes', async (_, gestes) => {
    // La réponse doublée est celle que l'API rend à ce niveau : sans `error`.
    const { error: _e, ...sansErreur } = SMS_DEGRADE;
    servir(sante(sansErreur, 3), gestes);
    const { container } = rendre(
      <>
        <ActionsDeLaSante />
        <OngletsDeLaSante />
        <HealthDashboard />
      </>,
      { gestes },
    );
    await verdict();
    expect(screen.getByTestId('echecs-24h')).toHaveTextContent('3');
    expect(screen.queryByRole('button', { name: 'Relancer les sondes' })).toBeNull();
    expect(screen.queryByText('Détail technique')).toBeNull();
    expect(container.querySelector('a[href*="/system/jobs"]')).toBeNull();
    await api.auRepos();
    expect(api.appels(GROUPES)).toHaveLength(0);
  });

  it('viewer : même si la réponse portait `error`, l’écran ne le montre pas', async () => {
    servir(sante(SMS_DEGRADE), VIEWER);
    rendre(<HealthDashboard />, { gestes: VIEWER });
    await verdict();
    expect(screen.queryByText('Détail technique')).toBeNull();
    expect(screen.queryByText(/cURL error/)).toBeNull();
  });

  it('super_admin avec `error` : « Détail technique » replié porte le message ; le lien des échecs est là', async () => {
    servir(sante(SMS_DEGRADE, 3));
    const { container } = rendre(<HealthDashboard />, { gestes: SUPER_ADMIN });
    await verdict();
    const detail = screen.getByText('Détail technique').closest('details')!;
    expect(detail).not.toHaveAttribute('open');
    expect(within(detail).getByTestId('detail-technique')).toHaveTextContent('cURL error 28: host sms-gw.internal:443');
    expect(container.querySelector('a[href="/super-admin/system/jobs"]')).not.toBeNull();
  });
});

describe('En-tête — « Relancer les sondes » (AC4)', () => {
  it('un clic : un POST, et l’heure suit l’instantané neuf', async () => {
    servir(sante());
    api.sur('POST', RELANCE, { data: sante(undefined, 0, '2026-12-03T14:05:00.000Z') });
    const user = userEvent.setup();
    rendre(<ActionsDeLaSante />, { gestes: SUPER_ADMIN });
    expect(await screen.findByText(/À jour à 14:02/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Relancer les sondes' }));
    expect(await screen.findByText(/À jour à 14:05/)).toBeInTheDocument();
    expect(api.appels(RELANCE)).toHaveLength(1);
  });

  it('429 : « Réessayez dans 30 s », et rien ne repart seul', async () => {
    servir(sante());
    api.refuser('POST', RELANCE, 429, { code: 'health.refresh_throttled', message: 'Trop tôt.', params: { seconds: 30 }, retry_after: 30 });
    const user = userEvent.setup();
    rendre(<ActionsDeLaSante />, { gestes: SUPER_ADMIN });
    await screen.findByText(/À jour à 14:02/);
    await user.click(screen.getByRole('button', { name: 'Relancer les sondes' }));
    expect(await screen.findByTestId('erreur-de-relance')).toHaveTextContent('Réessayez dans 30 s');
    await api.auRepos();
    expect(api.appels(RELANCE)).toHaveLength(1);
  });
});

describe('État — lecture en échec (AC8) et cadence (AC9)', () => {
  it('500 : état gris et « Réessayer », jamais « Tout fonctionne »', async () => {
    api.sur('GET', SANTE, () => {
      throw new ApiError(500, { message: 'Server Error' });
    }).sur('GET', PLANIF, PLANIF_CALME).sur('GET', GROUPES, { data: [], meta: { total: 0, types: 0, oldest_failed_at: null } });
    rendre(<HealthDashboard />, { gestes: SUPER_ADMIN });
    expect(await screen.findByTestId('lecture-indisponible')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.queryByText(/Tout fonctionne/)).toBeNull();
  });

  it('une erreur après une première lecture garde l’affichage précédent', async () => {
    let n = 0;
    api
      .sur('GET', SANTE, () => {
        n += 1;
        if (n > 1) throw new ApiError(500, { message: 'Server Error' });
        return { data: sante(SMS_DEGRADE) };
      })
      .sur('GET', PLANIF, PLANIF_CALME)
      .sur('GET', GROUPES, { data: [], meta: { total: 0, types: 0, oldest_failed_at: null } });
    const { client } = rendre(<HealthDashboard />, { gestes: SUPER_ADMIN });
    await verdict();
    await act(async () => {
      await client.refetchQueries({ queryKey: optionsDeLaSante.etat().queryKey });
    });
    await waitFor(() => expect(n).toBeGreaterThanOrEqual(2));
    expect(screen.getByTestId('verdict')).toBeInTheDocument();
    expect(screen.queryByTestId('lecture-indisponible')).toBeNull();
  });

  it('relecture à 30 s pour l’État et le Planificateur, 60 s pour les tâches en échec', () => {
    expect(optionsDeLaSante.etat().refetchInterval).toBe(30_000);
    expect(optionsDeLaSante.planificateur().refetchInterval).toBe(30_000);
    expect(optionsDeLaSante.groupes(null).refetchInterval).toBe(60_000);
    expect(optionsDeLaSante.liste(1, null).refetchInterval).toBe(60_000);
  });
});

describe('Onglets — compteur et point (TCK-3072)', () => {
  it('super_admin : le compteur des tâches en échec et le point du planificateur', async () => {
    api
      .sur('GET', GROUPES, { data: [], meta: { total: 3, types: 2, oldest_failed_at: A } })
      .sur('GET', PLANIF, { ...PLANIF_CALME, meta: { ...PLANIF_CALME.meta, late: 1, failed: 1 } });
    rendre(<OngletsDeLaSante />, { gestes: SUPER_ADMIN });
    expect(await screen.findByTestId('compteur-des-echecs')).toHaveTextContent('3');
    expect(await screen.findByTestId('point-du-planificateur')).toHaveClass('bg-destructive');
  });

  it('viewer : deux onglets, aucun compteur, aucune lecture des groupes', async () => {
    api.sur('GET', PLANIF, PLANIF_CALME);
    rendre(<OngletsDeLaSante />, { gestes: VIEWER });
    const nav = await screen.findByTestId('sous-navigation');
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/super-admin/system/health',
      '/super-admin/system/scheduler',
    ]);
    await api.auRepos();
    expect(api.appels(GROUPES)).toHaveLength(0);
    expect(screen.queryByTestId('compteur-des-echecs')).toBeNull();
  });
});
