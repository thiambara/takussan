import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';

import { isLocale } from '@/i18n/config';

import { ErrorState } from '@/components/feedback';
import { Footer } from '@/components/home/Footer';
import { Navbar } from '@/components/home/Navbar';
import { NavbarSpacer } from '@/components/home/NavbarSpacer';
import { BarreDOngletsPublique } from '@/components/navigation-publique/BarreDOngletsPublique';
import { alternatesPubliques } from '@/lib/alternates';
import { ESPACES_DES_LIBELLES_DE_BIEN, libelleDeBien } from '@/lib/biens/libelles-de-bien';
import { resumePourMeta } from '@/lib/resume-pour-meta';
import { LOCALE_OPEN_GRAPH } from '@/lib/partage/locale-open-graph';
import { DonneesStructurees } from '@/lib/jsonld';
import { jsonLdFilDAriane, maillonsDeFiche } from '@/lib/fil-d-ariane';
import { hrefDeLaVille, hrefDuQuartier } from '@/lib/fil-d-ariane-quartier';
import { resoudreLieuDuBien } from '@/lib/queries/places';
import { jsonLdRealEstateListing } from '@/lib/jsonld-property';
import { getBiensSimilaires, getEtatDuBien, getProperty } from '@/lib/queries/public-property';

import { PropertyDetailContent } from './PropertyDetailContent';
import { bienRetire, estRetire } from './bien-retire';
import { CompteurDeVue } from './components/CompteurDeVue';
import { CONTENU_PRINCIPAL_ID } from '@/components/shared/contenu-principal';

type Props = {
  readonly params: Promise<{ slug: string }>;
};

