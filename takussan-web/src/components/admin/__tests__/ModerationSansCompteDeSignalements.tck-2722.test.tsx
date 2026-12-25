import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { fetchReviewReports, type ModerationReview } from '@/lib/queries/reviews-moderation';
import { withIntl } from '@/test/intl';
import { ModerationDetail } from '../ModerationDetail';
import { CarteDAvis } from '../moderation/CarteDAvis';

/**
 * TCK-2722 — l'API retire `reported_count` d'une ligne que le lecteur ne modère pas (un avis sur
 * l'agence elle-même, dans la file d'agence). La ligne et le détail ne disent alors rien des
 * signalements : ni drapeau, ni « 0 », ni « undefined », ni lecture des signalements, ni « Ignorer
 * les signalements ». Chaque cas a son témoin AVEC un compte, pour que l'absence prouve quelque chose.
 */
vi.mock('@/lib/queries/reviews-moderation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/queries/reviews-moderation')>()),
  fetchReviewReports: vi.fn(() => Promise.resolve({ data: [], meta: { total: 0 } })),
  moderateReview: vi.fn(),
  // TCK-2931 — le résumé du sujet, lu à côté de l'avis : illisible ici, il ne rend rien.
  fetchReviewSubjectSummary: vi.fn(() => Promise.reject(new Error('hors sujet'))),
  reviewSubjectSummaryKey: (id: number) => ['reviews-moderation', 'subject-summary', id],
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ token: 'jeton' }) }));

function avis(id: number, extra: Record<string, unknown> = {}): ModerationReview {
  return {
    id,
    rating: 4,
    title: `Avis ${id}`,
    content: 'Équipe sérieuse.',
    author: { id: 10 + id, name: 'Awa Diop', avatar_url: null },
    reviewable_type: 'App\\Models\\Agency',
    reviewable_id: 3,
    status: 'reported',
    is_approved: false,
    created_at: '2026-11-01T10:00:00Z',
    can_moderate: true,
    ...extra,
  } as unknown as ModerationReview;
}

describe('TCK-2722 — une ligne de modération sans reported_count', () => {
  // TCK-2673 — la carte de la file (`CarteDAvis`) a remplacé `ModerationQueueList`.
  it('CarteDAvis : aucun compte de signalements sur la ligne sans clé, le témoin garde le sien', () => {
    render(withIntl(
      <ul>
        <CarteDAvis avis={avis(1)} onOuvrir={vi.fn()} />
        <CarteDAvis avis={avis(2, { reported_count: 3 })} onOuvrir={vi.fn()} />
      </ul>,
    ));

    const sansCle = screen.getByTestId('moderation-queue-item-1');
    expect(sansCle).not.toHaveTextContent(/undefined|NaN|signalement/);
    expect(within(sansCle).queryByText('0')).toBeNull();
    expect(within(sansCle).getByRole('img', { name: 'Note : 4 sur 5' })).toBeInTheDocument();

    const temoin = screen.getByTestId('moderation-queue-item-2');
    expect(within(temoin).getByText('3 signalements')).toBeInTheDocument();
  });

  it('ModerationDetail : sans clé, ni lecture des signalements ni « Ignorer les signalements » ; avec un compte, les deux', async () => {
    const lire = vi.mocked(fetchReviewReports);
    lire.mockClear();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { unmount } = render(withIntl(
      <QueryClientProvider client={client}>
        <ModerationDetail review={avis(1)} onModerated={vi.fn()} />
      </QueryClientProvider>,
    ));
    expect(await screen.findByText('Équipe sérieuse.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ignorer les signalements/ })).toBeNull();
    expect(document.body).not.toHaveTextContent(/undefined|NaN|Signalements \(0\)/);
    expect(lire).not.toHaveBeenCalled();
    unmount();

    render(withIntl(
      <QueryClientProvider client={client}>
        <ModerationDetail review={avis(2, { reported_count: 2, can_dismiss_reports: true })} onModerated={vi.fn()} />
      </QueryClientProvider>,
    ));
    expect(await screen.findByRole('button', { name: /Ignorer les signalements/ })).toBeInTheDocument();
    expect(lire).toHaveBeenCalledWith(2, 'jeton');
  });

  it.each([
    ['rejected', 'Masqué par Awa Ndiaye'],
    ['approved', 'Publié par Awa Ndiaye'],
  ])('TCK-3708 — un avis %s dit qui a décidé, quand l’API le nomme', (status, phrase) => {
    const monter = (extra: Record<string, unknown>) =>
      render(withIntl(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <ModerationDetail review={avis(1, { status, ...extra })} onModerated={vi.fn()} />
        </QueryClientProvider>,
      ));
    const { unmount } = monter({ decided_by: { id: 5, name: 'Awa Ndiaye' } });
    expect(screen.getByText(phrase)).toBeInTheDocument();
    unmount();
    monter({ decided_by: null });
    expect(screen.queryByText(/ par /)).toBeNull();
  });
});
