import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { doublerLApi, type AppelSimule } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { PropertyDetail } from '@/types/property';

import { BookingTunnel } from '../BookingTunnel';

/**
 * TCK-3994 (P340.06) — second facteur et conditions du compte se font dans le tunnel ; quand il faut tout de même passer par
 * la connexion (session expirée, connexion par numéro éteinte), le message à l'hôte est retrouvé au retour.
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('../useNuitsPrises', () => ({ useNuitsPrises: () => ({ plages: [], etat: 'chargement' }) }));

const api = doublerLApi();
const VERIFIER = '/api/auth/phone/verify-code';
const RESERVER = '/api/bookings';
const SEJOUR = { debut: '2026-12-13', fin: '2026-12-16', personnes: 2 };
const SESSION = { token: 'jeton', user: { id: 9, roles: [] }, expires_at: null };
const bien = (id = 7) =>
  ({
    id, slug: `bien-${id}`, title: 'Studio vue mer', price: 20_000, currency: 'XOF', contract_type: 'rent', rent_period: 'daily',
    main_photo_url: null, location: { city: 'Dakar', quarter: 'Ngor' }, owner: null, primary_contact: null,
  }) as unknown as PropertyDetail;

const MESSAGE = 'Nous arrivons vers 20 h';
const message = () => screen.getByLabelText(/Un mot pour/) as HTMLTextAreaElement;
const geste = (nom: string | RegExp) => screen.getAllByRole('button', { name: nom })[0]!;
const corps = (chemin: string) => api.appels(chemin).map((a: AppelSimule) => a.corps);
const ouvrir = (session: 'visiteur' | 'connecte' = 'visiteur', id = 7) =>
  rendre(<BookingTunnel property={bien(id)} sejourInitial={SEJOUR} />, session === 'visiteur' ? { compte: null } : {});
let drapeau = true;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
  window.sessionStorage.clear();
  navigationDeTest.reinitialiser();
  drapeau = true;
  api.sur('GET', '/api/auth/oauth/providers', () => ({ data: { phone_login: drapeau } }));
  api.sur('POST', '/api/auth/phone/request-code', { data: { retry_after: 60 } }, 202);
  api.sur('POST', '/api/auth/set-token', { ok: true });
  api.sur('GET', /\/conversation$/, { data: { is_owner: false, can_record_booking: false } });
  api.sur('GET', /^\/api\/(me|favorites|users)\b/, { data: [] });
  api.sur('POST', RESERVER, { data: { id: 44, reference_number: 'BK-1', total_amount: 60_000, currency: 'XOF', response_deadline: null } }, 201);
});
afterEach(() => vi.useRealTimers());

/** Message, conditions de la demande, numéro, puis le code, vérifié. */
async function jusquAuCode() {
  fireEvent.change(await screen.findByLabelText('Votre numéro'), { target: { value: '771234567' } });
  fireEvent.change(message(), { target: { value: MESSAGE } });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(geste('Recevoir le code'));
  fireEvent.change(await screen.findByLabelText('Code reçu par SMS'), { target: { value: '654321' } });
  fireEvent.click(geste('Confirmer et envoyer la demande'));
}

