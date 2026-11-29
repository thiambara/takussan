import type { Locale } from '@/i18n/config';
import type { PropertyAgencyLite, PropertyDetail, PropertyOwnerLite, PropertyType, RentPeriod } from '@/types/property';

import { urlAbsolue } from './jsonld';

/**
 * Le sous-type schema.org du `mainEntity` d'une annonce, par type de bien.
 *
 * `Record<PropertyType, …>` **exhaustif à dessein** : ajouter un cas à `PropertyType` sans le
 * traduire ici fait rougir `tsc --noEmit`, ce qui vaut mieux qu'un repli muet vers un type faux.
 *
 * Les types qui ne logent personne (terrain, entrepôt, boutique, garage…) sortent en `Place` et
 * non en `Accommodation` : *« an accommodation is a place that can accommodate human beings »*.
 * Annoncer un terrain nu comme un logement serait exactement le genre d'affirmation que le
 * balisage ne doit pas porter.
 */
const SOUS_TYPE_SCHEMA: Record<PropertyType, string> = {
  apartment: 'Apartment',
  studio: 'Apartment',
  house: 'House',
  villa: 'House',
  room: 'Room',
  hotel: 'Accommodation',
  resort: 'Accommodation',
  office: 'Place',
  shop: 'Place',
  warehouse: 'Place',
  factory: 'Place',
  farm: 'Place',
  land: 'Place',
  garage: 'Place',
  parking: 'Place',
  other: 'Accommodation',
};

type Noeud = Record<string, unknown>;

/** Code d'unité UN/CEFACT du loyer, par période (P09.04, TCK-758). */
const UNITE_DE_LOYER: Record<RentPeriod, string> = {
  daily: 'DAY',
  weekly: 'WEE',
  monthly: 'MON',
  yearly: 'ANN',
};

/** `businessFunction` GoodRelations de l'offre, par contrat (P09.04, TCK-758). */
const FONCTION_COMMERCIALE = {
  sale: 'http://purl.org/goodrelations/v1#Sell',
  rent: 'http://purl.org/goodrelations/v1#LeaseOut',
} as const;

/**
 * TCK-3020 — `Offer.availability`, DÉRIVÉE du statut public du bien, jamais une constante.
 *
 * Seuls les statuts dont l'équivalent est sûr sont traduits. `pending` (« En attente » à l'écran)
 * n'en a pas : réservé ? sous offre ? en revue ? L'affirmer serait inventer — la clé est omise, comme
 * pour tout statut inconnu ou nul. Une fiche servie n'a, au 2026-11-28, que `available`, `published`
 * ou `pending` (`Property::NON_PUBLIC_STATUSES`) ; les autres cas sont écrits pour qu'un statut
 * public de plus demain ne mente pas.
 */
const DISPONIBILITE: Readonly<Record<string, string>> = {
  available: 'https://schema.org/InStock',
  published: 'https://schema.org/InStock',
  sold: 'https://schema.org/SoldOut',
  rented: 'https://schema.org/OutOfStock',
  unavailable: 'https://schema.org/OutOfStock',
  under_maintenance: 'https://schema.org/OutOfStock',
  archived: 'https://schema.org/OutOfStock',
};

/** TCK-3020 — plafond de `image` : les dix premières photos de la galerie. */
export const PHOTOS_MAX_JSONLD = 10;

/**
 * TCK-3020 — les photos de la GALERIE, dans l'ordre où elle les montre (celui de l'API), en `full`
 * — la plus grande image filigranée servie au public. Jamais `original` : pour un visiteur ce n'est
 * pas un fichier distinct, et pour un appelant autorisé ce serait le fichier source.
 */
function imagesDuBien(property: PropertyDetail): string[] | undefined {
  const photos = (property.photos ?? [])
    .map((p) => p.full)
    .filter((u): u is string => typeof u === 'string' && u !== '')
    .slice(0, PHOTOS_MAX_JSONLD);
  if (photos.length > 0) return photos;
  return property.main_photo_url ? [property.main_photo_url] : undefined;
}

/**
 * TCK-3020 — le vendeur, tel que la carte de contact l'AFFICHE (`PropertyAgentCard`) :
 *
 * · une agence (hors espace `individual`, qui n'a pas de fiche — TCK-1313) → `RealEstateAgent`
 *   avec l'URL de sa fiche ;
 * · sinon la personne de contact (`primary_contact ?? owner`, TCK-502) → `RealEstateAgent` pour un
 *   professionnel, `Person` pour un particulier (TCK-573), avec l'URL de sa fiche quand elle en a une.
 *
 * Ni téléphone ni courriel : la fiche ne les publie qu'au geste (TCK-590).
 */
function vendeur(
  agency: PropertyAgencyLite | null,
  contact: PropertyOwnerLite | null | undefined,
  locale: Locale,
): Noeud | undefined {
  if (agency && agency.kind !== 'individual' && agency.name) {
    return {
      '@type': 'RealEstateAgent',
      name: agency.name,
      url: urlAbsolue(`/agencies/${encodeURIComponent(agency.slug)}`, locale),
    };
  }
  if (!contact?.name) return undefined;
  return sansVides({
    '@type': contact.is_agent ? 'RealEstateAgent' : 'Person',
    name: contact.name,
    url: contact.slug ? urlAbsolue(`/agents/${encodeURIComponent(contact.slug)}`, locale) : undefined,
  });
}

