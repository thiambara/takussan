import type { SpatieQueryParams } from '@/types/api';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';
import { origineApi } from '@/lib/config-publique';
import { formatDateTime } from '@/lib/format';
import {
  cheminParLeRelais,
  profilActifEspaceApplicatif,
  passeParLeRelais,
} from '@/lib/impersonation';
import { profilActifNavigateur } from '@/lib/profil-actif-navigateur';

// L'origine publique de l'API, sans `/api`, se lit à l'appel (`origineApi()`, ADR-0069 § 3) :
// une constante de module figerait la valeur du premier import.
const SUPPORTED_LOCALES = new Set(['fr', 'en', 'wo']);

/**
 * TCK-598 (ADR-0052 §5) — l'adresse par laquelle le SERVEUR Next joint l'API.
 *
 * `API_INTERNAL_URL` (clé serveur, jamais `NEXT_PUBLIC_*`) désigne l'API sur le réseau interne
 * (`dokploy-network` sur preview), dont le sous-réseau est dans `TRUSTED_PROXIES` : c'est le seul
 * chemin sur lequel Laravel honore le `X-Forwarded-For` que le serveur transmet. Par l'URL publique,
 * l'appel traverse Traefik, qui efface tout `X-Forwarded-For` ne venant pas de Cloudflare.
 * Absente (développement, CI), on garde l'URL publique. Dans le navigateur,
 * toujours l'URL publique : la clé n'y existe pas.
 */
function baseServeur(): string | undefined {
  if (typeof window !== 'undefined') return undefined;
  const interne = process.env.API_INTERNAL_URL?.trim();
  return interne ? interne.replace(/\/+$/, '').replace(/\/api$/, '') : undefined;
}

function apiUrl(): string {
  return baseServeur() ?? origineApi();
}

/**
 * TCK-1215 (P79.01) — la borne d'un appel du SERVEUR Next vers l'API. Sans elle, le `fetch` de Node
 * attend une API qui accepte la connexion sans répondre jusqu'au `headersTimeout` d'undici (300 s,
 * mesurés à 301,2 s) : une page, une action serveur ou une fiche publique attendait jusque-là au
 * lieu de rendre l'état « indisponible » qu'elle prévoit. 30 s, sous les 100 s que Cloudflare laisse
 * à un premier octet. Dans le navigateur, seules les lectures d'`apiRequest` sont bornées, à la même
 * valeur (TCK-1297).
 */
export const DELAI_API_SERVEUR_MS = 30_000;

/** TCK-1215 — la borne d'un envoi de fichier (`formData`) depuis le serveur, sous les 100 s de Cloudflare. */
export const DELAI_API_SERVEUR_ENVOI_MS = 90_000;

/**
 * Le signal à passer au `fetch` d'un appel serveur : celui de l'appelant, borné par `delaiMs`. Un
 * abandon par l'appelant abandonne toujours l'appel ; le délai rejette en `DOMException`
 * `TimeoutError`, que `server-guards` classe comme une panne (TCK-1090). Dans le navigateur, le
 * signal de l'appelant tel quel.
 */
export function signalBorneServeur(
  signal: AbortSignal | null | undefined,
  delaiMs: number = DELAI_API_SERVEUR_MS,
): AbortSignal | undefined {
  if (typeof window !== 'undefined') return signal ?? undefined;
  const delai = AbortSignal.timeout(delaiMs);
  return signal ? AbortSignal.any([signal, delai]) : delai;
}

/**
 * TCK-1297 (P113.01) — dans le NAVIGATEUR, les seules lectures (`GET`) d'{@link apiRequest} sont
 * bornées à {@link DELAI_API_SERVEUR_MS}, combiné au signal de l'appelant : Chrome n'applique
 * aucun délai (12 min mesurées sans réponse ni rejet), et une lecture figée tenait un écran en
 * chargement, ou suspendait une interrogation périodique, tant que la page vivait. Le délai rejette
 * en `TimeoutError`, que `messageErreurApi` affiche comme une panne réseau (TCK-1295). Les
 * écritures et les envois de fichiers gardent le seul signal de l'appelant : les borner pose la
 * question de l'idempotence (P144.07), que le porteur garde.
 */
function signalLectureNavigateur(
  signal: AbortSignal | null | undefined,
  method: string,
  formData: boolean,
): AbortSignal | undefined {
  if (method.toUpperCase() !== 'GET' || formData) return signal ?? undefined;
  const delai = AbortSignal.timeout(DELAI_API_SERVEUR_MS);
  return signal ? AbortSignal.any([signal, delai]) : delai;
}

/**
 * Sur le chemin interne, le schéma et le port de l'origine publique de l'API (`origineApi()`),
 * **identiques pour tous les visiteurs** : ils ne fragmentent aucun cache de données. Laravel les
 * croit parce que l'appel vient d'un mandataire de confiance.
 *
 * TCK-1058 (P73.01) — plus de `X-Forwarded-Host` : l'API ne le croit plus (TCK-853), et elle tire
 * l'origine des URL qu'elle fabrique (`route()`, liens signés) de son `APP_URL`, jamais de la
 * requête. L'hôte interne n'y paraît donc plus.
 */
function enTetesDuCheminInterne(): Record<string, string> {
  if (baseServeur() === undefined) return {};
  try {
    const publique = new URL(origineApi());
    const proto = publique.protocol.replace(/:$/, '');
    return {
      'X-Forwarded-Proto': proto,
      'X-Forwarded-Port': publique.port || (proto === 'https' ? '443' : '80'),
    };
  } catch {
    return {};
  }
}

function clientLocaleCookie(): string | undefined {
  if (typeof document === 'undefined') return undefined;

  const cookie = document.cookie
    .split('; ')
    .find((entry) => entry.startsWith('NEXT_LOCALE='));
  const locale = cookie ? decodeURIComponent(cookie.split('=')[1] ?? '') : '';

  return SUPPORTED_LOCALES.has(locale) ? locale : undefined;
}

export type ApiFetchOptions = {
  /**
   * Locale à transmettre en `Accept-Language`. **Obligatoire côté serveur** : le repli
   * automatique passe par le cookie du navigateur, qui n'existe pas en RSC.
   */
  locale?: string;
  /**
   * TCK-598 (ADR-0052 §5) — l'appel est PARTAGÉ entre visiteurs : mis en cache de données
   * (`next: { revalidate, tags }`), ou exécuté dans une route revalidée (le sitemap). Il ne lit
   * alors **pas** `next/headers` et ne porte **aucun** en-tête propre au visiteur : une IP dans la
   * clé du cache la fragmenterait par visiteur, et lire les en-têtes entrants rendrait la route
   * dynamique. Il est compté dans le seau du serveur front, une fois par revalidation et par URL.
   *
   * ⚠ Se DÉCLARE, ne se devine pas. Par défaut (absent), un appel serveur est rendu POUR le
   * visiteur et transmet son IP : sans elle, tous les visiteurs rendus côté serveur partagent le
   * seau de 90 requêtes par minute de `throttle:public-read`.
   */
  partage?: boolean;
};