describe('TCK-3994 — l’entrée se fait dans le tunnel', () => {
  it('second facteur : demandé sur place, puis un seul envoi, message compris', async () => {
    api.sur('POST', VERIFIER, ({ corps: c }) => ((c as { two_factor_code?: string }).two_factor_code ? SESSION : { requires_2fa: true }));
    ouvrir();
    await jusquAuCode();

    fireEvent.change(await screen.findByLabelText('Code à 6 chiffres'), { target: { value: '111222' } });
    expect(message()).toHaveValue(MESSAGE);
    fireEvent.click(geste('Confirmer et envoyer la demande'));

    expect(await screen.findByText('Demande envoyée')).toBeInTheDocument();
    await api.auRepos();
    expect(corps(VERIFIER).at(-1)).toEqual({ phone: '+221771234567', code: '654321', two_factor_code: '111222' });
    expect(corps(RESERVER)).toEqual([expect.objectContaining({ property_id: 7, guests: 2, notes: MESSAGE })]);
    expect(navigationDeTest.push).not.toHaveBeenCalled();
  });

  it('second facteur faux : refusé sur place, rien n’est envoyé, et le renvoi du code reste offert', async () => {
    api.sur('POST', VERIFIER, { requires_2fa: true });
    ouvrir();
    await jusquAuCode();
    const facteur = await screen.findByLabelText('Code à 6 chiffres');
    api.refuser('POST', VERIFIER, 401, { code: 'invalid_2fa', requires_2fa: true });
    fireEvent.change(facteur, { target: { value: '000000' } });
    fireEvent.click(geste('Confirmer et envoyer la demande'));

    expect(await screen.findByText('Code invalide.')).toBeInTheDocument();
    await api.auRepos();
    expect(corps(RESERVER)).toEqual([]);
    expect(screen.getByRole('button', { name: /Renvoyer le code/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Changer de numéro' })).toBeInTheDocument();
  });

  it('conditions du compte : acceptées sur place, avec leur version, puis un seul envoi', async () => {
    api.sur('POST', VERIFIER, ({ corps: c }) => ((c as { terms_version?: string }).terms_version ? SESSION : { requires_terms: true, terms_version: 'v3' }));
    ouvrir();
    await jusquAuCode();

    const conditions = await screen.findByRole('checkbox', { name: /J’accepte les conditions d’utilisation de Takussan/ });
    expect(geste('Accepter et continuer')).toBeDisabled();
    fireEvent.click(conditions);
    fireEvent.click(geste('Accepter et continuer'));

    expect(await screen.findByText('Demande envoyée')).toBeInTheDocument();
    await api.auRepos();
    expect(corps(VERIFIER).at(-1)).toMatchObject({ code: '654321', terms_version: 'v3' });
    expect(corps(RESERVER)).toHaveLength(1);
  });

  it('indicatif non servi : le tunnel le dit, et l’autre voie part avec le message', async () => {
    api.refuser('POST', '/api/auth/phone/request-code', 422, { code: 'phone_country_not_allowed' });
    ouvrir();
    fireEvent.change(await screen.findByLabelText('Votre numéro'), { target: { value: '771234567' } });
    fireEvent.change(message(), { target: { value: MESSAGE } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(geste('Recevoir le code'));

    expect(await screen.findByText(/ne sont pas envoyés vers cet indicatif/)).toBeInTheDocument();
    fireEvent.click(geste('Utiliser un e-mail et un mot de passe'));
    expect(String(navigationDeTest.push.mock.calls[0]![0])).toMatch(/^\/auth\/login\?redirect=.*&voie=email$/);
    cleanup();
    ouvrir();
    await waitFor(() => expect(message()).toHaveValue(MESSAGE));
  });

  // TCK-3998 (P340.08, 4)
  it('trop de demandes : le tunnel dit le délai, comme la connexion', async () => {
    api.refuser('POST', '/api/auth/phone/request-code', 429, { code: 'too_many_requests', message: 'Too Many Attempts.', retry_after: 700 });
    ouvrir();
    fireEvent.change(await screen.findByLabelText('Votre numéro'), { target: { value: '771234567' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(geste('Recevoir le code'));
    expect(await screen.findByRole('alert')).toHaveTextContent('12 min');
  });
});

describe('TCK-3994 — le message à l’hôte survit au détour par la connexion', () => {
  async function perdreLaSession() {
    api.refuser('POST', RESERVER, 401, { message: 'Unauthenticated.' });
    ouvrir('connecte');
    fireEvent.change(message(), { target: { value: MESSAGE } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(geste('Envoyer la demande'));
    await waitFor(() => expect(navigationDeTest.push).toHaveBeenCalledWith(expect.stringMatching(/^\/auth\/login\?redirect=/), undefined));
    cleanup();
  }

  it('session expirée à l’envoi : au retour, message rendu et case à recocher ; il n’est rendu qu’une fois', async () => {
    await perdreLaSession();
    ouvrir('connecte');
    await waitFor(() => expect(message()).toHaveValue(MESSAGE));
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(window.sessionStorage).toHaveLength(0);
  });

  it('un autre bien ne reçoit pas ce message', async () => {
    await perdreLaSession();
    ouvrir('connecte', 8);
    await api.auRepos();
    expect(message()).toHaveValue('');
  });

  it('connexion par numéro éteinte : le message attend le retour', async () => {
    drapeau = false;
    ouvrir();
    await screen.findByTestId('booking-login-notice');
    fireEvent.change(message(), { target: { value: MESSAGE } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(geste('Se connecter pour envoyer'));
    cleanup();
    ouvrir('connecte');
    await waitFor(() => expect(message()).toHaveValue(MESSAGE));
  });
});
