import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
// Le canevas n'existe pas sous jsdom : le tracé est doublé par un bouton qui rend une signature.
vi.mock('@/components/inventory/SignaturePad', () => ({
  SignaturePad: ({ onConfirm, disabled, confirmLabel }: { onConfirm: (s: string) => void; disabled?: boolean; confirmLabel?: string }) => (
    <button type="button" disabled={disabled} onClick={() => onConfirm('data:image/png;base64,AAAA')}>
      {confirmLabel}
    </button>
  ),
}));

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { PageDuLienDAction } from '../PageDuLienDAction';

/**
 * TCK-3785 (P329.03, ADR-0098 § 4) — le code de la signature par lien : il se renvoie une fois son délai passé, un code
 * faux ou expiré a une seule phrase, et le verrou dit quand redemander un code, puis ramène à cette demande.
 */
const JETON = 'A'.repeat(43);
const LIEN = `/api/a/${JETON}`;
const CODE = `${LIEN}/code`;
const api = doublerLApi();

const recevoir = () => screen.findByRole('button', { name: 'Recevoir mon code' });
const signer = () => screen.getByRole('button', { name: 'Signer l’état des lieux' });

/** Le temps passe d'un coup, comme pour un onglet mis en arrière-plan : les minuteries n'ont pas tourné entre-temps. */
async function laisserPasser(secondes: number) {
  await act(async () => {
    vi.setSystemTime(Date.now() + (secondes - 1) * 1000);
    await vi.advanceTimersByTimeAsync(1000);
  });
}

async function saisirUnCodeEtSigner() {
  fireEvent.change(await screen.findByTestId('code-de-signature'), { target: { value: '000000' } });
  fireEvent.click(signer());
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  api.sur('GET', LIEN, { data: { gesture: 'inventory.sign', state: 'open', object: { type: 'entry' } } });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('la signature par lien — renvoyer le code', () => {
  it('après un envoi, « Renvoyer le code » attend la fin du délai rendu par l’API, puis repart et vide le champ', async () => {
    api.sur('POST', CODE, { data: { channel: 'sms', retry_after: 60 } });
    rendre(<PageDuLienDAction jeton={JETON} />, { compte: null });
    fireEvent.click(await recevoir());

    const renvoyer = await screen.findByRole('button', { name: /^Renvoyer le code dans (1:00|0:5\d)$/ });
    expect(renvoyer).toBeDisabled();
    fireEvent.change(screen.getByTestId('code-de-signature'), { target: { value: '123' } });

    await laisserPasser(60);
    fireEvent.click(screen.getByRole('button', { name: 'Renvoyer le code' }));
    await waitFor(() => expect(api.appels(CODE)).toHaveLength(2));
    await waitFor(() => expect(screen.getByTestId('code-de-signature')).toHaveValue(''));
    expect(screen.getByRole('button', { name: /^Renvoyer le code dans/ })).toBeDisabled();
  });

  it('un code faux ou expiré : une seule phrase, qui s’efface quand un autre code part', async () => {
    api.sur('POST', CODE, { data: { channel: 'sms', retry_after: 60 } });
    api.refuser('POST', LIEN, 422, { code: 'action_link.code_invalid', message: 'server text' });
    rendre(<PageDuLienDAction jeton={JETON} />, { compte: null });
    fireEvent.click(await recevoir());
    await saisirUnCodeEtSigner();

    expect((await screen.findByRole('alert')).textContent).toBe('Ce code est incorrect ou a expiré. Demandez-en un autre.');

    await laisserPasser(60);
    fireEvent.click(screen.getByRole('button', { name: 'Renvoyer le code' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('un renvoi trop tôt (429) tient le bouton jusqu’à la fin du délai', async () => {
    api.refuser('POST', CODE, 429, { code: 'action_link.resend_too_soon', message: 'server text', retry_after: 40 });
    rendre(<PageDuLienDAction jeton={JETON} />, { compte: null });
    fireEvent.click(await recevoir());

    expect(await screen.findByRole('alert')).toHaveTextContent('Un code vient de partir.');
    expect(await recevoir()).toBeDisabled();
    await laisserPasser(40);
    expect(await recevoir()).toBeEnabled();
  });
});

describe('la signature par lien — la borne horaire des SMS', () => {
  /** P339.07 (TCK-4013) — la phrase de l'API dit le délai, et le bouton attend sa fin. */
  it('atteinte, l’écran dit quand redemander un code et tient le bouton jusque-là', async () => {
    const message = 'Trop de codes demandés par SMS en une heure : redemandez-en un dans 47 min.';
    api.refuser('POST', CODE, 429, { code: 'action_link.sms_limit_reached', message, params: { minutes: 47 }, retry_after: 2790 });
    rendre(<PageDuLienDAction jeton={JETON} />, { compte: null });
    fireEvent.click(await recevoir());

    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(await recevoir()).toBeDisabled();
    await laisserPasser(2790);
    expect(await recevoir()).toBeEnabled();
  });
});

describe('la signature par lien — une photo perdue', () => {
  /** P339.04 (TCK-4011) — refusé avant l'envoi : la phrase de l'API, et aucun code à saisir. */
  it('l’écran dit la raison et ne demande aucun code', async () => {
    const message = 'Une photo de cet état des lieux est introuvable. L’agence doit la remplacer avant toute signature.';
    api.refuser('POST', CODE, 422, { code: 'inventory.photo_missing', message });
    rendre(<PageDuLienDAction jeton={JETON} />, { compte: null });
    fireEvent.click(await recevoir());

    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(screen.queryByTestId('code-de-signature')).toBeNull();
    expect(await recevoir()).toBeEnabled();
  });
});

describe('la signature par lien — le verrou', () => {
  it('posé à la signature : l’écran dit dans combien de minutes, vide le champ et ramène à « Recevoir mon code »', async () => {
    api.sur('POST', CODE, { data: { channel: 'sms', retry_after: 60 } });
    api.refuser('POST', LIEN, 423, { code: 'action_link.code_locked', message: 'server text', retry_after: 900 });
    rendre(<PageDuLienDAction jeton={JETON} />, { compte: null });
    fireEvent.click(await recevoir());
    await saisirUnCodeEtSigner();

    expect((await screen.findByRole('alert')).textContent).toBe('Trop de codes erronés. Demandez un autre code dans 15 min.');
    expect(screen.queryByTestId('code-de-signature')).toBeNull();
    expect(await recevoir()).toBeDisabled();
    expect(signer()).toBeDisabled();

    await laisserPasser(600);
    expect(screen.getByRole('alert')).toHaveTextContent('dans 5 min.');

    await laisserPasser(300);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(await recevoir());
    expect(await screen.findByTestId('code-de-signature')).toHaveValue('');
  });

  it('déjà posé à la demande d’un code (page rouverte) : le même délai', async () => {
    api.refuser('POST', CODE, 423, { code: 'action_link.code_locked', message: 'server text', retry_after: 130 });
    rendre(<PageDuLienDAction jeton={JETON} />, { compte: null });
    fireEvent.click(await recevoir());

    expect(await screen.findByRole('alert')).toHaveTextContent('Demandez un autre code dans 3 min.');
    expect(await recevoir()).toBeDisabled();
  });
});
