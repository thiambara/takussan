import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { withIntl } from '@/test/intl';
import { attendAucuneCleBrute } from '@/test/cles-brutes';
import { IntegrationsManager } from '../IntegrationsManager';

const createMock = vi.fn();
const updateMock = vi.fn();
const testMock = vi.fn();
const deleteMock = vi.fn();
const fetchEndpointMock = vi.fn();

vi.mock('@/app/actions/admin-settings', () => ({
  createIntegrationAction: (...args: unknown[]) => createMock(...args),
  updateIntegrationAction: (...args: unknown[]) => updateMock(...args),
  testIntegrationAction: (...args: unknown[]) => testMock(...args),
  deleteIntegrationAction: (...args: unknown[]) => deleteMock(...args),
  fetchIntegrationWebhookEndpointAction: (...args: unknown[]) => fetchEndpointMock(...args),
  rotateIntegrationWebhookEndpointAction: vi.fn(),
}));

const initial = [
  {
    id: 42,
    provider: 'wave',
    agency_id: 1,
    is_active: true,
    last_used_at: null,
    metadata: null,
    created_at: null,
    updated_at: null,
  },
];

beforeEach(() => {
  createMock.mockReset();
  updateMock.mockReset();
  testMock.mockReset();
  deleteMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function renderWithIntl(ui: React.ReactElement) {
  return render(withIntl(ui));
}

describe('<IntegrationsManager />', () => {
  it('renders the integration card with provider + status', () => {
    renderWithIntl(<IntegrationsManager initialIntegrations={initial} />);
    // TCK-293 — la consigne Wave de l'adresse de notification nomme aussi le fournisseur.
    expect(screen.getByRole('heading', { name: /wave/i })).toBeInTheDocument();
    expect(screen.getByText(/Active/)).toBeInTheDocument();
  });

  it('ne répète pas l’introduction : l’en-tête de la page la porte déjà', () => {
    renderWithIntl(<IntegrationsManager initialIntegrations={initial} />);
    expect(screen.queryByText(/jamais ré-affichés/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ajouter/i })).toBeInTheDocument();
  });

  it('TCK-293 — la carte de paiement porte son adresse de notification, pas celle d’un SMS', () => {
    const sms = { ...initial[0], id: 43, provider: 'sms_orange' };
    renderWithIntl(
      <IntegrationsManager
        initialIntegrations={[...initial, sms]}
        initialWebhookUrls={{ 42: 'https://api.takussan.test/api/webhooks/payments/wave/t' }}
      />,
    );
    expect(screen.getByLabelText('Adresse de notification Wave')).toHaveValue(
      'https://api.takussan.test/api/webhooks/payments/wave/t',
    );
    expect(screen.getAllByText('Adresse de notification')).toHaveLength(1);
  });

  it('TCK-606 (m-1) — Lemon Squeezy d’agence : l’adresse à coller dans la boutique, avec sa consigne', () => {
    const ls = { ...initial[0], id: 44, provider: 'lemon_squeezy' };
    renderWithIntl(
      <IntegrationsManager
        initialIntegrations={[ls]}
        initialWebhookUrls={{ 44: 'https://api.takussan.test/api/webhooks/payments/lemon_squeezy/t' }}
      />,
    );

    expect(screen.getByLabelText('Adresse de notification Lemon Squeezy')).toHaveValue(
      'https://api.takussan.test/api/webhooks/payments/lemon_squeezy/t',
    );
    expect(screen.getByText(/boutique Lemon Squeezy/)).toBeInTheDocument();
    expect(
      screen.queryByText("La confirmation automatique des paiements n'est pas encore prise en charge pour ce fournisseur."),
    ).not.toBeInTheDocument();
    attendAucuneCleBrute();
  });

  it('runs the test action and shows a success message', async () => {
    testMock.mockResolvedValue({
      ok: true,
      data: { ok: true, message: 'Connexion vérifiée.' },
    });
    const user = userEvent.setup();
    renderWithIntl(<IntegrationsManager initialIntegrations={initial} />);

    await user.click(screen.getByRole('button', { name: /Tester la connexion/ }));
    expect(testMock).toHaveBeenCalledWith(42, null);
    expect(await screen.findByText('Connexion vérifiée.')).toBeInTheDocument();
  });

  it('TCK-3450 — fournisseur retiré : l’état se dit, ni test ni configuration ; couper et supprimer restent', async () => {
    const sms = { ...initial[0], id: 45, provider: 'sms', health_status: 'provider_retired' };
    updateMock.mockResolvedValue({ ok: true, data: { ...sms, is_active: false } });
    const user = userEvent.setup();
    renderWithIntl(<IntegrationsManager initialIntegrations={[sms]} />);

    expect(screen.getByText('Fournisseur retiré')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tester la connexion/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Configurer' })).toBeNull();
    expect(screen.getByRole('button', { name: /^Supprimer/ })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Désactiver' }));
    expect(updateMock).toHaveBeenCalledWith(45, { is_active: false }, null);
    expect(await screen.findByRole('button', { name: 'Activer' })).toBeInTheDocument();
  });

  it('surfaces the backend failure message when the test fails', async () => {
    testMock.mockResolvedValue({
      ok: true,
      data: { ok: false, message: 'Clé API invalide.' },
    });
    const user = userEvent.setup();
    renderWithIntl(<IntegrationsManager initialIntegrations={initial} />);

    await user.click(screen.getByRole('button', { name: /Tester la connexion/ }));
    expect(await screen.findByText('Clé API invalide.')).toBeInTheDocument();
  });

  it('masks the secret input until the reveal toggle is pressed', async () => {
    const user = userEvent.setup();
    renderWithIntl(<IntegrationsManager initialIntegrations={[]} />);

    await user.click(screen.getByRole('button', { name: /Ajouter une intégration/ }));
    const secret = await screen.findByLabelText('Secret');
    expect(secret).toHaveAttribute('type', 'password');

    // "Afficher" toggle flips the input to text.
    await user.click(screen.getAllByRole('button', { name: 'Afficher' })[1]);
    expect(secret).toHaveAttribute('type', 'text');
  });

  it('renders Orange SMS specific fields when provider = sms_orange (TCK-102)', async () => {
    const user = userEvent.setup();
    renderWithIntl(<IntegrationsManager initialIntegrations={[]} />);

    await user.click(screen.getByRole('button', { name: /Ajouter une intégration/ }));
    const providerInput = await screen.findByLabelText(/Fournisseur/);
    await user.clear(providerInput);
    await user.type(providerInput, 'sms_orange');

    expect(screen.getByLabelText('Identifiant client')).toBeInTheDocument();
    expect(screen.getByLabelText('Secret client')).toBeInTheDocument();
    expect(screen.getByLabelText(/Numéro d'expéditeur/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Nom d'expéditeur/)).toBeInTheDocument();
    // ARTP banner present.
    expect(screen.getByText(/Conformité ARTP/i)).toBeInTheDocument();
    // Generic "Clé API" / "Secret" fields are hidden.
    expect(screen.queryByLabelText('Clé API')).not.toBeInTheDocument();
  });

  it('renders LAfricaMobile specific fields when provider = sms_lafricamobile (TCK-102)', async () => {
    const user = userEvent.setup();
    renderWithIntl(<IntegrationsManager initialIntegrations={[]} />);

    await user.click(screen.getByRole('button', { name: /Ajouter une intégration/ }));
    const providerInput = await screen.findByLabelText(/Fournisseur/);
    await user.clear(providerInput);
    await user.type(providerInput, 'sms_lafricamobile');

    expect(screen.getByLabelText('Identifiant de compte')).toBeInTheDocument();
    expect(screen.getByLabelText('Mot de passe')).toBeInTheDocument();
    expect(screen.getByLabelText(/Nom d'expéditeur/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Adresse du serveur LAfricaMobile/)).toBeInTheDocument();
  });

  it('submits Orange credentials in the right shape (TCK-102)', async () => {
    createMock.mockResolvedValue({ ok: true, data: { id: 99, provider: 'sms_orange' } });
    const user = userEvent.setup();
    renderWithIntl(<IntegrationsManager initialIntegrations={[]} />);

    await user.click(screen.getByRole('button', { name: /Ajouter une intégration/ }));
    const providerInput = await screen.findByLabelText(/Fournisseur/);
    await user.clear(providerInput);
    await user.type(providerInput, 'sms_orange');
    await user.type(screen.getByLabelText('Identifiant client'), 'cid-123');
    await user.type(screen.getByLabelText('Secret client'), 'csec-456');
    await user.type(screen.getByLabelText(/Numéro d'expéditeur/), 'tel:+221771234567');
    await user.type(screen.getByLabelText(/Nom d'expéditeur/), 'TAKUSSAN');
    await user.click(screen.getByRole('button', { name: /Ajouter$/ }));

    expect(createMock).toHaveBeenCalledTimes(1);
    const payload = createMock.mock.calls[0][0];
    expect(payload).toMatchObject({
      provider: 'sms_orange',
      is_active: true,
      credentials: { client_id: 'cid-123', client_secret: 'csec-456' },
      metadata: { sender_address: 'tel:+221771234567', sender_name: 'TAKUSSAN' },
    });
    // Generic credentials must not leak.
    expect(payload.credentials).not.toHaveProperty('api_key');
  });
  /**
   * ══════════════════════════════════════════════════════════════════════════════════════════════
   * TCK-292 (lot L) — les messages d'`integrationFormSchema` partaient en CLÉ BRUTE
   * ══════════════════════════════════════════════════════════════════════════════════════════════
   *
   * Les sept tests ci-dessus n'auraient jamais pu le voir : tous passent par le chemin VALIDE.
   * Aucun ne regardait ce que ce dialogue affiche quand il refuse — et c'est très exactement
   * pourquoi neuf messages ont pu casser sans qu'un seul test ne rougisse.
   *
   * Les libellés attendus sont ceux d'AVANT la conversion, au caractère près (les `≤`, les espaces
   * avant `:`, les guillemets droits de `keyPattern`) — relevés par
   * `git show HEAD:takussan-web/src/lib/schemas/setting.ts`.
   */
  it('rend les libellés FRANÇAIS de validation générique, jamais la clé', async () => {
    const user = userEvent.setup();
    renderWithIntl(<IntegrationsManager initialIntegrations={[]} />);

    await user.click(screen.getByRole('button', { name: /Ajouter une intégration/ }));
    const fournisseur = await screen.findByLabelText(/Fournisseur/);

    // `fireEvent.change` pour les champs longs : `user.type` coûte ~4,5 ms par caractère.
    fireEvent.change(screen.getByLabelText(/URL de webhook/), { target: { value: 'pas-une-url' } });
    fireEvent.change(screen.getByLabelText(/Notes/), { target: { value: 'n'.repeat(501) } });
    // `provider` reste VIDE → `providerRequired`. Le formulaire porte `noValidate`.
    await user.click(screen.getByRole('button', { name: /Ajouter$/ }));

    expect(await screen.findByText('Le fournisseur est requis.')).toBeInTheDocument();
    expect(screen.getByText('URL invalide. Exemple : https://exemple.sn/webhook')).toBeInTheDocument();
    expect(screen.getByText('Note trop longue.')).toBeInTheDocument();
    attendAucuneCleBrute();
    expect(createMock).not.toHaveBeenCalled();

    // `providerTooLong` : le `min` court-circuite le `max` sur le même champ, d'où un 2e passage.
    fireEvent.change(fournisseur, { target: { value: 'p'.repeat(81) } });
    await user.click(screen.getByRole('button', { name: /Ajouter$/ }));
    expect(await screen.findByText('Le nom du fournisseur est trop long.')).toBeInTheDocument();
    attendAucuneCleBrute();
    expect(createMock).not.toHaveBeenCalled();
  });

  it('rend les libellés FRANÇAIS de validation SMS Orange, jamais la clé', async () => {
    const user = userEvent.setup();
    renderWithIntl(<IntegrationsManager initialIntegrations={[]} />);

    await user.click(screen.getByRole('button', { name: /Ajouter une intégration/ }));
    const fournisseur = await screen.findByLabelText(/Fournisseur/);
    fireEvent.change(fournisseur, { target: { value: 'sms_orange' } });

    fireEvent.change(screen.getByLabelText(/Numéro d'expéditeur/), { target: { value: 'pas-un-tel' } });
    fireEvent.change(screen.getByLabelText(/Nom d'expéditeur/), { target: { value: 'nom-trop-long-et-non-alphanum' } });
    await user.click(screen.getByRole('button', { name: /Ajouter$/ }));

    expect(await screen.findByText('Format attendu : tel:+221XXXXXXXXX (numéro Orange SN).')).toBeInTheDocument();
    expect(screen.getByText("Nom d'expéditeur : 11 caractères au plus, lettres et chiffres (nom validé par Orange).")).toBeInTheDocument();
    attendAucuneCleBrute();
    expect(createMock).not.toHaveBeenCalled();
  });

  it('rend les libellés FRANÇAIS de validation LAfricaMobile, jamais la clé', async () => {
    const user = userEvent.setup();
    renderWithIntl(<IntegrationsManager initialIntegrations={[]} />);

    await user.click(screen.getByRole('button', { name: /Ajouter une intégration/ }));
    const fournisseur = await screen.findByLabelText(/Fournisseur/);
    fireEvent.change(fournisseur, { target: { value: 'sms_lafricamobile' } });

    fireEvent.change(screen.getByLabelText(/Adresse du serveur LAfricaMobile/), { target: { value: 'pas-une-url' } });
    // Un sender ID QUI COMMENCE PAR UN CHIFFRE : c'est le seul message posé par `superRefine`,
    // donc le seul dont le chemin de traduction passe par `ctx.addIssue` et non par un `refine`.
    fireEvent.change(screen.getByLabelText(/Nom d'expéditeur/), { target: { value: '9ABC' } });
    await user.click(screen.getByRole('button', { name: /Ajouter$/ }));

    expect(await screen.findByText('Adresse de serveur invalide. Exemple : https://lampush-tls.lafricamobile.com')).toBeInTheDocument();
    expect(
      screen.getByText("LAfricaMobile : le nom d'expéditeur ne doit pas commencer par un chiffre."),
    ).toBeInTheDocument();
    attendAucuneCleBrute();
    expect(createMock).not.toHaveBeenCalled();
  });

  it('rend le libellé FRANÇAIS de `sms_sender_id` non alphanumérique (Mtarget)', async () => {
    const user = userEvent.setup();
    renderWithIntl(<IntegrationsManager initialIntegrations={[]} />);

    await user.click(screen.getByRole('button', { name: /Ajouter une intégration/ }));
    const fournisseur = await screen.findByLabelText(/Fournisseur/);
    fireEvent.change(fournisseur, { target: { value: 'sms_mtarget' } });
    fireEvent.change(screen.getByLabelText(/Nom d'expéditeur/), { target: { value: 'id-avec-tirets' } });
    await user.click(screen.getByRole('button', { name: /Ajouter$/ }));

    expect(await screen.findByText("Nom d'expéditeur : 11 caractères au plus, lettres et chiffres.")).toBeInTheDocument();
    attendAucuneCleBrute();
    expect(createMock).not.toHaveBeenCalled();
  });

  describe('TCK-602 — fournisseur de paiement : les champs du schéma serveur', () => {
    const SCHEMAS = [
      {
        key: 'orange_money',
        label: 'Orange Money',
        fields: [
          { name: 'client_id', type: 'text', secret: false, required: true },
          { name: 'client_secret', type: 'password', secret: true, required: true },
          { name: 'merchant_key', type: 'text', secret: false, required: true },
          { name: 'webhook_secret', type: 'password', secret: true, required: true },
        ],
      },
    ];

    it('présente les champs du schéma, envoie ces clés, et affiche l’erreur credentials.<clé> sous son champ', async () => {
      createMock.mockResolvedValue({
        ok: false,
        message: 'invalide',
        errors: { 'credentials.merchant_key': ['Le champ merchant_key est obligatoire.'] },
      });
      const user = userEvent.setup();
      renderWithIntl(<IntegrationsManager initialIntegrations={[]} paymentProviders={SCHEMAS} />);
      await user.click(screen.getByRole('button', { name: /Ajouter une intégration/ }));
      fireEvent.change(screen.getByLabelText(/Fournisseur/), { target: { value: 'orange_money' } });

      expect(screen.getByTestId('payment-provider-fields')).toBeInTheDocument();
      expect(screen.queryByLabelText(/Clé API/)).toBeNull();
      await user.type(screen.getByLabelText('Identifiant client'), 'cid');
      await user.type(screen.getByLabelText('Secret client'), 'csec');
      await user.type(screen.getByLabelText('Secret de webhook'), 'ws');
      await user.click(screen.getByRole('button', { name: /Ajouter$/ }));

      expect(createMock).toHaveBeenCalledTimes(1);
      expect(createMock.mock.calls[0][0].credentials).toEqual({ client_id: 'cid', client_secret: 'csec', webhook_secret: 'ws' });
      expect(await screen.findByText('Le champ merchant_key est obligatoire.')).toBeInTheDocument();
    });

    it('sans schéma (lecture échouée), retombe sur les champs génériques', async () => {
      const user = userEvent.setup();
      renderWithIntl(<IntegrationsManager initialIntegrations={[]} />);
      await user.click(screen.getByRole('button', { name: /Ajouter une intégration/ }));
      fireEvent.change(screen.getByLabelText(/Fournisseur/), { target: { value: 'orange_money' } });

      expect(screen.queryByTestId('payment-provider-fields')).toBeNull();
    });
  });
});