/**
 * Appel des endpoints PUBLICS. Le préfixe `/api` est ajouté par la fonction — cf. le tableau
 * d'ouverture de `takussan-web/CLAUDE.md`.
 *
 * ⚠️ **Elle lève `ApiError`, comme {@link apiRequest} — depuis TCK-335.** Elle levait un `Error`
 * nu dont le statut n'existait que comme SOUS-CHAÎNE du message (`API error 422: /public/…`), et
 * le corps de la réponse n'était jamais lu. L'appelant ne pouvait donc rien distinguer : sur la
 * page de résultats, un 422 « ce filtre n'est pas valide » et une panne réseau produisaient le
 * même écran — « 0 bien trouvé », c'est-à-dire une réponse là où il y avait une erreur.
 *
 * La bascule est rétro-compatible et c'est mesuré : des 19 appelants d'`apiFetch`, un seul
 * inspecte l'erreur — `useProperty` teste `/\b404\b/` sur `err.message` — et `ApiError` construit
 * `super('API error 404')`, que la même expression reconnaît.
 */
export async function apiFetch<T>(
  path: string,
  init?: RequestInit,
  options: ApiFetchOptions = {},
): Promise<T> {
  // TCK-335 — la locale part en `Accept-Language`, comme le fait `apiRequest`. Sans elle,
  // les textes que l'API rend encore (messages d'erreur ; les `*_label` de bien, eux, ont disparu
  // avec TCK-351) sortent dans `APP_LOCALE` — c'est-à-dire dans la langue du SERVEUR, pas du visiteur — et
  // les deux surfaces les plus parcourues du site public, `/properties` et la fiche, étaient
  // justement celles qui passaient par ici.
  //
  // ⚠ L'appelant SERVEUR doit passer `locale` explicitement : `clientLocaleCookie()` lit
  // `document.cookie` et rend `undefined` hors navigateur, **en silence**. C'est le patron de
  // `RequestOptions.locale` ci-dessous, et il existe pour cette raison précise.
  const locale = options.locale ?? clientLocaleCookie();
  const enTetes: Record<string, string> = {
    Accept: 'application/json',
    ...(locale ? { 'Accept-Language': locale } : {}),
    ...enTetesDuCheminInterne(),
    ...(init?.headers as Record<string, string> | undefined),
  };

  // TCK-598 — l'IP du visiteur, établie par la chaîne de confiance, sauf sur un appel partagé.
  if (!options.partage && !enTetes['X-Forwarded-For']) {
    const visiteur = await resolveVisitorIp();
    if (visiteur) enTetes['X-Forwarded-For'] = visiteur;
  }
  // TCK-792 (P18.04) — et son agent, pour que l'API ne compte aucune impression sponsorisée à un
  // robot rendu côté serveur. Même exception : un appel partagé ne parle pour personne.
  if (!options.partage && !enTetes['User-Agent']) {
    const agent = await resolveVisitorUserAgent();
    if (agent) enTetes['User-Agent'] = agent;
  }

  const res = await fetch(`${apiUrl()}/api${path}`, {
    ...init,
    headers: enTetes,
    signal: signalBorneServeur(init?.signal),
  });
  if (!res.ok) {
    // Le corps est lu SUR LE CHEMIN D'ERREUR uniquement : c'est lui qui porte
    // `errors.<champ>` sur un 422, donc le nom du filtre en cause.
    const corps = await res.json().catch(() => null);
    throw new ApiError(res.status, corps);
  }
  return res.json() as Promise<T>;
}

/**
 * TCK-587 — l'URL absolue d'un endpoint PUBLIC, pour l'appelant qui doit lire autre chose que du
 * JSON (un flux de fichier) et ne peut donc pas passer par {@link apiFetch}. Le préfixe `/api` est
 * ajouté, comme dans `apiFetch`.
 */
export function urlApiPublique(path: string): string {
  return `${origineApi()}/api${path}`;
}

/**
 * TCK-600 (verif-600 B1) — pour un route handler qui joint l'API par `fetch` brut, parce qu'il doit
 * lire ce qu'`apiRequest` ne rend pas (le jeton de `start`, un statut, un corps binaire) : l'URL du
 * chemin SERVEUR ({@link baseServeur}), préfixe `/api` ajouté comme dans `apiFetch`.
 */
export function urlApiServeur(path: string): string {
  return `${apiUrl()}/api${path}`;
}

/**
 * TCK-948 (P44.01) — la sonde de santé de l'API (`/up`, hors du préfixe `/api`), jointe par le même
 * chemin SERVEUR que les lectures ({@link baseServeur}). Seul lecteur : `GET /api/sante`.
 */
export function urlSanteApiServeur(): string {
  return `${apiUrl()}/up`;
}

/**
 * Les en-têtes qu'`apiFetch` et `apiRequest` ajoutent d'eux-mêmes côté serveur, pour le même
 * appelant : ceux du chemin interne, l'IP du visiteur par la chaîne de confiance de TCK-598 et son
 * agent (TCK-1218).
 * Sans eux, l'appel part de l'IP du serveur Next — un seul seau de limiteur, une seule IP dans le
 * journal d'impersonation, pour tous les opérateurs.
 */
export async function enTetesServeurAmont(options: { partage?: boolean } = {}): Promise<Record<string, string>> {
  const enTetes: Record<string, string> = { ...enTetesDuCheminInterne() };
  // TCK-894 — un appel partagé (mis en cache pour tous) ne parle pour aucun visiteur, comme dans
  // `apiFetch` : son IP entrerait dans la clé du cache de `fetch`.
  if (options.partage) return enTetes;
  const visiteur = await resolveVisitorIp();
  if (visiteur) enTetes['X-Forwarded-For'] = visiteur;
  // TCK-1218 (P108.01) — et son agent, comme `apiFetch` (TCK-792) : sans lui, le `fetch` de Node
  // pose `user-agent: node`, et l'API ne voit qu'un seul agent pour tous les visiteurs.
  const agent = await resolveVisitorUserAgent();
  if (agent) enTetes['User-Agent'] = agent;
  return enTetes;
}

export type RequestOptions = {
  method?: string;
  body?: unknown;
  token?: string;
  headers?: Record<string, string>;
  formData?: boolean;
  /**
   * Locale to forward to the backend via `Accept-Language` for localized
   * responses (error messages, mail templates, etc.). Optional — the backend
   * falls back to its default when absent.
   */
  locale?: string;
  signal?: AbortSignal;
  /**
   * Active profile composite id (e.g. `agent:5`) forwarded as
   * `X-Active-Profile-Hint` so the backend resolves the spatie team scope
   * without relying on a browser-bound cookie. Soft signal: an invalid /
   * stale value is silently ignored by the backend (cookie-style). Set by
   * SSR fetchers — see TCK-141 / TCK-143.
   *
   * TCK-3724 — `null` n'est pas une absence : l'appelant DIT n'avoir aucun espace, et rien ne le
   * remplace, ni le cookie ni celui de l'onglet. Omis, le repli de TCK-1996 joue.
   */
  activeProfileId?: string | null;
};

