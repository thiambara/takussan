import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ContexteGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { PageDesFonctionsActivables } from '@/components/admin/super/feature-flags';
import { ApiError } from '@/lib/api';
import type { GardeDoubleFacteurFn } from '@/lib/double-facteur';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { AdminFeatureFlag } from '@/types/super-admin';

/**
 * TCK-3075 (audit 13 § 8, décision 10a) — Paramètres › Fonctions activables : une phrase par fonction, « Ouverte à »
 * en clair, « Pour vous » tiré de la bascule de session, « Régler… » à cases et jetons, le récapitulatif avant tout
 * `PATCH`, le téléphone qui se lit, la page réservée. Absorbe `FeatureFlags.test.tsx`,
 * `feature-flags.double-facteur.test.tsx` et l'ancien `page.test.tsx` (TCK-600, TCK-1125, TCK-1176, TCK-1203).
 */

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/feature-flags',
}));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));

const { default: PageServeur, generateMetadata } = await import('@/app/(super-admin)/super-admin/feature-flags/page');

const vide = { roles: [], agency_ids: [], rollout_percentage: 0, agencies: [] };
const fonction = (key: string, extra: Partial<AdminFeatureFlag> = {}): AdminFeatureFlag => ({
  key,
  client_visible: true,
  global_only: false,
  enabled: false,
  segments: vide,
  updated_at: null,
  enabled_for_me: false,
  override: null,
  override_expires_at: null,
  ...extra,
});

const ESPACE = fonction('host_auto_space', { enabled: true, enabled_for_me: true });
const FILIGRANE = fonction('media_watermark', { global_only: true, client_visible: false });
const MANDAT = fonction('radar_mandate', {
  enabled: true,
  segments: { roles: ['agent'], agency_ids: [12], rollout_percentage: 30, agencies: [{ id: 12, name: 'Dakar Immo' }] },
});
const PROFILS = ['super_admin', 'agency_admin', 'agent', 'owner', 'service_provider', 'customer', 'tenant'];

const api = doublerLApi();
let lignes: AdminFeatureFlag[] = [ESPACE, FILIGRANE, MANDAT];
api.sur('GET', '/api/admin/feature-flags', () => ({ data: lignes, meta: { profile_types: PROFILS } }));
api.sur('GET', '/api/admin/agencies', { data: [{ id: 31, name: 'Thiès Properties' }], meta: { total: 1, current_page: 1, last_page: 1, per_page: 20 } });

const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.reports.view'] };
const patchs = () => api.appels().filter((a) => a.methode === 'PATCH');

function monter(donnees: AdminFeatureFlag[] = [ESPACE, FILIGRANE, MANDAT], garde: GardeDoubleFacteurFn = vi.fn().mockResolvedValue(true)) {
  lignes = donnees;
  const arbre: ReactNode = (
    <ContexteGardeDoubleFacteur.Provider value={garde}>
      <PageDesFonctionsActivables />
    </ContexteGardeDoubleFacteur.Provider>
  );
  return rendre(arbre, { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPER_ADMIN });
}

const ligne = async (cle: string) => (await screen.findByText(cle)).closest('tr') as HTMLElement;

afterEach(() => vi.restoreAllMocks());

