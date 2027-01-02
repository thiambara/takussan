import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { useQuery } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import en from '@/messages/en.json';
import fr from '@/messages/fr.json';
import wo from '@/messages/wo.json';
import { ApiError } from '@/lib/api';
import { autorisationDepuis, consolePour } from '@/lib/navigation/inventaire-console';
import type { AlerteDeclenchee, RegleDAlerte } from '@/lib/queries/alertes';
import { queueCountQueryOptions } from '@/lib/queries/super-admin-queues';
import { PLATFORM_ABILITIES, type PlatformAbilities, type PlatformAbility } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { JournalDesAlertes } from '../JournalDesAlertes';
import { ReglesDesAlertes } from '../ReglesDesAlertes';
import { partirDuJour } from '@/test/jour-de-depart';

partirDuJour();

/**
 * TCK-3039 (ADR-0142 § 7) — la page « Alertes » à deux onglets : le journal des déclenchements (lu par niveau,
 * « Marquer vu » au super_admin), les règles (super_admin seul), le dialogue par canal, le téléphone. Remplace
 * `Alerts.test.tsx` et les deux cas d'alerte de `gestes-refuses.p228-04.test.tsx` (ADR-0140).
 */
let chemin = '/super-admin/alerts';
vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => chemin };
});

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };

/** Le jugement d'un niveau, comme `usePlatformAbilities().can` le rend. */
function peutPour(gestes: PlatformAbilities) {
  const porte = new Set(gestes.abilities);
  return autorisationDepuis((geste?: PlatformAbility) => (geste === undefined ? gestes.level === 'super_admin' : porte.has(geste)));
}

const SECRET_DISCORD = 'https://discord.com/api/webhooks/1180/ultra-secret-token';
const SLACK = 'https://hooks.slack.com/services/T0/B0/xyz';

const maintenant = Date.now();
const ilYa = (minutes: number) => new Date(maintenant - minutes * 60_000).toISOString();

function alerte(partiel: Partial<AlerteDeclenchee> & Pick<AlerteDeclenchee, 'id' | 'event'>): AlerteDeclenchee {
  return {
    family: 'exploitation',
    is_state: false,
    state: 'to_see',
    triggered_at: ilYa(12),
    acknowledged_at: null,
    acknowledged_by: null,
    resolved_at: null,
    resolution: null,
    subject: null,
    actor: null,
    detail: {},
    deliveries: [],
    ...partiel,
  };
}

function jeuDAlertes(): AlerteDeclenchee[] {
  return [
    alerte({
      id: 1,
      event: 'ops_failed_jobs_spike',
      is_state: true,
      detail: { failed_jobs_1h: 47, threshold: 20 },
      deliveries: [
        { channel: 'email', recipient_label: 'ops@takussan.sn', status: 'sent', error_code: null, sent_at: ilYa(12) },
        // L'API ne rend que l'hôte ; un test qui le doublerait d'une URL vérifierait que la page ne l'affiche pas.
        { channel: 'discord', recipient_label: 'discord.com', status: 'failed', error_code: 'http_404', sent_at: null },
      ],
    }),
    alerte({
      id: 2,
      event: 'ops_health_degraded',
      is_state: true,
      state: 'resolved',
      triggered_at: ilYa(90),
      resolved_at: '2026-12-03T14:20:00.000000Z',
      resolution: 'auto',
      detail: { status: 'degraded', failing: { sms: 'degraded' } },
    }),
    alerte({
      id: 3,
      event: 'super_admin_agency_suspended',
      family: 'securite',
      state: 'seen',
      triggered_at: ilYa(60 * 30),
      acknowledged_at: '2026-12-02T14:05:00.000000Z',
      acknowledged_by: { id: 9, name: 'Mariama Diallo' },
      subject: { type: 'agency', id: 4, label: 'Ziguinchor Logis' },
    }),
  ];
}

function regle(partiel: Partial<RegleDAlerte> & Pick<RegleDAlerte, 'id' | 'event'>): RegleDAlerte {
  return {
    event_known: true,
    channels: ['email'],
    recipients: { emails: ['ops@takussan.sn'], webhooks: [] },
    is_active: true,
    last_triggered_at: null,
    failure_count: 0,
    last_fired_at: null,
    last_failure: null,
    ...partiel,
  };
}

const CATALOGUE_FAMILIES = { ops_failed_jobs_spike: 'exploitation', super_admin_payout_approved: 'argent', webhook_processing_failed: 'exploitation' } as const;

const api = doublerLApi();

