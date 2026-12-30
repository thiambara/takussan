import { ipDuVisiteur, sautsDeConfiance, urlApiServeur } from '@/lib/api';
import { ORIGINE_PRODUCTION, origineSite } from '@/lib/config-publique';
import { AUTH_COOKIE_NAME, ENTETE_ADRESSE_DEMANDEE } from '@/lib/constants';
import { IMPERSONATION_REPRISE, sessionSansJeton } from '@/lib/impersonation';
import { segmentDeSlug } from '@/lib/slug-de-bien';
import { destinationInterne } from '@/lib/redirection-interne';
import { COOKIE_DE_LIAISON, pageDeLiaison } from '@/lib/retour-de-liaison';
import type { LieuDto } from '@/lib/places/lieux';
import { type LectureDeLieu, cibleDeLAncienneUrl, cibleDuQuartierFusionne } from '@/lib/places/redirections';
import { LOCALE_COOKIE_MAX_AGE, LOCALE_COOKIE_NAME, type Locale } from '@/i18n/config';
import { cheminLocalise, decouperLocale, estCheminLocalisable, localeDeRepli } from '@/i18n/routing';
import { estCheminDeGuide, estLangueDeGuide } from '@/lib/guides/langues';
import { estCheminDeLIndice, estLangueDeLIndice } from '@/lib/indice/indice';
import { NextRequest, NextResponse } from 'next/server';

/**
 * L'en-tête par lequel next-intl transporte la langue du serveur de routage jusqu'à
 * `getRequestConfig({ requestLocale })` (`next-intl/dist/…/shared/constants.js` :
 * `HEADER_LOCALE_NAME`).
 *
 * ⚠ C'est une constante INTERNE de next-intl, que le paquet n'exporte pas. Elle est donc recopiée
 * ici — et `src/i18n/__tests__/entete-locale-next-intl.test.ts` la relit dans `node_modules` à
 * chaque exécution. Sans cette garde, une montée de version qui la renommerait ne casserait rien de
 * visible : la langue retomberait simplement sur le cookie, et `/en/properties/x` se remettrait à
 * rendre du français — le défaut d'origine, restauré en silence par une mise à jour de routine.
 */
export const ENTETE_LOCALE_NEXT_INTL = 'X-NEXT-INTL-LOCALE';

/**
 * Le garde de route de Next 16 — `proxy.ts` est le nouveau nom de `middleware.ts`.
 *
 * Il porte deux règles qui n'ont rien à voir l'une avec l'autre et qui doivent pourtant tenir dans
 * le même fichier, parce que Next n'en exécute qu'un :
 *
 *   1. la garde d'authentification (`/app` exige un jeton ; `/auth` le refuse) ;
 *   2. le schéma d'URL de la langue ([ADR-0026](../../docs/adr/0026-la-langue-est-un-segment-d-url-sur-la-surface-publique.md)).
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * ⚠️ L'EXPORT DE CONFIGURATION S'APPELLE `config`, ET RIEN D'AUTRE
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Ce fichier exportait `proxyConfig`, avec un `matcher` restreint à `/app`, `/admin`, `/auth`. Next
 * **ne le lisait pas** : il n'extrait la configuration que d'un export nommé `config`
 * (`node_modules/next/dist/build/analysis/get-page-static-info.js` :
 * `extractExportedConstValue(ast, 'config')` ; `proxyConfig` n'apparaît nulle part dans le paquet).
 *
 * Le proxy tournait donc sur TOUT. Mesuré le 2026-08-27 en l'instrumentant d'un en-tête et en
 * interrogeant un `next dev` :
 *
 *     /             → 200  x-mesure-proxy: /
 *     /properties   → 200  x-mesure-proxy: /properties
 *     /api/auth/me  → 401  x-mesure-proxy: /api/auth/me
 *     /favicon.ico  → 200  x-mesure-proxy: /favicon.ico
 *
 * *Un `matcher` qu'aucun outil ne lit n'est pas une restriction, c'est une croyance* — et TCK-434 a
 * failli être écrit sur elle : son énoncé conclut du `matcher` que « le proxy ne voit aucune route
 * publique ». Le nom est corrigé ici, ce qui rend le `matcher` réellement appliqué pour la première
 * fois : il EXCLUT désormais `/api`, les ressources internes de Next et les fichiers servis tels
 * quels — trois surfaces sur lesquelles ce fichier n'a rien à faire.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const reponse = await router(request);
  if (origineSite() !== ORIGINE_PRODUCTION) reponse.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return reponse;
}

/**
 * TCK-3022 (ADR-0141 § 4) — un bien sorti du public depuis plus de 30 jours répond **410**, avec
 * le corps de sa page « plus disponible » (biens similaires, recherche du quartier) ; avant, la même
 * page en 200 `noindex`.
 *
 * ⚠ **Pourquoi ici, et pas dans la page** : l'App Router ne rend depuis une page que 404, 403 et 401
 * (`bien-retire.tsx`). Le proxy, lui, peut poser le statut de la réponse SANS en changer le corps :
 * `NextResponse.next({ status: 410 })` laisse la page se rendre — `bienRetire` inchangée, `noindex`
 * compris — et sort en 410. Mesuré le 2026-11-28 sur Next 16.4.6, `next dev` ET `next build` +
 * `next start`, page de sonde : 410, corps de la page présent. (Un `rewrite` avec statut aussi ; un
 * gestionnaire de route aurait dû refaire tout le rendu de la page à la main.)
 *
 * Le coût : la décision demande l'API. Elle n'est posée que sur un DOCUMENT de fiche — ni requête
 * RSC, ni préchargement de carte —, par `/status?similar=0` (deux requêtes SQL, sans moteur de
 * recherche), et mémoïsée {@link DUREE_DU_SOUVENIR_MS} par processus. Le prix de la mémoire : un bien
 * remis en ligne peut encore répondre 410 jusqu'à cinq minutes (AC2, accepté), comme la fiche
 * elle-même attend sa revalidation. Toute panne, tout délai, tout statut inattendu laisse passer :
 * on ne dit jamais « parti » sans que l'API l'ait dit (`gone`, calculé par `EtatPublicDuBien`).
 */
