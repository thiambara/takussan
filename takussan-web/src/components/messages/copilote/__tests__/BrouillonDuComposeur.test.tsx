/**
 * TCK-3157 (P261.03) — l'attente d'un brouillon a toujours une fin, même si le signal `copilote.updated` se perd.
 * TCK-3159 (P261.07) — un silence qui a une raison (limite du jour, coupure) la dit, comme le résumé et la question.
 * TCK-3155 (P261.04) — les appuis du brouillon, sur la forme que rend l'API (`AppuisDuFil::garder`) : un objet du fil
 * arrive en `{type: 'objet', id, objet_type}`.
 */
import { act, render, screen, within } from '@testing-library/react';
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

describe('TCK-3157 — l’attente d’un brouillon a une fin', () => {
  let sortes: Record<string, unknown> = {};
  const lectures = () => apiRequest.mock.calls.filter((c) => String(c[0]) === '/api/conversations/42/copilote').length;
  const avancer = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const ATTENTE = { n: 1, avant: null, repondueA: null };

  beforeEach(() => {
    vi.useFakeTimers();
    sortes = {};
    apiRequest.mockImplementation(async () => ({ data: { conversation_id: 42, sortes } }));
  });

  it('brouillon en cours, aucun signal : l’état est relu, puis le brouillon arrive', async () => {
    sortes = { brouillon: { statut: 'en_cours' } };
    const onArrive = vi.fn();
    render(arbre({ attente: ATTENTE, onArrive }));
    await avancer(100);
    expect(screen.getByTestId('brouillon-en-cours')).toBeTruthy();
    const avant = lectures();
    sortes = { brouillon: { statut: 'prete', suggestion_id: 88, proposition: { texte: 'Bonjour.', appuis: [] } } };
    await avancer(6_000);
    expect(lectures()).toBeGreaterThan(avant);
    expect(onArrive).toHaveBeenCalledWith(expect.objectContaining({ suggestionId: 88, texte: 'Bonjour.' }));
    const apres = lectures();
    await avancer(60_000);
    expect(lectures()).toBe(apres);
  });

  it('promesses en cours, aucun signal : l’état est relu', async () => {
    sortes = { promesses: { statut: 'en_cours' } };
    render(arbre({ attente: ATTENTE }));
    await avancer(100);
    const avant = lectures();
    await avancer(6_000);
    expect(lectures()).toBeGreaterThan(avant);
  });

  it.each([
    ['`aucun`', { statut: 'aucun' }, null],
    ['le brouillon d’avant', { statut: 'prete', suggestion_id: 87, proposition: { texte: 'Ancien.', appuis: [] } }, 87],
  ])('%s : une attente avant la réponse à la demande, un échec quand il est lu après', async (_cas, brouillon, avant) => {
    sortes = { brouillon };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onArrive = vi.fn();
    const { rerender } = render(arbre({ attente: { ...ATTENTE, avant }, onArrive }, client));
    await avancer(100);
    expect(screen.getByTestId('brouillon-en-cours')).toBeTruthy();

    const repondue = { n: 1, avant, repondueA: Date.now() + 1 };
    await avancer(10);
    rerender(arbre({ attente: repondue, onArrive }, client));
    // La réponse est là, mais l'état affiché date d'avant elle.
    expect(screen.getByTestId('brouillon-en-cours')).toBeTruthy();

    await act(async () => void (await client.invalidateQueries()));
    await avancer(10);
    expect(screen.queryByTestId('brouillon-en-cours')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('L’assistant n’a pas pu proposer de brouillon.');
    expect(onArrive).not.toHaveBeenCalled();
  });
});

describe('TCK-3159 — le brouillon dit pourquoi l’assistant se tait', () => {
  const ATTENTE = { n: 1, avant: null, repondueA: null };
  const rendre = async (brouillon: Record<string, unknown>, props: Partial<Props> = {}) => {
    apiRequest.mockImplementation(async () => ({ data: { conversation_id: 42, sortes: { brouillon } } }));
    render(arbre({ attente: ATTENTE, ...props }));
  };
  const ECHEC = 'L’assistant n’a pas pu proposer de brouillon.';

  it.each([
    ['limite du jour', { statut: 'refusee', code: 'copilote.budget_epuise' }, 'Il revient demain à 00:00.'],
    ['coupé par l’agence', { statut: 'refusee', code: 'copilote.coupe', portee: 'agence' }, 'Désactivé par l’agence'],
    ['coupé par la plateforme', { statut: 'refusee', code: 'copilote.coupe', portee: 'plateforme' }, 'L’assistant de la messagerie est désactivé.'],
  ])('%s : la phrase existante, pas une panne', async (_cas, brouillon, phrase) => {
    await rendre(brouillon);
    expect((await screen.findByTestId('etat-de-l-assistant')).textContent).toContain(phrase);
    expect(screen.queryByText(ECHEC)).toBeNull();
  });

  it('limite atteinte en demandant un autre brouillon : la raison se dit, et le brouillon reçu reste', async () => {
    await rendre({ statut: 'refusee', code: 'copilote.budget_epuise' }, { brouillon: { texte: 'Bonjour.', appuis: [], suggestionId: 88 }, intact: true });
    expect(await screen.findByTestId('etat-de-l-assistant')).toBeTruthy();
    expect(screen.getByTestId('brouillon-de-l-assistant')).toBeTruthy();
  });

  it('une vraie panne, ou un droit perdu, garde la phrase d’échec', async () => {
    await rendre({ statut: 'refusee', code: 'copilote.indisponible' });
    expect(await screen.findByText(ECHEC)).toBeTruthy();
    expect(screen.queryByTestId('etat-de-l-assistant')).toBeNull();
  });
});
