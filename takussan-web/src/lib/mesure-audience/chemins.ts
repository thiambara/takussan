import { isLocale } from '@/i18n/config';

/**
 * Ce que la mesure d'audience (Umami, TCK-3024, ADR-0141 § 6) a le droit de compter, et ce
 * qu'elle envoie — fonctions PURES, partagées par le composant client et ses tests.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * LA DÉCISION SE PREND À L'ENVOI, PAS AU MONTAGE DE LA BALISE
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Un seul layout racine porte tous les groupes : passer de `/fr` à `/app`, `/auth` ou
 * `/fr/pay/<jeton>` est une navigation douce, et un script chargé sur `/fr` reste dans la page.
 * Le traqueur d'Umami, laissé à son suivi automatique, enveloppe `history.pushState` et enverrait
 * ces adresses — jetons compris. Il est donc chargé avec `data-auto-track="false"` et c'est
 * `MesureAudience` qui envoie chaque page vue, après avoir demandé {@link cheminMesurable}.
 */

/**
 * Les sections du groupe public qui ne sont PAS la surface indexable : les pages à jeton (`share`,
 * `pay`, `claim`, `fil/a`), les pages du visiteur connecté et leurs liens de courriel (compte,
 * réservations, favoris, désinscriptions, confirmations), le comparateur et le terrain de jeu —
 * toutes `robots: { index: false }`. Le premier segment après la langue suffit : aucune page
 * indexable ne vit sous l'un d'eux.
 *
 * ⚠ Une page à jeton neuve sous `src/app/[locale]/(public)/` doit entrer ici : le test
 * `chemins.test.ts` parcourt l'arbre et rougit sur tout segment `[token]` qui serait mesurable.
 */
export const SECTIONS_NON_MESUREES: readonly string[] = [
  'share',
  'pay',
  'claim',
  'fil',
  'account',
  'bookings',
  'favorites',
  'notifications',
  'search-alerts',
  'compare',
  'playground',
];

/**
 * Le chemin est-il de la surface publique mesurée ? Liste d'ADMISSION d'abord : le premier segment
 * doit être une langue servie — ce qui écarte d'office `/app`, `/super-admin`, `/auth`,
 * `/onboarding`, `/publish`, `/invitations`, `/api`, qui ne portent jamais de langue (ADR-0026) —,
 * puis la liste des sections écartées.
 */
export function cheminMesurable(pathname: string | null | undefined): boolean {
  if (!pathname || !pathname.startsWith('/')) return false;
  const [langue, section] = pathname.split('/').slice(1);
  if (!langue || !isLocale(langue)) return false;
  return section === undefined || section === '' || !SECTIONS_NON_MESUREES.includes(section);
}

/** Les seuls paramètres de requête envoyés : ceux de la campagne, que la page porte en clair. */
const PARAMETRES_DE_CAMPAGNE = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];

/**
 * L'adresse envoyée : le chemin, plus les seuls `utm_*`. Jamais le reste de la requête (un filtre,
 * un jeton de courriel), jamais le fragment.
 */
export function urlMesuree(pathname: string, search: string): string {
  const source = new URLSearchParams(search);
  const gardes = new URLSearchParams();
  for (const cle of PARAMETRES_DE_CAMPAGNE) {
    const valeur = source.get(cle);
    if (valeur) gardes.set(cle, valeur);
  }
  const requete = gardes.toString();
  return requete ? `${pathname}?${requete}` : pathname;
}

/**
 * Le référent envoyé : l'ORIGINE d'un site extérieur (`https://www.google.com`), et rien d'autre.
 *
 * ⚠ Un référent du même site est toujours écarté : après un chargement complet depuis
 * `/fr/pay/<jeton>`, `document.referrer` porte l'adresse entière de la page à jeton.
 */
export function referentExterne(referrer: string, origineDuSite: string): string {
  if (!referrer) return '';
  try {
    const url = new URL(referrer);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    if (url.origin === origineDuSite) return '';
    return url.origin;
  } catch {
    return '';
  }
}
