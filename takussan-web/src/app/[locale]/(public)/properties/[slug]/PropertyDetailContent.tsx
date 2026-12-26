'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useFavorite } from '@/hooks/useFavorite';
import { recentlyViewedStorage } from '@/lib/recently-viewed';
import { formatAddressShort } from '@/lib/format/address';
import type { PropertyDetail, PropertyListItem } from '@/types/property';

import { EnTeteDePage } from '@/components/navigation-publique/EnTeteDePage';
import { PropertyBreadcrumb } from './components/PropertyBreadcrumb';
import { PastillesDuBien } from './components/PastillesDuBien';
import { PropertyHeader } from './components/PropertyHeader';
import { PropertyReferenceEtVues } from './components/PropertyReferenceEtVues';
import { PropertyGalleryMosaic } from './components/PropertyGalleryMosaic';
import { PropertyMobileGallery } from './components/PropertyMobileGallery';
import { GestesSurPhoto } from './components/GestesSurPhoto';
import { PropertyLightbox } from './components/PropertyLightbox';
import { PropertySpecsStrip } from './components/PropertySpecsStrip';
import { PropertyDescription } from './components/PropertyDescription';
import { PropertyCharacteristics } from './components/PropertyCharacteristics';
import { PropertyAmenities } from './components/PropertyAmenities';
import { PropertyBookingCard } from './components/PropertyBookingCard';
import { PropertyAgentCard } from './components/PropertyAgentCard';
import { useReservationDeLaFiche } from '@/components/bookings/useReservationDeLaFiche';
import { useAuth } from '@/context/AuthContext';
import { useChatDraft } from '@/context/ChatDraftContext';
import { usePropertyConversation } from '@/lib/queries/conversations';
import { construireBrouillonBien } from '@/lib/messages/brouillonBien';
import { peutContacterLeBien } from '@/lib/property/contactDuBien';
import { placeSurLeBien } from '@/lib/property/placeSurLeBien';
import { PropertyMobileBottomBar } from './components/PropertyMobileBottomBar';
import { PropertyMobileContact } from './components/PropertyMobileContact';
import { PropertyLocationMap } from './components/PropertyLocationMap';
import { PropertyPriceHistory } from './components/PropertyPriceHistory';
import { PropertyReviews } from './components/PropertyReviews';
import { PropertyReportButton } from './components/PropertyReportButton';
import { PropertySimilar } from './components/PropertySimilar';
import { PropertyRecentlyViewed } from './components/PropertyRecentlyViewed';
import { PropertySafetyNotice } from './components/PropertySafetyNotice';
import { PropertyVirtualTour } from './components/PropertyVirtualTour';
import { actionsDuContrat } from './components/actions-de-la-fiche';

/**
 * TCK-850 (P33.04) — les quatre dialogues se chargent à la première ouverture, pas avant le premier
 * clic : importés statiquement, ils portaient au JS initial de la fiche leur code et
 * react-day-picker (`Calendar`, `DatePicker`). Chacun n'est monté qu'une fois ouvert, puis reste
 * monté, pour que sa fermeture garde son animation.
 */
const PropertyVisitDialog = dynamic(() => import('./components/PropertyVisitDialog').then((m) => m.PropertyVisitDialog));
const PropertyReservationDialog = dynamic(() =>
  import('./components/PropertyReservationDialog').then((m) => m.PropertyReservationDialog),
);
const PropertyShareDialog = dynamic(() => import('./components/PropertyShareDialog').then((m) => m.PropertyShareDialog));
const PropertyContactMessageDialog = dynamic(() =>
  import('./components/PropertyContactMessageDialog').then((m) => m.PropertyContactMessageDialog),
);

/** Vrai dès que `open` l'a été une fois : le dialogue n'est monté, donc chargé, qu'à l'ouverture. */
function useDejaOuvert(open: boolean): boolean {
  const [ouvert, setOuvert] = useState(open);
  if (open && !ouvert) setOuvert(true);
  return ouvert || open;
}

/**
 * Le corps de la fiche — **inchangé**, seulement déplacé (TCK-335, étape 6).
 *
 * Il vivait dans `page.tsx`, qui portait `'use client'` en tête de fichier. `page.tsx` est
 * désormais un composant SERVEUR qui va chercher le bien lui-même et le passe ici en prop : ce
 * composant-ci l'acceptait **déjà** ainsi, si bien que le nombre de composants réellement
 * convertis par l'étape 6 est **zéro**.
 *
 * ⚠️ Il reste délibérément client, et ce n'est pas une concession. Un composant `'use client'`
 * EST rendu en HTML par le serveur Next — l'audit du 2026-08-21 attribuait l'absence de contenu
 * serveur à la directive, à tort. Ce qui manquait, c'était la DONNÉE : elle arrivait par
 * `useEffect` + `apiFetch`, donc après hydratation, donc jamais dans le HTML initial. Elle arrive
 * maintenant en prop. La directive, elle, est indispensable : galerie, lightbox, favoris et cinq
 * dialogues sont de l'état local.
 */
