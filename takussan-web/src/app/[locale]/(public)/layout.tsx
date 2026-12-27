import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { IntlProvider } from '@/i18n/IntlProvider';
import { messagesPour } from '@/i18n/messages';
import { CompareProvider } from '@/context/CompareContext';
import { CompareFloatingBar } from '@/components/compare/CompareFloatingBar';
import { BarreDOngletsPublique } from '@/components/navigation-publique/BarreDOngletsPublique';
import { RepriseDeLAlerte } from '@/components/favorites/RepriseDeLAlerte';
import { ToastProvider, Toaster } from '@/components/ui/toast';
import { RetenirArrivee } from '@/components/shared/RetenirArrivee';
import { EnregistrerServiceWorker } from '@/components/shared/EnregistrerServiceWorker';
// Core Web Vitals des visiteurs, sans identifiant (TCK-3025, ADR-0141 § 6).
import { SignauxWebDesVisiteurs } from '@/components/shared/SignauxWebDesVisiteurs';
import { isLocale } from '@/i18n/config';
import { DonneesStructurees } from '@/lib/jsonld';
import { jsonLdOrganisation, jsonLdSiteWeb } from '@/lib/jsonld-site';
// `og:locale` de chaque langue servie (TCK-759) — partagé avec les fiches et profils (TCK-3023).
import { LOCALE_OPEN_GRAPH } from '@/lib/partage/locale-open-graph';
// Mesure d'audience sans cookie (TCK-3024, ADR-0141 § 6) — clés d'exécution du serveur, absentes = rien.
import { MesureAudience } from '@/components/shared/MesureAudience';
import { configurationMesureAudience } from '@/lib/mesure-audience/configuration';
import { origineSite } from '@/lib/alternates';

type LocaleParams = { readonly params: Promise<{ locale: string }> };

/**
 * Public route group layout.
 *
 * Wraps all marketing/landing routes (home, property listing, property
 * detail, contact, etc.). Public pages render their own domain-specific
 * chrome (the marketing `Navbar` with search + category rail, the marketing
 * `Footer`) — this layout is intentionally transparent so each page stays
 * free to build its own top-level composition.
 *
 * Wraps children in:
 * - `ToastProvider` + `Toaster` — feedback surface (TCK-082 "max 4" toast).
 * - `CompareProvider` + `CompareFloatingBar` — the property comparator
 *   selection store (TCK-082). The floating bar is rendered here so it
 *   follows the user across every public page ; sous `lg`, une pastille
 *   « Comparer N » au-dessus de la barre d'onglets (TCK-2493).
 * - `BarreDOngletsPublique` — la barre d'onglets du téléphone (TCK-2493,
 *   ADR-0091), dont les cases suivent le profil connecté.
 *
 * i18n (TCK-337) : ce layout est une FRONTIÈRE de dictionnaire. Il sert les espaces du groupe
 * `(public)` que le socle racine ne sert pas, et non les 60 espaces de noms du produit :
 * `IntlProvider` les ajoute au dictionnaire du parent (amendement d'ADR-0022 du 2026-10-25). La
 * table est dérivée du graphe d'imports par `scripts/check-i18n-namespaces.mjs`.
 * C'est une frontière À SECTIONS (règle E, P69.05) : elle ne sert que sa coque — l'accueil, la
 * navbar et le footer. Une section qui lit davantage (fiche, liste, agences, agents,
 * réservations, paiement, partage, pages légales) monte sa propre frontière.
 *
 * SEO : indexable par défaut, SANS clé `robots` (TCK-915, P09.08) : `index, follow` est la valeur
 * par défaut des moteurs, et déclarée ici elle s'ajoutait au `noindex` que Next pose sur une page
 * `notFound()`. Une page qui ne doit pas être indexée le déclare elle-même.
 *
 * i18n d'URL (TCK-434, ADR-0026) : ce groupe vit sous `src/app/[locale]/`. La langue est le premier
 * segment du chemin, TOUJOURS présent — `/fr/properties/<slug>`, `/en/…`, `/wo/…` — et elle ne
 * l'est QUE sur cette surface : la console (`/app`, `/super-admin`), `/auth`,
 * `/onboarding`, `/publish` et le BFF `/api/**` gardent leurs URL et lisent le cookie.
 */
export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('meta.home');
  return {
    title: {
      template: '%s — Takussan',
      default: t('title'),
    },
    description: t('description'),
    // Aperçu de partage par défaut (TCK-759, P09.03). Ni titre ni description : Next reprend
    // ceux de la page (`inheritFromMetadata`), quand un titre posé ici serait celui de l'accueil
    // partout. Ni `url` : le layout ne connaît pas le chemin. L'image vient d'`opengraph-image.tsx`,
    // et une page qui déclare son propre `openGraph` remplace celui-ci en entier.
    openGraph: { type: 'website', siteName: 'Takussan', locale: LOCALE_OPEN_GRAPH[locale] },
    twitter: { card: 'summary_large_image' },
  };
}

export default async function PublicLayout({
  children,
  params,
}: LocaleParams & { children: React.ReactNode }) {
  // ⚠️ **`[locale]` est un segment DYNAMIQUE : il accepte n'importe quoi.** Sans cette garde,
  // `/zz/properties` rendrait la page publique entière en français sous une URL qui annonce une
  // langue inexistante — une page indexable de plus par valeur inventée. `notFound()` est le
  // comportement juste : cette URL n'existe pas.
  //
  // `setRequestLocale` double l'en-tête posé par `src/proxy.ts` : si le proxy ne tourne pas (son
  // `matcher` évolue, un rendu statique le contourne), la langue reste celle de l'URL.
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const mesure = configurationMesureAudience();

  return (
    <IntlProvider messages={await messagesPour('[locale]/(public)')}>
      {/*
        `Organization` et `WebSite` — TCK-435 · AC5, ÉMIS ICI ET NULLE PART AILLEURS.

        Un layout est rendu exactement une fois par page : c'est la seule structure qui garantisse
        l'unicité sans convention. Les poser dans la `Navbar` ou le `Footer` les dupliquerait sur
        toute page qui monte les deux — c'est le mode de défaillance que l'AC nomme.
      */}
      <DonneesStructurees donnees={jsonLdOrganisation(locale)} />
      <DonneesStructurees donnees={jsonLdSiteWeb(locale)} />
      <RetenirArrivee />
      <EnregistrerServiceWorker />
      <SignauxWebDesVisiteurs />
      {/* TCK-3024 — le composant décide page par page : jamais sous une page à jeton ni hors du groupe. */}
      {mesure && (
        <MesureAudience src={mesure.src} siteId={mesure.siteId} domaine={new URL(origineSite()).hostname} />
      )}
      <ToastProvider>
        <CompareProvider>
          {children}
          <CompareFloatingBar />
          {/* TCK-2493 (ADR-0091) — la barre d'onglets du téléphone, sur toutes les pages du groupe
              qui ne portent pas déjà une couche d'action en bas (`porteLaBarrePublique`). */}
          <BarreDOngletsPublique />
          {/* TCK-4083 — l'alerte commencée avant la connexion se rouvre au retour. */}
          <RepriseDeLAlerte />
          <Toaster />
        </CompareProvider>
      </ToastProvider>
    </IntlProvider>
  );
}
