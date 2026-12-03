/**
 * TCK-1751 (P171.07) — les annonces de la console se paginent par le composant `Pagination` de la console, 30 par
 * page. TCK-3044 : le cas des reversements (30 par page, l'agence qui ramène en page 1) et celui des statuts sans
 * « En cours » ni « Échec » (TCK-2078) vivent dans `admin/super/reversements/__tests__/reversements.test.tsx`.
 *
 * Avant : une seule page de 30, et le total de l'API affiché au-dessus : la 31ᵉ ligne ne
 * s'atteignait pas. L'API est bouchonnée au niveau des lecteurs (`fetchAdminPlatformPayouts`,
 * `fetchAdminAnnouncements`), qui acceptent déjà `page`.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import { fetchAdminAgencies, fetchAdminAnnouncements } from '@/lib/queries/super-admin';
import type { Announcement } from '@/types/super-admin';

vi.mock('@/lib/queries/super-admin', () => ({
  createAdminAnnouncement: vi.fn(),
  deactivateAdminAnnouncement: vi.fn(),
  fetchAdminAgencies: vi.fn(),
  fetchAdminAnnouncements: vi.fn(),
  patchAdminAnnouncement: vi.fn(),
}));

import { AnnouncementsConsole } from '@/components/admin/super/announcements';

function paginer<T>(lignes: T[], page = 1) {
  return {
    data: lignes.slice((page - 1) * 30, page * 30),
    meta: { total: lignes.length, current_page: page, last_page: Math.ceil(lignes.length / 30), per_page: 30 },
  };
}

const annonces: Announcement[] = Array.from({ length: 31 }, (_, i) => ({
  id: i + 1,
  title: { fr: `Annonce ${i + 1}`, en: `Notice ${i + 1}`, wo: `Annonce ${i + 1}` },
  body: { fr: 'Corps', en: 'Body', wo: 'Corps' },
  severity: 'info',
  segment: {},
  starts_at: '2026-08-01T08:00:00.000000Z',
  ends_at: null,
  is_active: false,
  created_by: 1,
  created_at: '2026-08-01T08:00:00.000000Z',
  updated_at: '2026-08-01T08:00:00.000000Z',
}));

function rendre(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(withIntl(<QueryClientProvider client={client}>{ui}</QueryClientProvider>));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchAdminAnnouncements).mockImplementation(async ({ page } = {}) => paginer(annonces, page ?? 1) as never);
  vi.mocked(fetchAdminAgencies).mockResolvedValue({ data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 100 } } as never);
});

describe('TCK-1751 — les annonces de la console se paginent', () => {
  it('la 31ᵉ annonce se rend en page 2', async () => {
    const user = userEvent.setup();
    rendre(<AnnouncementsConsole />);

    expect(await screen.findByText('Annonce 1')).toBeInTheDocument();
    expect(screen.queryByText('Annonce 31')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Suivant/ }));
    expect(await screen.findByText('Annonce 31')).toBeInTheDocument();
    expect(vi.mocked(fetchAdminAnnouncements)).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, perPage: 30 }));
  });
});

