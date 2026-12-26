import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FILTRES_LISTE_AGENCES, retourALaListe } from '@/components/admin/super/retour-de-liste';
import { ToastProvider } from '@/components/ui/toast';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi, type AppelSimule } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
// TCK-3083 — la page est serveur (garde, `<title>`) : le test monte sa liste client.
import { ListeDesAgences as SuperAdminAgenciesPage } from '@/components/admin/super/agences/ListeDesAgences';

/**
 * TCK-3083 (audit 09, chantier A ; décision 1a) — la table de pilotage des agences : une action contextuelle par
 * ligne, aucun geste de modération ; le geste avant le lien pour les trois niveaux ; tout l'état de la liste dans
 * l'URL, et un paramètre réservé à un niveau plus haut jamais envoyé. Absorbe les tests de la page d'avant
 * (TCK-360 et TCK-390 : amorce par l'URL ; TCK-1742 : filtres dans l'URL et retour du détail ; TCK-363 : compte et
 * réinitialisation).
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: [...VIEWER.abilities, 'platform.users.view', 'platform.users.support', 'platform.moderation.view'],
};
const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };

const MAINTENANT = new Date('2026-12-03T10:00:00Z');

const ligne = <E extends Record<string, unknown>>(id: number, nom: string, extra: E) => ({
  id, name: nom, slug: nom.toLowerCase().replace(/ /g, '-'), status: 'active', is_verified: false, verified_at: null,
  primary_admin_id: null, license_number: null, email: null, phone: null, logo_url: null,
  properties_count: 3, members_count: 2, last_activity_at: '2026-12-03T08:00:00Z', created_at: '2026-01-15T10:00:00Z',
  plan: { code: 'pro', label: 'Pro', status: 'active', trial_ends_at: null }, revenue_30d: '0.00', currency: 'XOF', city: 'Dakar',
  ...extra,
});

/** Ce que l'API sert au `super_admin` (KYC complet, passage en cours). */
const LIGNES_SUPER = [
  ligne(1, 'Keur Immo', {
    status: 'inactive', city: 'Mbour',
    kyc: { dossier_id: 41, state: 'submitted', submitted_at: '2026-11-30T09:00:00Z', expires_at: null },
    plan: { code: 'trial', label: 'Essai', status: 'trialing', trial_ends_at: '2026-12-08T00:00:00Z' },
    pending_upgrade: null,
  }),
  ligne(2, 'Dakar Immo', {
    is_verified: true, revenue_30d: '138494202.00',
    kyc: { dossier_id: 42, state: 'verified', submitted_at: '2026-03-01T09:00:00Z', expires_at: '2027-03-12T00:00:00Z' },
    pending_upgrade: { id: 7, submitted_at: '2026-12-01T09:00:00Z' },
  }),
  ligne(3, 'Thiès Properties', {
    is_verified: true, city: 'Thiès',
    kyc: { dossier_id: 43, state: 'expiring', submitted_at: '2025-12-01T09:00:00Z', expires_at: '2026-12-15T12:00:00Z' },
    pending_upgrade: null,
  }),
];
const COMPTES_SUPER = { kyc_to_review: 1, kyc_expiring: 1, upgrade_pending: 2, suspended: 4, trial_ending: 1 };

/** Ce que l'API sert sous `platform.kyc.view` : KYC réduit, ni passage ni comptes réservés (TCK-3080). */
const LIGNES_LECTURE = LIGNES_SUPER.map(({ pending_upgrade: _, kyc, ...reste }) => ({
  ...reste,
  kyc: reste.is_verified
    ? { state: kyc.state === 'expiring' ? 'expiring' : 'verified', expires_at: kyc.expires_at }
    : { state: 'not_verified', expires_at: null },
}));
const COMPTES_LECTURE = { kyc_expiring: 1, suspended: 4, trial_ending: 1 };

const api = doublerLApi();
let reponse: { lignes: unknown[]; comptes: Record<string, number> } = { lignes: LIGNES_SUPER, comptes: COMPTES_SUPER };
api.sur('GET', '/api/admin/agencies', () => ({
  data: reponse.lignes,
  meta: { total: reponse.lignes.length, current_page: 1, last_page: 1, per_page: 15, counts: reponse.comptes },
}));
api.parDefaut({ data: [] });

