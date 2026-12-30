/** P296.06 (TCK-3602) — « Comptes connectés » : voir, lier et détacher Google et Facebook, sous la preuve que l'API désigne. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ComptesLies } from '@/lib/linked-accounts';
import { withIntl } from '@/test/intl';

import { ComptesConnectesSection } from '../ComptesConnectesSection';
import { RetourDeLiaison } from '../RetourDeLiaison';

const lire = vi.fn();
const envoyerLeCode = vi.fn();
const partir = vi.fn();
const detacher = vi.fn();
const finir = vi.fn();
const garderLeDepart = vi.fn();
const reconnu = vi.fn();
const assign = vi.fn();
const replace = vi.fn();
let params = new URLSearchParams();

vi.mock('@/app/actions/linked-accounts', () => ({
  comptesLiesAction: () => lire(),
  envoyerLeCodeDeLiaisonAction: () => envoyerLeCode(),
  partirLierAction: (...a: unknown[]) => partir(...a),
  detacherLeCompteAction: (...a: unknown[]) => detacher(...a),
  finirDeLierAction: (...a: unknown[]) => finir(...a),
}));
vi.mock('@/lib/auth', () => ({
  garderLeDepartOAuth: (...a: unknown[]) => garderLeDepart(...a),
  retourOAuthReconnu: (...a: unknown[]) => reconnu(...a),
}));
const routeur = { replace: (...a: unknown[]) => replace(...a) };
vi.mock('next/navigation', () => ({ useRouter: () => routeur, useSearchParams: () => params }));

const compte = (provider: 'google' | 'facebook', etat: Partial<ComptesLies['accounts'][number]> = {}) => ({
  provider, configured: true, linked: false, removable: false, ...etat,
});
const LIE = { linked: true, removable: true };

function monter(etat: Partial<ComptesLies>) {
  lire.mockResolvedValue({ ok: true, data: { accounts: [compte('google', LIE), compte('facebook')], proof: 'password', two_factor_required: false, ...etat } });
  return render(
    withIntl(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ComptesConnectesSection />
      </QueryClientProvider>,
    ),
  );
}

beforeEach(() => {
  for (const mock of [lire, envoyerLeCode, partir, detacher, finir, garderLeDepart, reconnu, assign, replace]) mock.mockReset();
  params = new URLSearchParams();
  Object.defineProperty(window, 'location', { configurable: true, value: { href: 'http://localhost:3000/app/profile/security', assign } });
});

describe('ComptesConnectesSection', () => {
  it('détache sous le mot de passe, l’annonce et relit l’état', async () => {
    detacher.mockResolvedValue({ ok: true, data: null });
    monter({});

    await userEvent.click(await screen.findByRole('button', { name: 'Détacher Google' }));
    expect(detacher).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Votre mot de passe'), 'secret');
    await userEvent.click(screen.getByRole('button', { name: 'Détacher Google' }));

    expect(await screen.findByRole('status')).toHaveTextContent("Google n'ouvre plus votre compte.");
    expect(detacher).toHaveBeenCalledWith('google', { current_password: 'secret' });
    expect(lire).toHaveBeenCalledTimes(2);
  });

  it('lie : la preuve, puis l’empreinte du départ, puis le fournisseur', async () => {
    const adresse = 'https://facebook.test/oauth?state=xyz';
    partir.mockResolvedValue({ ok: true, data: { redirect_url: adresse } });
    garderLeDepart.mockImplementation(async () => expect(assign).not.toHaveBeenCalled());
    monter({});

    await userEvent.click(await screen.findByRole('button', { name: 'Lier Facebook' }));
    await userEvent.type(screen.getByLabelText('Votre mot de passe'), 'secret');
    await userEvent.click(screen.getByRole('button', { name: 'Continuer avec Facebook' }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith(adresse));
    expect(partir).toHaveBeenCalledWith('facebook', { current_password: 'secret' });
    expect(garderLeDepart).toHaveBeenCalledWith('facebook', adresse, true);
  });

  // P319.04 (TCK-3683) — « Précédent » depuis chez le fournisseur peut rendre la page telle qu'au départ (cache d'historique).
  it.each([
    ['mot de passe', { proof: 'password' }, 'Votre mot de passe', 'secret'],
    ['code et second facteur', { proof: 'code', two_factor_required: true }, 'Code reçu (6 chiffres)', '123456'],
  ] as const)('page restaurée après le départ (%s) : la preuve est vidée, les boutons rendus', async (_cas, etat, champ, saisie) => {
    envoyerLeCode.mockResolvedValue({ ok: true, data: { codeApercu: '123456' } });
    partir.mockResolvedValue({ ok: true, data: { redirect_url: 'https://facebook.test/oauth?state=xyz' } });
    monter(etat);
    await userEvent.click(await screen.findByRole('button', { name: 'Lier Facebook' }));
    if (etat.proof === 'code') {
      await userEvent.click(screen.getByRole('button', { name: 'Recevoir un code' }));
      await screen.findAllByText(/Code envoyé/);
      await userEvent.type(screen.getByLabelText(/double authentification/), '654321');
    }
    await userEvent.type(screen.getByLabelText(champ), saisie);
    await userEvent.click(screen.getByRole('button', { name: 'Continuer avec Facebook' }));
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled();

    act(() => {
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    });

    expect(screen.getByLabelText(champ)).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeEnabled();
    if (etat.proof === 'code') {
      expect(screen.getByLabelText(/double authentification/)).toHaveValue('');
      // Le code envoyé a servi au départ : il s'en demande un autre.
      expect(screen.getByRole('button', { name: 'Recevoir un code' })).toBeEnabled();
      expect(screen.queryByText(/Code envoyé/)).toBeNull();
      expect(screen.queryByText(/123456/)).toBeNull();
    }
    await userEvent.type(screen.getByLabelText(champ), saisie);
    if (etat.proof === 'code') await userEvent.type(screen.getByLabelText(/double authentification/), '654321');
    expect(screen.getByRole('button', { name: 'Continuer avec Facebook' })).toBeEnabled();
  });

  it('un refus se lit et ne part nulle part', async () => {
    partir.mockResolvedValue({ ok: false, message: 'Mot de passe ou code incorrect.' });
    monter({});

    await userEvent.click(await screen.findByRole('button', { name: 'Lier Facebook' }));
    await userEvent.type(screen.getByLabelText('Votre mot de passe'), 'faux');
    await userEvent.click(screen.getByRole('button', { name: 'Continuer avec Facebook' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Mot de passe ou code incorrect.');
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Continuer avec Facebook' })).toBeEnabled();
  });

  it('sans mot de passe connu : un code, et le second facteur quand il est actif', async () => {
    envoyerLeCode.mockResolvedValue({ ok: true, data: { codeApercu: null } });
    detacher.mockResolvedValue({ ok: true, data: null });
    monter({ proof: 'code', two_factor_required: true });

    await userEvent.click(await screen.findByRole('button', { name: 'Détacher Google' }));
    await userEvent.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    expect(await screen.findByText(/Code envoyé/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Code reçu (6 chiffres)'), '123456');
    expect(screen.getByRole('button', { name: 'Détacher Google' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/double authentification/), '654321');
    await userEvent.click(screen.getByRole('button', { name: 'Détacher Google' }));

    await waitFor(() => expect(detacher).toHaveBeenCalledWith('google', { code: '123456', two_factor_code: '654321' }));
  });

  it('sans aucun canal : le chemin du profil, pas un champ sans issue', async () => {
    monter({ proof: null });
    await userEvent.click(await screen.findByRole('button', { name: 'Lier Facebook' }));

    expect(screen.getByRole('link', { name: 'Compléter mon profil' })).toHaveAttribute('href', '/app/profile/contact');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('la dernière voie d’entrée n’offre pas « Détacher » et dit pourquoi', async () => {
    monter({ accounts: [compte('google', { linked: true })] });

    expect(await screen.findByText(/votre seule façon d'entrer/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('un fournisseur ni configuré ni lié ne paraît pas ; sans aucun, le bloc non plus', async () => {
    const { unmount } = monter({ accounts: [compte('google'), compte('facebook', { configured: false })] });
    expect(await screen.findByText('Google')).toBeInTheDocument();
    expect(screen.queryByText('Facebook')).toBeNull();
    unmount();

    const { container } = monter({ accounts: [compte('google', { configured: false }), compte('facebook', { configured: false })] });
    await waitFor(() => expect(lire).toHaveBeenCalledTimes(2));
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText('Comptes connectés')).toBeNull();
  });

  it.each([
    ['linked', 'status', /Compte lié/],
    ['taken', 'alert', /déjà lié à un autre compte/],
  ] as const)('au retour, `?liaison=%s` se dit', async (issue, role, texte) => {
    params = new URLSearchParams({ liaison: issue });
    monter({});
    expect(await screen.findByRole(role)).toHaveTextContent(texte);
  });

  it('une issue inconnue ne s’affiche pas', async () => {
    params = new URLSearchParams({ liaison: 'texte-d-un-autre' });
    monter({});
    await screen.findByText('Google');
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('RetourDeLiaison', () => {
  const revenir = (code: string | null, state: string | null) => render(withIntl(<RetourDeLiaison provider="google" code={code} state={state} />));

  it.each([
    ['lié', true, { ok: true, data: null }, 'linked'],
    ['déjà pris', true, { ok: false, message: '', code: 'linked_accounts.taken' }, 'taken'],
    ['déjà lié', true, { ok: false, message: '', code: 'linked_accounts.already_linked' }, 'alreadyLinked'],
    ['autre refus', true, { ok: false, message: '' }, 'failed'],
  ])('%s', async (_cas, connu, resultat, issue) => {
    reconnu.mockResolvedValue(connu);
    finir.mockResolvedValue(resultat);
    revenir('abc', 'xyz');

    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/app/profile/security?liaison=${issue}`));
    expect(finir).toHaveBeenCalledWith('google', 'abc', 'xyz');
  });

  it('un `state` que ce navigateur n’a pas demandé n’est jamais échangé', async () => {
    reconnu.mockResolvedValue(false);
    revenir('abc', 'xyz');

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app/profile/security?liaison=failed'));
    expect(finir).not.toHaveBeenCalled();
  });

  it('un fournisseur inconnu, écrit à la main : retour à l’écran, sans aucun appel', async () => {
    render(withIntl(<RetourDeLiaison provider={null} code="abc" state="xyz" />));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app/profile/security?liaison=failed'));
    expect(reconnu).not.toHaveBeenCalled();
    expect(finir).not.toHaveBeenCalled();
  });

  it('annulé chez le fournisseur : rien ne part à l’API, et l’empreinte s’efface', async () => {
    reconnu.mockResolvedValue(false);
    revenir(null, null);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app/profile/security?liaison=cancelled'));
    expect(finir).not.toHaveBeenCalled();
    expect(reconnu).toHaveBeenCalledTimes(1);
  });
});
