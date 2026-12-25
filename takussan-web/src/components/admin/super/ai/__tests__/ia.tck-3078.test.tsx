/**
 * TCK-3078 — « Intelligence artificielle, ce qui tourne vraiment » : le bandeau du jour (dépense en F CFA, usage actif
 * sur un fournisseur sans clé, usages coupés), le point de l'onglet Rôles, les usages en français par domaine, et les
 * trois gestes par le récapitulatif (couper, retirer, réinitialiser) — AVANT toute écriture.
 *
 * Remplace (ADR-0140) `ai/__tests__/page.test.tsx` (onglets internes) et `console-copilote.tck-2979` (libellés du
 * copilote, rôle `transcription`), dont les preuves sont reprises ici.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { AiCatalogueModel, AiProvider, AiRoleRow, AiUsageRow } from '@/types/super-admin';

import { AiDashboardPanel } from '../AiDashboardPanel';
import { AiRolesPanel } from '../AiRolesPanel';
import { AiUsagesPanel } from '../AiUsagesPanel';
import { BandeauDuJourAuTelephone, DessousDeLIa } from '../EnTeteDeLIa';
import { OngletDesFournisseurs } from '../OngletDesFournisseurs';

let chemin = '/super-admin/ai/roles';
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => chemin,
}));

const api = doublerLApi();

const ROLES = '/api/admin/ai/roles';
const USAGES = '/api/admin/ai/usages';
const FOURNISSEURS = '/api/admin/ai/providers';
const MODELES = '/api/admin/ai/models';
const TABLEAU = '/api/admin/ai/dashboard';
const SUITE = '/api/admin/ai/evaluations/suite';

const PRET: AiProvider = { key: 'anthropic', legal_name: 'Anthropic', key_present: true, selectable: true, reason: null, host: null, models: ['modele-a'] };
const VOYAGE: AiProvider = { key: 'voyage', legal_name: 'Voyage AI', key_present: false, selectable: false, reason: 'key_missing', host: null, models: ['modele-v'] };
const VOYAGE_PRET: AiProvider = { ...VOYAGE, key_present: true, selectable: true, reason: null };

const a = { provider: 'anthropic', model: 'modele-a', max_tokens: null };
const v = { provider: 'voyage', model: 'modele-v', max_tokens: null };

const ROLES_LUS: AiRoleRow[] = [
  { role: 'extraction', source: 'config', chain: [a], updated_at: null },
  { role: 'embedding', source: 'database', chain: [v], updated_at: null },
  { role: 'transcription', source: 'config', chain: [], updated_at: null },
];

const usage = (key: string, extra: Partial<AiUsageRow> = {}): AiUsageRow => ({
  key, role: 'extraction', prompt_version: 1, max_data_class: 'personnelle', authority: 'x', enabled: true, forced: null,
  daily_budget_usd: '3.3333', default_daily_budget_usd: '3.3333', spent_today_usd: '0.8533', chain: [a], ...extra,
});
const USAGES_LUS: AiUsageRow[] = [
  usage('radar.extraction'),
  usage('radar.embedding', { role: 'embedding', chain: [v], spent_today_usd: '0' }),
  usage('fil.resume', { role: 'redaction' }),
  usage('essai.inconnu', { enabled: false }),
];

function servir({ fournisseurs = [PRET, VOYAGE], usages = USAGES_LUS, roles = ROLES_LUS }: { fournisseurs?: AiProvider[]; usages?: AiUsageRow[]; roles?: AiRoleRow[] } = {}) {
  api
    .sur('GET', ROLES, { data: { roles, providers: fournisseurs } })
    .sur('GET', USAGES, { data: usages, meta: { usd_to_xof: '600' } })
    .sur('GET', FOURNISSEURS, { data: fournisseurs })
    .sur('GET', TABLEAU, {
      data: {
        days: [
          { date: '2026-12-03', usage_key: 'radar.extraction', calls: 1200, cost_usd: '1.5', avg_duration_ms: 900, errors: 0, refusals: 0, failovers: 0, cache_hits: 0, provider_rejections: 0 },
          { date: '2026-12-03', usage_key: 'fil.resume', calls: 612, cost_usd: '0.5666', avg_duration_ms: 700, errors: 1, refusals: 0, failovers: 0, cache_hits: 0, provider_rejections: 0 },
          { date: '2026-12-02', usage_key: 'radar.extraction', calls: 1204, cost_usd: '1.4333', avg_duration_ms: 880, errors: 0, refusals: 0, failovers: 0, cache_hits: 0, provider_rejections: 0 },
        ],
        acceptance: {},
        baselines: {},
        today: { spent_usd: '2.0666', daily_budget_usd: '8.33' },
        usd_to_xof: '600',
      },
    })
    .sur('GET', SUITE, { data: null });
}

const OPERATEUR = { compte: { utilisateur: { id: 1, roles: ['super_admin'] } }, gestes: SUPER_ADMIN } as const;

function pageDesRoles() {
  chemin = '/super-admin/ai/roles';
  return rendre(<><DessousDeLIa /><AiRolesPanel /></>, OPERATEUR);
}

describe('le bandeau du jour et le point de Rôles (AC1, AC4)', () => {
  it('jeu de l’audit : « 1 usage actif sur un fournisseur sans clé », nommé ; la ligne du rôle en warning ; le point allumé', async () => {
    servir();
    pageDesRoles();

    const bandeau = await screen.findByTestId('bandeau-de-l-ia');
    const incoherence = await within(bandeau).findByTestId('bandeau-ia-incoherence');
    expect(incoherence).toHaveTextContent('1 usage actif sur un fournisseur sans clé');
    expect(incoherence).toHaveTextContent('Représentation sémantique → Voyage AI : « Rapprochement des annonces du Radar » échoue à chaque appel.');
    expect(within(incoherence).getByRole('link', { name: /Choisir un autre modèle/ })).toHaveAttribute('href', '/super-admin/ai/roles#role-embedding');

    const ligne = await screen.findByRole('row', { name: /Représentation sémantique/ });
    expect(ligne).toHaveAttribute('data-incoherent');
    expect(within(ligne).getByText('Clé absente')).toBeInTheDocument();
    expect(within(ligne).getByRole('button', { name: 'Choisir un autre modèle…' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /^Extraction/ })).not.toHaveAttribute('data-incoherent');
    expect(screen.getByTestId('point-des-roles')).toBeInTheDocument();
    // TCK-2979 — le rôle `transcription` est listé, avec son libellé.
    expect(screen.getByText('Transcription des notes vocales')).toBeInTheDocument();
  });

  it('clé posée (« Prêt ») : la case n’est pas rendue, aucune ligne en warning, pas de point', async () => {
    servir({ fournisseurs: [PRET, VOYAGE_PRET] });
    pageDesRoles();

    await screen.findByRole('row', { name: /Représentation sémantique/ });
    await api.auRepos();
    expect(screen.queryByTestId('bandeau-ia-incoherence')).toBeNull();
    expect(screen.getByRole('row', { name: /Représentation sémantique/ })).not.toHaveAttribute('data-incoherent');
    expect(screen.queryByTestId('point-des-roles')).toBeNull();
  });

  it('AC4 — le bandeau dit la dépense en F CFA d’abord ; le dollar n’est qu’en infobulle', async () => {
    servir();
    pageDesRoles();

    const jour = await screen.findByTestId('bandeau-ia-jour');
    await waitFor(() => expect(jour).toHaveTextContent(/1\s240\sF\sCFA\s+dépensés sur 4\s998\sF\sCFA/));
    expect(jour.textContent).not.toMatch(/\$/);
    expect(within(jour).getByText(/1\s240\sF\sCFA/)).toHaveAttribute('title', expect.stringMatching(/\$2[.,]07.*\$8[.,]33/));
    expect(screen.getByTestId('bandeau-ia-coupes')).toHaveTextContent('1');
  });
});

describe('les usages (AC4, AC5)', () => {
  it('libellé français, la clé en petit ; un usage sans traduction rend sa clé une fois ; groupés par domaine', async () => {
    servir();
    chemin = '/super-admin/ai/usages';
    rendre(<AiUsagesPanel />, OPERATEUR);

    const ligne = await screen.findByRole('row', { name: /Extraction des annonces du Radar/ });
    expect(within(ligne).getByText('radar.extraction').tagName).toBe('CODE');
    expect(screen.getByText('Résumé d’une conversation')).toBeInTheDocument();
    const inconnu = screen.getByRole('row', { name: /essai\.inconnu/ });
    expect(within(inconnu).getAllByText('essai.inconnu')).toHaveLength(1);
    expect(within(inconnu).getByText('Coupé')).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /Rapprochement/ })).getByText('Échoue : sans clé')).toBeInTheDocument();
    for (const domaine of ['Radar', 'Copilote du Fil', 'Autres']) expect(screen.getByRole('cell', { name: domaine })).toBeInTheDocument();
  });

  it('AC4 — « Aujourd’hui / plafond » en F CFA ; le dollar seulement en infobulle', async () => {
    servir();
    rendre(<AiUsagesPanel />, OPERATEUR);

    const ligne = await screen.findByRole('row', { name: /Extraction des annonces du Radar/ });
    expect(ligne).toHaveTextContent(/512\sF\sCFA\s*\/\s*2\s000\sF\sCFA/);
    expect(ligne.textContent).not.toMatch(/\$/);
    expect(within(ligne).getByText(/^512\sF\sCFA$/)).toHaveAttribute('title', '$0.85');
  });
});

describe('les gestes passent par le récapitulatif (AC3)', () => {
  it('« Couper… » : le récapitulatif dit ce que la coupure arrête AVANT tout PATCH ; « Couper » envoie enabled: false', async () => {
    servir();
    api.sur('PATCH', `${USAGES}/radar.extraction`, { data: USAGES_LUS.map((u) => (u.key === 'radar.extraction' ? { ...u, enabled: false } : u)), meta: { usd_to_xof: '600' } });
    rendre(<AiUsagesPanel />, OPERATEUR);

    const ligne = await screen.findByRole('row', { name: /Extraction des annonces du Radar/ });
    await userEvent.click(within(ligne).getByRole('button', { name: 'Couper…' }));

    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(within(recap).getByRole('heading', { name: 'Couper « Extraction des annonces du Radar » ?' })).toBeInTheDocument();
    expect(recap).toHaveTextContent('Le Radar n’extraira plus les annonces saisies ; elles restent en attente et seront extraites quand vous rétablirez l’usage.');
    expect(within(recap).getByText('elles restent en attente').tagName).toBe('STRONG');
    await api.auRepos();
    expect(api.appels().filter((x) => x.methode === 'PATCH')).toEqual([]);

    await userEvent.click(within(recap).getByTestId('recapitulatif-confirmer'));
    await waitFor(() => expect(api.appels(`${USAGES}/radar.extraction`).map((x) => x.corps)).toEqual([{ enabled: false }]));
  });

  it('« Rétablir » reste un clic (il rouvre, il ne coupe rien)', async () => {
    servir();
    api.sur('PATCH', `${USAGES}/essai.inconnu`, { data: USAGES_LUS, meta: { usd_to_xof: '600' } });
    rendre(<AiUsagesPanel />, OPERATEUR);

    await userEvent.click(within(await screen.findByRole('row', { name: /essai\.inconnu/ })).getByRole('button', { name: 'Rétablir' }));
    await waitFor(() => expect(api.appels(`${USAGES}/essai.inconnu`).map((x) => x.corps)).toEqual([{ enabled: true }]));
    expect(screen.queryByTestId('recapitulatif-du-geste')).toBeNull();
  });

  it('« Réinitialiser… » : la chaîne en place et « configuration par défaut » AVANT le DELETE', async () => {
    servir();
    api.sur('DELETE', `${ROLES}/embedding`, { data: { roles: ROLES_LUS, providers: [PRET, VOYAGE] } });
    pageDesRoles();

    const ligne = await screen.findByRole('row', { name: /Représentation sémantique/ });
    await userEvent.click(within(ligne).getByRole('button', { name: 'Réinitialiser…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(recap).toHaveTextContent('Représentation sémantique reviendra à la configuration par défaut');
    expect(recap).toHaveTextContent('Voyage AI · modele-v');
    await api.auRepos();
    expect(api.appels(`${ROLES}/embedding`)).toEqual([]);

    await userEvent.click(within(recap).getByTestId('recapitulatif-confirmer'));
    await waitFor(() => expect(api.appels(`${ROLES}/embedding`).map((x) => x.methode)).toEqual(['DELETE']));
  });

  it('« Retirer… » : le récapitulatif nomme les rôles qui l’emploient ; le refus 409 s’y lit, sans fermer', async () => {
    servir();
    const modele: AiCatalogueModel = {
      id: 4, provider: 'anthropic', model: 'modele-a', input: '3', output: '15', cache_read: '0.3', cache_write: '3.75',
      active: true, origin: 'console', in_config: false, updated_at: null, uses: null,
    };
    api
      .sur('GET', MODELES, { data: [modele], meta: { usd_to_xof: '600' } })
      .refuser('PATCH', `${MODELES}/4`, 409, { code: 'ai.model_in_use', message: 'x', uses: { roles: ['extraction'], usages: ['radar.extraction'], fallback_roles: [] } });
    chemin = '/super-admin/ai/providers';
    rendre(<OngletDesFournisseurs />, OPERATEUR);

    await userEvent.click(await screen.findByRole('button', { name: 'Retirer modele-a' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(recap).toHaveTextContent('les rôles qui l’emploient (Extraction)');
    await api.auRepos();
    expect(api.appels(`${MODELES}/4`)).toEqual([]);

    await userEvent.click(within(recap).getByTestId('recapitulatif-confirmer'));
    const refus = await within(recap).findByTestId('retrait-refuse');
    expect(refus).toHaveTextContent('Ce modèle est encore employé');
    expect(refus).toHaveTextContent('radar.extraction');
    expect(within(recap).getByTestId('recapitulatif-confirmer')).toBeDisabled();
  });
});

describe('un usage à captures sans fournisseur Vision (P274.07)', () => {
  const PHRASE = 'Le texte passe, mais toute capture d’écran échoue : le rôle Vision n’a aucun fournisseur prêt.';
  const vision: AiRoleRow = { role: 'vision', source: 'database', chain: [v], updated_at: null };
  const jeu = { roles: [ROLES_LUS[0], vision], usages: [usage('radar.extraction', { played_roles: [{ role: 'extraction', chain: [a] }, { role: 'vision', chain: [v] }] }), usage('fil.resume', { role: 'redaction', played_roles: [{ role: 'redaction', chain: [a] }] })] };

  it('le bandeau, le point de Rôles et la ligne du rôle le disent ; l’autre usage n’est pas nommé', async () => {
    servir(jeu);
    pageDesRoles();

    const alerte = await screen.findByTestId('bandeau-ia-incoherence');
    expect(alerte).toHaveTextContent(`Extraction des annonces du Radar${PHRASE}`);
    expect(alerte).not.toHaveTextContent('échoue à chaque appel');
    expect(within(alerte).getByRole('link', { name: /Choisir un autre modèle/ })).toHaveAttribute('href', '/super-admin/ai/roles#role-vision');
    expect(screen.getByTestId('point-des-roles')).toHaveTextContent(PHRASE);
    expect(screen.getByRole('row', { name: /^Vision/ })).toHaveAttribute('data-incoherent');
  });

  it('Usages montre les deux rôles et la panne, sur le seul usage à captures', async () => {
    servir(jeu);
    rendre(<AiUsagesPanel />, OPERATEUR);

    const ligne = await screen.findByRole('row', { name: /Extraction des annonces du Radar/ });
    await waitFor(() => expect(ligne).toHaveTextContent(PHRASE));
    expect(ligne).toHaveTextContent('Extraction, Vision');
    expect(ligne).toHaveTextContent('Actif');
    expect(screen.getAllByText(PHRASE)).toHaveLength(1);
  });

  it('Vision prête : rien ne s’allume', async () => {
    servir({ ...jeu, fournisseurs: [PRET, VOYAGE_PRET] });
    pageDesRoles();

    await screen.findByRole('row', { name: /^Vision/ });
    await api.auRepos();
    expect(screen.queryByTestId('bandeau-ia-incoherence')).toBeNull();
    expect(screen.queryByTestId('point-des-roles')).toBeNull();
  });
});

describe('un modèle sans tarif se signale (P274.06)', () => {
  it('sur la ligne du rôle et sur celle de l’usage, et nulle part ailleurs', async () => {
    const perdu = [{ provider: 'anthropic', model: 'modele-perdu' }];
    servir({ roles: [{ ...ROLES_LUS[0], unpriced: perdu }, ...ROLES_LUS.slice(1)], usages: [{ ...USAGES_LUS[0], unpriced: perdu }, ...USAGES_LUS.slice(1)] });
    rendre(<><AiRolesPanel /><AiUsagesPanel /></>, OPERATEUR);

    const phrase = 'Modèle sans tarif : son coût n’est pas compté dans le plafond.';
    expect(await screen.findByRole('row', { name: /Extraction des annonces du Radar/ })).toHaveTextContent(phrase);
    expect(await screen.findByRole('row', { name: /^ExtractionConfiguration/ })).toHaveTextContent(phrase);
    expect(screen.getAllByText(phrase)).toHaveLength(2);
  });
});

describe('fournisseurs et modèles', () => {
  it('Fournisseur · Clé · Modèles · Rôles servis ; « Tester la connexion » sur le seul fournisseur prêt', async () => {
    servir();
    api.sur('GET', MODELES, { data: [], meta: { usd_to_xof: '600' } });
    rendre(<OngletDesFournisseurs />, OPERATEUR);

    const voyage = await screen.findByRole('row', { name: /Voyage AI/ });
    expect(within(voyage).getByText('Clé absente')).toBeInTheDocument();
    await waitFor(() => expect(voyage).toHaveTextContent('Représentation sémantique'));
    const boutons = screen.getAllByRole('button', { name: 'Tester la connexion' });
    expect(boutons.map((b) => (b as HTMLButtonElement).disabled)).toEqual([false, true]);
  });
});

describe('l’évaluation complète vit dans Rôles (AC7)', () => {
  it('se lance depuis Rôles, toujours confirmée ; rien ne part sans la confirmation', async () => {
    servir();
    api.sur('POST', SUITE, { data: { id: 9, role: null, candidate: null, status: 'queued', below_baseline: null, report: null, total_cost_usd: null, error_code: null, created_at: null, finished_at: null, usd_to_xof: '600' } });
    pageDesRoles();

    await userEvent.click(await screen.findByRole('button', { name: 'Évaluation complète…' }));
    expect(await screen.findByRole('dialog', { name: 'Lancer l\'évaluation complète ?' })).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels(SUITE).filter((x) => x.methode === 'POST')).toEqual([]);

    await userEvent.click(screen.getByTestId('ai-suite-confirmer'));
    await waitFor(() => expect(api.appels(SUITE).filter((x) => x.methode === 'POST')).toHaveLength(1));
  });

  it('Coûts n’a plus de bouton d’évaluation ; la table par jour somme les usages, F CFA d’abord', async () => {
    servir();
    chemin = '/super-admin/ai/costs';
    rendre(<AiDashboardPanel />, OPERATEUR);

    const table = await screen.findByRole('table', { name: 'Dépense par jour' });
    // L'en-tête, les deux jours, puis le pied qui totalise la période.
    const lignes = within(table).getAllByRole('row').slice(1, -1);
    expect(lignes).toHaveLength(2);
    expect(lignes[0]).toHaveTextContent(/1\s812/);
    expect(lignes[0]).toHaveTextContent(/1\s240\sF\sCFA/);
    expect(within(table).getAllByRole('row').at(-1)).toHaveTextContent(/Total de la période/);
    // La période est une liste, « 7 derniers jours » par défaut ; les dates ne s'affichent qu'à « Dates choisies ».
    expect(screen.getByTestId('periode-des-couts')).toHaveTextContent(/Période :\s*7 derniers jours/);
    expect(screen.queryByLabelText('Du')).toBeNull();
    expect(screen.queryByTestId('ai-suite-lancer')).toBeNull();
    expect(screen.queryByRole('button', { name: /Évaluation/ })).toBeNull();
  });
});

describe('lecture en échec (écran a-5)', () => {
  it('ni bandeau du jour, ni aide, ni évaluation complète : la panne seule', async () => {
    for (const chemin of [ROLES, USAGES, FOURNISSEURS, TABLEAU, SUITE]) api.refuser('GET', chemin, 500, { message: 'Server Error' });
    rendre(<><DessousDeLIa /><AiRolesPanel /></>, OPERATEUR);

    expect(await screen.findByText('Momentanément indisponible')).toBeInTheDocument();
    expect(screen.getAllByText('La configuration de l’IA n’a pas pu être lue.').length).toBeGreaterThan(0);
    await api.auRepos();
    expect(screen.queryByTestId('bandeau-de-l-ia')).toBeNull();
    expect(screen.queryByRole('button', { name: /Évaluation complète/ })).toBeNull();
    expect(screen.queryByText(/Un rôle est un travail/)).toBeNull();
  });
});

describe('sans le geste de réglage', () => {
  it('un lecteur de l’IA sans platform.ai.manage : aucune action rendue', async () => {
    servir();
    rendre(<AiUsagesPanel />, { ...OPERATEUR, gestes: { level: 'support', abilities: ['platform.console.access', 'platform.ai.view'] } });

    await screen.findByRole('row', { name: /Extraction des annonces du Radar/ });
    expect(screen.queryByRole('button', { name: 'Couper…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Réglages' })).toBeNull();
  });
});

describe('au téléphone : lecture seule', () => {
  it('super-admin à 390 px : aucun geste sur Usages ni Rôles, et la phrase qui renvoie au bureau', async () => {
    const telephone = (query: string) =>
      ({ matches: query.includes('48rem'), media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }) as MediaQueryList;
    const espion = vi.spyOn(window, 'matchMedia').mockImplementation(telephone);
    try {
      servir();
      rendre(<><AiUsagesPanel /><AiRolesPanel /></>, OPERATEUR);

      expect(await screen.findByText('Couper un usage se fait depuis le bureau.')).toBeInTheDocument();
      // Maquette TelUsages : « 512 » puis « / 2 000 F » — l'unité une fois, courte.
      const liste = screen.getByTestId('usages-au-telephone');
      expect(liste).toHaveTextContent(/512\s*\/\s2\s000\sF/);
      expect(liste).not.toHaveTextContent('CFA');
      await api.auRepos();
      for (const nom of [/^Couper/, /^Rétablir/, /^Réglages/, /^Changer/, /^Choisir un autre modèle/, /^Réinitialiser/, /^Évaluation complète/]) {
        expect(screen.queryByRole('button', { name: nom })).toBeNull();
      }
    } finally {
      espion.mockRestore();
    }
  });

  it('le bandeau du jour tient en deux cartes compactes, comme la maquette TelUsages', async () => {
    const telephone = (query: string) =>
      ({ matches: query.includes('48rem'), media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }) as MediaQueryList;
    const espion = vi.spyOn(window, 'matchMedia').mockImplementation(telephone);
    try {
      servir();
      rendre(<BandeauDuJourAuTelephone />, OPERATEUR);

      const jour = await screen.findByTestId('bandeau-ia-jour');
      await waitFor(() => expect(jour).toHaveTextContent(/1\s240\sF\sCFA sur 4\s998\sF\sCFA aujourd’hui/));
      expect(await screen.findByTestId('bandeau-ia-incoherence')).toHaveTextContent('1 usage actif sur un fournisseur sans clé (Voyage AI) · 1 usage coupé');
      // Ni les capitales « Aujourd’hui », ni la case des coupes du bureau.
      expect(screen.queryByTestId('bandeau-ia-coupes')).toBeNull();
      expect(screen.queryByRole('link', { name: /Choisir un autre modèle/ })).toBeNull();
    } finally {
      espion.mockRestore();
    }
  });
});

describe('une chaîne changée ailleurs pendant qu’on la règle (P303.10, TCK-3635)', () => {
  const b = { ...a, model: 'modele-b' };
  const PRET_AB: AiProvider = { ...PRET, models: ['modele-a', 'modele-b'] };
  const role = (chain: AiRoleRow['chain']): AiRoleRow[] => [{ role: 'extraction', source: 'database', chain, updated_at: null }];

  it('le dialogue relit à l’ouverture, dit la nouvelle version, et en repart au geste', async () => {
    api.sur('GET', '/api/admin/ai/evaluations/latest', { data: null });
    api.sur('PUT', '/api/admin/ai/roles/extraction', { data: { roles: role([b, a]), providers: [PRET_AB] } });
    servir({ fournisseurs: [PRET_AB], roles: role([a]) });
    pageDesRoles();
    const ligne = await screen.findByRole('row', { name: /^Extraction/ });
    servir({ fournisseurs: [PRET_AB], roles: role([b, a]) });
    await userEvent.click(within(ligne).getByRole('button', { name: 'Changer…' }));

    const dialogue = await screen.findByRole('dialog');
    expect(await within(dialogue).findByText(/^Ce réglage a changé pendant que la fenêtre était ouverte/)).toHaveTextContent('Anthropic · modele-b → Anthropic · modele-a');
    expect(within(dialogue).getAllByRole('combobox', { name: 'Modèle' })).toHaveLength(1);

    await userEvent.click(within(dialogue).getByRole('button', { name: 'Repartir de la version enregistrée' }));
    expect(within(dialogue).queryByText(/^Ce réglage a changé/)).toBeNull();
    expect(within(dialogue).getAllByRole('combobox', { name: 'Fournisseur' })[0]).toHaveFocus();
    await userEvent.click(within(dialogue).getByRole('button', { name: 'Appliquer' }));
    await waitFor(() => expect(api.appels().filter((x) => x.methode === 'PUT').at(-1)?.corps).toMatchObject({ chain: [b, a] }));
  });

  it('relue identique : rien ne se dit', async () => {
    api.sur('GET', '/api/admin/ai/evaluations/latest', { data: null });
    servir({ fournisseurs: [PRET_AB], roles: role([a]) });
    pageDesRoles();
    const ligne = await screen.findByRole('row', { name: /^Extraction/ });
    const avant = api.appels(ROLES).length;
    await userEvent.click(within(ligne).getByRole('button', { name: 'Changer…' }));
    await waitFor(() => expect(api.appels(ROLES)).toHaveLength(avant + 1));
    await api.auRepos();
    expect(screen.queryByText(/^Ce réglage a changé/)).toBeNull();
  });
});

describe('ce que la console dit de faux (P274.10)', () => {
  const VOYAGE_SANS_DECLARATION: AiProvider = { ...VOYAGE, key_present: true, reason: 'training_opt_out_undeclared' };

  it('représentation sémantique : aucun repli promis, ni dans Rôles ni dans la chaîne', async () => {
    servir({ fournisseurs: [PRET, VOYAGE_PRET], roles: [
      { role: 'extraction', source: 'config', chain: [a, a], updated_at: null },
      { role: 'embedding', source: 'database', chain: [v, v, v], updated_at: null },
    ] });
    api.sur('GET', '/api/admin/ai/evaluations/latest', { data: null });
    pageDesRoles();

    const ligne = await screen.findByRole('row', { name: /Représentation sémantique/ });
    expect(ligne).toHaveTextContent('Seul le premier modèle sert : les suivants ne sont pas appelés.');
    expect(ligne).not.toHaveTextContent('repli');
    expect(screen.getByRole('row', { name: /^Extraction/ })).toHaveTextContent('+ 1 modèle de repli');

    await userEvent.click(within(ligne).getByRole('button', { name: 'Changer…' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Seul le premier modèle sert : les suivants ne sont pas appelés.');
  });

  it('clé posée mais fournisseur non prêt : Rôles donne la raison de Fournisseurs, le bandeau ne parle pas de clé', async () => {
    servir({ fournisseurs: [PRET, VOYAGE_SANS_DECLARATION] });
    pageDesRoles();

    expect(await screen.findByTestId('bandeau-ia-incoherence')).toHaveTextContent('1 usage actif sur un fournisseur non prêt');
    const ligne = await screen.findByRole('row', { name: /Représentation sémantique/ });
    expect(within(ligne).getByText('Refus de l’entraînement non déclaré')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('sans clé');
  });

  const ETATS: AiUsageRow[] = [
    usage('radar.embedding', { role: 'embedding', chain: [v] }),
    usage('radar.extraction', { daily_budget_usd: '1.0', spent_today_usd: '1.00' }),
    usage('fil.resume', { daily_budget_usd: '1', spent_today_usd: '0.99999999999999999999' }),
    usage('fil.transcription', { role: 'transcription', chain: [], daily_budget_usd: '1', spent_today_usd: '2' }),
    usage('radar.cibles', { enabled: false, chain: [], daily_budget_usd: '1', spent_today_usd: '2' }),
  ];

  it.each([
    ['au bureau', false],
    ['au téléphone', true],
  ])('Usages %s : coupé, aucun modèle, échoue, plafond atteint, actif, dans cet ordre', async (_, telephone) => {
    servir({ fournisseurs: [PRET, VOYAGE_SANS_DECLARATION], usages: ETATS });
    chemin = '/super-admin/ai/usages';
    const espion = vi.spyOn(window, 'matchMedia').mockImplementation((query: string) =>
      ({ matches: telephone && query.includes('48rem'), media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }) as MediaQueryList);
    try {
      rendre(<AiUsagesPanel />, OPERATEUR);
      const ligneDe = async (nom: string) => (await screen.findAllByText(nom))[0].closest('tr, li') as HTMLElement;
      expect(await ligneDe('Rapprochement des annonces du Radar')).toHaveTextContent('Échoue : fournisseur non prêt');
      expect(await ligneDe('Extraction des annonces du Radar')).toHaveTextContent('Plafond atteint');
      expect(await ligneDe('Résumé d’une conversation')).not.toHaveTextContent('Plafond atteint');
      const sansModele = await ligneDe('Transcription des notes vocales');
      expect(sansModele).toHaveTextContent('Aucun modèle');
      expect(sansModele).not.toHaveTextContent('Plafond atteint');
      const coupe = await ligneDe('Cibles tirées de la demande');
      expect(coupe).toHaveTextContent('Coupé');
      expect(coupe).not.toHaveTextContent('Aucun modèle');
    } finally {
      espion.mockRestore();
    }
  });
});
