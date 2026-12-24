/**
 * TCK-3036 (ADR-0142 §§ 1, 3, 8 ; maquette `console-coque` a=c) — la coque de la console, par niveau : rail et colonne
 * (AC1), onglets du téléphone et liens filtrés par l'inventaire (AC2), point de santé (AC3), « Aller à » par niveau
 * (AC4), menu du compte (AC5), bandeau d'impersonation (AC6).
 *
 * Le réseau est doublé (`doublerLApi`) : toute requête que la coque lance doit être déclarée, et une assertion
 * d'absence se juge après `await api.auRepos()`.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { IMPERSONATION_MARKER_COOKIE } from '@/lib/impersonation';
import { autorisationDepuis, gesteDeLaRoute } from '@/lib/navigation/inventaire-console';
import type { PlatformAbilities, PlatformAbility } from '@/lib/platform-abilities';
import { doublerLApi, type ApiSimulee } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { User } from '@/types/user';
import { SuperAdminShell } from '../SuperAdminShell';
import { DeclarerEnTete } from '../en-tete-de-la-coque';

let chemin = '/super-admin';
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => chemin,
}));

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: [
    'platform.console.access',
    'platform.reports.view',
    'platform.health.view',
    'platform.agencies.view',
    'platform.users.view',
    'platform.users.support',
    'platform.users.block',
    'platform.moderation.view',
    'platform.search.global',
    'platform.radar.operate',
  ],
};

const operateur = { id: 1, first_name: 'Awa', last_name: 'Diop', email: 'awa@takussan.sn', roles: [] } as unknown as User;

const api = doublerLApi();

interface Options {
  readonly sante?: 'ok' | 'degraded';
  /** Les profils d'espace du compte (`GET /api/me/profiles`). */
  readonly profils?: readonly object[];
}

/** Ce que la coque lit : santé, profils, files, bandeaux. Tout le reste répond vide. */
function servirLaCoque(a: ApiSimulee, { sante = 'ok', profils = [] }: Options = {}) {
  a.sur('GET', '/api/admin/health', { data: { status: sante, generated_at: '2026-12-03T10:00:00Z' } })
    .sur('GET', '/api/me/profiles', { data: profils, meta: { active_profile_id: null } })
    .sur('GET', '/api/admin/kyc', { data: [], meta: { total: 1 } })
    .sur('GET', '/api/admin/radar/dashboard', { data: { follow_ups_due: 5 } })
    .parDefaut({ data: [], meta: { total: 0 } });
}

function rendreLaCoque(abilities: PlatformAbilities, options: Options = {}) {
  servirLaCoque(api, options);
  return rendre(
    <SuperAdminShell user={operateur} abilities={abilities}>
      <p>contenu de la page</p>
    </SuperAdminShell>,
    { compte: { utilisateur: operateur as never }, gestes: abilities },
  );
}

const rail = () => screen.getByRole('navigation', { name: 'Familles de la console' });
const onglets = () => screen.getByRole('navigation', { name: 'Navigation de la console' });
const nomsDe = (racine: HTMLElement, role: 'button' | 'link') => within(racine).getAllByRole(role).map((e) => e.textContent?.trim());

afterEach(() => {
  chemin = '/super-admin';
  document.cookie = `${IMPERSONATION_MARKER_COOKIE}=; max-age=0; path=/`;
});

describe('AC1 — super_admin sur /super-admin/kyc : six familles, « Comptes » active, ses six pages, « KYC » active', () => {
  it('rail et colonne', () => {
    chemin = '/super-admin/kyc';
    rendreLaCoque(SUPER_ADMIN);

    expect(nomsDe(rail(), 'button')).toEqual(['Accueil', 'Comptes', 'Argent', 'Confiance', 'Radar', 'Plateforme']);
    const comptes = within(rail()).getByRole('button', { name: 'Comptes' });
    expect(comptes).toHaveAttribute('aria-pressed', 'true');
    expect(comptes).toHaveAttribute('aria-current', 'location');

    const colonne = screen.getByRole('navigation', { name: 'Pages de la famille Comptes' });
    expect(within(colonne).getByRole('heading', { name: 'Comptes' })).toBeInTheDocument();
    const pages = within(colonne).getAllByRole('link');
    expect(pages).toHaveLength(6);
    expect(within(colonne).getByRole('link', { current: 'page' })).toHaveAttribute('href', '/super-admin/kyc');
  });

  it('une famille choisie au rail remplit la colonne sans naviguer, et la famille de la page reste « courante »', async () => {
    chemin = '/super-admin/kyc';
    rendreLaCoque(SUPER_ADMIN);
    await userEvent.setup().click(within(rail()).getByRole('button', { name: 'Radar' }));
    // La colonne du bureau (et le panneau de la tablette, que jsdom rend aussi : seule la feuille de style les départage).
    expect(screen.getAllByRole('navigation', { name: 'Pages de la famille Radar' }).length).toBeGreaterThan(0);
    expect(within(rail()).getByRole('button', { name: 'Comptes' })).toHaveAttribute('aria-current', 'location');
  });
});