/** Retire les clés `undefined` — un JSON-LD ne doit porter que ce qu'on sait vraiment. */
function sansVides(noeud: Noeud): Noeud {
  return Object.fromEntries(Object.entries(noeud).filter(([, v]) => v !== undefined));
}

/**
 * Données structurées d'une fiche de bien — `RealEstateListing` (TCK-335, étape 6).
 *
 * ⚠️ **Jamais `Product`.** Les règles Google réservent le balisage produit aux produits vendus ;
 * l'employer sur une annonce immobilière expose le domaine à une action manuelle « balisage
 * trompeur ». `RealEstateListing` est un sous-type de page (`SearchResultsPage` → `WebPage`), et
 * c'est son `mainEntity` qui porte le bien lui-même.
 *
 * **Le prix voyage en `Offer`, sous `offers` de la page** (décision du porteur, P09.04, TCK-758,
 * qui remplace le refus de `Offer` de TCK-335) : `PriceSpecification` n'est définie ni sur
 * `Accommodation` ni sur `Place`, et un loyer sans contrat ni période ressemblait à un prix de
 * vente. L'`Offer` dit le contrat (`businessFunction` `Sell` ou `LeaseOut`) et, pour une
 * location, le prix par période (`UnitPriceSpecification`, `unitCode` UN/CEFACT).
 *
 * Un `Place` (terrain, bureau, parking…) ne porte ni chambres, ni salles d'eau, ni surface, ni
 * année : schema.org ne les définit que sur `Accommodation`.
 *
 * ### Trois pièges, tous déjà payés ailleurs dans ce dépôt
 *
 * 1. **`price` reste DÉCIMAL — jamais ×100.** Le facteur 100 est le principe non négociable n°3
 *    du dépôt, et il vit *à la frontière du driver de paiement*, nulle part ailleurs : le XOF n'a
 *    pas de sous-unité. Un prix de 45 000 000 F multiplié ici afficherait 4,5 milliards.
 * 2. **`geo` est OMIS quand une coordonnée manque.** `latitude`/`longitude` sont
 *    `number | null` (`types/property.ts`), et la fiche en production les a nulles. Le réflexe
 *    `String(null)` a déjà produit littéralement « null » dans la `<meta description>` de cette
 *    même page (dette signalée dans l'ancien `layout.tsx`) ; on ne le recommet pas en JSON-LD, où
 *    une coordonnée fausse est pire qu'une coordonnée absente.
 * 3. **`priceCurrency` par défaut `XOF`**, la devise du catalogue, quand l'API ne la précise pas.
 */
export function jsonLdRealEstateListing(property: PropertyDetail, locale: Locale): Noeud {
  // ⚠️ **ABSOLUE et PRÉFIXÉE de la langue, depuis TCK-435.** Elle valait `/properties/<slug>` :
  // une URL relative dans un JSON-LD est résolue contre l'URL du DOCUMENT, donc, sur
  // `/fr/properties/x`, elle désignait `https://hôte/properties/x` — qui rend **307** depuis
  // TCK-434. Le balisage annonçait une redirection comme identité du bien.
  const url = urlAbsolue(`/properties/${encodeURIComponent(property.slug)}`, locale);
  const { latitude, longitude } = property.location;

  const geo =
    latitude !== null && longitude !== null
      ? { '@type': 'GeoCoordinates', latitude, longitude }
      : undefined;

  const sousType = SOUS_TYPE_SCHEMA[property.type];
  const logement = sousType !== 'Place';

  const bien = sansVides({
    '@type': sousType,
    name: property.title,
    description: property.description ?? undefined,
    url,
    image: imagesDuBien(property),
    address: sansVides({
      '@type': 'PostalAddress',
      streetAddress: property.location.street ?? undefined,
      addressLocality: property.location.city ?? undefined,
      addressRegion: property.location.region ?? undefined,
      postalCode: property.location.postal_code ?? undefined,
      addressCountry: property.location.country ?? undefined,
    }),
    geo,
    ...(logement
      ? {
          numberOfBedrooms: property.bedrooms ?? undefined,
          numberOfBathroomsTotal: property.bathrooms ?? undefined,
          floorSize:
            property.area !== null
              ? { '@type': 'QuantitativeValue', value: property.area, unitCode: 'MTK' }
              : undefined,
          yearBuilt: property.year_built ?? undefined,
        }
      : {}),
  });

  // Décimal, tel que l'API l'émet. Cf. le piège n°1 du docblock.
  const price = property.price;
  const priceCurrency = property.currency ?? 'XOF';
  const offre = sansVides({
    '@type': 'Offer',
    price,
    priceCurrency,
    businessFunction: property.contract_type ? FONCTION_COMMERCIALE[property.contract_type] : undefined,
    availability:
      property.status && Object.hasOwn(DISPONIBILITE, property.status) ? DISPONIBILITE[property.status] : undefined,
    seller: vendeur(property.agency, property.primary_contact ?? property.owner, locale),
    priceSpecification:
      property.contract_type === 'rent' && property.rent_period
        ? {
            '@type': 'UnitPriceSpecification',
            price,
            priceCurrency,
            unitCode: UNITE_DE_LOYER[property.rent_period],
          }
        : undefined,
  });

  return sansVides({
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: property.title,
    url,
    datePosted: property.published_at ?? undefined,
    mainEntity: bien,
    offers: offre,
  });
}