const monter = (gestes: PlatformAbilities, url = '') => {
  reponse = gestes.level === 'super_admin'
    ? { lignes: LIGNES_SUPER, comptes: COMPTES_SUPER }
    : { lignes: LIGNES_LECTURE, comptes: COMPTES_LECTURE };
  return rendre(
    <ToastProvider>
      <SuperAdminAgenciesPage />
    </ToastProvider>,
    { compte: { utilisateur: { id: 1, roles: [] } }, gestes, url },
  );
};

const dernierAppel = (): AppelSimule => {
  const appels = api.appels('/api/admin/agencies');
  return appels[appels.length - 1];
};
const ligneDe = (nom: string) => screen.getByTestId(`agence-${LIGNES_SUPER.find((l) => l.name === nom)!.id}`);
const table = () => screen.getByTestId('table-des-agences');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MAINTENANT);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('AC1 — une action contextuelle, aucun geste de modération (décision 1a)', () => {
  it('super_admin : « Examiner le KYC » vers la file sur un dossier soumis, « Ouvrir » ailleurs, ni Vérifier ni Suspendre', async () => {
    monter(SUPER);
    await screen.findByTestId('table-des-agences');
    const examiner = within(ligneDe('Keur Immo')).getByRole('link', { name: /Examiner le KYC/ });
    expect(examiner).toHaveAttribute('href', '/super-admin/kyc?dossier=41');
    expect(within(ligneDe('Dakar Immo')).getByRole('link', { name: /Ouvrir/ })).toHaveAttribute('href', '/super-admin/agencies/2');
    expect(within(ligneDe('Dakar Immo')).queryByRole('link', { name: /Examiner/ })).toBeNull();
    const texte = document.body.textContent ?? '';
    expect(texte).not.toMatch(/Vérifier|Dévérifier|Suspendre|Lever la suspension/);
    // Une ligne ne porte que des liens : aucun bouton, aucun menu de gestes (ni au bureau, ni au téléphone).
    for (const id of [1, 2, 3]) expect(within(screen.getByTestId(`agence-${id}`)).queryAllByRole('button')).toEqual([]);
    expect(within(screen.getByTestId('agences-telephone')).queryAllByRole('button')).toEqual([]);
  });
});

