import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi, type AppelSimule } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import SuperAdminUsersPage from '@/app/(super-admin)/super-admin/users/page';

/**
 * TCK-3087 (audit 09, chantier D ; décision 4a) — la liste des personnes : la recherche d'abord, des jetons d'état,
 * une table d'état, l'arrivée « récemment consultées », et plus aucune impersonation dans la liste. Absorbe les tests
 * de la page d'avant (TCK-243, TCK-360, TCK-363 : filtres dans l'URL, jeton invalide, réinitialisation, retour en
 * page 1 ; TCK-292 : panne traduite ; TCK-3082 : « Impersonifier » par l'objet, retiré par 4a).
 */
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/users',
}));

const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view', 'platform.users.view', 'platform.users.support', 'platform.users.block'],
};

const personne = (id: number, prenom: string, nom: string, extra: Record<string, unknown> = {}) => ({
  id,
  first_name: prenom,
  last_name: nom,
  full_name: `${prenom} ${nom}`,
  email: `${prenom.toLowerCase()}@exemple.sn`,
  phone: null,
  status: 'active',
  email_verified_at: '2026-01-01T00:00:00Z',
  phone_verified_at: null,
  two_factor_enabled: false,
  last_login_at: null,
  locked_until: null,
  created_at: '2026-01-01T00:00:00Z',
  roles: [],
  who: [{ kind: 'customer', agency: null, level: null }],
  ...extra,
});

const AWA = personne(2, 'Awa', 'Ndiaye', {
  phone: '77 412 33 21',
  phone_verified_at: '2026-01-02T00:00:00Z',
  locked_until: '2026-12-03T14:30:00Z',
  who: [{ kind: 'tenant', agency: { id: 12, name: 'Dakar Immo' }, level: null }],
});
const MOUSSA = personne(3, 'Moussa', 'Diop', {
  two_factor_enabled: true,
  who: [
    { kind: 'owner', agency: { id: 14, name: 'Thiès Properties' }, level: null },
    { kind: 'agency_admin', agency: { id: 12, name: 'Dakar Immo' }, level: null },
  ],
});
const PAPE = personne(5, 'Pape', 'Ndiaye', { roles: ['super_admin'], who: [{ kind: 'operator', agency: null, level: 'support' }] });
const OUSMANE = personne(4, 'Ousmane', 'Sarr', { status: 'blocked', who: [{ kind: 'agent', agency: { id: 14, name: 'Thiès Properties' }, level: null }] });
const BINETA = personne(6, 'Bineta', 'Faye');

const api = doublerLApi();
let lignes: unknown[] = [AWA, MOUSSA, OUSMANE, PAPE, BINETA];
const COMPTES = { locked: 1, blocked: 1, no_2fa: 4, phone_unverified: 2 };
api.sur('GET', '/api/admin/users', (appel: AppelSimule) => {
  const recentes = appel.requete.get('filter[viewed_by_me]') === '1';
  const une = appel.requete.get('per_page') === '1';
  const data = une ? lignes.slice(0, 1) : lignes;
  return {
    data,
    meta: {
      total: une ? 18240 : data.length,
      current_page: 1,
      last_page: 1,
      counts: recentes ? { locked: 0, blocked: 0, no_2fa: 0, phone_unverified: 0 } : COMPTES,
      ...(recentes ? { total_users: 18240 } : {}),
    },
  };
});
api.parDefaut({ data: [], meta: { total: 0, current_page: 1, last_page: 1 } });

const monter = (url = '', gestes: PlatformAbilities = SUPER_ADMIN) => {
  lignes = [AWA, MOUSSA, OUSMANE, PAPE, BINETA];
  return rendre(
    <ToastProvider>
      <SuperAdminUsersPage />
    </ToastProvider>,
    { compte: { utilisateur: { id: 1, roles: [] } }, gestes, url },
  );
};

