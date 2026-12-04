import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRouter } from 'next/navigation';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { navigationDeTest } from '@/test/navigation-url';

/**
 * TCK-1203 — l'entrée de la console demande le second facteur qui lui manque.
 * TCK-3040 (ADR-0142 ; maquette `console-entree`, a) — aux couleurs de la console, avec le niveau de l'appelant.
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/auth/EnrolementDoubleFacteurExige', () => ({
  EnrolementDoubleFacteurExige: ({ destination }: { destination: string }) => <p>enrôlement vers {destination}</p>,
}));

const api = doublerLApi();

const { EntreeConsoleDoubleFacteur } = await import('../EntreeConsoleDoubleFacteur');

const COMPTE = { utilisateur: { id: 3, roles: [] as string[] } };

beforeEach(() => {
  navigationDeTest.reinitialiser();
  vi.mocked(useRouter().refresh).mockClear();
});

describe('<EntreeConsoleDoubleFacteur>', () => {
  it('sans 2FA sur le compte : l’enrôlement, qui ramène à la console', () => {
    rendre(<EntreeConsoleDoubleFacteur code="two_factor_required" niveau="support" />, { compte: COMPTE });
    expect(screen.getByText('enrôlement vers /super-admin')).toBeInTheDocument();
  });

  it('AC2 — avec le niveau : « Vous entrez dans la console en tant que Support », et la pastille « Console »', () => {
    rendre(
      <EntreeConsoleDoubleFacteur
        code="two_factor_step_up_required"
        niveau="support"
        compte={{ nom: 'Awa Ndiaye', email: 'awa@takussan.sn' }}
      />,
      { compte: COMPTE },
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Confirmez que c’est bien vous' })).toBeInTheDocument();
    expect(screen.getByText('Console')).toBeInTheDocument();
    const phrase = screen.getByText(/Vous entrez dans la console en tant que/);
    expect(phrase).toHaveTextContent('Vous entrez dans la console en tant que Support');
    expect(phrase.querySelector('[data-niveau="support"]')).not.toBeNull();
    expect(screen.getByText(/Connecté en tant que Awa Ndiaye/)).toBeInTheDocument();
  });

  it('AC2 — sans niveau (API plus ancienne) : l’écran d’avant, sans pastille de niveau', () => {
    const { container } = rendre(<EntreeConsoleDoubleFacteur code="two_factor_step_up_required" />, { compte: COMPTE });

    expect(screen.queryByText(/Vous entrez dans la console en tant que/)).toBeNull();
    expect(container.querySelector('[data-niveau]')).toBeNull();
    expect(screen.getByText(/La console de la plateforme demande, pour cette session/)).toBeInTheDocument();
  });

  it('le code est envoyé au step-up, puis la console se relit', async () => {
    api.sur('POST', '/api/auth/two-factor/step-up', { data: {} });
    rendre(<EntreeConsoleDoubleFacteur code="two_factor_step_up_required" niveau="viewer" />, { compte: COMPTE });

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Code à 6 chiffres/), '123456');
    await user.click(screen.getByRole('button', { name: 'Entrer dans la console' }));

    await waitFor(() => expect(useRouter().refresh).toHaveBeenCalled());
    expect(api.appels('/api/auth/two-factor/step-up')[0]?.corps).toEqual({ code: '123456' });
  });

  it('un code refusé reste à l’écran, avec la raison', async () => {
    api.refuser('POST', '/api/auth/two-factor/step-up', 422, { code: 'two_factor_step_up_invalid', message: 'x' });
    rendre(<EntreeConsoleDoubleFacteur code="two_factor_step_up_required" niveau="support" />, { compte: COMPTE });

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Code à 6 chiffres/), '000000');
    await user.click(screen.getByRole('button', { name: 'Entrer dans la console' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ce code n’est pas valide');
    expect(useRouter().refresh).not.toHaveBeenCalled();
  });

  it('« Annuler » ramène à /app', async () => {
    rendre(<EntreeConsoleDoubleFacteur code="two_factor_step_up_required" niveau="support" />, { compte: COMPTE });

    await userEvent.setup().click(screen.getByRole('button', { name: 'Annuler' }));
    expect(navigationDeTest.replace).toHaveBeenCalledWith('/app', undefined);
  });
});