/** Le serveur : un journal à états, un acquittement qui le modifie, un `summary` qui le compte. */
function servirLeJournal(alertes = jeuDAlertes()) {
  const etat = { alertes };
  api.sur('GET', '/api/admin/alert-triggers', (appel) => {
    const filtreEtat = appel.requete.get('filter[state]');
    const famille = appel.requete.get('filter[family]');
    const lignes = etat.alertes.filter((a) => (!filtreEtat || a.state === filtreEtat) && (!famille || a.family === famille));
    const parPage = Number(appel.requete.get('per_page') ?? 20);
    return { data: lignes.slice(0, parPage), meta: { total: lignes.length, current_page: 1, last_page: 1, per_page: parPage } };
  });
  api.sur('GET', '/api/admin/alert-triggers/summary', () => ({
    data: { to_see: etat.alertes.filter((a) => a.state === 'to_see').length, latest: null },
  }));
  api.sur('POST', /^\/api\/admin\/alert-triggers\/\d+\/acknowledge$/, (appel) => {
    const id = Number(appel.chemin.split('/')[4]);
    etat.alertes = etat.alertes.map((a) =>
      a.id === id ? { ...a, state: 'seen', acknowledged_at: new Date().toISOString(), acknowledged_by: { id: 1, name: 'Pape Ndiaye' } } : a,
    );
    return { data: etat.alertes.find((a) => a.id === id) };
  });
  return etat;
}

function servirLesRegles(regles: RegleDAlerte[]) {
  const etat = { regles };
  api.sur('GET', '/api/admin/alert-rules', () => ({
    data: etat.regles,
    catalogue: Object.keys(CATALOGUE_FAMILIES),
    catalogue_families: CATALOGUE_FAMILIES,
  }));
  api.sur('PATCH', /^\/api\/admin\/alert-rules\/\d+$/, (appel) => {
    const id = Number(appel.chemin.split('/').pop());
    etat.regles = etat.regles.map((r) => (r.id === id ? { ...r, ...(appel.corps as object) } : r));
    return { data: etat.regles.find((r) => r.id === id) };
  });
  api.sur('POST', '/api/admin/alert-rules', (appel) => ({ data: { id: 99, ...(appel.corps as object) } }), 201);
  return etat;
}

/** Le compteur de la colonne : la lecture que fait la coque pour l'entrée « Alertes » (`entree.compteur`). */
function CompteurDeLaColonne() {
  const { data } = useQuery(queueCountQueryOptions('alerts-to-see'));
  return <output data-testid="compteur-colonne">{data ?? '…'}</output>;
}

const monter = (ui: React.ReactElement, gestes: PlatformAbilities) =>
  rendre(
    <ToastProvider>
      {ui}
      <CompteurDeLaColonne />
    </ToastProvider>,
    { compte: { utilisateur: { id: 1, roles: [] } }, gestes },
  );

/** Au téléphone : la requête `(width < 48rem)` répond vrai. */
function auTelephone() {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query.includes('48rem'),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  chemin = '/super-admin/alerts';
});

