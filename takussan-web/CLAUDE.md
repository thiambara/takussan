# CLAUDE.md — `takussan-web/`

Conventions du frontend Next.js 16 (App Router) + React 19 + TypeScript 5 + Tailwind v4.
**Elles sont établies et lisibles dans le code — ne pas les redécouvrir.** Le contexte produit et les
principes non négociables sont dans le `CLAUDE.md` de la racine.

Chaque convention porte son **fichier exemplaire** : en cas de doute, lire celui-là.

---

## Le piège le plus coûteux du projet : le préfixe `/api`

Il y a **trois** façons d'appeler l'API, et elles ne traitent pas le préfixe de la même manière.

| Primitive | Base | Qui écrit `/api` | Usage |
|---|---|---|---|
| `apiFetch(path)` | `API_BASE` = `…/api` | **la fonction** | endpoints publics uniquement (tous en `/public/…`) |
| `apiRequest(path)` | `API_URL` (sans `/api`) | **l'appelant** | tout le reste — **le chemin commence toujours par `/api`** |
| `useApiQuery` / `useApiMutation` | via `apiRequest` | **l'appelant** | hooks React Query |

**Oublier `/api` avec `apiRequest` ou `useApiQuery` ne produit pas un 404 propre.** L'URL sort du
périmètre CORS de Laravel (qui n'expose que `api/*`), et le navigateur rend un `net::ERR_FAILED` — un
symptôme qui envoie chercher la panne côté réseau ou serveur, jamais dans le chemin. Rien dans le
typage ni dans le lint ne l'empêche.

**Seconde moitié du piège : le littéral `/api/...` désigne deux backends différents selon l'appelant.**
`fetch('/api/agencies/1')` atteint le **route handler Next** `src/app/api/agencies/[[...path]]/route.ts` ;
`apiRequest('/api/agencies/1')` atteint **Laravel** directement. Même chaîne, deux destinations.

L'origine de l'API se lit par **`origineApi()`** (`src/lib/config-publique.ts`, ADR-0069 § 3), sans
le suffixe `/api` : c'est le seul lecteur, et `scripts/check-front-env-keys.mjs` refuse toute lecture
de `process.env.API_URL` ailleurs, et de toute `NEXT_PUBLIC_*`. Avant lui, 25 fichiers redéclaraient chacun la
normalisation `.replace(/\/api$/, '')` dans une constante de module.

## Couche réseau

**Fichier exemplaire : `src/lib/api.ts`.**

`apiRequest` gère : Bearer token, `Content-Type` JSON ou FormData, `Accept-Language` dérivé du cookie
`NEXT_LOCALE` — puis, côté serveur (server actions, SSR), de la locale next-intl de la requête
(TCK-536 : sans ce repli, toute action serveur recevait les erreurs de l'API en anglais) —, header `X-Active-Profile-Hint` pour le scope multi-profil, et `X-Forwarded-For`
reconstitué depuis `next/headers` en SSR — **sans quoi le rate-limit Laravel verrait toutes les
requêtes serveur venir d'une seule IP** (`src/lib/api.ts`).

`ApiError` (`src/lib/api.ts`) est la classe d'erreur canonique : porte `status` + `data`, expose
`displayMessage` et `validationErrors` (typage des 422 Laravel). `apiFetch`, elle, lève un `Error`
générique — c'est une des raisons de la réserver aux endpoints publics.

`buildQueryString(SpatieQueryParams)` (`src/lib/api.ts`) est le **sérialiseur canonique**
spatie : `fields[table]`, `filter[]`, `include`, `sort`, `page`, `per_page`. Les
constantes `*_FIELDS = [...]` matérialisent les sparse fieldsets par vue dans
`src/lib/queries/`. Une vue neuve déclare sa constante — c'est ce qui rend la règle des sparse
fieldsets tenable.

## Modules de queries par domaine

**`src/lib/queries/`** est la colonne vertébrale data. Chaque module exporte ses
`*_FIELDS`, ses fonctions serveur (token explicite) et/ou ses hooks React Query.

> ⚠️ **Piège Next 16 déjà payé.** Marquer un module de queries `'use client'` transforme tous ses
> exports en références client et **casse les appels depuis les server actions**. La correction
> adoptée est un **module jumeau server-safe** : `properties.ts` (`'use client'`) ré-exporte 18
> symboles depuis `properties-server.ts` (sans directive). Voir le commentaire
> `src/lib/queries/properties.ts:34-65`. Reproduire ce patron, ne pas en inventer un autre.

> ⚠️ Le pattern « query key factory » n'est appliqué qu'à une partie des modules ; les autres
> composent leurs `queryKey` en ligne, ce qui rend l'invalidation croisée fragile et non typée. Pour
> du code neuf : factory.

### Un écran de `/app` arrive rempli (ADR-0178)

Encadrer les hooks de lecture d'un composant par `useLecturesDuServeur()` et `useAttendreLesLectures()` (`@/lib/lectures-du-serveur`) : le
serveur les lit ensemble et le HTML part avec les données (2 s au plus, sinon le squelette). Trois règles :

- une clé lue par deux composants du même écran est attendue par **les deux ou aucun** (`next dev` le dit dans la console du serveur) ;
- une borne « maintenant » dans une clé ou un âge affiché : `useInstantDArrivee()` ou `useMinuteCourante()`, jamais `new Date()` ;
- inutile dans un dialogue, un panneau ou un onglet fermé au chargement.

Sous `/app`, `useMatchesMedia` répond dès le serveur, d'après l'agent : un écran de téléphone qui a ses propres lectures les encadre aussi.

## Route handlers BFF

Les route handlers de `src/app/api/` (compte : `find src/app/api -name route.ts | wc -l`)
servent de BFF same-origin : ils lisent le cookie httpOnly
et forwardent vers Laravel avec un Bearer. **Fichier exemplaire :
`src/app/api/super-admin/[...path]/route.ts:16-47`.**

La liste des namespaces se prend par la même commande. Un seul ne relaie rien : `sante`, qui joint `/up` de l'API et
rend 200 ou 503 (TCK-948).

## Auth & permissions

Le cookie httpOnly `auth_token` (`AUTH_COOKIE_NAME`, `src/lib/constants.ts:1`) est posé par
`POST /api/auth/set-token` (sameSite lax, secure en prod, 7 jours) et effacé avec `active_profile_id`
par les route handlers `set-token`, `logout` et `session-expired`.

**Le jeton vit à DEUX endroits, et ils ne se synchronisent pas seuls** (TCK-509). Le cookie est lu
par le proxy, les layouts RSC et les route handlers ; l'état `token` d'`AuthContext` est lu par
`useApiQuery`/`useApiMutation` et par tout composant qui appelle Laravel en direct. Ce second est
initialisé **une fois** par le layout racine, que la navigation douce ne remonte pas. D'où la règle :

- **Entrer** : `useAuth().openSession(token, user)` — pose le cookie, vide le cache React Query,
  expose le jeton. Jamais `fetch('/api/auth/set-token')` puis `setUser` à la main.
- **Sortir** : `useAuth().logout()` — révoque, efface les cookies, vide cache et favoris locaux.
  Pas de server action de déconnexion : elle efface le cookie sans que le client l'apprenne.
- **Filet** : `ReinitialiserSessionClient`, monté par `(auth)/layout.tsx`, referme la session que le
  client croit ouverte en arrivant sur `/auth/*` (expiration via `session-expired`) — **après avoir
  demandé au serveur** (`/api/auth/me`). ⚠ « `/auth/*` n'est servi que sans cookie » est faux pour
  un retour arrière : Next restaure la page de son cache client, sans requête, donc sans proxy.

`src/context/__tests__/AuthContext.chemin-unique.test.ts` casse sur tout autre appelant de
`set-token`/`logout`, et sur tout effacement du cookie hors de `src/app/api/auth/`.

**Le garde de route serveur est `src/proxy.ts`** — Next 16 a renommé `middleware.ts` → `proxy.ts`.
Il redirige `/app/*` vers `/auth/login?redirect=…` sans cookie, et `/auth/*` vers `/app` avec cookie.
`/admin/*` n'existe plus (ADR-0064, sans redirection) : aucune page ne le sert et le proxy ne le
nomme plus — `scripts/check-pro-routes.mjs` casse si un fichier de route le sert à nouveau.

> ⚠️ Son matcher **ne couvre pas `/super-admin/*`** : cette surface ne tient que par la défense en
> profondeur des layouts.

**Défense en profondeur dans les layouts serveur** : `(dashboard)/layout.tsx` appelle `getMeAction()` ;
`(dashboard)/app/agency/layout.tsx` (la section d'administration d'agence, ADR-0064) ajoute
`if (!isAdmin(user.roles)) redirect('/app')`, et chaque page de la section se garde par son chemin
(`garderPageAdmin`, table `PAGES_ADMIN`, `scripts/check-pro-routes.mjs`) ;
`(super-admin)/super-admin/layout.tsx` exige le jeton de l'**opérateur** (`getOperatorToken`, même
pendant une impersonation), renvoie vers la configuration du second facteur s'il en manque un, puis
ouvre la console à tout opérateur portant le geste `platform.console.access` (lu à l'API,
`fetchPlatformAbilities`) — **pas** au seul rôle `super_admin` depuis TCK-600 (ADR-0047) ; sinon
`redirect('/app')`. `getMeAction` est mémoïsé
par requête via `cache()` de React et redirige vers `/api/auth/session-expired` sur 401 — **les
cookies sont read-only en RSC**, c'est pourquoi l'effacement passe par un route handler.

`useAuth()` **ne lève pas** hors provider : il rend un objet no-op (`useAuth` dans `src/context/AuthContext.tsx`).
Un composant qui en dépend doit donc gérer `user === null` — le silence n'est pas une garantie de
montage.

Prédicats de rôle : `src/lib/roles.ts:14-64`. Verrouillage des routes pro :
`src/lib/access/pro-features.ts` (`PRO_ROUTES`, `isProRouteLocked`), doublé côté SSR par
`ensureStandardAgencyOrRedirect`.

> ⚠️ `src/lib/access/server-guards.ts` a un **jumeau PHP** assumé dans un commentaire, mais **aucun
> test ni garde ne vérifie que les deux implémentations restent d'accord** (dette D-23).

## Structure

```
src/app/         route groups (auth) (dashboard)→/app (super-admin), site public sous [locale]
                 + segments /onboarding /maintenance /publish /invitations · route handlers dans api/
src/app/actions/ server actions
src/components/  composants, dont ui/ (primitives)
src/lib/         dont queries/, schemas/, access/
src/hooks/ · src/types/ · src/context/ · src/i18n/ · src/messages/ · src/data/
```

**Il n'existe pas de dossier `features/`.** Presque toutes les pages sont
RSC et délèguent à des composants client (`'use client'`).

## Conventions de nommage — mesurées

- Composants en **PascalCase**, **sauf les primitives `ui/` en kebab-case**.
- Hooks en `useXxx` (seule exception : `src/hooks/pipelineKeys.ts`).
- Props typées par **`interface XxxProps`** plutôt que `type Props`.
- Champs de props marqués **`readonly`** dans `components/`.
- Tests colocalisés en `__tests__/` adjacent, suffixe `.test.ts(x)` — **0 fichier `.spec`**.

> ⚠️ Des fichiers hors `ui/` sont en kebab-case (surtout `src/components/admin/super/`).
> C'est un écart, pas un précédent.

## Design system

**Fichier exemplaire : `src/app/globals.css`** — Tailwind v4 pur (`@import "tailwindcss"`,
`@theme inline`, `@custom-variant dark`). Palette **« Lin »** sur `:root` (`--background`, `--foreground`, `--primary`,
`--accent`, `--border`) : **ses valeurs ne s'écrivent que dans les deux blocs de jetons de ce fichier**
([ADR-0145](../docs/adr/0145-la-palette-a-une-seule-source-globals-css-tout-le-reste-en-derive.md)). Ce qui ne
lit pas le CSS — manifeste, service worker, image de partage, tables de contraste des tests — importe
`PALETTE_CLAIRE` / `PALETTE_SOMBRE` de `src/lib/palette-de-la-charte.ts`, module ENGENDRÉ ; les icônes du site et
les valeurs de `docs/design-guidelines.md` sont engendrées aussi. Changer une couleur : éditer `globals.css`,
puis `npm run gen:palette`. `src/lib/__tests__/palette-de-la-charte.test.ts` refuse toute valeur de la palette
recopiée dans le code (commentaires exceptés : `npm run gen:palette -- --report` les liste). Échelle de rayons
calculée depuis `--radius 0.625rem`. **Pas de thème sombre** (TCK-452) : `.dark` est une
SURFACE locale posée par un conteneur (bandeau de modération, toast ; plus le chrome super-admin depuis TCK-3036) ; une
variante `dark:` ne s'écrit que dans un fichier qu'une portée monte (garde
`src/test/__tests__/sombre-local.tck-452.test.ts`).

**La racine vaut 16 px à toute largeur** : la densité ×0,9 du bureau passe par les jetons dès `lg`
(`--spacing`, `--text-*`, `--radius`, `--container-*`), plus par `html { font-size: 90% }`
([ADR-0107](../docs/adr/0107-la-densite-du-bureau-est-un-jeu-de-jetons.md), TCK-2692). Une valeur arbitraire
s'écrit donc sur l'échelle (`calc(var(--spacing)*K)`), une taille fixe en `rem` calculés (jamais en
px), et un seuil de requête de conteneur en `rem` de chaque côté de `lg`. Détail :
`docs/design-guidelines.md`, « La densité du bureau ».

Les primitives sont **shadcn style `base-nova` sur `@base-ui/react`** — **aucune dépendance Radix**
dans ce projet (`components.json`, et `grep radix package.json` → 0). Composants dans
`src/components/ui/`, variantes via `class-variance-authority`, fusion par `cn()` = `twMerge(clsx())`.

**4 variantes de cartes** : `PropertyCardStandard` / `PropertyCardCover` / `PropertyCardListing` /
`PropertyCardCompact` (+ `PropertyRow`), avec un type `CardVariant` et des props communes
(`src/components/property/cards/types.ts`).

**Les graphiques sont maison en SVG + Tailwind** — aucune dépendance de charting, et c'est un choix
documenté (`src/components/charts/README.md`).

**Responsive — `md` n'est pas « bureau » dans une coque à barre latérale.** `md:` (768 px) est le
seuil où `/app` montre sa colonne : un **rail de 60 px** de 768 à 1023 px (TCK-2480), la colonne de
**272 px** dès `lg` (TCK-2490). Largeur utile mesurée sur `/app/leases` le 2026-11-11 (TCK-2691, marge
de 24 px puis `px-8` dès `lg`) : **660 px à 768** (768 − 60 − 48), **694 à 1024** (1024 − 272 − 57,6),
1110 à 1440. Le passage de `lg` est la largeur la plus défavorable : la largeur utile y tombe de près de
900 à 694 px au moment où `lg:` pose les colonnes. La coque de `/super-admin` (TCK-3036) : **rail de 56 px** dès `md`, plus la **colonne de 224 px** dès
`lg` (ADR-0142) — largeur utile mesurée sur `/super-admin/agencies` le 2026-12-03 : **1101 px à 1440**
(1440 − 56 − 224 − 2 × 28,8), et de 768 à 1023 px le rail seul, la colonne s'ouvrant en panneau superposé. Mesuré le 2026-09-02 sur 135 écrans : 55 pages faisaient défiler le document à 768, **aucune** à 360, 390 ou
1366 (TCK-505, `docs/qa/responsive-2026-09-02.md`). La règle : dans ces coques, ce qui se pose en
colonnes se pose **dès `lg`** (`sm:grid-cols-2 lg:grid-cols-4`), une table large défile dans son
conteneur (`overflow-x-auto`, jamais `overflow-hidden`), et une barre du haut cache ce qui n'a pas
la place, elle ne pousse pas. Sur le site public, la `Navbar` passe en bureau dès `lg` pour la même
raison : son contenu de bureau mesure 869 px.

Règles complètes : `docs/design-guidelines.md`.

> ⚠️ Une affirmation de `docs/design-guidelines.md` est plus large que sa garde : la règle
> « zéro valeur hex arbitraire » n'est gardée que pour les valeurs de la PALETTE (ADR-0145) : un hexadécimal
> hors palette, ou une classe `blue-*`, n'est vu par aucune garde.

## Mémoïsation — le React Compiler est ACTIVÉ

`next.config.ts` déclare `reactCompiler: true` (**[ADR-0015](../docs/adr/0015-react-compiler-active.md)**,
TCK-318). `babel-plugin-react-compiler` est une `devDependency` et `next build` échoue sans lui.

**Conséquence sur le code neuf : `useMemo` et `useCallback` ne sont plus le réflexe par défaut.**
Le compilateur mémoïse — et une mémoïsation manuelle qu'il ne peut pas préserver le fait
**abandonner la compilation du composant entier** (`react-hooks/preserve-manual-memoization`, de
nouveau bloquante). On paie alors le pire des deux mondes. Ils restent légitimes là où la
mémoïsation porte une **sémantique** et non une optimisation.

Mesuré sur ce dépôt le 2026-08-17 : 870/870 composants compilés sans abandon · **+3,6 à +6,1 % de
JS gzippé par page** (et non +27 % — sommer tous les chunks compte le code de toutes les routes,
pas ce qu'un visiteur télécharge) · re-rendu d'une grille de 200 cartes **≈ 25× plus rapide** ·
`next build` ×2.

> ⚠️ **La suite de tests n'exerce PAS le code compilé.** `vitest` transforme via
> `@vitejs/plugin-react@6`, qui utilise **oxc** et n'a **plus** de point d'entrée Babel — le
> compilateur n'est appliqué que par `next build`. Un vert de `npm run test` ne valide donc pas le
> build ; c'est `npm run lint` + `npm run build` en CI qui gardent ce flanc.

## État

**TanStack Query v5 est le store serveur unique.** `createQueryClient()` (`src/lib/query-client.ts:15-32`)
— `staleTime` 5 min, `gcTime` 30 min, **pas de retry sur 4xx** (via `instanceof ApiError`), mutations
sans retry. `QueryProvider` instancie un client par session via `useState`.

**Peu de contexts React** — `AuthContext`, `CompareContext`, `ChatDraftContext`. Le reste de
l'état partagé passe par TanStack Query ou par des stores localStorage maison :
`favoritesStore.ts`, `recently-viewed.ts`, `wizard-drafts.ts`, `compare.ts`.

## Formulaires

react-hook-form + zod via le hook maison **`useApiForm`** (`src/hooks/useApiForm.ts:64-120`), qui
remappe les erreurs 422 de Laravel sur les champs RHF — y compris les clés imbriquées
(`address.city`) et indexées (`items.0.quantity`) — et agrège les clés inconnues dans un
`globalError`. 17 schémas zod dans `src/lib/schemas/`, 8 composants `Form*` exposés par un barrel.

**Un dialogue qui part d'une valeur de la page s'exporte par `neufAChaqueOuverture(Contenu)`** (`components/ui`,
TCK-4055) : son `useState` ne se lit qu'au montage. **Au succès, ne vider un champ que s'il porte encore ce qui est
parti** ; s'il se ferme avec la réponse, `readOnly` pendant l'envoi (TCK-4078, `retapesPendantLEnvoi`).

## i18n

**La langue est le premier segment de l'URL publique, toujours présent — `fr` compris**
([ADR-0026](../docs/adr/0026-la-langue-est-un-segment-d-url-sur-la-surface-publique.md)). Les
pages publiques vivent sous `src/app/[locale]/(public)/` (`/fr/properties`, `/wo/properties/<slug>`) ;
la console et les passages (`/app`, `/admin`, `/super-admin`, `/auth`, `/onboarding`, `/publish`…,
liste exacte : `SEGMENTS_NON_LOCALISES` de `src/i18n/routing.ts`) n'en portent **jamais**. Deux
préséances, à ne pas confondre (ADR-0026 §5) :

- **quelle langue rendre** — sur une URL préfixée, le segment, **seul** : ni cookie ni en-tête ne le
  contredisent ; hors de `[locale]`, cookie `NEXT_LOCALE` → `Accept-Language` (q-factors) → `fr`
  (`resolveLocale`, `src/i18n/request.ts`) ;
- **où envoyer une URL publique sans préfixe** — `src/proxy.ts` répond **307, jamais 308**, vers
  `/<locale>/…` choisie par cookie → `Accept-Language` → `fr` (`localeDeRepli`), avec
  `Vary: Cookie, Accept-Language`. Servir une URL préfixée reporte sa langue dans le cookie.

`fr` est la langue de repli, pas une URL sans préfixe : `localePrefix: 'as-needed'` est écarté par
l'ADR. 3 locales — `fr`, `en`, `wo`, toutes indexables. Fuseau figé à `Africa/Dakar`.

> ⚠️ **Le repli est un deep-merge de `fr` sous TOUTE locale ≠ `fr`** (`loadMessages`, `src/i18n/request.ts`)
> — `en` compris. Une clé sans traduction anglaise s'affiche **en français** à l'utilisateur
> anglophone : pas d'erreur, pas d'avertissement, pas de test rouge. C'est pourquoi **une clé
> neuve part avec ses trois traductions**, jamais avec la seule française.

**La garde : `npm run check:i18n`** (`scripts/check-i18n.mjs`, branché dans `web-ci.yml`).

- **Parité des clés `fr`/`en`/`wo`** — contrôle EXACT, plafond à **0 clé manquante dans les deux
  langues** (`PLAFONDS_PARITE` de `scripts/check-i18n.mjs`) : toute clé `fr` ajoutée sans son `en`
  ou son `wo` fait rougir. Le compte courant se lit dans `node scripts/check-i18n.mjs --report`,
  jamais ici : un compte de clés `wo` manquantes recopié dans ce paragraphe a survécu des semaines
  à la mesure qui le démentait (TCK-722).

> ⏸ **Le wolof est en pause depuis le 2026-10-16, jusqu'à nouvel ordre du porteur.** Aucun texte
> wolof neuf ne s'écrit, et aucun texte wolof existant ne se réécrit. Une clé ajoutée porte en `wo`
> **le texte français tel quel** : la parité tient, et la page wolof affiche le français, comme le
> repli le ferait. Une piste ou un ticket qui ne porte que sur le wolof attend.
- **Cliquet PAR FICHIER sur le texte en dur** — `scripts/i18n-baseline.json`, produit par le scan
  de `scripts/i18n-scan.mjs`. Un compte qui monte échoue ; un fichier neuf portant du texte échoue ;
  un compte qui descend échoue tant qu'on n'a pas lancé `--update`.

> ⚠️ **Ce scan est un lexeur TS/TSX écrit DANS le dépôt, sans dépendance, et c'est une décision**
> (TCK-323, ardoise D-55) : la version précédente employait l'API compilateur de TypeScript et
> **est morte au bump `typescript@7`, pendant que `tsc --noEmit` et `next build` restaient verts
> tous les deux.** [Détail et preuve d'équivalence](../docs/journal-des-corrections.md#j-40).

> ⚠️ **La règle « le front possède le texte affiché » reste une intention sur l'essentiel du parc**
> (dette D-24). **Les chiffres ne s'écrivent PAS ici** — ils bougent à chaque commit, et deux
> comptes recopiés à la main s'y sont déjà révélés faux. Le compte se prend à la source :
> `node scripts/check-i18n.mjs --report`. Le reste à faire est découpé en douze lots dans TCK-292.
>
> ⚠️ **`useTranslations` dans un fichier n'est PAS un indicateur d'achèvement** : 18 fichiers
> importent next-intl ET portent encore du texte en dur. *Un tableau de bord qui compterait les
> imports mentirait exactement comme l'INDEX maintenu à la main.*

**Tests** : `src/test/intl.tsx` — `withIntl(ui)` pour les composants client, `mockTraductionsServeur()`
pour les composants serveur. `vitest.setup.ts` ne monte **aucun** provider, et un rendu avec
`messages={{}}` rend la CLÉ, pas le libellé.

## Tests & gardes

vitest 4 + @testing-library, alias `@` → `./src`, setup global qui polyfille
`ResizeObserver` et `matchMedia` (`vitest.setup.ts`). Le compte des tests se prend par `npx vitest list`.

**`.test.tsx` tourne sous jsdom, `.test.ts` sous Node** (TCK-3096) : monter jsdom coûtait plus que la plupart des tests
d'un `.ts`. Un `.test.ts` qui a besoin du DOM — un hook, `localStorage`, la branche navigateur d'`api.ts` — s'ouvre par
`// @vitest-environment jsdom`, **en première ligne**. ⚠ L'oublier ne rougit pas toujours : sous Node,
`typeof window === 'undefined'`, et le test joue la branche **serveur** du code.

**Ce qu'ignore git ne compte pour aucune garde** (TCK-3093) : les maquettes locales du porteur
(`playground/maquettes*/`, exclues par `.git/info/exclude`) ne sont pas du dépôt. Tout balayage de `src/` — test, garde
de `scripts/` ou garde racine — écarte les chemins par `estIgnoreParGit` de `src/test/ignores-git.mjs`, et ESLint lit
la même liste (`motifsIgnoresParGit`). Un fichier non suivi mais non ignoré reste jugé. **Une garde neuve qui parcourt
`src/` fait de même** : sinon elle rougit en local sur des fichiers que la CI n'a pas.

En CI, Vitest tourne en **6 shards** (`npx vitest run --shard=<i>/6`, un runner chacun), à côté de trois jobs :
`statique` (`tsc` et gardes), `lint` (ESLint) et `construction` (build) ; le check requis `Web (ESLint + tsc + Vitest +
build)` est l'agrégateur (TCK-2950, TCK-3096). Un shard rouge se reproduit en local par la même commande.

**Le harnais de test (TCK-3010).** Un test neuf, ou un test qu'un ticket modifie, monte par `rendre` /
`rendreLeHook` (`src/test/rendu.tsx`) et double le réseau par `doublerLApi()` (`src/test/api-simulee.ts`).
Jamais de `new QueryClient`, ni de `vi.mock('@/lib/api')` ou de `stubGlobal('fetch')` locaux. Le harnais fait
échouer un test qui lit une clé absente de `fields[]` ou qui lance une requête non doublée, et il porte la seule
table des relais du BFF. Une assertion d'absence (« aucune requête ») s'écrit après `await api.auRepos()` :
sans cette attente, elle est verte quoi que fasse le code. Les ~1 900 fichiers d'avant migrent quand un ticket
les touche : remplacer, ne pas empiler ([ADR-0140](../docs/adr/0140-une-classe-de-tests-par-module-la-livraison-qui-approfondit-retire-ce-qu-elle-absorbe.md)).

> **Deux plafonds, deux valeurs MESURÉES, et aucune des deux ne se rabaisse sans refaire la
> mesure** : `testTimeout` à **20 s** (`vitest.config.ts`, TCK-312) et le délai des attentes à
> **3000 ms** (`vitest.setup.ts`, TCK-313). Les valeurs précédentes étaient les défauts de vitest et
> de Testing Library, jamais choisis pour cette suite.
>
> ⚠ Ce ne sont pas des licences à écrire des tests lents : aucun test ne dépasse 1000 ms au repos,
> et un test qui s'en approche est un test à revoir. Les plafonds couvrent la **contention** — les
> tests `userEvent` ralentissent de 12 à 17× sous charge. Coût : **+2 s par test rouge, zéro sur
> une exécution verte**. [Les mesures et l'ablation](../docs/journal-des-corrections.md#j-41).

```bash
npm run lint          # ⚠ `npm run build` ne lance PAS ESLint sous Next 16
npx tsc --noEmit      # ⚠ aucun script `typecheck` dans package.json
npm run test
```

> **Les trois commandes ci-dessus doivent être vertes avant tout commit**, et séparément : sous
> Next 16, `npm run build` ne lance pas ESLint, et il n'existe aucun script `typecheck`.
> [Le front a vécu 53 à 94 jours sans aucune CI](../docs/journal-des-corrections.md#j-42).

## Environnement

**Trois valeurs changent d'un environnement à l'autre, et un seul module les lit :
`src/lib/config-publique.ts`** ([ADR-0069](../docs/adr/0069-deux-environnements-dokploy-configuration-hors-de-github.md) § 3) —
`origineApi()`, `origineSite()`, `origineMedia()`. Des fonctions, jamais des constantes de module.

| Valeur | Clé (Dokploy dans l'image, `.env.local` sous `next dev`) | Défaut sans la clé |
|---|---|---|
| origine de l'API | `API_URL` | `http://localhost:8002` |
| origine du site (canoniques, sitemap) | `SITE_URL` | `https://www.takussan.com` |
| origine du seau de médias | `MEDIA_URL` | aucune : les images de l'API passent telles quelles |

- **Aucune `NEXT_PUBLIC_*`** pour ces valeurs, ni ailleurs dans le front : Next l'inlinerait à la
  compilation, même dans le code serveur, et referait une image par environnement. Le conteneur **refuse de démarrer** sans
  les trois clés d'exécution bien formées (`docker/demarrer.mjs`, origine seule) : sans `SITE_URL`,
  une préproduction déclarerait ses pages canoniques en production.
- **Le navigateur** reçoit l'API et les médias du layout racine, qui écrit
  `window.__TAKUSSAN_CONFIG__` dans `<head>`. Tout ce qui y passe est public :
  `scripts/check-front-env-keys.mjs` ferme la liste des clés.
- `.env.example` (et le `.env.local` que `./dev.sh` en tire) pointe `API_URL` sur
  `http://127.0.0.1:8002`. Un `.env.local` antérieur à TCK-860 porte encore les anciens noms
  `NEXT_PUBLIC_*`, que plus rien ne lit : `./dev.sh` le signale.
- `robots.txt` et `sitemap.xml` sont rendus à la demande, pour lire l'origine à l'exécution ; les
  données du sitemap sont en cache une heure (P34.02).

**`MEDIA_URL`** — l'origine du seau public de médias (`https://media-preview.takussan.com`,
puis `https://media.takussan.com`), [ADR-0029](../docs/adr/0029-medias-sur-r2-servis-par-cloudflare-transformations.md).
Tout `next build` — donc l'image — branche `src/lib/image-loader.ts` comme `loaderFile` de
`next/image` : toute image de ce domaine est servie par Cloudflare Transformations
(`/cdn-cgi/image/…`) — **sauf une conversion de photo de bien en WebP, rendue telle quelle**
(TCK-585, amendement d'ADR-0029) —, et **l'optimiseur de Next ne tourne plus**. Sous `next dev`,
le loader n'est pas branché et l'optimiseur reste. Le conteneur refuse de démarrer sans
`MEDIA_URL`. ⚠ **Ne la poser sur un environnement qu'avec la bascule de ses médias sur R2** : sinon
les photos de l'API sortent en pleine taille, sans optimiseur. ⚠ Le loader arrondit les largeurs à
six paliers (`LARGEURS_MEDIA`) et ignore la `quality` d'un composant : Transformations facture la
transformation unique, 5 000 par mois gratuites.

> ⚠️ Incohérence d'hôte : l'API annonce `APP_URL=http://localhost:8002` et
> `SANCTUM_STATEFUL_DOMAINS=localhost:3000`, le front pointe sur `127.0.0.1:8002`. **Du point de vue
> des cookies, `localhost` et `127.0.0.1` sont deux origines distinctes.**

> ⚠️ **Autre défaut, autre axe — ne pas le confondre avec celui du dessus.** Celui-ci porte sur
> l'origine à laquelle **le front lui-même** est servi, pas sur celle de l'API qu'il appelle.
>
> `next.config.ts` déclare `allowedDevOrigins: ['127.0.0.1', '[::1]']` (TCK-328), donc les deux
> hôtes marchent. Si la ligne disparaît, **la panne est MUETTE** : la page s'affiche, rien ne casse
> visiblement, c'est l'interactivité qui manque — partout à la fois, et le premier réflexe est de
> chercher dans le composant. `./dev.sh doctor` nomme l'écart.
> [Ce que ça donne exactement, crochets d'`[::1]` compris](../docs/journal-des-corrections.md#j-43).

`next.config.ts` branche le plugin next-intl sur `./src/i18n/request.ts` et autorise en
`remotePatterns` picsum/placehold/unsplash + `api.takussan.com` + `preview.api.takussan.com` +
`media.takussan.com` + `media-preview.takussan.com` + `127.0.0.1:8002` + `localhost:8002`, avec `dangerouslyAllowSVG` et `dangerouslyAllowLocalIP`. Il
déclare aussi `reactCompiler: true` ([ADR-0015](../docs/adr/0015-react-compiler-active.md)) et
`allowedDevOrigins` (ci-dessus).

## Déploiement — la préproduction seule, la production en phase F

Le front est une image **par commit** (ADR-0069 § 3) — le `Dockerfile` de ce dossier,
`output: 'standalone'` dans `next.config.ts` — construite par `.github/workflows/images.yml` et
servie par Dokploy, qui lui pose `API_URL`, `SITE_URL` et `MEDIA_URL` à l'exécution
(§ Environnement). La preuve d'un déploiement est l'en-tête `X-Build-Sha`, posé par
`next.config.ts`. Runbook : [`docs/infra/hebergement.md`](../docs/infra/hebergement.md) ; test
local de l'image : `deploy/takussan/smoke-web.sh`.

| Branche | Environnement | Servi par | Ce qu'on atteint |
|---|---|---|---|
| `preview` | Préproduction | Dokploy, image `takussan-web:preview` | `preview.takussan.com`, derrière une authentification Basic |
| `master` | Production | **rien** jusqu'à la phase F d'ADR-0028 (TCK-517) | **rien** : `www.takussan.com` et `takussan.com` sans DNS au 2026-10-18 |
| `dev`, toute PR | — | aucun déploiement ; la CI construit l'image sans la pousser | — |

**Il n'y a pas de site public.** Vercel, qui servait `master` jusqu'au 2026-10-15
([ADR-0017](../docs/adr/0017-deploiement-du-front-pilote-par-vercel.md)), a été supprimé avant la
mise en service de la production. Un merge vers `master` ne met donc rien en ligne aujourd'hui ;
il redeviendra une action sortante quand `images.yml` saura déployer la production (phase F).

## À ne pas croire

- Les constantes de navigation vivent dans `src/data/navigation.ts` — **pas** dans un fichier
  nommé « mock ». Elles y étaient, mêlées à ~300 lignes d'annonces factices sans usage, et un
  nom pareil finit par faire supprimer par mégarde des données que la production consomme.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
