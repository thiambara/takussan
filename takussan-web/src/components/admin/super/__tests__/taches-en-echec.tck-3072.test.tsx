/**
 * TCK-3072 — l'onglet Tâches en échec de Santé (décision 3a de l'audit 13) : groupées par type, sûres ou non à
 * rejouer ; tous les gestes passent par `RecapitulatifDuGeste` (TCK-3070).
 *
 * Remplace (ADR-0140) `FailedJobsConsole.test.tsx`, `failed-jobs.tck-3073.test.tsx` et
 * `failed-jobs.double-facteur.test.tsx`, dont les preuves restent ici : aucun « 0 » avant la lecture ni derrière une
 * panne, « Rejouer » toujours confirmé, le 409 `replay_unsafe` qui ne renvoie qu'avec `force`, payload et exception
 * ENTIERS au détail avec l'avertissement de l'API, la liste à plat paginée, le second facteur rejoué.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GardeDoubleFacteur } from '@/components/auth/GardeDoubleFacteur';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { FailedJob, FailedJobGroup, FailedJobGroupsResponse } from '@/types/super-admin';

import { FailedJobsConsole } from '../failed-jobs';

vi.mock('@/app/actions/security', () => ({ twoFactorEnableAction: vi.fn(), twoFactorConfirmAction: vi.fn() }));

const api = doublerLApi();

const GROUPES = '/api/admin/jobs/failed/groups';
const LISTE = '/api/admin/jobs/failed';
const TOUT = '/api/admin/jobs/failed/retry-all';
const STEP_UP = '/api/auth/two-factor/step-up';
const rejeu = (id: number) => `/api/admin/jobs/failed/${id}/retry`;
const detail = (id: number) => `/api/admin/jobs/failed/${id}`;

const il = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const FRAIS: FailedJobGroup = {
  type: 'App\\Jobs\\Lease\\ApplyLateFeesJob',
  key: 'lease_late_fees',
  domain: 'leases',
  replay: 'unsafe',
  count: 2,
  queues: ['payments'],
  first_failed_at: il(47),
  last_failed_at: il(20),
  exception_first_line: 'RuntimeException: le bail n’a plus de locataire actif',
  latest_ids: [12, 11],
};
const RESUME: FailedJobGroup = {
  type: 'App\\Jobs\\Notifications\\SendNotificationDigestJob',
  key: 'notification_digest',
  domain: 'notifications',
  replay: 'safe',
  count: 1,
  queues: ['notifications'],
  first_failed_at: il(10),
  last_failed_at: il(10),
  exception_first_line: 'ConnectionException: timeout',
  latest_ids: [20],
};
// `retry-all` refuse `unknown` comme `unsafe` : la sûreté ne vient que du catalogue.
const RESUME_SUR: FailedJobGroup = { ...RESUME, replay: 'safe' };

const groupes = (data: FailedJobGroup[]): FailedJobGroupsResponse => ({
  data,
  meta: { total: data.reduce((n, g) => n + g.count, 0), types: data.length, oldest_failed_at: il(47) },
});

const EXCEPTION = `RuntimeException: le bail n’a plus de locataire actif\n${'#0 /app/Jobs/ApplyLateFeesJob.php(42)\n'.repeat(1500)}`;
const echec = (id: number, g: FailedJobGroup): FailedJob => ({
  id,
  uuid: `uuid-${id}`,
  connection: 'database',
  queue: g.queues[0]!,
  payload: `{"displayName":"${g.type}","data":"${'x'.repeat(3000)}"}`,
  exception: EXCEPTION,
  failed_at: g.last_failed_at!,
  job: { type: g.type, key: g.key, domain: g.domain, replay: g.replay },
  exception_first_line: g.exception_first_line,
});

function servir(data: FailedJobGroup[] = [FRAIS, RESUME_SUR]) {
  api
    .sur('GET', GROUPES, groupes(data))
    .sur('GET', detail(12), { data: echec(12, FRAIS), warning: 'Payload complet potentiellement sensible.' })
    .sur('GET', detail(20), { data: echec(20, RESUME_SUR), warning: 'Payload complet potentiellement sensible.' });
}

function monter() {
  return rendre(
    <GardeDoubleFacteur>
      <FailedJobsConsole />
    </GardeDoubleFacteur>,
    { gestes: SUPER_ADMIN },
  );
}

/** Ouvre le détail du plus récent échec d'un type (déplier, puis « Détail »). */
async function ouvrir(user: ReturnType<typeof userEvent.setup>, cle: string, id: number) {
  await user.click(await screen.findByTestId(`type-${cle}`));
  await user.click(within(screen.getByTestId(`echec-${id}`)).getByRole('button', { name: /Détail/ }));
  return screen.findByTestId('detail-d-echec');
}