describe('AC1 — viewer : « Déclenchées » seul, en lecture, sans rien demander aux règles', () => {
  it('lit le journal, dit « En lecture seule. », n’offre aucun geste et ne touche jamais `alert-rules`', async () => {
    servirLeJournal();
    monter(<JournalDesAlertes />, VIEWER);

    expect(await screen.findByText('Rafale d’échecs de tâches')).toBeInTheDocument();
    expect(screen.getByText('Ce qui a sonné, et qui est prévenu. En lecture seule.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Marquer vu' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tout marquer vu' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Règles/ })).toBeNull();
    await waitFor(() => expect(screen.getByTestId('compteur-colonne')).toHaveTextContent('1'));

    await api.auRepos();
    expect(api.appels('/api/admin/alert-rules')).toEqual([]);
  });

  it('l’entrée « Alertes » est dans la colonne du viewer, sa pastille lit `summary`', () => {
    const entree = consolePour(peutPour(VIEWER)).flatMap((f) => f.entrees).find((e) => e.id === 'alertes');
    expect(entree?.compteur).toBe('alerts-to-see');
    expect(entree?.onglets?.map((o) => o.href)).toEqual(['/super-admin/alerts']);
    expect(queueCountQueryOptions('alerts-to-see').queryKey).toEqual(['super-admin', 'alert-triggers', 'summary', 'to-see']);
  });
});

describe('AC2, AC3 — super_admin : « Marquer vu », « Réglée à », les filtres', () => {
  it('« Marquer vu » envoie l’acquittement, la ligne passe « Vu », la pastille de la colonne baisse de 1', async () => {
    servirLeJournal();
    servirLesRegles([]);
    const user = userEvent.setup();
    monter(<JournalDesAlertes />, SUPER);

    const ligne = await screen.findByTestId('alerte-1');
    await waitFor(() => expect(screen.getByTestId('compteur-colonne')).toHaveTextContent('1'));
    // Les deux onglets, des routes : « Déclenchées » courant, « Règles » à côté.
    expect(screen.getByRole('link', { name: /^Déclenchées/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /^Règles/ })).toHaveAttribute('href', '/super-admin/alerts/rules');
    await user.click(within(ligne).getByRole('button', { name: 'Marquer vu' }));

    await waitFor(() => expect(screen.getByTestId('alerte-1')).toHaveAttribute('data-etat', 'seen'));
    expect(within(screen.getByTestId('alerte-1')).getByText('Vu')).toBeInTheDocument();
    expect(api.appels('/api/admin/alert-triggers/1/acknowledge').map((a) => a.methode)).toEqual(['POST']);
    await waitFor(() => expect(screen.getByTestId('compteur-colonne')).toHaveTextContent('0'));
  });

  it('une alerte d’état résolue se dit « Réglée à HH:MM » et sort du filtre « À voir »', async () => {
    servirLeJournal();
    servirLesRegles([]);
    const user = userEvent.setup();
    monter(<JournalDesAlertes />, SUPER);

    expect(within(await screen.findByTestId('alerte-2')).getByText('Réglée à 14:20')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^À voir/ }));

    await waitFor(() => expect(screen.queryByTestId('alerte-2')).toBeNull());
    expect(screen.getByTestId('alerte-1')).toBeInTheDocument();
    expect(api.appels('/api/admin/alert-triggers').some((a) => a.requete.get('filter[state]') === 'to_see')).toBe(true);
  });

  it('« Vu » nomme qui l’a vu, et le lien vers l’objet ne mène qu’à une page ouverte', async () => {
    servirLeJournal();
    servirLesRegles([]);
    monter(<JournalDesAlertes />, SUPER);
    const vue = await screen.findByTestId('alerte-3');
    expect(within(vue).getByText(/Vu par Mariama Diallo à 14:05/)).toBeInTheDocument();
    expect(within(vue).getByRole('link', { name: /Voir l’agence/ })).toHaveAttribute('href', '/super-admin/agencies/4');
    expect(within(screen.getByTestId('alerte-1')).getByRole('link', { name: /Voir les tâches/ })).toHaveAttribute('href', '/super-admin/system/jobs');
  });

  it('viewer : pas de lien vers les tâches (page réservée au super_admin), la santé oui', async () => {
    servirLeJournal();
    monter(<JournalDesAlertes />, VIEWER);
    expect(await screen.findByTestId('alerte-1')).toBeInTheDocument();
    expect(within(screen.getByTestId('alerte-1')).queryByRole('link')).toBeNull();
    expect(within(screen.getByTestId('alerte-2')).getByRole('link', { name: /Voir la santé/ })).toBeInTheDocument();
  });
});

describe('AC7 — aucune URL de webhook dans le journal ni dans le panneau', () => {
  it('l’envoi Discord se nomme par son canal, et sa raison d’échec se dit', async () => {
    servirLeJournal();
    servirLesRegles([regle({ id: 5, event: 'ops_failed_jobs_spike', channels: ['discord'], recipients: { webhooks: [SECRET_DISCORD] } })]);
    const user = userEvent.setup();
    monter(<JournalDesAlertes />, SUPER);

    const ligne = await screen.findByTestId('alerte-1');
    expect(within(ligne).getByText('ops@takussan.sn, Discord')).toBeInTheDocument();
    await user.click(within(ligne).getByRole('button', { name: /Rafale d’échecs de tâches/ }));
    const envois = await screen.findByTestId('envois-de-l-alerte');
    expect(within(envois).getByText('l’adresse du webhook Discord est introuvable')).toBeInTheDocument();

    expect(document.body.innerHTML).not.toContain('discord.com/api/webhooks');
    expect(document.body.innerHTML).not.toContain('ultra-secret-token');
  });
});

