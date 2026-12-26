/**
 * TCK-3037 (ADR-0142 § 2) — la garde de page de la console, ses deux faces, et les deux issues d'une lecture en échec.
 *
 * AC1 : un `support` qui ouvre une page réservée lit « Réservé » et rien ne part — ni la lecture de la page serveur
 * (lecteur serveur doublé, zéro appel), ni celle du navigateur (`await api.auRepos()`, zéro appel).
 * AC2 : le niveau requis vient de `minimum_levels`, et aucun message d'API n'atteint le DOM.
 * AC3 : une panne est grise et propose « Réessayer » ; un 403 de niveau tardif rend « Réservé » ; ni l'un ni l'autre
 * n'emploie `text-destructive`.
 */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { GardeDePageDeConsole } from '../GardeDePageDeConsole';
import { SuperAdminShell } from '@/components/layout/SuperAdminShell';
import type { User } from '@/types/user';

import { PageDeConsole } from '../PageDeConsole';

let chemin = '/super-admin';
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => chemin,
}));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));
// Le lecteur SERVEUR de `/super-admin/tags` : la page le lit avant tout rendu.
const lecteurServeur = vi.hoisted(() => ({ tags: vi.fn() }));
vi.mock('@/app/actions/console', async (original) => ({
  ...(await original<typeof import('@/app/actions/console')>()),
  fetchConsoleTagsAction: lecteurServeur.tags,
}));

const { default: PageDesReversements } = await import('@/app/(super-admin)/super-admin/payouts/page');
const { default: PageDesTags } = await import('@/app/(super-admin)/super-admin/tags/page');
const { default: PageKyc } = await import('@/app/(super-admin)/super-admin/kyc/page');
const { ListeDesUtilisateurs } = await import('@/components/admin/super/utilisateurs/ListeDesUtilisateurs');

/** Ce que l'API rend (`PlatformAbility::minimumLevel()`) pour les gestes que ces écrans lisent. */
const MINIMAUX: PlatformAbilities['minimum_levels'] = {
  'platform.console.access': 'viewer',
  'platform.reports.view': 'viewer',
  'platform.health.view': 'viewer',
  'platform.agencies.view': 'viewer',
  'platform.users.view': 'support',
  'platform.radar.operate': 'support',
  'platform.radar.publish': 'super_admin',
};
const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
  minimum_levels: MINIMAUX,
};
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: [...VIEWER.abilities, 'platform.users.view', 'platform.users.support', 'platform.moderation.view', 'platform.radar.operate'],
  minimum_levels: MINIMAUX,
};

const api = doublerLApi();
const COMPTE = { utilisateur: { id: 179, roles: [] } };

describe('AC1 — la face serveur : la page ne lit rien sans le geste', () => {
  it('support sur /super-admin/payouts : « Réservé », ni lecture serveur ni lecture du navigateur', async () => {
    api.sur('GET', '/api/admin/me/abilities', { data: SUPPORT });
    chemin = '/super-admin/payouts';

    rendre(await PageDesReversements(), { compte: COMPTE, gestes: SUPPORT });

    expect(screen.getByText('Reversements')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cette page est réservée aux super-administrateurs.' })).toBeInTheDocument();
    expect(screen.getByTestId('page-reservee')).toHaveTextContent('Votre niveau : Support');
    expect(screen.getByRole('link', { name: 'Revenir à l’accueil' })).toHaveAttribute('href', '/super-admin');
    await api.auRepos();
    // Les gestes seuls, lus par la garde — que le layout a déjà lus, par la même promesse (`cache()`).
    expect(api.appels().map((a) => a.chemin)).toEqual(['/api/admin/me/abilities']);
  });

  it('support sur /super-admin/tags (page qui lit côté serveur) : le lecteur serveur n’est pas appelé', async () => {
    api.sur('GET', '/api/admin/me/abilities', { data: SUPPORT });
    lecteurServeur.tags.mockReset();

    rendre(await PageDesTags(), { compte: COMPTE, gestes: SUPPORT });

    expect(screen.getByRole('heading', { name: 'Cette page est réservée aux super-administrateurs.' })).toBeInTheDocument();
    expect(lecteurServeur.tags).not.toHaveBeenCalled();
  });

  it('super_admin sur /super-admin/tags : la garde laisse passer, la page lit', async () => {
    api.sur('GET', '/api/admin/me/abilities', { data: { level: 'super_admin', abilities: SUPPORT.abilities } });
    lecteurServeur.tags.mockReset().mockResolvedValue({ ok: true, data: { data: [] } });

    rendre(await PageDesTags(), { compte: COMPTE });

    expect(lecteurServeur.tags).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('page-reservee')).toBeNull();
  });
});

