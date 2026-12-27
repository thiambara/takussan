/**
 * TCK-4052 (P354.07) — mettre un prestataire en pause : le dialogue compte et liste ses passages à venir, chacun mène à sa
 * fiche ouverte sur « Réassigner » ; la pause reste possible sans le faire ; le filtre « En pause » permet de reprendre.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';

const reseau = vi.hoisted(() => ({ enPause: false, passages: [] as unknown[], total: 0, panne: false, appels: [] as { methode: string; chemin: string; corps: unknown }[] }));

const MOUSSA = {
  id: 1, user_id: 101, status: 'active', specialties: ['plumbing'], service_areas: [], metadata: null, created_at: '2026-11-06T10:00:00Z',
  user: { id: 101, first_name: 'Moussa', last_name: 'Faye', email: 'm@example.test' }, phone: '+221709152860', completed_interventions_count: 1,
};
const carnet = (lignes: unknown[]) =>
  ({ data: lignes, meta: { total: lignes.length, current_page: 1, last_page: 1, per_page: 100, zones: [], trade_counts: {}, paused_count: reseau.enPause ? 1 : 0 } }) as never;

vi.mock('@/lib/api', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...reel,
    apiRequest: vi.fn(async (chemin: string, options: { method?: string; body?: unknown } = {}) => {
      const methode = options.method ?? 'GET';
      const lu = decodeURIComponent(chemin);
      reseau.appels.push({ methode, chemin: lu, corps: options.body });
      if (methode === 'PATCH') {
        reseau.enPause = (options.body as { status: string }).status === 'paused';
        return { data: { status: (options.body as { status: string }).status } };
      }
      if (lu.endsWith('/upcoming-visits')) {
        if (reseau.panne) throw new reel.ApiError(500, {});
        return { data: reseau.passages, meta: { total: reseau.total } };
      }
      if (lu.includes('filter[collaboration_status]=paused')) return carnet(reseau.enPause ? [MOUSSA] : []);
      return carnet(reseau.enPause ? [] : [MOUSSA]);
    }),
  };
});
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: null, token: 'jeton', isLoading: false }) }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: vi.fn() }) }));

const { ServiceProvidersList } = await import('../ServiceProvidersList');

function rendre(canInvite = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(withIntl(<QueryClientProvider client={client}><ServiceProvidersList agencyId={7} canInvite={canInvite} initialData={carnet([MOUSSA])} /></QueryClientProvider>));
  return userEvent.setup();
}
const menu = async (u: ReturnType<typeof userEvent.setup>) => {
  const table = await screen.findByRole('table');
  await u.click(await within(table).findByRole('button', { name: 'Plus d’actions pour Moussa Faye' }));
};
const ouvrir = async (u: ReturnType<typeof userEvent.setup>) => {
  await menu(u);
  await u.click(await screen.findByRole('menuitem', { name: 'Mettre en pause' }));
  return screen.findByRole('dialog');
};
const pauses = () => reseau.appels.filter((a) => a.methode === 'PATCH');

describe('Carnet — mettre en pause (TCK-4052)', () => {
  beforeEach(() => Object.assign(reseau, { enPause: false, passages: [], total: 0, panne: false, appels: [] }));

  it('compte et liste les passages à venir, chacun mène à sa réassignation ; la pause reste possible', async () => {
    reseau.passages = [
      { id: 52, title: 'Fuite sous l’évier', scheduled_at: '2026-12-29T09:00:00Z', property_title: 'Villa Ngor' },
      { id: 53, title: 'Chauffe-eau', scheduled_at: '2026-12-30T15:00:00Z', property_title: null },
    ];
    reseau.total = 3;
    const u = rendre();
    const dialogue = await ouvrir(u);
    expect(await within(dialogue).findByText(/^3 passages sont prévus/)).toBeInTheDocument();
    expect(within(dialogue).getByRole('link', { name: 'Fuite sous l’évier' })).toHaveAttribute('href', '/app/maintenance/52?geste=reassigner');
    expect(within(dialogue).getByText(/29 déc\. 2026.*09:00 · Villa Ngor/)).toBeInTheDocument();
    expect(within(dialogue).getByText('et 1 autre passage')).toBeInTheDocument();
    expect(pauses()).toEqual([]);

    await u.click(within(dialogue).getByRole('button', { name: 'Mettre en pause' }));
    await waitFor(() => expect(pauses()).toEqual([{ methode: 'PATCH', chemin: '/api/agencies/7/service-providers/1/collaboration', corps: { status: 'paused' } }]));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('sans passage : le dialogue seul ; en panne de lecture, il le dit et la pause reste possible', async () => {
    const u = rendre();
    const dialogue = await ouvrir(u);
    await waitFor(() => expect(within(dialogue).getByRole('button', { name: 'Mettre en pause' })).toBeEnabled());
    expect(dialogue.querySelector('[data-slot="passages-a-venir"]')).toBeNull();
    await u.click(within(dialogue).getByRole('button', { name: 'Annuler' }));

    reseau.panne = true;
    const second = await ouvrir(u);
    await waitFor(() => expect(within(second).getByRole('button', { name: 'Mettre en pause' })).toBeEnabled());
  });

  it('le seul prestataire en pause se retrouve sous « En pause », et se reprend', async () => {
    reseau.enPause = true;
    const u = rendre();
    await u.click(await screen.findByRole('button', { name: /^En pause/ }));
    await menu(u);
    expect(screen.queryByRole('menuitem', { name: 'Mettre en pause' })).toBeNull();
    await u.click(await screen.findByRole('menuitem', { name: 'Reprendre' }));
    await waitFor(() => expect(pauses().map((p) => p.corps)).toEqual([{ status: 'active' }]));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^En pause/ })).toBeNull());
  });

  it('sans le droit d’inviter : aucun geste de pause', async () => {
    const u = rendre(false);
    await menu(u);
    expect(await screen.findByRole('menuitem', { name: /Appeler/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Mettre en pause' })).toBeNull();
  });
});
