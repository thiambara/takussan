import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ContexteGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { PageDesIntegrations } from '@/components/admin/super/integrations';
import { ApiError } from '@/lib/api';
import type { GardeDoubleFacteurFn } from '@/lib/double-facteur';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { AdminIntegration, IntegrationMaskedCredential } from '@/types/super-admin';

/**
 * TCK-3076 (audit 13 § 9, décision 8a) — Paramètres › Intégrations : la table par agence, le filtre d'agence dans
 * l'adresse, « Jamais testée », le panneau (identifiants sous les noms du formulaire, notifications reçues), le
 * récapitulatif du remplacement AVANT le `PATCH`, le motif de test traduit, le signe ⚠, le téléphone en lecture, la page
 * réservée. Absorbe `Integrations.test.tsx` et `integrations.double-facteur.test.tsx` (TCK-1203 : step-up rejoué) et le
 * statut traduit du journal (TCK-1270).
 */

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/integrations',
}));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getOperatorToken: async () => 'jeton-operateur' }));

const { default: PageServeur, generateMetadata } = await import('@/app/(super-admin)/super-admin/integrations/page');

const SECRET_DU_FOURNISSEUR = 'OAuth 401 invalid_client: client_secret mismatch for merchant DKIMMO';

const om = (masked: (string | null)[]): IntegrationMaskedCredential[] =>
  [
    ['client_id', 'Client ID', false],
    ['client_secret', 'Client secret', true],
    ['merchant_key', 'Merchant key', false],
    ['webhook_secret', 'Webhook secret', true],
  ].map(([field, label, secret], i) => ({ field: field as string, label: label as string, secret: secret as boolean, masked: masked[i] ?? null }));

const AGENCES = [
  { id: 11, name: 'Dakar Immo', city: 'Dakar' },
  { id: 12, name: 'Thiès Properties', city: 'Thiès' },
  { id: 13, name: 'Saint-Louis Habitat', city: null },
  { id: 14, name: 'Keur Immo Mbour', city: 'Mbour' },
];

function integration(id: number, agence: number, provider: 'wave' | 'orange_money', extra: Partial<AdminIntegration> = {}): AdminIntegration {
  return {
    id,
    provider,
    label: provider === 'wave' ? 'Wave' : 'Orange Money',
    category: 'payments',
    critical: true,
    agency_id: agence,
    agency: AGENCES.find((a) => a.id === agence) ?? null,
    environment: 'production',
    is_active: true,
    status: 'healthy',
    last_used_at: '2026-12-02T10:00:00+00:00',
    last_health_check_at: '2026-12-03T08:00:00+00:00',
    metadata: {},
    masked_credentials: provider === 'orange_money' ? om(['••••0042', '••••7Q2F', '••••', null]) : [{ field: 'api_key', label: 'API key', secret: true, masked: '••••1234' }],
    ...extra,
  };
}

const TOUTES: AdminIntegration[] = [
  integration(2, 11, 'orange_money', { status: 'failed' }),
  integration(1, 11, 'wave'),
  integration(3, 12, 'wave'),
  integration(4, 12, 'orange_money'),
  integration(5, 13, 'wave'),
  integration(6, 13, 'orange_money'),
  // Un état posé sans contrôle daté se lit encore « Jamais testée ».
  integration(7, 14, 'wave', { environment: 'sandbox', status: 'healthy', last_health_check_at: null, last_used_at: null }),
  integration(8, 14, 'orange_money', { environment: null, status: 'unknown', last_health_check_at: null }),
];

