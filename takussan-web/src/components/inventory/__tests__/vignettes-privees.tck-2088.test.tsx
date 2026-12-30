/**
 * TCK-2088 (P180.02, ADR-0029, amendement du 2026-10-23) — les vignettes privées ne chargent plus
 * l'original.
 *
 * La grille de l'état des lieux et la galerie de maintenance posaient l'URL signée de l'ORIGINAL
 * (jusqu'à 5 et 10 Mo) dans une tuile d'une centaine de pixels. L'API rend désormais, à côté de
 * `url`, l'URL signée d'une conversion (`preview_url`, `thumbnail_url`) : la tuile l'affiche, et
 * le clic ouvre l'original.
 *
 * TCK-3435 (P289.08) — une vignette qui ne se charge pas laisse place à l'original, une seule fois.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import type { Inventory, InventoryRoom } from '@/types/inventory';
import type { MaintenanceRequest } from '@/types/maintenance';

const { etat } = vi.hoisted(() => ({ etat: { inventory: null as Inventory | null } }));

vi.mock('@/lib/queries/inventory', () => ({
  useInventory: () => ({
    data: { data: etat.inventory },
    isLoading: false,
    isError: false,
    error: null,
    refetch: () => undefined,
  }),
  useSubmitInventory: () => ({ mutate: vi.fn(), isPending: false }),
  useDisputeInventory: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false }),
  useUploadInventoryRoomPhotos: () => ({ mutateAsync: vi.fn(), relire: vi.fn(), isPending: false, isError: false }),
  useDeleteInventoryRoomPhoto: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false }),
  useSignInventory: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock('@/lib/queries/maintenance', () => ({
  useUploadMaintenancePhotos: () => ({ mutateAsync: vi.fn(), relire: vi.fn(), isPending: false, isError: false, error: null }),
}));

import { InventoryDetail } from '../InventoryDetail';
import { EcranDUnePiece } from '../terrain/EcranDUnePiece';
import { MaintenanceGallery } from '../../maintenance/MaintenanceGallery';

const ORIGINAL = 'https://api.test/api/media/11/file?expires=1&signature=a';
const VIGNETTE = 'https://api.test/api/media/11/file?conversion=preview&expires=1&signature=b';

describe('TCK-2088 — état des lieux', () => {
  it('la tuile affiche la preview, et le clic ouvre l’original', () => {
    etat.inventory = {
      id: 7,
      lease_id: 3,
      property_id: 2,
      type: 'move_in',
      conducted_by: 1,
      tenant_id: 4,
      conducted_at: '2026-10-01T09:00:00Z',
      status: 'signed',
      general_condition: 'good',
      rooms: [{ name: 'Salon', condition: 'good' }],
      notes: null,
      tenant_signed: true,
      tenant_signed_at: '2026-10-01T10:00:00Z',
      owner_signed: true,
      owner_signed_at: '2026-10-01T10:00:00Z',
      created_at: '2026-10-01T09:00:00Z',
      room_photos: [
        { room_name: 'Salon', photos: [{ id: 11, url: ORIGINAL, preview_url: VIGNETTE, room_name: 'Salon' }] },
      ],
      can_sign_as: [],
      sign_on_behalf_of: null,
      abilities: { update: false },
    };

    render(withIntl(<InventoryDetail id={7} />));

    const piece = screen.getByTestId('room-card-Salon');
    const image = within(piece).getByRole('img');
    expect(image).toHaveAttribute('src', VIGNETTE);
    expect(image.closest('a')).toHaveAttribute('href', ORIGINAL);

    fireEvent.error(image);
    expect(within(piece).getByRole('img')).toHaveAttribute('src', ORIGINAL);
  });

  it.each([
    ['au téléphone', false],
    ['au bureau', true],
  ])('TCK-3435 — le parcours de terrain %s : la photo de la pièce et celle d’un élément passent à l’original', (_, bureau) => {
    const photo = (id: number, element_label: string | null) => ({ id, url: `${ORIGINAL}&id=${id}`, preview_url: `${VIGNETTE}&id=${id}`, room_name: 'Salon', element_label });
    const room = { name: 'Salon', condition: 'good', notes: null, elements: [{ label: 'Porte', state: 'endommagé', notes: null }] } as InventoryRoom;
    const inventory = { id: 7, type: 'move_in', status: 'draft', rooms: [room], room_photos: [{ room_name: 'Salon', photos: [photo(11, null), photo(12, 'Porte')] }] } as unknown as Inventory;
    render(
      withIntl(
        <EcranDUnePiece inventory={inventory} room={room} index={0} total={1} onChange={vi.fn()} onAjouterUnePiece={vi.fn()} attente={[]} onPhotos={vi.fn()} onReessayer={vi.fn()} bureau={bureau} />,
      ),
    );

    for (const id of [11, 12]) {
      const image = document.querySelector(`img[src="${VIGNETTE}&id=${id}"]`);
      expect(image).not.toBeNull();
      fireEvent.error(image!);
      expect(document.querySelector(`img[src="${ORIGINAL}&id=${id}"]`)).not.toBeNull();
    }
  });
});

describe('TCK-2088 — maintenance', () => {
  it('la tuile affiche la vignette, et le clic ouvre l’original', () => {
    const vignette = 'https://api.test/api/media/12/file?conversion=thumbnail&expires=1&signature=c';
    const original = 'https://api.test/api/media/12/file?expires=1&signature=d';
    const request = {
      id: 5,
      abilities: { can_upload_before_photos: false },
      media: {
        photos: [
          {
            id: 12,
            name: 'fuite.jpg',
            mime_type: 'image/jpeg',
            size: 3_000_000,
            url: original,
            thumbnail_url: vignette,
            created_at: null,
          },
        ],
        before_photos: [],
        completion_photos: [],
      },
    } as unknown as MaintenanceRequest;

    render(withIntl(<MaintenanceGallery request={request} />));

    const image = screen.getByRole('img', { name: 'fuite.jpg' });
    expect(image).toHaveAttribute('src', vignette);
    expect(image.closest('a')).toHaveAttribute('href', original);

    fireEvent.error(image);
    expect(screen.getByRole('img', { name: 'fuite.jpg' })).toHaveAttribute('src', original);
  });
});
