/**
 * P296.09 (TCK-3600) — le bouton social crée un compte : la mention « En continuant, vous acceptez… » se lit dans
 * chaque état de la porte où il paraît, et une seule fois. Elle n'est pas une preuve (ADR-0044) : seule une case en écrit une.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';

import { ConnexionParTelephone } from '../ConnexionParTelephone';
import { VoieEmail, type OngletEmail } from '../VoieEmail';

const oauthProviders = vi.fn();

vi.mock('@/lib/auth', async (reel) => ({
  ...(await reel<typeof import('@/lib/auth')>()),
  oauthProviders: () => oauthProviders(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/auth/login',
}));

const mentions = () => screen.queryAllByText(/^En continuant, vous acceptez/);

function voieEmail(onglet: OngletEmail, onTelephone?: () => void) {
  render(
    withIntl(
      <VoieEmail
        intention={null}
        redirect={null}
        action={null}
        ongletInitial={onglet}
        onTelephone={onTelephone}
        erreurOAuth={null}
        motDePasseModifie={false}
      />,
    ),
  );
}

beforeEach(() => {
  oauthProviders.mockReset();
  oauthProviders.mockResolvedValue([{ provider: 'google', configured: true, missing: [] }]);
});

describe('la mention des conditions suit le bouton social', () => {
  it('numéro fermé : sous le bouton, sur les deux onglets de la voie e-mail', async () => {
    voieEmail('connexion');
    const google = await screen.findByRole('button', { name: /Google/ });

    for (const onglet of ['J’ai un compte', 'Créer un compte']) {
      await userEvent.click(screen.getByRole('tab', { name: new RegExp(onglet.replace('’', "['’]")) }));
      expect(mentions()).toHaveLength(1);
      expect(google.compareDocumentPosition(mentions()[0])).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(mentions()[0].querySelectorAll('a')).toHaveLength(2);
    }
  });

  it('numéro ouvert : sur l’écran du numéro, une seule fois', async () => {
    render(withIntl(<ConnexionParTelephone onConnecte={() => undefined} intention={null} redirect={null} onEmail={() => undefined} erreurOAuth={null} />));

    expect(await screen.findByRole('button', { name: /Google/ })).toBeInTheDocument();
    expect(mentions()).toHaveLength(1);
  });

  it('sans bouton social, la voie e-mail n’affiche pas la mention', async () => {
    oauthProviders.mockResolvedValue([]);
    voieEmail('connexion');

    await vi.waitFor(() => expect(oauthProviders).toHaveBeenCalled());
    expect(mentions()).toHaveLength(0);
  });
});
