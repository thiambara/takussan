import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enMessages from '@/messages/en.json';
import frMessages from '@/messages/fr.json';
import { AccountDeletionSection } from '../AccountDeletionSection';

const getAccountDeletionRequestActionMock = vi.fn();
const cancelAccountDeletionActionMock = vi.fn();
const requestAccountDeletionActionMock = vi.fn();
const sendAccountDeletionStepUpCodeActionMock = vi.fn();
const getAgencesQuiFermentActionMock = vi.fn();
const getSommesDuesAuCompteActionMock = vi.fn();
const getVoieDuCodeDeSuppressionActionMock = vi.fn();
const refreshMock = vi.fn();

vi.mock('@/app/actions/account-deletion', () => ({
  getAccountDeletionRequestAction: () => getAccountDeletionRequestActionMock(),
  cancelAccountDeletionAction: () => cancelAccountDeletionActionMock(),
  requestAccountDeletionAction: (...args: unknown[]) => requestAccountDeletionActionMock(...args),
  sendAccountDeletionStepUpCodeAction: () => sendAccountDeletionStepUpCodeActionMock(),
  getAgencesQuiFermentAction: () => getAgencesQuiFermentActionMock(),
  getSommesDuesAuCompteAction: () => getSommesDuesAuCompteActionMock(),
  getVoieDuCodeDeSuppressionAction: () => getVoieDuCodeDeSuppressionActionMock(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

beforeEach(() => {
  getAgencesQuiFermentActionMock.mockReset();
  getAgencesQuiFermentActionMock.mockResolvedValue({ ok: true, data: [] });
  getSommesDuesAuCompteActionMock.mockReset();
  getSommesDuesAuCompteActionMock.mockResolvedValue({ ok: true, data: [] });
  getVoieDuCodeDeSuppressionActionMock.mockReset();
  getVoieDuCodeDeSuppressionActionMock.mockResolvedValue({ ok: true, data: { channel: 'mail', destination: 'a•••@example.com' } });
});

function renderSection(locale: 'fr' | 'en', hasUsablePassword = true) {
  const messages = locale === 'fr' ? frMessages : enMessages;

  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <AccountDeletionSection twoFactorEnabled={false} hasUsablePassword={hasUsablePassword} />
    </NextIntlClientProvider>,
  );
}

/** Ouvre le dialogue et avance jusqu'à l'étape 2 (le step-up). */
async function openStepTwo(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Supprimer mon compte' }));
  await user.click(screen.getByLabelText('Préoccupations de vie privée'));
  await user.click(screen.getByRole('button', { name: 'Continuer' }));
}

describe('AccountDeletionSection i18n', () => {
  beforeEach(() => {
    getAccountDeletionRequestActionMock.mockResolvedValue({ ok: true, data: null });
    cancelAccountDeletionActionMock.mockResolvedValue({ ok: true, data: null });
    requestAccountDeletionActionMock.mockReset();
    requestAccountDeletionActionMock.mockResolvedValue({
      ok: true,
      data: { id: 1, days_remaining: 30, requested_at: null, scheduled_for: null },
    });
    sendAccountDeletionStepUpCodeActionMock.mockReset();
    sendAccountDeletionStepUpCodeActionMock.mockResolvedValue({ ok: true, data: null });
    refreshMock.mockReset();
  });

  it('renders the account deletion section and dialog in French', async () => {
    const user = userEvent.setup();
    renderSection('fr');

    expect(await screen.findByRole('heading', { name: 'Supprimer mon compte' })).toBeInTheDocument();
    expect(screen.queryByText('Delete my account')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Supprimer mon compte' }));

    expect(screen.getByRole('dialog', { name: 'Supprimer votre compte' })).toBeInTheDocument();
    expect(screen.getAllByText('Pourquoi souhaitez-vous partir ?')).toHaveLength(2);
    expect(screen.queryByText('Why are you leaving?')).not.toBeInTheDocument();
  });

  it.each([
    ['user', 'Suppression programmée', 'Annuler la suppression'],
    ['platform', 'Suppression décidée par Takussan', 'Contester et annuler la suppression'],
  ])('demande en cours, origine %s : le titre et le bouton la disent (TCK-3908)', async (origin, titre, bouton) => {
    getAccountDeletionRequestActionMock.mockResolvedValue({
      ok: true,
      data: { id: 1, days_remaining: 12, requested_at: null, scheduled_for: '2027-01-25T10:00:00+00:00', origin },
    });
    renderSection('fr');

    expect(await screen.findByText(titre)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: bouton })).toBeInTheDocument();
    expect(screen.queryByText(/le 25 janv\. 2027/) !== null).toBe(origin === 'platform');
  });

  it('keeps English labels valid when locale is English', async () => {
    renderSection('en');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Delete my account' })).toBeInTheDocument();
    });
    expect(screen.getByText('Deletion is irreversible after the grace period. Your personal data is anonymized and legal records are retained.')).toBeInTheDocument();
  });
});

