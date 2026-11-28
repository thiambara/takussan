import { isLocale } from '@/i18n/config';
import { urlApiPublique } from '@/lib/api';
import { cheminMesurable } from '@/lib/mesure-audience/chemins';

/**
 * TCK-3025 (ADR-0141 § 6) — les Core Web Vitals des vrais visiteurs du site public, envoyés à l'API
 * (`POST /api/public/web-vitals`) sans aucun identifiant : le GABARIT de la page, jamais son adresse.
 *
 * - **Surface publique seulement** : la page d'arrivée du document ET la page courante doivent être
 *   mesurables ({@link cheminMesurable}, la règle de la mesure d'audience, TCK-3024). Un seul layout
 *   racine porte tous les groupes : arrivé sur `/app` puis passé sur `/fr` par navigation douce, le
 *   LCP rapporté serait celui de `/app` ; parti de `/fr` vers `/app`, le CLS et l'INP partent à la
 *   fermeture, depuis `/app`. Les deux cas se taisent.
 * - **Une mesure appartient au document** : son gabarit se lit sur la page d'ARRIVÉE (l'entrée
 *   `navigation` de la Performance API), pas sur la page courante. Une mesure de navigation douce
 *   (`soft-navigation`, expérimentale) est écartée : elle ne se rattache à aucune page d'arrivée.
 * - **`sendBeacon` seul**, corps de formulaire (une requête « simple », sans pré-vérification CORS) :
 *   ni `fetch` de repli, ni identifiants. Un navigateur sans `sendBeacon` ne mesure pas.
 * - **Listes fermées** : cinq métriques, trois notes, deux appareils, quatre connexions ; ce qui n'y
 *   entre pas n'est pas envoyé (l'API le refuserait en 422).
 */

export const GABARITS = ['home', 'list', 'property', 'place', 'guide', 'index', 'agency', 'agent', 'other'] as const;
export type Gabarit = (typeof GABARITS)[number];

const METRIQUES = new Set(['LCP', 'INP', 'CLS', 'FCP', 'TTFB']);
const NOTES = new Set(['good', 'needs-improvement', 'poor']);
const CONNEXIONS = new Set(['slow-2g', '2g', '3g', '4g']);

/** Sous `lg` (1024 px), le site public est servi en téléphone : c'est le seuil de sa `Navbar`. */
export const REQUETE_TELEPHONE = '(max-width: 1023.98px)';

/** La part d'une mesure que le navigateur rend, sans `web-vitals` à typer : la bibliothèque compilée de Next n'en publie aucun type. */
export interface MesureRapportee {
  readonly name: string;
  readonly value: number;
  readonly rating?: string;
  readonly navigationType?: string;
}

/**
 * Le gabarit d'un chemin du site public (`/fr/properties/villa-…` → `property`). Segments en anglais
 * dans les trois langues (ADR-0026, ADR-0141 § 1). Tout le reste : `other`.
 */
export function gabaritDuChemin(pathname: string): Gabarit {
  const [, ...segments] = pathname.split('?')[0].split('/').filter((s) => s !== '');
  const [section, suite] = segments;
  if (section === undefined) return 'home';
  switch (section) {
    case 'properties':
      return suite === undefined ? 'list' : 'property';
    case 'places':
      return 'place';
    case 'guides':
      return 'guide';
    case 'price-index':
      return 'index';
    case 'agencies':
      return suite === undefined ? 'other' : 'agency';
    case 'agents':
      return suite === undefined ? 'other' : 'agent';
    default:
      return 'other';
  }
}

/** Le chemin de la page d'arrivée du document ; à défaut, la page courante. */
function cheminDArrivee(): string {
  try {
    const [entree] = performance.getEntriesByType('navigation');
    if (entree && typeof entree.name === 'string' && entree.name !== '') return new URL(entree.name).pathname;
  } catch {
    // Performance API absente ou URL illisible : la page courante.
  }
  return window.location.pathname;
}

function connexion(): string | null {
  const type = (navigator as Navigator & { connection?: { effectiveType?: unknown } }).connection?.effectiveType;
  return typeof type === 'string' && CONNEXIONS.has(type) ? type : null;
}

function appareil(): 'mobile' | 'desktop' {
  return typeof window.matchMedia === 'function' && window.matchMedia(REQUETE_TELEPHONE).matches ? 'mobile' : 'desktop';
}

/**
 * Le corps envoyé pour une mesure, ou `null` si elle ne part pas. Pur à l'environnement près
 * (`window`, `navigator`, `performance`) : c'est ce que les tests éprouvent.
 */
export function corpsDeLaMesure(mesure: MesureRapportee): URLSearchParams | null {
  if (typeof window === 'undefined') return null;
  if (mesure.navigationType === 'soft-navigation') return null;
  if (!METRIQUES.has(mesure.name) || !NOTES.has(mesure.rating ?? '')) return null;
  if (!Number.isFinite(mesure.value) || mesure.value < 0) return null;

  const arrivee = cheminDArrivee();
  if (!cheminMesurable(arrivee) || !cheminMesurable(window.location.pathname)) return null;
  const langue = arrivee.split('/')[1];
  if (!isLocale(langue)) return null;

  const corps = new URLSearchParams({
    template: gabaritDuChemin(arrivee),
    metric: mesure.name,
    value: String(Math.round(mesure.value * 10000) / 10000),
    rating: mesure.rating as string,
    device: appareil(),
    locale: langue,
  });
  const type = connexion();
  if (type !== null) corps.set('connection', type);
  return corps;
}

/**
 * Une métrique part UNE fois par document. `useReportWebVitals` n'a pas de nettoyage : chaque
 * remontage du layout public (`/fr` → `/app` → `/fr`) ajoute un abonnement, et la bibliothèque
 * peut re-rapporter CLS, INP et LCP à un masquage suivant. Sans cette borne, un visiteur compterait
 * double dans le centile et dans le nombre de mesures de la console.
 */
const dejaEnvoyees = new Set<string>();

/** Pour les tests : oublie les métriques envoyées par ce document. */
export function oublierLesMesuresEnvoyees(): void {
  dejaEnvoyees.clear();
}

/** Le rappel de `useReportWebVitals` : une fonction de MODULE, pour que le crochet ne se réabonne pas. */
export function rapporterLaMesure(mesure: MesureRapportee): void {
  if (dejaEnvoyees.has(mesure.name)) return;
  const corps = corpsDeLaMesure(mesure);
  if (corps === null || typeof navigator.sendBeacon !== 'function') return;
  try {
    if (navigator.sendBeacon(urlApiPublique('/public/web-vitals'), corps)) dejaEnvoyees.add(mesure.name);
  } catch {
    // Une mesure perdue n'est pas une panne : rien à dire au visiteur.
  }
}