describe('AC-F6 — entre `md` et `lg`, la colonne en panneau superposé', () => {
  it('un clic sur une famille ouvre le panneau, `Échap` le ferme ; le `main` n’est pas dans le panneau', async () => {
    const { container } = rendreLaCoque(SUPER_ADMIN);
    const utilisateur = userEvent.setup();
    await utilisateur.click(within(rail()).getByRole('button', { name: 'Radar' }));
    const panneau = container.querySelector('[data-slot="panneau-de-la-tablette"]');
    expect(panneau).not.toBeNull();
    expect(panneau).toHaveClass('absolute', 'md:block', 'lg:hidden');
    expect(panneau!.contains(screen.getByRole('main'))).toBe(false);
    await utilisateur.keyboard('{Escape}');
    expect(container.querySelector('[data-slot="panneau-de-la-tablette"]')).toBeNull();
  });
});

// Passe de fidélité 08 (maquette `console-alertes` a-0, a-2 au téléphone) : l'en-tête titre l'ENTRÉE (« Alertes »),
// jamais l'onglet de la page (« Règles ») ; une page absente des onglets met « Menu » en avant.
describe('T1/T2 — titre de l’entrée, « Menu » en avant hors des onglets', () => {
  it('sur un onglet d’entrée (/super-admin/alerts/rules), l’en-tête titre « Alertes » et « Menu » est en avant', () => {
    chemin = '/super-admin/alerts/rules';
    const { container } = rendreLaCoque(SUPER_ADMIN);
    expect(container.querySelector('[data-slot="en-tete-de-la-console"]')).toHaveTextContent(/^Alertes/);
    expect(container.querySelector('[data-onglet="menu"]')).toHaveClass('font-semibold');
  });

  it('sur une page des onglets (/super-admin/kyc), « Menu » reste au repos', () => {
    chemin = '/super-admin/kyc';
    const { container } = rendreLaCoque(SUPER_ADMIN);
    expect(container.querySelector('[data-onglet="menu"]')).not.toHaveClass('font-semibold');
    expect(container.querySelector('[data-onglet="kyc"]')).toHaveClass('font-semibold');
  });
});