/**
 * Codes d'erreur émis par les **route handlers BFF** de `src/app/api/**` (TCK-292, AC7).
 *
 * ⚠️ **Un route handler n'a pas le droit d'émettre de la prose destinée à l'écran.** C'est le
 * principe non négociable n°5 du dépôt — *« le front possède le texte affiché ; l'API émet des
 * codes et des données »* — et le BFF EST du front. Il émettait pourtant 42 messages en anglais
 * répartis sur 22 de ses 31 fichiers, dont 18 « Unauthenticated. » / « Not authenticated. » sur
 * le chemin 401. Une session qui expirait pendant un téléversement KYC — un événement ordinaire —
 * affichait donc **« Not authenticated. »** en bannière ET en toast, dans une interface française.
 *
 * Le handler émet désormais `{ code }` et rien d'autre ; c'est le front qui choisit le libellé,
 * via {@link CLE_I18N_ERREUR_BFF}. Le détail de la panne, lui, part au **journal serveur**
 * (`console.error` dans le handler) — il est utile au développeur, jamais à l'utilisateur.
 */
export const CODES_ERREUR_BFF = [
  'unauthenticated',
  'invalid_profile_id',
  'invalid_json_body',
  'profile_id_required',
  'unknown_entity',
  'server_error',
  // TCK-600 — le proxy de la console refuse les chemins d'impersonation sans appeler l'API.
  'not_found',
  // TCK-600 (verif-600 B1) — un segment de route dynamique qui réécrirait l'URL de l'API.
  'invalid_path',
  // TCK-1219 (P79.04) — l'API n'a pas répondu au relais : injoignable (502) ou hors délai (504).
  'upstream_unavailable',
  'upstream_timeout',
  // TCK-2621 — `remember` du changement d'espace envoyé autrement qu'en booléen (erreur d'appelant).
  'remember_must_be_boolean',
  // TCK-3347 (P277.02) — une requête partie d'un autre site (`requete-d-un-autre-site.ts`).
  'cross_site_request',
  // TCK-3597 (P305.07) — l'espace d'une invitation acceptée, absent des profils actifs du compte.
  'profile_not_found',
] as const;

export type CodeErreurBff = (typeof CODES_ERREUR_BFF)[number];

/** Chemin de dictionnaire (next-intl, racine) pour chaque code du BFF. */
export const CLE_I18N_ERREUR_BFF: Record<CodeErreurBff, string> = {
  unauthenticated: 'errors.api.unauthenticated',
  invalid_profile_id: 'errors.api.invalidProfileId',
  profile_not_found: 'errors.api.invalidProfileId',
  invalid_json_body: 'errors.api.invalidJsonBody',
  profile_id_required: 'errors.api.profileIdRequired',
  unknown_entity: 'errors.api.unknownEntity',
  server_error: 'errors.api.serverError',
  not_found: 'errors.notFound',
  invalid_path: 'errors.notFound',
  // TCK-1219 — le libellé existant d'une panne du serveur : aucun texte neuf.
  upstream_unavailable: 'errors.api.serverError',
  upstream_timeout: 'errors.api.serverError',
  // TCK-2621 — un corps de requête mal formé : le libellé existant, aucun texte neuf.
  remember_must_be_boolean: 'errors.api.invalidJsonBody',
  // TCK-3347 — aucun écran de Takussan ne le reçoit : le libellé existant, aucun texte neuf.
  cross_site_request: 'errors.api.invalidJsonBody',
};

/** Clé du libellé générique, quand rien de plus précis n'est connu. */
export const CLE_I18N_ERREUR_INCONNUE = 'errors.api.unknown';

function estCodeBff(valeur: unknown): valeur is CodeErreurBff {
  return typeof valeur === 'string' && (CODES_ERREUR_BFF as readonly string[]).includes(valeur);
}

/**
 * Les codes que la SURFACE DE RENDU sait traduire : ceux qu'émet le BFF, plus ceux qu'on déduit
 * du statut HTTP quand le serveur n'a rien dit d'exploitable.
 *
 * C'est une **donnée**, pas un libellé. Un `ApiError` traverse trois contextes qui n'accèdent pas
 * au dictionnaire de la même façon — composant client (`useTranslations`), module `'use server'`
 * (`getTranslations` de `next-intl/server`), gestionnaire de requête React Query — et aucun objet
 * d'erreur ne peut savoir dans lequel il sera lu. Il porte donc le code ; le texte est choisi au
 * point de rendu, par celui qui tient un traducteur.
 */
export const CODES_ERREUR_API = [
  ...CODES_ERREUR_BFF,
  'too_many_requests',
  'network',
  // TCK-2370 (P236.03) — `fetch` rejeté alors que le navigateur se dit en ligne.
  'server_unreachable',
  // TCK-2370 (P236.01) — corps refusé par le proxy de l'API (`docker/Caddyfile`, 25 Mio).
  'payload_too_large',
  'unknown',
] as const;

export type CodeErreurApi = (typeof CODES_ERREUR_API)[number];

/** Chemin de dictionnaire (next-intl, racine) pour chaque code de {@link CODES_ERREUR_API}. */
export const CLE_I18N_ERREUR_API: Record<CodeErreurApi, string> = {
  ...CLE_I18N_ERREUR_BFF,
  too_many_requests: 'errors.api.tooManyRequests',
  network: 'errors.api.network',
  server_unreachable: 'errors.api.serverUnreachable',
  payload_too_large: 'errors.api.payloadTooLarge',
  unknown: 'errors.api.unknown',
};

/**
 * Les chaînes anglaises que Laravel laisse passer NON TRADUITES, une par famille : le 401
 * (`AuthenticationException`), la 5xx de production (`APP_DEBUG=false`) et le 429
 * (`ThrottleRequests`). Le titre disait « la seule chaîne … sur un 401 » alors que la table en
 * portait déjà trois : c'est la faute d'origine de cette famille — un docblock qui décrit l'état
 * d'avant — recommise dans le correctif qui la répare. Ajouter une entrée, c'est amender ceci.
 *
 * ⚠️ **Corriger le BFF ne suffisait pas, et c'est la moitié du défaut qu'on aurait manquée.** Un
 * route handler proxifie la réponse du backend telle quelle dès que la requête sort de son propre
 * chemin d'erreur. Or Laravel rend `{"message":"Unauthenticated."}` — la valeur par défaut de
 * `AuthenticationException`, jamais passée par `lang/` — et `EnsureSuperAdmin` la recopie à la
 * main (`app/Http/Middleware/EnsureSuperAdmin.php:30`). C'est même le cas le PLUS probable du
 * scénario « la session expire pendant un téléversement » : le cookie est encore là, c'est le
 * jeton qui ne vaut plus rien, donc le BFF ne voit pas d'erreur — il relaie celle du backend.
 *
 * On ne peut pas neutraliser tout 401 : celui de l'écran de connexion porte, lui, un message
 * correctement localisé (`__('auth.failed')` → « Ces identifiants ne correspondent pas. »), et
 * l'écraser serait une régression. On ne neutralise donc QUE cette sentinelle-là.
 */
