/**
 * TCK-3951 — ce que la fiche offre au propriétaire du bien et au personnel de son agence, que l'API
 * reconnaît (`is_owner`, `can_record_booking`) : aucun envoi, et l'écran où leur geste se fait. Tout
 * autre compte, un visiteur et une réponse pas encore arrivée gardent les boutons.
 *
 * Les trois surfaces d'action (carte du bureau, bloc de contact et barre basse) sont les vraies.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { withIntl } from '@/test/intl';
import type { PropertyDetail } from '@/types/property';
import { PropertyDetailContent } from '../PropertyDetailContent';

const pousser = vi.hoisted(() => vi.fn());
const place = vi.hoisted(() => ({ reponse: undefined as { data: Record<string, unknown> } | undefined }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pousser, replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/fr/properties/bien-de-test',
  useSearchParams: () => new URLSearchParams(''),
  useParams: () => ({ locale: 'fr', slug: 'bien-de-test' }),
}));
vi.mock('@/components/navigation-publique/EnTeteDePage', () => ({ EnTeteDePage: () => null }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: vi.fn() }) }));
vi.mock('../components/PropertyVisitDialog', () => ({
  PropertyVisitDialog: ({ open, onPrepareApplication }: { open: boolean; onPrepareApplication?: () => void }) =>
    open ? <div role="dialog" aria-label={onPrepareApplication ? 'visite puis dossier' : 'visite'} /> : null,
}));
vi.mock('../components/PropertyReservationDialog', () => ({
  PropertyReservationDialog: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="demande" /> : null),
}));
vi.mock('../components/PropertyBreadcrumb', () => ({ PropertyBreadcrumb: () => null }));
vi.mock('../components/GestesSurPhoto', () => ({ GestesSurPhoto: () => null }));
vi.mock('../components/PropertyHeader', () => ({ PropertyHeader: () => null }));
vi.mock('../components/PropertyGalleryMosaic', () => ({ PropertyGalleryMosaic: () => null }));
vi.mock('../components/PropertyMobileGallery', () => ({ PropertyMobileGallery: () => null }));
vi.mock('../components/PropertyLightbox', () => ({ PropertyLightbox: () => null }));
vi.mock('../components/PropertySpecsStrip', () => ({ PropertySpecsStrip: () => null }));
vi.mock('../components/PropertyDescription', () => ({ PropertyDescription: () => null }));
vi.mock('../components/PropertyCharacteristics', () => ({ PropertyCharacteristics: () => null }));
vi.mock('../components/PropertyAmenities', () => ({ PropertyAmenities: () => null }));
vi.mock('../components/PropertyAgentCard', () => ({ PropertyAgentCard: () => null }));
vi.mock('../components/PropertyLocationMap', () => ({ PropertyLocationMap: () => null }));
vi.mock('../components/PropertyPriceHistory', () => ({ PropertyPriceHistory: () => null }));
vi.mock('../components/PropertyReviews', () => ({ PropertyReviews: () => null }));
vi.mock('../components/PropertyReportButton', () => ({ PropertyReportButton: () => null }));
vi.mock('../components/PropertySimilar', () => ({ PropertySimilar: () => null }));
vi.mock('../components/PropertyRecentlyViewed', () => ({ PropertyRecentlyViewed: () => null }));
vi.mock('../components/PropertySafetyNotice', () => ({ PropertySafetyNotice: () => null }));
vi.mock('../components/PropertyVirtualTour', () => ({ PropertyVirtualTour: () => null }));
vi.mock('../components/PropertyShareDialog', () => ({ PropertyShareDialog: () => null }));
vi.mock('../components/PropertyContactMessageDialog', () => ({ PropertyContactMessageDialog: () => null }));
vi.mock('@/hooks/useFavorite', () => ({ useFavorite: () => ({ isFavorite: false, toggle: vi.fn() }) }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 5 }, isLoading: false }) }));
vi.mock('@/context/ChatDraftContext', () => ({ useChatDraft: () => null }));
vi.mock('@/lib/queries/conversations', () => ({ usePropertyConversation: () => ({ data: place.reponse }) }));

const CONTACT = { id: 2, name: 'Sokhna Gueye', slug: null, avatar_url: null, is_agent: true, member_since: null };

function monter(contrat: 'nuit' | 'mois' | 'vente') {
  const property = {
    id: 7,
    slug: 'bien-de-test',
    title: 'Bien de test',
    reference_number: 'T-7',
    price: 20000,
    currency: 'XOF',
    photos: [],
    tags: [],
    price_history: [],
    entry_cost: null,
    owner: CONTACT,
    primary_contact: CONTACT,
    agency: null,
    location: { city: 'Dakar', quarter: 'Mermoz' },
    contract_type: contrat === 'vente' ? 'sale' : 'rent',
    rent_period: contrat === 'vente' ? null : contrat === 'nuit' ? 'daily' : 'monthly',
  } as unknown as PropertyDetail;
  render(withIntl(<PropertyDetailContent property={property} />));
}

const dit = (is_owner: boolean, can_record_booking: boolean) => {
  place.reponse = { data: { can_message: true, is_owner, can_record_booking } };
};
/** Tout ce qui ouvre une demande au nom du visiteur : la réservation, l'offre, la candidature. */
const DEMANDER = /^(Réserver|Faire une offre|Postuler|Déposer mon dossier)$/;

