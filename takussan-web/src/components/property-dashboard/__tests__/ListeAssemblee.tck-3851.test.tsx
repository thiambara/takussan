/**
 * TCK-3851 (maquette « Assemblée ») — la liste des biens :
 *  · la rangée et la carte entières ouvrent la fiche par UN vrai lien, sans contrôle imbriqué ;
 *  · ce qu'une rangée coupe se lit en entier au survol et au focus de ce lien ;
 *  · la barre du lot prend la place de la barre d'outils, en flux, et rend le focus en partant.
 *
 * jsdom ne pose aucune boîte : les largeurs sont simulées, la mise en page se juge au navigateur.
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PropertyList } from '@/components/property-dashboard/PropertyList';
import { PropertyListFilters } from '@/components/property-dashboard/PropertyListFilters';
import { attendreLienEtire } from '@/test/lien-etire';
import { rendre } from '@/test/rendu';
import type { PaginatedResponse } from '@/types/api';
import type { PropertyListItem } from '@/types/property';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/app/properties',
}));
vi.mock('@/components/ui/toast', async (original) => ({
  ...(await original<typeof import('@/components/ui/toast')>()),
  useToast: () => ({ add: vi.fn() }),
}));
vi.mock('@/hooks/useCan', () => ({ useCan: () => ({ can: true, isLoading: false }) }));

const bien = (id: number, plus: Partial<PropertyListItem> = {}): PropertyListItem =>
  ({
    id,
    reference_number: `TK-${id}`,
    title: `Villa ${id}`,
    slug: `villa-${id}`,
    price: 650_000,
    currency: 'XOF',
    type: 'villa',
    contract_type: 'rent',
    rent_period: 'monthly',
    status: 'available',
    visibility: 'public',
    is_online: true,
    location: { quarter: 'Mermoz', city: 'Dakar', region: null, country: 'SN', latitude: null, longitude: null },
    main_photo_url: null,
    created_at: '2026-05-06T12:00:00.000Z',
    owner: { id: 8, name: 'SCI Les Palmiers de Fann Résidence' },
    primary_contact: { id: 9, name: 'Sokhna Sène' },
    primary_contact_source: 'designated',
    occupancy: {
      state: 'occupied',
      to_mark_rented: true,
      vacant_since: null,
      lease: { id: 47, end_date: '2027-06-30' },
      tenant: { id: 4, first_name: 'Aminata', last_name: 'Diop' },
      rent: { amount: 670_000, currency: 'XOF', payment_frequency: 'monthly' },
      current_month: { status: 'paid', due_date: '2026-11-05', days_late: null },
    },
    ...plus,
  }) as unknown as PropertyListItem;

const page = {
  data: [bien(1), bien(2, { occupancy: undefined, primary_contact_source: 'owner' })],
  meta: { total: 2, current_page: 1, last_page: 1, per_page: 20 },
  links: { first: null, last: null, prev: null, next: null },
} as unknown as PaginatedResponse<PropertyListItem>;

const monter = (mode: 'gestion' | 'annonces') =>
  rendre(
    <PropertyListFilters currentUserId={1} mode={mode} total={2}>
      <PropertyList page={page} currentUserId={1} presentation={mode} agentOptions={[{ id: 9, name: 'Sokhna Sène' }]} />
    </PropertyListFilters>,
  );

/** Les biens de la présentation demandée : chaque rangée du tableau est un `<tbody>`. */
const rangees = () => screen.getAllByRole('rowgroup').filter((g) => g.hasAttribute('data-bien'));
const cartes = () => screen.getAllByRole('listitem').filter((g) => g.hasAttribute('data-bien'));

