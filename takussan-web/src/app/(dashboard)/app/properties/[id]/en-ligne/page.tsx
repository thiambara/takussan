import type { Metadata } from 'next';

import { getLocale, getTranslations } from 'next-intl/server';

import { getMeAction } from '@/app/actions/auth';
import { CoqueDEntree } from '@/components/entree/CoqueDEntree';
import { libellesDeLaCoque } from '@/components/entree/libelles-de-la-coque';
import { AnnonceEnLigne, type AnnonceEnLigneDonnees } from '@/components/publication/AnnonceEnLigne';
import { RenvoiVersLaFiche } from '@/components/publication/RenvoiVersLaFiche';
import { PROPERTY_ENUM_NAMESPACES, enumLabel } from '@/components/property-form/options';
import { hrefLocalise } from '@/i18n/navigation';
import type { Locale } from '@/i18n/config';
import { capacitesDuProfilActif } from '@/lib/access/pages-admin-server';
import { origineSite } from '@/lib/config-publique';
import { lireBienDuRendu } from '@/lib/detail/ressource-de-detail';
import { propertyTypeValues } from '@/lib/schemas/property';
import { etatDeLAnnonce } from '@/lib/publication/annonce-en-ligne';
import { getToken } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('property.wizard.enLigne');
  return { title: t('metaTitre') };
}

export const dynamic = 'force-dynamic';

/**
 * TCK-2602 — `/app/properties/{id}/en-ligne` : « Votre annonce est en ligne », la sortie de la
 * publication d'un espace particulier (`individual`), depuis `/publish` (TCK-2601) comme depuis
 * `/app/properties/new`. L'assistant y mène au lieu du toast et de la fiche.
 *
 * ## Une route, et non un état de l'assistant
 *
 * L'écran survit au rechargement et au retour arrière : un état de l'assistant mourait avec lui
 * (rechargé, il rouvrait un assistant vide). Il lit le bien publié — la lecture mémoïsée que le
 * `layout.tsx` du segment a déjà faite (`lireBienDuRendu`), aucune requête de plus — plutôt que de
 * croire ce que l'assistant lui aurait passé.
 *
 * ## Plein écran, dans la coque d'entrée
 *
 * La route est plein écran (`components/layout/plein-ecran.ts`) : `AppShell` n'y rend ni barre ni
 * colonne, et la page monte la coque des écrans d'entrée (TCK-2598) — la marque seule au téléphone,
 * « Aller à mon espace » à droite de la barre au bureau, comme la maquette `app-entree-publier` a-8.
 * `absolute inset-0` : la page sort du rembourrage de `<main>` (cf. `properties/new/page.tsx`).
 *
 * ⚠ Un bien que l'écran ne sert pas mène à sa fiche par `RenvoiVersLaFiche`, côté client : sous le
 * `loading.tsx` du segment, un `redirect()` de page répondrait 200 puis naviguerait, ce que la garde
 * `etats-de-route` (TCK-426) refuse. Ce n'est pas une garde d'accès — l'API l'est.
 */
export default async function Page({ params }: { readonly params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = await getToken();
  // Inatteignable : le layout du segment a refusé l'absence de jeton (cf. `[id]/page.tsx`).
  if (!token) return null;

  const bien = await lireBienDuRendu(token, Number(id));
  const etat = etatDeLAnnonce(bien);
  // Pas de `redirect()` sous le `loading.tsx` du segment (TCK-426) : le renvoi se fait côté client.
  if (etat === null) return <RenvoiVersLaFiche href={`/app/properties/${bien.id}`} />;

  const [utilisateur, capacites, locale, libelles, tType] = await Promise.all([
    getMeAction(),
    capacitesDuProfilActif(),
    getLocale(),
    libellesDeLaCoque(),
    getTranslations(PROPERTY_ENUM_NAMESPACES.type),
  ]);

  // Le front possède le texte affiché (TCK-351) : l'API n'émet que le code `type`.
  const typeLibelle = bien.type ? enumLabel(tType, propertyTypeValues, bien.type) : '';
  const urlPublique = bien.slug ? `${origineSite()}${hrefLocalise(`/properties/${bien.slug}`, locale as Locale)}` : null;
  // Les visiteurs écrivent sur WhatsApp au numéro VÉRIFIÉ que l'auteur a déclaré WhatsApp (feuille de compte) ;
  // les demandes, elles, n'arrivent que dans l'espace : `lead.received` n'est pas mobile (TCK-3304).
  const numeroWhatsApp = utilisateur.phone && utilisateur.phone_verified_at && utilisateur.phone_whatsapp ? utilisateur.phone : null;
  const photo = bien.photos?.[0]?.preview ?? bien.main_photo_url ?? null;

  const annonce: AnnonceEnLigneDonnees = {
    id: bien.id,
    titre: bien.title,
    reference: bien.reference_number,
    etat,
    type: bien.type,
    typeLibelle,
    contrat: bien.contract_type,
    periode: bien.rent_period,
    prix: bien.price,
    devise: bien.currency,
    quartier: bien.location?.quarter ?? null,
    ville: bien.location?.city ?? null,
    meuble: bien.furnished,
    surface: bien.area,
    etage: bien.floor_number ?? null,
    entree: bien.entry_cost?.total ?? null,
    photo,
    nombrePhotos: bien.photos?.length ?? 0,
    urlPublique,
  };

  return (
    <div className="absolute inset-0">
      <CoqueDEntree libelles={libelles}>
        <AnnonceEnLigne annonce={annonce} numeroWhatsApp={numeroWhatsApp} peutBooster={(capacites ?? []).includes('boost.spend')} />
      </CoqueDEntree>
    </div>
  );
}
