import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ContexteGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { ToastProvider, Toaster } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import type { GardeDoubleFacteurFn } from '@/lib/double-facteur';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import { UserDetailPage } from '@/components/admin/super/user-detail';
import { FournisseurDEnTete, useDeclarationDEnTete, type DeclarationDEnTete } from '@/components/layout/en-tete-de-la-coque';

/**
 * TCK-3087 (audit 09, chantier D ; décisions 4a et 7a) — la fiche de dépannage : en-tête d'état, « Dépannage » hors du
 * menu, menu « ⋯ » filtré par niveau, « Consulter en tant que … » seulement si l'API le permet, activité en deux
 * onglets, rattachements. Absorbe les tests de la fiche d'avant (TCK-600 gestes par niveau et cycle de vie ; TCK-1203
 * second facteur ; TCK-1775 verrou ; P06.09 activité traduite ; TCK-3082 refus d'impersonation traduit ; UserProfiles).
 */
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/users/2',
}));

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
// La matrice de l'ADR-0047 (`PlatformAbility::forLevel`) : le support porte `users.support` ET `users.block`.
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: [...VIEWER.abilities, 'platform.users.view', 'platform.users.support', 'platform.users.block', 'platform.moderation.view'],
};

const VIDE_PROFILS = { agent: [], owner: [], agency_admin: [], service_provider: null };

const fiche = (extra: Record<string, unknown> = {}) => ({
  id: 2,
  username: null,
  first_name: 'Awa',
  last_name: 'Ndiaye',
  full_name: 'Awa Ndiaye',
  email: 'awa.ndiaye@gmail.com',
  phone: '77 412 33 21',
  status: 'active',
  preferred_language: 'fr',
  timezone: 'Africa/Dakar',
  email_verified_at: '2025-03-03T10:00:00Z',
  phone_verified_at: '2025-03-03T10:00:00Z',
  last_login_at: '2026-12-02T18:22:00Z',
  two_factor_enabled: true,
  mfa_enabled: true,
  locked_until: '2026-12-03T14:30:00Z',
  force_2fa_reconfigure: false,
  created_at: '2025-03-03T10:00:00Z',
  roles: [],
  profiles: VIDE_PROFILS,
  agencies: [],
  operator: null,
  attachments: {
    leases: [{ id: 31, reference_number: 'B-2024-031', agency: { id: 12, name: 'Dakar Immo' }, property_label: 'Appartement F3, Mermoz', status: 'active' }],
  },
  ...extra,
});

/** Ce que l'API sert au `super_admin` en plus : registre et consultation possible (TCK-3081). */
const auSuper = (extra: Record<string, unknown> = {}) =>
  fiche({
    attachments: {
      leases: fiche().attachments.leases,
      privacy_requests: [{ id: 7, type: 'access', status: 'received', due_at: '2026-12-12T00:00:00Z' }],
      data_exports: [],
      erasure: null,
    },
    can_impersonate: true,
    impersonation_refusal: null,
    ...extra,
  });

const SESSIONS = [
  { id: 11, name: 'auth_token', last_used_at: '2026-12-03T08:00:00Z', ip: null, user_agent: null, created_at: null, expires_at: null },
  { id: 12, name: 'iPhone', last_used_at: '2026-12-02T08:00:00Z', ip: null, user_agent: null, created_at: null, expires_at: null },
];

const SELF = [
  { id: 1, event: 'personal_data_viewed', log_name: 'privacy', at: '2026-12-03T13:41:00Z', causer: { id: 2, name: 'Awa Ndiaye' }, subject: null, impersonator: null, properties: {} },
  { id: 2, event: 'updated', log_name: 'default', at: '2026-12-02T18:25:00Z', causer: { id: 2, name: 'Awa Ndiaye' }, subject: null, impersonator: { id: 9, name: 'Mariama Diallo' }, properties: {} },
];
const TEAM = [
  { id: 3, event: 'super_admin_2fa_reset', log_name: 'UserSupport', at: '2026-12-02T11:02:00Z', causer: { id: 5, name: 'Pape Ndiaye' }, subject: { type: 'user', id: 2, label: 'Awa Ndiaye' }, impersonator: null, properties: { reason: 'ticket 4821' } },
  { id: 4, event: 'personal_data_viewed', log_name: 'privacy', at: '2026-12-01T09:00:00Z', causer: { id: 9, name: 'Mariama Diallo' }, subject: { type: 'user', id: 2, label: 'Awa Ndiaye' }, impersonator: null, properties: {} },
];