describe('AC1, AC2 — la face navigateur : la coque ne monte pas la page', () => {
  it('support sur /super-admin/kyc (page cliente) : « Réservé », aucune requête', async () => {
    chemin = '/super-admin/kyc';

    rendre(
      <GardeDePageDeConsole>
        <PageKyc />
      </GardeDePageDeConsole>,
      { compte: COMPTE, gestes: SUPPORT },
    );

    expect(screen.getByText('KYC')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cette page est réservée aux super-administrateurs.' })).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels()).toEqual([]);
  });

  it('viewer sur /super-admin/users : le niveau requis vient de minimum_levels, aucun message d’API', async () => {
    chemin = '/super-admin/users';

    rendre(
      <GardeDePageDeConsole>
        <ListeDesUtilisateurs />
      </GardeDePageDeConsole>,
      { compte: COMPTE, gestes: VIEWER },
    );

    expect(screen.getByText('Utilisateurs')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cette page est réservée aux super-administrateurs et au support.' })).toBeInTheDocument();
    expect(screen.getByTestId('page-reservee')).toHaveTextContent('Votre niveau : Lecture');
    expect(document.body).not.toHaveTextContent('Your operator level does not allow this action.');
    await api.auRepos();
    expect(api.appels()).toEqual([]);
  });

  it('lot fidélité 5 — le surtitre est le nom de l’ENTRÉE, jamais celui de l’onglet (« Intelligence artificielle », pas « Usages »)', () => {
    chemin = '/super-admin/ai/usages';

    rendre(
      <GardeDePageDeConsole>
        <p>contenu</p>
      </GardeDePageDeConsole>,
      { compte: COMPTE, gestes: { ...VIEWER, abilities: VIEWER.abilities.filter((g) => g !== 'platform.ai.view') } },
    );

    expect(screen.getByTestId('page-reservee')).toHaveTextContent('Intelligence artificielle');
    expect(screen.getByTestId('page-reservee')).not.toHaveTextContent('Usages');
    expect(screen.queryByText('contenu')).toBeNull();
  });

  it('lot fidélité 5 — viewer sur le Radar : la tête de la page puis la CARTE de famille (maquette f12-annonces a-8)', async () => {
    chemin = '/super-admin/radar';

    rendre(
      <GardeDePageDeConsole>
        <p>contenu</p>
      </GardeDePageDeConsole>,
      { compte: COMPTE, gestes: VIEWER },
    );

    const reservee = screen.getByTestId('page-reservee');
    expect(reservee).toHaveAttribute('data-forme', 'famille');
    expect(screen.getByRole('heading', { name: 'Annonces' })).toBeInTheDocument();
    expect(reservee).toHaveTextContent('Radar');
    expect(reservee).toHaveTextContent('Le Radar est réservé aux opérateurs Support et Super‑admin.');
    expect(reservee).toHaveTextContent('Votre niveau : Lecture');
    expect(screen.getByRole('link', { name: 'Retour à l’accueil' })).toHaveAttribute('href', '/super-admin');
    await api.auRepos();
    expect(api.appels()).toEqual([]);
  });

  it('la coque elle-même pose la garde : support sur /super-admin/kyc, la page n’est pas montée', () => {
    chemin = '/super-admin/kyc';
    const operateur = { id: 179, first_name: 'Awa', last_name: 'Diop', email: 'awa@example.test', roles: [] } as unknown as User;
    // Les lectures de la coque elle-même (compteur de la barre, bandeaux) : pas celles de la page.
    api
      .sur('GET', '/api/admin/moderation', { data: [], meta: { total: 0 } })
      .sur('GET', '/api/announcements/active', { data: [] })
      .sur('GET', '/api/maintenance/status', { data: { active: false } })
      // TCK-3036 — la coque lit aussi la santé, les comptes de sa colonne et les profils du compte.
      .parDefaut({ data: [], meta: { total: 0 } });

    rendre(
      <SuperAdminShell user={operateur} abilities={SUPPORT}>
        <p>contenu de la page KYC</p>
      </SuperAdminShell>,
      { compte: COMPTE, gestes: SUPPORT },
    );

    expect(screen.getByRole('heading', { name: 'Cette page est réservée aux super-administrateurs.' })).toBeInTheDocument();
    expect(screen.queryByText('contenu de la page KYC')).toBeNull();
  });

  it('une route hors inventaire (redirection) passe telle quelle', () => {
    chemin = '/super-admin/system';
    rendre(<GardeDePageDeConsole><p>suite</p></GardeDePageDeConsole>, { compte: COMPTE, gestes: VIEWER });
    expect(screen.getByText('suite')).toBeInTheDocument();
  });
});

describe('AC3 — une lecture en échec n’est pas un refus', () => {
  const MESSAGE_API = 'SQLSTATE[08006] connection refused';

  it('500 : gris, « momentanément indisponible », « Réessayer » relance ; jamais text-destructive ni le message', async () => {
    chemin = '/super-admin/reports';
    const relancer = vi.fn();
    const { container } = rendre(
      <PageDeConsole title="Rapports" lecture={{ chargement: false, erreur: new ApiError(500, { message: MESSAGE_API }), donnee: undefined, onRetry: relancer }}>
        <p>contenu</p>
      </PageDeConsole>,
      { compte: COMPTE, gestes: VIEWER },
    );

    expect(screen.getByText('Momentanément indisponible')).toBeInTheDocument();
    expect(screen.queryByText('contenu')).toBeNull();
    expect(document.body).not.toHaveTextContent(MESSAGE_API);
    expect(container.querySelector('.text-destructive, .bg-destructive, [role="alert"]')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(relancer).toHaveBeenCalledTimes(1);
  });

  it('403 de niveau tardif (geste retiré entre-temps) : « Réservé », pas « indisponible »', () => {
    chemin = '/super-admin/reports';
    const refus = new ApiError(403, { code: 'platform.ability_missing', message: 'Your operator level does not allow this action.' });
    const { container } = rendre(
      <PageDeConsole title="Rapports" lecture={{ chargement: false, erreur: refus, donnee: undefined, onRetry: vi.fn() }}>
        <p>contenu</p>
      </PageDeConsole>,
      { compte: COMPTE, gestes: VIEWER },
    );

    expect(screen.getByTestId('page-reservee')).toBeInTheDocument();
    expect(screen.queryByText('Momentanément indisponible')).toBeNull();
    expect(document.body).not.toHaveTextContent('Your operator level does not allow this action.');
    expect(container.querySelector('.text-destructive, .bg-destructive, [role="alert"]')).toBeNull();
  });

  it('un 403 de second facteur n’est pas un refus de niveau : il ne rend pas « Réservé »', () => {
    chemin = '/super-admin/reports';
    rendre(
      <PageDeConsole title="Rapports" lecture={{ chargement: false, erreur: new ApiError(403, { code: 'two_factor_step_up_required' }), donnee: undefined, onRetry: vi.fn() }}>
        <p>contenu</p>
      </PageDeConsole>,
      { compte: COMPTE, gestes: VIEWER },
    );
    expect(screen.queryByTestId('page-reservee')).toBeNull();
    expect(screen.getByText('Momentanément indisponible')).toBeInTheDocument();
  });
});

describe('Passe des briques (2026-12-04) — la forme des maquettes pour la panne et le chargement', () => {
  it('la panne : la phrase rassurante et « Réessayer » à l’icône de reprise (`PanneLecture`)', () => {
    chemin = '/super-admin/reports';
    rendre(
      <PageDeConsole title="Rapports" lecture={{ chargement: false, erreur: new ApiError(500, {}), donnee: undefined, onRetry: vi.fn() }}>
        <p>contenu</p>
      </PageDeConsole>,
      { compte: COMPTE, gestes: VIEWER },
    );
    expect(screen.getByText('Rien n’est perdu : les données sont à l’abri, seule leur lecture a échoué.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' }).querySelector('svg.lucide-rotate-cw')).not.toBeNull();
  });

  it('une lecture de lignes se charge en table (`SqueletteLignes`) : une tête et une ligne de 40 px par ligne demandée', () => {
    chemin = '/super-admin/reports';
    rendre(
      <PageDeConsole title="Rapports" lecture={{ chargement: true, erreur: null, donnee: undefined, onRetry: vi.fn(), lignesDeSquelette: 4 }}>
        <p>contenu</p>
      </PageDeConsole>,
      { compte: COMPTE, gestes: VIEWER },
    );
    const squelette = screen.getByTestId('etat-de-lecture-chargement');
    expect(squelette).toHaveClass('rounded-xl', 'border', 'bg-card');
    expect(squelette.children).toHaveLength(5);
  });

  it('un squelette de tuiles (`rounded-xl`) garde ses blocs', () => {
    chemin = '/super-admin/reports';
    rendre(
      <PageDeConsole title="Rapports" lecture={{ chargement: true, erreur: null, donnee: undefined, onRetry: vi.fn(), lignesDeSquelette: 3, classeDeLigne: 'h-32 rounded-xl' }}>
        <p>contenu</p>
      </PageDeConsole>,
      { compte: COMPTE, gestes: VIEWER },
    );
    const squelette = screen.getByTestId('etat-de-lecture-chargement');
    expect(squelette).toHaveClass('space-y-2');
    expect(squelette.children).toHaveLength(3);
  });
});