beforeEach(() => {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (media: string) =>
      ({ matches: media.includes('width >= 64rem') || media.includes('min-width: 1024px'), media, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList,
  );
});
afterEach(() => vi.restoreAllMocks());

describe('Un seul lien par bien, étiré sur toute la rangée (AC2)', () => {
  it.each([
    ['tableau', 'gestion', rangees],
    ['carte de la Gestion', 'gestion', cartes],
    ['carte d’annonce', 'annonces', cartes],
  ] as const)('%s : la case, « ⋯ » et les gestes passent au-dessus, aucun n’est dans le lien', (_, mode, lister) => {
    monter(mode);
    const rangee = lister()[0]!;
    const lien = within(rangee).getByRole('link');
    expect(lien).toHaveAttribute('href', '/app/properties/1');
    expect(within(lien).queryByRole('button')).toBeNull();
    const zone = attendreLienEtire(lien, { carte: rangee, temoins: [within(rangee).getByRole('checkbox')] });
    expect(zone).toBe(rangee);
  });

  it('la seconde ligne « Loué, mais encore en ligne » est dans la même zone', () => {
    monter('gestion');
    expect(within(rangees()[0]!).getByTestId('loue-encore-en-ligne')).toBeInTheDocument();
    expect(within(rangees()[1]!).queryByTestId('loue-encore-en-ligne')).toBeNull();
    expect(rangees().map((r) => within(r).getAllByRole('row').length)).toEqual([2, 1]);
  });
});

describe('Un texte coupé se lit au survol et au focus (AC4)', () => {
  /** Déborde : tout élément dont le texte dépasse `max` caractères. */
  function simulerLesLargeurs(max: number) {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return (this.textContent ?? '').length > max ? 200 : 100;
    });
  }
  const infobulle = () => document.querySelector('[data-slot=tooltip-content]');

  it('au focus : le bailleur coupé et le nom derrière les initiales, avec leur colonne ; rien de ce qui se lit déjà', async () => {
    simulerLesLargeurs(20);
    monter('gestion');
    await act(async () => within(rangees()[0]!).getByRole('link').focus());
    await vi.waitFor(() => expect(infobulle()).not.toBeNull());
    expect([...infobulle()!.querySelectorAll('span.block')].map((l) => l.textContent)).toEqual([
      'Bailleur SCI Les Palmiers de Fann Résidence',
      'Agent Sokhna Sène',
    ]);
  });

  it('au survol, de même', async () => {
    simulerLesLargeurs(20);
    monter('gestion');
    const user = userEvent.setup();
    await user.hover(within(rangees()[0]!).getByRole('link'));
    await vi.waitFor(() => expect(infobulle()).toHaveTextContent('SCI Les Palmiers de Fann Résidence'));
  });

  it('le titre coupé d’une carte d’annonce ; rien quand tout tient', async () => {
    simulerLesLargeurs(5);
    const { unmount } = monter('annonces');
    await act(async () => within(cartes()[0]!).getByRole('link').focus());
    await vi.waitFor(() => expect(infobulle()).toHaveTextContent('Villa 1 · Mermoz'));
    unmount();

    simulerLesLargeurs(1000);
    monter('annonces');
    await act(async () => within(cartes()[0]!).getByRole('link').focus());
    await act(async () => new Promise((fin) => setTimeout(fin, 50)));
    expect(infobulle()).toBeNull();
  });
});

describe('La barre du lot prend la place de la barre d’outils', () => {
  it.each([
    ['gestion', rangees],
    ['annonces', cartes],
  ] as const)('%s : en flux, dans le même conteneur que la barre d’outils, qu’elle masque dès md', (mode, lister) => {
    monter(mode);
    expect(screen.queryByRole('region', { name: 'Actions groupées' })).toBeNull();
    fireEvent.click(within(lister()[0]!).getByRole('checkbox'));
    const barre = screen.getByRole('region', { name: 'Actions groupées' });
    const outils = screen.getByTestId('barre-d-outils');
    expect(barre).toHaveAttribute('data-barre-du-lot');
    expect(barre.parentElement!.parentElement).toBe(outils.parentElement);
    expect(outils.parentElement).toHaveClass('group/barre');
    expect(outils).toHaveClass('md:group-has-[[data-barre-du-lot]]/barre:hidden');
    expect(within(barre).getByText('1 bien sélectionné')).toBeInTheDocument();
  });

  it('une partie de la page cochée : « tout sélectionner » le dit ; toute la page, il est coché', () => {
    monter('gestion');
    const tout = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Sélectionner tous les biens' });
    fireEvent.click(within(rangees()[0]!).getByRole('checkbox'));
    expect(tout.indeterminate).toBe(true);
    expect(tout).not.toBeChecked();
    fireEvent.click(within(rangees()[1]!).getByRole('checkbox'));
    expect(tout.indeterminate).toBe(false);
    expect(tout).toBeChecked();
  });

  it('en Annonces, « tout sélectionner » reste à sa place, à gauche des deux barres', () => {
    monter('annonces');
    const tout = screen.getByRole('checkbox', { name: 'Sélectionner tous les biens' });
    const zone = screen.getByTestId('barre-d-outils').parentElement!;
    expect(zone.contains(tout)).toBe(false);
    expect(tout.compareDocumentPosition(zone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(tout);
    expect(screen.getByText('2 biens sélectionnés')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Sélectionner tous les biens' })).toBe(tout);
  });

  it('« Tout désélectionner » rend le focus à « tout sélectionner »', () => {
    // jsdom n'a pas de boîtes : la première case à l'écran est « tout sélectionner ».
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    monter('gestion');
    fireEvent.click(within(rangees()[1]!).getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Tout désélectionner' }));
    expect(screen.queryByRole('region', { name: 'Actions groupées' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Sélectionner tous les biens' })).toHaveFocus();
  });
});