const lectures = () => api.appels('/api/admin/users').filter((a) => a.requete.get('per_page') !== '1');
const derniere = () => lectures().at(-1)!.requete;

describe('AC1 — la recherche d’abord ; « Qui » en clair', () => {
  it('« 77 412 » part en filter[search] et l’URL le porte', async () => {
    const u = userEvent.setup();
    monter();
    const champ = await screen.findByRole('searchbox', { name: /Rechercher une personne/ });
    await u.type(champ, '77 412');
    fireEvent.blur(champ);
    await waitFor(() => expect(new URLSearchParams(navigationDeTest.requete()).get('search')).toBe('77 412'));
    await waitFor(() => expect(derniere().get('filter[search]')).toBe('77 412'));
    expect(await screen.findByText(/5 personnes pour « 77 412 »/)).toBeInTheDocument();
  });

  it('une référence de bail part telle quelle et trouve la locataire', async () => {
    monter('search=B-2024-031');
    lignes = [AWA];
    await screen.findByTestId('super-admin-user-2');
    expect(derniere().get('filter[search]')).toBe('B-2024-031');
  });

  it('« Qui » : locataire chez, admin de, opérateur, agent ; jamais un code, jamais « — »', async () => {
    monter('search=a');
    const ligne = (id: number) => screen.findByTestId(`super-admin-user-${id}`);
    expect(await ligne(2)).toHaveTextContent('Locataire chez Dakar Immo');
    expect(await ligne(3)).toHaveTextContent('Admin de Dakar Immo · +1');
    expect(await ligne(5)).toHaveTextContent('Opérateur · Support');
    expect(await ligne(4)).toHaveTextContent('Agent · Thiès Properties');
    expect(await ligne(6)).toHaveTextContent('Cliente · aucune agence');
    const table = screen.getByTestId('table-des-utilisateurs');
    expect(table).not.toHaveTextContent('agency_admin');
    expect(within(table).queryByText('—')).toBeNull();
  });

  it('État et sécurité : verrouillée jusqu’à…, bloquée ; trois pictogrammes nommés', async () => {
    monter('search=a');
    expect(await screen.findByTestId('super-admin-user-2')).toHaveTextContent(/Verrouillée jusqu’à \d{2}:\d{2}/);
    expect(screen.getByTestId('super-admin-user-4')).toHaveTextContent('Bloquée');
    const securite = within(screen.getByTestId('super-admin-user-2')).getByTestId('securite');
    expect(within(securite).getByRole('button', { name: 'E-mail vérifié' })).toBeInTheDocument();
    expect(within(securite).getByRole('button', { name: 'Téléphone vérifié' })).toBeInTheDocument();
    expect(within(securite).getByRole('button', { name: 'Sans double authentification' })).toBeInTheDocument();
  });
});

describe('AC2 — 4a : aucune impersonation dans la liste', () => {
  it('super_admin : ni « Impersonifier » ni « Consulter en tant que » dans le DOM entier', async () => {
    monter('search=a');
    await screen.findByTestId('super-admin-user-2');
    expect(document.body).not.toHaveTextContent(/Impersonifier|Consulter en tant que/);
    expect(screen.getByTestId('pied-des-utilisateurs')).toHaveTextContent(
      'Les gestes (débloquer, réinitialiser, consulter en tant que…) sont sur la fiche de la personne.',
    );
    expect(api.appels('/api/impersonation/start')).toEqual([]);
    expect(document.title).toBe('Utilisateurs · Console Takussan');
  });
});

