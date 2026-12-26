/**
 * TCK-2503 — au téléphone, la fiche n'a pas de barre du site (TCK-2568) : « partager » et « favori »
 * se posent sur la photo, à droite du retour, comme dans la maquette (approche A). Au bureau, rien
 * ne change : ils restent sous le titre (`PropertyHeader`).
 *
 * TCK-3850 — « comparer » les y rejoint, après le favori, et l'en-tête du bien n'a plus aucun geste au
 * téléphone ; les pastilles (contrat, statut…) passent aussi sur la photo, la référence et les vues au
 * pied des caractéristiques.
 *
 * jsdom n'applique aucune feuille de style : la frontière `md` se lit dans les classes, comme le font
 * les autres gardes de responsive du dépôt ; le navigateur la mesure (390 et 1440, Notes du ticket).
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { withIntl } from '@/test/intl';
import type { PropertyDetail } from '@/types/property';
import { PropertyDetailContent } from '../PropertyDetailContent';

vi.mock('@/components/favorites/FavoriteButton', () => ({
  FavoriteButton: ({ propertyId, surPhoto }: { propertyId: number; surPhoto?: boolean }) => (
    <button type="button" aria-label="Ajouter aux favoris" data-property={propertyId} data-sur-photo={String(Boolean(surPhoto))} />
  ),
}));
vi.mock('@/components/compare/CompareToggleAction', () => ({
  CompareToggleAction: ({ propertyId }: { propertyId: number }) => (
    <button type="button" aria-label="Ajouter au comparateur" data-property={propertyId} data-forme="action" />
  ),
}));
vi.mock('@/components/compare/CompareToggleButton', () => ({
  CompareToggleButton: ({ propertyId, surface, preview }: { propertyId: number; surface?: string; preview?: { title: string } }) => (
    <button type="button" aria-label="Ajouter au comparateur" data-property={propertyId} data-surface={surface} data-apercu={preview?.title} />
  ),
}));

// Le routeur de Next n'est pas monté en jsdom : tout descendant qui le lit (retour, cœur) le trouve ici.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/fr/properties/bien-de-test',
  useSearchParams: () => new URLSearchParams(''),
  useParams: () => ({ locale: 'fr', slug: 'bien-de-test' }),
}));
vi.mock('../components/PropertyVisitDialog', () => ({
  PropertyVisitDialog: ({ open, onPrepareApplication }: { open: boolean; onPrepareApplication?: () => void }) =>
    open ? (
      <div role="dialog" aria-label="visite">
        {onPrepareApplication ? (
          <button type="button" onClick={onPrepareApplication}>
            Préparer mon dossier
          </button>
        ) : (
          <p>sans dossier</p>
        )}
      </div>
    ) : null,
}));
vi.mock('../components/PropertyReservationDialog', () => ({
  PropertyReservationDialog: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="dossier" /> : null),
}));
vi.mock('../components/PropertyBookingCard', () => ({
  PropertyBookingCard: ({ onRequestVisit }: { onRequestVisit: () => void }) => (
    <button type="button" onClick={onRequestVisit}>
      Visiter
    </button>
  ),
}));
// Les autres enfants : muets (chemins littéraux, sans quoi `vi.mock` n'est pas remonté).
vi.mock('../components/PropertyBreadcrumb', () => ({ PropertyBreadcrumb: () => null }));
vi.mock('../components/PropertyGalleryMosaic', () => ({ PropertyGalleryMosaic: () => null }));
vi.mock('../components/PropertyMobileGallery', () => ({ PropertyMobileGallery: () => null }));
vi.mock('../components/PropertyLightbox', () => ({ PropertyLightbox: () => null }));
vi.mock('../components/PropertySpecsStrip', () => ({ PropertySpecsStrip: () => null }));
vi.mock('../components/PropertyDescription', () => ({ PropertyDescription: () => null }));
vi.mock('../components/PropertyCharacteristics', () => ({ PropertyCharacteristics: () => null }));
vi.mock('../components/PropertyAmenities', () => ({ PropertyAmenities: () => null }));
vi.mock('../components/PropertyAgentCard', () => ({ PropertyAgentCard: () => null }));
vi.mock('../components/PropertyMobileBottomBar', () => ({ PropertyMobileBottomBar: () => null }));
vi.mock('../components/PropertyMobileContact', () => ({ PropertyMobileContact: () => null }));
vi.mock('../components/PropertyLocationMap', () => ({ PropertyLocationMap: () => null }));
vi.mock('../components/PropertyPriceHistory', () => ({ PropertyPriceHistory: () => null }));
vi.mock('../components/PropertyReviews', () => ({ PropertyReviews: () => null }));
vi.mock('../components/PropertyReportButton', () => ({ PropertyReportButton: () => null }));
vi.mock('../components/PropertySimilar', () => ({ PropertySimilar: () => null }));
vi.mock('../components/PropertyRecentlyViewed', () => ({ PropertyRecentlyViewed: () => null }));
vi.mock('../components/PropertySafetyNotice', () => ({ PropertySafetyNotice: () => null }));
vi.mock('../components/PropertyVirtualTour', () => ({ PropertyVirtualTour: () => null }));
vi.mock('../components/PropertyShareDialog', () => ({
  PropertyShareDialog: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="partage" /> : null),
}));
vi.mock('../components/PropertyContactMessageDialog', () => ({ PropertyContactMessageDialog: () => null }));
// TCK-2510 — la réservation de la fiche passe par un seul crochet : ici, il ouvre la boîte.
vi.mock('@/components/bookings/useReservationDeLaFiche', () => ({
  useReservationDeLaFiche: (_bien: unknown, _pret: boolean, ouvrirLaBoite: () => void) => ({
    ouvrir: ouvrirLaBoite,
    intention: null,
  }),
}));
let favori = false;
vi.mock('@/hooks/useFavorite', () => ({ useFavorite: () => ({ isFavorite: favori, toggle: vi.fn() }) }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: null, isLoading: false }) }));
vi.mock('@/context/ChatDraftContext', () => ({ useChatDraft: () => null }));
vi.mock('@/lib/queries/conversations', () => ({ usePropertyConversation: () => ({ data: undefined }) }));


function bien(): PropertyDetail {
  return {
    id: 7,
    slug: 'bien-de-test',
    title: 'Bien de test',
    reference_number: 'T-7',
    price: 450000,
    contract_type: 'rent',
    rent_period: 'monthly',
    views_count: 0,
    reviews_count: 0,
    average_rating: null,
    photos: [],
    tags: [],
    price_history: [],
    primary_contact: null,
    owner: null,
    agency: null,
    location: { city: 'Dakar', quarter: 'Mermoz', full: 'Mermoz, Dakar' },
  } as unknown as PropertyDetail;
}

describe('fiche au téléphone : partager et favori posés sur la photo', () => {
  it('sous le titre, le cœur plein est terracotta (primary), comme partout ailleurs', () => {
    favori = true;
    try {
      render(withIntl(<PropertyDetailContent property={bien()} />));
      const enTeteDuBien = screen.getByRole('heading', { level: 1, name: 'Bien de test' }).closest('header')!;
      const coeur = within(enTeteDuBien).getByRole('button', { name: 'Retirer des favoris' }).querySelector('svg')!;
      const classes = coeur.getAttribute('class')!.split(/\s+/);
      expect(classes).toContain('text-primary');
      expect(classes.some((c) => c.includes('destructive'))).toBe(false);
    } finally {
      favori = false;
    }
  });

  it('l’en-tête sur photo porte le retour, puis partager et favori — sous md seulement', () => {
    render(withIntl(<PropertyDetailContent property={bien()} />));
    const enTete = document.querySelector<HTMLElement>('[data-slot="en-tete-de-page"]')!;
    expect(enTete).not.toBeNull();

    const gestes = enTete.querySelector<HTMLElement>('[data-slot="gestes-sur-photo"]')!;
    expect(gestes).not.toBeNull();
    expect(gestes.className.split(/\s+/)).toContain('md:hidden');
    expect(within(gestes).getByRole('button', { name: 'Partager ce bien' })).toBeInTheDocument();
    // Le FavoriteButton partagé, en pastille pleine comme le retour.
    const favori = within(gestes).getByRole('button', { name: 'Ajouter aux favoris' });
    expect(favori).toHaveAttribute('data-property', '7');
    expect(favori).toHaveAttribute('data-sur-photo', 'true');
    // TCK-3850 — comparer, en dernier : l'ordre des cartes de liste.
    const noms = within(gestes).getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(noms).toEqual(['Partager ce bien', 'Ajouter aux favoris', 'Ajouter au comparateur']);
    const comparer = within(gestes).getByRole('button', { name: 'Ajouter au comparateur' });
    expect(comparer).toHaveAttribute('data-property', '7');
    expect(comparer).toHaveAttribute('data-surface', 'pastille');
    expect(comparer).toHaveAttribute('data-apercu', 'Bien de test');
    // Le retour reste le premier geste de la rangée.
    expect(within(enTete).getAllByRole('link')[0]).toHaveAccessibleName('Retour');
  });

  it('partager, sur la photo, ouvre le partage de la fiche', async () => {
    const user = userEvent.setup();
    render(withIntl(<PropertyDetailContent property={bien()} />));
    const gestes = document.querySelector<HTMLElement>('[data-slot="gestes-sur-photo"]')!;
    await user.click(within(gestes).getByRole('button', { name: 'Partager ce bien' }));
    expect(await screen.findByRole('dialog', { name: 'partage' })).toBeInTheDocument();
  });

  it('sous le titre, les trois gestes ne restent qu’à partir de md — le bureau ne change pas', () => {
    render(withIntl(<PropertyDetailContent property={bien()} />));
    const titre = screen.getByRole('heading', { level: 1, name: 'Bien de test' });
    const enTeteDuBien = titre.closest('header')!;
    const rangee = enTeteDuBien.querySelector<HTMLElement>('[data-slot="gestes-sous-le-titre"]')!;
    const classes = rangee.className.split(/\s+/);
    expect(classes).toContain('hidden');
    expect(classes).toContain('md:flex');
    for (const nom of ['Partager ce bien', 'Ajouter aux favoris', 'Ajouter au comparateur']) {
      expect(within(rangee).getByRole('button', { name: nom })).toBeInTheDocument();
    }
    // Aucun geste hors de cette rangée : rien ne resterait seul sous le titre, au téléphone.
    expect(within(enTeteDuBien).getAllByRole('button')).toHaveLength(3);
  });

  it('TCK-3850 — chaque pastille du bien se lit une fois par largeur : sur la photo sous md, sous le titre au-delà', () => {
    render(withIntl(<PropertyDetailContent property={{ ...bien(), status: 'pending', featured: true }} />));
    const surPhoto = document.querySelector<HTMLElement>('[data-slot="pastilles-sur-photo"]')!;
    expect(surPhoto.className.split(/\s+/)).toContain('md:hidden');
    const sousLeTitre = document.querySelector<HTMLElement>('[data-slot="pastilles-sous-le-titre"]')!;
    expect(sousLeTitre.className.split(/\s+/)).toEqual(expect.arrayContaining(['hidden', 'md:flex']));
    for (const mot of ['En location', 'En attente', 'En vedette']) {
      expect(within(surPhoto).getByText(mot)).toBeInTheDocument();
      expect(within(sousLeTitre).getByText(mot)).toBeInTheDocument();
    }
  });

  it('TCK-3850 — référence et vues : au pied des caractéristiques sous md, dans l’en-tête au-delà', () => {
    render(withIntl(<PropertyDetailContent property={bien()} />));
    const lignes = screen.getAllByText('Réf. T-7 · 0 vue');
    expect(lignes).toHaveLength(2);
    const enTeteDuBien = screen.getByRole('heading', { level: 1 }).closest('header')!;
    const [haut, pied] = enTeteDuBien.contains(lignes[0]!) ? lignes : [...lignes].reverse();
    expect(haut!.className.split(/\s+/)).toEqual(expect.arrayContaining(['hidden', 'md:inline']));
    expect(enTeteDuBien.contains(pied!)).toBe(false);
    expect(pied!.className.split(/\s+/)).toContain('md:hidden');
  });

  it('TCK-3850 — au clavier, la décision vient avant le reste de la fiche, comme à l’écran', () => {
    render(withIntl(<PropertyDetailContent property={bien()} />));
    const decision = screen.getByRole('button', { name: 'Visiter' });
    const pied = screen.getAllByText('Réf. T-7 · 0 vue').find((l) => l.className.includes('md:hidden'))!;
    expect(decision.compareDocumentPosition(pied) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