describe('AC2 — le geste avant le lien', () => {
  it.each([['viewer', VIEWER], ['support', SUPPORT]] as const)(
    '%s : ni « Nouvelle agence », ni « Examiner le KYC », ni jetons réservés ; un dossier soumis se lit « Non vérifié »',
    async (_, gestes) => {
      monter(gestes);
      await screen.findByTestId('table-des-agences');
      expect(screen.queryByRole('button', { name: /Nouvelle agence/ })).toBeNull();
      expect(screen.queryByRole('link', { name: /Examiner le KYC/ })).toBeNull();
      expect(screen.queryByRole('button', { name: /KYC à examiner/ })).toBeNull();
      expect(screen.queryByRole('button', { name: /Passages en cours/ })).toBeNull();
      expect(within(ligneDe('Keur Immo')).getByText('Non vérifié')).toBeInTheDocument();
      expect(screen.getByTestId('pied-des-agences')).toHaveTextContent('lecture seule : la fiche s’ouvre en consultation.');
    },
  );

  it('super_admin : « Nouvelle agence » et les quatre jetons d’attention', async () => {
    monter(SUPER);
    expect(await screen.findByRole('button', { name: /Nouvelle agence/ })).toBeInTheDocument();
    for (const nom of ['KYC à examiner', 'Passages en cours', 'Suspendues', 'Essai qui finit sous 7 j']) {
      expect(screen.getByRole('button', { name: new RegExp(nom) })).toBeInTheDocument();
    }
    await screen.findByTestId('table-des-agences');
    expect(screen.getByTestId('pied-des-agences')).toHaveTextContent(
      '3 agences · triées par ce qui attend une décision, puis par activité · revenu des 30 derniers jours.',
    );
  });

  it('viewer : un lien de super_admin (`?kyc=to_review&upgrade=pending&sort=unguard`) n’envoie rien de réservé', async () => {
    monter(VIEWER, 'kyc=to_review&upgrade=pending&sort=unguard');
    await screen.findByTestId('table-des-agences');
    const requete = dernierAppel().requete;
    expect(requete.get('filter[kyc]')).toBeNull();
    expect(requete.get('filter[upgrade]')).toBeNull();
    expect(requete.get('sort')).toBe('attention');
    expect(screen.getByRole('button', { name: /Toutes/ })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('AC3 — les jetons et la liste dans l’URL', () => {
  it('« KYC à examiner » écrit `?kyc=to_review` et porte `meta.counts.kyc_to_review`', async () => {
    const user = userEvent.setup();
    monter(SUPER);
    const jeton = await screen.findByRole('button', { name: /KYC à examiner/ });
    await waitFor(() => expect(jeton).toHaveTextContent('KYC à examiner1'));
    await user.click(jeton);
    expect(navigationDeTest.replace).toHaveBeenLastCalledWith('?kyc=to_review', { scroll: false });
    await waitFor(() => expect(dernierAppel().requete.get('filter[kyc]')).toBe('to_review'));
  });

  it('recharger `?kyc=to_review` garde le filtre et le jeton enfoncé', async () => {
    monter(SUPER, 'kyc=to_review');
    await screen.findByTestId('table-des-agences');
    expect(dernierAppel().requete.get('filter[kyc]')).toBe('to_review');
    expect(screen.getByRole('button', { name: /KYC à examiner/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('recherche, tri et page partent à l’API et au lien de la fiche, et le retour les rend entiers', async () => {
    monter(SUPER, 'q=dakar&sort=-name&page=2&status=active');
    await screen.findByTestId('table-des-agences');
    const requete = dernierAppel().requete;
    expect(requete.get('filter[search]')).toBe('dakar');
    expect(requete.get('sort')).toBe('-name');
    expect(requete.get('page')).toBe('2');
    const lien = within(ligneDe('Dakar Immo')).getByRole('link', { name: /Ouvrir/ });
    const liste = new URL(lien.getAttribute('href')!, 'http://x').searchParams.get('liste')!;
    expect(new URLSearchParams(liste).get('q')).toBe('dakar');
    expect(retourALaListe('/super-admin/agencies', liste, FILTRES_LISTE_AGENCES)).toBe(
      '/super-admin/agencies?status=active&q=dakar&sort=-name&page=2',
    );
  });

  it('le retour borne ce qu’il rend : ni clé inconnue, ni tri inconnu, ni date mal formée', () => {
    expect(retourALaListe('/super-admin/agencies', 'sort=unguard&created_from=hier&page=0&x=1&kyc=to_review', FILTRES_LISTE_AGENCES)).toBe(
      '/super-admin/agencies?kyc=to_review',
    );
  });
});

describe('AC4 — la colonne KYC et le revenu', () => {
  it('« Expire dans 12 j » en ocre, « Vérifié jusqu’au 12 mars 2027 », « Soumis il y a 3 j », revenu en F', async () => {
    monter(SUPER);
    await screen.findByTestId('table-des-agences');
    const expire = within(ligneDe('Thiès Properties')).getByText('Expire dans 12 j');
    expect(expire.closest('[data-testid="kyc-de-l-agence"]')!.className).toContain('text-warning');
    // P338.06 (TCK-3936) — dans la table, la date sans « Vérifié » ; la phrase entière en infobulle et au lecteur d'écran.
    const verifiee = within(ligneDe('Dakar Immo')).getByTestId('kyc-de-l-agence');
    expect(within(verifiee).getByText('Jusqu’au 12 mars 2027')).toHaveAttribute('aria-hidden', 'true');
    expect(within(verifiee).getByText('Vérifié jusqu’au 12 mars 2027')).toHaveClass('sr-only');
    expect(within(ligneDe('Dakar Immo')).getByTitle('Vérifié jusqu’au 12 mars 2027')).toContainElement(verifiee);
    // Les cartes du téléphone gardent la phrase, seule.
    const carte = within(screen.getByTestId('agences-telephone')).getByText('Vérifié jusqu’au 12 mars 2027');
    expect(carte).not.toHaveClass('sr-only');
    expect(within(ligneDe('Keur Immo')).getByText('Soumis il y a 3 j')).toBeInTheDocument();
    expect(within(ligneDe('Dakar Immo')).getByText(/^138\s494\s202\sF$/)).toBeInTheDocument();
    expect(within(ligneDe('Keur Immo')).getByText(/^Essai · /)).toBeInTheDocument();
  });
});

describe('P338.06 (TCK-3936) — la table des agences se lit à toute largeur', () => {
  it('un mois long s’abrège dans la table, la phrase entière le garde', async () => {
    reponse = { lignes: [ligne(9, 'Saly Location', { is_verified: true, kyc: { dossier_id: 9, state: 'verified', submitted_at: null, expires_at: '2027-09-30T00:00:00Z' }, pending_upgrade: null })], comptes: COMPTES_SUPER };
    rendre(<ToastProvider><SuperAdminAgenciesPage /></ToastProvider>, { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPER });
    const rangee = await screen.findByTestId('agence-9');
    expect(within(rangee).getByText('Jusqu’au 30 sept. 2027')).toBeInTheDocument();
    expect(within(rangee).getByTitle('Vérifié jusqu’au 30 septembre 2027')).toBeInTheDocument();
  });

  it('elle ne descend pas sous 58 rem : elle défile dans son conteneur', async () => {
    monter(SUPER);
    expect(await screen.findByTestId('table-des-agences')).toHaveClass('[&_table]:min-w-[58rem]');
  });
});

describe('AC5 — panne, refus, vide', () => {
  it('500 : « Liste momentanément indisponible » et « Réessayer », jetons gardés', async () => {
    api.refuser('GET', '/api/admin/agencies', 500, { message: 'Server Error' });
    monter(SUPER);
    expect(await screen.findByText('Liste momentanément indisponible')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.queryByText('Server Error')).toBeNull();
    expect(screen.getByRole('button', { name: /Toutes/ })).toBeInTheDocument();
  });

  it('403 de niveau : « Réservé », sans « Réessayer »', async () => {
    api.refuser('GET', '/api/admin/agencies', 403, { code: 'platform.ability_missing', message: 'Forbidden' });
    monter(SUPER);
    expect(await screen.findByTestId('page-reservee')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
  });

  it('vide après filtre : la phrase et « Voir toutes les agences », qui retire les filtres', async () => {
    reponse = { lignes: [], comptes: COMPTES_SUPER };
    const user = userEvent.setup();
    rendre(<ToastProvider><SuperAdminAgenciesPage /></ToastProvider>, { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPER, url: 'status=suspended&q=zz' });
    expect(await screen.findByText('Aucune agence ne correspond à ce filtre aujourd’hui.')).toBeInTheDocument();
    expect(screen.getByText('Aucune agence suspendue')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Voir toutes les agences' }));
    expect(navigationDeTest.replace).toHaveBeenLastCalledWith('?', { scroll: false });
  });
});

describe('AC6 — non-régression', () => {
  it('`?status=active&is_verified=1` venu de l’accueil filtre la table ; 15 par page', async () => {
    monter(SUPER, 'status=active&is_verified=1');
    await screen.findByTestId('table-des-agences');
    const requete = dernierAppel().requete;
    expect(requete.get('filter[status]')).toBe('active');
    expect(requete.get('filter[is_verified]')).toBe('1');
    expect(requete.get('per_page')).toBe('15');
  });

  it('un statut ou un `is_verified` inconnu ne filtre pas sur du vide', async () => {
    monter(SUPER, 'status=archived&is_verified=peut-etre');
    await screen.findByTestId('table-des-agences');
    expect(dernierAppel().requete.get('filter[status]')).toBeNull();
    expect(dernierAppel().requete.get('filter[is_verified]')).toBeNull();
  });

  it('« Réinitialiser » est désactivé sans filtre', async () => {
    monter(SUPER);
    await screen.findByTestId('table-des-agences');
    expect(screen.getByRole('button', { name: 'Réinitialiser' })).toBeDisabled();
  });

  it('trier par nom écrit `?sort=-name`', async () => {
    const user = userEvent.setup();
    monter(SUPER);
    await screen.findByTestId('table-des-agences');
    await user.click(within(table()).getByRole('button', { name: 'Trier par nom' }));
    expect(navigationDeTest.replace).toHaveBeenLastCalledWith('?sort=-name', { scroll: false });
  });
});

describe('P328.01 (TCK-3794) — le revenu se dit dans la devise de l’agence, puis dans chaque autre', () => {
  it('une agence en euros qui encaisse aussi des francs : deux montants, jamais « 2 000 F »', async () => {
    api.sur('GET', '/api/admin/agencies', () => ({
      data: [ligne(1, 'Keur Immo', { revenue_30d: '2000.00', currency: 'EUR', other_currencies: [{ currency: 'XOF', revenue_30d: '50000.00' }] })],
      meta: { total: 1, current_page: 1, last_page: 1, per_page: 15, counts: COMPTES_SUPER },
    }));
    rendre(
      <ToastProvider>
        <SuperAdminAgenciesPage />
      </ToastProvider>,
      { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPER },
    );

    expect(await screen.findByTestId('agence-1')).toHaveTextContent(/2\s000,00\s€ \+ 50\s000\sF/);
  });
});