describe('AC2 — chaque niveau ne voit que ce qu’il peut ouvrir', () => {
  it.each([
    ['viewer', VIEWER, ['Accueil', 'Comptes', 'Plateforme'], ['Accueil', 'Agences', 'Santé', 'Menu']],
    ['support', SUPPORT, ['Accueil', 'Comptes', 'Confiance', 'Radar', 'Plateforme'], ['Accueil', 'Recherche', 'Modération', 'Radar', 'Menu']],
    ['super_admin', SUPER_ADMIN, ['Accueil', 'Comptes', 'Argent', 'Confiance', 'Radar', 'Plateforme'], ['Accueil', 'Modération', 'KYC', 'Santé', 'Menu']],
  ] as const)('%s : rail et onglets du téléphone', (_niveau, abilities, familles, cases) => {
    rendreLaCoque(abilities);
    expect(nomsDe(rail(), 'button')).toEqual(familles);
    const libelles = within(onglets())
      .getAllByRole('listitem')
      .map((li) => li.querySelector('span.max-w-full')?.textContent);
    expect(libelles).toEqual(cases);
  });

  it.each([
    ['viewer', VIEWER],
    ['support', SUPPORT],
    ['super_admin', SUPER_ADMIN],
  ] as const)('%s : aucun lien de la coque vers une route dont le geste manque (dérivé de l’inventaire)', async (_niveau, abilities) => {
    const { container } = rendreLaCoque(abilities);
    // Toutes les familles, l'une après l'autre, dans la colonne.
    const peut = autorisationDepuis((g?: PlatformAbility) => (g === undefined ? abilities.level === 'super_admin' : abilities.abilities.includes(g)));
    const hrefs = new Set<string>();
    for (const bouton of within(rail()).getAllByRole('button')) {
      await userEvent.setup().click(bouton);
      container.querySelectorAll('a[href^="/super-admin"]').forEach((a) => hrefs.add(a.getAttribute('href')!));
    }
    expect(hrefs.size).toBeGreaterThan(2);
    const refuses = [...hrefs].filter((href) => {
      const geste = gesteDeLaRoute(href.split('?')[0]!);
      return geste !== null && !peut(geste);
    });
    expect(refuses).toEqual([]);
  });

  // Passe de fidélité 08 (maquette c-1, « Modération en lecture ») : une file que le niveau lit sans la décider ne
  // porte pas de compte — ni requête, ni pastille. Le Radar, que le support opère, garde le sien.
  it('support : aucune requête de compte de la modération qu’il lit sans la décider ; le Radar, oui', async () => {
    rendreLaCoque(SUPPORT);
    await api.auRepos();
    const chemins = api.appels().map((a) => a.chemin);
    expect(chemins).not.toContain('/api/admin/moderation');
    expect(chemins).toContain('/api/admin/radar/dashboard');
  });

  it('viewer : aucune requête de compte de file (KYC, passages, modération), ni du Radar', async () => {
    rendreLaCoque(VIEWER);
    await api.auRepos();
    const chemins = api.appels().map((a) => a.chemin);
    expect(chemins).not.toContain('/api/admin/kyc');
    expect(chemins).not.toContain('/api/admin/moderation');
    expect(chemins).not.toContain('/api/admin/radar/dashboard');
    expect(chemins.some((c) => c.startsWith('/api/admin/agency-upgrade-requests'))).toBe(false);
  });
});

describe('AC3 — le point de santé', () => {
  it('dégradée : point `destructive` sur « Plateforme » du rail, l’entrée « Santé » et l’onglet « Santé »', async () => {
    chemin = '/super-admin/system/health';
    const { container } = rendreLaCoque(VIEWER, { sante: 'degraded' });
    const plateforme = within(rail()).getByRole('button', { name: /Plateforme/ });
    await waitFor(() => expect(plateforme.querySelector('[data-slot="point-de-sante"][data-etat="degradee"]')).not.toBeNull());
    expect(container.querySelector('[data-entree="sante"] [data-slot="point-de-sante"]')).toHaveClass('bg-destructive');
    expect(container.querySelector('[data-onglet="sante"] [data-slot="point-de-sante"]')).toHaveClass('bg-destructive');
  });

  // TCK-3072 (AC2) — tout `ok` : le point est ÉTEINT (ni vert ni rouge), dans la colonne, le rail et l'onglet.
  it('bonne : le point de santé est éteint — aucun point, ni vert ni rouge (TCK-3072 AC2)', async () => {
    chemin = '/super-admin/system/health';
    const { container } = rendreLaCoque(VIEWER, { sante: 'ok' });
    await waitFor(() => expect(api.appels('/api/admin/health')).toHaveLength(1));
    await api.auRepos();
    expect(container.querySelector('[data-entree="sante"]')).not.toBeNull();
    expect(container.querySelector('[data-slot="point-de-sante"]')).toBeNull();
    expect(container.querySelector('.bg-success')).toBeNull();
    expect(container.querySelector('.bg-destructive')).toBeNull();
  });

  it('sans le geste `platform.health.view` : aucune requête de santé', async () => {
    rendreLaCoque({ level: 'viewer', abilities: ['platform.console.access', 'platform.agencies.view'] });
    await api.auRepos();
    expect(api.appels('/api/admin/health')).toEqual([]);
  });
});