/**
 * TCK-272 — l'étape 2 du dialogue a deux visages. Le choix vient du
 * backend via `hasUsablePassword` ; l'utilisateur, lui, ne voit qu'un seul
 * parcours, celui qui marche pour son compte.
 */
describe('AccountDeletionDialog step-up branches (TCK-272)', () => {
  beforeEach(() => {
    getAccountDeletionRequestActionMock.mockResolvedValue({ ok: true, data: null });
    cancelAccountDeletionActionMock.mockResolvedValue({ ok: true, data: null });
    requestAccountDeletionActionMock.mockReset();
    requestAccountDeletionActionMock.mockResolvedValue({
      ok: true,
      data: { id: 1, days_remaining: 30, requested_at: null, scheduled_for: null },
    });
    sendAccountDeletionStepUpCodeActionMock.mockReset();
    sendAccountDeletionStepUpCodeActionMock.mockResolvedValue({ ok: true, data: null });
    refreshMock.mockReset();
  });

  it('asks for the password when the account has a usable one', async () => {
    const user = userEvent.setup();
    renderSection('fr', true);
    await openStepTwo(user);

    expect(screen.getByLabelText('Mot de passe')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: "M'envoyer un code par e-mail" })).not.toBeInTheDocument();
  });

  it('submits the password and never a step-up code', async () => {
    const user = userEvent.setup();
    renderSection('fr', true);
    await openStepTwo(user);

    await user.type(screen.getByLabelText('Mot de passe'), 'correct-horse');
    await user.click(screen.getByRole('button', { name: 'Supprimer définitivement' }));

    await waitFor(() => expect(requestAccountDeletionActionMock).toHaveBeenCalledTimes(1));
    const payload = requestAccountDeletionActionMock.mock.calls[0][0];
    expect(payload.password).toBe('correct-horse');
    expect(payload.step_up_code).toBeUndefined();
  });

  it('offers the e-mail code — and no password field — when the account has none', async () => {
    const user = userEvent.setup();
    renderSection('fr', false);
    await openStepTwo(user);

    expect(screen.queryByLabelText('Mot de passe')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: "M'envoyer un code par e-mail" })).toBeInTheDocument();
    expect(screen.getByLabelText('Code reçu par e-mail (6 chiffres)')).toBeInTheDocument();
  });

  /** P296.04 (TCK-3598) — un compte Facebook sans adresse ni numéro vérifié : l'écran dit quoi faire, et où. */
  it('mène au profil quand aucun canal ne peut recevoir le code', async () => {
    const user = userEvent.setup();
    sendAccountDeletionStepUpCodeActionMock.mockResolvedValue({
      ok: false, status: 422, code: 'account_deletion.no_channel', message: 'texte de l’API',
    });
    renderSection('fr', false);
    await openStepTwo(user);

    await user.click(screen.getByRole('button', { name: "M'envoyer un code par e-mail" }));

    expect(await screen.findByText(/Ajoutez d'abord une adresse ou un numéro/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Compléter mon profil' })).toHaveAttribute('href', '/app/profile/contact');
    expect(screen.queryByText('texte de l’API')).not.toBeInTheDocument();
    expect(screen.queryByText(/Code envoyé/)).not.toBeInTheDocument();
  });

  it("n'offre pas ce chemin sur un autre refus", async () => {
    const user = userEvent.setup();
    sendAccountDeletionStepUpCodeActionMock.mockResolvedValue({ ok: false, status: 429, message: 'Trop de demandes.' });
    renderSection('fr', false);
    await openStepTwo(user);

    await user.click(screen.getByRole('button', { name: "M'envoyer un code par e-mail" }));

    expect(await screen.findByText('Trop de demandes.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Compléter mon profil' })).not.toBeInTheDocument();
  });

  /** P339.01 (TCK-4007) — l'API refuse avant l'envoi et ne donne que les natures : l'écran les nomme, sans annoncer de code. */
  it('dit quelles obligations retiennent la suppression quand le code est refusé', async () => {
    const user = userEvent.setup();
    sendAccountDeletionStepUpCodeActionMock.mockResolvedValue({
      ok: false, code: 'account_deletion.step_up_obligations', message: 'texte de l’API', natures: ['lease', 'payout'],
    });
    renderSection('fr', false);
    await openStepTwo(user);

    await user.click(screen.getByRole('button', { name: "M'envoyer un code par e-mail" }));

    expect(await screen.findByText(/obligations en cours qui empêchent la suppression/)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Un bail', 'Un reversement']);
    expect(screen.queryByText(/Code envoyé/)).not.toBeInTheDocument();
  });

  it('sends the code on demand and confirms it to the user', async () => {
    const user = userEvent.setup();
    renderSection('fr', false);
    await openStepTwo(user);

    await user.click(screen.getByRole('button', { name: "M'envoyer un code par e-mail" }));

    await waitFor(() => expect(sendAccountDeletionStepUpCodeActionMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('status')).toHaveTextContent(
      "Code envoyé à a•••@example.com. Il est valable 5 minutes et ne sert qu'une fois.",
    );
    expect(screen.getByRole('button', { name: 'Renvoyer un code' })).toBeInTheDocument();
  });

  /** P339.07 (TCK-4013) — un compte sans adresse reçoit son code par SMS : rien à l'écran ne parle d'e-mail. */
  it('annonce le SMS et le numéro masqué à un compte sans e-mail, bouton compris', async () => {
    const user = userEvent.setup();
    const voie = { channel: 'sms', destination: '••••••••••02' };
    getVoieDuCodeDeSuppressionActionMock.mockResolvedValue({ ok: true, data: voie });
    sendAccountDeletionStepUpCodeActionMock.mockResolvedValue({ ok: true, data: { codeApercu: null, voie } });
    renderSection('fr', false);
    await openStepTwo(user);

    expect(screen.getByLabelText('Code reçu par SMS (6 chiffres)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: "M'envoyer un code par SMS" }));

    expect(await screen.findByRole('status')).toHaveTextContent('Code envoyé par SMS au ••••••••••02.');
    expect(screen.getByRole('dialog').textContent).not.toMatch(/e-mail/i);
  });

  it('ne nomme aucun canal tant que la lecture échoue, puis suit celui de l’envoi', async () => {
    const user = userEvent.setup();
    getVoieDuCodeDeSuppressionActionMock.mockResolvedValue({ ok: false, message: 'Lecture impossible.' });
    sendAccountDeletionStepUpCodeActionMock.mockResolvedValue({
      ok: true, data: { codeApercu: null, voie: { channel: 'sms', destination: '••••••••••02' } },
    });
    renderSection('fr', false);
    await openStepTwo(user);

    await user.click(screen.getByRole('button', { name: "M'envoyer un code" }));

    expect(await screen.findByRole('status')).toHaveTextContent('Code envoyé par SMS au ••••••••••02.');
    expect(screen.queryByText('Lecture impossible.')).not.toBeInTheDocument();
  });

  it('submits the step-up code and never a password', async () => {
    const user = userEvent.setup();
    renderSection('fr', false);
    await openStepTwo(user);

    await user.type(screen.getByLabelText('Code reçu par e-mail (6 chiffres)'), '123456');
    await user.click(screen.getByRole('button', { name: 'Supprimer définitivement' }));

    await waitFor(() => expect(requestAccountDeletionActionMock).toHaveBeenCalledTimes(1));
    const payload = requestAccountDeletionActionMock.mock.calls[0][0];
    expect(payload.step_up_code).toBe('123456');
    expect(payload.password).toBeUndefined();
  });

  it('keeps the confirm button disabled until a 6-digit code is typed', async () => {
    const user = userEvent.setup();
    renderSection('fr', false);
    await openStepTwo(user);

    const confirm = screen.getByRole('button', { name: 'Supprimer définitivement' });
    expect(confirm).toBeDisabled();

    await user.type(screen.getByLabelText('Code reçu par e-mail (6 chiffres)'), '12345');
    expect(confirm).toBeDisabled();

    await user.type(screen.getByLabelText('Code reçu par e-mail (6 chiffres)'), '6');
    expect(confirm).toBeEnabled();
  });

  it('surfaces the server error instead of blaming a typed password', async () => {
    const user = userEvent.setup();
    requestAccountDeletionActionMock.mockResolvedValue({
      ok: false,
      message: 'Code de confirmation invalide ou expiré.',
    });
    renderSection('fr', false);
    await openStepTwo(user);

    await user.type(screen.getByLabelText('Code reçu par e-mail (6 chiffres)'), '000000');
    await user.click(screen.getByRole('button', { name: 'Supprimer définitivement' }));

    expect(await screen.findByText('Code de confirmation invalide ou expiré.')).toBeInTheDocument();
    expect(screen.queryByText('Mot de passe incorrect.')).not.toBeInTheDocument();
  });
});

/** P318.05 (TCK-3680) — la personne apprend avant de confirmer que son agence fermera avec son compte. */
describe('agences que la suppression fermera (TCK-3680)', () => {
  beforeEach(() => {
    getAccountDeletionRequestActionMock.mockResolvedValue({ ok: true, data: null });
  });

  it('nomme chaque agence et chaque espace, aux deux étapes', async () => {
    const user = userEvent.setup();
    getAgencesQuiFermentActionMock.mockResolvedValue({
      ok: true,
      data: [
        { id: 1, name: 'Teranga Immo', kind: 'standard' },
        { id: 2, name: 'Espace de Awa', kind: 'individual' },
      ],
    });
    renderSection('fr');

    await user.click(await screen.findByRole('button', { name: 'Supprimer mon compte' }));
    expect(await screen.findByText('Votre agence Teranga Immo fermera avec votre compte.')).toBeInTheDocument();
    expect(screen.getByText('Votre espace Espace de Awa fermera avec votre compte.')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Préoccupations de vie privée'));
    await user.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(screen.getByRole('button', { name: 'Supprimer définitivement' })).toBeInTheDocument();
    expect(screen.getByText('Votre agence Teranga Immo fermera avec votre compte.')).toBeInTheDocument();
  });

  it.each([
    ['aucune agence ne fermerait', { ok: true, data: [] }],
    ['la lecture échoue', { ok: false, message: 'Lecture impossible.' }],
  ])('n’affiche rien et laisse le parcours ouvert quand %s', async (_cas, reponse) => {
    const user = userEvent.setup();
    getAgencesQuiFermentActionMock.mockResolvedValue(reponse);
    renderSection('fr');
    await openStepTwo(user);

    expect(getAgencesQuiFermentActionMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/fermera avec votre compte/)).not.toBeInTheDocument();
    expect(screen.queryByText('Lecture impossible.')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Mot de passe')).toBeInTheDocument();
  });
});

/** P352.06 — ce qui reste dû à la personne est annoncé avant qu'elle confirme, sans la retenir. */
describe('sommes dues au titulaire du compte (P352.06)', () => {
  beforeEach(() => {
    getAccountDeletionRequestActionMock.mockResolvedValue({ ok: true, data: null });
  });

  it('nomme chaque somme et son bail, et laisse le parcours ouvert', async () => {
    const user = userEvent.setup();
    getSommesDuesAuCompteActionMock.mockResolvedValue({
      ok: true,
      data: [{ kind: 'duplicate', context: 'lease', reference: 'BAIL-352', amount: 150000, currency: 'XOF' }],
    });
    renderSection('fr');

    await user.click(await screen.findByRole('button', { name: 'Supprimer mon compte' }));
    expect(await screen.findByText(/^150\s000\sF doivent encore vous être remboursés \(bail BAIL-352\)\.$/)).toBeInTheDocument();
    expect(screen.getByText('Supprimer votre compte n’annule pas cette somme, mais vous ne pourrez plus la suivre ici.')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Préoccupations de vie privée'));
    expect(screen.getByRole('button', { name: 'Continuer' })).toBeEnabled();
  });

  it('n’affiche rien quand la lecture échoue', async () => {
    const user = userEvent.setup();
    getSommesDuesAuCompteActionMock.mockResolvedValue({ ok: false, message: 'Lecture impossible.' });
    renderSection('fr');
    await openStepTwo(user);
    expect(getSommesDuesAuCompteActionMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('sommes-dues')).not.toBeInTheDocument();
  });
});