function telephone(oui: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (requete: string) =>
      ({
        matches: oui && requete.includes('48rem') && !requete.includes('>='),
        media: requete,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  );
}

afterEach(() => vi.restoreAllMocks());

describe('Tâches en échec — groupées par type (AC5)', () => {
  it('deux lignes, nommées en mots, le nom technique en petit, la sûreté dite', async () => {
    servir();
    monter();
    expect(await screen.findByTestId('en-tete-des-echecs')).toHaveTextContent('3 tâches en échec · 2 types · plus ancienne il y a 47 min');
    const frais = screen.getByTestId('type-lease_late_fees');
    expect(frais).toHaveTextContent('Frais de retard sur les baux');
    expect(frais).toHaveTextContent('ApplyLateFeesJob');
    expect(within(frais).getByTestId('rejeu-non-sur')).toHaveTextContent('Non sûre à rejouer');
    expect(within(screen.getByTestId('type-notification_digest')).getByTestId('rejeu-sur')).toHaveTextContent('Sûre à rejouer');
  });

  it('la tâche `unsafe` : jamais « Rejouer » nu ; « Rejouer quand même… » porte l’avertissement et envoie `force`', async () => {
    servir();
    api.sur('POST', rejeu(12), { data: { retried: true } });
    const user = userEvent.setup();
    monter();
    const panneau = await ouvrir(user, 'lease_late_fees', 12);
    expect(within(document.body).queryByRole('button', { name: /^Rejouer…$/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Rejouer quand même…' }));

    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(within(recap).getByTestId('avertissement-non-sure')).toHaveTextContent('n’est pas sûre à rejouer');
    expect(within(recap).queryByTestId('recapitulatif-phrase')).toBeNull();
    await api.auRepos();
    expect(api.appels(rejeu(12))).toHaveLength(0);

    await user.click(within(recap).getByTestId('recapitulatif-confirmer'));
    await waitFor(() => expect(api.appels(rejeu(12))).toHaveLength(1));
    expect(api.appels(rejeu(12))[0]!.corps).toEqual({ force: true });
    expect(panneau).toBeDefined();
  });

  it('la tâche `safe` : « Rejouer… » → récapitulatif → `retry` sans `force`', async () => {
    servir();
    api.sur('POST', rejeu(20), { data: { retried: true } });
    const user = userEvent.setup();
    monter();
    await ouvrir(user, 'notification_digest', 20);
    await user.click(screen.getByRole('button', { name: 'Rejouer…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(recap).toHaveTextContent('Cet échec repartira tout de suite dans la file Notifications.');
    expect(within(recap).queryByTestId('avertissement-non-sure')).toBeNull();
    await user.click(within(recap).getByTestId('recapitulatif-confirmer'));
    await waitFor(() => expect(api.appels(rejeu(20))).toHaveLength(1));
    expect(api.appels(rejeu(20))[0]!.corps).toBeUndefined();
  });

  it('une tâche crue sûre que l’API refuse (409 `replay_unsafe`) : la seconde question, puis `force`', async () => {
    servir();
    api.sur('POST', rejeu(20), (appel) => {
      if ((appel.corps as { force?: boolean } | undefined)?.force === true) return { data: { retried: true } };
      throw new ApiError(409, { code: 'failed_job.replay_unsafe', message: 'Unsafe.' });
    });
    const user = userEvent.setup();
    monter();
    await ouvrir(user, 'notification_digest', 20);
    await user.click(screen.getByRole('button', { name: 'Rejouer…' }));
    await user.click(within(await screen.findByTestId('recapitulatif-du-geste')).getByTestId('recapitulatif-confirmer'));
    expect(await screen.findByTestId('avertissement-non-sure')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rejouer quand même' }));
    await waitFor(() => expect(api.appels(rejeu(20))).toHaveLength(2));
    expect(api.appels(rejeu(20))[1]!.corps).toEqual({ force: true });
  });

  it('le bouton de masse : « Rejouer 1 tâche sûre… », la phrase exigée, « 2 tâches non sûres seront laissées »', async () => {
    servir();
    api.sur('POST', TOUT, { data: { retried: 1, skipped_unsafe: 2 } });
    const user = userEvent.setup();
    monter();
    const bouton = await screen.findByRole('button', { name: 'Rejouer 1 tâche sûre…' });
    expect(screen.queryByRole('button', { name: /Rejouer les 3/ })).toBeNull();
    await user.click(bouton);
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(within(recap).getByTestId('non-sures-laissees')).toHaveTextContent('2 tâches non sûres seront laissées');
    const verbe = within(recap).getByTestId('recapitulatif-confirmer');
    expect(verbe).toBeDisabled();
    await user.type(within(recap).getByTestId('recapitulatif-phrase'), 'REJOUER');
    expect(verbe).toBeEnabled();
    await user.click(verbe);
    await waitFor(() => expect(api.appels(TOUT)).toHaveLength(1));
    expect(await screen.findByTestId('resultat-du-lot')).toHaveTextContent('1 tâche rejouée, 2 non sûres laissées.');
  });

  it('une tâche hors catalogue (`unknown`) se traite comme non sûre : comptée laissée, jamais « Rejouer » nu', async () => {
    const INCONNUE: FailedJobGroup = { ...RESUME, type: 'Vendor\\Package\\SomeJob', key: null, domain: null, replay: 'unknown', latest_ids: [30] };
    api.sur('GET', GROUPES, groupes([RESUME_SUR, INCONNUE])).sur('GET', detail(30), { data: echec(30, INCONNUE) });
    const user = userEvent.setup();
    monter();
    expect(await screen.findByRole('button', { name: 'Rejouer 1 tâche sûre…' })).toBeInTheDocument();
    const ligne = screen.getByTestId('type-SomeJob');
    expect(ligne).toHaveTextContent('SomeJob');
    expect(within(ligne).getByTestId('rejeu-non-sur')).toHaveTextContent('Hors catalogue');
    await ouvrir(user, 'SomeJob', 30);
    expect(screen.queryByRole('button', { name: 'Rejouer…' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Rejouer quand même…' })).toBeInTheDocument();
  });

  it('le détail : exception et contenu ENTIERS, avec l’avertissement de l’API', async () => {
    servir();
    const user = userEvent.setup();
    monter();
    await ouvrir(user, 'lease_late_fees', 12);
    expect(await screen.findByTestId('failed-job-exception')).toHaveTextContent(EXCEPTION.replace(/\s+/g, ' ').trim());
    expect(screen.getByTestId('failed-job-exception').textContent!.length).toBeGreaterThan(1024);
    expect(screen.getByTestId('failed-job-payload').textContent!.length).toBeGreaterThan(3000);
    expect(screen.getByText('Payload complet potentiellement sensible.')).toBeInTheDocument();
  });

  it('second facteur : un refus `two_factor_step_up_required` ouvre la boîte de code, puis le geste est rejoué', async () => {
    servir();
    let n = 0;
    api
      .sur('POST', rejeu(20), () => {
        n += 1;
        if (n === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
        return { data: { retried: true } };
      })
      .sur('POST', STEP_UP, { data: { valid_until: '2026-12-03T10:10:00Z' } });
    const user = userEvent.setup();
    monter();
    await ouvrir(user, 'notification_digest', 20);
    await user.click(screen.getByRole('button', { name: 'Rejouer…' }));
    await user.click(within(await screen.findByTestId('recapitulatif-du-geste')).getByTestId('recapitulatif-confirmer'));
    await user.type(await screen.findByLabelText('Code à 6 chiffres'), '123456');
    await user.click(screen.getByRole('button', { name: 'Confirmer' }));
    await waitFor(() => expect(n).toBe(2));
  });

  it('« Une par une » : la liste à plat, paginée', async () => {
    servir();
    api.sur('GET', LISTE, (appel) => ({
      data: [echec(appel.requete.get('page') === '2' ? 11 : 12, FRAIS)],
      meta: { total: 2, current_page: Number(appel.requete.get('page') ?? 1), last_page: 2, per_page: 20 },
    }));
    const user = userEvent.setup();
    monter();
    await user.click(await screen.findByRole('button', { name: 'Une par une' }));
    expect(await screen.findByTestId('failed-job-12')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /suivante|Suivant/i }));
    expect(await screen.findByTestId('failed-job-11')).toBeInTheDocument();
  });
});

describe('Tâches en échec — téléphone (AC6)', () => {
  it('toucher un type ouvre la feuille ; ni « Tout rejouer » ni « Supprimer » ; une tâche `unsafe` sans rejeu', async () => {
    telephone(true);
    servir();
    const user = userEvent.setup();
    monter();
    await user.click(await screen.findByTestId('type-lease_late_fees'));
    expect(await screen.findByTestId('detail-d-echec')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rejouer/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Supprimer/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /tâches? sûres?…/ })).toBeNull();
    expect(screen.getByText(/à faire depuis le bureau/)).toBeInTheDocument();
  });

  it('une tâche sûre : « Rejouer cette tâche » dans la feuille', async () => {
    telephone(true);
    servir();
    const user = userEvent.setup();
    monter();
    await user.click(await screen.findByTestId('type-notification_digest'));
    expect(await screen.findByRole('button', { name: 'Rejouer cette tâche' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Supprimer/ })).toBeNull();
  });
});

describe('Tâches en échec — vide et panne (AC8)', () => {
  it('le filtre « File » : une file part en `filter[queue]`, « Toutes » le retire', async () => {
    servir();
    const user = userEvent.setup();
    monter();
    await screen.findByTestId('type-lease_late_fees');
    const derniere = () => api.appels(GROUPES).at(-1)?.requete.get('filter[queue]') ?? null;
    expect(derniere()).toBeNull();
    await user.click(screen.getByRole('combobox', { name: 'File' }));
    await user.click(await screen.findByRole('option', { name: 'Paiements' }));
    await waitFor(() => expect(derniere()).toBe('payments'));
    await user.click(screen.getByRole('combobox', { name: 'File' }));
    await user.click(await screen.findByRole('option', { name: 'Toutes' }));
    // Retour à la lecture sans filtre, déjà en cache : aucune requête ne part avec une file, sentinelle comprise.
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'File' })).toHaveTextContent('Toutes'));
    await api.auRepos();
    expect(api.appels(GROUPES).map((a) => a.requete.get('filter[queue]'))).toEqual([null, 'payments']);
  });

  it('aucune : « Aucune tâche en échec. »', async () => {
    servir([]);
    monter();
    expect(await screen.findByText('Aucune tâche en échec.')).toBeInTheDocument();
    expect(screen.getByText('Les files tournent sans erreur.')).toBeInTheDocument();
  });

  it('500 : état gris, « Réessayer », aucun « 0 », jamais « Aucune tâche »', async () => {
    api.sur('GET', GROUPES, () => {
      throw new ApiError(500, { message: 'Server Error' });
    });
    monter();
    expect(await screen.findByTestId('lecture-indisponible')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.queryByText(/Aucune tâche/)).toBeNull();
    expect(screen.queryAllByText(/^\s*0\s*$/)).toEqual([]);
  });
});
