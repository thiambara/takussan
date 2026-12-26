/**
 * P340.04 (TCK-3942) — l'API refuse un code pour un numéro DÉJÀ vérifié (422 `phone.already_verified`) : une première
 * réponse s'est perdue, ou il l'a été dans un autre onglet. Les cinq écrans hors des assistants d'invité affichaient ce
 * refus en erreur et restaient sur la saisie du code ; la feuille de publication ne publiait pas. Chacun relit le
 * compte et suit le chemin d'une vérification réussie.
 */
import { readFileSync } from 'node:fs';

import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import frMessages from '@/messages/fr.json';
import { nommer, RACINE_SRC, sourcesDe } from '@/test/analyse-statique';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { User } from '@/types/user';

const m = vi.hoisted(() => ({ envoyer: vi.fn(), verifier: vi.fn(), preferences: vi.fn() }));
vi.mock('@/app/actions/security', () => ({
  phoneSendOtpAction: (...a: unknown[]) => m.envoyer(...a),
  phoneVerifyOtpAction: (...a: unknown[]) => m.verifier(...a),
}));
vi.mock('@/app/actions/contact-preferences', () => ({ updateContactPreferencesAction: (p: unknown) => m.preferences(p) }));
vi.mock('@/app/actions/auth', () => ({ updateProfileAction: vi.fn(), resendVerificationEmailAction: vi.fn() }));
vi.mock('@/app/actions/onboarding', () => ({ ouvrirMonAgenceAction: vi.fn() }));
vi.mock('@/components/profile/security/CaseWhatsApp', () => ({ CaseWhatsApp: () => null }));
vi.mock('@/components/profile/security/SecondaryPhoneSection', () => ({ SecondaryPhoneSection: () => null }));
vi.mock('@/hooks/useProfiles', async () => (await import('@/test/espaces-du-compte')).SANS_ESPACE);
vi.mock('@/lib/queries/referentiel-public', () => ({ useVillesDuReferentiel: () => ({ data: { data: [] }, isLoading: false }) }));
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

import { CoqueDEntree } from '@/components/entree/CoqueDEntree';
import { EtapePro } from '@/components/onboarding/orientation/EtapePro';
import { ProfileContactSection } from '@/components/profile/ProfileContactSection';
import { PhoneVerificationSection } from '@/components/profile/security/PhoneVerificationSection';
import { FeuilleDePublication } from '@/components/publication/FeuilleDePublication';
import { useAuth } from '@/context/AuthContext';

import { CoordonneesPublication } from '../CoordonneesPublication';

const api = doublerLApi();
const DEJA = { ok: false, code: 'phone.already_verified', message: 'Ce numéro est déjà vérifié.' };
const NUMERO = '+221771234567';
const COMPTE = {
  id: 1, first_name: 'Awa', last_name: 'Diop', email: 'awa@exemple.sn', phone: NUMERO, phone_verified_at: null as string | null,
  phone_whatsapp: null, terms_accepted_at: '2026-10-01T00:00:00Z', roles: ['customer'], agency_id: null, bio: null,
};
const VERIFIE = { ...COMPTE, phone_verified_at: '2026-12-26T09:00:00Z' };
const MOMENTS = ['l’envoi', 'la vérification'] as const;
type Moment = (typeof MOMENTS)[number];
const CONTACT = frMessages.profile.contact;
const PUBLIER = frMessages.property.form.publishContact;

const lectures = () => api.appels('/api/auth/me').length;

beforeEach(() => {
  vi.clearAllMocks();
  api.sur('GET', '/api/auth/me', VERIFIE);
  api.parDefaut({ data: [] });
  m.verifier.mockResolvedValue(DEJA);
  m.preferences.mockResolvedValue({ ok: true, user: { ...VERIFIE, phone_whatsapp: false } });
});

function jouerLeMoment(moment: Moment) {
  m.envoyer.mockResolvedValue(moment === 'l’envoi' ? DEJA : { ok: true, data: { codeApercu: null, attente: 0 } });
}