const api = doublerLApi();
let failing = 1;
api.sur('GET', '/api/admin/integrations', ({ requete }) => {
  const agence = requete.get('filter[agency_id]');
  const data = agence ? TOUTES.filter((i) => String(i.agency_id) === agence) : TOUTES;
  return { data, meta: { total: data.length, failing } };
});
api.sur('GET', '/api/admin/health', { data: { mail: { status: 'degraded' }, sms: { status: 'ok' }, whatsapp: { status: 'ok' }, ai_providers: { status: 'ok' }, generated_at: '2026-12-03T08:00:00Z' } });
api.sur('GET', /^\/api\/admin\/agencies\/12$/, { data: { id: 12, name: 'Thiès Properties' } });
api.sur('GET', /^\/api\/admin\/integrations\/\d+\/webhooks$/, {
  data: [
    { id: 91, status: 'rejected', direction: 'incoming', event_type: 'failed', payload: { transaction: 'tx-1' }, processed_at: null, created_at: '2026-12-03T13:50:00+00:00' },
    { id: 90, status: 'processed', direction: 'incoming', event_type: 'paid', payload: {}, processed_at: null, created_at: '2026-11-20T10:12:00+00:00' },
    { id: 89, status: 'inconnu', direction: 'incoming', event_type: 'checkout.weird', payload: {}, processed_at: null, created_at: '2026-11-19T10:12:00+00:00' },
  ],
  meta: { total: 3, current_page: 1, last_page: 1, per_page: 20 },
});

const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.reports.view'] };

function monter(garde: GardeDoubleFacteurFn = vi.fn().mockResolvedValue(true)) {
  const arbre: ReactNode = (
    <ContexteGardeDoubleFacteur.Provider value={garde}>
      <PageDesIntegrations />
    </ContexteGardeDoubleFacteur.Provider>
  );
  return rendre(arbre, { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPER_ADMIN });
}

const lignes = () => within(screen.getByTestId('table-des-integrations')).getAllByRole('row').slice(1);
const patchs = () => api.appels().filter((a) => a.methode === 'PATCH');

async function ouvrir(nom: string) {
  monter();
  const u = userEvent.setup();
  await u.click(await screen.findByRole('button', { name: nom }));
  return { u, panneau: await screen.findByTestId('panneau-d-integration') };
}

function telephone() {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (requete: string) =>
      ({ matches: requete.includes('48rem'), media: requete, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }) as MediaQueryList,
  );
}

beforeEach(() => {
  failing = 1;
  navigationDeTest.reinitialiser('');
});
afterEach(() => vi.restoreAllMocks());

