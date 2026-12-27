/**
 * TCK-591, AC28 — un lot de 5 où l'API rend `updated = 3` et deux refus (`unchanged`,
 * `invalid_target`) : le bilan dit « 3 … 2 refusés » avec les deux motifs, laisse EXACTEMENT les
 * deux refus sélectionnés, et rafraîchit la liste. Avant : premier message seul, sélection entière,
 * pas de rafraîchissement.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PropertyList } from '@/components/property-dashboard/PropertyList';
import { withIntl } from '@/test/intl';
import { avecRequetes } from '@/test/requetes';
import type { PaginatedResponse } from '@/types/api';
import type { PropertyListItem } from '@/types/property';

const { refresh, bulkUnpublish, canPublish, bulkArchive } = vi.hoisted(() => ({
  bulkArchive: vi.fn(),
  refresh: vi.fn(),
  bulkUnpublish: vi.fn(),
  canPublish: { value: true },
}));

// Réserve de verif-patrimoine (2026-11-12) — les gestes de la ligne disent leur issue par un toast
// (`useGestesRapides`) ; le `ToastProvider` vit dans la coque, pas dans ce rendu (Base UI #73).
vi.mock('@/components/ui/toast', async (original) => ({
  ...(await original<typeof import('@/components/ui/toast')>()),
  useToast: () => ({ add: vi.fn() }),
}));
vi.mock('@/hooks/useCan', () => ({
  useCan: (capability: string) => ({
    can: capability === 'properties.publish' ? canPublish.value : true,
    isLoading: false,
  }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/actions/dashboard-properties', () => ({
  deletePropertyAction: vi.fn(),
  duplicatePropertyAction: vi.fn(),
  updatePropertyStatusAction: vi.fn(),
  updatePropertyVisibilityAction: vi.fn(),
  bulkAssignPropertiesAction: vi.fn(),
  bulkArchivePropertiesAction: bulkArchive,
  bulkUnpublishPropertiesAction: bulkUnpublish,
}));

const bien = (id: number): PropertyListItem => ({
  id,
  reference_number: `TK-${id}`,
  title: `Bien ${id}`,
  slug: `bien-${id}`,
  price: 100000,
  currency: 'XOF',
  type: 'apartment',
  contract_type: 'rent',
  rent_period: 'monthly',
  status: 'available',
  visibility: 'public',
  views_count: 0,
  favorites_count: 0,
  location: { quarter: null, city: 'Dakar', region: null, country: 'SN', latitude: null, longitude: null },
  bedrooms: 2,
  bathrooms: 1,
  area: 60,
  furnished: false,
  featured: false,
  main_photo_url: null,
  published_at: null,
  created_at: '2026-09-01T00:00:00Z',
} as PropertyListItem);

const page: PaginatedResponse<PropertyListItem> = {
  data: [1, 2, 3, 4, 5].map(bien),
  meta: { total: 5, current_page: 1, last_page: 1, per_page: 20 },
  links: { first: null, last: null, prev: null, next: null },
} as PaginatedResponse<PropertyListItem>;

describe('PropertyList — actions en masse (AC28)', () => {
  it('P368.04 — un bien coché puis sorti de la liste (filtre, page) ne part pas avec le lot', async () => {
    bulkUnpublish.mockResolvedValueOnce({ ok: true, data: { updated: 1, updated_ids: [2], failed: [] } });
    const user = userEvent.setup();
    const { rerender } = render(avecRequetes(withIntl(<PropertyList page={page} />)));
    await user.click(screen.getAllByRole('checkbox', { name: 'Sélectionner Bien 1' })[0]!);
    await user.click(screen.getAllByRole('checkbox', { name: 'Sélectionner Bien 2' })[0]!);

    rerender(avecRequetes(withIntl(<PropertyList page={{ ...page, data: [2, 3].map(bien) }} />)));

    const barre = screen.getByRole('region', { name: 'Actions groupées' });
    expect(barre).toHaveTextContent(/1 bien/);
    await user.click(within(barre).getByRole('button', { name: /Dépublier/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Dépublier' }));
    await waitFor(() => expect(bulkUnpublish).toHaveBeenCalledWith([2], null));
    bulkUnpublish.mockClear();
    refresh.mockClear();
  });

  it('chiffre le bilan, motive les refus, ne garde qu’eux sélectionnés et rafraîchit', async () => {
    bulkUnpublish.mockResolvedValueOnce({
      ok: true,
      data: {
        updated: 3,
        updated_ids: [1, 2, 3],
        failed: [{ id: 4, reason: 'unchanged' }, { id: 5, reason: 'invalid_target' }],
      },
    });
    const user = userEvent.setup();
    render(avecRequetes(withIntl(<PropertyList page={page} />)));

    // Tout sélectionner, puis dépublier.
    await user.click(screen.getByRole('checkbox', { name: 'Sélectionner tous les biens' }));
    const barre = screen.getByRole('region', { name: 'Actions groupées' });
    await user.click(within(barre).getByRole('button', { name: /Dépublier/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Dépublier' }));

    await waitFor(() => expect(bulkUnpublish).toHaveBeenCalledWith([1, 2, 3, 4, 5], null));
    const bilan = await within(barre).findByRole('status');
    expect(bilan).toHaveTextContent('3 biens dépubliés — 2 refusés :');
    expect(bilan).toHaveTextContent('Bien 4 : déjà dans cet état');
    expect(bilan).toHaveTextContent("Bien 5 : cet agent ne peut pas en être responsable (hors du personnel actif de l'agence, ou copropriétaire du bien)");
    expect(refresh).toHaveBeenCalledTimes(1);

    // Chaque bien a deux cases (table et cartes) : on lit l'état par libellé.
    const coche = (n: number) =>
      screen.getAllByRole('checkbox', { name: `Sélectionner Bien ${n}` }).every((c) => (c as HTMLInputElement).checked);
    expect([1, 2, 3, 4, 5].filter(coche)).toEqual([4, 5]);
    expect(within(barre).getByText('2 biens sélectionnés')).toBeInTheDocument();
  });

  it('motive le refus d’un bien hors vitrine (verif-591 M3, `invalid_status`)', async () => {
    bulkUnpublish.mockResolvedValueOnce({
      ok: true,
      data: { updated: 0, updated_ids: [], failed: [{ id: 3, reason: 'invalid_status' }] },
    });
    const user = userEvent.setup();
    render(avecRequetes(withIntl(<PropertyList page={page} />)));
    await user.click(screen.getAllByRole('checkbox', { name: 'Sélectionner Bien 3' })[0]);
    const barre = screen.getByRole('region', { name: 'Actions groupées' });
    await user.click(within(barre).getByRole('button', { name: /Dépublier/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Dépublier' }));

    const bilan = await within(barre).findByRole('status');
    expect(bilan).toHaveTextContent('Bien 3 : il n’est ni disponible ni publié : rien à dépublier');
  });

  it('motive le refus d’un bien sous location (TCK-3771, `has_open_lease`)', async () => {
    bulkArchive.mockResolvedValueOnce({ ok: true, data: { updated: 0, updated_ids: [], failed: [{ id: 3, reason: 'has_open_lease' }] } });
    const user = userEvent.setup();
    render(avecRequetes(withIntl(<PropertyList page={page} />)));
    await user.click(screen.getAllByRole('checkbox', { name: 'Sélectionner Bien 3' })[0]);
    const barre = screen.getByRole('region', { name: 'Actions groupées' });
    await user.click(within(barre).getByRole('button', { name: /Archiver/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Archiver' }));

    expect(await within(barre).findByRole('status')).toHaveTextContent('Bien 3 : une location y est en cours ou en signature');
  });

  it('ne propose pas « Dépublier » sans properties.publish (TCK-587, comme à l’unité)', async () => {
    canPublish.value = false;
    try {
      const user = userEvent.setup();
      render(avecRequetes(withIntl(<PropertyList page={page} />)));
      await user.click(screen.getByRole('checkbox', { name: 'Sélectionner tous les biens' }));
      const barre = screen.getByRole('region', { name: 'Actions groupées' });
      expect(within(barre).getByRole('button', { name: /Archiver/ })).toBeInTheDocument();
      expect(within(barre).queryByRole('button', { name: /Dépublier/ })).toBeNull();
    } finally {
      canPublish.value = true;
    }
  });

  /** TCK-3773 (P327.03) — le lot se confirme comme le geste à l'unité : rien ne part au premier clic. */
  describe.each([
    ['Archiver', bulkArchive, 'Archiver ces biens ?', '2 biens seront archivés et ne seront plus visibles sur le site.'],
    ['Dépublier', bulkUnpublish, 'Dépublier ces biens ?', '2 biens ne seront plus visibles sur le site.'],
  ])('« %s » se confirme', (nom, action, titre, corps) => {
    async function ouvrir(ids: number[]) {
      action.mockReset();
      const user = userEvent.setup();
      render(avecRequetes(withIntl(<PropertyList page={page} />)));
      for (const id of ids) await user.click(screen.getAllByRole('checkbox', { name: `Sélectionner Bien ${id}` })[0]);
      await user.click(within(screen.getByRole('region', { name: 'Actions groupées' })).getByRole('button', { name: nom }));
      return { user, dialogue: await screen.findByRole('dialog') };
    }

    it('aucune requête avant la confirmation, une seule après', async () => {
      const { user, dialogue } = await ouvrir([1, 2]);
      action.mockResolvedValueOnce({ ok: true, data: { updated: 2, updated_ids: [1, 2], failed: [] } });
      expect(within(dialogue).getByText(titre)).toBeInTheDocument();
      expect(within(dialogue).getByText(corps)).toBeInTheDocument();
      expect(action).not.toHaveBeenCalled();

      await user.click(within(dialogue).getByRole('button', { name: nom }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(action).toHaveBeenCalledTimes(1);
      expect(action).toHaveBeenCalledWith([1, 2], null);
    });

    it('annuler n’envoie rien et garde la sélection', async () => {
      const { user, dialogue } = await ouvrir([1, 2]);
      await user.click(within(dialogue).getByRole('button', { name: 'Annuler' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(action).not.toHaveBeenCalled();
      expect(screen.getByText('2 biens sélectionnés')).toBeInTheDocument();
    });

    it('un échec du lot se dit dans le dialogue, qui reste ouvert', async () => {
      const { user, dialogue } = await ouvrir([1]);
      action.mockResolvedValueOnce({ ok: false, message: 'Serveur injoignable.' });
      await user.click(within(dialogue).getByRole('button', { name: nom }));
      expect(await within(dialogue).findByText('Serveur injoignable.')).toBeInTheDocument();
      expect(screen.getAllByText('Serveur injoignable.')).toHaveLength(1);
    });
  });
});