const api = doublerLApi();
let reponseFiche: unknown = fiche();
let sessions: unknown[] = SESSIONS;
api.sur('GET', '/api/admin/users/2', () => ({ data: reponseFiche }));
api.sur('GET', '/api/admin/users/2/sessions', () => ({ data: sessions, meta: { total: sessions.length, current_page: 1, last_page: 1, per_page: 20 } }));
api.sur('GET', '/api/admin/users/2/activity', (appel) => ({
  data: appel.requete.get('filter[side]') === 'team' ? TEAM : SELF,
  meta: { total: 2, current_page: 1, last_page: 1, per_page: 20 },
}));

function monter(gestes: PlatformAbilities, donnees: unknown = fiche(), garde?: GardeDoubleFacteurFn, avecSessions: unknown[] = SESSIONS) {
  reponseFiche = donnees;
  sessions = avecSessions;
  const arbre: ReactNode = (
    <ToastProvider>
      <UserDetailPage userId={2} />
      <Toaster />
    </ToastProvider>
  );
  return rendre(garde ? <ContexteGardeDoubleFacteur.Provider value={garde}>{arbre}</ContexteGardeDoubleFacteur.Provider> : arbre, {
    compte: { utilisateur: { id: 1, roles: [] } },
    gestes,
  });
}

const ouvrirLeMenu = async (u: ReturnType<typeof userEvent.setup>) => {
  await u.click(await screen.findByTestId('menu-des-gestes'));
  return screen.findByRole('menu');
};
const gestesDuMenu = (menu: HTMLElement) => within(menu).getAllByRole('menuitem').map((i) => i.querySelector('span')?.textContent);

