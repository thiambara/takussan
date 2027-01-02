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

import { PageDesOperateurs } from '../PageDesOperateurs';
import { partirDuJour } from '@/test/jour-de-depart';

partirDuJour();

/**
 * TCK-3088 (audit 09 § 7, chantier H ; décision 5a) — « Opérateurs » : la table, sa propre ligne sans retrait ni
 * changement de niveau, « Changer le niveau » par le récapitulatif et le second facteur, les invitations en file, le
 * téléphone qui se lit, et la page réservée au `super_admin`. Absorbe les tests de la page d'avant
 * (`SuperAdminsCooptationPage`, TCK-264/367/600/1203) et de `InviteSuperAdminModal` : niveau par défaut, second facteur
 * de l'invitation, de la relance, de l'annulation et du retrait, motif et « RETIRER », invitation expirée relançable.
 */

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/super-admins',
}));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));

const { default: PageServeur, generateMetadata } = await import('@/app/(super-admin)/super-admin/super-admins/page');

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: [...VIEWER.abilities, 'platform.users.view', 'platform.users.support', 'platform.users.block', 'platform.moderation.view'],
};

const operateur = (id: number, extra: Record<string, unknown>) => ({
  id,
  status: 'active',
  two_factor_enabled: true,
  force_2fa_at_first_login: false,
  last_login_at: '2026-12-02T10:00:00Z',
  created_at: '2026-01-01T10:00:00Z',
  granted_at: null,
  granted_by: null,
  is_self: false,
  ...extra,
});

const LISTE = {
  super_admins: [
    operateur(1, { level: 'super_admin', first_name: 'Mariama', last_name: 'Diallo', email: 'mariama.diallo@takussan.sn', is_self: true }),
    operateur(2, {
      level: 'super_admin',
      first_name: 'Cheikh',
      last_name: 'Ba',
      email: 'cheikh.ba@takussan.sn',
      two_factor_enabled: false,
      force_2fa_at_first_login: true,
      granted_at: '2026-10-02T10:00:00Z',
      granted_by: { id: 1, name: 'Mariama Diallo' },
    }),
    operateur(3, {
      level: 'support',
      first_name: 'Pape',
      last_name: 'Ndiaye',
      email: 'pape.ndiaye@takussan.sn',
      granted_at: '2026-09-14T10:00:00Z',
      granted_by: { id: 1, name: 'Mariama Diallo' },
    }),
    operateur(4, { level: 'viewer', first_name: 'Khady', last_name: 'Sy', email: 'khady.sy@takussan.sn', last_login_at: null }),
  ],
  pending_invitations: [
    { id: 7, email: 'ndeye.sall@takussan.sn', role: 'super_admin', status: 'sent', agency_id: null, invited_by: 1, expires_at: '2026-12-05T10:00:00Z', created_at: '2026-11-28T10:00:00Z', is_expired: false },
    { id: 8, email: 'ancien@takussan.sn', role: 'super_admin', status: 'expired', agency_id: null, invited_by: 99, expires_at: '2026-11-20T10:00:00Z', created_at: '2026-11-13T10:00:00Z', is_expired: true },
  ],
};

const api = doublerLApi();
let liste: unknown = LISTE;
api.sur('GET', '/api/admin/super-admins', () => ({ data: liste }));

const stepUp = () => new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
/** Refuse le premier appel par le step-up, puis répond `corps`. */
function apresUneGarde(chemin: string, corps: object) {
  let essais = 0;
  api.sur('POST', chemin, () => {
    essais += 1;
    if (essais === 1) throw stepUp();
    return corps;
  });
}

function monter(gestes: PlatformAbilities = SUPER_ADMIN, garde: GardeDoubleFacteurFn = vi.fn().mockResolvedValue(true), donnees: unknown = LISTE) {
  liste = donnees;
  const arbre: ReactNode = (
    <ToastProvider>
      <ContexteGardeDoubleFacteur.Provider value={garde}>
        <PageDesOperateurs />
      </ContexteGardeDoubleFacteur.Provider>
      <Toaster />
    </ToastProvider>
  );
  return rendre(arbre, { compte: { utilisateur: { id: 1, roles: [] } }, gestes });
}

