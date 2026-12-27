/**
 * TCK-4083 (P383.01) — l'alerte commencée sans compte se rouvre après la connexion, critères et nom compris, sur la
 * page quittée ; et une session fermée au moment d'enregistrer offre la connexion au lieu d'un « réessayez ».
 */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import fr from '@/messages/fr.json';
import { ApiError } from '@/lib/api';
import { withIntl } from '@/test/intl';
import { RepriseDeLAlerte } from '../RepriseDeLAlerte';
import { SaveSearchDialog } from '../SaveSearchDialog';

const etat = vi.hoisted(() => ({ user: null as { id: number } | null, chemin: '/fr' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => etat.chemin,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: etat.user, token: null, isLoading: false }) }));
const mutateAsync = vi.fn();
vi.mock('@/lib/queries/saved-searches', () => ({ useCreateSavedSearchMutation: () => ({ mutateAsync, isPending: false }) }));
vi.mock('@/lib/queries/public-search-alerts', () => ({ fetchPublicAlertChannels: async () => ['email'] }));

const S = fr.search.saveSearch;
const CRITERES = { city: 'Dakar', bedrooms: 3 };
const enveloppe = (ui: React.ReactElement) => withIntl(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const dialogue = () =>
  render(enveloppe(<SaveSearchDialog open onOpenChange={vi.fn()} filters={{}} criteria={CRITERES} ouverture={1} alerteCochee nomParDefaut="Mermoz, 3 ch." />));

/** Le clic sur un lien de connexion, sans la navigation que jsdom ne sait pas faire. */
async function cliquer(nom: string) {
  const lien = await screen.findByRole('link', { name: nom });
  lien.addEventListener('click', (e) => e.preventDefault());
  await userEvent.setup().click(lien);
}

beforeEach(() => {
  etat.user = null;
  etat.chemin = '/fr';
  window.sessionStorage.clear();
  mutateAsync.mockReset();
});

describe('<RepriseDeLAlerte>', () => {
  it('rouvre l’alerte commencée avec ses critères, son nom et sa case', async () => {
    dialogue();
    await cliquer(fr.search.publicAlert.loginInstead);
    cleanup();

    etat.user = { id: 1 };
    mutateAsync.mockResolvedValue({ data: { id: 5, alert_channels: ['email'] } });
    render(enveloppe(<RepriseDeLAlerte />));
    expect(await screen.findByLabelText(S.nameLabel)).toHaveValue('Mermoz, 3 ch.');
    expect(screen.getByRole('checkbox', { name: new RegExp(S.alsoAlert) })).toBeChecked();

    await userEvent.setup().click(screen.getByRole('button', { name: S.save }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ criteria: CRITERES, notification_frequency: 'daily' })));
  });

  it('ne rouvre rien sans compte, ni sur une autre page', async () => {
    dialogue();
    await cliquer(fr.search.publicAlert.loginInstead);
    cleanup();

    render(enveloppe(<RepriseDeLAlerte />));
    expect(screen.queryByRole('dialog')).toBeNull();
    cleanup();
    etat.user = { id: 1 };
    etat.chemin = '/fr/agencies';
    render(enveloppe(<RepriseDeLAlerte />));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('session fermée à l’enregistrement : la connexion est offerte, et le nom retapé revient', async () => {
    etat.user = { id: 1 };
    mutateAsync.mockRejectedValue(new ApiError(401, { message: 'Unauthenticated.' }));
    dialogue();
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText(S.nameLabel));
    await user.type(screen.getByLabelText(S.nameLabel), 'Chez maman');
    await user.click(screen.getByRole('button', { name: S.save }));
    expect(await screen.findByRole('link', { name: S.seReconnecter })).toHaveAttribute('href', expect.stringContaining('/auth/login?redirect='));
    expect(screen.queryByText(S.error)).toBeNull();
    cleanup();

    render(enveloppe(<RepriseDeLAlerte />));
    expect(await screen.findByLabelText(S.nameLabel)).toHaveValue('Chez maman');
  });
});