export function PropertyDetailContent({
  property,
  hrefQuartier,
  hrefVille,
  similairesInitiaux = null,
}: {
  readonly property: PropertyDetail;
  /** TCK-1483 (P103.07) — les biens similaires lus par le serveur ; `null` : le carrousel les lit. */
  readonly similairesInitiaux?: PropertyListItem[] | null;
  /** TCK-839 — cf. `PropertyBreadcrumb`. */
  readonly hrefQuartier?: string;
  /** P35.05 — cf. `PropertyBreadcrumb`. */
  readonly hrefVille?: string | null;
}) {
  const favorite = useFavorite(property.id, null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [visitOpen, setVisitOpen] = useState(false);
  const [reservationOpen, setReservationOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);
  const visitMonte = useDejaOuvert(visitOpen);
  const reservationMonte = useDejaOuvert(reservationOpen);
  const shareMonte = useDejaOuvert(shareOpen);
  const messageMonte = useDejaOuvert(messageOpen);

  /**
   * TCK-500 — « Envoyer un message » ne mène plus au même endroit selon qui clique.
   *
   *   · visiteur anonyme        → le formulaire de piste, sans compte (contact sans friction)
   *   · connecté, ≥ md          → la discussion s'ouvre SUR la fiche, brouillon pré-rempli
   *   · connecté, < md          → la messagerie pleine page, même brouillon
   *   · destinataire = soi-même → pas de bouton du tout
   *
   * La résolution sert aux deux : elle dit s'il faut proposer le bouton, ET ce qu'il ouvre. Elle
   * n'est demandée que pour un utilisateur connecté — la route est `auth:sanctum`, et cette page
   * est massivement vue par des anonymes.
   */
  const { user, isLoading } = useAuth();
  // TCK-2510 — « Réserver » ET le retour de connexion `?action=reserver` (TCK-589) : un séjour court
  // va au tunnel plein écran, dates reprises ; le dossier au mois et l'offre d'achat, à la boîte.
  const { ouvrir: ouvrirReservation, intention: intentionReservation } = useReservationDeLaFiche(
    property,
    !isLoading,
    () => setReservationOpen(true),
  );
  const chatDraft = useChatDraft();
  const { data: resolutionResponse } = usePropertyConversation(user ? property.slug : null);
  const resolution = resolutionResponse?.data ?? null;

  // TCK-3951 — le propriétaire et le personnel n'ont rien à envoyer d'ici : l'API leur refuse la demande.
  const place = placeSurLeBien(resolution);

  const tBrouillon = useTranslations('messaging.propertyDraft');
  const brouillon = construireBrouillonBien((cle, valeurs) => tBrouillon(cle, valeurs), property);

  /**
   * TCK-502 — **la personne que la fiche annonce est celle qui recevra.**
   *
   * Le repli sur `owner` couvre le seul cas où `primary_contact` peut manquer : un bien sans
   * propriétaire ni collaborateur `agent`, où le serveur rend `null`. Il ne couvre PAS une
   * clé absente — sur `public.properties.show` elle est toujours émise —, et c'est délibéré :
   * s'il fallait un jour rétablir un repli permanent vers `owner`, ce serait ce défaut-ci qui
   * reviendrait.
   */
  const destinataire = property.primary_contact ?? property.owner;

  const peutContacter = peutContacterLeBien({
    utilisateurId: user?.id ?? null,
    destinataireId: destinataire?.id,
    resolution,
  });

  function ouvrirContact(): void {
    if (user && chatDraft && resolution?.can_message) {
      chatDraft.ouvrirChatBien(resolution);
      return;
    }
    // Repli : anonyme, ou résolution pas encore arrivée, ou page rendue hors du provider.
    setMessageOpen(true);
  }

  useEffect(() => {
    recentlyViewedStorage.push(property.id);
  }, [property.id]);

  const photos = property.photos;
  // TCK-590 — l'adresse de la fiche SANS sa requête : un visiteur arrivé par un lien partagé
  // (`?utm_source=…`) ne repartage pas la source du premier.
  const pageUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : `/properties/${property.slug}`;

  function handleOpenLightbox(index: number): void {
    setLightboxIndex(index);
    setLightboxOpen(true);
  }

  return (
    <div className="pb-24 lg:pb-12">
      {/*
        ⚠ L'animation d'entrée n'enveloppe QUE le contenu, jamais la barre fixe du bas.
        `animate-fade-in-up` était déclarée `both` : le `transform` de fin restait posé, et un
        ancêtre transformé devient le bloc conteneur de tout descendant `position: fixed`.
        La barre mobile (le CTA principal sous `lg`) se rangeait alors au pied du contenu,
        à 1 988 px du haut d'un viewport de 844 — invisible. Mesuré le 2026-09-16. Elle est
        en `backwards` depuis (`globals.css`), qui rend l'élément nu une fois l'entrée jouée ;
        la règle reste : pendant l'animation, le `transform` est posé.
      */}
      <div className="animate-fade-in-up">
        {/*
          TCK-2501 — « Le prix d'abord ». Sous `md`, la photo ouvre la page (4:3, un tiers d'un écran
          de 844 px), puis prix, titre, coût d'entrée et interlocuteur — tous avant le premier
          défilement. Le prix et le coût d'entrée arrivaient à ~2 200 px, l'agent à ~2 700 : le bloc
          de réservation de bureau était rendu APRÈS le contenu (audit UX 2026-11, P1). Les deux
          galeries existaient déjà (carrousel sous `md`, mosaïque au-delà) : seul l'ordre change.
        */}
        {/* TCK-2568 — au téléphone, la fiche n'a pas la barre du site : le retour est posé sur la
            photo (maquette de la fiche, approche A) ; de `md` à `lg`, une rangée de retour.
            TCK-2503 — partager et favori l'y rejoignent sous `md` (`GestesSurPhoto`) ; à partir de
            `md`, ils restent sous le titre (`PropertyHeader`). */}
        <div className="relative">
          <EnTeteDePage
            variante="sur-photo"
            retour={{ repli: '/properties' }}
            action={
              <GestesSurPhoto
                propertyId={property.id}
                prix={property.price}
                apercu={{ title: property.title, slug: property.slug, photo: property.main_photo_url }}
                onShare={() => setShareOpen(true)}
              />
            }
          />
          <div className="md:hidden">
            <PropertyMobileGallery
              photos={photos}
              title={property.title}
              onOpenLightbox={handleOpenLightbox}
            />
          </div>
          {/* TCK-3850 — le contrat et ce qui distingue le bien, sur la photo comme sur les cartes. La
              rangée laisse sa place au compteur (à droite) et passe à la ligne vers le haut ; elle ne
              prend pas les gestes : la photo dessous s'ouvre et se fait glisser. */}
          <div
            data-slot="pastilles-sur-photo"
            className="pointer-events-none absolute bottom-3 left-3 right-20 flex flex-wrap items-center gap-1.5 md:hidden"
          >
            <PastillesDuBien property={property} surPhoto />
          </div>
        </div>

        {/* Sous `md`, le fil d'Ariane passe en fin de page (avant les biens similaires). */}
        <div className="hidden md:block max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 lg:pt-6">
          <PropertyBreadcrumb property={property} hrefQuartier={hrefQuartier} hrefVille={hrefVille} />
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <PropertyHeader
            property={property}
            onShare={() => setShareOpen(true)}
            onToggleFavorite={favorite.toggle}
            isFavorite={favorite.isFavorite}
          />
        </div>

        {/* TCK-3850 — « Assemblée » : dès `lg`, la carte de décision se pose À CÔTÉ des photos au lieu de
            les suivre. À 1280 × 900, le prix était à 717 px et « Demander une visite » à 939. */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4 lg:mt-6 grid gap-y-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_1fr] lg:gap-x-10">
          {/* `flex` et `gap`, pas `space-y` : une pièce masquée à cette largeur ne laisse pas d'écart. */}
          <div className="flex min-w-0 flex-col gap-3">
            <div className="hidden md:block">
              <PropertyGalleryMosaic photos={photos} title={property.title} onOpenLightbox={handleOpenLightbox} />
            </div>
            {/* TCK-2501 — sous `lg` : coût d'entrée, interlocuteur, canaux et action seconde. */}
            <div className="md:mt-1 lg:hidden">
              <PropertyMobileContact
                property={property}
                contact={destinataire}
                agency={property.agency}
                canMessage={peutContacter}
                onMessage={ouvrirContact}
                onRequestVisit={() => setVisitOpen(true)}
                onRequestBooking={ouvrirReservation}
                place={place}
              />
            </div>
            {/* TCK-598 (V19) — la visite virtuelle se range avec la galerie ; rien ne se charge avant
                le clic, et rien ne s'affiche sans URL. */}
            <PropertyVirtualTour
              url={property.virtual_tour_url ?? property.media_extra?.virtual_tour_url}
              title={property.title}
            />
          </div>

          {/* TCK-505 (#12) — `min-w-0`, comme la colonne principale : sans lui, un enfant de grille
              garde `min-width: auto` et tout contenu plus large que la colonne élargit la page. */}
          {/* TCK-2501 — bureau seulement : sous `lg`, la barre basse et le bloc de contact la remplacent. */}
          {/* TCK-3850 — l'ordre du DOM est celui de la lecture : photos, décision, puis le reste. Rangée après la
              colonne, la carte ne prenait le focus qu'après le plan et les avis, la page défilée. */}
          <aside className="hidden min-w-0 space-y-4 self-start lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block">
            <PropertyBookingCard
              property={property}
              contact={destinataire}
              onRequestVisit={() => setVisitOpen(true)}
              onRequestBooking={ouvrirReservation}
              onMessage={ouvrirContact}
              canMessage={peutContacter}
              place={place}
            />
            <PropertyAgentCard contact={destinataire} agency={property.agency} />
            {/* TCK-598 (V8) — hors de la carte de contact (TCK-590), juste sous elle. */}
            <PropertySafetyNotice />
          </aside>
          <div className="min-w-0 space-y-8 lg:col-start-1">
            <PropertySpecsStrip property={property} />
            <PropertyDescription description={property.description} />
            <div className="space-y-3">
              <PropertyCharacteristics property={property} />
              <PropertyReferenceEtVues property={property} className="block text-xs text-muted-foreground md:hidden" />
            </div>
            <PropertyAmenities tags={property.tags} />
            <PropertyLocationMap
              latitude={property.location.latitude}
              longitude={property.location.longitude}
              address={formatAddressShort(property.location, { fallback: property.location.full })}
            />
            <PropertyPriceHistory history={property.price_history} />
            <PropertyReviews
              slug={property.slug}
              propertyId={property.id}
              averageRating={property.average_rating}
              reviewsCount={property.reviews_count}
              ownerId={property.owner?.id ?? null}
              agencyId={property.agency?.id ?? null}
            />
            {/* Sous `lg`, la carte de contact n'est pas dans la colonne : le conseil la suit ici. */}
            <PropertySafetyNotice className="lg:hidden" />
            <div className="pt-2">
              <PropertyReportButton slug={property.slug} />
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-12 space-y-12">
          <div className="md:hidden">
            <PropertyBreadcrumb property={property} hrefQuartier={hrefQuartier} hrefVille={hrefVille} />
          </div>
          <PropertySimilar slug={property.slug} donneesInitiales={similairesInitiaux} />
          <PropertyRecentlyViewed excludeId={property.id} />
        </div>
      </div>

      <div className="lg:hidden">
        <PropertyMobileBottomBar
          property={property}
          contact={destinataire}
          canMessage={peutContacter}
          onMessage={ouvrirContact}
          onRequestVisit={() => setVisitOpen(true)}
          onRequestBooking={ouvrirReservation}
          place={place}
        />
      </div>

      <PropertyLightbox
        photos={photos}
        open={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        startIndex={lightboxIndex}
        title={property.title}
      />
      {visitMonte && place !== 'proprietaire' && (
        <PropertyVisitDialog
          property={property}
          contactName={destinataire?.name ?? null}
          open={visitOpen}
          onOpenChange={setVisitOpen}
          // TCK-2503 — location au dossier (décision 3a) : l'écran de suite mène au dossier.
          onPrepareApplication={
            place === null && actionsDuContrat(property).secondaire === 'apply'
              ? () => {
                  setVisitOpen(false);
                  setReservationOpen(true);
                }
              : undefined
          }
        />
      )}
      {reservationMonte && place === null && (
        <PropertyReservationDialog
          property={property}
          open={reservationOpen}
          onOpenChange={setReservationOpen}
          intention={intentionReservation}
        />
      )}
      {shareMonte && (
        <PropertyShareDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          property={property}
          url={pageUrl}
        />
      )}
      {messageMonte && (
        <PropertyContactMessageDialog
          slug={property.slug}
          open={messageOpen}
          onOpenChange={setMessageOpen}
          defaultMessage={brouillon}
          destinataireEstAgent={destinataire?.is_agent}
        />
      )}
    </div>
  );
}
