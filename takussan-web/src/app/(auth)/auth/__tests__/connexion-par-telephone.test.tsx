/**
 * TCK-589 — AC2b : la connexion / l'inscription par téléphone n'apparaissent QUE si l'API les
 * propose (`phone_login`). Drapeau éteint : les deux pages sont celles d'avant.
 * Drapeau allumé : numéro (indicatif hors du champ), code à usage unique, second facteur si le
 * compte en a un, session ouverte, redirection — sans jamais dire si un compte existe.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { withIntl } from '@/test/intl';

const pushMock = vi.fn();
const openSessionMock = vi.fn();
const actif = vi.fn();
const demander = vi.fn();
const verifier = vi.fn();
let searchParams = new URLSearchParams();

vi.mock('@/lib/auth', () => ({
  register: vi.fn(),
  login: vi.fn(),
  isTwoFactorChallenge: () => false,
}));
vi.mock('@/lib/connexion-telephone', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/connexion-telephone')>()),
  connexionParTelephoneActive: () => actif(),
  demanderCodeTelephone: (...a: unknown[]) => demander(...a),
  verifierCodeTelephone: (...a: unknown[]) => verifier(...a),
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ openSession: openSessionMock }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  useSearchParams: () => searchParams,
}));

const { FormulaireDeConnexion: LoginPage } = await import('../login/FormulaireDeConnexion');

beforeEach(() => {
  pushMock.mockReset();
  openSessionMock.mockReset();
  openSessionMock.mockResolvedValue(undefined);
  actif.mockReset();
  demander.mockReset();
  verifier.mockReset();
  searchParams = new URLSearchParams();
});

async function monter(page: React.ReactElement) {
  await act(async () => {
    render(withIntl(page));
  });
}

describe('drapeau éteint (AC2b) : rien ne change', () => {
  // TCK-2604 — `/auth/register` redirige vers la connexion : une seule page à éprouver.
  it('connexion : le formulaire e-mail, aucun champ téléphone, aucun lien vers lui', async () => {
    actif.mockResolvedValue(false);
    await monter(<LoginPage />);
    await waitFor(() => expect(actif).toHaveBeenCalled());

    // TCK-2606 — la voie e-mail est alors la porte : ses deux onglets, sans renvoi vers le numéro.
    expect(await screen.findByLabelText('E-mail')).toBeInTheDocument();
    expect(screen.queryByLabelText('Votre numéro')).toBeNull();
    expect(screen.queryByRole('button', { name: /mon numéro/ })).toBeNull();
  });
});

describe('drapeau allumé (AC2b)', () => {
  it('connexion : le téléphone en tête, l’e-mail en lien secondaire', async () => {
    actif.mockResolvedValue(true);
    await monter(<LoginPage />);

    const champ = await screen.findByLabelText('Votre numéro');
    expect(champ).toBeInTheDocument();
    expect(screen.queryByLabelText('E-mail')).toBeNull();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Avec un e-mail/ }));
    expect(await screen.findByLabelText('E-mail')).toBeInTheDocument();
    // TCK-2606 — « Utiliser plutôt mon numéro » ramène au numéro.
    await user.click(screen.getByRole('button', { name: 'Utiliser plutôt mon numéro' }));
    expect(await screen.findByLabelText('Votre numéro')).toBeInTheDocument();
  });

  it('numéro → code (texte neutre, compte à rebours) → session ouverte → destination', async () => {
    const user = userEvent.setup();
    searchParams = new URLSearchParams({ redirect: '/properties/x' });
    actif.mockResolvedValue(true);
    demander.mockResolvedValue({ attente: 60, codeApercu: null });
    const compte = { id: 3 };
    verifier.mockResolvedValue({ token: 'jeton', expires_at: '2026-11-06T12:00:00Z', user: compte, is_new_account: false });
    await monter(<LoginPage />);

    await user.type(await screen.findByLabelText('Votre numéro'), '771234567');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));

    expect(demander).toHaveBeenCalledWith('+221771234567', 'fr');
    // Aucune fuite : le texte est le même que le numéro porte un compte ou non (TCK-2604, AC5).
    expect(await screen.findByRole('heading', { name: 'Code envoyé au 77 123 45 67' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Renvoyer le code dans 60 s' })).toBeDisabled();
    // TCK-620 — sans `otp_preview` (la production), aucun code n'est affiché.
    expect(screen.queryByTestId('code-de-preproduction')).not.toBeInTheDocument();

    const code = screen.getByLabelText('Code reçu par SMS');
    expect(code).toHaveAttribute('autocomplete', 'one-time-code');
    expect(code).toHaveAttribute('inputmode', 'numeric');
    // TCK-2604 — envoyé au sixième chiffre, sans bouton à toucher.
    await user.type(code, '123456');

    // TCK-624 — compte ancien ou neuf, même porte de sortie : elle rend ensuite la destination.
    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith('/onboarding/intention?redirect=%2Fproperties%2Fx'),
    );
    expect(verifier).toHaveBeenCalledWith({ phone: '+221771234567', code: '123456' }, 'fr');
    expect(openSessionMock).toHaveBeenCalledWith('jeton', compte, '2026-11-06T12:00:00Z');
  });

  it('TCK-620 — hors production, le code rendu par l’API s’affiche et remplit le champ', async () => {
    const user = userEvent.setup();
    actif.mockResolvedValue(true);
    demander.mockResolvedValue({ attente: 60, codeApercu: '482913' });
    verifier.mockResolvedValue({ token: 'jeton', user: { id: 7 }, is_new_account: false });
    await monter(<LoginPage />);

    await user.type(await screen.findByLabelText('Votre numéro'), '771234567');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));

    const apercu = await screen.findByTestId('code-de-preproduction');
    expect(apercu).toHaveTextContent('Environnement de test');
    expect(apercu).toHaveTextContent('482913');
    // TCK-2604 — le code posé fait six chiffres : il part, comme tapé.
    await user.click(screen.getByRole('button', { name: 'Utiliser ce code' }));
    await waitFor(() => expect(verifier).toHaveBeenCalledWith({ phone: '+221771234567', code: '482913' }, 'fr'));
  });

  it('compte créé par ce code : la question d’orientation, l’intention relayée', async () => {
    const user = userEvent.setup();
    searchParams = new URLSearchParams({ redirect: '/properties/x' });
    actif.mockResolvedValue(true);
    demander.mockResolvedValue({ attente: 60, codeApercu: null });
    verifier.mockResolvedValue({ token: 'jeton', user: { id: 4 }, is_new_account: true });
    // TCK-2604 — une seule porte : le compte naît du code, sur la connexion, sans autre titre.
    await monter(<LoginPage />);

    await user.type(await screen.findByLabelText('Votre numéro'), '771234567');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    await user.type(await screen.findByLabelText('Code reçu par SMS'), '123456');

    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith('/onboarding/intention?redirect=%2Fproperties%2Fx'),
    );
  });

  it('second facteur : le code de l’application est demandé, puis renvoyé avec le code SMS', async () => {
    const user = userEvent.setup();
    actif.mockResolvedValue(true);
    demander.mockResolvedValue({ attente: 60, codeApercu: null });
    verifier
      .mockResolvedValueOnce({ requires_2fa: true })
      .mockResolvedValueOnce({ token: 'jeton', user: { id: 5 } });
    await monter(<LoginPage />);

    await user.type(await screen.findByLabelText('Votre numéro'), '771234567');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    await user.type(await screen.findByLabelText('Code reçu par SMS'), '123456');

    await user.type(await screen.findByLabelText('Code à 6 chiffres'), '654321');
    await user.click(screen.getByRole('button', { name: 'Vérifier' }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/onboarding/intention'));
    expect(verifier).toHaveBeenLastCalledWith(
      { phone: '+221771234567', code: '123456', two_factor_code: '654321' },
      'fr',
    );
  });

  it('TCK-3630 — second facteur faux (401) : « Code invalide. », puis le bon facteur entre avec le même code', async () => {
    const user = userEvent.setup();
    actif.mockResolvedValue(true);
    demander.mockResolvedValue({ attente: 0, codeApercu: null });
    verifier
      .mockResolvedValueOnce({ requires_2fa: true })
      .mockRejectedValueOnce(new ApiError(401, { requires_2fa: true, message: 'Code 2FA invalide.' }))
      .mockResolvedValueOnce({ token: 'jeton', user: { id: 5 } });
    await monter(<LoginPage />);
    await user.type(await screen.findByLabelText('Votre numéro'), '771234567');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    await user.type(await screen.findByLabelText('Code reçu par SMS'), '123456');
    const facteur = await screen.findByLabelText('Code à 6 chiffres');
    await user.type(facteur, '000000');
    await user.click(screen.getByRole('button', { name: 'Vérifier' }));

    expect(await screen.findByText('Code invalide.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Renvoyer le code' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Changer de numéro' })).toBeInTheDocument();

    await user.clear(facteur);
    await user.type(facteur, '654321');
    await user.click(screen.getByRole('button', { name: 'Vérifier' }));
    await waitFor(() => expect(openSessionMock).toHaveBeenCalled());
    expect(verifier).toHaveBeenLastCalledWith({ phone: '+221771234567', code: '123456', two_factor_code: '654321' }, 'fr');
  });

  it('TCK-3630 — le code SMS mort au second facteur : retour à l’étape du code, où se trouve le renvoi', async () => {
    const user = userEvent.setup();
    actif.mockResolvedValue(true);
    demander.mockResolvedValue({ attente: 0, codeApercu: null });
    verifier.mockResolvedValueOnce({ requires_2fa: true }).mockRejectedValueOnce(new ApiError(422, { code: 'phone_code_invalid' }));
    await monter(<LoginPage />);
    await user.type(await screen.findByLabelText('Votre numéro'), '771234567');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    await user.type(await screen.findByLabelText('Code reçu par SMS'), '123456');
    await user.type(await screen.findByLabelText('Code à 6 chiffres'), '654321');
    await user.click(screen.getByRole('button', { name: 'Vérifier' }));

    expect(await screen.findByLabelText('Code reçu par SMS')).toHaveValue('');
    expect(screen.getByRole('alert')).toHaveTextContent('Code incorrect ou expiré.');
    await user.click(screen.getByRole('button', { name: 'Renvoyer le code' }));
    expect(demander).toHaveBeenCalledTimes(2);
  });

  it('TCK-2404 — compte du Radar : les conditions avant l’entrée, leur version renvoyée avec le même code', async () => {
    const user = userEvent.setup();
    actif.mockResolvedValue(true);
    demander.mockResolvedValue({ attente: 60, codeApercu: null });
    verifier
      .mockResolvedValueOnce({ requires_terms: true, terms_version: '2026-10-29' })
      .mockResolvedValueOnce({ token: 'jeton', user: { id: 9 }, is_new_account: false });
    await monter(<LoginPage />);

    await user.type(await screen.findByLabelText('Votre numéro'), '771234567');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    await user.type(await screen.findByLabelText('Code reçu par SMS'), '123456');

    // Aucune session tant que les conditions ne sont pas acceptées : la case, puis le bouton.
    expect(await screen.findByRole('heading', { name: 'Acceptez les conditions d’utilisation' })).toBeInTheDocument();
    expect(openSessionMock).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'conditions d’utilisation' })).toHaveAttribute('target', '_blank');
    const continuer = screen.getByRole('button', { name: 'Accepter et continuer' });
    expect(continuer).toBeDisabled();

    await user.click(screen.getByRole('checkbox', { name: /J’accepte les conditions d’utilisation/ }));
    await user.click(continuer);

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/onboarding/intention'));
    expect(verifier).toHaveBeenLastCalledWith(
      { phone: '+221771234567', code: '123456', terms_version: '2026-10-29' },
      'fr',
    );
    expect(openSessionMock).toHaveBeenCalledWith('jeton', { id: 9 }, undefined);
  });

  it('TCK-2404 — les conditions acceptées suivent le second facteur', async () => {
    const user = userEvent.setup();
    actif.mockResolvedValue(true);
    demander.mockResolvedValue({ attente: 60, codeApercu: null });
    verifier
      .mockResolvedValueOnce({ requires_terms: true, terms_version: '2026-10-29' })
      .mockResolvedValueOnce({ requires_2fa: true })
      .mockResolvedValueOnce({ token: 'jeton', user: { id: 5 } });
    await monter(<LoginPage />);

    await user.type(await screen.findByLabelText('Votre numéro'), '771234567');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    await user.type(await screen.findByLabelText('Code reçu par SMS'), '123456');
    await user.click(await screen.findByRole('checkbox', { name: /J’accepte les conditions d’utilisation/ }));
    await user.click(screen.getByRole('button', { name: 'Accepter et continuer' }));

    await user.type(await screen.findByLabelText('Code à 6 chiffres'), '654321');
    await user.click(screen.getByRole('button', { name: 'Vérifier' }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/onboarding/intention'));
    expect(verifier).toHaveBeenLastCalledWith(
      { phone: '+221771234567', code: '123456', terms_version: '2026-10-29', two_factor_code: '654321' },
      'fr',
    );
  });

  it('TCK-2404 (I2) — code expiré pendant la lecture : retour au code, acceptation gardée, nouveau code', async () => {
    const user = userEvent.setup();
    actif.mockResolvedValue(true);
    demander.mockResolvedValue({ attente: 0, codeApercu: null });
    verifier
      .mockResolvedValueOnce({ requires_terms: true, terms_version: '2026-10-29' })
      .mockRejectedValueOnce(new ApiError(422, { code: 'phone_code_invalid' }))
      .mockResolvedValueOnce({ token: 'jeton', user: { id: 9 }, is_new_account: false });
    await monter(<LoginPage />);

    await user.type(await screen.findByLabelText('Votre numéro'), '771234567');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    await user.type(await screen.findByLabelText('Code reçu par SMS'), '123456');
    await user.click(await screen.findByRole('checkbox', { name: /J’accepte les conditions d’utilisation/ }));
    await user.click(screen.getByRole('button', { name: 'Accepter et continuer' }));

    // Plus d'impasse : l'étape du code revient, vidée, avec son message et son bouton de renvoi.
    expect(await screen.findByText(/Code incorrect ou expiré/)).toBeInTheDocument();
    expect(screen.getByLabelText('Code reçu par SMS')).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Renvoyer le code' }));
    expect(demander).toHaveBeenCalledTimes(2);

    await user.type(screen.getByLabelText('Code reçu par SMS'), '654321');

    // Les conditions déjà acceptées accompagnent le nouveau code : elles ne sont pas redemandées.
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/onboarding/intention'));
    expect(verifier).toHaveBeenLastCalledWith(
      { phone: '+221771234567', code: '654321', terms_version: '2026-10-29' },
      'fr',
    );
  });

  it('TCK-2404 (I2) — l’étape des conditions offre le renvoi du code et le changement de numéro', async () => {
    const user = userEvent.setup();
    actif.mockResolvedValue(true);
    demander.mockResolvedValue({ attente: 0, codeApercu: null });
    verifier.mockResolvedValueOnce({ requires_terms: true, terms_version: '2026-10-29' });
    await monter(<LoginPage />);

    await user.type(await screen.findByLabelText('Votre numéro'), '771234567');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    await user.type(await screen.findByLabelText('Code reçu par SMS'), '123456');
    await screen.findByRole('heading', { name: 'Acceptez les conditions d’utilisation' });

    await user.click(screen.getByRole('button', { name: 'Renvoyer le code' }));
    expect(demander).toHaveBeenCalledTimes(2);
    expect(await screen.findByLabelText('Code reçu par SMS')).toHaveValue('');

    verifier.mockResolvedValueOnce({ requires_terms: true, terms_version: '2026-10-29' });
    await user.type(screen.getByLabelText('Code reçu par SMS'), '111111');
    await screen.findByRole('heading', { name: 'Acceptez les conditions d’utilisation' });
    await user.click(screen.getByRole('button', { name: 'Changer de numéro' }));
    expect(await screen.findByLabelText('Votre numéro')).toBeInTheDocument();
    expect(openSessionMock).not.toHaveBeenCalled();
  });

  it.each([
    [new ApiError(422, { code: 'phone_code_invalid' }), 'Code incorrect ou expiré'],
    [new ApiError(423, { code: 'account_locked' }), 'Trop de tentatives'],
    [new ApiError(403, { code: 'account_blocked' }), 'Ce compte est suspendu'],
  ])('refus %#: un message qui dit quoi faire, aucune session', async (refus, attendu) => {
    const user = userEvent.setup();
    actif.mockResolvedValue(true);
    demander.mockResolvedValue({ attente: 60, codeApercu: null });
    verifier.mockRejectedValue(refus);
    await monter(<LoginPage />);

    await user.type(await screen.findByLabelText('Votre numéro'), '771234567');
    await user.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    await user.type(await screen.findByLabelText('Code reçu par SMS'), '123456');

    expect(await screen.findByText(new RegExp(attendu))).toBeInTheDocument();
    expect(openSessionMock).not.toHaveBeenCalled();
  });
});