describe('AC4 — « Aller à » avec « dakar », par niveau', () => {
  const AGENCES = { data: [{ id: 3, name: 'Dakar Immo', city: 'Dakar', status: 'active', is_verified: true }] };
  const RECHERCHE = {
    data: [
      { type: 'agency', id: 3, label: 'Dakar Immo', sublabel: 'dakar-immo', agency: null, url: '/super-admin/agencies/3' },
      { type: 'user', id: 9, label: 'Ibrahima Fall', sublabel: 'ibrahima@dakarimmo.sn', agency: { id: 3, name: 'Dakar Immo' }, url: '/super-admin/users/9' },
      { type: 'property', id: 12, label: 'Appartement F4 · Mermoz, Dakar', sublabel: 'PR-V5YI8BAX', agency: { id: 3, name: 'Dakar Immo' }, url: null },
    ],
  };

  async function chercher(abilities: PlatformAbilities) {
    api.sur('GET', '/api/admin/agencies', AGENCES).sur('GET', '/api/admin/search', RECHERCHE);
    rendreLaCoque(abilities);
    const utilisateur = userEvent.setup();
    await utilisateur.click(screen.getAllByRole('button', { name: 'Aller à' })[0]!);
    await utilisateur.type(await screen.findByRole('combobox', { name: 'Aller à' }), 'dakar');
    const liste = await screen.findByRole('listbox');
    // La requête est marquée dans le libellé (`mark`) : le texte de l'option est coupé, son nom accessible ne l'est pas.
    await waitFor(() => expect(within(liste).getByRole('option', { name: /^Dakar Immo/ })).toBeInTheDocument());
    await api.auRepos();
    return within(screen.getByRole('listbox'))
      .getAllByRole('group')
      .map((g) => g.firstElementChild?.textContent);
  }

  it('viewer : « Pages » et « Agences », et la recherche globale n’est jamais interrogée', async () => {
    expect(await chercher(VIEWER)).toEqual(['Pages', 'Agences']);
    expect(api.appels('/api/admin/search')).toEqual([]);
  });

  it('support : aussi « Personnes »', async () => {
    expect(await chercher(SUPPORT)).toEqual(['Pages', 'Agences', 'Personnes']);
    expect(api.appels('/api/admin/search').length).toBeGreaterThan(0);
  });

  it('super_admin : aussi « À traiter » et « Biens »', async () => {
    expect(await chercher(SUPER_ADMIN)).toEqual(['Pages', 'À traiter', 'Agences', 'Personnes', 'Biens']);
  });

  it('aucune sous-ligne d’agence n’est un slug : ville et état', async () => {
    await chercher(SUPPORT);
    const agences = screen.getAllByRole('option').filter((o) => o.getAttribute('data-groupe') === 'agences');
    expect(agences).toHaveLength(1);
    expect(agences[0]).toHaveTextContent('Dakar · vérifiée');
    expect(screen.getByRole('listbox')).not.toHaveTextContent('dakar-immo');
    // La requête, marquée dans le libellé de la donnée (maquette c-3), casse et accents repliés.
    expect(within(agences[0]!).getByText('Dakar', { selector: 'mark' })).toBeInTheDocument();
  });

  it('moins de 3 caractères : le dit, et n’interroge aucune donnée', async () => {
    rendreLaCoque(SUPPORT);
    const utilisateur = userEvent.setup();
    await utilisateur.click(screen.getAllByRole('button', { name: 'Aller à' })[0]!);
    await utilisateur.type(await screen.findByRole('combobox', { name: 'Aller à' }), 'da');
    expect(screen.getByText('Au moins 3 caractères pour chercher dans les données.')).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels('/api/admin/search')).toEqual([]);
    expect(api.appels('/api/admin/agencies')).toEqual([]);
  });

  // TCK-3073 — les phrases de l'ancien index système survivent en sous-ligne de leurs pages.
  it('Santé, Maintenance et Paramètres portent leur description en sous-ligne, les autres pages leur famille', async () => {
    rendreLaCoque(SUPER_ADMIN);
    const utilisateur = userEvent.setup();
    await utilisateur.click(screen.getAllByRole('button', { name: 'Aller à' })[0]!);
    await utilisateur.type(await screen.findByRole('combobox', { name: 'Aller à' }), 'plateforme');
    const options = await screen.findAllByRole('option');
    // « ↵ » : la touche de l'option active (maquette), masquée au lecteur d'écran mais présente dans le texte.
    const sousLigneDe = (libelle: string) =>
      options.find((o) => o.textContent?.startsWith(libelle))?.textContent?.slice(libelle.length).replace(/↵$/, '');
    expect(sousLigneDe('Santé')).toBe('État des dépendances — base, cache, stockage, envois — et files de tâches.');
    expect(sousLigneDe('Maintenance')).toBe('Fermer la plateforme aux utilisateurs, avec un message et une fenêtre.');
    expect(sousLigneDe('Paramètres')).toBe('Devises, formats, frais et limites techniques de la plateforme.');
    expect(options.some((o) => o.textContent?.endsWith('Plateforme'))).toBe(true);
  });

  // TCK-3418 (P288.03) — même forme que la palette de `/app` : bornée à l'écran, sa liste doit pouvoir rétrécir.
  it('dès md, la liste défile et rétrécit sous la borne de la fenêtre', async () => {
    rendreLaCoque(SUPER_ADMIN);
    await userEvent.setup().click(screen.getAllByRole('button', { name: 'Aller à' })[0]!);
    const zone = (await screen.findByRole('listbox', { name: 'Aller à' })).parentElement!;
    expect(zone).toHaveClass('min-h-0', 'overflow-y-auto', 'md:flex-initial');
    expect(zone).not.toHaveClass('md:flex-none');
  });

  it('⌘ K / Ctrl K ouvre la palette depuis toute page', async () => {
    rendreLaCoque(VIEWER);
    await userEvent.setup().keyboard('{Control>}k{/Control}');
    expect(await screen.findByRole('combobox', { name: 'Aller à' })).toBeInTheDocument();
  });
});