const SENTINELLES_FRAMEWORK: Readonly<Record<string, CodeErreurApi>> = {
  // `AuthenticationException` — jamais passée par `lang/`, et recopiée à la main par
  // `app/Http/Middleware/EnsureSuperAdmin.php:30`.
  'Unauthenticated.': 'unauthenticated',
  // Le corps que Laravel rend en PRODUCTION pour toute 5xx non gérée (`APP_DEBUG=false`).
  // Sans cette entrée, la règle « la prose l'emporte » (cf. {@link ApiError.codeErreur}) ferait
  // afficher « Server Error » en anglais — le défaut même qu'on répare, une chaîne plus loin.
  'Server Error': 'server_error',
  // `ThrottleRequests`, constante du framework.
  'Too Many Attempts.': 'too_many_requests',
};

/**
 * Le `message` natif d'{@link ApiError} — `API error 401` — plus le gabarit d'{@link apiFetch}
 * (`API error 404: /public/properties/x`). Aucun des deux n'a jamais eu vocation à s'afficher,
 * et les deux l'ont fait : `{query.error.message}` était rendu tel quel dans six écrans.
 */
const FORME_TECHNIQUE = /^API error \d+/;

/** Le code de la sentinelle non traduisible que porte ce message, s'il en est une. */
function codeSentinelle(message: string): CodeErreurApi | undefined {
  return SENTINELLES_FRAMEWORK[message.trim()];
}

/** Le message est-il une sentinelle de framework, à ne jamais afficher telle quelle ? */
function estSentinelleFramework(message: string): boolean {
  return codeSentinelle(message) !== undefined;
}

/**
 * TCK-3008 — la seule lecture d'un champ texte du corps d'erreur (`code`, `message`) : non vide, tel quel,
 * `undefined` sinon. Le code, la prose, le code du BFF et le corps nu de {@link messageCorpsErreurBff} passent
 * tous par elle ; une trentaine d'écrans la recopiaient (`(x.data as {code?}).code`).
 */
function texteDuCorps(data: unknown, champ: 'code' | 'message'): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const brut = (data as Record<string, unknown>)[champ];
  return typeof brut === 'string' && brut.length > 0 ? brut : undefined;
}

/**
 * Le `code` qu'a émis Laravel (`abort_code`, ADR-0032), tel quel — `undefined` s'il n'y en a pas.
 * Les codes `http.*` sont ceux que le backend DÉDUIT du statut, sans rien savoir de plus.
 */
function codeLaravel(data: unknown): string | undefined {
  return texteDuCorps(data, 'code');
}

/** Le `message` du corps, tel quel, sans jugement — `undefined` s'il n'y en a pas. */
function messageBrut(data: unknown): string | undefined {
  return texteDuCorps(data, 'message');
}

/** Aucun paramètre : l'objet partagé que rend {@link ApiError.params}, figé pour qu'aucun lecteur ne l'écrive. */
const AUCUN_PARAMETRE: Readonly<Record<string, unknown>> = Object.freeze({});

export class ApiError extends Error {
  /**
   * TCK-950 (P44.03) — le `X-Request-Id` de l'appel, quand {@link apiRequest} l'a tiré côté
   * serveur. L'API l'écrit dans chacun de ses journaux (`ShareRequestLogContext`) ; propriété
   * propre de l'erreur, il sort dans tout `console.error('[…]', err)` du serveur Next, qui relie
   * ainsi sa ligne à celles de l'API. `declare` : absente, la propriété n'existe pas du tout.
   */
  declare public readonly requestId?: string;

  constructor(
    public readonly status: number,
    public readonly data: unknown,
    requestId?: string,
  ) {
    super(`API error ${status}`);
    if (requestId !== undefined) this.requestId = requestId;
  }

  /**
   * Le code émis par un route handler BFF, quand c'en est un.
   *
   * `undefined` pour toute réponse venue de Laravel : le backend, lui, renvoie de la prose déjà
   * localisée (`Accept-Language` est forwardé par {@link apiRequest}), et c'est légitime.
   */
  get code(): CodeErreurBff | undefined {
    const brut = codeLaravel(this.data);
    return estCodeBff(brut) ? brut : undefined;
  }

  /**
   * TCK-3008 — **le code métier du refus** (`radar.review.incomplete`, `booking.dossier_closed`…), tel que l'API
   * l'émet (`abort_code`, ADR-0032), ou `undefined`. Contrairement à {@link codeErreur}, il ne s'efface jamais
   * devant la prose : c'est la DONNÉE qu'un écran compare pour choisir un geste ou un libellé propre. Pas d'union
   * générée : les codes vivent dans l'API, l'écran ne connaît que ceux qu'il traite.
   */
  get codeMetier(): string | undefined {
    return codeLaravel(this.data);
  }

  /**
   * TCK-3008 — les paramètres du refus (`params` de l'enveloppe : `{max}`, `{field}`, `{claimed_until}`…), objet
   * vide s'il n'y en a pas. Seul `params` : ce qu'une réponse range À CÔTÉ du code (`existing`, `checkout`…) reste
   * dans {@link data}.
   */
  get params(): Readonly<Record<string, unknown>> {
    const brut = this.data && typeof this.data === 'object' ? (this.data as { params?: unknown }).params : undefined;
    return brut && typeof brut === 'object' && !Array.isArray(brut) ? (brut as Record<string, unknown>) : AUCUN_PARAMETRE;
  }

  /**
   * **La prose DÉJÀ LOCALISÉE renvoyée par Laravel**, quand il y en a une.
   *
   * `undefined` dans les deux cas où il n'y a rien d'affichable : corps sans `message`, et
   * sentinelle anglaise du 401 — qui n'est traduite nulle part et ne doit jamais atteindre l'écran.
   */
  /** TCK-622 — les secondes avant de pouvoir réessayer, quand le backend les donne (429). */
  get retryAfter(): number | undefined {
    if (this.data && typeof this.data === 'object' && 'retry_after' in this.data) {
      const brut = (this.data as { retry_after?: unknown }).retry_after;
      if (typeof brut === 'number' && Number.isFinite(brut) && brut > 0) return brut;
    }
    return undefined;
  }

  get proseServeur(): string | undefined {
    const brut = messageBrut(this.data);
    if (brut === undefined || estSentinelleFramework(brut)) return undefined;
    return brut;
  }