const ligne = async (id: number) => screen.findByTestId(`operateur-${id}`);
async function ouvrirLeMenu(u: ReturnType<typeof userEvent.setup>, id: number) {
  await u.click(within(await ligne(id)).getByTestId(`menu-operateur-${id}`));
  return screen.findByRole('menu');
}
const ecritures = () => api.appels().filter((a) => a.methode === 'POST');

afterEach(() => vi.restoreAllMocks());

describe('AC1 — sa propre ligne : ni retrait ni changement de niveau', () => {
  it('le menu de sa ligne dit « Ma double authentification » et pourquoi ; une autre ligne porte les deux gestes', async () => {
    const u = userEvent.setup();
    monter();
    const soi = await ouvrirLeMenu(u, 1);
    expect(soi).toHaveTextContent('Ma double authentification');
    expect(soi).toHaveTextContent('Ni retrait ni changement de niveau');
    expect(soi).toHaveTextContent('On ne se retire pas soi-même');
    expect(soi).not.toHaveTextContent('Retirer…');
    expect(soi).not.toHaveTextContent('Changer le niveau…');
    expect(within(soi).getByRole('menuitem', { name: /Ma double authentification/ })).toHaveAttribute('href', '/app/profile/security');
    await u.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    const autre = await ouvrirLeMenu(u, 3);
    expect(within(autre).getAllByRole('menuitem').map((i) => i.querySelector('span')?.textContent)).toEqual(['Changer le niveau…', 'Retirer…']);
  });

  it('sa ligne dit « (vous) » au lieu de son e-mail', async () => {
    monter();
    expect(await ligne(1)).toHaveTextContent('Mariama Diallo(vous)');
  });
});

describe('AC2 — « Changer le niveau » : récapitulatif, un seul appel à …/level, second facteur', () => {
  it('le récapitulatif nomme le niveau actuel et le coopteur AVANT tout appel ; « Passer en Super-admin » envoie un POST …/level, rejoué après la preuve', async () => {
    apresUneGarde('/api/admin/super-admins/3/level', { data: { user_id: 3, level: 'super_admin', granted_at: null } });
    const garde = vi.fn().mockResolvedValue(true);
    const u = userEvent.setup();
    monter(SUPER_ADMIN, garde);
    await u.click(within(await ouvrirLeMenu(u, 3)).getByText('Changer le niveau…'));

    const dialogue = await screen.findByTestId('recapitulatif-du-geste');
    expect(within(dialogue).getByRole('heading', { name: 'Changer le niveau de Pape Ndiaye' })).toBeInTheDocument();
    expect(screen.getByTestId('recapitulatif-sous-titre')).toHaveTextContent(/^Aujourd’hui : Support · coopté par Mariama Diallo le 14 sept\.$/);
    expect(within(dialogue).getByRole('radio', { name: 'Support (actuel)' })).toBeDisabled();
    expect(screen.getByTestId('recapitulatif-confirmer')).toBeDisabled();
    expect(ecritures()).toEqual([]);

    await u.click(within(dialogue).getByRole('radio', { name: 'Super-admin' }));
    expect(dialogue).toHaveTextContent('Super-admin : il pourra décider l’argent, la modération, les KYC et les réglages de la plateforme, et coopter d’autres opérateurs.');
    expect(dialogue).toHaveTextContent('dès sa prochaine page ; ses sessions et sa double authentification restent valables.');
    expect(dialogue).toHaveTextContent('Aucun retrait, aucune nouvelle invitation : il garde son accès pendant le changement.');
    expect(dialogue).not.toHaveTextContent('consultation en cours'); // il n'est pas super-admin aujourd'hui
    await u.type(screen.getByTestId('motif-du-niveau'), 'Astreinte de décembre.');
    await u.click(screen.getByRole('button', { name: 'Passer en Super-admin' }));

    await waitFor(() => expect(screen.queryByTestId('recapitulatif-du-geste')).toBeNull());
    expect(garde).toHaveBeenCalledWith('two_factor_step_up_required');
    const appels = ecritures();
    expect(appels.map((a) => a.chemin)).toEqual(['/api/admin/super-admins/3/level', '/api/admin/super-admins/3/level']);
    expect(appels[1].corps).toEqual({ level: 'super_admin', reason: 'Astreinte de décembre.' });
    expect(await screen.findByText('Pape Ndiaye est désormais Super-admin.')).toBeInTheDocument();
  });

  it('un motif de moins de 5 caractères laisse le verbe inactif', async () => {
    const u = userEvent.setup();
    monter();
    await u.click(within(await ouvrirLeMenu(u, 3)).getByText('Changer le niveau…'));
    await u.click(await screen.findByRole('radio', { name: 'Lecture' }));
    await u.type(screen.getByTestId('motif-du-niveau'), 'abc');
    expect(screen.getByRole('button', { name: 'Passer en Lecture' })).toBeDisabled();
  });
});

