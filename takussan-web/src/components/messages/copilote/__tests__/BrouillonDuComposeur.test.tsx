/**
 * TCK-3155 (P261.04) — les appuis du brouillon, sur la forme que rend l'API (`AppuisDuFil::garder`) : un objet du fil
 * arrive en `{type: 'objet', id, objet_type}`.
 */
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@/lib/auth';
import { withIntl } from '@/test/intl';

const apiRequest = vi.fn();
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiRequest: (...args: unknown[]) => apiRequest(...args),
}));
vi.mock('@/lib/temps-reel/hooks', () => ({
  useSignal: () => undefined,
  useIntervalleDeRelecture: (i: number | false) => i,
}));

const { AuthProvider } = await import('@/context/AuthContext');
const { BrouillonDuComposeur } = await import('../BrouillonDuComposeur');
const { lireEtatDuCopilote } = await import('@/lib/queries/copilote');

type Props = Parameters<typeof BrouillonDuComposeur>[0];
const AGENT = { id: 7, full_name: 'Sokhna Sène', roles: ['agent'] } as unknown as User;

function arbre(props: Partial<Props>, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return withIntl(
    <QueryClientProvider client={client}>
      <AuthProvider initialUser={AGENT} initialToken="jeton">
        <BrouillonDuComposeur
          conversationId={42}
          attente={null}
          brouillon={null}
          intact={false}
          onArrive={vi.fn()}
          onJeter={vi.fn()}
          onRedemander={vi.fn()}
          {...props}
        />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  apiRequest.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('TCK-3155 — les appuis nomment leur objet', () => {
  it('bail, paiement et engagement de même identifiant : trois puces nommées, aucune clé en double', () => {
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { proposition } = lireEtatDuCopilote({
      data: {
        sortes: {
          brouillon: {
            statut: 'prete',
            suggestion_id: 88,
            proposition: {
              texte: 'Bonjour.',
              appuis: [
                { type: 'objet', id: 3, objet_type: 'lease' },
                { type: 'objet', id: 3, objet_type: 'lease_payment' },
                { type: 'objet', id: 3, objet_type: 'commitment' },
                { type: 'objet', id: 3, objet_type: 'property' },
                { type: 'message', id: 3 },
              ],
            },
          },
        },
      },
    }).brouillon;
    render(arbre({ brouillon: { ...proposition!, suggestionId: 88 }, intact: true }));
    const puces = within(screen.getByTestId('brouillon-de-l-assistant')).getAllByRole('listitem');
    expect(puces.map((p) => p.textContent)).toEqual(['Bail', 'Paiement', 'Engagement', 'Objet du fil', 'Message']);
    expect(erreurs.mock.calls.filter((c) => String(c[0]).includes('same key'))).toEqual([]);
    erreurs.mockRestore();
  });
});
