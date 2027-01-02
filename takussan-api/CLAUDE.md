# CLAUDE.md — `takussan-api/`

Conventions du backend Laravel 13. **Elles sont établies et lisibles dans le code — ne pas les
redécouvrir, ne pas en inventer une seconde.** Le contexte produit, les principes non négociables et
le workflow git sont dans le `CLAUDE.md` de la racine.

Chaque convention ci-dessous porte son **fichier exemplaire** : en cas de doute, lire celui-là.

---

## Réponse JSON — `Base\Controller::json()`

Tout contrôleur étend `app/Http/Controllers/Base/Controller.php` et répond par
`$this->json(...)`, pas par `response()->json(...)`.

L'erreur métier est `['message' => …]`. Ne pas introduire `['error' => …]` ni `['errors' => …]`.

L'enveloppe HTTP globale est dans `bootstrap/app.php` — toute `HttpExceptionInterface` sur une
route `api/*` devient `{message}` avec son statut.

> ⚠️ Un second `app/Http/Controllers/Controller.php` coexiste, presque inutilisé. Étendre
> `Base\Controller`, jamais celui-là.

## Le filtrage/tri/include passe par `HasQueryBuilder`

**Fichier exemplaire : `app/Models/Property.php`.** Le cœur est
`app/Models/Concerns/HasQueryBuilder.php` — `static::buildQuery(?Builder, ?Request): QueryBuilder`,
piloté par **7 propriétés statiques déclaratives** sur le modèle :

| Propriété | Effet |
|---|---|
| `$requestFilterable` | `filter[col]=` exact |
| `$requestFilterablePartial` | `filter[col]=` partiel |
| `$requestRangeFilters` | génère `filter[col_min]` / `filter[col_max]` |
| `$requestSearchFields` | `filter[search]=` (route vers Scout si le modèle est `Searchable`, sauf `rechercheParLaBase()` ; sinon LIKE) |
| `$requestSortable` | `sort=-col` |
| `$requestLoadable` | `include=relation` |
| `$requestCountable` | `include=relationCount` |
| `$queryFields` | `fields[table]=` — les sparse fieldsets |

Point d'extension : `customQueryFilters()`. Override complet quand il faut un sort maison —
précédent : `MaintenanceRequest::buildQuery()` avec `app/Sorts/MaintenancePrioritySort.php`.

**Deux contraintes d'ordre, déjà payées et documentées dans le code :**

1. `allowedFields` **doit** être appelé avant `allowedIncludes`, sinon spatie lève
   `UnknownIncludedFieldsQuery` (`HasQueryBuilder.php`).
2. Les colonnes des relations chargeables sont préfixées du nom de table (`properties.id`), sinon
   `fields[properties]=… + include=property` lève `InvalidFieldQuery` (`HasQueryBuilder.php`).

Un modèle neuf exposé en liste les déclare — c'est ce qui rend la règle des sparse fieldsets
tenable côté front.