describe('AC2 — la table par agence, et le filtre dans l’adresse', () => {
  it('8 intégrations de 4 agences : 8 lignes, chacune nomme son agence', async () => {
    monter();
    await screen.findByTestId('table-des-integrations');
    expect(lignes()).toHaveLength(8);
    for (const [i, ligne] of lignes().entries()) expect(ligne).toHaveTextContent(TOUTES[i].agency!.name);
    expect(lignes()[0]).toHaveTextContent('Dakar');
    expect(screen.getByRole('columnheader', { name: 'Dernière utilisation' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Catégorie' })).toBeNull();
    expect(lignes()[7]).toHaveTextContent('Non renseigné');
    expect(lignes()[6]).toHaveTextContent('Test');
  });

  it('?agence=12 à l’arrivée : 2 lignes, la requête filtrée, et le filtre affiché', async () => {
    navigationDeTest.reinitialiser('agence=12');
    monter();
    await waitFor(() => expect(lignes()).toHaveLength(2));
    expect(api.appels('/api/admin/integrations').some((a) => a.requete.get('filter[agency_id]') === '12')).toBe(true);
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Agence' })).toHaveValue('Thiès Properties'));
  });
});

describe('AC3, AC6 — « Jamais testée », le signe ⚠', () => {
  it('sans contrôle : « Jamais testée », jamais « État inconnu » ; ⚠ sur l’onglet et « ⚠ 1 en échec »', async () => {
    monter();
    await screen.findByTestId('table-des-integrations');
    expect(lignes()[6]).toHaveTextContent('Jamais testée');
    expect(screen.queryByText(/État inconnu/)).toBeNull();
    expect(screen.getByTestId('en-tete-des-integrations')).toHaveTextContent('Comptes de paiement des agences · 8 · ⚠ 1 en échec');
    expect(screen.getByTestId('signe-des-integrations')).toBeInTheDocument();
  });

  it('meta.failing à 0 : ni signe ni « en échec »', async () => {
    failing = 0;
    const sain = TOUTES[0];
    TOUTES[0] = { ...sain, status: 'healthy' };
    try {
      monter();
      await screen.findByTestId('table-des-integrations');
      expect(screen.queryByTestId('signe-des-integrations')).toBeNull();
      expect(screen.getByTestId('en-tete-des-integrations')).not.toHaveTextContent('en échec');
    } finally {
      TOUTES[0] = sain;
    }
  });

  it('la ligne des fournisseurs de la plateforme lit Santé et y mène', async () => {
    monter();
    const ligne = await screen.findByTestId('fournisseurs-de-la-plateforme');
    expect(ligne).toHaveTextContent('E-mail ⚠');
    expect(ligne).toHaveTextContent('SMS ✓');
    expect(within(ligne).getByRole('link', { name: /Voir Santé/ })).toHaveAttribute('href', '/super-admin/system/health');
  });
});

describe('AC4 — le panneau, et le récapitulatif avant tout PATCH', () => {
  it('les identifiants sous les noms du formulaire ; les notifications reçues dans le panneau, statut traduit', async () => {
    const { u, panneau } = await ouvrir('Ouvrir Orange Money · Dakar Immo');
    const noms = within(screen.getByTestId('identifiants-masques')).getAllByRole('term').map((n) => n.textContent);
    expect(noms).toEqual(['Client ID', 'Client secret', 'Merchant key', 'Webhook secret']);
    expect(screen.getByTestId('identifiants-masques')).toHaveTextContent('Non renseigné');

    const notifications = await within(panneau).findByTestId('notifications-recues');
    await within(notifications).findByText('Paiement refusé');
    expect(notifications).toHaveTextContent('Rejetée');
    expect(notifications).toHaveTextContent('Paiement confirmé');
    expect(notifications).toHaveTextContent('Traitée');
    // TCK-1270 — un statut inconnu reste brut ; un événement inconnu se dit « Notification ».
    expect(notifications).toHaveTextContent('inconnu');
    expect(notifications).not.toHaveTextContent('checkout.weird');
    expect(notifications).toHaveTextContent('Journal conservé 90 jours');
    expect(within(panneau).getByRole('link', { name: /Voir l’agence Dakar Immo/ })).toHaveAttribute('href', '/super-admin/agencies/11');

    await u.click(screen.getByRole('button', { name: 'Remplacer des identifiants…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    const noms2 = ['Client ID', 'Client secret', 'Merchant key', 'Webhook secret'];
    for (const nom of noms2) expect(within(recap).getByLabelText(nom)).toHaveValue('');
    expect(within(recap).getByRole('button', { name: 'Remplacer' })).toBeDisabled();

    await u.type(within(recap).getByLabelText('Client secret'), 'nouveau-secret-tres-long-XYZ9');
    const effet = within(recap).getByTestId('effet-du-remplacement');
    expect(effet).toHaveTextContent('Remplacer l’identifiant « Client secret » du compte Orange Money de Dakar Immo (production).');
    expect(effet).toHaveTextContent('Les paiements en cours utiliseront le nouvel identifiant dès l’enregistrement.');
    // La saisie n'est jamais redite : ni dans l'effet, ni ailleurs dans le dialogue que son champ.
    expect(effet).not.toHaveTextContent('nouveau-secret');
    expect(recap).not.toHaveTextContent('nouveau-secret');
    expect(patchs()).toHaveLength(0);

    api.sur('PATCH', '/api/admin/integrations/2', { data: TOUTES[0] });
    await u.click(within(recap).getByRole('button', { name: 'Remplacer' }));
    await waitFor(() => expect(patchs()).toHaveLength(1));
    // Seuls les champs remplis partent.
    expect(patchs()[0].corps).toEqual({ credentials: { client_secret: 'nouveau-secret-tres-long-XYZ9' } });
    await waitFor(() => expect(screen.queryByTestId('recapitulatif-du-geste')).toBeNull());
    expect(document.body.innerHTML).not.toContain('nouveau-secret');
  });

  it('environnement non renseigné : le récapitulatif le dit', async () => {
    const { u } = await ouvrir('Ouvrir Orange Money · Keur Immo Mbour');
    await u.click(screen.getByRole('button', { name: 'Remplacer des identifiants…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    await u.type(within(recap).getByLabelText('Client ID'), 'abc');
    expect(within(recap).getByTestId('effet-du-remplacement')).toHaveTextContent('du compte Orange Money de Keur Immo Mbour (environnement non renseigné)');
  });

  it('TCK-1203 — un refus de step-up ouvre la garde, puis le remplacement est rejoué', async () => {
    let essais = 0;
    api.sur('PATCH', '/api/admin/integrations/1', () => {
      essais += 1;
      if (essais === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
      return { data: TOUTES[1] };
    });
    const garde = vi.fn().mockResolvedValue(true);
    const u = userEvent.setup();
    monter(garde);
    await u.click(await screen.findByRole('button', { name: 'Ouvrir Wave · Dakar Immo' }));
    await u.click(await screen.findByRole('button', { name: 'Remplacer des identifiants…' }));
    const recap = await screen.findByTestId('recapitulatif-du-geste');
    await u.type(within(recap).getByLabelText('API key'), 'wave-new-secret');
    await u.click(within(recap).getByRole('button', { name: 'Remplacer' }));
    await waitFor(() => expect(patchs()).toHaveLength(2));
    expect(garde).toHaveBeenCalledWith('two_factor_step_up_required');
  });
});

describe('TCK-3450 — un fournisseur retiré du registre', () => {
  it('se dit « Fournisseur retiré » ; le panneau se lit, sans test ni remplacement', async () => {
    TOUTES.push(integration(9, 12, 'wave', { provider: 'sms', label: 'Sms', category: 'other', status: 'provider_retired' }));
    try {
      const { panneau } = await ouvrir('Ouvrir Sms · Thiès Properties');
      expect(screen.getByTestId('integration-9')).toHaveTextContent('Fournisseur retiré');
      expect(screen.getByTestId('integration-9')).not.toHaveTextContent('Sain');
      expect(within(panneau).getByTestId('identifiants-masques')).toHaveTextContent('••••1234');
      expect(screen.queryByRole('button', { name: 'Tester la connexion' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Remplacer des identifiants…' })).toBeNull();
    } finally {
      TOUTES.splice(8, 1);
    }
  });

  it('au téléphone, la feuille ne renvoie pas au bureau pour deux gestes qui n’existent plus', async () => {
    telephone();
    TOUTES.push(integration(9, 12, 'wave', { provider: 'sms', label: 'Sms', category: 'other', status: 'provider_retired' }));
    try {
      monter();
      const u = userEvent.setup();
      await u.click(await screen.findByRole('button', { name: /Fournisseur retiré/ }));
      expect(await screen.findByTestId('panneau-d-integration')).toBeInTheDocument();
      expect(screen.queryByText(/se font depuis le bureau/)).toBeNull();
    } finally {
      TOUTES.splice(8, 1);
    }
  });
});

describe('AC5 — « Tester la connexion »', () => {
  it('P368.02 — le résultat du test d’une intégration ne reste pas sous la suivante', async () => {
    api.sur('POST', /^\/api\/admin\/integrations\/2\/test$/, { data: { success: true, latency_ms: 120, error: null } });
    const { u } = await ouvrir('Ouvrir Orange Money · Dakar Immo');
    await u.click(screen.getByRole('button', { name: 'Tester la connexion' }));
    expect(await screen.findByTestId('resultat-du-test')).toBeInTheDocument();

    // Dès `xl`, le panneau n'est pas modal : une autre ligne se touche sans le fermer.
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir Wave · Dakar Immo', hidden: true }));

    expect(await screen.findByRole('link', { name: /Voir l’agence Dakar Immo/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Merchant key')).toBeNull());
    expect(screen.queryByTestId('resultat-du-test')).toBeNull();
  });

  async function tester(reponse: { success: boolean; latency_ms: number; error: string | null }) {
    api.sur('POST', /^\/api\/admin\/integrations\/2\/test$/, { data: reponse });
    const { u } = await ouvrir('Ouvrir Orange Money · Dakar Immo');
    await u.click(screen.getByRole('button', { name: 'Tester la connexion' }));
    return screen.findByTestId('resultat-du-test');
  }

  it('en échec : le motif traduit, jamais la chaîne du fournisseur', async () => {
    const resultat = await tester({ success: false, latency_ms: 80, error: SECRET_DU_FOURNISSEUR });
    expect(resultat).toHaveTextContent('Échec : la connexion n’a pas abouti.');
    expect(document.body).not.toHaveTextContent('invalid_client');
  });

  it('un code connu se traduit ; un succès dit la latence', async () => {
    expect(await tester({ success: false, latency_ms: 3, error: 'missing_required_credentials' })).toHaveTextContent('un identifiant obligatoire n’est pas renseigné');
  });

  it('succès : « Connexion établie en 123 ms »', async () => {
    expect(await tester({ success: true, latency_ms: 123, error: null })).toHaveTextContent('Connexion établie en 123 ms');
  });

  it('TCK-1203 — garde abandonnée : pas de rejeu', async () => {
    let essais = 0;
    api.sur('POST', /^\/api\/admin\/integrations\/2\/test$/, () => {
      essais += 1;
      throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
    });
    const garde = vi.fn().mockResolvedValue(false);
    const u = userEvent.setup();
    monter(garde);
    await u.click(await screen.findByRole('button', { name: 'Ouvrir Orange Money · Dakar Immo' }));
    await u.click(await screen.findByRole('button', { name: 'Tester la connexion' }));
    await waitFor(() => expect(garde).toHaveBeenCalledTimes(1));
    await api.auRepos();
    expect(essais).toBe(1);
  });
});

describe('non-fuite — aucune valeur d’identifiant dans le DOM', () => {
  it('le panneau rend la valeur masquée de l’API telle quelle, rien de plus', async () => {
    await ouvrir('Ouvrir Orange Money · Dakar Immo');
    const identifiants = screen.getByTestId('identifiants-masques');
    expect(within(identifiants).getAllByRole('definition').map((d) => d.textContent)).toEqual(['••••0042', '••••7Q2F', '••••', 'Non renseigné']);
  });

  it('une intégration de la plateforme se dit « de la plateforme » ; une agence absente, par son numéro', async () => {
    TOUTES.push(integration(9, 0, 'wave', { agency_id: null, agency: null }), integration(10, 15, 'wave', { agency: null }));
    try {
      monter();
      expect(await screen.findByRole('button', { name: 'Ouvrir Wave · Agence n° 15' })).toBeInTheDocument();
      const u = userEvent.setup();
      await u.click(screen.getByRole('button', { name: 'Ouvrir Wave · Plateforme' }));
      await u.click(screen.getByRole('button', { name: 'Remplacer des identifiants…' }));
      const recap = await screen.findByTestId('recapitulatif-du-geste');
      await u.type(within(recap).getByLabelText('API key'), 'x');
      expect(within(recap).getByTestId('effet-du-remplacement')).toHaveTextContent('du compte Wave de la plateforme (production)');
    } finally {
      TOUTES.splice(8, 2);
    }
  });
});

describe('téléphone, AC7 — lecture seule ; viewer : « Réservé », zéro lecture', () => {
  it('à 390 : agence, fournisseur, état ; la feuille ne propose ni test ni remplacement', async () => {
    telephone();
    monter();
    const liste = await screen.findByTestId('integrations-telephone');
    expect(liste).toHaveTextContent('8 comptes de paiement');
    expect(liste).toHaveTextContent('Dakar Immo');
    const u = userEvent.setup();
    await u.click(within(liste).getAllByRole('button')[0]);
    await screen.findByTestId('panneau-d-integration');
    expect(screen.queryByRole('button', { name: 'Tester la connexion' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remplacer des identifiants…' })).toBeNull();
  });

  it('viewer par l’URL : « Réservé », zéro appel à admin/integrations', async () => {
    api.sur('GET', '/api/admin/me/abilities', { data: VIEWER });
    rendre(await PageServeur(), { compte: { utilisateur: { id: 178, roles: [] } }, gestes: VIEWER });
    expect(screen.getByTestId('page-reservee')).toHaveTextContent('Votre niveau : Lecture');
    await api.auRepos();
    expect(api.appels('/api/admin/integrations')).toEqual([]);
  });

  it('titre de l’onglet', async () => {
    expect((await generateMetadata()).title).toBe('Intégrations · Console Takussan');
  });
});