const FICHE_DE_BIEN = /^\/(?:fr|en|wo)\/properties\/([^/]+)$/;
export const DUREE_DU_SOUVENIR_MS = 5 * 60_000;
const DELAI_DE_LA_QUESTION_MS = 2_000;
const SOUVENIRS_MAX = 5_000;
const departs = new Map<string, { readonly parti: boolean; readonly jusqua: number }>();

/** Pour les tests : chaque cas part d'une mémoire vide. */
export function oublierLesDeparts(): void {
  departs.clear();
}

function estUnDocument(request: NextRequest): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  return !request.headers.has('rsc') && !request.headers.has('next-router-prefetch');
}

/** Les en-têtes remis au rendu : ceux de la requête, et l'adresse demandée, qui écrase ce que le client en dirait. */
function entetesDuRendu(request: NextRequest): Headers {
  const entetes = new Headers(request.headers);
  entetes.set(ENTETE_ADRESSE_DEMANDEE, `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return entetes;
}

async function bienParti(brut: string, request: NextRequest): Promise<boolean> {
  // Un `%` mal formé (`/fr/properties/%E0%A4`) fait lever `decodeURIComponent` : il laisse passer
  // vers le 404 de la page au lieu de rendre 500.
  let slug: string;
  try {
    slug = decodeURIComponent(brut);
  } catch {
    return false;
  }
  const segment = segmentDeSlug(slug);
  if (segment === null) return false;

  const souvenir = departs.get(segment);
  if (souvenir && souvenir.jusqua > Date.now()) return souvenir.parti;

  const enTetes: Record<string, string> = { Accept: 'application/json' };
  // Le limiteur de lecture de l'API compte par visiteur : sans son IP, tous les visiteurs
  // partageraient le seau du serveur Next (même chaîne de confiance qu'`apiFetch`).
  const visiteur = ipDuVisiteur(request.headers.get('x-forwarded-for'), sautsDeConfiance());
  if (visiteur) enTetes['X-Forwarded-For'] = visiteur;

  let parti: boolean;
  try {
    const res = await fetch(urlApiServeur(`/public/properties/${segment}/status?similar=0`), {
      headers: enTetes,
      cache: 'no-store',
      signal: AbortSignal.timeout(DELAI_DE_LA_QUESTION_MS),
    });
    if (res.status === 404) parti = false;
    else if (!res.ok) return false;
    else parti = ((await res.json()) as { data?: { gone?: unknown } })?.data?.gone === true;
  } catch {
    return false;
  }

  if (departs.size >= SOUVENIRS_MAX) departs.clear();
  departs.set(segment, { parti, jusqua: Date.now() + DUREE_DU_SOUVENIR_MS });
  return parti;
}

/**
 * TCK-3028 (ADR-0141 § 1) — la lecture d'un lieu pour les deux redirections 301 des pages de lieu
 * (`src/lib/places/redirections.ts`) : même contrat que {@link bienParti} — documents seulement, délai court,
 * IP du visiteur transmise, mémoire de cinq minutes par processus, et toute panne laisse passer.
 */
const lieux = new Map<string, { readonly lieu: LieuDto | null; readonly jusqua: number }>();

/** Pour les tests : chaque cas part d'une mémoire vide. */
export function oublierLesLieux(): void {
  lieux.clear();
}

function lectureDeLieu(request: NextRequest): LectureDeLieu {
  return async (ville, quartier) => {
    const cle = quartier ? `${ville}/${quartier}` : ville;
    const souvenir = lieux.get(cle);
    if (souvenir && souvenir.jusqua > Date.now()) return souvenir.lieu;

    const enTetes: Record<string, string> = { Accept: 'application/json' };
    const visiteur = ipDuVisiteur(request.headers.get('x-forwarded-for'), sautsDeConfiance());
    if (visiteur) enTetes['X-Forwarded-For'] = visiteur;

    let lieu: LieuDto | null;
    try {
      const res = await fetch(urlApiServeur(`/public/places/${cle}`), {
        headers: enTetes,
        cache: 'no-store',
        signal: AbortSignal.timeout(DELAI_DE_LA_QUESTION_MS),
      });
      if (res.status === 404) lieu = null;
      else if (!res.ok) return 'panne';
      else lieu = ((await res.json()) as { data?: LieuDto })?.data ?? null;
    } catch {
      return 'panne';
    }

    if (lieux.size >= SOUVENIRS_MAX) lieux.clear();
    lieux.set(cle, { lieu, jusqua: Date.now() + DUREE_DU_SOUVENIR_MS });
    return lieu;
  };
}

const LISTE_DE_BIENS = /^\/(fr|en|wo)\/properties$/;

/** La redirection 301 d'une page de lieu, ou `null`. Jamais levée : une erreur laisse passer. */
async function redirectionDeLieu(request: NextRequest, locale: string): Promise<NextResponse | null> {
  const { pathname, searchParams } = request.nextUrl;
  try {
    let cible: string | null = null;
    if (LISTE_DE_BIENS.test(pathname) && searchParams.has('city')) {
      const chemin = await cibleDeLAncienneUrl(searchParams, lectureDeLieu(request));
      cible = chemin ? cheminLocalise(chemin, locale as Locale) : null;
    } else if (pathname.startsWith(`/${locale}/places/`)) {
      cible = await cibleDuQuartierFusionne(pathname, lectureDeLieu(request));
    }
    if (!cible) return null;
    const url = request.nextUrl.clone();
    url.pathname = cible;
    // L'ancienne URL ne garde AUCUN paramètre (ils sont tous dans le chemin) ; un quartier fusionné garde les siens.
    if (LISTE_DE_BIENS.test(pathname)) url.search = '';
    return NextResponse.redirect(url, 301);
  } catch {
    return null;
  }
}

/**
 * TCK-926 (P34.05) — {@link proxy} ajoute `X-Robots-Tag: noindex, nofollow` à tout ce que rend
 * cette fonction quand l'origine du site n'est pas celle de la production : la préproduction
 * n'avait, contre l'indexation, que l'authentification basique de Dokploy, hors du dépôt. Un
 * en-tête, et non `Disallow: /` dans `robots.ts` : un moteur qui ne peut pas charger une page ne
 * lit jamais son `noindex`. ⚠ Le `matcher` exclut `/api`, `/_next` et les fichiers : l'en-tête ne
 * couvre que les pages et leurs redirections.
 */
async function router(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;

  // TCK-3345 (P277.01, ADR-0055 § 6) — une impersonation ouverte dont le jeton n'est pas venu (navigation partie d'un
  // autre site) : aucune page ne se rend, elle se rappelle depuis la même origine. AVANT toute autre règle : sans
  // jeton, `/app` mènerait à `/auth/login`, qui ramène à `/app`.
  if (estUnDocument(request) && sessionSansJeton(request.cookies)) {
    const reprise = new URL(IMPERSONATION_REPRISE, request.url);
    reprise.searchParams.set('vers', `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(reprise);
  }

  // ⚠️ **ANCRÉ SUR UNE FRONTIÈRE DE SEGMENT, et ça n'a pas toujours été le cas.**
  //
  // Ces deux lignes s'écrivaient `pathname.startsWith('/app')` — donc `/apple-icon`,
  // `/appartements`, `/application` étaient traités comme la console. Mesuré : `/apple-icon`
  // (convention de fichier de Next, servie à la racine) rendait **307 vers
  // `/auth/login?redirect=%2Fapple-icon`**, alors même que la redirection de langue était
  // neutralisée. L'icône Apple du site public partait sur la page de connexion.
  //
  // C'est la MÊME faute que le `matcher` (`api` non ancré) et que l'exclusion des fichiers
  // (`.*\..*`) : *confondre un préfixe et un segment*. Trois fois dans ce fichier, sous trois
  // formes. Les trois sont ancrées, et le balayage engendré de `src/__tests__/proxy.test.ts`
  // éprouve les sosies de CHAQUE surface réservée — pas seulement ceux du `matcher`.
  const isAuthPath = /^\/auth(?:\/|$)/.test(pathname);
  // TCK-649 (ADR-0064 §4) — `/app` seul : l'administration d'agence vit sous `/app/agency`, et
  // l'ancien préfixe de la console ne sert plus rien. Il n'est pas redirigé : sans jeton comme avec,
  // il rend le 404 du routeur (son segment reste hors du schéma de langue, `SEGMENTS_NON_LOCALISES`,
  // sans quoi il partirait en 307 vers une URL préfixée d'une langue avant de rendre ce 404).
  const isAppPath = /^\/app(?:\/|$)/.test(pathname);
  // P97.03 (TCK-1241) — la console aussi : sa mise en page ne connaît pas le chemin demandé (un
  // layout Next ne reçoit pas `pathname`) et renvoyait vers la destination FIXE `/super-admin`. Le
  // lien d'un courriel (`/super-admin/agency-upgrade-requests/{id}`) ouvert hors session perdait
  // sa demande. Le test est celui de la mise en page (`getOperatorToken` lit ce même cookie, même
  // pendant une impersonation) : ce qui entre ne change pas, seul le chemin de retour survit. La
  // mise en page garde son propre refus, et juge toujours l'opérateur.
  const isConsolePath = /^\/super-admin(?:\/|$)/.test(pathname);

  if ((isAppPath || isConsolePath) && !token) {
    const loginUrl = new URL('/auth/login', request.url);
    // P97.02 (TCK-1121) — la chaîne de requête fait partie de la destination : le lien d'un
    // courriel (`/app/messages?conversation=42`) ouvert hors session la perdait. Le retour reste
    // filtré par `destinationInterne`, qui la garde déjà.
    loginUrl.searchParams.set('redirect', `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  // TCK-589 — `/auth/verify-email` est la page d'un compte CONNECTÉ : l'inscription ouvre la
  // session puis y mène (le renvoi du lien exige le jeton). Renvoyée vers `/app`, elle perdait
  // l'intention (`redirect`) — mesuré au navigateur, invisible aux tests de la page.
  const isPageDeCompteConnecte = /^\/auth\/verify-email(?:\/|$)/.test(pathname);
  if (isAuthPath && token && !isPageDeCompteConnecte) {
    // P296.06 (TCK-3602) — parti lier Google ou Facebook depuis son profil : le retour finit ce geste.
    const liaison = request.cookies.has(COOKIE_DE_LIAISON) ? pageDeLiaison(pathname, request.nextUrl.searchParams) : null;
    if (liaison) return NextResponse.redirect(new URL(liaison, request.url));
    // TCK-624 — la destination demandée survit : `/auth/login?redirect=/publish` ouvert avec une
    // session déjà là menait à `/app`, et le clic sur « Publier » ne publiait rien.
    const demandee = destinationInterne(request.nextUrl.searchParams.get('redirect'));
    return NextResponse.redirect(new URL(demandee, request.url));
  }

  // ── Le schéma d'URL de la langue ──────────────────────────────────────────────────────────────
  //
  // Ne concerne QUE la surface publique. La console et le BFF gardent leurs URL : ADR-0026 §2 le
  // dit explicitement plutôt que de le laisser déduire, parce qu'une surface « oubliée » et une
  // surface « délibérément exclue » ont exactement la même tête dans un diff.
  if (!estCheminLocalisable(pathname)) return NextResponse.next({ request: { headers: entetesDuRendu(request) } });

  const { locale, chemin: cheminSansLangue } = decouperLocale(pathname);

  // TCK-3029 (ADR-0141 § 5) — les guides n'existent qu'en `fr` et `en` (le wolof est en pause) :
  // `/wo/guides/…` répond **302** vers `/fr/guides/…`, chaîne de requête gardée. 302 et non 301 :
  // la cible changera le jour où le wolof rouvre. Pour TOUTE requête (document, RSC, préchargement) :
  // la page `wo` n'existe pas, il n'y a rien d'autre à servir. Ancré sur le segment (`estCheminDeGuide`).
  // TCK-3032 — même règle pour l'indice des prix et sa méthode (`/wo/price-index…` → `/fr/price-index…`).
  if (
    locale !== null &&
    ((!estLangueDeGuide(locale) && estCheminDeGuide(cheminSansLangue)) ||
      (!estLangueDeLIndice(locale) && estCheminDeLIndice(cheminSansLangue)))
  ) {
    const url = request.nextUrl.clone();
    url.pathname = cheminLocalise(cheminSansLangue, 'fr');
    return NextResponse.redirect(url, 302);
  }

  // ⚠️ **Une URL qui porte déjà sa langue n'est JAMAIS redirigée.** C'est la ligne qui fait tenir
  // l'AC5 : suivre `/en/properties/x` avec un `Accept-Language: fr` rend de l'anglais, parce que
  // rien ici ne regarde l'en-tête quand le préfixe est là. Une détection qui pourrait écraser un
  // choix exprimé reproduirait le défaut que ce ticket corrige, un cran plus haut.
  if (locale) {
    // L'en-tête que `getRequestConfig({ requestLocale })` lit côté serveur — c'est exactement ce
    // que pose le middleware de next-intl, que ce dépôt n'utilise pas (son schéma suppose le site
    // ENTIER sous `[locale]` ; ici la console n'y est pas).
    //
    // ⚠ Il double délibérément le `setRequestLocale` du layout : `generateMetadata` d'une page peut
    // s'exécuter AVANT le corps du layout, et n'aurait alors aucune langue à lire. Le
    // `<title>`, le JSON-LD et le `hreflang` d'une fiche sortiraient en français sur `/en/…`.
    const entetes = entetesDuRendu(request);
    entetes.set(ENTETE_LOCALE_NEXT_INTL, locale);
    // TCK-3028 — l'ancienne URL d'un lieu et un quartier fusionné : 301, pour un DOCUMENT seulement.
    if (estUnDocument(request)) {
      const redirection = await redirectionDeLieu(request, locale);
      if (redirection) return redirection;
    }
    // TCK-3022 — la fiche d'un bien parti depuis plus de 30 jours : même page, statut 410.
    const fiche = estUnDocument(request) ? FICHE_DE_BIEN.exec(pathname) : null;
    const parti = fiche ? await bienParti(fiche[1]!, request) : false;
    const reponse = NextResponse.next({ request: { headers: entetes }, ...(parti ? { status: 410 } : {}) });

    // ⚠️ **L'URL RECOPIE son choix dans le cookie, et sans cette ligne l'objectif du ticket ne
    // tient pas un clic.**
    //
    // Le cas : quelqu'un reçoit `/en/properties/x` et l'ouvre. Il n'a AUCUN cookie — il n'est
    // jamais passé par le commutateur. Il lit la fiche en anglais, clique une carte de bien dont
    // le `href` est `/properties/y` (l'immense majorité des liens du produit), et le repli
    // ci-dessous l'envoie sur `/fr/properties/y`. **La langue est perdue au premier clic**, et le
    // lien partagé n'aura servi qu'à une seule page.
    //
    // Suivre un lien dans une langue EST un choix explicite — c'est même le plus explicite qui
    // soit, ADR-0026 §5 le place au-dessus du cookie. Le recopier n'écrase donc pas un choix : il
    // en propage un. (Rien ici ne lit `Accept-Language` : l'interdit du ticket porte sur la
    // détection, pas sur l'URL.)
    //
    // C'est aussi ce qui rend la migration des ~50 fichiers portant un lien public facultative
    // plutôt que bloquante : un lien sans préfixe coûte un aller-retour, jamais la bonne langue.
    if (request.cookies.get(LOCALE_COOKIE_NAME)?.value !== locale) {
      reponse.cookies.set(LOCALE_COOKIE_NAME, locale, {
        maxAge: LOCALE_COOKIE_MAX_AGE,
        path: '/',
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
      });
    }

    return reponse;
  }

  const cible = localeDeRepli(
    request.cookies.get(LOCALE_COOKIE_NAME)?.value,
    request.headers.get('accept-language'),
  );

  const url = request.nextUrl.clone();
  url.pathname = cheminLocalise(pathname, cible);

  // ⚠️ **307 et non 308, et c'est le choix le plus contre-intuitif de l'ADR.** Un permanent
  // affirmerait que la cible est une propriété de l'URL SOURCE. Elle est une propriété du
  // DEMANDEUR : `/properties/x` doit mener à `/fr/…` pour l'un et `/en/…` pour l'autre. Mis en
  // cache par un navigateur ou un cache partagé, un 308 épinglerait la langue du premier visiteur
  // sur tous les suivants — le défaut corrigé, remonté d'une couche et rendu persistant.
  //
  // Le `Vary` dit au cache partagé ce dont la réponse dépend réellement. Sans lui, le calcul
  // ci-dessus n'aurait lieu que pour le premier demandeur.
  const reponse = NextResponse.redirect(url, 307);
  reponse.headers.set('Vary', 'Cookie, Accept-Language');
  return reponse;
}

/**
 * ⚠ Le nom `config` est LOAD-BEARING (cf. l'en-tête). Le renommer désactive silencieusement ce
 * `matcher` : rien ne rougit, le proxy se remet simplement à tourner sur `/api` et sur chaque
 * fichier statique.
 *
 * Ce qui est exclu, et pourquoi :
 * · `api(?:/|$)`       — un route handler BFF ne porte pas de langue et ne doit jamais en recevoir ;
 * · `_next(?:/|$)`     — les ressources du framework ;
 * · `.*\.(?:…)$`       — un chemin dont le DERNIER segment porte une extension CONNUE (`robots.txt`,
 *                        `sitemap.xml`, `favicon.ico`). La liste est celle d'`EXTENSIONS_DE_FICHIERS`
 *                        (`src/i18n/routing.ts`), recopiée parce que Next n'accepte ici qu'un
 *                        littéral ; le test exige l'égalité des deux.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * ⚠️ CE `matcher` A DIVERGÉ DEUX FOIS D'`estCheminLocalisable`, ET LES DEUX FOIS EN 404
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * *Quand deux barrières divergent, la question n'est jamais laquelle a raison, mais **quelle URL
 * tombe dans l'écart**.* Ici l'écart n'est jamais bénin : un chemin public exclu du `matcher` n'est
 * pas vu par le proxy, donc pas redirigé — et comme il n'existe plus aucune route publique sans
 * préfixe, il rend **404**.
 *
 * 1. L'exclusion des fichiers s'écrivait `.*\..*` — « un point N'IMPORTE OÙ », quand
 *    `estCheminLocalisable` ne regarde que le DERNIER segment. Mesuré sur serveur :
 *    `/properties/villa-2.5-pieces` rendait 404 ; ancrée, 307.
 * 2. `api` n'était pas ancré sur une frontière de segment : `/apiary`, `/api-docs`, `/apis` étaient
 *    exclus du `matcher` alors qu'`estCheminLocalisable` les juge localisables — il ne confond pas
 *    un préfixe avec un segment, et il a raison de ne pas les confondre.
 *
 * 3. Ancrée, elle restait une FORME : `\.[a-z0-9]+$` prenait `owner.agency4` pour un fichier.
 *    `/agents/owner.agency4` rendait 404 en préproduction (retour du 2026-09-16) — la seule des
 *    trois atteinte par une URL réelle. Remplacée par une liste fermée d'extensions.
 *
 * Les deux premières n'étaient atteignables par aucune URL existante. C'est précisément ce qui les rendait
 * durables : *une divergence non atteignable ne se signale jamais ; elle attend la route qui la
 * rendra atteignable.* Les deux sont ancrées, et `src/__tests__/proxy.test.ts` ne les compare plus
 * sur une poignée de chemins écrits à la main : il éprouve l'invariant sur un balayage ENGENDRÉ,
 * dont une famille est faite exprès de sosies de préfixe (`apiary` pour `api`, `publishing` pour
 * `publish`…) — la famille qui a attrapé le point 2.
 */
// TCK-2899 : `gz` ajouté à la liste (le modèle de langue de l'OCR du coffre), aux deux endroits.
export const config = {
  matcher: [
    '/((?!api(?:/|$)|_next(?:/|$)|.*\\.(?:avif|css|gif|gz|ico|jpeg|jpg|js|json|map|mjs|mp4|otf|pdf|png|svg|ttf|txt|wasm|webm|webmanifest|webp|woff|woff2|xml)$).*)',
  ],
};
