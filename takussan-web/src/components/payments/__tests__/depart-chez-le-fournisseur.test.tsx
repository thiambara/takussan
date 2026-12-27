import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useQuery } from '@tanstack/react-query';
import { beforeEach, describe, expect, it } from 'vitest';

import { apiRequest } from '@/lib/api';
import { paymentsQueryKeys } from '@/lib/queries/payments';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { PayerUneEcheance } from '../locataire/PayerUneEcheance';
import { PayOnlineButton } from '../PayOnlineButton';

/**
 * TCK-3992 (P336.03) — « Payer » part chez le fournisseur dès la réponse de l'API, et ne part pas si la feuille a été fermée
 * avant elle. L'adresse de paiement est une ancre : le départ se lit dans `location.hash`, sans quitter jsdom.
 */
const api = doublerLApi();
const INITIER = '/api/lease-payments/9/initiate';
const RESUME = '/api/me/rent-summary';

/** La page derrière la feuille : elle tient le résumé du loyer, que l'initiation relisait. */
function Page() {
  useQuery({ queryKey: paymentsQueryKeys.resumeDuLoyer, queryFn: () => apiRequest(RESUME) });
  return null;
}

const feuille = (
  <PayerUneEcheance
    libelle="Payer mon loyer"
    aLAgence={[]}
    echeance={{ paymentId: 9, currency: 'XOF', montant: undefined, montantAffiche: 150_000, nature: 'rent', periodStart: null }}
  />
);
const selecteur = <PayOnlineButton paymentType="lease-payments" paymentId={9} currency="XOF" availableProviders={['wave']} />;

/** Ouvre la feuille, puis lance le paiement chez Wave. */
const ECRANS = [
  ['la feuille du locataire', feuille, 'Payer mon loyer', /^Payer .* avec Wave/],
  ['le sélecteur générique', selecteur, /payer en ligne/i, /continuer|payer|confirmer/i],
] as const;

let relire: (() => void) | null;
let repondre: () => void;

beforeEach(() => {
  window.location.hash = '';
  localStorage.setItem('tks.payments.lastProvider', 'wave');
  api.sur('GET', '/api/me/profiles', { data: [] });
  api.sur('GET', '/api/lease-payments/9/providers', { data: { providers: ['wave'] } });
  // La première lecture répond ; toute relecture reste en attente.
  let lectures = 0;
  relire = null;
  api.sur('GET', RESUME, async () => {
    if (++lectures > 1) await new Promise<void>((r) => (relire = r));
    return { data: {} };
  });
  const attente = new Promise<void>((r) => (repondre = r));
  api.sur('POST', INITIER, async () => {
    await attente;
    return { data: { checkout_url: '#parti-chez-wave', transaction_id: 't', provider: 'wave' } };
  });
});

async function lancer(ecran: React.ReactNode, ouvrir: string | RegExp, payer: RegExp) {
  const user = userEvent.setup();
  rendre(<><Page />{ecran}</>);
  await waitFor(() => expect(api.appels(RESUME)).toHaveLength(1));
  await user.click(screen.getByRole('button', { name: ouvrir }));
  const dialogue = await screen.findByRole('dialog');
  await waitFor(() => expect([...dialogue.querySelectorAll('button')].some((b) => payer.test(b.textContent ?? '') && !b.disabled)).toBe(true));
  await user.click([...dialogue.querySelectorAll('button')].filter((b) => payer.test(b.textContent ?? '')).at(-1)!);
  await waitFor(() => expect(api.appels(INITIER)).toHaveLength(1));
  return user;
}
const repondreEtAttendre = async () => {
  await act(async () => repondre());
  await act(() => new Promise((r) => setTimeout(r, 50)));
};

describe.each(ECRANS)('le départ chez le fournisseur — %s', (_nom, ecran, ouvrir, payer) => {
  it('part dès la réponse, sans relire la page qu’on quitte', async () => {
    await lancer(ecran, ouvrir, payer);
    await repondreEtAttendre();
    expect(window.location.hash).toBe('#parti-chez-wave');
    expect(api.appels(RESUME)).toHaveLength(1);
  });

  it('fermée avant la réponse, la page ne part pas', async () => {
    const user = await lancer(ecran, ouvrir, payer);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await repondreEtAttendre();
    act(() => relire?.());
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(window.location.hash).toBe('');
  });

  it('fermée puis rouverte avant la réponse, le premier paiement ne fait pas partir non plus', async () => {
    const user = await lancer(ecran, ouvrir, payer);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: ouvrir }));
    await screen.findByRole('dialog');
    await repondreEtAttendre();
    act(() => relire?.());
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(window.location.hash).toBe('');
  });

  it('409 : le refus se dit tout de suite, et la page se relit', async () => {
    api.refuser('POST', INITIER, 409, { code: 'payment.not_payable', message: 'Cette échéance est déjà payée.' });
    await lancer(ecran, ouvrir, payer);
    expect(await screen.findByRole('alert')).toHaveTextContent(/\S/);
    await waitFor(() => expect(api.appels(RESUME)).toHaveLength(2));
    expect(window.location.hash).toBe('');
    act(() => relire?.());
  });
});