/**
 * ⚠️ **`generateMetadata` vivait dans un `layout.tsx` passe-plat** (`export default … => children`),
 * supprimé par TCK-335. Le layout n'existait que pour tenir cette fonction à un endroit où la page,
 * cliente, ne pouvait pas la porter. La page est serveur : la raison a disparu avec elle.
 *
 * Les deux appels à `getProperty` — celui-ci et celui de la page — **ne font qu'un aller-retour** :
 * `cache()` de React mémoïse pour la durée du rendu. L'ancienne chaîne en faisait deux, dont un
 * jeté (le layout récupérait le bien pour le `<title>` puis l'abandonnait, et le navigateur le
 * redemandait après hydratation).
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const brut = await getLocale();
  const locale = isLocale(brut) ? brut : 'fr';
  const resultat = await getProperty(slug, locale);

  // ⚠️ **Cet appel ne porte AUCUN code HTTP** — c'est le `notFound()` du CORPS DE PAGE qui le
  // porte. La mesure de TCK-335 (2026-08-21) portait sur une sonde qui appelait `notFound()`
  // AUX DEUX endroits : elle n'avait jamais séparé leurs effets. Désagrégé le 2026-08-28 —
  //     generateMetadata seul → 200  |  corps seul → 404  |  les deux → 404
  // Ce que le corps produit ne survit qu'en l'absence de TOUTE frontière de suspension au-dessus
  // de lui ; c'est `[locale]/(public)/__tests__/pas-de-frontiere-de-suspension.test.ts` qui le
  // verrouille. Cette ligne reste parce qu'elle est PORTEUSE POUR LES TYPES : `notFound()` rend
  // `never` et retire `introuvable` de l'union avant la lecture de `resultat.bien`.
  //
  // TCK-598 (V10) — avant le 404, l'état : un bien loué, vendu ou retiré a sa page, non indexable.
  // L'API rend 404 sur `/status` pour tout bien qui n'a jamais été une annonce publique.
  if (resultat.etat === 'introuvable') {
    const etat = await getEtatDuBien(slug, locale);
    if (estRetire(etat)) {
      // L'objet est rendu SUR PLACE, pas par une fonction d'aide : `canonique-de-chaque-page.test.ts`
      // ne juge que les objets littéraux, et un appel lui serait opaque.
      const tRetire = await getTranslations('propertyRetired');
      return {
        title: tRetire(`title.${etat.state}`),
        description: tRetire('metaDescription'),
        robots: { index: false, follow: true },
      };
    }
    if (etat === null) notFound();
  }

  // `introuvable` qui arrive ici : `/status` dit le bien SERVI alors que la fiche vient de rendre
  // 404 — une course entre les deux appels. Le bien existe : on ne dit pas qu'il est introuvable.
  if (resultat.etat !== 'trouve') {
    // ⚠️ **`robots: { index: false }`, et c'est le cœur du correctif.** Mesuré en production le
    // 2026-08-21 : la fiche `/properties/studio-meuble-a-parcelles-assainies-5Kyslt` répondait
    // **200** avec `<title>Bien introuvable</title>`, sans `<h1>` ni JSON-LD — un soft-404 offert
    // à l'indexation, sur toute la surface du catalogue.
    //
    // Le cas `introuvable` sort désormais en VRAI 404 (ci-dessus). Celui-ci reste une 200, parce
    // qu'on ne sait PAS que le bien n'existe pas — l'API n'a simplement pas répondu — mais il ne
    // s'offre plus à l'index, et il ne prétend plus que le bien est introuvable.
    const t = await getTranslations('meta.propertyUnavailable');
    return {
      title: t('title'),
      description: t('description'),
      robots: { index: false },
    };
  }

  const property = resultat.bien;

  // Bare title — the (public) layout's title.template adds the
  // "— Takussan" suffix exactly once (TCK-166). Social cards keep the
  // full app name explicitly since they don't go through the template.
  const title = property.title;
  const socialTitle = `${property.title} — Takussan`;
  const tMeta = await getTranslations('meta.property');
  // TCK-351 — le type se traduit par le dictionnaire du front : l'API n'émet plus `type_label`.
  const tType = await getTranslations(ESPACES_DES_LIBELLES_DE_BIEN.type);
  // `quarter` et `city` sont `string | null`. Le gabarit qui occupait cette place avant TCK-292
  // rendait littéralement « null » quand ils l'étaient, et TCK-292 a reproduit le défaut à
  // l'identique plutôt que de le réparer en passant. **Il est réparé ici** : un repli qui n'a pas
  // de lieu à donner n'en invente pas, il n'en met pas.
  // TCK-915 (P09.08) — coupée au mot, et une description vide prend le repli.
  const description =
    resumePourMeta(property.description) ??
    tMeta('descriptionFallback', {
      type: libelleDeBien(tType, 'type', property.type) ?? '',
      quarter: property.location.quarter ?? '',
      city: property.location.city ?? '',
    });
  return {
    title,
    description,
    // Canonique + hreflang — ADR-0026 §1, TCK-433. C'est l'objectif utilisateur de TCK-434 rendu
    // vérifiable : un lien partagé porte sa langue, et les deux autres versions de LA MÊME fiche
    // sont nommées. La canonique désigne cette fiche-ci, dans la langue servie : une fiche n'a pas
    // de variante d'URL à replier, mais sans canonique explicite Next n'en émet aucune.
    alternates: alternatesPubliques(`/properties/${slug}`, locale),
    // TCK-3023 — ni `images` ici ni en `twitter` : `opengraph-image.tsx` voisin rend la carte du bien
    // (prix, quartier, photo) et Next la pose en `og:image` comme en `twitter:image`. Cet objet
    // REMPLACE celui du layout public : il repose donc `siteName` et `og:locale`, que la fiche perdait.
    openGraph: {
      title: socialTitle,
      description,
      type: 'website',
      siteName: 'Takussan',
      locale: LOCALE_OPEN_GRAPH[locale],
    },
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description,
    },
  };
}

/*
 * ⚠️ `scriptJsonLd` vivait ICI, en copie privée (TCK-335). Il est passé dans `@/lib/jsonld`
 * (TCK-435) : trois surfaces de plus émettent désormais du JSON-LD, et un échappement recopié
 * quatre fois est un échappement qu'on oublie une fois. Un `</script>` oublié n'est pas un
 * balisage invalide — c'est une balise HTML fermée au milieu du document.
 */

/**
 * L'API n'a pas répondu — **et on ne dit surtout pas que le bien n'existe pas.**
 *
 * C'est la distinction que l'ancien `try { … } catch { return null }` effaçait : il rendait
 * « Bien introuvable » pour une API éteinte comme pour un slug supprimé, c'est-à-dire une
 * affirmation fausse servie en HTTP 200.
 *
 * ⚠️ Une FONCTION qui rend du JSX, et non un composant asynchrone. Un composant `async` imbriqué
 * dans l'arbre rendu n'est rendu que par le moteur serveur ; le laisser tel quel rendrait cette
 * branche — la seule qui compte ici — non testable sous jsdom.
 */
async function bienIndisponible() {
  const t = await getTranslations('propertyDetail');

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
      <h1 className="text-2xl sm:text-3xl font-bold text-foreground mb-6">{t('unavailableTitle')}</h1>
      <ErrorState message={t('unavailableBody')} />
    </div>
  );
}