describe('la table : une phrase par fonction, « Ouverte à » en clair', () => {
  it('libellé traduit, clé en petit ; tout le monde, personne, et la somme des segments', async () => {
    monter();
    const espace = await ligne('host_auto_space');
    expect(espace).toHaveTextContent('Espace créé à la publication');
    expect(screen.getByTestId('portee-host_auto_space')).toHaveTextContent('Tout le monde');
    expect(screen.getByTestId('portee-media_watermark')).toHaveTextContent('Personne');
    expect(screen.getByTestId('portee-radar_mandate')).toHaveTextContent('Les agents · Les comptes de Dakar Immo · 30 % des autres comptes');
    expect(screen.getByTestId('portee-radar_mandate')).not.toHaveTextContent('30 % des agents');
    expect(document.body).not.toHaveTextContent(/Feature flags|rollout|override|Global\b/);
  });

  it('TCK-600 — un catalogue vide le dit', async () => {
    monter([]);
    expect(await screen.findByText('Aucune fonction activable.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('AC5 — « Pour vous » part de la bascule de session, jamais de l’état évalué', () => {
  it('ouverte à tous, sans bascule : « Essayer pour moi », pas « Vous l’essayez »', async () => {
    monter();
    const espace = await ligne('host_auto_space');
    expect(within(espace).getByRole('button', { name: 'Essayer pour moi' })).toBeInTheDocument();
    expect(espace).not.toHaveTextContent('Vous l’essayez');
  });

  it('`override: true` : « Vous l’essayez (encore N min) » et « Arrêter », qui envoie `enabled: false`', async () => {
    const u = userEvent.setup();
    api.sur('POST', '/api/admin/feature-flags/host_auto_space/override', { data: { key: 'host_auto_space', enabled: false } });
    const dans45 = new Date(Date.now() + 45 * 60_000).toISOString();
    monter([{ ...ESPACE, override: true, override_expires_at: dans45 }]);
    const espace = await ligne('host_auto_space');
    expect(espace).toHaveTextContent(/Vous l’essayez \(encore (45|44) min\)/);
    await u.click(within(espace).getByRole('button', { name: 'Arrêter' }));
    await waitFor(() => expect(api.appels('/api/admin/feature-flags/host_auto_space/override')).toHaveLength(1));
    expect(api.appels('/api/admin/feature-flags/host_auto_space/override')[0].corps).toEqual({ enabled: false });
  });

  it('TCK-1203 — « Essayer pour moi » : un refus de step-up ouvre la garde, puis la bascule est rejouée', async () => {
    const u = userEvent.setup();
    let essais = 0;
    api.sur('POST', '/api/admin/feature-flags/host_auto_space/override', () => {
      essais += 1;
      if (essais === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
      return { data: { key: 'host_auto_space', enabled: true } };
    });
    const garde = vi.fn().mockResolvedValue(true);
    monter([ESPACE], garde);
    await u.click(within(await ligne('host_auto_space')).getByRole('button', { name: 'Essayer pour moi' }));
    await waitFor(() => expect(api.appels('/api/admin/feature-flags/host_auto_space/override')).toHaveLength(2));
    expect(garde).toHaveBeenCalledTimes(1);
  });

  it('une fonction lue sans compte ne s’essaie pas seule', async () => {
    monter();
    const filigrane = await ligne('media_watermark');
    expect(within(filigrane).queryByRole('button', { name: 'Essayer pour moi' })).toBeNull();
    expect(filigrane).toHaveTextContent('Toute la plateforme à la fois');
  });
});

describe('AC6 — « Régler… » : cases, jetons, part, résumé', () => {
  it('deux rôles, une agence ajoutée, 30 % : le PATCH porte les trois, l’agence déjà ciblée partie avec son nom', async () => {
    const u = userEvent.setup();
    api.sur('PATCH', '/api/admin/feature-flags/radar_mandate', { data: [MANDAT], meta: { profile_types: PROFILS } });
    monter();
    await u.click(within(await ligne('radar_mandate')).getByRole('button', { name: 'Régler…' }));
    const dialogue = await screen.findByTestId('regler-la-fonction');
    // L'agence déjà ciblée est un jeton NOMMÉ.
    expect(screen.getByTestId('jeton-agence-12')).toHaveTextContent('Dakar Immo');
    expect(within(dialogue).getByRole('checkbox', { name: 'Agent' })).toBeChecked();

    await u.click(within(dialogue).getByRole('checkbox', { name: 'Administrateur d’agence' }));
    await u.click(within(dialogue).getByRole('combobox', { name: 'Ajouter une agence…' }));
    await u.click(await screen.findByRole('option', { name: 'Thiès Properties' }));
    expect(await screen.findByTestId('jeton-agence-31')).toHaveTextContent('Thiès Properties');
    expect(within(dialogue).getByRole('slider')).toHaveValue('30');
    expect(screen.getByTestId('resume-de-la-portee')).toHaveTextContent(
      'Les agents et les administrateurs d’agence · Les comptes de Dakar Immo et Thiès Properties · 30 % des autres comptes',
    );

    await u.click(within(dialogue).getByRole('button', { name: 'Vérifier et enregistrer…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(recap).toHaveTextContent('Régler « Publication sous mandat du Radar » ?');
    expect(patchs()).toHaveLength(0);
    await u.click(within(recap).getByRole('button', { name: 'Enregistrer le réglage' }));
    await waitFor(() => expect(patchs()).toHaveLength(1));
    expect(patchs()[0].corps).toEqual({
      enabled: true,
      segments: { roles: ['agent', 'agency_admin'], agency_ids: [12, 31], rollout_percentage: 30 },
    });
  });

  it('la part se règle au curseur, et le résumé suit', async () => {
    const u = userEvent.setup();
    monter([fonction('host_auto_space', { enabled: true, segments: { ...vide, roles: ['agent'] } })]);
    await u.click(within(await ligne('host_auto_space')).getByRole('button', { name: 'Régler…' }));
    const dialogue = await screen.findByTestId('regler-la-fonction');
    const curseur = within(dialogue).getByRole('slider');
    fireEvent.change(curseur, { target: { value: '10' } });
    expect(screen.getByTestId('resume-de-la-portee')).toHaveTextContent('Les agents · 10 % des autres comptes');
  });
});

describe('TCK-3635 (P303.10) — une portée changée ailleurs pendant qu’on la règle', () => {
  const CHANGEE = { ...MANDAT, segments: { ...vide, roles: ['owner'], rollout_percentage: 50 } };

  it('le dialogue relit à l’ouverture, le dit avant l’envoi, et repart de la version relue au geste', async () => {
    const u = userEvent.setup();
    api.sur('PATCH', '/api/admin/feature-flags/radar_mandate', { data: [CHANGEE], meta: { profile_types: PROFILS } });
    monter([MANDAT]);
    const rangee = await ligne('radar_mandate');
    lignes = [CHANGEE];
    await u.click(within(rangee).getByRole('button', { name: 'Régler…' }));
    const dialogue = await screen.findByTestId('regler-la-fonction');
    const annonce = await within(dialogue).findByText(/^Ce réglage a changé pendant que la fenêtre était ouverte/);
    expect(annonce).toHaveTextContent('Les propriétaires · 50 % des autres comptes');
    expect(within(dialogue).getByRole('slider')).toHaveValue('30');

    await u.click(within(dialogue).getByRole('button', { name: 'Vérifier et enregistrer…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(recap).toHaveTextContent('Ce réglage a changé pendant que la fenêtre était ouverte');
    await u.click(within(recap).getByRole('button', { name: 'Retour' }));

    await u.click(await screen.findByRole('button', { name: 'Repartir de la version enregistrée' }));
    expect(screen.queryByText(/^Ce réglage a changé/)).toBeNull();
    expect(within(screen.getByTestId('regler-la-fonction')).getByRole('slider')).toHaveValue('50');
    await u.click(screen.getByRole('button', { name: 'Vérifier et enregistrer…' }));
    await u.click(within(await screen.findByTestId('recapitulatif-du-geste')).getByRole('button', { name: 'Enregistrer le réglage' }));
    await waitFor(() => expect(patchs()).toHaveLength(1));
    expect(patchs()[0].corps).toEqual({ enabled: true, segments: { roles: ['owner'], agency_ids: [], rollout_percentage: 50 } });
  });

  it('relue identique, une bascule de session en plus : rien ne se dit', async () => {
    const u = userEvent.setup();
    monter([MANDAT]);
    const rangee = await ligne('radar_mandate');
    lignes = [{ ...MANDAT, override: true, enabled_for_me: true }];
    await u.click(within(rangee).getByRole('button', { name: 'Régler…' }));
    await waitFor(() => expect(screen.getByTestId('vous-essayez-radar_mandate')).toBeInTheDocument());
    expect(screen.queryByText(/^Ce réglage a changé/)).toBeNull();
  });
});

describe('AC7 — ouvrir à tous passe par le récapitulatif', () => {
  it('fonction éteinte, « Ouverte » cochée : « … à toutes les agences ? » avant tout PATCH ; « Retour » ramène au réglage', async () => {
    const u = userEvent.setup();
    api.sur('PATCH', '/api/admin/feature-flags/media_watermark', { data: [FILIGRANE], meta: { profile_types: PROFILS } });
    monter();
    await u.click(within(await ligne('media_watermark')).getByRole('button', { name: 'Régler…' }));
    const dialogue = await screen.findByTestId('regler-la-fonction');
    // Lue sans compte : ni cases ni jetons.
    expect(within(dialogue).queryByRole('checkbox', { name: 'Agent' })).toBeNull();
    await u.click(within(dialogue).getByRole('switch', { name: /Ouverte/ }));
    await u.click(within(dialogue).getByRole('button', { name: 'Vérifier et enregistrer…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(recap).toHaveTextContent('Ouvrir « Filigrane sur les photos » à toutes les agences ?');
    expect(within(recap).getByText('Personne', { selector: 'del' })).toBeInTheDocument();
    expect(within(recap).getByText('Tout le monde', { selector: 'ins' })).toBeInTheDocument();
    await u.click(within(recap).getByRole('button', { name: 'Retour' }));
    expect(await screen.findByTestId('regler-la-fonction')).toBeInTheDocument();
    expect(patchs()).toHaveLength(0);

    await u.click(within(screen.getByTestId('regler-la-fonction')).getByRole('button', { name: 'Vérifier et enregistrer…' }));
    await u.click(within(await screen.findByTestId('recapitulatif-du-geste')).getByRole('button', { name: 'Ouvrir à tout le monde' }));
    await waitFor(() => expect(patchs()).toHaveLength(1));
    expect(patchs()[0].corps).toEqual({ enabled: true, segments: { roles: [], agency_ids: [], rollout_percentage: 0 } });
  });
});

describe('AC8, AC9 — le téléphone se lit ; viewer : « Réservé », rien de lu', () => {
  it('à 390 : ni « Régler… » ni « Essayer pour moi », la portée se lit', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (requete: string) =>
        ({
          matches: requete.includes('48rem'),
          media: requete,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList,
    );
    monter();
    const lecture = await screen.findByTestId('fonctions-lecture');
    expect(lecture).toHaveTextContent('Les fonctions se règlent depuis le bureau.');
    expect(screen.getByTestId('fonction-radar_mandate')).toHaveTextContent('Ouverte à : Les agents · Les comptes de Dakar Immo');
    expect(screen.queryByRole('button', { name: 'Régler…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Essayer pour moi' })).toBeNull();
    expect(document.querySelectorAll('input')).toHaveLength(0);
  });

  it('viewer par l’URL : « Réservé », zéro appel à admin/feature-flags', async () => {
    api.sur('GET', '/api/admin/me/abilities', { data: VIEWER });
    rendre(await PageServeur(), { compte: { utilisateur: { id: 178, roles: [] } }, gestes: VIEWER });
    expect(screen.getByTestId('page-reservee')).toHaveTextContent('Votre niveau : Lecture');
    await api.auRepos();
    expect(api.appels('/api/admin/feature-flags')).toEqual([]);
  });

  it('titre de l’onglet', async () => {
    expect((await generateMetadata()).title).toBe('Fonctions activables · Console Takussan');
  });
});
