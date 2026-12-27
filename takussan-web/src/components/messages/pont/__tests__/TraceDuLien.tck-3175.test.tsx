/** TCK-3175 (P253.08) — le statut réel du lien d'action, échec compris, et son renvoi à la main. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { withIntl } from '@/test/intl';
import { ApiError } from '@/lib/api';
import type { Message, TraceDuLienDAction } from '@/types/message';

const apiRequest = vi.fn();
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiRequest: (...args: unknown[]) => apiRequest(...args),
}));
const { TraceDuLien } = await import('../ElementsDuPont');
const { EvenementsReplies } = await import('../../cartes/CarteDuFil');
const { SystemMessageBubble } = await import('../../SystemMessageBubble');

const NOMS = { 7: 'Awa Diop', 9: 'Moussa Fall' };
let client: QueryClient;
const monter = (ui: ReactNode) => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(withIntl(<QueryClientProvider client={client}>{ui}</QueryClientProvider>));
};

const evenement = (liens: TraceDuLienDAction[], id = 50): Message => ({
  id,
  conversation_id: 3,
  sender_id: null,
  content: 'visit.rescheduled',
  type: 'event',
  attachments: [],
  metadata: { object: { type: 'property_visit', id: 4 }, code: 'visit.rescheduled', data: {} },
  created_at: '2026-12-23T09:00:00Z',
  updated_at: '2026-12-23T09:00:00Z',
  action_links: liens,
} as unknown as Message);

const ECHEC: TraceDuLienDAction = { user_id: 7, status: 'echec', resendable: true, sent_at: '2026-12-23T09:01:00Z', opened_at: null, used_at: null };
const REMIS: TraceDuLienDAction = { user_id: 9, status: 'remis', resendable: false, sent_at: '2026-12-23T09:01:00Z', opened_at: null, used_at: null };

beforeEach(() => {
  apiRequest.mockReset();
});

describe('<TraceDuLien>', () => {
  it('un échec tardif ne dit plus « envoyé » ; chaque destinataire a sa ligne', () => {
    monter(<TraceDuLien message={evenement([ECHEC, REMIS])} noms={NOMS} />);
    const [echec, remis] = screen.getAllByTestId('trace-du-lien');
    expect(echec!.textContent).toContain('Awa Diop');
    expect(echec!.textContent).toContain('échec');
    expect(echec!.textContent).not.toContain('Lien envoyé');
    expect(remis!.textContent).toMatch(/Moussa Fall.*Lien envoyé à .*remis/);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('TCK-3765 — un lien arrivé puis expiré le dit à côté de « Renvoyer le lien », même replié', () => {
    const dans = (ms: number) => new Date(Date.now() + ms).toISOString();
    const EXPIRE: TraceDuLienDAction = { ...REMIS, resendable: true, expires_at: dans(-60_000) };
    const { unmount } = monter(<TraceDuLien message={evenement([EXPIRE, { ...ECHEC, expires_at: dans(60_000) }])} noms={NOMS} />);
    const [expire, vivant] = screen.getAllByTestId('trace-du-lien');
    expect(expire!.textContent).toMatch(/expiré.*Renvoyer le lien/);
    expect(vivant!.textContent).not.toContain('expiré');
    unmount();

    // Le geste n'est plus attendu : l'API n'offre pas le renvoi, et l'écran n'appelle à rien.
    const rendu = monter(<TraceDuLien message={evenement([{ ...EXPIRE, resendable: false }])} noms={NOMS} />);
    expect(screen.getByTestId('trace-du-lien').textContent).not.toContain('expiré');
    rendu.unmount();

    monter(<ul><EvenementsReplies messages={[evenement([EXPIRE]), evenement([REMIS], 51)]} noms={NOMS} /></ul>);
    expect(screen.getByTestId('trace-du-lien').textContent).toMatch(/expiré.*Renvoyer le lien/);
  });

  it('un lien jamais parti se dit', () => {
    monter(<TraceDuLien message={evenement([{ user_id: 7, status: 'non_envoye', resendable: true, sent_at: null }])} />);
    expect(screen.getByTestId('trace-du-lien').textContent).toContain('non envoyé');
  });

  it('« Renvoyer le lien » poste une fois, puis relit le fil', async () => {
    apiRequest.mockResolvedValue({ data: { statut: 'ok' } });
    monter(<TraceDuLien message={evenement([ECHEC])} noms={NOMS} />);
    const relu = vi.spyOn(client, 'invalidateQueries');
    const bouton = screen.getByRole('button', { name: 'Renvoyer le lien' });
    fireEvent.click(bouton);
    fireEvent.click(bouton);
    await waitFor(() => expect(relu.mock.calls.map(([x]) => x?.queryKey)).toContainEqual(['conversations', 3, 'messages-infinite']));
    expect(apiRequest).toHaveBeenCalledTimes(1);
    expect(apiRequest.mock.calls[0]![0]).toBe('/api/conversations/3/pont/liens');
    expect(JSON.stringify(apiRequest.mock.calls[0]![1])).toMatch(/message_id.*50.*user_id.*7/);
  });

  it.each([
    ['pont.opted_out', 'a coupé WhatsApp'],
    ['pont.unreachable', 'ne peut pas être jointe pour le moment'],
    ['pont.link_not_sent', "n'a pas pu partir"],
  ])('le refus %s se dit par son code', async (code, texte) => {
    apiRequest.mockRejectedValue(new ApiError(422, { code, message: 'server text' }));
    monter(<TraceDuLien message={evenement([ECHEC])} noms={NOMS} />);
    fireEvent.click(screen.getByRole('button', { name: 'Renvoyer le lien' }));
    expect((await screen.findByTestId('refus-du-renvoi')).textContent).toContain(texte);
  });
});

describe('un événement qui n’attend pas le lecteur', () => {
  it('replié : l’échec reste dit, le lien arrivé attend le dépli', () => {
    monter(<ul><EvenementsReplies messages={[evenement([ECHEC]), evenement([REMIS], 51)]} noms={NOMS} /></ul>);
    expect(screen.getAllByTestId('trace-du-lien')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.getAllByTestId('trace-du-lien')).toHaveLength(2);
  });

  it('seul : la trace sous sa ligne', () => {
    monter(<ul><SystemMessageBubble message={evenement([ECHEC])} noms={NOMS} /></ul>);
    expect(screen.getByRole('button', { name: 'Renvoyer le lien' })).toBeTruthy();
  });
});