beforeEach(() => {
  pousser.mockReset();
  place.reponse = undefined;
  window.history.replaceState(null, '', '/fr/properties/bien-de-test');
});

describe('la fiche et le propriétaire du bien', () => {
  it.each(['nuit', 'mois', 'vente'] as const)('%s : « C’est votre bien » et sa fiche dans /app, aucune demande', (contrat) => {
    dit(true, false);
    monter(contrat);

    expect(screen.queryByRole('button', { name: DEMANDER })).toBeNull();
    // TCK-3953 — ni la visite de son propre bien, que l'API refuse (`visit.own_property`).
    expect(screen.queryByRole('button', { name: /^(Demander une visite|Visiter)$/ })).toBeNull();
    // La carte du bureau et la barre basse.
    expect(screen.getAllByText('C’est votre bien')).toHaveLength(2);
    for (const lien of screen.getAllByText('Gérer ce bien')) expect(lien.closest('a')).toHaveAttribute('href', '/app/properties/7');
  });

  it('un retour de connexion `?action=reserver` n’ouvre pas la demande', async () => {
    dit(true, false);
    window.history.replaceState(null, '', '/fr/properties/bien-de-test?action=reserver');
    monter('mois');
    await vi.waitFor(() => expect(window.location.search).toBe(''));
    expect(screen.queryByRole('dialog', { name: 'demande' })).toBeNull();
  });
});

describe('la fiche et le personnel de l’agence du bien', () => {
  it.each(['nuit', 'mois', 'vente'] as const)('%s : la saisie pour un client, le bien choisi, et aucune demande à son nom', (contrat) => {
    dit(false, true);
    monter(contrat);

    expect(screen.queryByRole('button', { name: DEMANDER })).toBeNull();
    const liens = [...document.querySelectorAll('a[href="/app/bookings?saisir=7"]')].map((a) => a.textContent);
    expect(liens).toContain('Saisir une demande pour un client');
    expect(screen.queryByText('C’est votre bien')).toBeNull();
  });

  it('il peut toujours demander une visite ; l’écran de suite ne lui propose pas de dossier', async () => {
    dit(false, true);
    monter('mois');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Demander une visite' }));
    expect(await screen.findByRole('dialog', { name: 'visite' })).toBeInTheDocument();
  });
});

describe('la fiche et tout autre compte', () => {
  it.each([
    ['un autre compte', () => dit(false, false)],
    ['l’API n’a pas encore répondu', () => undefined],
  ])('%s : il réserve comme avant', async (_qui, poser) => {
    poser();
    monter('nuit');
    await userEvent.setup().click(screen.getAllByRole('button', { name: 'Réserver' })[0]!);
    expect(pousser).toHaveBeenCalledWith('/fr/bookings?property=bien-de-test');
    expect(screen.queryByText('C’est votre bien')).toBeNull();
  });
});