  /**
   * **Le code stable de cette erreur — une DONNÉE, à traduire au point de rendu.**
   *
   * `undefined` dans deux cas, et l'appelant les traite pareil (il prend son repli, ou
   * {@link proseServeur}) : quand Laravel a fourni de la prose déjà localisée, et quand le corps
   * ne dit **rien** d'exploitable — auquel cas le libellé métier de l'appelant est plus utile que
   * le générique `errors.api.unknown`.
   *
   * ```ts
   * const t = useTranslations();                    // ou `await getTranslations()` côté serveur
   * const texte = messageErreurApi(err, t, repli);  // fait la composition pour vous
   * ```
   */
  get codeErreur(): CodeErreurApi | undefined {
    const bff = this.code;
    if (bff) return bff;

    // ⚠️ L'ORDRE DES TROIS TESTS SUIVANTS EST MESURÉ, pas esthétique — chacun a un test qui le
    // fixe, et les intervertir en casse un.
    //
    // 1. **429 d'abord, AVANT la prose.** Le corps d'un 429 vient du limiteur de Laravel, jamais
    //    de `lang/` : c'est une constante du framework (« Too Many Attempts. »), au même titre que
    //    la sentinelle du 401. Et la limitation de débit n'a qu'un sens possible — l'application
    //    n'a rien de plus utile à dire que « trop de tentatives ».
    //    (`src/hooks/__tests__/useApiForm.test.tsx:24`)
    //
    //    ⚠ TCK-622 — SAUF un 429 que l'application a CODÉ elle-même (`phone.resend_too_soon`,
    //    `phone.send_limit`) : sa prose est localisée et dit quoi attendre (« dans 42 s »). Les
    //    écraser par « Trop de tentatives » faisait croire à un blocage quand il suffisait
    //    d'attendre une minute — mesuré en préproduction le 2026-10-10.
    if (this.status === 429) {
      const code = codeLaravel(this.data);
      if (code === undefined || code.startsWith('http.') || messageBrut(this.data) === undefined) {
        return 'too_many_requests';
      }
    }

    // 2. **La prose ensuite, AVANT le code déduit du statut.** Un 500 portant « Panne serveur »
    //    doit afficher « Panne serveur », et non le générique « Le serveur a rencontré une
    //    erreur » : le message applicatif est plus précis que le statut.
    //    (`src/components/admin/roles/__tests__/DeleteRoleDialog.test.tsx:104`)
    const brut = messageBrut(this.data);
    if (brut !== undefined) return codeSentinelle(brut);

    // 3. Enfin seulement, le code déduit du statut — quand le serveur n'a rien dit d'affichable.
    //    TCK-2370 (P236.01) — le 413 du proxy de l'API porte `{code: payload_too_large}` et aucune
    //    prose ; un relais qui recopie un corps vide n'en laisse que le statut.
    if (this.status === 413 || codeLaravel(this.data) === 'payload_too_large') return 'payload_too_large';
    if (this.status >= 500) return 'server_error';
    return undefined;
  }

  /**
   * Prose serveur affichable, ou `undefined` — **alias de {@link proseServeur}**.
   *
   * ⚠️ **Ce que cet accesseur ne fait PLUS, et pourquoi.** Il rendait autrefois un libellé pour
   * tous les cas, en traduisant lui-même les codes via un **traducteur rangé dans une variable de
   * module**, enregistré par `QueryProvider`. Deux défauts, tous deux mesurés :
   *
   * 1. `QueryProvider` est `'use client'`. Les 16 modules `'use server'` de `src/app/actions/`
   *    lisent `err.displayMessage` et renvoient le résultat au client pour affichage — sans que
   *    personne n'ait jamais enregistré quoi que ce soit dans LEUR processus. Un 401 y rendait
   *    donc la chaîne `errors.api.unauthenticated`, **la clé i18n brute, à l'écran**, sur le
   *    chemin de chaque soumission de formulaire.
   * 2. Même enregistré, un global de processus Node est **partagé entre requêtes concurrentes** :
   *    le server action d'un francophone aurait rendu la locale du dernier rendu SSR passé par ce
   *    worker.
   *
   * Le type est désormais `string | undefined`, et c'est le cœur du correctif : **il n'existe plus
   * aucune valeur de retour capable de porter une clé.** Les appelants de la forme
   * `err.displayMessage ?? t('…')` deviennent justes par construction — leur repli, jusqu'ici mort
   * (une clé est *truthy*), redevient vivant.
   *
   * ⚠️ **Cet accesseur n'a plus AUCUN lecteur de production** (mesuré : les seules occurrences de
   * `.displayMessage` hors commentaire sont dans les tests et dans le motif de la garde
   * `src/app/actions/__tests__/erreurs-traduites.test.ts`). Une version de ce docblock annonçait
   * « ~90 appelants » au présent, et le rapport de correctif « ~50 lecteurs restants » : les deux
   * décrivaient la population d'AVANT la conversion. Il ne subsiste donc que pour compatibilité —
   * le supprimer serait sans risque, et se compte en zéro site d'appel, pas en cinquante.
   *
   * Préférer {@link messageErreurApi}, qui compose code et prose avec le traducteur de l'appelant.
   */
  get displayMessage(): string | undefined {
    return this.proseServeur;
  }

  /**
   * Typed access to Laravel-style validation errors (`status === 422`).
   */
  get validationErrors(): Record<string, string[]> | undefined {
    if (
      this.status === 422 &&
      this.data &&
      typeof this.data === 'object' &&
      'errors' in this.data
    ) {
      const raw = (this.data as { errors?: unknown }).errors;
      if (raw && typeof raw === 'object') return raw as Record<string, string[]>;
    }
    return undefined;
  }

  /**
   * TCK-3008 — les messages de validation d'un 422, à plat et dans l'ordre des champs (déjà localisés par
   * Laravel) ; vide hors d'un 422 ou sans `errors`. La seule écriture de l'aplatissement : cinq écrans la
   * recopiaient.
   */
  messagesDeValidation(): string[] {
    const parChamp = this.validationErrors;
    if (!parChamp) return [];
    return Object.values(parChamp)
      .flat()
      .filter((m): m is string => typeof m === 'string' && m.length > 0);
  }
}

/**
 * TCK-3008 — le {@link ApiError.codeMetier} de ce qu'a levé un appel, `undefined` si ce n'est pas une `ApiError`
 * (réseau coupé, délai, `Error` nu). Pour les `catch (e)` et les `onError` typés `unknown` ; une erreur déjà typée
 * se lit par `err.codeMetier`.
 */
export function codeMetierDe(erreur: unknown): string | undefined {
  return erreur instanceof ApiError ? erreur.codeMetier : undefined;
}

/**
 * Signature minimale d'un traducteur next-intl **à la racine** du dictionnaire.
 *
 * ⚠️ Racine, et non un espace de noms : les clés de {@link CLE_I18N_ERREUR_BFF} sont des chemins
 * absolus (`errors.api.unauthenticated`). Un composant qui tient déjà un
 * `useTranslations('pieces')` ne peut donc PAS s'en servir ici — il lui faut, en
 * plus, un `useTranslations()` sans argument.
 */
export type TraducteurRacine = (cle: string, valeurs?: Record<string, string | number>) => string;

/** L'appel a été refusé par une fenêtre de maintenance : {@link messageErreurApi} dit jusqu'à quand. */
export function estRefusDeMaintenance(erreur: unknown): boolean {
  return codeMetierDe(erreur) === 'maintenance.in_progress';
}