describe('P340.04 — « déjà vérifié » est une vérification faite', () => {
  it.each(MOMENTS)('la porte du professionnel, à %s', async (moment) => {
    jouerLeMoment(moment);
    const user = userEvent.setup();
    const P = frMessages.onboarding.orientation.pro;
    rendre(
      <CoqueDEntree libelles={frMessages.coqueDEntree as never}>
        <EtapePro marque="Takussan" compte={{ telephone: NUMERO, telephoneVerifie: false, origineDuSite: 'https://www.takussan.com', roles: {} }} onRetour={vi.fn()} />
      </CoqueDEntree>,
      { compte: { utilisateur: COMPTE } },
    );
    await user.click(screen.getByRole('button', { name: P.numero.envoyer }));
    if (moment === 'la vérification') await user.type(await screen.findByLabelText(P.numero.code), '123456');

    await waitFor(() => expect(screen.getAllByRole('button', { name: P.creerBouton })[0]).toBeEnabled());
    expect(screen.queryByText(DEJA.message)).not.toBeInTheDocument();
    await waitFor(() => expect(lectures()).toBe(1));
  });

  it.each(MOMENTS)('la feuille de publication, à %s : elle publie', async (moment) => {
    jouerLeMoment(moment);
    const user = userEvent.setup();
    const onPublier = vi.fn();
    const onCompteRelu = vi.fn();
    rendre(
      <FeuilleDePublication ouverte onFermer={vi.fn()} manques={['verified_phone']} autreContact={false} rappel={null} envoi={false} onCompteRelu={onCompteRelu} onPublier={onPublier} />,
      { compte: { utilisateur: COMPTE } },
    );
    await user.click(screen.getByRole('button', { name: PUBLIER.sendCode }));
    if (moment === 'la vérification') await user.type(await screen.findByLabelText(PUBLIER.codeAria), '123456');
    else {
      expect(await screen.findByText(PUBLIER.phoneVerified)).toBeInTheDocument();
      // Aucun code n'est parti : l'écran ne dit pas le contraire.
      expect(screen.queryByText(/code envoyé/i)).not.toBeInTheDocument();
    }
    await user.click(await screen.findByRole('button', { name: frMessages.property.wizard.feuille.publier }));

    await waitFor(() => expect(onPublier).toHaveBeenCalledTimes(1));
    expect(onCompteRelu).toHaveBeenCalledTimes(1);
    expect(lectures()).toBe(1);
    expect(screen.queryByText(DEJA.message)).not.toBeInTheDocument();
  });

  it.each(MOMENTS)('les coordonnées de publication, à %s', async (moment) => {
    jouerLeMoment(moment);
    const user = userEvent.setup();
    rendre(<CoordonneesPublication manquantsServeur={null} contactEstSoi />, { compte: { utilisateur: COMPTE } });
    await user.click(screen.getByRole('button', { name: PUBLIER.sendCode }));
    if (moment === 'la vérification') {
      await user.type(await screen.findByLabelText(PUBLIER.codeAria), '123456');
      await user.click(screen.getByRole('button', { name: PUBLIER.verifyCode }));
    }

    expect(await screen.findByTestId('numero-verifie')).toBeInTheDocument();
    expect(await screen.findByRole('status')).toHaveTextContent(PUBLIER.phoneVerified);
    // À l'envoi, la case WhatsApp laissée vide n'est pas encore une réponse : elle n'efface pas celle du compte.
    expect(m.preferences).toHaveBeenCalledTimes(moment === 'l’envoi' ? 0 : 1);
  });

  it.each(MOMENTS)('le profil, à %s', async (moment) => {
    jouerLeMoment(moment);
    const user = userEvent.setup();
    rendre(<ProfileContactSection user={COMPTE as unknown as User} />, { compte: { utilisateur: COMPTE } });
    await user.click(screen.getByTestId('phone-otp-send'));
    if (moment === 'la vérification') {
      await user.type(await screen.findByTestId('phone-otp-code'), '123456');
      await user.click(screen.getByTestId('phone-otp-verify'));
    }

    await waitFor(() => expect(screen.queryByTestId('phone-otp-send')).not.toBeInTheDocument());
    expect(screen.getByTestId('phone-status-badge')).toHaveTextContent(CONTACT.verified);
    expect(screen.queryByText(DEJA.message)).not.toBeInTheDocument();
  });

  it.each(MOMENTS)('la section Sécurité, à %s', async (moment) => {
    jouerLeMoment(moment);
    const user = userEvent.setup();
    function Securite() {
      const { user: compte } = useAuth();
      return <PhoneVerificationSection phone={compte?.phone ?? null} phoneVerified={Boolean(compte?.phone_verified_at)} />;
    }
    rendre(<Securite />, { compte: { utilisateur: COMPTE } });
    await user.click(screen.getByRole('button', { name: CONTACT.verify }));
    if (moment === 'la vérification') {
      await user.type(await screen.findByLabelText(CONTACT.otpCodeAria), '123456');
      await user.click(screen.getByRole('button', { name: frMessages.common.actions.confirm }));
    }

    await waitFor(() => expect(screen.getByTestId('security-phone-status')).toHaveTextContent(CONTACT.verified));
    expect(await screen.findByRole('status')).toHaveTextContent(CONTACT.phoneVerifiedOk);
    expect(screen.queryByText(DEJA.message)).not.toBeInTheDocument();
  });

  it('compte illisible : le profil et la sécurité gardent le refus, sans se dire vérifiés', async () => {
    jouerLeMoment('l’envoi');
    api.refuser('GET', '/api/auth/me', 503, { message: 'Indisponible' });
    const user = userEvent.setup();
    const { unmount } = rendre(<ProfileContactSection user={COMPTE as unknown as User} />, { compte: { utilisateur: COMPTE } });
    await user.click(screen.getByTestId('phone-otp-send'));
    expect(await screen.findByText(DEJA.message)).toBeInTheDocument();
    expect(screen.getByTestId('phone-status-badge')).toHaveTextContent(CONTACT.notVerified);
    unmount();

    rendre(<PhoneVerificationSection phone={NUMERO} phoneVerified={false} />, { compte: { utilisateur: COMPTE } });
    await user.click(screen.getByRole('button', { name: CONTACT.verify }));
    expect(await screen.findByRole('alert')).toHaveTextContent(DEJA.message);
    expect(screen.getByTestId('security-phone-status')).toHaveTextContent(CONTACT.notVerified);
  });

  it('tout écran qui demande ou vérifie un code lit ce refus', () => {
    const muets = sourcesDe(RACINE_SRC, /(?<!\.test)\.tsx$/)
      .filter((f) => {
        const source = readFileSync(f, 'utf8');
        return /await phone(?:SendOtp|VerifyOtp)Action\(/.test(source) && !source.includes('numeroDejaVerifie(');
      })
      .map(nommer);
    expect(muets).toEqual([]);
  });
});