describe('AC4 — l’interrupteur, et une modification qui ne réactive pas', () => {
  it('l’interrupteur envoie `PATCH {is_active: false}` et la ligne prend « Désactivée »', async () => {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    servirLesRegles([regle({ id: 7, event: 'ops_failed_jobs_spike' })]);
    const user = userEvent.setup();
    monter(<ReglesDesAlertes />, SUPER);

    await user.click(await screen.findByRole('switch', { name: /Rafale d’échecs de tâches/ }));

    await waitFor(() => expect(within(screen.getByTestId('regle-7')).getByText('Désactivée')).toBeInTheDocument());
    expect(api.appels('/api/admin/alert-rules/7').map((a) => [a.methode, a.corps])).toEqual([['PATCH', { is_active: false }]]);
  });

  it('« Modifier » puis « Enregistrer » sur une règle désactivée n’envoie pas `is_active`', async () => {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    servirLesRegles([regle({ id: 8, event: 'ops_failed_jobs_spike', is_active: false })]);
    const user = userEvent.setup();
    monter(<ReglesDesAlertes />, SUPER);

    await user.click(await screen.findByRole('button', { name: 'Modifier la règle : Rafale d’échecs de tâches' }));
    const dialogue = within(await screen.findByTestId('dialogue-de-regle'));
    await user.type(dialogue.getByLabelText('Adresses e-mail'), 'astreinte@takussan.sn ');
    await user.click(dialogue.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(api.appels('/api/admin/alert-rules/8')).toHaveLength(1));
    expect(api.appels('/api/admin/alert-rules/8')[0].corps).not.toHaveProperty('is_active');
  });

  it('« Échecs d’envoi » explique le dernier refus, tiré de `last_failure`', async () => {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    servirLesRegles([
      regle({
        id: 9,
        event: 'webhook_processing_failed',
        channels: ['discord'],
        recipients: { webhooks: [SECRET_DISCORD] },
        failure_count: 2,
        last_failure: { at: '2026-11-08T10:00:00.000000Z', channel: 'discord', recipient_label: 'discord.com', error_code: 'http_404' },
      }),
    ]);
    monter(<ReglesDesAlertes />, SUPER);

    const echecs = await screen.findByTestId('echecs-9');
    expect(echecs).toHaveTextContent(/2 envois refusés, le dernier le 8 nov\. : l’adresse du webhook Discord est introuvable/);
    // La table nomme le canal, jamais l'URL.
    expect(within(screen.getByTestId('regle-9')).getByText('Discord', { selector: 'td' })).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain('ultra-secret-token');
  });
});