/**
 * TCK-3787 (P329.04) — le refus sait QUAND réessayer : une fenêtre de maintenance, un 429 qui porte ses secondes, ou un
 * 429 que l'API a codé et rédigé (`phone.send_limit_day`). Un écran qui a sa propre phrase pour les autres échecs passe
 * alors par {@link messageErreurApi}, au lieu d'un « patientez un instant » qui peut valoir 24 h.
 */
export function refusDitQuandReessayer(erreur: unknown): boolean {
  if (estRefusDeMaintenance(erreur)) return true;
  if (!(erreur instanceof ApiError) || erreur.status !== 429) return false;
  return erreur.retryAfter !== undefined || erreur.codeErreur !== 'too_many_requests';
}

/**
 * TCK-3456 (P294.09) — la fin de la fenêtre de maintenance qui a refusé l'appel, si le corps en porte une lisible et
 * à venir. Le corps et non `Retry-After` : `cors.php` n'expose aucun en-tête au navigateur.
 */
function finDeLaMaintenance(erreur: ApiError): string | undefined {
  if (!estRefusDeMaintenance(erreur)) return undefined;
  const corps = erreur.data as { maintenance?: { window?: { ends_at?: unknown } | null } | null };
  const fin = corps.maintenance?.window?.ends_at;
  return typeof fin === 'string' && Date.parse(fin) > Date.now() ? fin : undefined;
}

/**
 * Traduit une erreur réseau en libellé affichable, dans la langue de l'utilisateur.
 *
 * C'est LA fonction à appeler depuis un composant : contrairement à
 * {@link ApiError.displayMessage}, elle rend l'anglais et le wolof.
 *
 * @param erreur  ce qu'a levé `fetch` / `apiRequest` / `appelBff`.
 * @param t       un `useTranslations()` **sans argument** (racine du dictionnaire).
 * @param repli   libellé métier de l'appelant, déjà traduit, utilisé quand rien de plus précis
 *                n'est disponible — p. ex. « Une erreur est survenue. Réessayez. » de l'écran KYC.
 */
export function messageErreurApi(
  erreur: unknown,
  t: TraducteurRacine,
  repli: string,
): string {
  if (erreur instanceof ApiError) {
    const fin = finDeLaMaintenance(erreur);
    if (fin !== undefined) {
      // La date suit la langue du dictionnaire qui écrit la phrase : `t` ne dit pas la sienne, et les server
      // actions comme les composants n'ont que lui ici.
      const langue = t('errors.api.dateLocale');
      return t('errors.api.maintenanceUntil', { fin: formatDateTime(fin, isLocale(langue) ? langue : DEFAULT_LOCALE) });
    }
    const code = erreur.codeErreur;
    // TCK-622 — « Réessayez dans 12 min » plutôt que « dans quelques minutes », quand on le sait.
    const attente = erreur.retryAfter;
    if (code === 'too_many_requests' && attente !== undefined) {
      return t('errors.api.tooManyRequestsIn', { minutes: Math.max(1, Math.ceil(attente / 60)) });
    }
    if (code) return t(CLE_I18N_ERREUR_API[code]);

    // Pas de code : Laravel a renvoyé de la prose déjà localisée — on la préfère au repli.
    return erreur.proseServeur ?? repli;
  }

  // `fetch` ne lève un `TypeError` que lorsque la requête n'a pas abouti du tout. TCK-2370
  // (P236.03) — le réseau de l'utilisateur n'est en cause que si le navigateur se dit hors ligne :
  // en ligne, c'est le serveur qui ne répond pas (API arrêtée, ou 502/503 du mandataire, sans
  // en-tête CORS). Sans `navigator.onLine` (action serveur), c'est l'API qui manque au serveur Next.
  if (erreur instanceof Error && erreur.name === 'TypeError') {
    const horsLigne = typeof navigator !== 'undefined' && navigator?.onLine === false;
    return t(CLE_I18N_ERREUR_API[horsLigne ? 'network' : 'server_unreachable']);
  }
  // TCK-1295 (P113.04) — un appel abandonné par sa borne (`AbortSignal.timeout`) est une panne
  // réseau pour l'utilisateur. Lu par le nom seul : selon l'environnement, la `DOMException` n'est
  // pas toujours un `Error` (jsdom), et son message est anglais (« signal timed out »).
  if (
    erreur !== null &&
    typeof erreur === 'object' &&
    (erreur as { name?: unknown }).name === 'TimeoutError'
  ) {
    return t(CLE_I18N_ERREUR_API.network);
  }

  if (erreur instanceof Error) {
    // Un `Error` NU sert ici de transport à un message DÉJÀ traduit : plusieurs hooks font
    // `throw new Error(res.message)` sur le résultat d'un server action, dont le `message` est
    // français (`src/hooks/usePropertyReviews.ts:40`, `NotificationPreferencesMatrix.tsx:98`).
    // On le laisse donc passer — SAUF les deux formes techniques qui ne doivent jamais s'afficher.
    const brut = erreur.message.trim();
    if (brut.length > 0 && !FORME_TECHNIQUE.test(brut) && !estSentinelleFramework(brut)) return brut;
  }

  return repli;
}

/**
 * TCK-3008 — ce qu'une server action rend d'un refus : le libellé traduit, plus le code métier et les paramètres
 * de l'API quand il y en a. Sans eux, l'écran qui reçoit `{ok: false, message}` ne peut plus choisir un geste par
 * le code (« se connecter », « relancer ») : il en était réduit à comparer la prose.
 */