describe('En-tête d’état', () => {
  it('nom, verrou, qui en clair, contact vérifié, double authentification, phrase de diagnostic', async () => {
    monter(SUPPORT, fiche({ phone_verified_at: null }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Awa Ndiaye' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Retour aux utilisateurs/ })).toHaveAttribute('href', '/super-admin/users');
    expect(screen.getByTestId('qui-de-la-personne')).toHaveTextContent('Locataire chez Dakar Immo');
    expect(screen.getAllByText(/Verrouillée jusqu’à \d{2}:\d{2}/).length).toBeGreaterThan(0);
    expect(screen.getByRole('img', { name: 'téléphone non vérifié' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'e-mail vérifié' })).toBeInTheDocument();
    expect(screen.getByText('Téléphone non vérifié : le code de connexion part par e-mail.')).toBeInTheDocument();
    expect(document.title).toBe('Awa Ndiaye · Console Takussan');
  });
});

describe('AC2 — 4a : « Consulter en tant que … » sur la fiche, seulement si can_impersonate', () => {
  it('super_admin, can_impersonate vrai : dans le menu ; le dialogue envoie le motif et passe par le second facteur', async () => {
    let essais = 0;
    api.sur('POST', '/api/impersonation/start', () => {
      essais += 1;
      if (essais === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
      return { data: { session_id: 1, expires_at: '2026-12-03T10:15:00Z' } };
    });
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    const garde = vi.fn().mockResolvedValue(true);
    const u = userEvent.setup();
    monter(SUPER_ADMIN, auSuper(), garde);
    const menu = await ouvrirLeMenu(u);
    await u.click(within(menu).getByText('Consulter en tant qu’Awa…'));
    const dialogue = await screen.findByRole('dialog');
    expect(dialogue).toHaveTextContent('Consulter en tant qu’Awa Ndiaye ?');
    expect(dialogue).toHaveTextContent('Vous voyez son espace tel qu’elle le voit, en lecture seule, pendant 15 minutes.');
    await u.type(within(dialogue).getByTestId('impersonate-reason'), 'Ticket 4833 : quittance absente.');
    await u.type(within(dialogue).getByTestId('confirm-action-input'), 'CONSULTER');
    await u.click(within(dialogue).getByRole('button', { name: 'Commencer la consultation' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/app'));
    expect(garde).toHaveBeenCalledWith('two_factor_step_up_required');
    const appels = api.appels('/api/impersonation/start');
    expect(appels).toHaveLength(2);
    expect(appels[1].corps).toEqual({ user_id: 2, reason: 'Ticket 4833 : quittance absente.' });
    vi.unstubAllGlobals();
  });

  it('super_admin, can_impersonate FAUX sur une personne active, non opératrice, autre que soi : absent', async () => {
    // La règle de l'API dirait « oui » à cette personne : seul `can_impersonate` peut la retirer — le front ne recalcule rien.
    const u = userEvent.setup();
    monter(SUPER_ADMIN, auSuper({ can_impersonate: false, impersonation_refusal: 'target_inactive' }));
    const menu = await ouvrirLeMenu(u);
    expect(gestesDuMenu(menu)).toEqual(['Exporter ses données…', 'Bloquer…', 'Effacer le compte…']);
    expect(document.body).not.toHaveTextContent(/Consulter en tant que|Impersonifier/);
  });

  it('le refus de la cible se lit traduit, sans le message brut (TCK-3082)', async () => {
    api.refuser('POST', '/api/impersonation/start', 422, { code: 'impersonation.target_operator', message: 'MESSAGE BRUT DE L’API' });
    const u = userEvent.setup();
    monter(SUPER_ADMIN, auSuper());
    await u.click(within(await ouvrirLeMenu(u)).getByText('Consulter en tant qu’Awa…'));
    const dialogue = await screen.findByRole('dialog');
    await u.type(within(dialogue).getByTestId('impersonate-reason'), 'Vérifier un paiement signalé.');
    await u.type(within(dialogue).getByTestId('confirm-action-input'), 'CONSULTER');
    await u.click(within(dialogue).getByTestId('confirm-action-submit'));
    expect(await within(dialogue).findByText('Un opérateur de la plateforme ne peut pas être consulté en impersonation.')).toBeInTheDocument();
    expect(within(dialogue).queryByText('MESSAGE BRUT DE L’API')).toBeNull();
  });
});

describe('AC3 — 7a : « Dépannage » à la main, les gestes graves derrière « ⋯ »', () => {
  it('support sur une personne verrouillée : les quatre gestes hors du menu, et « Bloquer… » seul dedans', async () => {
    const u = userEvent.setup();
    monter(SUPPORT);
    const depannage = await screen.findByTestId('depannage');
    for (const nom of ['Renvoyer l’accès', 'Réinitialiser la double authentification', 'Fermer toutes les sessions']) {
      expect(within(depannage).getByRole('button', { name: nom })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Débloquer' })).toBeInTheDocument();
    expect(gestesDuMenu(await ouvrirLeMenu(u))).toEqual(['Bloquer…']);
  });

  it('super_admin : « Exporter ses données… » et « Effacer le compte… » dans le menu, jamais hors du menu', async () => {
    const u = userEvent.setup();
    monter(SUPER_ADMIN, auSuper());
    await screen.findByTestId('depannage');
    expect(screen.queryByRole('button', { name: /Exporter ses données|Effacer le compte|Bloquer/ })).toBeNull();
    expect(gestesDuMenu(await ouvrirLeMenu(u))).toEqual(['Consulter en tant qu’Awa…', 'Exporter ses données…', 'Bloquer…', 'Effacer le compte…']);
  });

  it('un opérateur : « Exporter ses données… » seul, et la phrase qui renvoie aux Opérateurs', async () => {
    const u = userEvent.setup();
    monter(SUPER_ADMIN, auSuper({ operator: { level: 'support', granted_at: null }, can_impersonate: false, attachments: { leases: [] } }));
    expect(await screen.findByTestId('avis-operateur')).toHaveTextContent(
      'Opérateur · Support — son niveau et sa double authentification se gèrent dans Opérateurs, par un super-administrateur.',
    );
    expect(screen.getByTestId('qui-de-la-personne')).toHaveTextContent('Opérateur · Support');
    expect(gestesDuMenu(await ouvrirLeMenu(u))).toEqual(['Exporter ses données…']);
  });
});

/**
 * P254.03 (TCK-3134) — ADR-0142 § 2 : aucun geste de dépannage affiché ne mène à un refus. L'API les refuse par
 * `support.target_super_admin` (`UserSupportService::guardTarget`) et `platform.target_is_operator`
 * (`EnsurePlatformAbility`).
 */
describe('Les gestes de dépannage, niveau du lecteur × niveau de la cible', () => {
  const FERMER_TOUT = 'Fermer toutes les sessions';
  const FERMER_UNE = 'Fermer la session iPhone';
  const DEBLOQUER = 'Débloquer';
  const cas = [
    { lecteur: SUPPORT, cible: null, offerts: true },
    { lecteur: SUPPORT, cible: 'viewer', offerts: false },
    { lecteur: SUPPORT, cible: 'support', offerts: false },
    { lecteur: SUPPORT, cible: 'super_admin', offerts: false },
    { lecteur: SUPER_ADMIN, cible: null, offerts: true },
    { lecteur: SUPER_ADMIN, cible: 'viewer', offerts: true },
    { lecteur: SUPER_ADMIN, cible: 'support', offerts: true },
    { lecteur: SUPER_ADMIN, cible: 'super_admin', offerts: false },
  ];
  afterEach(() => vi.unstubAllGlobals());

  describe.each([{ ecran: 'bureau' }, { ecran: 'téléphone' }])('$ecran', ({ ecran }) => {
    it.each(cas)('$lecteur.level sur une cible $cible : gestes offerts = $offerts', async ({ lecteur, cible, offerts }) => {
      if (ecran === 'téléphone') {
        vi.stubGlobal('matchMedia', (query: string) => ({
          matches: query.includes('48rem') || query.includes('max-width: 767px'),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }));
      }
      monter(lecteur, fiche({ operator: cible === null ? null : { level: cible, granted_at: null } }));
      expect(await screen.findByText('iPhone')).toBeInTheDocument();
      const rendus = [FERMER_TOUT, FERMER_UNE, DEBLOQUER].filter((name) => screen.queryByRole('button', { name }) !== null);
      expect(rendus).toEqual(offerts ? [FERMER_TOUT, FERMER_UNE, DEBLOQUER] : []);
      // La phrase « chacun demande un motif » n'a de sens qu'à côté d'un geste.
      if (!offerts) expect(screen.queryByText(/Gestes réversibles/)).toBeNull();
    });
  });
});

describe('AC4 — l’admin d’agence nommé, et sa fiche d’agence', () => {
  it('« Admin de Dakar Immo » dans l’en-tête et un rattachement vers la fiche de Dakar Immo', async () => {
    monter(
      SUPER_ADMIN,
      auSuper({
        first_name: 'Moussa', last_name: 'Diop', full_name: 'Moussa Diop',
        profiles: { ...VIDE_PROFILS, agency_admin: [{ agency_id: 12, agency_name: 'Dakar Immo', status: 'active', since: '2017-02-03T00:00:00Z' }], owner: [{ id: 4, agency_id: 14, agency_name: 'Thiès Properties', status: 'active' }] },
        attachments: { leases: [], privacy_requests: [], data_exports: [], erasure: null },
      }),
    );
    expect(await screen.findByTestId('qui-de-la-personne')).toHaveTextContent('Admin de Dakar Immo ; Bailleur · Thiès Properties');
    const rattachements = screen.getByTestId('rattachements');
    expect(within(rattachements).getByRole('link', { name: /Dakar Immo · Admin/ })).toHaveAttribute('href', '/super-admin/agencies/12?tab=team');
    expect(within(rattachements).getByRole('link', { name: /Thiès Properties · Bailleur/ })).toHaveAttribute('href', '/super-admin/agencies/14?tab=team');
    expect(document.body).not.toHaveTextContent(/Aucun profil agence|agence 12|agence 1\b/);
  });

  it('aucun rattachement : la phrase dit pourquoi', async () => {
    monter(SUPPORT, fiche({ attachments: { leases: [] }, locked_until: null }), undefined, []);
    expect(await screen.findByText('Aucun rattachement')).toBeInTheDocument();
    expect(screen.getByText('Ni bail, ni agence, ni demande en cours.')).toBeInTheDocument();
    expect(screen.getByText('Aucune session ouverte.')).toBeInTheDocument();
  });
});

describe('AC5 — l’activité en deux onglets', () => {
  it('« Ce que l’équipe a fait » nomme l’auteur, le geste et le motif ; « Ce qu’elle a fait » garde « via l’impersonation de … »', async () => {
    const u = userEvent.setup();
    monter(SUPER_ADMIN, auSuper());
    const self = await screen.findByTestId('activite-self');
    expect(self).toHaveTextContent('via l’impersonation de Mariama Diallo');
    expect(within(self).queryByText(/a consulté sa fiche/)).toBeNull();
    await u.click(screen.getByRole('tab', { name: 'Ce que l’équipe a fait' }));
    const team = await screen.findByTestId('activite-team');
    const entree = within(team).getAllByTestId('entree-d-activite')[0];
    expect(entree).toHaveTextContent('Pape Ndiaye a réinitialisé sa double authentification');
    expect(entree).toHaveTextContent('ticket 4821');
    expect(team).toHaveTextContent('Mariama Diallo a consulté sa fiche');
    expect(api.appels('/api/admin/users/2/activity').map((a) => a.requete.get('filter[side]')).sort()).toEqual(['self', 'team']);
  });
});

describe('AC6 — le geste avant le lien', () => {
  it('support : aucun lien vers le journal ni le registre, aucun rattachement réservé', async () => {
    monter(SUPPORT);
    await screen.findByTestId('rattachements');
    const hrefs = screen.queryAllByRole('link').map((a) => a.getAttribute('href') ?? '');
    expect(hrefs.filter((h) => h.startsWith('/super-admin/audit') || h.startsWith('/super-admin/privacy-requests'))).toEqual([]);
    expect(screen.queryByText('Voir dans l’audit')).toBeNull();
    expect(screen.queryByText(/Demande de droits/)).toBeNull();
  });

  it('super_admin : « Voir dans l’audit » et la demande de droits vers le registre', async () => {
    monter(SUPER_ADMIN, auSuper());
    expect(await screen.findByRole('link', { name: 'Voir dans l’audit' })).toHaveAttribute('href', '/super-admin/audit?filter[causer_id]=2');
    expect(screen.getByRole('link', { name: /Demande de droits · Accès/ })).toHaveAttribute('href', '/super-admin/privacy-requests');
  });
});

describe('AC7 — un geste de dépannage part avec un motif de 3 caractères au moins', () => {
  it('« ti » laisse le bouton inactif ; « ticket 4833 » part en `reason`, par le second facteur', async () => {
    let essais = 0;
    api.sur('POST', '/api/admin/users/2/reset-2fa', () => {
      essais += 1;
      if (essais === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
      return { success: true, action_id: 1 };
    });
    const garde = vi.fn().mockResolvedValue(true);
    const u = userEvent.setup();
    monter(SUPPORT, fiche(), garde);
    await u.click(await screen.findByRole('button', { name: 'Réinitialiser la double authentification' }));
    const dialogue = await screen.findByRole('dialog');
    const confirmer = within(dialogue).getByTestId('confirmer-le-depannage');
    await u.type(within(dialogue).getByTestId('motif-de-depannage'), 'ti');
    expect(confirmer).toBeDisabled();
    await u.clear(within(dialogue).getByTestId('motif-de-depannage'));
    await u.type(within(dialogue).getByTestId('motif-de-depannage'), 'ticket 4833');
    expect(confirmer).toBeEnabled();
    await u.click(confirmer);
    await waitFor(() => expect(api.appels('/api/admin/users/2/reset-2fa')).toHaveLength(2));
    expect(garde).toHaveBeenCalledWith('two_factor_step_up_required');
    expect(api.appels('/api/admin/users/2/reset-2fa')[1].corps).toEqual({ reason: 'ticket 4833' });
  });

  it('garde abandonnée : pas de rejeu, et le refus s’affiche', async () => {
    api.refuser('POST', '/api/admin/users/2/revoke-sessions', 403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
    const u = userEvent.setup();
    monter(SUPPORT, fiche(), vi.fn().mockResolvedValue(false));
    await u.click(await screen.findByRole('button', { name: 'Fermer toutes les sessions' }));
    const dialogue = await screen.findByRole('dialog');
    await u.type(within(dialogue).getByTestId('motif-de-depannage'), 'ticket 12');
    await u.click(within(dialogue).getByTestId('confirmer-le-depannage'));
    await waitFor(() => expect(api.appels('/api/admin/users/2/revoke-sessions')).toHaveLength(1));
    expect(within(dialogue).getByText(/./, { selector: 'p.text-destructive' })).toBeInTheDocument();
  });
});

describe('AC8 — non-régression de la fiche', () => {
  it('« Débloquer » absent d’un compte non verrouillé ; « Doit reconfigurer » se lit', async () => {
    monter(SUPPORT, fiche({ locked_until: null, force_2fa_reconfigure: true }));
    await screen.findByTestId('depannage');
    expect(screen.queryByRole('button', { name: 'Débloquer' })).toBeNull();
    expect(screen.queryByText(/Verrouillée jusqu’à/)).toBeNull();
    expect(screen.getByText('Doit reconfigurer sa double authentification')).toBeInTheDocument();
  });

  it('bloquer garde motif, phrase BLOQUER et second facteur', async () => {
    let essais = 0;
    api.sur('POST', '/api/admin/users/2/block', () => {
      essais += 1;
      if (essais === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
      return { data: { id: 2, status: 'blocked' } };
    });
    const garde = vi.fn().mockResolvedValue(true);
    const u = userEvent.setup();
    monter(SUPPORT, fiche(), garde);
    await u.click(within(await ouvrirLeMenu(u)).getByText('Bloquer…'));
    const dialogue = await screen.findByRole('dialog');
    await u.type(within(dialogue).getByTestId('confirm-action-reason'), 'Fraude signalée par trois agences.');
    expect(within(dialogue).getByTestId('confirm-action-submit')).toBeDisabled();
    await u.type(within(dialogue).getByTestId('confirm-action-input'), 'BLOQUER');
    await u.click(within(dialogue).getByTestId('confirm-action-submit'));
    await waitFor(() => expect(api.appels('/api/admin/users/2/block')).toHaveLength(2));
    expect(garde).toHaveBeenCalledWith('two_factor_step_up_required');
    expect(api.appels('/api/admin/users/2/block')[1].corps).toEqual({ reason: 'Fraude signalée par trois agences.' });
  });

  it('un compte bloqué se réactive (REACTIVER)', async () => {
    const u = userEvent.setup();
    monter(SUPER_ADMIN, auSuper({ status: 'blocked', can_impersonate: false }));
    const menu = await ouvrirLeMenu(u);
    expect(gestesDuMenu(menu)).toEqual(['Exporter ses données…', 'Réactiver…', 'Effacer le compte…']);
    await u.click(within(menu).getByText('Réactiver…'));
    expect(await screen.findByRole('dialog')).toHaveTextContent('REACTIVER');
  });

  it('un effacement refusé liste ses obligations, dans la modale ; accepté, le toast dit sa date', async () => {
    api.refuser('POST', '/api/admin/users/2/erase', 422, {
      code: 'account_deletion.has_obligations',
      message: 'Ce compte a des obligations en cours.',
      obligations: [{ type: 'lease', id: 41, label: 'Bail actif BAIL-2026-041' }],
    });
    const u = userEvent.setup();
    monter(SUPER_ADMIN, auSuper());
    await u.click(within(await ouvrirLeMenu(u)).getByText('Effacer le compte…'));
    const dialogue = await screen.findByRole('dialog');
    await u.type(within(dialogue).getByTestId('confirm-action-reason'), 'Demande écrite reçue par courrier.');
    await u.type(within(dialogue).getByTestId('confirm-action-input'), 'EFFACER');
    await u.click(within(dialogue).getByTestId('confirm-action-submit'));
    const alerte = await within(dialogue).findByRole('alert');
    expect(alerte).toHaveTextContent('Bail actif BAIL-2026-041');
  });

  it('un effacement accepté annonce sa date planifiée', async () => {
    api.sur('POST', '/api/admin/users/2/erase', { data: { id: 1, user_id: 2, scheduled_for: '2026-11-07T10:00:00+00:00' } }, 202);
    const u = userEvent.setup();
    monter(SUPER_ADMIN, auSuper());
    await u.click(within(await ouvrirLeMenu(u)).getByText('Effacer le compte…'));
    const dialogue = await screen.findByRole('dialog');
    await u.type(within(dialogue).getByTestId('confirm-action-reason'), 'Demande écrite reçue par courrier.');
    await u.type(within(dialogue).getByTestId('confirm-action-input'), 'EFFACER');
    await u.click(within(dialogue).getByTestId('confirm-action-submit'));
    expect(await screen.findByText('Effacement planifié le 7 nov. 2026.')).toBeInTheDocument();
  });

  it('l’export part avec son motif choisi en liste', async () => {
    api.sur('POST', '/api/admin/users/2/data-exports', { data: { id: 3 } }, 201);
    const u = userEvent.setup();
    monter(SUPER_ADMIN, auSuper());
    await u.click(within(await ouvrirLeMenu(u)).getByText('Exporter ses données…'));
    const dialogue = await screen.findByRole('dialog');
    await u.click(within(dialogue).getByRole('radio', { name: 'Demande légale' }));
    await u.click(within(dialogue).getByRole('button', { name: 'Demander l’export' }));
    await waitFor(() => expect(api.appels('/api/admin/users/2/data-exports')[0]?.corps).toEqual({ reason: 'legal_request' }));
  });

  it('une session se ferme seule, confirmée par un motif', async () => {
    api.sur('DELETE', '/api/admin/users/2/sessions/12', { success: true, action_id: 2 });
    const u = userEvent.setup();
    monter(SUPPORT);
    const sessionsBloc = await screen.findByTestId('sessions');
    expect(sessionsBloc).toHaveTextContent('Sessions ouvertes (2)');
    expect(sessionsBloc).toHaveTextContent('Navigateur ou application');
    await u.click(within(sessionsBloc).getByRole('button', { name: 'Fermer la session iPhone' }));
    const dialogue = await screen.findByRole('dialog');
    await u.type(within(dialogue).getByTestId('motif-de-depannage'), 'ticket 77');
    await u.click(within(dialogue).getByTestId('confirmer-le-depannage'));
    await waitFor(() => expect(api.appels('/api/admin/users/2/sessions/12')[0]?.corps).toEqual({ reason: 'ticket 77' }));
    expect(api.appels('/api/admin/users/2/revoke-sessions')).toEqual([]);
  });

  it('sans `users.support` ni `users.block` (viewer, fiche servie) : ni « Dépannage », ni « Débloquer », ni « Fermer », ni geste du menu', async () => {
    const u = userEvent.setup();
    monter(VIEWER);
    expect(await screen.findByRole('heading', { level: 1, name: 'Awa Ndiaye' })).toBeInTheDocument();
    expect(screen.queryByTestId('depannage')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Débloquer' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Fermer la session/ })).toBeNull();
    const declencheur = screen.queryByTestId('menu-des-gestes');
    if (declencheur) {
      await u.click(declencheur);
      expect(screen.queryAllByRole('menuitem')).toEqual([]);
    }
  });

  it('une lecture en panne propose « Réessayer », sans le message de l’API', async () => {
    api.refuser('GET', '/api/admin/users/2', 500, { message: 'Server Error' });
    monter(VIEWER);
    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('Server Error');
  });

  it('un geste retiré en cours de route (403 de niveau) : « Réservé », sans « Réessayer »', async () => {
    api.refuser('GET', '/api/admin/users/2', 403, { code: 'platform.ability_missing', message: 'Refused.' });
    monter(SUPPORT);
    expect(await screen.findByTestId('page-reservee')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    expect(screen.queryByTestId('depannage')).toBeNull();
    expect(document.body).not.toHaveTextContent('Refused.');
  });

  it('un 404 : la page n’existe pas, sans « Réessayer »', async () => {
    api.refuser('GET', '/api/admin/users/2', 404, { message: 'Not found' });
    monter(SUPER_ADMIN);
    expect(await screen.findByText('Cette page n’existe pas, ou plus.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
  });
});

describe('Fidélité (clôture du 2026-12-04) — téléphone : la fiche de la maquette `console-f09-utilisateur`', () => {
  it('déclare l’en-tête de détail « ← Awa Ndiaye », pose la carte compacte et « Dépannage » en boutons pleine largeur', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('48rem') || query.includes('max-width: 767px'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    reponseFiche = fiche();
    sessions = SESSIONS;
    const declarations: DeclarationDEnTete[] = [];
    function Sonde() {
      declarations.push(useDeclarationDEnTete());
      return null;
    }
    rendre(
      <FournisseurDEnTete>
        <ToastProvider>
          <UserDetailPage userId={2} />
        </ToastProvider>
        <Sonde />
      </FournisseurDEnTete>,
      { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPPORT },
    );
    const carte = await screen.findByTestId('carte-de-la-personne');
    expect(carte).toHaveTextContent('77 412 33 21');
    expect(carte).toHaveTextContent('awa.ndiaye@gmail.com');
    await waitFor(() => expect(declarations.at(-1)).toMatchObject({ forme: 'detail', titre: 'Awa Ndiaye', repli: '/super-admin/users' }));
    const depannage = screen.getByTestId('depannage');
    expect(within(depannage).getByRole('button', { name: 'Débloquer' })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

/** TCK-3924 (P336.06, ADR-0155) — le succès et la fermeture d'abord, la relecture ensuite. */
describe('TCK-3924 — une session fermée quitte la liste sans attendre la relecture', () => {
  const fermerLiPhone = async (u: ReturnType<typeof userEvent.setup>) => {
    monter(SUPPORT);
    await u.click(await screen.findByRole('button', { name: 'Fermer la session iPhone' }));
    const dialogue = await screen.findByRole('dialog');
    await u.type(within(dialogue).getByTestId('motif-de-depannage'), 'ticket 12');
    return dialogue;
  };

  it('relecture retenue : dialogue fermé, session absente, focus à la voisine', async () => {
    const u = userEvent.setup();
    const dialogue = await fermerLiPhone(u);
    let rendreLaListe = () => {};
    const porte = new Promise<void>((fin) => (rendreLaListe = fin));
    api.sur('GET', '/api/admin/users/2/sessions', async () => {
      await porte;
      return { data: [SESSIONS[0]], meta: { total: 1, current_page: 1, last_page: 1, per_page: 20 } };
    });
    api.sur('DELETE', '/api/admin/users/2/sessions/12', {});
    await u.click(within(dialogue).getByTestId('confirmer-le-depannage'));

    await waitFor(() => expect(screen.queryByTestId('motif-de-depannage')).toBeNull());
    expect(screen.queryByText('iPhone')).toBeNull();
    await waitFor(() => expect(within(screen.getByTestId('sessions')).getByRole('button', { name: /Fermer la session/ })).toHaveFocus());
    rendreLaListe();
    await api.auRepos();
  });

  it('fermeture refusée : dialogue ouvert, erreur dite, session présente', async () => {
    const u = userEvent.setup();
    const dialogue = await fermerLiPhone(u);
    api.refuser('DELETE', '/api/admin/users/2/sessions/12', 500, { message: 'Server Error' });
    await u.click(within(dialogue).getByTestId('confirmer-le-depannage'));
    await waitFor(() => expect(within(dialogue).getByText(/./, { selector: 'p.text-destructive' })).toBeInTheDocument());
    expect(screen.getByText('iPhone')).toBeInTheDocument();
  });
});