describe('TCK-3448 — une règle sur un événement sorti du catalogue', () => {
  const RETIREE = regle({ id: 11, event: 'ops_ancien_evenement', event_known: false });
  const MENTION = 'Événement retiré : cette règle ne sonnera plus.';

  it('la table le dit à la place de la famille, sans « Tester » ; couper, modifier et supprimer restent', async () => {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    servirLesRegles([RETIREE, regle({ id: 12, event: 'ops_failed_jobs_spike' })]);
    monter(<ReglesDesAlertes />, SUPER);

    const morte = within(await screen.findByTestId('regle-11'));
    expect(morte.getByText(MENTION)).toBeInTheDocument();
    expect(morte.queryByText('Sécurité')).toBeNull();
    expect(morte.queryByRole('button', { name: 'Tester' })).toBeNull();
    expect(morte.getByRole('switch')).toBeEnabled();
    expect(morte.getByRole('button', { name: /^Modifier la règle/ })).toBeEnabled();
    expect(morte.getByRole('button', { name: /^Supprimer/ })).toBeEnabled();

    const vivante = within(screen.getByTestId('regle-12'));
    expect(vivante.queryByText(MENTION)).toBeNull();
    expect(vivante.getByRole('button', { name: 'Tester' })).toBeEnabled();
  });

  it('le dialogue n’offre pas le test ; choisir un événement du catalogue la répare', async () => {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    servirLesRegles([RETIREE]);
    const user = userEvent.setup();
    monter(<ReglesDesAlertes />, SUPER);

    await user.click(await screen.findByRole('button', { name: /^Modifier la règle/ }));
    const dialogue = within(await screen.findByTestId('dialogue-de-regle'));
    expect(dialogue.getByText(MENTION)).toBeInTheDocument();
    expect(dialogue.queryByRole('button', { name: 'Envoyer un test à ces destinataires' })).toBeNull();
    expect(dialogue.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();

    await user.click(dialogue.getByRole('combobox', { name: 'Événement' }));
    await user.click(await screen.findByRole('option', { name: 'Rafale d’échecs de tâches' }));
    expect(dialogue.queryByText(MENTION)).toBeNull();
    await user.click(dialogue.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(api.appels('/api/admin/alert-rules/11')).toHaveLength(1));
    expect(api.appels('/api/admin/alert-rules/11')[0].corps).toMatchObject({ event: 'ops_failed_jobs_spike' });
  });

  it('au téléphone, la mention se lit aussi', async () => {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    servirLesRegles([RETIREE]);
    auTelephone();
    monter(<ReglesDesAlertes />, SUPER);
    expect(within(await screen.findByTestId('regles-telephone')).getByText(MENTION)).toBeInTheDocument();
  });
});

describe('AC5 — le dialogue par canal', () => {
  it('Slack fait paraître son adresse seule ; une adresse invalide bloque ; l’envoi range les URL et les adresses', async () => {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    servirLesRegles([regle({ id: 1, event: 'ops_failed_jobs_spike' })]);
    const user = userEvent.setup();
    monter(<ReglesDesAlertes />, SUPER);

    await user.click(await screen.findByRole('button', { name: 'Nouvelle règle' }));
    const dialogue = await screen.findByTestId('dialogue-de-regle');
    const enregistrer = within(dialogue).getByRole('button', { name: 'Enregistrer' });

    await user.click(within(dialogue).getByRole('switch', { name: 'Slack' }));
    expect(within(dialogue).getByLabelText('Adresse du webhook Slack')).toBeInTheDocument();
    expect(within(dialogue).queryByLabelText('Adresse du webhook Discord')).toBeNull();

    await user.type(within(dialogue).getByLabelText('Adresses e-mail'), 'pas-une-adresse ');
    expect(within(dialogue).getByTestId('jeton-email')).toHaveAttribute('data-valide', 'non');
    expect(enregistrer).toBeDisabled();

    await user.click(within(dialogue).getByRole('button', { name: 'Retirer pas-une-adresse' }));
    await user.type(within(dialogue).getByLabelText('Adresses e-mail'), 'ops@takussan.sn ');
    await user.click(within(dialogue).getByRole('switch', { name: 'Discord' }));
    await user.type(within(dialogue).getByLabelText('Adresse du webhook Slack'), SLACK);
    await user.type(within(dialogue).getByLabelText('Adresse du webhook Discord'), SECRET_DISCORD);
    expect(enregistrer).toBeEnabled();
    await user.click(enregistrer);

    await waitFor(() => expect(api.appels('/api/admin/alert-rules').filter((a) => a.methode === 'POST')).toHaveLength(1));
    expect(api.appels('/api/admin/alert-rules').find((a) => a.methode === 'POST')?.corps).toEqual({
      event: 'ops_failed_jobs_spike',
      channels: ['email', 'slack', 'discord'],
      recipients: { emails: ['ops@takussan.sn'], webhooks: [SLACK, SECRET_DISCORD] },
      is_active: true,
    });
  });

  it('une URL Slack dans le champ Discord est refusée avant l’envoi ; sans canal, « Enregistrer » est éteint', async () => {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    servirLesRegles([regle({ id: 1, event: 'ops_failed_jobs_spike' })]);
    const user = userEvent.setup();
    monter(<ReglesDesAlertes />, SUPER);

    await user.click(await screen.findByRole('button', { name: 'Nouvelle règle' }));
    const dialogue = await screen.findByTestId('dialogue-de-regle');
    await user.click(within(dialogue).getByRole('switch', { name: 'Discord' }));
    await user.type(within(dialogue).getByLabelText('Adresse du webhook Discord'), SLACK);
    expect(within(dialogue).getByText(/Ce n’est pas une adresse de webhook Discord/)).toBeInTheDocument();
    expect(within(dialogue).getByRole('button', { name: 'Enregistrer' })).toBeDisabled();

    await user.click(within(dialogue).getByRole('switch', { name: 'Discord' }));
    await user.click(within(dialogue).getByRole('switch', { name: 'E-mail' }));
    expect(within(dialogue).getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  });

  it('une règle à deux webhooks Slack et un hôte inconnu ne perd aucune URL en modification', async () => {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    const autre = 'https://example.org/hook';
    const slack2 = 'https://hooks.slack.com/services/T0/B1/abc';
    servirLesRegles([regle({ id: 3, event: 'ops_failed_jobs_spike', channels: ['slack'], recipients: { emails: [], webhooks: [SLACK, slack2, autre] } })]);
    const user = userEvent.setup();
    monter(<ReglesDesAlertes />, SUPER);

    await user.click(await screen.findByRole('button', { name: /^Modifier la règle/ }));
    const dialogue = within(await screen.findByTestId('dialogue-de-regle'));
    await user.click(dialogue.getByRole('switch', { name: 'E-mail' }));
    await user.type(dialogue.getByLabelText('Adresses e-mail'), 'ops@takussan.sn ');
    await user.click(dialogue.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(api.appels('/api/admin/alert-rules/3')).toHaveLength(1));
    expect((api.appels('/api/admin/alert-rules/3')[0].corps as { recipients: unknown }).recipients).toEqual({ emails: ['ops@takussan.sn'], webhooks: [SLACK, slack2, autre] });
  });

  it('« Envoyer un test » sur une règle enregistrée : « Test envoyé », ou le refus de l’API', async () => {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    servirLesRegles([regle({ id: 4, event: 'ops_failed_jobs_spike' })]);
    api.refuser('POST', '/api/admin/alert-rules/4/test', 422, { message: 'Refusé par l’API' });
    const user = userEvent.setup();
    monter(<ReglesDesAlertes />, SUPER);

    await user.click(await screen.findByRole('button', { name: /^Modifier la règle/ }));
    const dialogue = await screen.findByTestId('dialogue-de-regle');
    await user.click(within(dialogue).getByRole('button', { name: 'Envoyer un test à ces destinataires' }));
    expect(await within(dialogue).findByRole('alert')).toHaveTextContent('Test refusé : Refusé par l’API');
  });
});

describe('Pas de régression (TCK-600, TCK-2216) — tester, supprimer, catalogue', () => {
  it('« Tester » dit « Test envoyé » ; un refus se dit sous le bouton', async () => {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    servirLesRegles([regle({ id: 1, event: 'ops_failed_jobs_spike' }), regle({ id: 2, event: 'super_admin_payout_approved' })]);
    api.sur('POST', '/api/admin/alert-rules/1/test', { data: { queued: true } });
    api.refuser('POST', '/api/admin/alert-rules/2/test', 422, { message: 'Refusé par l’API' });
    const user = userEvent.setup();
    monter(<ReglesDesAlertes />, SUPER);

    await user.click(within(await screen.findByTestId('regle-1')).getByRole('button', { name: 'Tester' }));
    expect(await within(screen.getByTestId('regle-1')).findByRole('button', { name: 'Test envoyé' })).toBeInTheDocument();
    await user.click(within(screen.getByTestId('regle-2')).getByRole('button', { name: 'Tester' }));
    expect(await within(screen.getByTestId('regle-2')).findByRole('alert')).toHaveTextContent('Refusé par l’API');
  });

  it('la suppression exige « SUPPRIMER », et son refus se dit dans la modale', async () => {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    servirLesRegles([regle({ id: 1, event: 'ops_failed_jobs_spike' })]);
    api.refuser('DELETE', '/api/admin/alert-rules/1', 422, { message: 'Refusé par l’API' });
    const user = userEvent.setup();
    monter(<ReglesDesAlertes />, SUPER);

    await user.click(await screen.findByRole('button', { name: /^Supprimer — / }));
    expect(screen.getByTestId('confirm-action-submit')).toBeDisabled();
    await user.type(screen.getByTestId('confirm-action-input'), 'SUPPRIMER');
    await user.click(screen.getByTestId('confirm-action-submit'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Refusé par l’API');
  });

  describe('P306.02 — le focus après une suppression', () => {
    const TROIS = [regle({ id: 1, event: 'ops_failed_jobs_spike' }), regle({ id: 2, event: 'super_admin_payout_approved' }), regle({ id: 3, event: 'webhook_processing_failed' })];
    const modifier = (id: number) => within(screen.getByTestId(`regle-${id}`)).getByRole('button', { name: /^Modifier/ });

    async function supprimer(id: number, depart: RegleDAlerte[]) {
      chemin = '/super-admin/alerts/rules';
      servirLeJournal();
      const etat = { regles: depart };
      api.sur('GET', '/api/admin/alert-rules', () => ({ data: etat.regles, catalogue: [], catalogue_families: CATALOGUE_FAMILIES }));
      api.sur('DELETE', `/api/admin/alert-rules/${id}`, () => {
        etat.regles = etat.regles.filter((r) => r.id !== id);
        return {};
      });
      const user = userEvent.setup();
      monter(<ReglesDesAlertes />, SUPER);
      await user.click(within(await screen.findByTestId(`regle-${id}`)).getByRole('button', { name: /^Supprimer — / }));
      await user.type(screen.getByTestId('confirm-action-input'), 'SUPPRIMER');
      return user;
    }

    it.each([
      ['la suivante', 2, 3],
      ['la précédente, pour la dernière', 3, 2],
    ])('va à %s, sur « Modifier »', async (_cas, id, voisine) => {
      const user = await supprimer(id, TROIS);
      await user.click(screen.getByTestId('confirm-action-submit'));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await waitFor(() => expect(modifier(voisine)).toHaveFocus());
      expect(screen.queryByTestId(`regle-${id}`)).toBeNull();
    });

    it('va à « Nouvelle règle » quand la liste est vide', async () => {
      const user = await supprimer(1, [TROIS[0]!]);
      await user.click(screen.getByTestId('confirm-action-submit'));
      await screen.findByTestId('aucune-regle');
      await waitFor(() => expect(screen.getAllByRole('button', { name: 'Nouvelle règle' })[0]).toHaveFocus());
    });

    it('annulé, revient au bouton d’origine', async () => {
      const user = await supprimer(2, TROIS);
      await user.click(screen.getByRole('button', { name: 'Annuler' }));
      await waitFor(() => expect(within(screen.getByTestId('regle-2')).getByRole('button', { name: /^Supprimer — / })).toHaveFocus());
    });
  });

  it('chaque événement alertable de l’API a un libellé et une phrase, dans les trois langues', () => {
    const source = readFileSync(join(process.cwd(), '..', 'takussan-api', 'app', 'Domain', 'Alerts', 'AlertableEvents.php'), 'utf8');
    const corps = /function keys\(\)[\s\S]*?return \[([\s\S]*?)\];/.exec(source)?.[1] ?? '';
    const cles = [...corps.matchAll(/^\s*'([a-z0-9_]+)',/gm)].map((m) => m[1]).sort();
    expect(cles.length).toBeGreaterThan(20);
    for (const dictionnaire of [fr, en, wo]) {
      expect(Object.keys(dictionnaire.superAdmin.alerts.events).sort()).toEqual(cles);
      expect(Object.keys(dictionnaire.superAdmin.alerts.phrases).sort()).toEqual(cles);
    }
    // La rafale suit le seuil du code (`FAILED_JOBS_SPIKE_THRESHOLD`), pas la maquette.
    expect(fr.superAdmin.alerts.phrases.ops_failed_jobs_spike).toBe('20 échecs de tâches ou plus en une heure.');
    expect(source.length).toBeGreaterThan(0);
  });
});

describe('AC6 — au téléphone', () => {
  it('« Déclenchées » en cartes : « Marquer vu » et le lien vers l’objet en cibles de 44 px', async () => {
    auTelephone();
    servirLeJournal();
    servirLesRegles([]);
    monter(<JournalDesAlertes />, SUPER);

    const carte = (await screen.findAllByTestId('carte-alerte')).find((c) => c.dataset.etat === 'to_see');
    expect(carte).toBeDefined();
    const bouton = within(carte as HTMLElement).getByRole('button', { name: 'Marquer vu' });
    const lien = within(carte as HTMLElement).getByRole('link', { name: 'Voir les tâches' });
    expect(bouton.className).toMatch(/\bh-11\b/);
    expect(lien.className).toMatch(/\bh-11\b/);
    expect(screen.queryByTestId('journal-des-alertes')).toBeNull();
  });

  it('« Règles » se lit sans édition : ni « Nouvelle règle », ni crayon, ni corbeille', async () => {
    auTelephone();
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    servirLesRegles([regle({ id: 1, event: 'ops_failed_jobs_spike', is_active: false })]);
    monter(<ReglesDesAlertes />, SUPER);

    const liste = await screen.findByTestId('regles-telephone');
    expect(within(liste).getByText('Rafale d’échecs de tâches')).toBeInTheDocument();
    expect(within(liste).getByText('Désactivée')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nouvelle règle/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Modifier/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Supprimer/ })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
  });
});

describe('le refus de l’API reste dans le flux (`ApiError`)', () => {
  it('une panne du journal rend « indisponible » et « Réessayer », sans le message de l’API', async () => {
    api.refuser('GET', '/api/admin/alert-triggers', 500, { message: 'boom' });
    api.sur('GET', '/api/admin/alert-triggers/summary', { data: { to_see: 0, latest: null } });
    monter(<JournalDesAlertes />, VIEWER);
    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.queryByText('boom')).toBeNull();
    expect(ApiError).toBeDefined();
  });
});

describe('P330.04 — le dialogue relit la règle à l’ouverture et n’envoie que ce qui change', () => {
  const ASTREINTE = { emails: ['ops@takussan.sn', 'astreinte@takussan.sn'], webhooks: [] };

  async function monterLesRegles() {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    const serveur = servirLesRegles([regle({ id: 5, event: 'ops_failed_jobs_spike' })]);
    const user = userEvent.setup();
    const { client } = monter(<ReglesDesAlertes />, SUPER);
    const modifier = await screen.findByRole('button', { name: /^Modifier la règle/ });
    const changerAilleurs = () => {
      serveur.regles = [regle({ id: 5, event: 'ops_failed_jobs_spike', recipients: ASTREINTE })];
    };
    const ouvrir = async () => {
      await user.click(modifier);
      return within(await screen.findByTestId('dialogue-de-regle'));
    };
    return { user, client, changerAilleurs, ouvrir };
  }

  it('l’adresse ajoutée par un collègue se voit, et survit à l’ajout d’un canal avec son webhook', async () => {
    const { user, changerAilleurs, ouvrir } = await monterLesRegles();
    changerAilleurs();
    const dialogue = await ouvrir();
    expect(await dialogue.findByText('astreinte@takussan.sn')).toBeInTheDocument();

    await user.click(dialogue.getByRole('switch', { name: 'Slack' }));
    await user.type(dialogue.getByLabelText('Adresse du webhook Slack'), SLACK);
    await user.click(dialogue.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(api.appels('/api/admin/alert-rules/5')).toHaveLength(1));
    expect(api.appels('/api/admin/alert-rules/5')[0].corps).toEqual({ channels: ['email', 'slack'], recipients: { ...ASTREINTE, webhooks: [SLACK] } });
  });

  it('les adresses touchées ici et changées ailleurs : la saisie reste, l’écran dit la version et propose d’en repartir', async () => {
    const { user, client, changerAilleurs, ouvrir } = await monterLesRegles();
    const dialogue = await ouvrir();
    await user.type(dialogue.getByLabelText('Adresses e-mail'), 'nuit@takussan.sn ');
    expect(dialogue.queryByText(/Ce réglage a changé/)).toBeNull();

    changerAilleurs();
    await client.refetchQueries({ queryKey: ['super-admin', 'alert-rules'] });
    expect(await dialogue.findByText(/Ce réglage a changé pendant que la fenêtre était ouverte/)).toHaveTextContent('astreinte@takussan.sn');
    expect(dialogue.getByText('nuit@takussan.sn')).toBeInTheDocument();

    await user.click(dialogue.getByRole('button', { name: 'Repartir de la version enregistrée' }));
    expect(dialogue.queryByText('nuit@takussan.sn')).toBeNull();
    expect(dialogue.getByText('astreinte@takussan.sn')).toBeInTheDocument();
    expect(dialogue.queryByText(/Ce réglage a changé/)).toBeNull();
  });

  it('rien de changé : « Enregistrer » ferme sans rien envoyer', async () => {
    const { user, ouvrir } = await monterLesRegles();
    const dialogue = await ouvrir();
    await user.click(dialogue.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(screen.queryByTestId('dialogue-de-regle')).toBeNull());
    expect(api.appels('/api/admin/alert-rules/5')).toHaveLength(0);
  });
});

describe('TCK-4087 (P387) — une règle dont les destinataires sont partis', () => {
  const VIDEE = regle({
    id: 21,
    event: 'ops_failed_jobs_spike',
    recipients: { emails: ['parti@example.test'], webhooks: [] },
    departed_emails: ['parti@example.test'],
    reaches_someone: false,
  });
  const PERSONNE = 'Personne n’est prévenu : ajoutez un destinataire.';

  it('la table et le dialogue le disent', async () => {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    servirLesRegles([VIDEE, regle({ id: 22, event: 'super_admin_payout_approved' })]);
    const user = userEvent.setup();
    monter(<ReglesDesAlertes />, SUPER);

    const videe = within(await screen.findByTestId('regle-21'));
    expect(videe.getByText(PERSONNE)).toBeInTheDocument();
    expect(videe.queryByText('parti@example.test')).toBeNull();
    expect(within(screen.getByTestId('regle-22')).queryByText(PERSONNE)).toBeNull();

    await user.click(videe.getByRole('button', { name: /^Modifier la règle/ }));
    expect(within(await screen.findByTestId('dialogue-de-regle')).getByText(/parti@example\.test ne reçoit plus rien/)).toBeInTheDocument();
  });

  it('au téléphone aussi', async () => {
    chemin = '/super-admin/alerts/rules';
    servirLeJournal();
    servirLesRegles([VIDEE]);
    auTelephone();
    monter(<ReglesDesAlertes />, SUPER);
    expect(within(await screen.findByTestId('regles-telephone')).getByText(PERSONNE)).toBeInTheDocument();
  });
});