describe('AC5 — le menu du compte', () => {
  const ouvrir = async () => {
    await userEvent.setup().click(screen.getByRole('button', { name: 'Menu du compte de Awa Diop' }));
    return screen.findByRole('dialog');
  };

  it('support sans espace : le niveau et sa phrase, la double authentification, pas d’« Ouvrir mon espace Takussan »', async () => {
    rendreLaCoque(SUPPORT, { profils: [] });
    const menu = await ouvrir();
    await api.auRepos();
    expect(within(menu).getByText('Support')).toBeInTheDocument();
    expect(within(menu).getByText(/recherche globale/)).toBeInTheDocument();
    expect(within(menu).getByRole('link', { name: 'Ma double authentification' })).toHaveAttribute('href', '/app/profile/security');
    expect(within(menu).queryByText(/Ouvrir mon espace Takussan/)).toBeNull();
    expect(within(menu).getByRole('button', { name: 'Déconnexion' })).toBeInTheDocument();
  });

  it('super_admin qui a une agence : « Ouvrir mon espace Takussan · Dakar Immo » ; ni Administration, ni retour, ni profil', async () => {
    rendreLaCoque(SUPER_ADMIN, {
      profils: [{ id: 'agency_admin:4', type: 'agency_admin', numeric_id: 4, agency_id: 3, agency: { id: 3, name: 'Dakar Immo', slug: 'dakar-immo', kind: 'standard' }, status: 'active', created_at: null }],
    });
    const menu = await ouvrir();
    expect(await within(menu).findByRole('link', { name: 'Ouvrir mon espace Takussan · Dakar Immo' })).toHaveAttribute('href', '/app');
    for (const absent of [/Administration/, /Retour à l.espace perso/, /Mon profil/]) expect(screen.queryByText(absent)).toBeNull();
  });
});

describe('AC6 — la session d’impersonation se dit sur toute page de la console', () => {
  it('le bandeau paraît (bureau et téléphone), « Quitter » appelle l’arrêt et le bandeau disparaît', async () => {
    chemin = '/super-admin/agencies';
    document.cookie = `${IMPERSONATION_MARKER_COOKIE}=1; path=/`;
    api
      .sur('GET', '/api/impersonation/current', {
        data: { target: { id: 42, name: 'Awa Ndiaye' }, expires_at: '2026-12-03T14:32:00Z', reason: 'ticket 4821' },
      })
      .sur('POST', '/api/impersonation/stop', () => {
        document.cookie = `${IMPERSONATION_MARKER_COOKIE}=; max-age=0; path=/`;
        return null;
      });
    rendreLaCoque(SUPER_ADMIN);

    await waitFor(() => expect(document.querySelector('[data-slot="bandeau-d-impersonation"]')).not.toBeNull());
    const zone = document.querySelector<HTMLElement>('[data-slot="bandeau-d-impersonation"]')!;
    expect(zone).toHaveTextContent('Vous consultez le compte de Awa Ndiaye en lecture seule');
    expect(zone).toHaveTextContent('Compte de Awa Ndiaye · lecture seule');
    expect(within(zone).getByRole('link', { name: 'Ouvrir son espace' })).toHaveAttribute('href', '/app');

    await act(async () => {
      await userEvent.setup().click(within(zone).getByRole('button', { name: 'Quitter' }));
    });
    await waitFor(() => expect(document.querySelector('[data-slot="bandeau-d-impersonation"]')).toBeNull());
    expect(api.appels('/api/impersonation/stop')).toHaveLength(1);
  });

  it('sans session : aucun bandeau, et aucune lecture de la session sans son témoin', async () => {
    rendreLaCoque(SUPER_ADMIN);
    await api.auRepos();
    expect(document.querySelector('[data-slot="bandeau-d-impersonation"]')).toBeNull();
    expect(api.appels('/api/impersonation/current')).toEqual([]);
  });
});