export default async function PropertyDetailPage({ params }: Props) {
  const { slug } = await params;
  const brut = await getLocale();
  const locale = isLocale(brut) ? brut : 'fr';
  const resultat = await getProperty(slug, locale);

  // Un 404 amont produit un VRAI 404 — statut compris — sauf si le bien a été une annonce publique
  // et ne l'est plus (TCK-598, V10) : il a alors sa page, en 200 + `noindex` (cf. `bien-retire.tsx`).
  // `getEtatDuBien` est mémoïsé : `generateMetadata` et la page font UN appel à `/status`.
  if (resultat.etat === 'introuvable') {
    const etat = await getEtatDuBien(slug, locale);
    if (etat === null) notFound();
    if (estRetire(etat)) {
      return (
        <>
          {/* TCK-2568 — le bien retiré garde la barre du site ET la barre d'onglets au téléphone
              (maquette des erreurs, « Bien retiré ») : son chemin est celui d'une fiche, qui n'a ni
              l'une ni l'autre. */}
          <Navbar auTelephone="barre-du-site" />
          <NavbarSpacer auTelephone="barre-du-site" />
          <main id={CONTENU_PRINCIPAL_ID} tabIndex={-1} className="focus:outline-none">{await bienRetire(etat)}</main>
          <Footer />
          <BarreDOngletsPublique presente />
        </>
      );
    }
  }

  // TCK-839 (P35.01) — le maillon de quartier pointe vers sa page canonique s'il est indexable dans
  // sa ville ; P35.05 — celui de la ville vers la canonique contrat × ville, si la ville atteint le
  // seuil de sa page. Domaines PARTAGÉS, en cache de données (une heure) : aucun appel propre au
  // visiteur.
  const lieu = resultat.etat === 'trouve' ? resultat.bien.location : null;
  // TCK-1483 (P103.07) — les similaires, lus EN MÊME TEMPS que les domaines du fil : le HTML porte
  // leurs liens. `null` sur une panne : le carrousel les demande alors au navigateur.
  // TCK-3028 — les maillons de lieu visent les pages `/places/…` que l'API déclare indexables (cache de données
  // partagé). Le lieu se lit par les slugs que l'API rend (`location.place`, référentiel : homonyme suffixé, quartier
  // fusionné vers sa cible) ; seule une adresse sans ville rattachée (`place: null`) retombe sur ses noms.
  const [lieuDuFil, similaires] = await Promise.all([
    resultat.etat === 'trouve' && lieu ? resoudreLieuDuBien(lieu) : null,
    resultat.etat === 'trouve' ? getBiensSimilaires(slug, locale) : null,
  ]);
  const hrefQuartier = resultat.etat === 'trouve' ? hrefDuQuartier(resultat.bien, lieuDuFil) : undefined;
  const hrefVille = resultat.etat === 'trouve' ? hrefDeLaVille(resultat.bien, lieuDuFil) : undefined;

  const corps =
    resultat.etat !== 'trouve' ? (
      await bienIndisponible()
    ) : (
      <>
        <DonneesStructurees donnees={jsonLdRealEstateListing(resultat.bien, locale)} />
        {/*
          Le fil d'Ariane BALISÉ (TCK-435 · AC1) — mêmes maillons, même ordre que celui affiché
          par `PropertyBreadcrumb`, parce que les deux appellent `maillonsDeFiche`. Le traducteur
          est celui du serveur ; le composant passe le sien, côté client.
        */}
        <DonneesStructurees
          donnees={jsonLdFilDAriane(
            maillonsDeFiche(resultat.bien, await getTranslations('propertyDetail'), hrefQuartier, hrefVille),
            locale,
          )}
        />
        <PropertyDetailContent
          property={resultat.bien}
          hrefQuartier={hrefQuartier}
          hrefVille={hrefVille}
          similairesInitiaux={similaires}
        />
        <CompteurDeVue slug={resultat.bien.slug} />
      </>
    );

  // TCK-2568 — une fiche servie n'a pas la barre du site au téléphone (son retour est sur la photo) ;
  // une fiche indisponible (panne de l'API) ouvre sur la barre de MARQUE, comme l'écran « Erreur
  // serveur » de la maquette (Erreurs A).
  const auTelephone = resultat.etat === 'trouve' ? undefined : 'marque';

  return (
    <>
      <Navbar auTelephone={auTelephone} />
      <NavbarSpacer auTelephone={auTelephone} />
      {/* TCK-895 (P31.02) — le repère du contenu, posé ici et non dans `PropertyDetailContent`. */}
      <main id={CONTENU_PRINCIPAL_ID} tabIndex={-1} className="focus:outline-none">{corps}</main>
      <Footer />
    </>
  );
}
