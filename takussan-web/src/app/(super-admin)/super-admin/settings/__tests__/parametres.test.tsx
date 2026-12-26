import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ContexteGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { PageDesParametres } from '@/components/admin/super/platform-settings';
import { ApiError } from '@/lib/api';
import type { GardeDoubleFacteurFn } from '@/lib/double-facteur';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { PlatformSetting, PlatformSettingsGrouped } from '@/types/super-admin';

/**
 * TCK-3075 (audit 13 § 7, décisions 7a et 6a) — Paramètres › Plateforme : le sommaire et son compteur, une seule
 * barre, « par défaut » et « Revenir au défaut », le récapitulatif « avant → après » et un SEUL `PATCH` des clés
 * modifiées, la garde de sortie, le téléphone qui se lit, la page réservée. Absorbe `SettingsSection.test.tsx` et
 * `platform-settings.double-facteur.test.tsx` (TCK-600, TCK-651, TCK-1203) : libellés traduits, XOF, décimal vide =
 * aucun plafond, booléen, liste d'entiers, step-up rejoué.
 */

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/settings',
}));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));

const { default: PageServeur, generateMetadata } = await import('@/app/(super-admin)/super-admin/settings/page');

const reglage = (key: string, category: PlatformSetting['category'], type: PlatformSetting['type'], value: PlatformSetting['value'], extra: Partial<PlatformSetting> = {}): PlatformSetting => ({
  key,
  category,
  type,
  value,
  default_value: value,
  options: null,
  nullable: false,
  public: false,
  requires_restart: false,
  updated_at: null,
  updated_by: null,
  ...extra,
});

const GROUPES: PlatformSettingsGrouped = {
  currency: [
    reglage('currency.default', 'currency', 'select', 'XOF', { options: ['XOF', 'EUR', 'USD'] }),
    reglage('currency.supported', 'currency', 'multi_select', ['XOF', 'EUR'], { options: ['XOF', 'EUR', 'USD'] }),
  ],
  limits: [reglage('platform.session_max_minutes', 'limits', 'integer', 480)],
  rentals: [
    reglage('invoice.reminder_offsets_days', 'rentals', 'integer_list', [3, 7]),
    reglage('lease.late_fee_percent', 'rentals', 'decimal', 5),
    reglage('late_fees.cap_percent', 'rentals', 'decimal', 10, { nullable: true, default_value: null }),
    reglage('lease.require_signature', 'rentals', 'boolean', false, {
      updated_at: '2026-11-20T10:00:00Z',
      updated_by: { id: 1, name: 'Mariama Diallo', email: 'm@takussan.sn' },
    }),
  ],
  // Une catégorie sans clé est masquée.
  radar: [],
};

const api = doublerLApi();
api.sur('GET', '/api/admin/settings', { data: GROUPES });
api.sur('GET', '/api/admin/ai/usages', { data: [], meta: { usd_to_xof: 600 } });

const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.reports.view'] };

function monter(garde: GardeDoubleFacteurFn = vi.fn().mockResolvedValue(true)) {
  const arbre: ReactNode = (
    <ContexteGardeDoubleFacteur.Provider value={garde}>
      {/* Une entrée de la colonne de la console. */}
      <Link href="/super-admin/agencies">Agences</Link>
      <PageDesParametres />
    </ContexteGardeDoubleFacteur.Provider>
  );
  return rendre(arbre, { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPER_ADMIN });
}

const champ = (libelle: string) => screen.getByLabelText(libelle);
const patchs = () => api.appels().filter((a) => a.methode === 'PATCH');

function telephone() {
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
}

afterEach(() => vi.restoreAllMocks());