describe('ADR-0142 (amendement du 2026-12-03) — une page de détail se déclare : « ← » et son nom au téléphone, sans onglets', () => {
  it('forme="detail" : la flèche de retour vers le repli, le titre déclaré, ni pastille « Console » ni onglets', async () => {
    chemin = '/super-admin/radar/advertisers/9';
    servirLaCoque(api);
    const { container } = rendre(
      <SuperAdminShell user={operateur} abilities={SUPER_ADMIN}>
        <DeclarerEnTete forme="detail" titre="Moussa Diop" repli="/super-admin/radar/advertisers?queue=replied" />
        <p>fiche</p>
      </SuperAdminShell>,
      { compte: { utilisateur: operateur as never }, gestes: SUPER_ADMIN },
    );
    const entete = container.querySelector('[data-slot="en-tete-de-la-console"]') as HTMLElement;
    await waitFor(() => expect(entete).toHaveAttribute('data-forme', 'detail'));
    expect(entete).toHaveTextContent(/^Moussa Diop/);
    expect(within(entete).getByRole('link', { name: 'Retour' })).toHaveAttribute('href', '/super-admin/radar/advertisers?queue=replied');
    expect(within(entete).queryByText('Console')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Navigation de la console' })).toBeNull();
    expect(container.querySelector('[data-barre-onglets]')).toBeNull();
  });

  it('lot fidélité 5 — une racine nommée (la carte d’une famille réservée) titre la barre du téléphone, onglets gardés', async () => {
    chemin = '/super-admin/radar';
    servirLaCoque(api);
    const { container } = rendre(
      <SuperAdminShell user={operateur} abilities={VIEWER}>
        <DeclarerEnTete forme="racine" titre="Radar" />
        <p>réservé</p>
      </SuperAdminShell>,
      { compte: { utilisateur: operateur as never }, gestes: VIEWER },
    );
    const entete = container.querySelector('[data-slot="en-tete-de-la-console"]') as HTMLElement;
    await waitFor(() => expect(entete).toHaveTextContent(/^Radar/));
    expect(entete).not.toHaveTextContent(/^Annonces/);
    expect(entete).not.toHaveAttribute('data-forme', 'detail');
    expect(container.querySelector('[data-barre-onglets]')).not.toBeNull();
  });

  it('lot fidélité 5 — sans déclaration, la barre garde le nom de l’entrée (« Annonces »)', async () => {
    chemin = '/super-admin/radar';
    servirLaCoque(api);
    const { container } = rendre(
      <SuperAdminShell user={operateur} abilities={SUPER_ADMIN}>
        <p>annonces</p>
      </SuperAdminShell>,
      { compte: { utilisateur: operateur as never }, gestes: SUPER_ADMIN },
    );
    const entete = container.querySelector('[data-slot="en-tete-de-la-console"]') as HTMLElement;
    await waitFor(() => expect(entete).toHaveTextContent(/^Annonces/));
  });

  it('passe des briques (TCK-3084) — les actions déclarées par un détail sont derrière « ⋯ », suivies du menu de la console', async () => {
    chemin = '/super-admin/agencies/1';
    servirLaCoque(api);
    const user = userEvent.setup();
    const { container } = rendre(
      <SuperAdminShell user={operateur} abilities={SUPER_ADMIN}>
        <DeclarerEnTete forme="detail" titre="Dakar Immo" repli="/super-admin/agencies" actions={<button type="button">Profil public</button>} />
        <p>fiche</p>
      </SuperAdminShell>,
      { compte: { utilisateur: operateur as never }, gestes: SUPER_ADMIN },
    );
    const entete = container.querySelector('[data-slot="en-tete-de-la-console"]') as HTMLElement;
    await waitFor(() => expect(entete).toHaveAttribute('data-forme', 'detail'));
    expect(screen.queryByRole('button', { name: 'Profil public' })).toBeNull();
    await user.click(within(entete).getByRole('button', { name: 'Plus d’actions' }));
    const feuille = await screen.findByRole('dialog', { name: 'Dakar Immo' });
    expect(within(feuille).getByRole('button', { name: 'Profil public' })).toBeInTheDocument();
    // Aucune action perdue, et le menu de la console reste à un geste.
    await user.click(within(feuille).getByRole('button', { name: 'Menu de la console' }));
    expect(await screen.findByRole('dialog', { name: 'Awa Diop' })).toBeInTheDocument();
  });

  it('coque gelée (2026-12-04) — un geste choisi dans la feuille de « ⋯ » la ferme ; le titre de la barre est un span, pas un h1', async () => {
    chemin = '/super-admin/agencies/1';
    servirLaCoque(api);
    const user = userEvent.setup();
    const geste = vi.fn();
    const { container } = rendre(
      <SuperAdminShell user={operateur} abilities={SUPER_ADMIN}>
        <DeclarerEnTete forme="detail" titre="Dakar Immo" repli="/super-admin/agencies" actions={<button type="button" onClick={geste}>Suspendre…</button>} />
        <p>fiche</p>
      </SuperAdminShell>,
      { compte: { utilisateur: operateur as never }, gestes: SUPER_ADMIN },
    );
    const entete = container.querySelector('[data-slot="en-tete-de-la-console"]') as HTMLElement;
    await waitFor(() => expect(entete).toHaveAttribute('data-forme', 'detail'));
    // Le `<h1>` appartient à la page (ADR-0142, coque gelée) : la barre n'en porte aucun.
    expect(within(entete).queryByRole('heading')).toBeNull();
    expect(within(entete).getByText('Dakar Immo').tagName).toBe('SPAN');
    await user.click(within(entete).getByRole('button', { name: 'Plus d’actions' }));
    const feuille = await screen.findByRole('dialog', { name: 'Dakar Immo' });
    await user.click(within(feuille).getByRole('button', { name: 'Suspendre…' }));
    expect(geste).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Dakar Immo' })).toBeNull());
  });

  it('passe des briques — sans action déclarée, « ⋯ » ouvre le menu de la console, comme avant', async () => {
    chemin = '/super-admin/radar/advertisers/9';
    servirLaCoque(api);
    const user = userEvent.setup();
    const { container } = rendre(
      <SuperAdminShell user={operateur} abilities={SUPER_ADMIN}>
        <DeclarerEnTete forme="detail" titre="Moussa Diop" repli="/super-admin/radar/advertisers" />
        <p>fiche</p>
      </SuperAdminShell>,
      { compte: { utilisateur: operateur as never }, gestes: SUPER_ADMIN },
    );
    const entete = container.querySelector('[data-slot="en-tete-de-la-console"]') as HTMLElement;
    await waitFor(() => expect(entete).toHaveAttribute('data-forme', 'detail'));
    const plus = within(entete).getByRole('button', { name: 'Plus d’actions' });
    expect(plus).not.toHaveAttribute('data-slot', 'actions-du-detail');
    await user.click(plus);
    expect(await screen.findByRole('dialog', { name: 'Awa Diop' })).toBeInTheDocument();
  });

  it('le titre que PageHeader déclare de lui-même (sans forme) ne change rien : titre de l’entrée, onglets', () => {
    chemin = '/super-admin/kyc';
    servirLaCoque(api);
    const { container } = rendre(
      <SuperAdminShell user={operateur} abilities={SUPER_ADMIN}>
        <DeclarerEnTete priorite="en-tete-de-page" titre="Un titre de page" />
        <p>liste</p>
      </SuperAdminShell>,
      { compte: { utilisateur: operateur as never }, gestes: SUPER_ADMIN },
    );
    const entete = container.querySelector('[data-slot="en-tete-de-la-console"]') as HTMLElement;
    expect(entete).not.toHaveAttribute('data-forme');
    expect(entete).toHaveTextContent(/^KYC/);
    expect(onglets()).toBeInTheDocument();
  });
});