describe('AC3 — le refus « dernier super-admin » se lit traduit, le dialogue reste ouvert', () => {
  it('descendre Cheikh Ba : la phrase de la consultation, puis le refus traduit, jamais le message de l’API', async () => {
    api.refuser('POST', '/api/admin/super-admins/2/level', 422, { code: 'platform.last_super_admin', message: 'MESSAGE BRUT DE L’API' });
    const u = userEvent.setup();
    monter();
    await u.click(within(await ouvrirLeMenu(u, 2)).getByText('Changer le niveau…'));
    const dialogue = await screen.findByTestId('recapitulatif-du-geste');
    await u.click(within(dialogue).getByRole('radio', { name: 'Lecture' }));
    expect(dialogue).toHaveTextContent('S’il a une consultation en cours, elle sera fermée.');
    await u.type(screen.getByTestId('motif-du-niveau'), 'Fin de mission.');
    await u.click(screen.getByRole('button', { name: 'Passer en Lecture' }));

    expect(await screen.findByTestId('refus-du-niveau')).toHaveTextContent('La console doit garder au moins un super-administrateur.');
    expect(screen.getByTestId('recapitulatif-du-geste')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('MESSAGE BRUT');
  });
});

describe('TCK-3455 (P293.08) — le départ qui laisse l’appelant seul super-admin', () => {
  const seulAvec = (n: number) => ({
    ...LISTE,
    super_admins: LISTE.super_admins.map((o) => (o.id === 2 ? { ...o, leaves_you_sole_super_admin: { payouts_to_approve: n } } : { ...o, leaves_you_sole_super_admin: null })),
  });
  const PHRASE = 'Vous serez le seul super-administrateur : aucun reversement que vous aurez clôturé ne pourra être approuvé.';

  it('retirer : la phrase et le nombre de reversements à approuver ; rien pour un autre opérateur', async () => {
    const u = userEvent.setup();
    monter(SUPER_ADMIN, undefined, seulAvec(3));
    await u.click(within(await ouvrirLeMenu(u, 2)).getByText('Retirer…'));
    expect(await screen.findByRole('dialog')).toHaveTextContent(`${PHRASE} 3 reversements attendent une approbation aujourd’hui.`);
    await u.keyboard('{Escape}');
    await u.click(within(await ouvrirLeMenu(u, 3)).getByText('Retirer…'));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Retirer Pape Ndiaye');
    expect(document.body).not.toHaveTextContent('Vous serez le seul');
  });

  it('changer le niveau : la phrase se lit une fois le niveau choisi, compte nul compris', async () => {
    const u = userEvent.setup();
    monter(SUPER_ADMIN, undefined, seulAvec(0));
    await u.click(within(await ouvrirLeMenu(u, 2)).getByText('Changer le niveau…'));
    const dialogue = await screen.findByTestId('recapitulatif-du-geste');
    expect(dialogue).not.toHaveTextContent('Vous serez le seul');
    await u.click(within(dialogue).getByRole('radio', { name: 'Support' }));
    expect(dialogue).toHaveTextContent(`${PHRASE} Aucun reversement n’attend d’approbation aujourd’hui.`);
  });

  it('de trois à deux : aucun avertissement', async () => {
    const u = userEvent.setup();
    monter();
    await u.click(within(await ouvrirLeMenu(u, 2)).getByText('Changer le niveau…'));
    const dialogue = await screen.findByTestId('recapitulatif-du-geste');
    await u.click(within(dialogue).getByRole('radio', { name: 'Support' }));
    expect(dialogue).toHaveTextContent('S’il a une consultation en cours');
    expect(dialogue).not.toHaveTextContent('Vous serez le seul');
  });
});

describe('AC4 — « Coopté par », double authentification, pied', () => {
  it('coopteur et date ; « À configurer » ; le pied compte et nomme', async () => {
    monter();
    expect(await ligne(3)).toHaveTextContent('Mariama Diallo · 14 sept.');
    expect(within(await ligne(2)).getByTestId('deux-f')).toHaveTextContent('À configurer');
    expect(within(await ligne(3)).getByTestId('deux-f')).toHaveTextContent('Active');
    expect(screen.getByTestId('pied-des-operateurs')).toHaveTextContent(
      '4 opérateurs · 2 super-admins. Cheikh Ba n’a pas configuré sa double authentification : la console la lui demandera à sa prochaine connexion.',
    );
    expect(screen.getByTestId('ce-que-chaque-niveau')).toHaveTextContent('Ce que chaque niveau peut faire');
  });
});

describe('AC5 — « opérateur » partout ; « super-admin » n’est qu’un niveau', () => {
  it('titre, bouton, dialogue d’invitation ; et le <title>', async () => {
    const u = userEvent.setup();
    monter();
    expect(await screen.findByRole('heading', { level: 1, name: 'Opérateurs' })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Inviter un opérateur' }));
    const dialogue = await screen.findByRole('dialog');
    expect(within(dialogue).getByRole('heading', { name: 'Inviter un opérateur' })).toBeInTheDocument();
    expect(dialogue).toHaveTextContent('La personne reçoit un lien valable 7 jours, puis configure sa double authentification.');
    expect(document.body).not.toHaveTextContent(/Super-admins\b(?! ?\.)|super-admin actif|Inviter un super-admin|Coopter|2FA/);
    expect((await generateMetadata()).title).toBe('Opérateurs · Console Takussan');
  });
});

describe('AC6 — le téléphone se lit ; support et viewer : « Réservé », rien de lu', () => {
  it('à 390 : invitations puis opérateurs, aucune action d’écriture rendue', async () => {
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
    expect(await screen.findByTestId('operateurs-telephone')).toHaveTextContent('4 opérateurs');
    expect(screen.getByTestId('operateur-2')).toHaveTextContent('double authentification à configurer');
    expect(screen.queryByRole('button', { name: 'Inviter un opérateur' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Relancer|Annuler l’invitation/ })).toBeNull();
    expect(screen.queryByTestId(/^menu-operateur-/)).toBeNull();
  });

  it.each([
    ['support', SUPPORT, 'Votre niveau : Support'],
    ['viewer', VIEWER, 'Votre niveau : Lecture'],
  ])('%s par l’URL : « Réservé », sans « Inviter un opérateur », zéro appel à admin/super-admins', async (_nom, gestes, niveau) => {
    api.sur('GET', '/api/admin/me/abilities', { data: gestes });
    rendre(await PageServeur(), { compte: { utilisateur: { id: 179, roles: [] } }, gestes });
    expect(screen.getByTestId('page-reservee')).toHaveTextContent(niveau);
    expect(screen.queryByRole('button', { name: 'Inviter un opérateur' })).toBeNull();
    await api.auRepos();
    expect(api.appels().filter((a) => a.chemin.startsWith('/api/admin/super-admins'))).toEqual([]);
  });

  it('le super_admin par l’URL : la page lit la liste (la garde de la garde)', async () => {
    api.sur('GET', '/api/admin/me/abilities', { data: SUPER_ADMIN });
    rendre(<ToastProvider>{await PageServeur()}</ToastProvider>, { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPER_ADMIN });
    expect(await screen.findByTestId('table-des-operateurs')).toBeInTheDocument();
    expect(api.appels().filter((a) => a.chemin === '/api/admin/super-admins')).toHaveLength(1);
  });

  it('une lecture en panne propose « Réessayer », sans le message de l’API', async () => {
    api.refuser('GET', '/api/admin/super-admins', 500, { message: 'Server Error' });
    monter();
    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('Server Error');
  });
});

describe('AC7 — non-régression de l’inventaire de l’audit', () => {
  it('inviter : « Lecture » par défaut ; l’invitation passe par la preuve, puis est rejouée', async () => {
    apresUneGarde('/api/admin/super-admins/invite', { data: LISTE.pending_invitations[0] });
    const garde = vi.fn().mockResolvedValue(true);
    const u = userEvent.setup();
    monter(SUPER_ADMIN, garde);
    await u.click(await screen.findByRole('button', { name: 'Inviter un opérateur' }));
    const dialogue = await screen.findByRole('dialog');
    expect(within(dialogue).getByRole('radio', { name: /^Lecture/ })).toBeChecked();
    await u.type(within(dialogue).getByLabelText('E-mail'), 'oumar.diallo@takussan.sn');
    await u.type(within(dialogue).getByLabelText('Prénom'), 'Oumar');
    await u.type(within(dialogue).getByLabelText('Nom'), 'Diallo');
    await u.click(within(dialogue).getByRole('button', { name: 'Envoyer l’invitation' }));
    expect(await screen.findByText('Une invitation a été adressée à oumar.diallo@takussan.sn.')).toBeInTheDocument();
    expect(garde).toHaveBeenCalledWith('two_factor_step_up_required');
    const appels = api.appels('/api/admin/super-admins/invite');
    expect(appels).toHaveLength(2);
    expect(appels[1].corps).toEqual({ email: 'oumar.diallo@takussan.sn', first_name: 'Oumar', last_name: 'Diallo', level: 'viewer' });
  });

  it('inviter, garde abandonnée : pas de rejeu, et le refus s’affiche', async () => {
    api.refuser('POST', '/api/admin/super-admins/invite', 403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
    const u = userEvent.setup();
    monter(SUPER_ADMIN, vi.fn().mockResolvedValue(false));
    await u.click(await screen.findByRole('button', { name: 'Inviter un opérateur' }));
    const dialogue = await screen.findByRole('dialog');
    await u.type(within(dialogue).getByLabelText('E-mail'), 'x@takussan.sn');
    await u.type(within(dialogue).getByLabelText('Prénom'), 'X');
    await u.type(within(dialogue).getByLabelText('Nom'), 'Y');
    await u.click(within(dialogue).getByRole('button', { name: 'Envoyer l’invitation' }));
    expect(await within(dialogue).findByText('Second facteur requis.')).toBeInTheDocument();
    expect(api.appels('/api/admin/super-admins/invite')).toHaveLength(1);
  });

  it('relancer : sans confirmation, par la preuve, sur la ligne existante (jamais une nouvelle invitation)', async () => {
    apresUneGarde('/api/admin/super-admins/invitations/7/resend', { data: LISTE.pending_invitations[0] });
    const garde = vi.fn().mockResolvedValue(true);
    const u = userEvent.setup();
    monter(SUPER_ADMIN, garde);
    await u.click(within(await screen.findByTestId('invitation-7')).getByRole('button', { name: 'Relancer' }));
    expect(await screen.findByText('Invitation relancée pour ndeye.sall@takussan.sn.')).toBeInTheDocument();
    expect(garde).toHaveBeenCalledWith('two_factor_step_up_required');
    expect(ecritures().map((a) => a.chemin)).toEqual(['/api/admin/super-admins/invitations/7/resend', '/api/admin/super-admins/invitations/7/resend']);
  });

  it('une invitation expirée se voit et se relance', async () => {
    api.sur('POST', '/api/admin/super-admins/invitations/8/resend', { data: LISTE.pending_invitations[1] });
    const u = userEvent.setup();
    monter();
    const expiree = await screen.findByTestId('invitation-8');
    expect(within(expiree).getByTestId('invitation-expiree')).toHaveTextContent('Expirée');
    expect(expiree).toHaveTextContent(/expirée le 20 nov\./);
    expect(screen.getByTestId('file-des-invitations')).toHaveTextContent('Invitations en attente (2)');
    expect(screen.getByTestId('invitation-7')).toHaveTextContent('invitée par Mariama Diallo le 28 nov. · expire le 5 déc.');
    await u.click(within(expiree).getByRole('button', { name: 'Relancer' }));
    await waitFor(() => expect(api.appels('/api/admin/super-admins/invitations/8/resend')).toHaveLength(1));
  });

  it('annuler l’invitation : confirmée, puis par la preuve', async () => {
    apresUneGarde('/api/admin/super-admins/invitations/7/revoke', { data: LISTE.pending_invitations[0] });
    const garde = vi.fn().mockResolvedValue(true);
    const u = userEvent.setup();
    monter(SUPER_ADMIN, garde);
    await u.click(within(await screen.findByTestId('invitation-7')).getByRole('button', { name: 'Annuler l’invitation' }));
    const dialogue = await screen.findByRole('dialog');
    expect(dialogue).toHaveTextContent('Le lien envoyé à ndeye.sall@takussan.sn cessera immédiatement de fonctionner');
    expect(ecritures()).toEqual([]);
    await u.click(within(dialogue).getByRole('button', { name: 'Annuler l’invitation' }));
    expect(await screen.findByText('Invitation annulée pour ndeye.sall@takussan.sn.')).toBeInTheDocument();
    expect(garde).toHaveBeenCalledWith('two_factor_step_up_required');
    expect(api.appels('/api/admin/super-admins/invitations/7/revoke')).toHaveLength(2);
  });

  it('annuler l’invitation, refusé : la raison dans le dialogue resté ouvert ; nouvel essai et fermeture l’effacent (P287.06)', async () => {
    const CHEMIN = '/api/admin/super-admins/invitations/7/revoke';
    const RAISON = 'Cette invitation vient d’être acceptée.';
    api.refuser('POST', CHEMIN, 409, { message: RAISON });
    const u = userEvent.setup();
    monter();
    const ouvrir = async () => {
      await u.click(within(await screen.findByTestId('invitation-7')).getByRole('button', { name: 'Annuler l’invitation' }));
      return screen.findByRole('dialog');
    };
    const dialogue = await ouvrir();
    await u.click(within(dialogue).getByRole('button', { name: 'Annuler l’invitation' }));

    const alerte = await within(dialogue).findByRole('alert');
    expect(alerte).toHaveTextContent('L’annulation a échoué.');
    expect(alerte).toHaveTextContent(RAISON);
    const bouton = within(dialogue).getByRole('button', { name: 'Annuler l’invitation' });
    expect(alerte.compareDocumentPosition(bouton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(RAISON)).toHaveLength(1);

    const { promise, reject } = Promise.withResolvers<object>();
    api.sur('POST', CHEMIN, () => promise);
    await u.click(bouton);
    await waitFor(() => expect(within(dialogue).queryByRole('alert')).toBeNull());
    await waitFor(() => expect(api.appels(CHEMIN)).toHaveLength(2));
    await u.keyboard('{Escape}');
    reject(new ApiError(409, { message: RAISON }));
    expect(await within(dialogue).findByText(RAISON)).toBeInTheDocument();

    await u.click(within(dialogue).getByRole('button', { name: 'Conserver' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(await ouvrir()).queryByRole('alert')).toBeNull();
  });

  it('« Conserver » renonce sans rien envoyer', async () => {
    const u = userEvent.setup();
    monter();
    await u.click(within(await screen.findByTestId('invitation-7')).getByRole('button', { name: 'Annuler l’invitation' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Conserver' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(ecritures()).toEqual([]);
  });

  it('retirer : motif et « RETIRER », par la preuve, puis rejoué', async () => {
    apresUneGarde('/api/admin/super-admins/3/revoke', { data: { user_id: 3, level: 'support', revoked_at: null } });
    const garde = vi.fn().mockResolvedValue(true);
    const u = userEvent.setup();
    monter(SUPER_ADMIN, garde);
    await u.click(within(await ouvrirLeMenu(u, 3)).getByText('Retirer…'));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Retirer Pape Ndiaye des opérateurs');
    expect(screen.getByTestId('confirm-action-submit')).toBeDisabled();
    await u.type(screen.getByTestId('confirm-action-reason'), 'Départ de l’équipe.');
    await u.type(screen.getByTestId('confirm-action-input'), 'RETIRER');
    await u.click(screen.getByTestId('confirm-action-submit'));
    expect(await screen.findByText('Pape Ndiaye n’est plus opérateur.')).toBeInTheDocument();
    expect(garde).toHaveBeenCalledWith('two_factor_step_up_required');
    const appels = api.appels('/api/admin/super-admins/3/revoke');
    expect(appels).toHaveLength(2);
    expect(appels[1].corps).toEqual({ reason: 'Départ de l’équipe.' });
  });

  it('aucune invitation : la phrase, pas une carte vide', async () => {
    monter(SUPER_ADMIN, vi.fn(), { ...LISTE, pending_invitations: [] });
    expect(await screen.findByTestId('aucune-invitation')).toHaveTextContent('Aucune invitation en attente.');
  });
});
