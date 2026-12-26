import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FournisseurDEnTete, useDeclarationDEnTete, type DeclarationDEnTete } from '@/components/layout/en-tete-de-la-coque';
import { ToastProvider } from '@/components/ui/toast';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { AdminAgencyDetail } from '@/types/super-admin';
import { AgencyDetailHeader, AgencyDetailPage } from '../agency-detail';

/**
 * TCK-3084 (audit 09, chantier E ; décisions 1a et 2a) — la fiche d'agence, par niveau. Absorbe les cas de TCK-3082
 * (le geste avant le lien) : un onglet que le niveau ne lit pas n'est ni rendu ni requêté ; Aperçu pour tous et par
 * défaut ; « Vérifier » et « Dévérifier » ont quitté la fiche ; la bande « À décider » mène à la décision ; la ligne de
 * contact et le NINEA en clair n'existent que s'ils sont servis ; `?tab=` reste accepté.
 */
vi.mock('next/navigation', async () => {
  const navigation = (await import('@/test/navigation-url')).moduleNavigation;
  return { ...navigation, usePathname: () => '/super-admin/agencies/1' };
});

// Le mock commun ne remplace pas les variables : on les remplace ici, pour lire le nom dans le titre.
vi.mock('next-intl/server', async () => {
  const serveur = (await import('@/test/intl')).mockTraductionsServeur();
  return {
    ...serveur,
    getTranslations: async (espace?: string) => {
      const t = await serveur.getTranslations(espace);
      return (cle: string, valeurs: Record<string, string> = {}) => t(cle).replace(/\{(\w+)\}/g, (brut, nom: string) => valeurs[nom] ?? brut);
    },
  };
});
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));
const pageServeur = await import('@/app/(super-admin)/super-admin/agencies/[id]/page');

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: [...VIEWER.abilities, 'platform.users.view', 'platform.users.support', 'platform.users.block', 'platform.moderation.view'],
};

const IL_Y_A_3_JOURS = new Date(Date.now() - 3 * 86_400_000 - 3_600_000).toISOString();

const AGENCE = {
  id: 1,
  name: 'Dakar Immo',
  slug: 'dakar-immo',
  status: 'active',
  is_verified: false,
  verified_at: null,
  primary_admin_id: 9,
  license_number: null,
  email: null,
  phone: null,
  logo_url: null,
  properties_count: 0,
  members_count: 0,
  created_at: '2026-01-15T10:00:00+00:00',
  last_activity_at: null,
  website: null,
  description: null,
  commission_rate: null,
  currency: 'XOF',
  founded_at: null,
  public_url: '/agences/dakar-immo',
  primary_admin: { id: 9, full_name: 'Moussa Diop', email: 'contact@dakarimmo.sn', phone: '77 214 24 58' },
  address: { line1: null, line2: null, city: 'Dakar', region: null, country: null },
  suspension: null,
  kyc: { dossier_id: 41, state: 'submitted', submitted_at: IL_Y_A_3_JOURS, expires_at: null },
  plan: { code: 'pro', label: 'Pro', status: 'active', trial_ends_at: null, fee_pct_effective: '3.00', current_period_end: '2026-12-14T10:00:00+00:00' },
  pending_decisions: [{ kind: 'kyc_submitted', since: IL_Y_A_3_JOURS, target: { type: 'kyc_dossier', id: 41 } }],
  legal: { legal_name: 'Dakar Immo SARL', rccm: 'SN-DKR-2017-B-1234', ninea_masked: '•••• 2G3', ninea: '005412872G3' },
};

/** Ce que l'API sert au `viewer` et au `support` : ni `primary_admin` (viewer), ni décisions, ni NINEA en clair. */
const AGENCE_VIEWER = {
  ...AGENCE,
  primary_admin: null,
  kyc: { state: 'not_verified', expires_at: null },
  pending_decisions: [],
  legal: { legal_name: 'Dakar Immo SARL', rccm: 'SN-DKR-2017-B-1234', ninea_masked: '•••• 2G3' },
};
const AGENCE_SUPPORT = { ...AGENCE_VIEWER, primary_admin: AGENCE.primary_admin };