> ✅ **Il n'y a plus qu'un mécanisme de filtrage** (TCK-307) : `HasQueryBuilder`. Le DSL maison
> `scopeFilter()` avait **zéro appelant** contre 46 `buildQuery()` — il est supprimé.
>
> Ce qui coûtait n'était pas ses dix-neuf lignes, c'était l'**ambiguïté** : *deux mécanismes
> également disponibles sur le même modèle ne se lisent pas « un vivant, un mort », ils se lisent
> « deux conventions, choisis »* — et qui prenait le mauvais écrivait du code qui **marchait** en
> sortant du contrat de lecture (ni sparse fieldsets, ni `include=`, ni Scout, ni tri déclaré).
>
> `scripts/check-filtering-single-mechanism.mjs` (Repo CI) garde la suppression **y compris sous un
> autre nom** : son contrôle C refuse tout scope à paramètre `array` qui déroule des `where()` en
> boucle. ⚠ Il ne voit **pas** le filtrage ad hoc en contrôleur ; il y en a, et certains sont
> délibérés (TCK-281, « Hors périmètre »). [Détail](../docs/journal-des-corrections.md#j-20).

## Modèles — `AbstractModel`

`app/Models/Bases/AbstractModel.php` = `Model` + `HasQueryBuilder`, **et rien d'autre depuis
TCK-326** : le second trait, `BaseModelTrait`, ne portait plus que du code mort et a été supprimé
avec son fichier (cf. § *Recherche*). **Tous les modèles l'étendent, sauf quatre** :
`PlatformMetricDaily` et `Embedding` (extends `Model`), et deux exceptions justifiées par leur classe parente : `User` (extends `Authenticatable`) et
`ConversationParticipant` (extends `Pivot`).

Il y en avait une troisième — `NotificationPreference` étendait `Model` **sans justification**, et
perdait donc tout le pipeline. Elle a été ramenée sur `AbstractModel`. Un écart non documenté ne
reste pas un écart : le suivant le lit comme un précédent.

Les enums vivent dans **`app/Models/Enums/`** — il n'existe **pas** de `app/Enums/`.

Traits partagés : `app/Models/Concerns/` (`ls` avant d'en écrire un).

Audit : `app/Models/Bases/Auditable.php` (`LogsActivity` + `logFillable()->logOnlyDirty()`). Les modèles
audités le portent ; `User` redéfinit ses propres options avec une whitelist excluant password et 2FA.

## Autorisation — capacités et profils polymorphes (TCK-278)

**`spatie/laravel-permission` n'est plus installé.** Ni dans `composer.json`, ni dans
`composer.lock`. Une garde CI casse sur tout import `Spatie\Permission\`.

Trois briques :

1. **Profils** — `app/Models/Profiles/` : `OwnerProfile`, `AgentProfile`, `AgencyAdminProfile`,
   `ServiceProviderProfile`, `PlatformProfile` (+ 1 pivot de collaboration, celui du prestataire).
   Le courtier a quitté le code et la base (ADR-0030).
2. **Capacités** — `app/Models/Enums/Capability.php` : enum string de cas `<domaine>.<verbe>`, avec
   `domain()`.
3. **Résolution** — `app/Services/Membership/MembershipCapabilityResolver::allows(User, Capability,
   ?Agency): bool`. Table de vérité définie en code, **modèle additif** (OR entre profils).

L'API publique côté identité est le trait `app/Models/Concerns/HasProfiles.php` :
`hasProfileAt()`, `isOwnerAt()`, `isAgentAt()`, `isAgencyAdminAt()`, `profileTypes()` (remplace
l'ancien `getRoleNames()`), `canActAt(Capability, ?Agency)`.

**Pont de rétrocompatibilité** : `AppServiceProvider::bootGatesAndPolicies()` enregistre
une `Gate::define()` par capacité — c'est ce qui fait que `$user->can('leases.terminate')` fonctionne
encore. La Gate dérive l'agence dans l'ordre : 2ᵉ argument de `can()` → `request()->activeProfile()`
→ `$user->agency_id`.

`Gate::before(… agitEnConsole() ? true : null)` est le bypass du super-admin, **dans la console seulement** ([ADR-0144](../docs/adr/0144-le-super-admin-n-a-la-vue-plateforme-que-dans-la-console.md)) :
`User::agitEnConsole()` = super-admin **et** requête sous `/api/admin/*`. **Toute exception à la frontière d'agence
se juge sur `agitEnConsole()`, jamais sur `isSuperAdmin()`**, qui ne garde que l'identité (entrer dans la console,
jetons, cooptation, une cible) — ses appelants sont recensés par `tests/Unit/Architecture/IsSuperAdminRecensementTest.php`.
Dans `/app`, le super-admin est un compte comme un autre. Le bypass est enregistré une seule fois
(`AppServiceProvider::bootGatesAndPolicies()`).

> ✅ **Une policy DÉSIGNE ses capacités, elle ne les nomme plus** (TCK-297) : `viewCapability()` /
> `createCapability()` / `updateCapability()` / `deleteCapability()`, typées `?Capability` — la
> faute est **inexprimable**. `null` signifie « pas gardé par capacité », **ce qui refuse** : lire
> n'est pas un privilège catalogué, c'est le périmètre d'agence qui le porte (principe n°2).
>
> ⚠️ **Une ability non définie ne lève pas, elle REFUSE** — tout le monde sauf le super-admin, sans
> trace. Même chose pour une policy jamais liée dans `AppServiceProvider::bootGatesAndPolicies()`.
> C'est la panne la plus silencieuse de cette couche. [Ce qu'elle a coûté](../docs/journal-des-corrections.md#j-21).
>
> ⚠️ `BasePolicy::view()`/`update()` sans capacité déclarée **refusent** : une policy qui doit
> ouvrir la lecture au propriétaire et à l'agence écrit sa règle explicitement.

> ✅ **UNE convention d'autorisation, et une garde qui la tient** (TCK-306). Une règle
> d'autorisation vit dans une policy sous `app/Policies/` ; le contrôleur l'invoque par
> `$this->authorize('view', $model)` — `Base\Controller` porte `AuthorizesRequests`.
> `scripts/check-controller-authorization.mjs` (Repo CI) casse si un contrôleur redéfinit une
> règle, **sous n'importe quel nom** : elle cherche une forme, pas deux noms.
>
> *Un inventaire qui cherche des noms mesure les noms qu'il connaît* — elle a trouvé 19 helpers
> sous 19 noms différents que le grep d'origine ne voyait pas. Ces 19 sont hors périmètre et
> inscrits dans les exemptions justifiées : la dette est comptable, plus invisible.
> [Les deux pièges à connaître avant d'en déplacer une de plus](../docs/journal-des-corrections.md#j-22).
>
> ℹ️ Les trois docblocks qui décrivaient encore spatie sont corrigés. Le package n'existe plus
> depuis TCK-278 ; si un commentaire le mentionne ailleurs, il décrit un mécanisme supprimé.

## Profil actif — `ResolveActiveProfile`

`app/Http/Middleware/ResolveActiveProfile.php` résout dans cet ordre : header `X-Profile-Id` ou
`?profile_id` (403 si non possédé) → header `X-Active-Profile-Hint` (ignoré si invalide) → cookie
`active_profile_id` → **dernier espace retenu** sur le compte (`users.metadata.last_active_profile`,
ignoré s'il n'est plus un profil actif du compte, jamais lu sous impersonation — TCK-2620) →
auto-bascule si l'utilisateur n'a de profils que dans **une** agence, ou n'a qu'**un** profil (le
prestataire, sans agence — TCK-2800) → rien. L'ordre et ses raisons :
[ADR-0004](../docs/adr/0004-profil-actif-resolu-par-middleware.md), amendements du 2026-11-10 et du 2026-11-14.
`/api/auth/me` rend le profil lié (`active_profile_id`).

Le profil est stocké dans `$request->attributes['active_profile']` et lu par la macro
`request()->activeProfile()` (`AppServiceProvider`). Le middleware est **append** sur le
groupe `api` — donc après l'authentification — et résout Sanctum manuellement pour les endpoints à
auth optionnelle.

`users.agency_id` **a été droppée** (TCK-142). `User::getAgencyIdAttribute()` est un accesseur de
compatibilité qui dérive l'agence du profil actif.

## Validation — une seule convention, et une garde qui la tient

**Toute validation vit dans un `FormRequest` étendant `app/Http/Requests/BaseFormRequest.php`.**
Il n'y a plus de validation en ligne dans un contrôleur, et `scripts/check-inline-validation.mjs`
(Repo CI) casse le build si on en réintroduit une — sous **quatre** orthographes :
`$request->validate(`, `$this->validate(`, `validator(`, `Validator::make(`.

> ⚠️ **Une convention qui n'existe que dans un document est lue une fois, par ceux qui la
> respectaient déjà.** Cette section disait déjà « deux conventions, et laquelle choisir » et n'a
> rien freiné — 120 `validate()` inline dans 58 contrôleurs. C'est la garde qui tient la règle.
> [Détail : TCK-305, ardoise D-32](../docs/journal-des-corrections.md#j-23).

⚠️ **Deux pièges payés pendant la convergence, à connaître avant d'en déplacer une de plus :**

1. **Les règles perdent le contexte du contrôleur.** Un `$this->allowedRoles()`, un
   `self::TASKABLE_TYPES` ou un `$request` recopiés tels quels dans un `rules()` produisent une
   **500 à l'exécution**, pas une erreur de compilation. Sept cas mesurés sur 120 déplacements, et
   **un seul** a été attrapé par un test — les six autres l'ont été par un balayage systématique
   des jetons `$this->` / `self::` / `static::` / `$request` dans les classes générées. Déplacer la
   constante dans le FormRequest et la faire relire par le contrôleur (`XRequest::LA_CONSTANTE`)
   est la sortie propre : une `private const` de contrôleur n'est pas une source partageable.
2. **La validation d'un FormRequest court AVANT le corps du contrôleur.** Si l'action vérifiait
   quelque chose avant de valider — un `firstOrFail()`, un `authorizeManage()` — l'ordre s'inverse,
   et le code de réponse change dans le cas croisé.

   **C'est arrivé sur 65 méthodes, et c'est corrigé.** Elles autorisaient avant de valider ; le
   déplacement leur a fait rendre **422 au lieu de 403** pour un appel à la fois non autorisé et mal
   formé. Hors contrat (« mêmes codes de réponse »), et un renseignement gratuit — noms de champs,
   contraintes, énumérations — offert à qui n'a aucun droit sur la ressource.

   **La règle, désormais : si l'action autorisait avant de valider, l'autorisation va dans
   `authorize()`**, qui s'exécute avant la validation. Pour 35 des 65, c'est une simple
   **délégation** — `$this->user()?->can('update', $this->route('property')) === true` — et la règle
   reste dans sa policy. Les 30 autres portent des règles qui ne sont pas encore dans une policy :
   elles sont **reprises** dans `authorize()`, et les trois qui étaient partagées entre classes
   sœurs vivent dans `App\Http\Requests\Concerns\AuthorizesTransitionally` — un trait qui annonce
   sa propre péremption, à convertir en délégations par le ticket qui migrera les 17 helpers hors
   périmètre de TCK-306.

   ⚠️ **Le vrai défaut n'était pas l'inversion, c'est que RIEN ne l'observait** : 163 fichiers de
   test assertaient 403 ou 401, tous verts, et pas un ne postait un corps invalide en même temps.
   `tests/Feature/Validation/AuthorizationPrecedesValidationTest.php` épingle désormais les quatre
   mécanismes, chaque cas doublé de son versant « autorisé → 422 » pour qu'un `authorize()` qui
   refuserait tout le monde ne puisse pas le rendre vert.

   Quand c'est un **404** qui doit primer, même principe : résoudre dans le FormRequest — c'est ce
   que fait `Public\PublicPropertySlugRequest`, qui garde le 404 avant le 422.

`BaseFormRequest` apporte trois choses qu'on ne veut pas réécrire :

- `authorize()` retourne **`false`** par défaut — *fail-closed*, chaque sous-classe doit surcharger.
  ⚠ **La RÈGLE d'autorisation ne migre pas ici, son INVOCATION oui** : la règle appartient aux
  policies (principes non négociables 1 et 2, TCK-306), et `authorize()` ne fait que l'appeler —
  c'est ce qui rétablit l'ordre autorisation-puis-validation (cf. piège 2 ci-dessus). Un
  `authorize()` qui retourne `true` sec ne se justifie que sur un endpoint dont le contrôleur
  n'autorisait rien avant de valider ;
- **une écriture se valide sur le corps seul** (TCK-612) : pour `POST`/`PUT`/`PATCH`/`DELETE`,
  `validationData()` ne lit que le corps et les fichiers, et `getValidatorInstance()` retire de la
  query toute clé réglée venue d'elle seule — ni `validated()` ni `input()` ne la voient ; les clés
  sans règle (`include`, `fields`, `lang`) restent lisibles, et `authorize()` lit la requête entière.
  Une exception se déclare dans `$queryKeysAcceptedOnWrite` (`token` de la désinscription d'alerte,
  `filter` de la purge des invitations), recensées par
  `tests/Feature/Validation/QueryNeverFeedsAWriteTest.php`. Que tout `app/Http/Requests` étende
  `BaseFormRequest`, `Auth/` et `Admin/` compris et sans exemption, est gardé par
  `tests/Unit/Architecture/FormRequestEtendBaseFormRequestTest.php` ;
- `prepareForValidation()` normalise récursivement : trim de toutes les chaînes, chaîne vide →
  `null` — **le corps seul pour une écriture**, toute l'entrée pour une lecture (TCK-612).

  ⚠ **Ce n'est PAS un changement de comportement, et j'avais écrit le contraire ici.** Laravel monte
  `TrimStrings` et `ConvertEmptyStringsToNull` en middleware **global**
  (`Illuminate\Foundation\Configuration\Middleware`, lignes 461-462) ; `bootstrap/app.php` ne les
  retire pas, et tous deux traversent les tableaux imbriqués. Les deux mécanismes sont donc
  **redondants**, et les endpoints qui validaient en ligne recevaient déjà des chaînes trimées et
  des `""` convertis en `null`. **TCK-305 n'a rien changé sur ce point.**

  Mesuré par trois ablations, parce que la première ne permettait pas de conclure : retirer
  `prepareForValidation()` seul → **4 verts** ; retirer le middleware global seul → **4 verts** ;
  retirer **les deux** → **4 rouges**. *Une ablation qui laisse vert ne prouve pas que le
  mécanisme est inutile — elle prouve qu'un autre le couvre, et il faut alors chercher lequel.*

  Le contrat est épinglé par `tests/Feature/Validation/BaseFormRequestNormalizationTest.php`, qui
  vise la **propriété observable** et non l'une des deux implémentations.

La validation d'enum passe par `Rule::enum(XEnum::class)`. `app/Rules/` contient les règles
réutilisables (`PhoneRule`, `StrongPasswordRule`…) : y chercher avant d'en écrire une inline.

## Pagination — la forme canonique

**Elle se construit en UN seul endroit : `app/Http/Responses/PaginationMeta.php`** (TCK-304). Ne
jamais la recopier — `scripts/check-pagination-envelope.mjs` (Repo CI) casse le build si on le fait.

```php
// dans un contrôleur (il étend Base\Controller)
return $this->paginated($paginator, XResource::collection($paginator)->toArray($request));

// avec un compteur métier propre à l'endpoint, ou d'autres racines que `data`
return $this->paginated($paginator, $data, ['pending_count' => $paginator->total()]);
'meta' => $this->paginationMeta($paginator, ['unread' => $n]),

// hors contrôleur, ou sans paginateur Eloquent (résultat Meilisearch)
'meta' => PaginationMeta::of(total: $n, perPage: $perPage, currentPage: $page),
```

Rend **ces quatre clés, et elles seules** — `total`, `per_page`, `current_page`, `last_page` —
suivies des compteurs métier passés en `extra`. Une clé canonique passée en `extra` est ignorée :
le paginateur fait foi.

> ⚠️ **Ces quatre clés, et elles seules.** Cette section a énoncé la règle pendant des mois en la
> voyant se dégrader sous elle : *une convention qui n'existe que dans un document est lue une
> fois, par ceux qui la respectaient déjà.* C'est la garde qui la tient, pas ce paragraphe.
> [Ce que la convergence a coûté, et les deux symptômes muets](../docs/journal-des-corrections.md#j-23).

## Ressources — `BaseResource`

`app/Http/Resources/Bases/BaseResource.php` fournit `iso(?DateTimeInterface)`,
`calendarDate(?DateTimeInterface)`, `enumValue(?BackedEnum)`, `enumLabel(?BackedEnum, $group,
$locale)` et `mediaUrl($collection, ?$conversion)`.

**Les dates : deux types, deux helpers, et la forme se déduit du CAST du modèle** (ADR-0018,
TCK-327). Un attribut casté `datetime` — `created_at`, `signed_at` — passe par `iso()` et sort en
`2026-08-17T12:34:56+00:00`. Un attribut casté `date` — `due_date`, `period_start`, `issue_date` —
passe par `calendarDate()` et sort en `2026-08-17`. Rien d'autre :
`scripts/check-resource-date-format.mjs` (Repo CI) refuse `toISOString`, `toIso8601String`,
`toDateString`, `toDateTimeString` **et `->format(`** dans ces fichiers, et
`tests/Unit/Http/Resources/DateRepresentationTest.php` fige les chaînes exactes.

**Toutes les ressources l'étendent** (TCK-308), et `scripts/check-resources-extend-base.mjs` (Repo CI)
casse sur la première qui ne le ferait plus. Elles n'étaient que **7, puis 7, puis 8** aux mesures
des 12, 16 et 17 août — le profil d'une convention écrite que rien ne mesure : elle n'était pas
violée par malveillance, elle était **invisible** au moment d'écrire le fichier suivant, parce que
`extends JsonResource` est ce que rendent l'IDE, `artisan make:resource` et les 36 fichiers voisins.
*Une convention sans garde ne converge pas, elle stagne.*

> ⚠️ **La garde couvre l'HÉRITAGE, pas l'EMPLOI — et l'écart est réel, pas théorique.** Étendre
> `BaseResource` ne veut pas dire employer ses cinq helpers.
>
> ⚠️ **`BaseResource` n'offre aucun helper de montant, et c'est délibéré** — il ne peut donc pas en
> changer la représentation (principe non négociable n°3 : XOF n'a pas de sous-unité).
> `tests/Unit/Http/Resources/AmountRepresentationTest.php` fige ce point, vérifié par ablation.
>
> Les dates sont converties et gardées (ADR-0018, `check-resource-date-format.mjs`,
> `DateRepresentationTest.php`). **Restent non gardés** : `enumValue`, `enumLabel`, `mediaUrl` —
> même famille, coût de contrat non mesuré. [Le détail du chantier](../docs/journal-des-corrections.md#j-24).

Pour du code neuf : `BaseResource`, et employer ses helpers plutôt que refaire la conversion.

## Médias — deux disques, et le défaut est le PRIVÉ (ADR-0029)

`config('media-library.disk_name')` est le disque **privé** (`MEDIA_PRIVATE_DISK` : `local` en dev
et en test, `r2-private` en préproduction et production). Une collection **publique** le déclare :
`->useDisk(config('media-library.public_disk_name'))` (`MEDIA_PUBLIC_DISK` : `public`, puis
`r2-media`). `tests/Feature/Media/MediaDiskCollectionsTest.php` énumère les collections publiques
attendues et rougit si l'une change de disque ou si une nouvelle apparaît sans y être listée.
**Fichier exemplaire : `app/Models/Property.php::registerMediaCollections()`.**

Trois règles, toutes payées pendant TCK-538/539/545 :

1. **Jamais `$media->getPath()`** : sur R2, il n'y a pas de fichier local. Lire par
   `Storage::disk($media->disk)` ; une bibliothèque qui exige un chemin passe par
   `PrivateMediaAccess::withLocalCopy()`. `scripts/check-media-getpath.mjs` (Repo CI) le garde.
2. **Un fichier privé ne sort que par `App\Services\Media\PrivateMediaAccess`**, après
   l'autorisation : `stream()`, `redirect()` (URL présignée 5 min), `signedUrl()` (route signée
   `media.private.show`). Jamais `getUrl()` sur un média privé.
3. **`Storage::fake('r2-…')` ne prouve RIEN sur R2** : c'est un disque local, où `getPath()`
   fonctionne. Un test d'indépendance au disque passe par `Tests\Support\RemoteDiskFake::install()`,
   dont `path()` est relatif comme sur S3 (mesuré : le code d'origine restait vert sous
   `Storage::fake`, 3 rouges sur 11 sous `RemoteDiskFake`). Son en-tête dit ce qu'il ne simule pas.

`Tests\TestCase::setUp()` fake les deux disques de médias par défaut : sans cela, une vingtaine de
classes déposaient leurs pièces de test dans le vrai `storage/app/private`.

Les URL publiques sont **versionnées** (`version_urls`) et les conversions `preview`/`full` sont **en
file `media`** : l'API retombe `full → preview → thumbnail → null` par
`App\Services\Media\PublicPhotoUrl::upTo()`, jamais sur l'original sans `viewRaw` (TCK-356).

## Routes

`routes/api.php` fait un `glob(__DIR__.'/api/*.php')`. Un
fichier par domaine métier ; le compte se prend par `php artisan route:list --json | jq length`. **Fichier exemplaire : `routes/api/properties.php:16-70`.**

Conventions : groupe `Route::middleware('auth:sanctum')` (38 occurrences), nommage systématique
`->name('domaine.action')`, et **les routes littérales se déclarent avant les paramétrées** (des
commentaires `TCK-NNN` marquent les cas où l'ordre importe).

**L'authentification vit sous un seul namespace : `App\Http\Controllers\Api\Auth\`** (TCK-309,
ex-dette D-40). Elle était partagée entre `Controllers\Auth\` (8 fichiers) et
`Controllers\Api\Auth\` (5) **sans qu'aucune règle n'ait jamais été écrite** — alors que les treize
servent la même surface `api/auth/*`, câblée depuis le même et unique `routes/api/auth.php`. Le
reste du dépôt avait déjà tranché (139 contrôleurs sous `Api/`, 26 hors).
`scripts/check-auth-controller-namespace.mjs` (Repo CI) le garde, des deux côtés : aucun namespace
`…\Auth` ailleurs, **et** tout contrôleur câblé par `routes/api/auth.php` sous ce namespace-là.

> ⚠️ **Un namespace qui bouge et une route qui bouge se ressemblent dans un diff, et seule la
> seconde casse les clients.** Prouver un déplacement par comparaison de `php artisan route:list`
> avant/après, jamais par relecture. *[516 routes, diff vide](../docs/journal-des-corrections.md#j-25).*

Le namespace `/api/admin/*` est gardé par le middleware alias `super-admin`
(`app/Http/Middleware/EnsureSuperAdmin.php`) : 401 si non authentifié, 403 si non super-admin.

**Il n'y a pas de `throttle:api` global.** Le rate limiting est nommé, défini dans
`AppServiceProvider::bootRateLimiters()` : la liste et les seuils s'y lisent. Le helper `visitorRateLimitKey()` résout le token Sanctum
*directement* via `PersonalAccessToken::findToken()` — parce que le throttle tourne **avant**
`ResolveActiveProfile`.

## Câblage — tout passe par `AppServiceProvider`

Structuré en helpers privés nommés (`bootRateLimiters`, `bootObservers`,
`bootGatesAndPolicies`, `bootAuthEventListeners`, `registerSmsServices`…). Il n'y a pas
d'`EventServiceProvider`.

⚠️ **MAIS LA DÉCOUVERTE AUTOMATIQUE D'ÉVÉNEMENTS EST ACTIVE, et ce paragraphe a affirmé le
contraire.** Il disait *« ni d'auto-discovery d'événements »*, et **cette phrase a coûté 20
écouteurs enregistrés deux fois** (TCK-443) : on inscrivait à la main ce que Laravel posait déjà
en scannant `app/Listeners`. Un doublon n'échoue pas — il exécute l'effet deux fois, et personne
ne le voit tant que l'effet est idempotent.

**Un écouteur neuf ne s'inscrit donc PAS dans un helper `boot*`.** Il se nomme
`app/Listeners/<Domaine>/<Nom>.php`, type-hinte son événement dans `handle()`, et c'est tout. Un
`listen()` explicite en plus le double.

> **La découverte se mesure, elle ne se déduit pas d'un fichier de configuration** — c'est
> précisément l'erreur que ce paragraphe portait. La sonde est un test du dépôt :
> `tests/Feature/Events/EventListenerDuplicationTest.php::test_discovery_is_still_on`, qui assert
> que `DispatchAlerts@handle` est bien enregistré sur `Activity` **sans qu'aucun `listen()` ne le
> déclare**. Et `test_no_listener_is_registered_twice` rougit sur tout doublon réintroduit.

Les six helpers `boot*EventListeners` qui existaient sont **supprimés** : ils étaient vides une
fois les doublons retirés. Restent `bootAuthEventListeners` (le seul câblage d'événement encore
explicite) et les huit helpers non événementiels.

**Pattern driver/registry**, récurrent et systématique : une interface + N drivers + un binding
conditionnel par config. Instances : SMS (`SmsDriverInterface` + Orange/Mtarget/LAfricaMobile/Log +
`SmsRouterDriver`), WhatsApp (`WhatsappDriverInterface` + CloudApi/Log), Paiements (`PaymentDriverContract` + LemonSqueezy/OrangeMoney/Wave), Parsing
bancaire (`StatementParserInterface` + Csv/Ofx + factory), Intégrations (`IntegrationProvider` +
registry). Un nouveau fournisseur suit ce patron, sans exception.

## Services

**Aucune classe de base ni interface commune** — ce sont des classes
PHP simples résolues par le container. `app/Services/Model/` est le fourre-tout
historique CRUD ; les domaines récents ont leur propre dossier (`Accounting`, `Membership`,
`Permissions`, `Privacy`, `Reporting`, `Profiles`). **Un service neuf va dans un dossier de domaine,
pas dans `Model/`.**

`app/Domain/` n'est **pas** une couche DDD : c'est un espace de catalogues définis en code
(`Settings/EditablePlatformSettings`, `Features/Flag`, `Alerts/AlertableEvents`,
`Integrations/Providers/`).

## Recherche

**7 modèles** sont `Searchable` : `Property`, `Document`, `Message`, et — depuis TCK-281 —
`Customer`, `MaintenanceRequest`, `Agency`, `User`. **Ne pas recopier cette liste ailleurs** : elle
se dérive du code (`App\Support\Search\SearchableModels`, et `grep -rl 'use Laravel\Scout\Searchable'
app/Models`). Le driver est `SCOUT_DRIVER` (`meilisearch` en développement docker, en CI et en
production ; `collection` est un défaut historique qui ne prouve rien — il filtre en PHP sur une
collection Eloquent).

> ✅ **Il n'y a plus qu'UN chemin qui compose Scout et Eloquent** : `HasQueryBuilder`
> `filter[search]`, avec l'ordre de pertinence **restitué** (TCK-281). Le DSL maison
> `scopeWithSearch()` — pertinence perdue — a été supprimé (TCK-326) avec `BaseModelTrait` devenu
> vide ; `AbstractModel` = `Model` + `HasQueryBuilder`.
>
> `scripts/check-filtering-single-mechanism.mjs` **contrôle D** garde la suppression par FORME
> autant que par nom : un scope de `app/` qui entre par Scout (`::search(`) et recompose dans
> Eloquent (`whereIn`/`whereRaw`/`keys`) casse la CI, **même renommé**.
> [Pourquoi c'était un doublon *inférieur*, et non inerte](../docs/journal-des-corrections.md#j-20).

Sur le chemin survivant, le callback mémorise l'ordre des ids rendus par Meilisearch
(`HasQueryBuilder::$searchRelevanceIds`) et le contrôleur le rejoue via
`Model::defaultSortsWithRelevance('-created_at')` → `App\Sorts\SearchRelevanceSort`, un `CASE`
portable. ⚠ Sa justification citait SQLite et MySQL, deux moteurs que le dépôt n'a plus depuis
ADR-0020 ; re-mesuré le 2026-08-22 sur le moteur réel, `SELECT FIELD(1,2,3)` rend
`ERROR: function field(integer, integer, integer) does not exist` sur PostgreSQL 17.11 — la
conclusion tient, ses raisons sont datées. **Le résultat se passe à `defaultSorts()`, jamais à
`allowedSorts()`** : un `sort=` explicite du client reste souverain, la pertinence n'agit qu'à
défaut.

⚠️ **Un contrôleur qui écrit `->defaultSort(…)` en dur sur un modèle `Searchable` reprend la
recherche tolérante aux fautes et jette le classement.** C'était l'état d'avant TCK-281, et il
cochait un AC sans le tenir.

⚠️ **Le cap `HasQueryBuilder::SEARCH_ID_CAP` (5000) échoue en silence** : Meilisearch rend au plus
5000 ids **globaux** *avant* l'intersection avec le scope tenant. Une correspondance de l'agence de
l'appelant classée au-delà de ce rang global disparaît sans message ni compteur tronqué.

⚠️ **Les consoles super-admin (`/api/admin/agencies`, `/api/admin/users`) n'empruntent aucun des deux
chemins** : elles écrivent leur propre `LIKE` SQL. Elles restent strictes, par choix (TCK-281,
« Hors périmètre ») — pas par oubli.

⚠️ **`Property` cherche par la base, pas par Scout, sur `buildQuery()`** (TCK-578, ADR-0008 amendé le
2026-11-16) : `Property::rechercheParLaBase()` rend `true`, et `filter[search]` prend alors le repli
SQL de `HasQueryBuilder` bien que le modèle soit `Searchable`. Tous les appelants de `buildQuery()`
sont des consoles qui listent brouillons, biens en attente, refusés et privés — que l'index
**public** ne contient pas. Le prix est assumé : ni tolérance aux fautes ni pertinence du moteur ;
la référence exacte passe en tête (`rangDeRechercheSql()`). La recherche publique reste au moteur
(`PropertySearchService`). Un autre modèle dont l'index ne contient pas tout ce que sa console liste
surcharge le même point (défaut : `false`).

⚠️ **Une migration qui réécrit une colonne indexée réimporte son modèle** — ou au moins les lignes
qu'elle touche (P122.04, décision du porteur du 2026-10-23). Une colonne est indexée dès que
`toSearchableArray()` la lit. Une écriture par `DB::table()->update()` ne passe pas par
l'observateur de Scout, et `docker/release.sh` ne réimporte que sur un écart de l'empreinte
`.search-shape` (la *forme* des index, jamais leurs *données*) ou sur un index vide : sans
réimportation, l'index garde l'ancienne valeur, sans erreur. Cas qui l'a montré :
`LegacyFeaturedConversion`, appelée par la migration `2026_10_12_500400`, passe `featured` à `false`
par `DB::table('properties')->update()` pour un bien sans agence ; l'index garde `featured = true`,
et le vivier des vedettes (`PropertySearchService::featuredPool()`, qui filtre `featured = true`
dans l'index) sert ce bien en emplacement sponsorisé sans boost (mesuré le 2026-10-22). Il n'y a pas
de gabarit de migration (`stubs/`) qui le rappelle : c'est cette ligne qui le dit.

## Tâches planifiées

Le scheduler est **entièrement** dans `routes/console.php`, **chaque entrée annotée d'un commentaire
`TCK-NNN` qui explique son idempotence**. Tenir cette convention : un job planifié non idempotent est
un incident qui n'arrive qu'en production.

Le compte ne s'écrit pas ici, il se prend (ce paragraphe a annoncé « 13 `Schedule::job()` et 6
`Schedule::command()` » quand il y en avait 24 et 26, P05.07) :

```bash
grep -cE '^\s*Schedule::job\(' routes/console.php       # appels Schedule::job
grep -cE '^\s*Schedule::command\(' routes/console.php   # appels Schedule::command
php artisan schedule:list                               # les événements : un appel dans une boucle
                                                        #   (le battement de file) en compte plusieurs
```

⚠️ **`->withoutOverlapping()` ne protège pas la même chose selon l'entrée** (P05.07, relu dans
`Illuminate\Console\Scheduling\Schedule::job()`) :

- sur un **`Schedule::command()`**, le verrou est tenu pendant que la commande tourne : deux
  exécutions ne se chevauchent pas ;
- sur un **`Schedule::job()`**, le scheduler n'exécute qu'une fermeture qui **met le job en file** : le
  verrou est rendu dès la mise en file. Il empêche deux mises en file simultanées, **jamais** deux
  exécutions du job dans les workers. Seuls les jobs qui portent eux-mêmes le middleware
  `WithoutOverlapping`, ou `ShouldBeUnique`, sont bornés à l'exécution :
  `grep -rlE 'WithoutOverlapping|ShouldBeUnique' app/Jobs`.

Même portée pour **`scheduled_task_runs`** (`ScheduledRunRecorder`) : pour un `Schedule::job`, la
ligne mesure la mise en file — quelques millisecondes, `finished` même quand le job échoue ensuite.
L'échec d'un job ne se lit que dans `failed_jobs`, ou par l'alerte au premier échec des jobs qui
portent `AlertsOnFirstFailure` (TCK-772).

**Le verrou d'exécution des balayages n'est pas retenu tant que chaque job planifié est idempotent**
(décision du porteur du 2026-10-25, P05.07) : deux exécutions concurrentes d'un même balayage doivent
rendre le même état qu'une seule. C'est cette idempotence, dite par le commentaire `TCK-NNN` de
l'entrée, qui tient lieu de verrou. Un job planifié qui ne peut pas l'être prend le middleware
`WithoutOverlapping` (ou `ShouldBeUnique`) dans le même changement, et le dit dans son commentaire.

Commandes maison : signature `{domaine}:{verbe-kebab}` — **le préfixe est un DOMAINE, jamais le
nom du produit**. `scripts/check-command-prefixes.mjs` (Repo CI) le garde. **Fichier exemplaire :
`app/Console/Commands/MediaCleanup.php`.**

> ✅ **Le préfixe est `platform:`, pas `takussan:`** (TCK-309, ex-dette D-38).
> `platform:create-super-admin` **crée** l'opérateur (user + 2FA + codes de secours) ;
> `platform:grant-super-admin` **promeut** un user existant — ce n'est pas le même travail.
>
> ⚠️ **L'ancien nom reste un alias déprécié, et ce n'est pas de la prudence** : `docs/features.md`
> §2.1 le prescrit encore. Il se retire dans cet ordre — mettre `docs/features.md` à jour, retirer
> `$aliases`, puis vider `ALIAS_DEPRECIES_TOLERES` dans la garde, **qui rougit si l'alias disparaît
> sans qu'on l'y ait déclaré**. [Pourquoi](../docs/journal-des-corrections.md#j-26).

## Tests

**~2 170 fichiers de test, ~14 300 tests, ~380 000 lignes** (2026-11-28 ; `find tests -name '*Test.php' | wc -l`,
`grep -rhoE 'public function test_|#\[Test\]' tests | wc -l`). ⚠ Ordre de grandeur, pas un compte à tenir : cette
ligne annonçait « 377 fichiers » le 2026-08-22, la suite avait quintuplé sans qu'elle bouge.

### Une classe par module ; remplacer, ne pas empiler (ADR-0140)

Le relevé du 2026-11-28 : peu de tests inutiles (~2,7 %), mais une suite qui grossit par **accrétion** — 1 738
fichiers ajoutés en 8 semaines, 22 retirés ; 2 095 fichiers sur 2 166 nés d'un ticket.

- Un test neuf va dans la classe du **module ou de la règle** qu'il éprouve, nommée par eux, jamais dans un fichier
  nommé par le ticket. Le ticket se cite dans le nom ou le docblock du test.
- Le ticket qui crée ou approfondit un module (`GestesDe…`, `*Lisibles`, lecteur de réglages…) **retire dans la même
  PR** les tests qu'il absorbe.
- **Un retrait se prouve par ablation, par grappe** : muter la règle en production, un test restant doit rougir ;
  sinon le test se déplace. Les règles sacrées (argent, isolation, empreintes du Radar, idempotence) ne perdent un
  test que si un autre rougit à sa place.
- **Règle transversale = recensement** (planification, routes retirées, bornes, authentification, refus par espace).
- **Par l'interface** : pas de réflexion sur du privé, pas de doublure partielle d'un module de l'application ; un
  adaptateur factice derrière la couture. Exception : une garde de course qui épingle un `FOR UPDATE`.

`phpunit.xml` force **`DB_CONNECTION=pgsql` SANS REPLI** (ADR-0020, 2026-08-21) — et non plus
SQLite `:memory:`, comme cette ligne l'a affirmé jusqu'au 2026-08-22 —, plus
`QUEUE_CONNECTION=sync`, `CACHE_STORE=array`, `BCRYPT_ROUNDS=4`, `SCOUT_DRIVER=meilisearch`,
`LARAVEL_PDF_DRIVER=dompdf`. `DB_DATABASE` n'y est **plus** déclaré : sous SQLite `:memory:`,
chaque processus avait sa base gratuitement ; sur PostgreSQL, tous parlent au même serveur, et le
nom est donc engendré par processus (`Tests\Support\TestDatabase`). Même raison que
`SCOUT_PREFIX`, sur une cinquième ressource partagée par machine.

**`docker compose up -d postgres` est un prérequis dur de la suite**, au même titre que Meilisearch.

**La suite exige une instance Meilisearch** : `SCOUT_DRIVER=meilisearch` est forcé sans repli.
`./dev.sh services` la fournit.

**Ce fichier, `README.md` et `docs/` ne déclenchent pas API CI** et ne changent pas la clé
d'attestation (TCK-638, ADR-0063 §1) : aucune suite ne les lit. Un `.md` posé **ailleurs** dans
l'API — `app/`, `config/`, `routes/`, `database/`, `tests/fixtures/` — la déclenche toujours :
`CourtierAbsentTest` lit tous les fichiers de ces dossiers, quelle que soit l'extension.

### Quelle classe de base étendre — la règle, et elle est gardée (TCK-309)

**Trois bases, une par usage. Le choix se lit, il ne se devine plus.**

| Étendre | Quand | Ce que ça apporte |
|---|---|---|
| `PHPUnit\Framework\TestCase` | test **unitaire pur** : ni base, ni conteneur, ni HTTP | rien — et c'est le but : l'application ne démarre pas |
| `Tests\TestCase` | tout ce qui a besoin de **l'application** : modèles, services, commandes, jobs, policies | coupure Scout, `actingAsRole()`, `materializeRoleProfile()`, `assertJsonError()`, `assertJsonStructurePaginated()` |
| `Tests\ApiTestCase` | tout ce qui frappe une route **`/api/*`** | + `apiActingAsRole()` et les verbes `apiGet/apiPost/…`, qui authentifient par le garde **`sanctum`** |

⚠️ **Ne jamais étendre `Illuminate\Foundation\Testing\TestCase` en direct.** C'est
`Tests\TestCase::setUp()` qui coupe la synchronisation Scout ; l'éviter rallume l'indexation
synchrone pour ce test-là, **sans qu'il rougisse lui-même** — c'est la suite entière qui bascule,
plus tard, ailleurs (D-44). `scripts/check-test-base-classes.mjs` (Repo CI) refuse les deux fautes :
une base hors des trois, et **une quatrième classe de base**.

> **Une seule base de test : `Tests\TestCase`.** Il y en avait trois en chaîne, dont une sans usage
> propre. *Deux emplacements également plausibles ne restent pas deux : le suivant lit le désordre
> comme un précédent, et la quatrième base arrive sans que personne n'ait rien décidé.* Une
> quatrième se justifie par un quatrième **usage**, et se déclare alors dans `BASES_CANONIQUES`,
> sinon la CI casse. [Détail](../docs/journal-des-corrections.md#j-27).

> ✅ **Les tests visent le conteneur du dépôt, et c'est épinglé** : `phpunit.xml` déclare
> `MEILISEARCH_HOST=http://127.0.0.1:7701` et `MEILISEARCH_KEY=masterKey`, pour la même raison que
> `DB_HOST`/`DB_PORT` — *une suite qui dépend du `.env` ne mesure pas le code, elle mesure la
> machine.* [Ce que le `.env` faisait vraiment pointer](../docs/journal-des-corrections.md#j-27).
>
> ⚠ **Ne jamais ajouter `force="true"` à ces deux lignes.** La CI pose ses propres
> `MEILISEARCH_HOST`/`MEILISEARCH_KEY` en variables de job, et PHPUnit ne les écrase qu'avec
> `force` (`PhpHandler::handleEnvVariables()` : `if ($force || getenv($name) === false)`). Éprouvé
> par exécution : `MEILISEARCH_HOST=http://127.0.0.1:9999 php artisan test tests/Feature/Search/…`
> échoue à la connexion — la variable du shell l'emporte. `force` détournerait la CI de son propre
> service vers un hôte qui n'existe pas chez elle.

### Vitesse du harnais — ce qui l'a donnée, et ce qui la ferait perdre (TCK-3096)

- **La base se CLONE, elle ne se migre plus.** `Tests\Support\TemplateDatabase` tient un gabarit migré par arbre de
  travail (`takussan_gabarit_<hash>`) ; chaque processus fait `CREATE DATABASE … TEMPLATE` (~0,2 s au lieu de ~2 s). Le
  gabarit se reconstruit seul dès que changent `database/migrations`, `config/`, `composer.lock`, `phpunit.xml`, `.env` ou un
  fichier d'`app/` que les migrations chargent. Il **reste** entre deux exécutions, c'est voulu ; le supprimer ne casse rien.
- **`XDEBUG_MODE=off` devant `php artisan test`** : Xdebug chargé double le temps PHP, même sans débogueur.
  `bin/impacted-tests.php` le pose ; `./vendor/bin/pint --parallel` en a besoin aussi.
- **Les requêtes préparées côté serveur et le JIT de PostgreSQL sont coupés** (`config/database.php`, partout depuis
  ADR-0177) : un aller-retour par requête au lieu de trois. **Les routes sont en cache** (`WithCachedRoutes`).
- ⚠ **`WithCachedConfig` est écarté, mesuré** : il gagne 3 ms par test et rend muets les tests qui changent
  l'environnement avant de démarrer l'application (`ProductionOriginAppEnvTest`, `OtpPreviewTest`).
- **Une part de la CI se rejoue en local** : `php bin/shard-tests.php 2/6`, puis
  `php artisan test --configuration=phpunit.shard.xml <fichier>`. La répartition est une fonction de la liste des
  fichiers (`Tests\Support\TestShard`) : un fichier neuf y entre seul.

### Déterminisme du harnais — ce qui a été payé, et ce qu'il ne faut pas défaire

La suite **basculait**. Lancée seule : 2056 verts. Lancée pendant qu'une autre tournait : 12 échecs,
puis 4 sur un ensemble **différent**, sans qu'un fichier n'ait changé. Un test rouge y était
indiscernable d'une régression. Quatre mécanismes, tous dans `tests/`, l'ont fermé — **les défaire
rouvre la panne, et elle ne se voit qu'au hasard du tempo** :

1. **`waitForMeilisearch()` LÈVE sur expiration.** Elle retournait normalement quand les 10 s
   s'écoulaient — sans exception, sans assertion, sans trace — et le test enchaînait sur un index à
   moitié construit. C'est la ligne qui a coûté le plus cher : *une barrière de synchronisation qui
   abandonne en silence transforme une course en test rouge aléatoire.* La logique est extraite dans
   `tests/Support/MeilisearchBarrier.php`, testable sans moteur, et son message dit combien de
   tâches restaient, sur quels index, et depuis quand.
2. **La liste des modèles indexés est DÉRIVÉE** (`tests/Support/SearchableModels.php`), plus
   recopiée. La version manuelle valait `[Property, Document]` et avait oublié `Message` : ses
   documents n'étaient jamais purgés entre deux tests.
3. **La synchronisation Scout est coupée par défaut** dans `Tests\TestCase::setUp()`, et rallumée
   par le seul `InteractsWithMeilisearch`. Avant, `SCOUT_DRIVER=meilisearch` + `SCOUT_QUEUE=false`
   faisaient qu'un `save()` de n'importe quel test poussait un document : 3308 tâches par exécution,
   dont 2628 sur l'index des biens. **Un test de recherche neuf doit porter le concern** — sans lui,
   il n'indexe plus. La suite y a gagné 45 % de durée (313 s → 173 s).
4. **Tout ce qui est partagé par machine est préfixé — mais par (EXÉCUTION, WORKER), pas par
   processus seul depuis TCK-321** (`tests/bootstrap.php`) : les index Meilisearch
   (`testing_<token>_`, cf. `TestSearchIndex`) et la racine des disques `Storage::fake()` (via
   `TEST_TOKEN`, cf. `TestFilesystemIsolation`). Le jeton est **composé**
   (`Tests\Support\TestProcessToken::value()`) : `<pid+aléa>` — le discriminant d'exécution, en tête,
   c'est lui qui survit — suffixé de `_<index worker>` quand `artisan test --parallel` tourne. Élire
   un seul des deux jetons ne suffit pas : le jeton posé par Laravel seul (`1`, `2`… `N`) redonnerait
   `public_test_1` à deux agents qui parallélisent en même temps, soit exactement la panne que D-44 a
   soldée. `TestFilesystemIsolation::install()` **ne renonce plus** quand `TEST_TOKEN` est déjà posé
   par ParaTest — il le lit et le compose, au lieu de l'ancien `return` anticipé qui portait le
   commentaire *« on ne l'écrase pas, sous peine de faire diverger la racine des disques de la base de
   données du worker »*. **C'est précisément ce `return` qu'il ne faut pas restaurer.** Les deux se
   nettoient à l'extinction du processus. `SCOUT_PREFIX` n'est **plus** déclaré dans `phpunit.xml` ni
   dans `api-ci.yml` : le réintroduire re-figerait le préfixe et re-casserait l'isolation.

5. **Les vues compilées sont enracinées par EXÉCUTION, dans le processus PARENT de ParaTest**
   (`Tests\Support\TestCompiledViews`, appelé depuis `Tests\CreatesApplication`) — la **quatrième**
   ressource partagée par machine, et la seule qui ne vit pas dans un worker (TCK-322, ardoise
   D-49). `Illuminate\Testing\Concerns\TestViews::bootTestViews()` crée
   `storage/framework/views/test_<ParallelTesting::token()>` — c'est-à-dire `test_1` … `test_8`, le
   seul index du worker — par un `File::ensureDirectoryExists()` qui est un `is_dir()` **suivi** d'un
   `mkdir()` sans `force`. Deux exécutions simultanées demandaient les mêmes huit chemins : le
   perdant de la course mourait sur `mkdir(): File exists`, **avant le premier test**, sans résumé.
   Le même chemin était en outre **effacé** par le `tearDownProcess` de celle qui finissait la
   première.

   **Le jeton composé du point 4 ne pouvait rien y faire** : ce rappel-là tourne dans le processus
   parent de ParaTest, qui n'exécute jamais `tests/bootstrap.php`. D'où le point d'accroche
   `Tests\CreatesApplication` — un trait que **rien dans ce dépôt n'importe** et que
   `RunsInParallel::createApplication()` trouve par `trait_exists()`. **Le supprimer ne casse aucun
   `use` et rouvre la panne en silence** : `tests/Unit/Testing/CompiledViewIsolationTest.php` garde
   les trois maillons, y compris le fait que le framework consulte encore ce trait.

   `--tmp-dir` ne corrigeait rien, et pour une raison qui valait d'être nommée avant de coder : le
   répertoire fautif n'est pas celui de ParaTest, c'est celui de l'application.

   ⚠️ **Ce que la mesure couvre, et ce qu'elle ne couvre pas encore.** Le 2026-08-17, 8 cœurs :
   **cinq paires d'exécutions `--parallel` simultanées, 0 échec des deux côtés à chaque fois**
   (`load average` 21-94), plus une paire sur des tests qui compilent réellement du Blade, verte à
   `load average` 215 — et l'ablation du correctif fait immédiatement remourir l'une des deux sur
   `mkdir(): File exists`. Ces épreuves portent sur des SOUS-ENSEMBLES : la panne étant un démarrage
   impossible, elle ne dépend pas des tests choisis.

   ⚠️ **La paire sur la suite ENTIÈRE a été jouée le 2026-08-20 par la session principale, et elle
   ROUGIT — pour une CINQUIÈME ressource partagée, pas pour celle-ci.** Machine au repos (load 3,39
   sur 8 cœurs) : `A = 38 erreurs`, `B = 37`, sur 2589 tests joués **des deux côtés** — donc les
   deux ont bien DÉMARRÉ, et le correctif des vues compilées tient. Les jetons d'index sont
   distincts (`testing_2acdf5665a_8_…` contre `testing_2ace1470ae_8_…`) : ce n'est pas une
   collision de noms. Les 75 erreurs sont *toutes* des `MeilisearchNotIdleException` — **la file de
   tâches du serveur Meilisearch est globale par machine**, et deux suites parallèles la saturent.

   Contrôle immédiat, même arbre, même repos : **une seule exécution rend `Tests: 2589,
   Assertions: 8210, Skipped: 2`, 0 échec, en 108 s** (`real 108,09 · user 448,45 · sys 44,35`).
   La simultanéité est donc la cause, ni l'arbre ni la charge.

   ✅ **RÉSOLU le 2026-08-22, et la restriction « un seul agent à la fois » est LEVÉE** (TCK-334).
   La cause n'était plus celle-là non plus. Entre les deux mesures,
   [ADR-0020](../docs/adr/0020-postgresql-sur-tous-les-environnements.md) a fait cesser de
   fonctionner `--parallel` **entièrement** — pas sous simultanéité : *seul*, sur n'importe quel
   test touchant la base. Une paire rendait alors **2553 erreurs de chaque côté**, si bien que la
   file Meilisearch n'était plus atteignable : *l'ordre des causes est d'abord la base, ensuite —
   peut-être — la file.*

   **TROIS mécanismes nommaient ou créaient la base de test** là où ce fichier n'en décrivait
   qu'un. Le plus coûteux n'était pas celui qui cassait : `TestDatabase::ensureCreated()` était
   accrochée à `Tests\CreatesApplication`, **que `Tests\TestCase` n'emploie pas** — elle n'a donc
   jamais tourné dans un test, et c'est `MigrateCommand::createMissingMySqlOrPgsqlDatabase()` qui
   créait les bases en silence, sans horodatage, donc hors de portée définitive du balayage des
   orphelines. Mesuré : **130 bases orphelines, 0 horodatée, 1 926 Mo**.

   > *Un mécanisme d'isolation qui n'est jamais appelé n'échoue pas : un autre le couvre, plus
   > mal, et le vert reste vert.*

   Un seul mécanisme nomme et crée désormais la base :
   `TestDatabase::neutralizeFrameworkMechanism()` éteint celui du framework par **son propre
   interrupteur documenté** (`LARAVEL_PARALLEL_TESTING_WITHOUT_DATABASES`, ce que pose
   `--without-databases`), et `ensureCreated()` est ré-accrochée à `Tests\TestCase`.
   `tests/Unit/Testing/TestDatabaseIsolationTest.php` garde la propriété observable qui sépare les
   deux créateurs : **une base créée par le dépôt porte un horodatage, une base créée par le
   framework n'en porte pas.**

   **Mesure qui lève la restriction** — cinq paires de `--parallel` simultanées sur la suite
   ENTIÈRE, 8 cœurs, chacune partie au repos (`load average` 2,60 · 5,73 · 5,78 · 5,85 · 5,45) :
   **`Tests: 2736, Assertions: 8791, Skipped: 2`, sortie 0 des DEUX côtés, cinq fois sur cinq**,
   et **zéro `MeilisearchNotIdleException` sur dix exécutions**. Durées 4 min 06 à 8 min 11 — la
   croissance vient de la charge héritée entre paires, pas du correctif.

   Le mode séquentiel et `php bin/impacted-tests.php` supportaient déjà la simultanéité depuis
   D-44 ; les trois modes la supportent maintenant.

## Ne lancer que les tests que le diff touche

```bash
php bin/impacted-tests.php            # affiche la sélection et la commande
php bin/impacted-tests.php --run      # l'exécute
php bin/impacted-tests.php --base=dev # + tout ce qui sépare HEAD de dev
php bin/impacted-tests.php --run --parallel   # la sélection sur 4 processus (paratest)
```

**Les tests écrits depuis la carte** (qu'elle ne connaît pas) ne sont rejoués que s'ils **citent**
une classe de `app/` que le diff touche, quand le diff n'est fait que de classes de `app/` et de
tests ; sinon, tous. Avant le 2026-10-17, ils l'étaient tous : sur `pre-dev`, où la carte retarde
jusqu'à la promotion suivante, c'était la moitié de la sélection d'un lot d'agent (83 classes sur
164 pour #539). Le filtre manque un test neuf qui couvre une classe sans la nommer : la CI joue la
suite entière.

**Pourquoi.** La suite ne contient aucun point chaud à optimiser ligne à ligne : il n'y a qu'à en
lancer moins pour la majorité des diffs. `tests/impact-map.json` associe à chaque fichier de `app/`
les classes de test qui l'ont réellement couvert, mesuré depuis un rapport de couverture Xdebug sur
la suite entière (le 2026-08-17 : **346 classes de test, 667 fichiers de `app/` couverts sur 796
scannés**, carte de 0,12 Mo). `ImpactSelector` la lit avec un diff (`git diff --name-only`) et
répond soit une liste de classes, soit `SUITE ENTIÈRE` avec son motif quand le fichier touché est
hors de portée de la carte. Les **déclencheurs durs** — ceux qui imposent la suite entière à eux
seuls — sont <!-- garde:déclencheurs-durs -->
`database/migrations/`, `database/factories/`, `database/seeders/`, `bootstrap/`, `config/`,
`composer.json`, `composer.lock`, `phpunit.xml`, `tests/bootstrap.php`
et `tests/TestCase.php` <!-- /garde:déclencheurs-durs --> : une migration change le schéma, une
factory et un seeder changent la fixture, un fichier de harnais change l'environnement — tous
modifient ce que **tous** les tests voient, pas seulement ceux qui les référencent explicitement.

**`lang/` ne retombe plus sur la suite entière** (TCK-476). Un fichier de langue n'est dans la
carte à aucun titre — la couverture ne mesure que `app/` — et il escaladait donc au titre de
« chemin non reconnu ». Le repli était le bon défaut ; c'est sa FRÉQUENCE qui coûtait : les
dictionnaires changent souvent, et l'outil du quotidien retombait sur son pire cas. Relevé du
2026-08-30 sur `takussan-api/lang/en/invitations.php` : **404 classes (suite entière) avant, 18
après.**

L'arête manquante est rétablie par `tests/Support/TranslationUsage`, injectée en `Closure` pour que
`ImpactSelector` continue de ne toucher ni git ni le disque : `lang/<locale>/<domaine>.php` → les
fichiers qui **citent une clé du domaine** → la carte. Deux ordres de recherche, et le second n'est
pas un raffinement : les cinq fichiers de `app/` qui écrivent `'invitations.…'` **ne contiennent pas**
`app/Mail/InvitationMailable.php`, qui rend pourtant la vue qui porte ces clés. Une règle de premier
ordre seul aurait oublié les tests couvrant ce Mailable.

Ce qui escalade encore, et délibérément : un chemin de langue hors de la forme
`lang/<locale>/<domaine>.php` (un `lang/en.json`, un dictionnaire de paquet publié) ; un domaine dont
**aucun** consommateur n'est résolu ; un consommateur absent de la carte, dans le harnais de test, ou
non situable (une vue que rien ne rend) ; et les dictionnaires que le **framework** lit lui-même —
<!-- garde:dictionnaires-globaux -->
`auth`, `pagination`, `passwords`
et `validation` <!-- /garde:dictionnaires-globaux -->. Ce dernier point est celui qui compte :
`validation.php` porte le message de **chaque 422** du dépôt et n'est cité que par 13 fichiers de
`app/` — y sélectionner 13 consommateurs serait un faux vert. *Sélectionner trop coûte des secondes,
sélectionner trop peu produit un vert qui ne prouve rien.*

**Le défaut de la règle est d'ESCALADER, pas d'ignorer.** Tout chemin sous `takussan-api/` qui
n'entre dans aucune règle impose la suite entière, sauf s'il figure dans la liste explicite de
chemins inertes — <!-- garde:chemins-inertes -->
`docs/`, `storage/`, `vendor/`, `node_modules/`
et `public/build/` <!-- /garde:chemins-inertes --> —, les fichiers Markdown étant exclus séparément,
sous n'importe quel répertoire. C'est une
correction de la revue finale : le défaut était « ignorer », et modifier la classe de
base des tests ou `.env.example` — qui **est** l'environnement de test de la CI —
rendait « rien à lancer » et sortie 0. *Une sélection trop large coûte des secondes ; une sélection
trop étroite produit un vert qui ne prouve rien.*

> ⚠️ **Ces trois listes sont recopiées à la main depuis `ImpactSelector::HARD_PREFIXES`,
> `::HARD_FILES`, `::INERT_PREFIXES` et `::GLOBAL_TRANSLATION_DOMAINS`.
> `scripts/check-impact-triggers.mjs` les confronte au code dans les deux sens, à chaque PR**
> (Repo CI, TCK-325, TCK-476) — les marqueurs HTML ci-dessus délimitent ce
> qu'elle compare ; les déplacer sans la prévenir la fait rougir. **La source de vérité reste le
> code** : si les deux divergent, croire le code et corriger la prose.
>
> ⚠ Ce qu'elle ne prouve pas : elle compare des ENSEMBLES de chemins, jamais la prose qui les
> entoure, et elle confond délibérément `HARD_PREFIXES` et `HARD_FILES` — pour le lecteur, les deux
> imposent la suite entière et rien d'autre ne compte.

Mesuré par ablation le 2026-08-17 (un ajout de ligne vide dans
`app/Services/Search/PropertySearchService.php`, machine à `load average` 5,2-5,8 sur 8 cœurs) :
**4 classes sélectionnées, 26 tests, 16,7 s d'horloge** — contre 204-235 s pour la suite entière au
repos. Le gain vient de l'évitement, pas d'une suite plus rapide : la carte ne modifie aucun test.

**Qui lance quoi.** Un agent délégué lance les tests pertinents pour **son** travail — cette
commande, ou les classes qu'il touche. **Il ne lance jamais la suite entière** : c'est la CI de la PR
qui la joue, jamais un poste local. Le motif est mesuré et il tient en une ligne : la suite
occupe 0,73 cœur sur 8, donc N agents qui la lancent ne se partagent pas la machine, ils la saturent
(×11 entre repos et saturation). Détail : `CLAUDE.md` racine, § *« Qui lance quoi »*.

⚠ **Un vert de cette commande ne dit RIEN de la suite.** C'est une boucle de retour rapide, pas une
garde. La CI continue de jouer la suite entière. Quand la commande
répond `SUITE ENTIÈRE`, elle a raison — c'est le comportement voulu, pas un repli par prudence.

La carte (`tests/impact-map.json`) est **dérivée, jamais éditée à la main** — même règle que
`docs/backlog/INDEX.md` (qui, lui, n'est même plus versionné — ADR-0067). `scripts/check-impact-map.mjs` garde sa cohérence structurelle (Repo CI) ;
elle se régénère avec `php bin/build-impact-map.php <rapport-de-couverture> tests/impact-map.json`
à partir d'un rapport `--coverage-php` produit par **PHPUnit invoqué directement** :

```bash
XDEBUG_MODE=coverage php vendor/phpunit/phpunit/phpunit --coverage-php=/tmp/cov.php
php bin/build-impact-map.php /tmp/cov.php tests/impact-map.json
node ../scripts/check-impact-map.mjs --report
```

⚠ **PHPUnit directement, et pas `php artisan test --coverage-php=…`** : `artisan test --coverage`
passe déjà cette option en interne, et une seconde occurrence est écartée par PHPUnit — la commande
sort alors en 1 sans un mot (TCK-331). Sans le drapeau `--coverage`, `artisan test --coverage-php=…`
fonctionne encore, mais en un seul processus il n'y a aucune raison de passer par lui.

**La forme parallèle est équivalente en local** : ParaTest fusionne les couvertures de ses workers et
écrit `cov.php` depuis l'objet fusionné. ⚠ **La CI ne l'emploie PAS pour `cov.php`** (ADR-0063 §4,
amendement du 2026-11-18) : sur la suite entière, cette écriture dépasse 8 Go et meurt après une suite
verte. Le séquentiel d'une traite y est mort à son tour (3,04 Go le 2026-12-29). La nuit, six parts (`carte-d-impact-parts`,
TCK-4100) écrivent chacune leur `cov.php` et leur carte partielle, que `bin/merge-impact-maps.php` réunit ; le clover du cliquet, lui, se réunit depuis
les relevés bruts des six parts (TCK-3096).

```bash
XDEBUG_MODE=coverage php artisan test --parallel --processes=8 --coverage-php=/tmp/cov.php
```

`--parallel` **en premier** (Collision arrête son analyse à la première option qu'il ne connaît pas ;
un `--parallel` placé après n'est pas vu, et PHPUnit, lancé seul, le refuse), et **jamais**
`--coverage`. Mesuré en local sur
`tests/Feature/Auth` (586 tests, 8 processus) : 169 s → 58 s, aucune ligne couverte différente, et
**aucun test perdu par ligne** pour la carte — quelques-uns de plus là où une ligne jouée une fois par
worker est attribuée au premier test de chacun ; la carte relance donc un sur-ensemble.
⚠ Sous Xdebug (3.4.2), `tests/Feature/Radar/RadarWhatsappReceiptGuardTest.php::test_i1_…` fait
segfault (sortie 139) sous couverture, séquentiel comme parallèle : bug d'Xdebug, sans effet sur la
CI (PCOV).

⚠ **Le clover ne peut PAS remplacer `cov.php` pour la carte.** La carte a besoin de l'attribution
**test → lignes** ; le clover ne porte que des compteurs par fichier. Une carte dérivée du clover
serait structurellement *cohérente* — donc validée par la garde — et fonctionnellement fausse.
Le clover sert au CLIQUET (`bin/coverage-gate.php`), jamais à la carte.

⚠ **Une carte dérivée d'un SOUS-ENSEMBLE de la suite est pire qu'une carte périmée.** Une carte
gelée s'émousse vers *plus* de tests ; une carte partielle sélectionne *moins* de tests, en silence.
Ne régénérer qu'à partir d'un passage sur la suite entière.
Détail : [`docs/plans/2026-08-17-temps-d-execution-des-tests.md`](../docs/plans/2026-08-17-temps-d-execution-des-tests.md).

## Migrations — les pièges PostgreSQL, et ceux qui ont disparu

**Ce bloc a été entièrement remesuré le 2026-08-21, pendant la bascule.** Les pièges qu'il liste
sont ceux que le chantier a réellement payés — pas une liste recopiée d'ailleurs. *Un piège qu'on
n'a pas payé n'a pas sa place dans ce fichier : il fait perdre du temps à qui le lit sans jamais
rien attraper.*

1. **Une erreur ABANDONNE la transaction entière — et c'est le piège le plus coûteux.**
   Après le moindre échec, PostgreSQL refuse toute commande jusqu'au `ROLLBACK` :
   `SQLSTATE[25P02] current transaction is aborted, commands ignored until end of transaction
   block`. MySQL et SQLite laissaient continuer.

   Conséquence directe : **tout code qui attrape une exception SQL et poursuit dans la même
   transaction est cassé.** Et comme `RefreshDatabase` enveloppe chaque test dans UNE transaction,
   le message accuse la première requête innocente venue, jamais la coupable — dont l'erreur, elle,
   n'apparaît que dans le journal du serveur :

   ```bash
   docker compose logs --since 2m postgres | grep ERROR | grep -v 25P02
   ```

   ```php
   ❌ try { Modele::create($x); } catch (UniqueConstraintViolationException) { /* déjà là */ }
   ✓ Modele::query()->insertOrIgnore($x + ['created_at' => $n, 'updated_at' => $n]);
   ```

   *Une exception attendue dans le cas NOMINAL n'est pas un mécanisme de contrôle.*

2. **`FOR UPDATE` est refusé sur un agrégat.** `->lockForUpdate()->count()` et
   `->lockForUpdate()->sum(…)` lèvent `SQLSTATE[0A000]`.

   ⚠ **Ne pas corriger la syntaxe : corriger le verrou.** Verrouiller les lignes *existantes* ne
   ferme aucune course d'INSERT concurrent — MySQL le faisait par un verrou d'intervalle en
   REPEATABLE READ, effet de bord du moteur que personne n'avait écrit. Le point de sérialisation
   portable est la **ligne parent** :

   ```php
   ❌ $total = $property->collaborators()->lockForUpdate()->sum('commission_share');
   ✓ Property::query()->whereKey($property->getKey())->lockForUpdate()->firstOrFail();
     $total = $property->collaborators()->sum('commission_share');
   ```

3. **Nom d'index/FK auto-généré > 63 caractères** — et PostgreSQL ne REFUSE pas, il **tronque**,
   avec un simple `NOTICE`. L'index existe alors sous un nom que Laravel ne calculera jamais, et
   c'est le `dropIndex()` d'une migration future qui échouera, sur un index « introuvable » qui est
   pourtant là. La limite était 64 sous MySQL : **un nom de 64 exactement passait et ne passe
   plus.**

   ```php
   ✓ $table->index(['long_col_1', 'long_col_2'], 'short_explicit_name_idx');
   ✓ $table->foreignId('col')->constrained('table', 'id', 'short_fk_name');
   ```

4. **`jsonb`, jamais `json`.** Le type `json` de PostgreSQL n'a **aucun opérateur d'égalité** :
   `DISTINCT`, `GROUP BY` et `UNION` y sont impossibles, et aucun index GIN ne s'y pose. Les 69
   colonnes du dépôt sont en `jsonb` depuis ADR-0020. La conversion est gratuite tant que la table
   est vide, et c'est un `ALTER` sous `ACCESS EXCLUSIVE` ensuite.

5. **Une longueur de `VARCHAR` est APPLIQUÉE.** SQLite n'en appliquait aucune : un
   `string('country', 2)` acceptait sept caractères, et un test pouvait asserter un comportement
   que le schéma interdit. `SQLSTATE[22001] value too long`.

6. **`nextval()` n'est pas transactionnel.** Le `ROLLBACK` de `RefreshDatabase` rend les lignes,
   **jamais les numéros** : un identifiant ne repart pas à 1 au test suivant, contrairement à
   SQLite. *Un identifiant écrit en dur dans un test n'affirme pas une valeur, il affirme une
   propriété du moteur.*

7. **Deux colonnes homonymes ne sont plus arbitrées en silence.** `select('t.*')` plus un
   `withCount('relation')` dont l'alias porte le nom d'une colonne réelle rendent deux colonnes de
   même nom : MySQL et SQLite en choisissaient une, PostgreSQL refuse
   (`ORDER BY … is ambiguous`). Aliaser explicitement.

8. **Une clé étrangère n'est PAS indexée automatiquement.** InnoDB créait un index sur toute
   colonne portant une FK ; PostgreSQL non. Les 177 FK du dépôt étaient indexées gratuitement,
   aucune ne l'est. À indexer **par mesure** (`EXPLAIN`) et non en masse — en commençant par les
   colonnes `agency_id`, l'agence étant la frontière d'isolation. *C'est la contrepartie du piège
   MySQL n°2 qui disparaît : plus rien ne refuse un `dropIndex`, et plus rien ne sert les
   requêtes.*

9. **`lower()` ne replie que l'ASCII — et c'est le piège qui a coûté le plus cher après coup.**
   `lower()` emprunte la collation de son argument, et la base est en `--locale=C` (ADR-0020) :
   `lower('CAFÉ')` rend **`cafÉ`**. Un index `LOWER(col)` posé pour refuser les variantes de casse
   laisse donc passer `CAFÉ` à côté de `Café` — ce qui était le cas des trois index de
   `2026_08_21_130000` pendant un jour, et de six requêtes applicatives.

   ```php
   ❌ ->whereRaw('LOWER(email) = ?', [strtolower($email)])      // ASCII des DEUX côtés
   ✓ ->whereRaw(CaseInsensitive::sql('email').' = ?', [CaseInsensitive::fold($email)])
   ```

   **`App\Support\CaseInsensitive` porte la forme, et ses deux méthodes vont par paire** :
   `sql()` rend `LOWER(col COLLATE "und-x-icu")`, `fold()` fait `mb_strtolower`. Replier d'un
   seul côté déplace le défaut au lieu de le corriger — `strtolower()` de PHP est ASCII-only
   exactement comme `lower()` nu ([ADR-0025](../docs/adr/0025-repli-de-casse-par-collation-icu.md)).

   ⚠ **Une requête doit écrire EXACTEMENT l'expression de l'index, sinon elle ne l'emprunte pas** :
   mesuré sur 5000 lignes, `LOWER(name COLLATE "und-x-icu") = ?` rend un `Index Scan`, `LOWER(name)
   = ?` un `Seq Scan`. Index et requêtes bougent ensemble ou pas du tout.

   ⚠ Ça ne replie **pas** les accents, délibérément : `Café` ≠ `Cafe`, reconduction d'ADR-0020 §2.

10. **Les verrous se prennent dans UN ordre : bien → visite → utilisateur → délégation** (TCK-2744,
    TCK-2746). Deux écrivains qui verrouillent les mêmes lignes dans l'ordre inverse s'interbloquent,
    et PostgreSQL en tue un (`SQLSTATE[40P01] deadlock detected`) — au hasard du tempo, donc jamais
    dans un test séquentiel. Mesuré : deux `PATCH` simultanés sur un même bien, 19 interblocages sur
    20 ; le retrait d'un agent contre la confirmation d'une de ses visites, 20 sur 20 ; l'effacement
    d'un compte qui dépubliait ses biens après sa ligne `users`, 18 sur 20 ; la modification d'une
    absence (délégation puis absent) contre l'effacement de l'absent, 14 sur 20. Les écrivains de
    visites passent par `VisitSchedulingService::verrouillerBienPuisVisite()` ; le retrait d'un
    membre (`AgencyMemberRemovalService::lockMarkedProperties()`) et l'effacement d'un compte
    (`AccountDeletionService::lockInGlobalOrder()`) prennent leurs biens AVANT la ligne `users` ;
    `AgentAbsenceService::update()` prend l'absent avant la délégation ; l'acceptation d'une invitation
    de bailleur par un compte existant (`InvitationService::verrouillerLesBiensLies()`, TCK-2755) prend
    les biens saisis pour lui avant toute écriture de `users` — contre la confirmation d'une visite d'un
    de ces biens, 4 à 9 interblocages sur 20 sans lui. Plusieurs lignes d'une même table : par
    identifiant croissant (`orderBy('id')`).

    **Le bail, ses réservations et l'agence viennent après le bien** (TCK-2734, réserve r2 de la
    vérification de d87e423e7) : l'envoi en signature et la signature sur papier prennent bien → bail →
    réservations (`LeaseService::verrouillerLeBienPuisLeBail()`), puis touchent l'agence — par le journal
    (`activity_log.agency_id` porte une clé étrangère : chaque ligne écrite prend un `KEY SHARE` sur
    l'agence, qui heurte son `for update`) et par le compteur de `LeaseObserver`. Presque tout écrivain
    journalise : **l'agence vient donc après le bien, même quand elle sert de point de sérialisation**.
    L'achat de boost la prenait avant (`BoostPurchaseService::lock()`) : un cycle avec l'envoi sur un même
    bien — mesuré le 2026-11-13 par une course à deux processus (`request()` contre `purchase()` réels) :
    53 achats tués (`40P01`) sur 120 dans l'ancien ordre, 0 sur 2164 itérations dans le nouveau ;
    il prend désormais le bien d'abord. Ne pas « corriger » un tel cycle en verrouillant
    l'agence en tête de l'autre écrivain : on en ouvre un neuf avec tous ceux qui tiennent un bien et
    journalisent ensuite. Reste ouvert, antérieur : `PayoutService` (agence → bail) contre `sign()`
    (bail → agence par l'observateur).

    ⚠ **Une ÉCRITURE verrouille sa ligne comme un `for update`.** Un `update()` ou un `delete()` — de
    modèle ou de masse — sur un bien, après la ligne `users`, inverse l'ordre aussi sûrement qu'un
    `lockForUpdate()`. (Un `UPDATE` qui ne touche pas de clé prend `FOR NO KEY UPDATE` : il ne heurte
    pas le `KEY SHARE` d'une clé étrangère, mais heurte tout `for update` — celui d'une visite
    compris.) D'où la règle : tout ce qu'un écrivain écrit APRÈS une ligne plus basse dans l'ordre est
    verrouillé AVANT elle, **par la requête même qui l'écrira**
    (`ErasedAccountListings::candidates()`, `TitulaireALaSaisie::biensLies()`), jamais par une copie.

    ⚠ **L'épingle ne voit pas tout.** L'ordre est épinglé par `DB::listen` sur les `select … for
    update` (`VisitAgentOverlapTest`, `OrdreDesVerrousDuRetraitTest`) : elle ne voit ni les verrous
    implicites des `update`, ni ceux des clés étrangères — à l'insertion comme à un `update` qui POSE
    la colonne : poser `owner_profiles.user_id` prend un `KEY SHARE` sur la ligne `users` visée, et
    toucher une ligne qui référence `users` compte donc comme prendre `users` (TCK-2755, le témoin de
    la course : 4 interblocages sur 20 sans aucune écriture de `users` ;
    `OrdreDesVerrousDeLAcceptationTest` épingle donc aussi cet `update "owner_profiles"`). C'est
    pourquoi le test de l'effacement affirme que chaque bien ÉCRIT figure dans la passe des biens, au
    lieu de compter des verrous. Un écrivain neuf qui touche ces tables s'y ajoute — par discipline : rien ne le force.

**Les pièges MySQL qui ont DISPARU** — ne plus les chercher : `DEFAULT` sur `JSON`/`TEXT` (accepté
par PostgreSQL), `dropUnique`/`dropIndex` sur une colonne portant une FK (voir n°8), et la limite
de 64 caractères (devenue 63, et silencieuse — voir n°3). L'interdiction d'`enum()` (ADR-0007)
**reste**, mais pour sa raison propre : un `string()` plus un contrôle applicatif se fait évoluer,
un type SQL énuméré non.

## Style

`./vendor/bin/pint` avant **chaque** commit. Il n'y a **pas** de `pint.json` : preset Laravel par
défaut. Rien n'impose la règle — pas de hook, pas de script — et c'est une violation d'un seul
fichier qui a bloqué toute la CI du 2026-06-29 au 2026-08-12, tests compris (Pint s'exécute *avant*
`Run tests`).

## Il n'y a pas de back-office PHP — et « admin » désigne trois choses

**Filament a été supprimé le 2026-08-15** (TCK-287, ardoise D-41) : 7 fichiers de code, 2 racines
composer, 29 paquets transitifs et 37 fichiers d'assets. Il montait un panel sur `/admin` pour une
**seule** Resource, alors que l'administration réelle vit en Next.js. Ne pas le réintroduire sans
ADR.

Le mot « admin » recouvre trois surfaces distinctes dans ce produit, et les confondre coûte cher :

| Surface | Où | Qui |
|---|---|---|
| **Admin d'agence** | front, `/app/agency/*` — une section de `/app`, dans sa coque | le patron d'une agence, sur **son** agence |
| **Super-admin** | front, `/super-admin/*` — 26 pages | l'équipe Takussan, sur **la plateforme** |
| **`/api/admin/*`** | back, gardé par le middleware alias `super-admin` | l'API qui sert la console super-admin |

Le disparu s'appelait `/admin` **sur le domaine de l'API** — d'où la confusion. Il n'en reste rien.

**Plus aucune URL du front ne commence par `/admin`** depuis ADR-0064 (TCK-649) : l'administration
d'agence a quitté `/admin/*` pour `/app/agency/*`, sans redirection — une ancienne URL rend 404. Le
mot reste dans le code (`PAGES_ADMIN`, `garderPageAdmin`, le rôle `admin` de la table des pages) et
dans `/api/admin/*`, qui n'a rien à voir. Un chemin émis par l'API vers le front
(`NotificationTarget::PATHS`) vise donc `/app/agency/*` ; `scripts/check-notification-target-paths.mjs`
casse si l'un d'eux ne correspond à aucune page.