export interface RefusDAction {
  readonly message: string;
  readonly code?: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

/**
 * Le {@link RefusDAction} d'une erreur, pour la branche d'échec d'une server action (`'use server'` n'exporte que
 * des fonctions asynchrones : l'aide vit donc ici). `code` et `params` sont absents, et non `undefined`, quand
 * l'API n'en donne pas : le résultat traverse la frontière serveur → client tel quel.
 */
export function refusDAction(erreur: unknown, t: TraducteurRacine, repli: string): RefusDAction {
  const message = messageErreurApi(erreur, t, repli);
  if (!(erreur instanceof ApiError)) return { message };
  const code = erreur.codeMetier;
  const params = erreur.params;
  return {
    message,
    ...(code !== undefined ? { code } : {}),
    ...(Object.keys(params).length > 0 ? { params } : {}),
  };
}

/**
 * Même chose, à partir d'un corps de réponse JSON déjà lu — pour les appelants qui font un `fetch`
 * nu vers le BFF et n'ont pas construit d'{@link ApiError}.
 *
 * Un route handler de `src/app/api/**` **proxifie la réponse de Laravel telle quelle** dès que la
 * requête sort de son propre chemin d'erreur. Le corps peut donc porter, au choix :
 *
 * - un `code` que CE dépôt a émis → on le traduit ;
 * - un `message` que LARAVEL a émis → on l'affiche, il est déjà localisé (`Accept-Language`) ;
 * - ni l'un ni l'autre → le repli de l'appelant.
 */
export function messageCorpsErreurBff(
  corps: unknown,
  t: TraducteurRacine,
  repli: string,
): string {
  const code = codeLaravel(corps);
  if (estCodeBff(code)) return t(CLE_I18N_ERREUR_BFF[code]);
  const brut = messageBrut(corps);
  if (brut !== undefined) {
    const sentinelle = codeSentinelle(brut);
    return sentinelle ? t(CLE_I18N_ERREUR_API[sentinelle]) : brut;
  }
  return repli;
}

/**
 * TCK-598 (ADR-0052 §5) — le nombre de mandataires de confiance devant le serveur Next, qui ont
 * chacun AJOUTÉ une entrée à droite de `X-Forwarded-For`. Clé serveur `VISITOR_IP_TRUSTED_HOPS`,
 * défaut 1 (un seul mandataire) ; 2 sur preview (Cloudflare, puis
 * Traefik). Une valeur illisible retombe sur 1.
 */
export function sautsDeConfiance(): number {
  const brut = Number.parseInt(process.env.VISITOR_IP_TRUSTED_HOPS ?? '', 10);
  return Number.isInteger(brut) && brut >= 1 ? brut : 1;
}

/**
 * L'IP du visiteur dans un `X-Forwarded-For` : l'entrée de rang `n − sauts` (n entrées), c'est-à-
 * dire la plus à gauche de celles que les mandataires de confiance ont écrites. **Jamais l'entrée
 * la plus à gauche** : celle-là, le client l'écrit lui-même, et Cloudflare AJOUTE à un en-tête reçu
 * au lieu de le remplacer — la retenir laissait chaque visiteur choisir son seau du limiteur.
 * Chaîne plus courte que `sauts` (client qui joint l'origine sans Cloudflare : Traefik a effacé son
 * en-tête et écrit sa vraie IP) → la plus à gauche, qui est alors la seule.
 */
export function ipDuVisiteur(xff: string | null | undefined, sauts: number): string | undefined {
  const entrees = (xff ?? '').split(',').map((e) => e.trim()).filter((e) => e.length > 0);
  if (entrees.length === 0) return undefined;
  return entrees[Math.max(0, entrees.length - sauts)];
}

/**
 * L'IP du visiteur de la requête en cours, côté serveur (RSC, actions, route handlers), pour
 * `X-Forwarded-For` — établie **une seule fois** ici, pour `apiFetch` comme pour `apiRequest`.
 *
 * Sans elle, les appels serveur partent de l'IP du serveur Next et tous les visiteurs partagent les
 * seaux des limiteurs par IP. ⚠ La transmettre ne SUFFIT pas : Laravel ne la croit que d'un
 * mandataire listé dans `TRUSTED_PROXIES`, d'où le chemin interne ({@link baseServeur}). Par l'URL
 * publique, Traefik l'efface — inféré, à mesurer sur preview (ADR-0052 §6, AC22 de TCK-598).
 *
 * Plus de repli sur `X-Real-IP` : hors de la chaîne, rien ne dit qui l'a écrit. Next écrit
 * `X-Forwarded-For` lui-même quand il manque (l'adresse de la socket), donc une requête réelle en
 * porte toujours un.
 *
 * Rend `undefined` dans le navigateur et hors requête (build, script).
 */
async function resolveVisitorIp(): Promise<string | undefined> {
  if (typeof window !== 'undefined') return undefined;
  try {
    const { headers } = await import('next/headers');
    const incoming = await headers();
    return ipDuVisiteur(incoming.get('x-forwarded-for'), sautsDeConfiance());
  } catch {
    return undefined;
  }
}

/**
 * TCK-792 (P18.04) — l'agent (`User-Agent`) du visiteur de la requête en cours, côté serveur.
 * L'API s'en sert pour ne pas compter d'impression sponsorisée à un robot. Rend `undefined` dans le
 * navigateur (qui envoie le sien) et hors requête. Même garde que {@link resolveVisitorIp}.
 */
async function resolveVisitorUserAgent(): Promise<string | undefined> {
  if (typeof window !== 'undefined') return undefined;
  try {
    const { headers } = await import('next/headers');
    const incoming = await headers();
    return incoming.get('user-agent')?.trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * TCK-536 — côté serveur (server actions, RSC, route handlers), la langue de la requête next-intl.
 *
 * `clientLocaleCookie()` rend `undefined` hors navigateur : sans ce repli, un appelant serveur qui
 * ne passait pas `locale` n'envoyait aucun `Accept-Language`, et Laravel répondait dans
 * `APP_LOCALE` — « The end date field is required. » sur une fiche en français. C'était le cas des
 * modules de `src/app/actions/`, qui passent tous par ici via `src/lib/*`.
 *
 * `getLocale()` applique la préséance de `src/i18n/request.ts` (segment d'URL, puis cookie, puis
 * en-tête du visiteur). Hors d'une requête (build, script), elle lève : on n'envoie alors rien,
 * comme avant. Même garde que {@link resolveVisitorIp}.
 *
 * ⚠ `apiFetch` n'a PAS ce repli, délibérément : ses appelants passent la langue en argument parce
 * qu'elle entre dans leur clé de mémoïsation (`src/lib/queries/public-*.ts`).
 */
async function resolveServerLocale(): Promise<string | undefined> {
  if (typeof window !== 'undefined') return undefined;
  try {
    const { getLocale } = await import('next-intl/server');
    const locale = await getLocale();
    return SUPPORTED_LOCALES.has(locale) ? locale : undefined;
  } catch {
    return undefined;
  }
}

/**
 * TCK-1996 (P174.02, P174.03) — côté serveur, le profil actif du cookie `active_profile_id`, pour
 * `X-Active-Profile-Hint`. Sans ce repli, les lectures et les écritures serveur de `/app` partaient
 * avec le seul jeton : pour un compte de deux agences, l'API ne voyait aucun profil (elle
 * n'auto-bascule que pour une seule agence) et rendait listes vides, fiches en 403 et créations
 * refusées. La règle est celle de `getActiveProfileId()` : rien pendant une impersonation
 * (TCK-600, invariant 11), par {@link profilActifEspaceApplicatif}. Rend `undefined` dans le
 * navigateur et hors requête. Même garde que {@link resolveVisitorIp}.
 *
 * ⚠ `next/headers` s'importe ici directement, jamais par `@/lib/session` : ce module l'importe en
 * statique, et `api.ts` est aussi chargé côté client — `next build` refuse alors le graphe
 * (« You're importing a module that depends on "next/headers" »), ce que ni `tsc` ni vitest ne voient.
 */
async function resolveServerActiveProfile(): Promise<string | undefined> {
  if (typeof window !== 'undefined') return undefined;
  try {
    const { cookies } = await import('next/headers');
    return profilActifEspaceApplicatif(await cookies()) || undefined;
  } catch {
    return undefined;
  }
}

/**
 * L'appel à l'API Laravel, du navigateur comme du serveur Next.
 *
 * ⚠ TCK-1386 (P138.01) — **côté serveur, la seule déduplication d'une lecture est `cache()` de
 * React.** La mémoïsation de `fetch` par Next range ses entrées par une clé qui contient tous les
 * en-têtes sauf `traceparent` et `tracestate` (`next/dist/server/lib/dedupe-fetch.js`), et ne
 * s'applique pas à un appel qui passe un `signal`. Or chaque appel serveur porte un `X-Request-Id`
 * neuf (TCK-950, ci-dessous) : deux lectures identiques d'un même rendu ne partagent JAMAIS leur
 * réponse, et partent deux fois. L'identifiant est gardé — il relie les journaux du front à ceux de
 * l'API. Une lecture que le layout et la page font toutes deux passe donc par une fonction sous
 * `cache()` (`utilisateurDuRendu`, `agenceDuRendu`, `capacitesDuRendu`, `lireBienDuRendu`…), et un
 * test qui compte les appels du rendu la garde ; jamais une confiance dans Next.
 */
export async function apiRequest<T>(
  path: string,
  { method = 'GET', body, token, headers = {}, formData = false, locale, signal, activeProfileId }: RequestOptions = {},
): Promise<T> {
  const requestHeaders: Record<string, string> = {
    Accept: 'application/json',
    ...enTetesDuCheminInterne(),
    ...headers,
  };

  // TCK-1223 (P103.02) — seulement quand un corps part : `application/json` n'est pas admis pour une
  // requête CORS simple, et posé sur un `GET` il faisait précéder chaque lecture du navigateur d'un
  // préflight. L'API ne lit pas le `Content-Type` d'une requête sans corps.
  if (!formData && body !== undefined) {
    requestHeaders['Content-Type'] = 'application/json';
  }

  if (token) {
    requestHeaders['Authorization'] = `Bearer ${token}`;
  }

  const requestLocale = clientLocaleCookie() ?? locale ?? (await resolveServerLocale());
  if (requestLocale && !requestHeaders['Accept-Language']) {
    requestHeaders['Accept-Language'] = requestLocale;
  }

  // TCK-1996 — un appel authentifié du serveur qui ne nomme aucun profil prend celui du cookie ;
  // l'appelant qui passe le sien, un indice ou un `X-Profile-Id` l'emporte. TCK-2050 (P174.01) —
  // dans le navigateur, celui que tient `AuthProvider` : le cookie n'y atteint pas l'API.
  // TCK-3724 (P316.01) — `null` : l'appelant dit n'avoir aucun espace, aucun repli.
  const profilActif =
    activeProfileId !== undefined
      ? activeProfileId
      : token && !requestHeaders['X-Active-Profile-Hint'] && !requestHeaders['X-Profile-Id']
        ? (profilActifNavigateur() ?? (await resolveServerActiveProfile()))
        : undefined;
  if (profilActif && !requestHeaders['X-Active-Profile-Hint']) {
    requestHeaders['X-Active-Profile-Hint'] = profilActif;
  }

  if (!requestHeaders['X-Forwarded-For']) {
    const visitorIp = await resolveVisitorIp();
    if (visitorIp) {
      requestHeaders['X-Forwarded-For'] = visitorIp;
    }
  }

  // TCK-1218 (P108.01) — l'agent du visiteur, comme `apiFetch` (TCK-792). Les actions serveur (les
  // deux formulaires de contact du site public, entre autres) passent par ici : sans lui, l'API
  // écrit `node` dans le `user_agent` de chaque demande. Rien dans le navigateur, qui envoie le sien.
  if (!requestHeaders['User-Agent']) {
    const agent = await resolveVisitorUserAgent();
    if (agent) requestHeaders['User-Agent'] = agent;
  }

  // TCK-950 (P44.03) — côté serveur, un identifiant par appel : l'API le reprend dans ses journaux,
  // et l'`ApiError` le porte dans ceux du front. Jamais dans le navigateur : il n'y relie aucun
  // journal du serveur Next, et l'API devrait l'autoriser en CORS.
  if (typeof window === 'undefined' && !requestHeaders['X-Request-Id']) {
    requestHeaders['X-Request-Id'] = crypto.randomUUID();
  }

  // TCK-600 (ADR-0055 §6) — pendant une session d'impersonation, l'appel part au relais same-origin,
  // qui ajoute le jeton d'impersonation côté serveur. Ni le jeton que la page tiendrait encore
  // (TCK-3176), ni le profil actif de l'opérateur (invariant 11) ne l'accompagnent.
  const relais = passeParLeRelais(token) ? cheminParLeRelais(path) : null;
  if (relais) {
    delete requestHeaders['Authorization'];
    delete requestHeaders['X-Active-Profile-Hint'];
    delete requestHeaders['X-Profile-Id'];
  }

  const response = await fetch(relais ?? `${apiUrl()}${path}`, {
    method,
    headers: requestHeaders,
    body: body !== undefined
      ? formData ? (body as BodyInit) : JSON.stringify(body)
      : undefined,
    signal: typeof window !== 'undefined'
      ? signalLectureNavigateur(signal, method, formData)
      : signalBorneServeur(signal, formData ? DELAI_API_SERVEUR_ENVOI_MS : DELAI_API_SERVEUR_MS),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(response.status, data, requestHeaders['X-Request-Id']);
  }

  return data as T;
}

/**
 * Serialize spatie/laravel-query-builder params. Prefer this over manual
 * `URLSearchParams` so every caller gets the canonical shape:
 *
 *   ?filter[status]=active&include=owner&fields[properties]=id,title&sort=-created_at
 *
 * See CLAUDE.md → "API — Conventions frontend" and
 * `docs/spatie-query-builder.md`.
 */
export function buildQueryString(params: SpatieQueryParams): string {
  const qs = new URLSearchParams();

  if (params.fields) {
    for (const [table, cols] of Object.entries(params.fields)) {
      const value: string = Array.isArray(cols)
        ? (cols as readonly string[]).join(',')
        : (cols as string);
      if (value) qs.set(`fields[${table}]`, value);
    }
  }

  if (params.filter) {
    for (const [key, value] of Object.entries(params.filter)) {
      if (value === null || value === undefined || value === '') continue;
      if (Array.isArray(value)) {
        qs.set(`filter[${key}]`, (value as readonly (string | number)[]).join(','));
      } else {
        qs.set(`filter[${key}]`, String(value));
      }
    }
  }

  if (params.include) {
    const value: string = Array.isArray(params.include)
      ? (params.include as readonly string[]).join(',')
      : (params.include as string);
    if (value) qs.set('include', value);
  }

  if (params.sort) {
    const value: string = Array.isArray(params.sort)
      ? (params.sort as readonly string[]).join(',')
      : (params.sort as string);
    if (value) qs.set('sort', value);
  }

  if (typeof params.page === 'number') qs.set('page', String(params.page));
  if (typeof params.per_page === 'number') qs.set('per_page', String(params.per_page));

  if (params.extra) {
    for (const [key, value] of Object.entries(params.extra)) {
      if (value === null || value === undefined || value === '') continue;
      qs.set(key, String(value));
    }
  }

  return qs.toString();
}