const ABONNEMENT = {
  id: 11,
  agency_id: 1,
  plan_id: 2,
  status: 'active',
  trial_ends_at: null,
  current_period_start: '2026-11-14T10:00:00+00:00',
  current_period_end: '2026-12-14T10:00:00+00:00',
  ended_at: null,
  platform_fee_pct_override: null,
  limits_override: {},
  effective_platform_fee_pct: 3,
  effective_limits: { max_agents: 5, max_active_listings: 100, max_branches: 1 },
  plan: { id: 2, code: 'pro', label: 'Pro', monthly_price_xof: 25000 },
  created_at: null,
  updated_at: null,
};
const MEMBRES = [
  { id: 9, full_name: 'Moussa Diop', email: 'm@d.sn', roles: ['agency_admin', 'customer'], last_login_at: null, two_factor_enabled: true },
  { id: 5, full_name: 'Awa Ndiaye', email: 'awa@example.test', roles: ['agent'], last_login_at: null, two_factor_enabled: false },
];
const DOSSIER = {
  id: 41, subject_type: 'agency', subject_id: 1, status: 'submitted', submitted_at: IL_Y_A_3_JOURS, reviewed_at: null, reviewed_by: null,
  rejection_reason: null, metadata: {}, documents: [], created_at: '2026-11-20T09:00:00+00:00', updated_at: null,
};

const api = doublerLApi();
api.sur('GET', '/api/admin/agencies/1', { data: AGENCE });
api.sur('GET', '/api/admin/agencies/1/health', {
  data: { active_properties: 3, properties_in_moderation: 0, transactions_30d: 2, revenue_30d: 1000, last_platform_payment_at: null, open_complaints: 0 },
});
api.sur('GET', '/api/admin/agencies/1/history', {
  data: [{ event: 'super_admin_agency_provisioned', at: '2026-01-15T10:00:00+00:00', detail: {} }],
  meta: { total: 1, current_page: 1, last_page: 1, per_page: 5 },
});
api.sur('GET', '/api/admin/agencies/1/properties', { data: [], meta: { total: 0 } });
api.sur('GET', '/api/admin/agencies/1/subscription', { data: ABONNEMENT });
api.sur('GET', '/api/admin/agencies/1/team', { data: MEMBRES, meta: { total: 2 } });
api.sur('GET', '/api/admin/agencies/1/kyc', { data: DOSSIER });

const monter = (gestes: PlatformAbilities, url = '') =>
  rendre(
    <ToastProvider>
      <AgencyDetailPage agencyId={1} />
    </ToastProvider>,
    { compte: { utilisateur: { id: 99, roles: [] } }, gestes, url },
  );

/**
 * Coque gelée (2026-12-04) — au téléphone, les gestes de la fiche sont DÉCLARÉS à la barre de la coque : la sonde rend ce
 * que la page déclare (`actions`), comme la feuille de « ⋯ » de `TelephoneDeConsole`.
 */
const monterAvecLaBarre = (gestes: PlatformAbilities, url = '') => {
  const declarations: DeclarationDEnTete[] = [];
  function Sonde() {
    const declaration = useDeclarationDEnTete();
    declarations.push(declaration);
    return <div data-testid="feuille-de-la-barre">{declaration.actions}</div>;
  }
  rendre(
    <FournisseurDEnTete>
      <ToastProvider>
        <AgencyDetailPage agencyId={1} />
      </ToastProvider>
      <Sonde />
    </FournisseurDEnTete>,
    { compte: { utilisateur: { id: 99, roles: [] } }, gestes, url },
  );
  return declarations;
};

/** Le libellé de chaque onglet, sans son compteur. */
const onglets = () =>
  within(screen.getByRole('tablist')).getAllByRole('tab').map((onglet) => onglet.textContent?.replace(/\d+/g, '').trim());