describe('Arrivée, jetons, vide', () => {
  it('sans recherche : les personnes récemment consultées, et les comptes des jetons d’une lecture à part', async () => {
    monter();
    expect(await screen.findByTestId('compte-des-personnes')).toHaveTextContent(
      /5 personnes récemment consultées · cherchez pour en trouver d’autres parmi 18\s240/,
    );
    expect(derniere().get('filter[viewed_by_me]')).toBe('1');
    // Les comptes : ceux de la lecture sans « récemment consultées » (4), pas ceux des consultées (0).
    const jeton = () => document.querySelector('[data-jeton="no_2fa"]');
    await waitFor(() => expect(jeton()).toHaveTextContent('4'));
    const comptes = api.appels('/api/admin/users').find((a) => a.requete.get('per_page') === '1');
    expect(comptes?.requete.get('filter[viewed_by_me]') ?? '').toBe('');
  });

  it('le jeton « Verrouillés » pose etat=locked dans l’URL et filter[state]=locked', async () => {
    const u = userEvent.setup();
    monter('search=a');
    await screen.findByTestId('super-admin-user-2');
    await u.click(document.querySelector('[data-jeton="locked"]') as HTMLElement);
    expect(new URLSearchParams(navigationDeTest.requete()).get('etat')).toBe('locked');
    await waitFor(() => expect(derniere().get('filter[state]')).toBe('locked'));
    expect(await screen.findByText(/le verrou se lève seul après 15 min/)).toBeInTheDocument();
  });

  it('aucun résultat : la recherche est redite, et l’aide nomme les autres clés', async () => {
    lignes = [];
    rendre(<SuperAdminUsersPage />, { compte: { utilisateur: { id: 1 } }, gestes: SUPPORT, url: 'search=77 999' });
    lignes = [];
    expect(await screen.findByText('Aucune personne pour « 77 999 »')).toBeInTheDocument();
    expect(screen.getByText('Vérifiez le numéro, ou cherchez par nom, par e-mail ou par référence de bail (B-2024-031).')).toBeInTheDocument();
  });
});

describe('AC8 — non-régression : filtres dans l’URL (TCK-363)', () => {
  it('rôle, agence, statut, e-mail vérifié, double authentification partent au serveur ; le panneau est ouvert', async () => {
    monter('role=agent&agency=12&status=blocked&email=1&twoFactor=0');
    await screen.findByTestId('filtres-des-utilisateurs');
    await waitFor(() => expect(lectures().length).toBeGreaterThan(0));
    const q = derniere();
    expect(q.get('filter[role]')).toBe('agent');
    expect(q.get('filter[agency_id]')).toBe('12');
    expect(q.get('filter[status]')).toBe('blocked');
    expect(q.get('filter[email_verified]')).toBe('1');
    expect(q.get('filter[two_factor_enabled]')).toBe('0');
    expect(q.get('filter[viewed_by_me]') ?? '').toBe('');
  });

  it('un jeton hors vocabulaire (TCK-360) n’est pas envoyé', async () => {
    monter('role=nawak&status=nawak&etat=nawak&search=a');
    await screen.findByTestId('super-admin-user-2');
    const q = derniere();
    expect(q.get('filter[role]') ?? '').toBe('');
    expect(q.get('filter[status]') ?? '').toBe('');
    expect(q.get('filter[state]') ?? '').toBe('');
  });

  it('« Réinitialiser » vide l’URL, page comprise', async () => {
    const u = userEvent.setup();
    monter('role=agent&page=7&search=a');
    await u.click(await screen.findByRole('button', { name: 'Réinitialiser' }));
    expect(navigationDeTest.requete()).toBe('');
  });

  it('changer un filtre depuis la page 7 revient à la page 1 (D7)', async () => {
    const u = userEvent.setup();
    monter('page=7&search=a');
    await screen.findByTestId('super-admin-user-2');
    await u.click(document.querySelector('[data-jeton="blocked"]') as HTMLElement);
    const q = new URLSearchParams(navigationDeTest.requete());
    expect(q.get('etat')).toBe('blocked');
    expect(q.get('page')).toBeNull();
  });

  it('une panne se dit traduite, avec « Réessayer », jamais le message de l’API', async () => {
    api.refuser('GET', '/api/admin/users', 500, { message: 'Server Error' });
    monter('search=a');
    expect(await screen.findByText('Liste momentanément indisponible')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('Server Error');
  });
});