describe('AC1 — deux modifications, une barre, un récapitulatif, un seul PATCH', () => {
  it('« 2 modifications », « 1 » sur deux catégories, deux lignes avant → après, puis ces deux clés seulement', async () => {
    const u = userEvent.setup();
    api.sur('PATCH', '/api/admin/settings', { data: GROUPES });
    monter();

    await screen.findByText('Pénalité de retard d’un bail neuf');
    expect(screen.queryByTestId('barre-d-enregistrement')).toBeNull();
    await u.clear(champ('Pénalité de retard d’un bail neuf'));
    await u.type(champ('Pénalité de retard d’un bail neuf'), '3');
    await u.clear(champ('Durée maximale d’une session opérateur'));
    await u.type(champ('Durée maximale d’une session opérateur'), '600');

    const barre = screen.getByTestId('barre-d-enregistrement');
    expect(barre).toHaveTextContent('2 modifications');
    expect(screen.getByTestId('sommaire-rentals')).toHaveTextContent('1');
    expect(screen.getByTestId('sommaire-limits')).toHaveTextContent('1');
    expect(screen.getByTestId('sommaire-currency')).not.toHaveTextContent('1');
    // La catégorie sans clé n'a ni section ni entrée de sommaire.
    expect(screen.queryByTestId('sommaire-radar')).toBeNull();

    await u.click(within(barre).getByRole('button', { name: 'Vérifier et enregistrer…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(recap).toHaveTextContent('Enregistrer 2 modifications ?');
    expect(recap.querySelectorAll('del')).toHaveLength(2);
    expect(within(recap).getByText('5', { selector: 'del' })).toBeInTheDocument();
    expect(within(recap).getByText('3', { selector: 'ins' })).toBeInTheDocument();
    expect(recap).toHaveTextContent('Les frais déjà appliqués ne changent pas');
    expect(patchs()).toHaveLength(0);

    await u.click(within(recap).getByRole('button', { name: 'Enregistrer 2 modifications' }));
    await waitFor(() => expect(patchs()).toHaveLength(1));
    expect(patchs()[0].corps).toEqual({ 'lease.late_fee_percent': 3, 'platform.session_max_minutes': 600 });
    expect(await screen.findByText('Paramètres enregistrés.')).toBeInTheDocument();
  });

  it('une saisie remise à sa valeur ne compte pas : « 480 » tapé sur 480 n’est pas une modification', async () => {
    const u = userEvent.setup();
    monter();
    await screen.findByText('Durée maximale d’une session opérateur');
    await u.clear(champ('Durée maximale d’une session opérateur'));
    await u.type(champ('Durée maximale d’une session opérateur'), '480');
    expect(screen.queryByTestId('barre-d-enregistrement')).toBeNull();
  });

  it('TCK-1203 — un refus de step-up ouvre la garde, puis l’enregistrement est rejoué ; « Annuler » rend l’enregistré', async () => {
    const u = userEvent.setup();
    let essais = 0;
    api.sur('PATCH', '/api/admin/settings', () => {
      essais += 1;
      if (essais === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
      return { data: GROUPES };
    });
    const garde = vi.fn().mockResolvedValue(true);
    monter(garde);
    await screen.findByText('Signature exigée au renouvellement');
    await u.click(screen.getByRole('switch', { name: 'Signature exigée au renouvellement' }));
    await u.click(screen.getByRole('button', { name: 'Vérifier et enregistrer…' }));
    await u.click(await screen.findByRole('button', { name: 'Enregistrer 1 modification' }));
    await waitFor(() => expect(patchs()).toHaveLength(2));
    expect(garde).toHaveBeenCalledTimes(1);
    expect(patchs()[1].corps).toEqual({ 'lease.require_signature': true });
  });

  it('une erreur de l’API se lit dans le récapitulatif, qui reste ouvert', async () => {
    const u = userEvent.setup();
    api.refuser('PATCH', '/api/admin/settings', 422, { message: 'Valeur refusée.', errors: { 'platform.session_max_minutes': ['Valeur refusée.'] } });
    monter();
    await screen.findByText('Durée maximale d’une session opérateur');
    await u.clear(champ('Durée maximale d’une session opérateur'));
    await u.type(champ('Durée maximale d’une session opérateur'), '9');
    await u.click(screen.getByRole('button', { name: 'Vérifier et enregistrer…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    await u.click(within(recap).getByRole('button', { name: 'Enregistrer 1 modification' }));
    expect(await within(recap).findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Paramètres enregistrés.')).toBeNull();
  });
});

describe('TCK-3567 (P303.01) — un réglage changé par un collègue pendant que la page est ouverte', () => {
  const avecPenalite = (value: number): PlatformSettingsGrouped => ({
    ...GROUPES,
    rentals: GROUPES.rentals?.map((s) => (s.key === 'lease.late_fee_percent' ? { ...s, value } : s)),
  });
  const PENALITE = 'Pénalité de retard d’un bail neuf';
  const DUREE = 'Durée maximale d’une session opérateur';

  async function ouvrirPuisRelire(avant: () => Promise<void> = async () => {}) {
    let groupes = avecPenalite(5);
    api.sur('GET', '/api/admin/settings', () => ({ data: groupes }));
    const { client } = monter();
    await screen.findByText(PENALITE);
    await avant();
    groupes = avecPenalite(7);
    await act(() => client.refetchQueries({ queryKey: ['super-admin', 'platform-settings'] }));
  }

  it('sans saisie : le champ suit la relecture, aucune barre', async () => {
    await ouvrirPuisRelire();
    await waitFor(() => expect(champ(PENALITE)).toHaveValue('7'));
    expect(screen.queryByTestId('barre-d-enregistrement')).toBeNull();
  });

  it('avec une saisie sur un autre champ, faite avant la relecture : une seule clé part', async () => {
    const u = userEvent.setup();
    api.sur('PATCH', '/api/admin/settings', { data: avecPenalite(7) });
    await ouvrirPuisRelire(async () => {
      await u.clear(champ(DUREE));
      await u.type(champ(DUREE), '600');
    });
    await waitFor(() => expect(champ(PENALITE)).toHaveValue('7'));
    expect(champ(DUREE)).toHaveValue('600');
    expect(screen.getByTestId('barre-d-enregistrement')).toHaveTextContent('1 modification');
    await u.click(screen.getByRole('button', { name: 'Vérifier et enregistrer…' }));
    await u.click(await screen.findByRole('button', { name: 'Enregistrer 1 modification' }));
    await waitFor(() => expect(patchs()).toHaveLength(1));
    expect(patchs()[0].corps).toEqual({ 'platform.session_max_minutes': 600 });
  });

  it('un champ touché garde la saisie, comparée à la nouvelle valeur', async () => {
    const u = userEvent.setup();
    await ouvrirPuisRelire(async () => {
      await u.clear(champ(PENALITE));
      await u.type(champ(PENALITE), '3');
    });
    await waitFor(() => expect(screen.getByTestId('reglage-lease.late_fee_percent')).toHaveTextContent('7'));
    expect(champ(PENALITE)).toHaveValue('3');
    expect(screen.getByTestId('barre-d-enregistrement')).toHaveTextContent('1 modification');
  });

  it('une saisie remise à sa valeur de départ n’est plus une saisie : le champ suit la relecture', async () => {
    const u = userEvent.setup();
    await ouvrirPuisRelire(async () => {
      await u.clear(champ(PENALITE));
      await u.type(champ(PENALITE), '5.0');
      expect(champ(PENALITE)).toHaveValue('5.0');
    });
    await waitFor(() => expect(champ(PENALITE)).toHaveValue('7'));
    expect(screen.queryByTestId('barre-d-enregistrement')).toBeNull();
  });
});

describe('AC2 — par défaut et « Revenir au défaut »', () => {
  it('une clé hors défaut dit « Par défaut : aucun plafond », et y revenir compte une modification envoyée à null', async () => {
    const u = userEvent.setup();
    api.sur('PATCH', '/api/admin/settings', { data: GROUPES });
    monter();
    const ligne = await screen.findByTestId('reglage-late_fees.cap_percent');
    expect(ligne).toHaveTextContent('Par défaut : Aucun plafond');
    // Au défaut, rien n'est dit.
    expect(screen.getByTestId('reglage-lease.late_fee_percent')).not.toHaveTextContent('Par défaut');
    // L'auteur de la dernière modification reste dit.
    expect(screen.getByTestId('reglage-lease.require_signature')).toHaveTextContent('Modifié par Mariama Diallo');

    await u.click(within(ligne).getByRole('button', { name: 'Revenir au défaut' }));
    expect(champ('Plafond des pénalités de retard')).toHaveValue('');
    expect(screen.getByTestId('barre-d-enregistrement')).toHaveTextContent('1 modification');
    await u.click(screen.getByRole('button', { name: 'Vérifier et enregistrer…' }));
    await u.click(await screen.findByRole('button', { name: 'Enregistrer 1 modification' }));
    await waitFor(() => expect(patchs()).toHaveLength(1));
    expect(patchs()[0].corps).toEqual({ 'late_fees.cap_percent': null });
  });
});

describe('validations avant envoi (à garder)', () => {
  it('XOF reste cochée, et ne se décoche pas', async () => {
    const u = userEvent.setup();
    monter();
    const xof = await screen.findByRole('button', { name: 'XOF' });
    await u.click(xof);
    expect(xof).toHaveAttribute('aria-pressed', 'true');
  });

  it('une liste de jours se lit « 3, 7, 15 » ; un jeton illisible bloque « Vérifier »', async () => {
    const u = userEvent.setup();
    api.sur('PATCH', '/api/admin/settings', { data: GROUPES });
    monter();
    await screen.findByText('Relances de facture impayée');
    const liste = champ('Relances de facture impayée');
    expect(liste).toHaveValue('3, 7');
    await u.clear(liste);
    await u.type(liste, '3, x');
    expect(screen.getByRole('alert')).toHaveTextContent('Saisissez au moins un nombre entier de jours');
    expect(screen.getByRole('button', { name: 'Vérifier et enregistrer…' })).toBeDisabled();
    await u.clear(liste);
    await u.type(liste, '3, 7, 15');
    await u.click(screen.getByRole('button', { name: 'Vérifier et enregistrer…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    expect(recap).toHaveTextContent('Les relances partiront à 3, 7, 15 pour toutes les agences');
    await u.click(within(recap).getByRole('button', { name: 'Enregistrer 1 modification' }));
    await waitFor(() => expect(patchs()[0]?.corps).toEqual({ 'invoice.reminder_offsets_days': [3, 7, 15] }));
  });

  it('ADR-0135 — la virgule décimale devient un point', async () => {
    const u = userEvent.setup();
    monter();
    await screen.findByText('Pénalité de retard d’un bail neuf');
    await u.clear(champ('Pénalité de retard d’un bail neuf'));
    await u.type(champ('Pénalité de retard d’un bail neuf'), '2,5');
    expect(champ('Pénalité de retard d’un bail neuf')).toHaveValue('2.5');
  });
});

describe('AC3 — la garde de sortie', () => {
  it('avec une modification, une entrée de la colonne demande confirmation ; « Rester » ne navigue pas', async () => {
    const u = userEvent.setup();
    monter();
    await screen.findByText('Durée maximale d’une session opérateur');
    await u.clear(champ('Durée maximale d’une session opérateur'));
    await u.type(champ('Durée maximale d’une session opérateur'), '600');

    const suivi = fireEvent.click(screen.getByRole('link', { name: 'Agences' }));
    expect(suivi).toBe(false); // le clic est retenu : aucune navigation
    const dialogue = await screen.findByRole('dialog', { name: 'Quitter sans enregistrer ?' });
    await u.click(within(dialogue).getByRole('button', { name: 'Rester' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Quitter sans enregistrer ?' })).toBeNull());
    expect(champ('Durée maximale d’une session opérateur')).toHaveValue('600');

    // « Abandonner » remet la valeur enregistrée, puis rejoue le clic : la garde ne le retient plus.
    fireEvent.click(screen.getByRole('link', { name: 'Agences' }));
    await u.click(await screen.findByRole('button', { name: 'Abandonner les modifications' }));
    await waitFor(() => expect(champ('Durée maximale d’une session opérateur')).not.toHaveValue('600'));
    expect(screen.queryByRole('dialog', { name: 'Quitter sans enregistrer ?' })).toBeNull();
  });

  it('sans modification, le lien passe', async () => {
    monter();
    await screen.findByText('Durée maximale d’une session opérateur');
    expect(fireEvent.click(screen.getByRole('link', { name: 'Agences' }))).toBe(true);
  });
});

describe('AC8, AC9 — le téléphone se lit ; viewer : « Réservé », rien de lu', () => {
  it('à 390 : aucun champ, ni barre ; les valeurs se lisent', async () => {
    telephone();
    monter();
    const lecture = await screen.findByTestId('parametres-lecture');
    expect(lecture).toHaveTextContent('Les réglages se modifient depuis le bureau.');
    expect(lecture).toHaveTextContent('3, 7');
    expect(document.querySelectorAll('input, [role="combobox"]')).toHaveLength(0);
    expect(screen.queryByTestId('barre-d-enregistrement')).toBeNull();
  });

  it('viewer par l’URL : « Réservé », zéro appel à admin/settings', async () => {
    api.sur('GET', '/api/admin/me/abilities', { data: VIEWER });
    rendre(await PageServeur(), { compte: { utilisateur: { id: 178, roles: [] } }, gestes: VIEWER });
    expect(screen.getByTestId('page-reservee')).toHaveTextContent('Votre niveau : Lecture');
    await api.auRepos();
    expect(api.appels('/api/admin/settings')).toEqual([]);
  });

  it('titre de l’onglet', async () => {
    expect((await generateMetadata()).title).toBe('Paramètres · Console Takussan');
  });
});

describe('P284.04 (TCK-3372) — une relecture en panne garde le brouillon', () => {
  it('la modification non enregistrée reste en 503, un refus remplace la page', async () => {
    const { client } = monter();
    const relire = () =>
      act(async () => {
        await client.refetchQueries({ type: 'active' });
        await api.auRepos();
      });
    const libelle = 'Durée maximale d’une session opérateur';
    await userEvent.clear(await screen.findByLabelText(libelle));
    await userEvent.type(champ(libelle), '123');

    api.refuser('GET', '/api/admin/settings', 503, { message: 'Erreur' });
    await relire();
    expect(champ(libelle)).toHaveValue('123');

    api.refuser('GET', '/api/admin/settings', 403, { code: 'auth.super_admin_required', message: 'Erreur' });
    await relire();
    expect(screen.queryByLabelText(libelle)).toBeNull();
  });
});