afterEach(() => vi.unstubAllGlobals());

describe('AC1 — les onglets du niveau, Aperçu par défaut, et zéro appel hors du niveau', () => {
  it('viewer : Aperçu · Abonnement · Biens · Historique ; ni KYC, ni équipe, ni argent, ni plans, ni administrateur demandé', async () => {
    api.sur('GET', '/api/admin/agencies/1', { data: AGENCE_VIEWER });
    monter(VIEWER);
    await screen.findByRole('tablist');
    await api.auRepos();
    expect(onglets()).toEqual(['Aperçu', 'Abonnement', 'Biens', 'Historique']);
    expect(screen.getByRole('tab', { name: 'Aperçu' })).toHaveAttribute('aria-selected', 'true');
    for (const refuse of ['kyc', 'team', 'money']) expect(api.appels(`/api/admin/agencies/1/${refuse}`)).toHaveLength(0);
    expect(api.appels('/api/admin/plans')).toHaveLength(0);
    // Non-fuite : la personne n'est pas DEMANDÉE au niveau qui ne lit pas les personnes.
    expect(api.appels('/api/admin/agencies/1')[0].requete.get('include')).not.toMatch(/primaryAdmin/);
  });

  it('support : Aperçu · Équipe · Biens · Historique', async () => {
    api.sur('GET', '/api/admin/agencies/1', { data: AGENCE_SUPPORT });
    monter(SUPPORT);
    await screen.findByRole('tablist');
    await api.auRepos();
    expect(onglets()).toEqual(['Aperçu', 'Équipe', 'Biens', 'Historique']);
    expect(api.appels('/api/admin/agencies/1/kyc')).toHaveLength(0);
    expect(api.appels('/api/admin/agencies/1/money')).toHaveLength(0);
  });

  it('super_admin : les sept onglets, Aperçu par défaut', async () => {
    monter(SUPER_ADMIN);
    await screen.findByRole('tablist');
    await api.auRepos();
    expect(onglets()).toEqual(['Aperçu', 'KYC', 'Abonnement', 'Équipe', 'Biens', 'Argent', 'Historique']);
    expect(screen.getByRole('tab', { name: 'Aperçu' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('AC2 — décision 1a : la fiche ne vérifie plus, elle mène à la décision', () => {
  it('aucun « Vérifier » ni « Dévérifier », quel que soit le niveau et l’onglet KYC compris', async () => {
    const user = userEvent.setup();
    monter(SUPER_ADMIN, 'onglet=kyc');
    expect(await screen.findByRole('link', { name: /Examiner dans la file KYC/ })).toHaveAttribute('href', '/super-admin/kyc?dossier=41');
    await user.click(screen.getByTestId('menu-de-l-agence'));
    await screen.findByRole('menuitem', { name: /Suspendre/ });
    expect(document.body.textContent).not.toMatch(/\bVérifier\b|Dévérifier/);
    expect(screen.queryByRole('button', { name: /Vérifier|Rejeter/ })).toBeNull();
  });

  it('KYC soumis : la bande « Le KYC attend depuis 3 jours » mène à la file, sur le dossier', async () => {
    monter(SUPER_ADMIN);
    const bande = await screen.findByTestId('bande-a-decider');
    expect(bande).toHaveTextContent('Le KYC attend depuis 3 jours');
    expect(within(bande).getByRole('link', { name: /Examiner/ })).toHaveAttribute('href', '/super-admin/kyc?dossier=41');
  });

  it('l’en-tête dit le KYC, le plan et qui appeler', async () => {
    monter(SUPER_ADMIN);
    expect(await screen.findByTestId('kyc-de-la-fiche')).toHaveTextContent('KYC soumis il y a 3 j');
    expect(screen.getByTestId('plan-de-l-agence')).toHaveTextContent(/^Pro · 3\s?%/);
    const contact = screen.getByTestId('contact-de-l-admin');
    expect(contact).toHaveTextContent('Moussa Diop');
    expect(contact).toHaveTextContent('77 214 24 58');
    expect(within(contact).getByRole('link', { name: 'Moussa Diop' })).toHaveAttribute('href', '/super-admin/users/9');
  });
});

describe('AC3 — viewer : ni bande, ni contact, ni NINEA en clair', () => {
  it('rien de ce que l’API ne lui sert', async () => {
    api.sur('GET', '/api/admin/agencies/1', { data: AGENCE_VIEWER });
    monter(VIEWER);
    await screen.findByText('Dakar Immo SARL');
    expect(screen.queryByTestId('bande-a-decider')).toBeNull();
    expect(screen.queryByTestId('contact-de-l-admin')).toBeNull();
    expect(screen.queryByRole('button', { name: 'afficher' })).toBeNull();
    expect(document.body.textContent).not.toContain('005412872G3');
    expect(screen.getByTestId('kyc-de-la-fiche')).toHaveTextContent('KYC non vérifié');
  });

  it('super_admin : le NINEA masqué, en clair sur « afficher »', async () => {
    const user = userEvent.setup();
    monter(SUPER_ADMIN);
    expect(await screen.findByText('•••• 2G3')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('005412872G3');
    await user.click(screen.getByRole('button', { name: 'afficher' }));
    expect(screen.getByText('005412872G3')).toBeInTheDocument();
  });
});

describe('AC6 — l’équipe en table', () => {
  it('support : « Admin » et « Agent », un nom mène à la fiche de la personne, la double authentification', async () => {
    api.sur('GET', '/api/admin/agencies/1', { data: AGENCE_SUPPORT });
    monter(SUPPORT, 'onglet=equipe');
    const table = await screen.findByRole('table');
    const lignes = within(table).getAllByRole('row').slice(1);
    expect(within(lignes[0]).getByRole('cell', { name: 'Admin' })).toBeInTheDocument();
    expect(within(lignes[1]).getByRole('cell', { name: 'Agent' })).toBeInTheDocument();
    expect(table.textContent).not.toMatch(/agency_admin|customer/);
    expect(within(table).getByRole('link', { name: 'Awa Ndiaye' })).toHaveAttribute('href', '/super-admin/users/5');
    expect(within(lignes[0]).getByText('Active')).toBeInTheDocument();
    expect(within(lignes[1]).getByText('Non configurée')).toBeInTheDocument();
    expect(screen.getByText('2 membres · 2 affichés')).toBeInTheDocument();
  });

  it('équipe sans agent : « Aucun agent pour l’instant » et qui invite', async () => {
    api.sur('GET', '/api/admin/agencies/1/team', { data: [MEMBRES[0]], meta: { total: 1 } });
    monter(SUPER_ADMIN, 'onglet=equipe');
    expect(await screen.findByText('Aucun agent pour l’instant')).toBeInTheDocument();
    expect(screen.getByText(/^Moussa Diop invite son équipe/)).toBeInTheDocument();
  });

  it('équipe en panne : « momentanément indisponible », jamais l’équipe vide', async () => {
    api.refuser('GET', '/api/admin/agencies/1/team', 500, { message: 'Server Error' });
    api.sur('GET', '/api/admin/agencies/1', { data: AGENCE_SUPPORT });
    monter(SUPPORT, 'onglet=equipe');
    expect(await screen.findByTestId('lecture-indisponible')).toBeInTheDocument();
    expect(screen.queryByText('Aucun membre rattaché.')).toBeNull();
    expect(screen.queryByText('Server Error')).toBeNull();
  });
});

describe('AC7 — téléphone : la bande et son bouton, aucun geste d’abonnement', () => {
  it('ni dans le menu « ⋯ », ni dans l’onglet Abonnement', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width: 767px'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const user = userEvent.setup();
    monterAvecLaBarre(SUPER_ADMIN, 'onglet=abonnement');
    expect(await screen.findByTestId('bande-a-decider')).toBeInTheDocument();
    expect(within(screen.getByTestId('bande-a-decider')).getByRole('link', { name: /Examiner/ })).toBeInTheDocument();
    await screen.findByText('Pro');
    await api.auRepos();
    expect(screen.queryByTestId('gestes-abonnement')).toBeNull();
    // Coque gelée (2026-12-04) — les gestes sont dans la feuille de « ⋯ » de la barre, plus dans la page.
    expect(screen.queryByTestId('menu-de-l-agence')).toBeNull();
    const feuille = screen.getByTestId('feuille-de-la-barre');
    expect(within(feuille).queryByRole('button', { name: /Changer de plan|Clore/ })).toBeNull();
    expect(within(feuille).getByRole('link', { name: 'Profil public' })).toHaveAttribute('href', '/agences/dakar-immo');
    // Un geste choisi ouvre SON dialogue, tenu par la page.
    await user.click(within(feuille).getByRole('button', { name: /Suspendre/ }));
    expect(await screen.findByTestId('confirm-action-input')).toBeInTheDocument();
  });
});

describe('Fidélité — téléphone : la carte d’identité compacte de la maquette', () => {
  const auTelephone = () =>
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width: 767px'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));

  it('monogramme, « Dakar · Pro · 3 % », pastilles, puis la carte « Admin » — sans l’en-tête du bureau', async () => {
    auTelephone();
    const declarations: DeclarationDEnTete[] = [];
    function Sonde() {
      declarations.push(useDeclarationDEnTete());
      return null;
    }
    rendre(
      <FournisseurDEnTete>
        <ToastProvider>
          <AgencyDetailPage agencyId={1} />
        </ToastProvider>
        <Sonde />
      </FournisseurDEnTete>,
      { compte: { utilisateur: { id: 99, roles: [] } }, gestes: SUPER_ADMIN, url: 'liste=filter%5Bstatus%5D%3Dactive' },
    );
    const carte = await screen.findByTestId('identite-telephone');
    expect(within(carte).getByTestId('ligne-de-l-agence')).toHaveTextContent(/^Dakar · Pro · 3\s?%$/);
    expect(within(carte).getByText('Active')).toBeInTheDocument();
    expect(within(carte).getByTestId('kyc-de-la-fiche')).toHaveTextContent('KYC soumis il y a 3 j');
    // Coque gelée (2026-12-04) — la carte ne porte plus ni « ⋯ » ni « Profil public » (maquette `TelApercu`) : la page
    // les DÉCLARE à la barre de la coque, qui les ouvre derrière son « ⋯ ».
    expect(within(carte).queryByTestId('menu-de-l-agence')).toBeNull();
    expect(within(carte).queryByRole('link', { name: 'Profil public' })).toBeNull();
    // La barre de la coque porte « ← Dakar Immo » : la page la déclare, et ne dessine ni l'en-tête du bureau ni son retour.
    await waitFor(() => expect(declarations.at(-1)).toMatchObject({ forme: 'detail', titre: 'Dakar Immo' }));
    expect(declarations.at(-1)?.repli).toMatch(/^\/super-admin\/agencies/);
    expect(declarations.at(-1)?.actions).toBeTruthy();
    // Un seul `<h1>`, celui de la page, lu et non vu (la barre porte un `span`).
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass('sr-only');
    expect(screen.queryByTestId('plan-de-l-agence')).toBeNull();
    expect(screen.queryByRole('link', { name: /Retour aux agences/ })).toBeNull();

    const admin = screen.getByTestId('contact-de-l-admin');
    expect(admin).toHaveTextContent(/^Admin/);
    expect(within(admin).getByRole('link', { name: 'Moussa Diop' })).toHaveAttribute('href', '/super-admin/users/9');
    expect(admin).toHaveTextContent('77 214 24 58');
    expect(admin).toHaveTextContent('contact@dakarimmo.sn');
  });

  it('viewer au téléphone : aucune carte « Admin » (l’API ne sert pas `primary_admin`)', async () => {
    auTelephone();
    api.sur('GET', '/api/admin/agencies/1', { data: AGENCE_VIEWER });
    monter(VIEWER);
    await screen.findByTestId('identite-telephone');
    expect(screen.queryByTestId('contact-de-l-admin')).toBeNull();
  });
});

describe('AC8 — non-régression', () => {
  it('suspendre depuis « ⋯ » : phrase « SUSPENDRE » et motif, rien avant', async () => {
    api.sur('POST', '/api/admin/agencies/1/suspend', { data: null });
    const user = userEvent.setup();
    monter(SUPER_ADMIN);
    await user.click(await screen.findByTestId('menu-de-l-agence'));
    await user.click(await screen.findByRole('menuitem', { name: /Suspendre/ }));
    await user.type(screen.getByTestId('confirm-action-input'), 'SUSPENDRE');
    expect(screen.getByTestId('confirm-action-submit')).toBeDisabled();
    await user.type(screen.getByTestId('confirm-action-reason'), 'Plaintes répétées.');
    expect(api.appels('/api/admin/agencies/1/suspend')).toHaveLength(0);
    await user.click(screen.getByTestId('confirm-action-submit'));
    await waitFor(() => expect(api.appels('/api/admin/agencies/1/suspend')).toHaveLength(1));
    expect(api.appels('/api/admin/agencies/1/suspend')[0].corps).toEqual({ reason: 'Plaintes répétées.' });
  });

  it('agence suspendue : le bandeau et son motif, et « Lever la suspension… » seul geste de modération', async () => {
    api.sur('GET', '/api/admin/agencies/1', {
      data: { ...AGENCE, status: 'suspended', suspension: { reason: 'Annonces en double.', suspended_at: '2026-11-10T09:00:00+00:00' } },
    });
    const user = userEvent.setup();
    monter(SUPER_ADMIN);
    const bandeau = await screen.findByTestId('agency-suspension');
    expect(bandeau).toHaveTextContent('Suspendue depuis le 10 nov.');
    expect(bandeau).toHaveTextContent('Motif : « Annonces en double. »');
    await user.click(screen.getByTestId('menu-de-l-agence'));
    await screen.findByRole('menuitem', { name: /Lever la suspension/ });
    expect(screen.queryByRole('menuitem', { name: /Suspendre/ })).toBeNull();
  });

  it('`?tab=team` (ancien lien) ouvre Équipe ; `?tab=transactions` retombe sur Aperçu', async () => {
    monter(SUPER_ADMIN, 'tab=team');
    await screen.findByRole('tablist');
    expect(screen.getByRole('tab', { name: /Équipe/ })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Awa Ndiaye')).toBeInTheDocument();
  });

  it('`?tab=transactions` retombe sur Aperçu, et changer d’onglet écrit `?onglet=`', async () => {
    const user = userEvent.setup();
    monter(SUPER_ADMIN, 'tab=transactions');
    await screen.findByRole('tablist');
    expect(screen.getByRole('tab', { name: 'Aperçu' })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: 'Historique' }));
    expect(navigationDeTest.replace).toHaveBeenLastCalledWith('?onglet=historique', undefined);
  });

  it('viewer, `?onglet=equipe` : retombe sur Aperçu, sans lire l’équipe', async () => {
    api.sur('GET', '/api/admin/agencies/1', { data: AGENCE_VIEWER });
    monter(VIEWER, 'onglet=equipe');
    await screen.findByRole('tablist');
    await api.auRepos();
    expect(screen.getByRole('tab', { name: 'Aperçu' })).toHaveAttribute('aria-selected', 'true');
    expect(api.appels('/api/admin/agencies/1/team')).toHaveLength(0);
  });

  it('lecture de l’agence en panne : l’état gris de la console, avec le retour', async () => {
    api.refuser('GET', '/api/admin/agencies/1', 500, { message: 'Server Error' });
    monter(SUPER_ADMIN);
    expect(await screen.findByTestId('lecture-indisponible')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour aux agences' })).toBeInTheDocument();
    expect(screen.queryByText('Server Error')).toBeNull();
  });
});

// TCK-3084 — le titre de l'onglet au nom de l'agence, posé par la page SERVEUR, garde de page (TCK-3037) en tête.
describe('Fiche d’agence — le titre de la page (generateMetadata)', () => {
  const params = Promise.resolve({ id: '1' });

  it('« Dakar Immo · Console Takussan », lu après la garde ; la fiche ne pose plus de <title> elle-même', async () => {
    api.sur('GET', '/api/admin/me/abilities', { data: SUPER_ADMIN });
    api.sur('GET', '/api/admin/agencies/1', { data: AGENCE });
    expect((await pageServeur.generateMetadata({ params })).title).toBe('Dakar Immo · Console Takussan');
    const chemins = api.appels().map((a) => a.chemin);
    expect(chemins.indexOf('/api/admin/me/abilities')).toBeLessThan(chemins.indexOf('/api/admin/agencies/1'));

    monter(SUPER_ADMIN);
    await screen.findByRole('tablist');
    expect(document.querySelector('title')).toBeNull();
  });

  it('sans le geste de la page : le titre générique, et l’agence n’est pas lue', async () => {
    api.sur('GET', '/api/admin/me/abilities', { data: { level: 'viewer', abilities: ['platform.console.access'] } });
    api.sur('GET', '/api/admin/agencies/1', { data: AGENCE });
    expect((await pageServeur.generateMetadata({ params })).title).toBe('Agence · Console Takussan');
    expect(api.appels('/api/admin/agencies/1')).toHaveLength(0);
  });

  it('lecture en panne : le titre générique', async () => {
    api.sur('GET', '/api/admin/me/abilities', { data: SUPER_ADMIN });
    api.refuser('GET', '/api/admin/agencies/1', 500, { message: 'Server Error' });
    expect((await pageServeur.generateMetadata({ params })).title).toBe('Agence · Console Takussan');
  });
});

/** TCK-3738 (P318.06) — l'agence fermée se rouvre, puis reçoit un administrateur. */
describe('agence fermée : la rouvrir, puis lui nommer un administrateur', () => {
  const ouvrirLeMenu = async (agence: object, gestes = SUPER_ADMIN) => {
    api.sur('GET', '/api/admin/agencies/1', { data: { ...AGENCE, ...agence } });
    const user = userEvent.setup();
    monter(gestes);
    await user.click(await screen.findByTestId('menu-de-l-agence'));
    return user;
  };

  it('fermée et vérifiée : « Rouvrir l’agence » demande la phrase et un motif', async () => {
    api.sur('POST', '/api/admin/agencies/1/reopen', { data: null });
    const user = await ouvrirLeMenu({ status: 'inactive', is_verified: true, without_administrator: true });
    expect(screen.queryByRole('menuitem', { name: /Nommer/ })).toBeNull();
    await user.click(await screen.findByRole('menuitem', { name: /Rouvrir l’agence/ }));
    await user.type(screen.getByTestId('confirm-action-input'), 'ROUVRIR');
    await user.type(screen.getByLabelText('Motif (gardé au journal)'), 'Reprise.');
    await user.click(screen.getByTestId('confirm-action-submit'));
    await waitFor(() => expect(api.appels('/api/admin/agencies/1/reopen')).toHaveLength(1));
    expect(api.appels('/api/admin/agencies/1/reopen')[0].corps).toEqual({ reason: 'Reprise.' });
  });

  it('fermée et non vérifiée : aucun « Rouvrir »', async () => {
    await ouvrirLeMenu({ status: 'inactive', is_verified: false });
    await screen.findByRole('menuitem', { name: /Suspendre/ });
    expect(screen.queryByRole('menuitem', { name: /Rouvrir/ })).toBeNull();
  });

  it('active, avec un administrateur : aucun « Nommer »', async () => {
    await ouvrirLeMenu({ without_administrator: false });
    await screen.findByRole('menuitem', { name: /Suspendre/ });
    expect(screen.queryByRole('menuitem', { name: /Nommer/ })).toBeNull();
  });

  it('sans administrateur : nommer un membre', async () => {
    api.sur('POST', '/api/admin/agencies/1/administrator', { data: { outcome: 'named', user_id: 5 } });
    const user = await ouvrirLeMenu({ without_administrator: true });
    await user.click(await screen.findByRole('menuitem', { name: /Nommer un administrateur/ }));
    await user.type(screen.getByTestId('confirm-action-reason'), 'Reprise.');
    expect(screen.getByTestId('confirm-action-submit')).toBeDisabled();
    await user.click(screen.getByTestId('nommer-qui'));
    await user.click(await screen.findByRole('option', { name: 'Awa Ndiaye' }));
    await user.click(screen.getByTestId('confirm-action-submit'));
    await waitFor(() => expect(screen.queryByTestId('confirm-action-submit')).toBeNull());
    expect(api.appels('/api/admin/agencies/1/administrator')).toHaveLength(1);
    expect(api.appels('/api/admin/agencies/1/administrator')[0].corps).toEqual({ reason: 'Reprise.', user_id: 5 });
  });

  it('sans administrateur : inviter une personne du dehors', async () => {
    api.sur('POST', '/api/admin/agencies/1/administrator', { data: { outcome: 'invited', user_id: null } });
    const user = await ouvrirLeMenu({ without_administrator: true });
    await user.click(await screen.findByRole('menuitem', { name: /Nommer un administrateur/ }));
    await user.click(screen.getByTestId('nommer-qui'));
    await user.click(await screen.findByRole('option', { name: 'Une autre personne, par e-mail' }));
    await user.type(screen.getByLabelText('Prénom'), 'Fatou');
    await user.type(screen.getByLabelText('Nom'), 'Sarr');
    await user.type(screen.getByTestId('confirm-action-reason'), 'Reprise.');
    expect(screen.getByTestId('confirm-action-submit')).toBeDisabled();
    await user.type(screen.getByLabelText('E-mail'), 'fatou@example.test');
    await user.click(screen.getByTestId('confirm-action-submit'));
    await waitFor(() => expect(screen.queryByTestId('confirm-action-submit')).toBeNull());
    expect(api.appels('/api/admin/agencies/1/administrator')).toHaveLength(1);
    expect(api.appels('/api/admin/agencies/1/administrator')[0].corps).toEqual({
      reason: 'Reprise.', first_name: 'Fatou', last_name: 'Sarr', email: 'fatou@example.test',
    });
  });
});

describe('TCK-3871 — l’essai dit aussi la commission de la plateforme', () => {
  const ESSAI = { ...AGENCE.plan, status: 'trialing', trial_ends_at: '2099-01-12T10:00:00+00:00', current_period_end: null };
  const detail = (plan: object) => ({ ...AGENCE, plan }) as unknown as AdminAgencyDetail;
  afterEach(() => api.sur('GET', '/api/admin/agencies/1', { data: AGENCE }));

  it.each([
    ['3.00', /^Essai · finit le 12 janv\. 2099 · 3\s?%$/],
    [null, /^Essai · finit le 12 janv\. 2099$/],
  ])('au bureau, commission %s', (fee_pct_effective, ligne) => {
    rendre(<AgencyDetailHeader agency={detail({ ...ESSAI, fee_pct_effective })} />, { gestes: SUPPORT });
    expect(screen.getByText(ligne)).toBeInTheDocument();
  });

  it.each([['3.00', /^Dakar · Essai · 3\s?%$/], [null, /^Dakar · Essai$/]])('au téléphone, commission %s', async (fee_pct_effective, ligne) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width: 767px'), media: query, addEventListener: () => {}, removeEventListener: () => {},
    }));
    api.sur('GET', '/api/admin/agencies/1', { data: detail({ ...ESSAI, fee_pct_effective }) });
    monter(SUPPORT);
    expect(await screen.findByTestId('ligne-de-l-agence')).toHaveTextContent(ligne);
  });
});
