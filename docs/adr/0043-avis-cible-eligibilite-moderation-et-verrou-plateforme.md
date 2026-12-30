# ADR-0043 — Un avis a une cible, une preuve et un modérateur ; une annonce masquée par la plateforme tient à un verrou que seule la plateforme lève

- **Statut** : Accepté, **amendé le 2026-10-23** (cf. § *Amendement du 2026-10-23 — qui le locataire peut noter comme agent*) **le 2026-11-15** (cf. § *Amendement du 2026-11-15 — l'admin d'agence supprime et ignore les signalements*) et **le 2026-11-16** (cf. § *Amendement du 2026-11-16 (TCK-611) — une annonce réécrite repasse par la file*)
- **Amendé aussi le 2026-12-24** : un particulier resoumet une annonce masquée par la plateforme (§ 4) (cf. l'amendement de ce jour)
- **Amendé aussi le 2026-12-25** : un super-admin republie un avis masqué (§ 1, § 7) (cf. le dernier amendement)
- **Amendé le 2026-12-26** : l'agent désigné d'un bien peut être noté sans acceptation (§ 3) (cf. le dernier amendement)
- **Date** : 2026-10-08
- **Tickets** : [TCK-597](../backlog/tickets/done/TCK-597-avis-signalements-et-moderation.md)
- **Précise** : le principe non négociable n° 2 (« l'agence est la frontière d'isolation ») et
  [ADR-0031](0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md) (le personnel de
  l'agence).

## Contexte

Mesuré sur `dev` (`6dc81542`, re-mesure de l'analyse du 2026-10-06) :

- **La modération des avis n'a pas de périmètre.** `ReviewController::index`, `approve`, `reject`,
  `reports` et `ModerateReviewRequest::authorize()` ouvrent le geste à « un admin de **sa** propre
  agence » (`isAgencyAdminAt($user->agency_id)`) sans jamais comparer cette agence à celle de
  l'avis : un admin de l'agence A approuve, masque ou supprime les avis de l'agence B, et lit
  l'e-mail de leurs signalants. `pending_count` compte toute la plateforme. Répondre est ouvert à
  tout membre dont le profil actif est dans l'agence du bien, bailleur compris.
- **Un avis ne sait pas à quelle agence il appartient.** `reviews` n'a qu'un `morphTo`. Pour un avis
  sur un agent (`User`), aucune colonne ne dit quelle agence le modère ; pour un avis sur une agence,
  l'agence jugée serait aussi celle qui modère.
- **On ne peut noter ni un agent ni un prestataire.** Aucune route ne crée un avis sur un `User`, et
  `ServiceProviderProfile` n'est pas une cible du `morphTo`. Noter le prestataire comme `User`
  mélangerait sa note avec celle de sa fiche d'agent, s'il en a une.
- **Un signalement tranché n'agit pas sur l'annonce.** `resolveReport` pose `resolved_at` et rien
  d'autre ; `hide` et `remove` laissent le bien publié et indexé. Masquer « par le statut » ne
  tiendrait pas : `publish`, `PUT …/status` et `PUT …/{id}` réécrivent le statut, et l'admin
  d'agence approuve lui-même les biens de son agence.
- **La modération d'agence ne tient qu'à la création.** `agencies.moderation_required` n'a qu'un
  lecteur, `PropertyObserver::creating` : un brouillon publié par `publish`, `PUT …/status` ou
  `PUT …/{id}` passe en ligne sans la file — et un bien **refusé** par l'admin aussi.
- **La file unifiée se décide deux fois.** `UnifiedModerationService::decide` ne verrouille rien et
  ne vérifie pas que l'élément est encore ouvert.
- **Le seuil de signalement est un réglage fantôme** (`config('takussan.reviews.report_threshold')`
  lit un fichier qui n'existe pas), et le recompte stocké des moyennes inclut les avis en attente
  et refusés : `GET /api/agencies/{id}` publie une moyenne d'avis non publiés.

## Décision

**Un avis porte sa cible, la preuve qui l'a rendu éligible et l'agence qui le modère, figée à la
création ; l'admin d'agence ne modère que les avis des biens et des agents de son agence ; une
annonce que la plateforme masque est verrouillée par trois colonnes qu'un seul point du code
défend, et que seule l'approbation d'un super-admin lève ; la modération d'agence tient au même
point ; et aucune décision de la file ne se joue deux fois.**

### 1. Qui modère quoi

`reviews.agency_id` est le **périmètre de modération** de l'avis, posé à la création depuis le
contexte et jamais réécrit ensuite :

| Cible | `agency_id` | Modère |
|---|---|---|
| Bien | l'agence du bien | l'admin de cette agence, et la plateforme |
| Agent (`User`) | l'agence du contexte (visite, bail, réservation) | l'admin de cette agence, et la plateforme |
| Agence | l'agence notée | **la plateforme seule** — une agence ne juge pas les avis qui la jugent |
| Prestataire (`ServiceProviderProfile`) | l'agence du bien de l'intervention | **la plateforme seule** |
| Tout avis d'une agence `individual`, ou sans `agency_id` | — | **la plateforme seule** |

« Admin de l'agence » se juge sur l'agence du **profil actif** (`User::$agency_id`) et sur un
`AgencyAdminProfile` **actif** dans cette agence (`isAgencyAdminAt`), jamais sur l'accesseur seul :
un admin suspendu ne modère plus rien. La règle vit dans `App\Policies\ReviewPolicy`
(`moderate`, `viewReports`) ; `index`, `pending_count`, `reports`, `approve`, `reject` et `moderate`
la lisent, et la liste de l'admin d'agence est **filtrée côté serveur** sur `reviews.agency_id`.

**L'admin d'agence ne tranche que l'avis avant sa publication** (verif-597 M3, décision de
session). Sur un avis `pending` de son périmètre, il peut seulement **approuver** ou **masquer**.
Dès qu'un avis est publié (`approved` ou `reported`), seule la plateforme le retire, et l'agence ne
fait plus qu'y répondre ou le signaler. Retirer, ignorer des signalements et supprimer sont réservés
à la plateforme, même pour un avis en attente.

> **Amendé le 2026-11-15** (TCK-2930, § en fin de document) : « supprimer » et « ignorer les
> signalements » sont désormais ouverts à l'admin d'agence sur les avis de bien et d'agent de son
> périmètre, quel que soit leur statut. Approuver et masquer restent réservés à l'avis en attente.

Le motif est celui qui écarte déjà les avis sur l'agence : **juge et partie**. Un avis sur le bien
ou sur l'agent d'une agence la juge tout autant. Dans la version précédente, l'admin d'agence
pouvait masquer un 1★ publié sur son propre bien, sans aucun signalement, et faire passer sa
moyenne publique de 3 à 5.

En conséquence :

- `ReviewModerationScope::canModerate` exige `status = pending` et une décision prise parmi
  `AGENCY_DECISIONS` ;
- `pending_count` ne compte plus les avis `reported` pour l'agence ;
- `viewReports` reste ouvert sur tout le périmètre (`inAgencyScope`).

La décision est réversible.

**Répondre** (`reply`, `deleteReply`) appartient : au publieur du bien (`properties.user_id`), s'il
est encore bailleur actif ou personnel de l'agence ; au personnel de l'agence de l'avis
([ADR-0031](0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md), `isStaffAt`) ; à l'agent
visé, tant qu'il est personnel de cette agence ; au prestataire visé. Jamais à un bailleur ou à un
client qui ne serait que membre.

### 2. La cible d'un avis sur un prestataire est son `ServiceProviderProfile`

Pas son `User`. La fiche publique d'un agent lit `User::receivedReviews()` : un prestataire noté
comme `User` y verrait ses notes d'intervention mêlées à celles de son activité d'agent.
`ServiceProviderProfile::reviews()` est un `morphMany` ; sa moyenne est lue **à la demande**
(`withAvg`, avis approuvés seulement) dans le carnet de prestataires de l'agence, sans colonne
stockée.

### 3. La preuve d'éligibilité est vérifiée par le serveur, et elle est stockée

`reviews.context_type` / `context_id` désignent ce qui a rendu l'avis possible : une visite
`completed`, un bail ou une réservation honorés, une intervention `completed` ou `closed`.
L'éligibilité se juge dans le `authorize()` du FormRequest, donc **avant** la validation (403 avant
422, TCK-305) :

- **bien** : une réservation `confirmed`/`completed` ou un bail `active`/`terminated`/`expired`
  dont l'auteur est le client (règle existante, inchangée) ;
- **agent** : une visite `completed` dont il est `agent_id`, ou un bail ou une réservation honorés
  sur un bien dont il est le publieur (`properties.user_id`) ; **on ne se note jamais soi-même** ;
- **agence** : un bail dont l'auteur est le locataire (règle existante) ;
- **prestataire** : une intervention `completed` ou `closed` dont il est `assigned_to`, notée par
  son demandeur (`requester_id`) ou par le personnel de l'agence du bien.

**Unicité** : une fois par auteur et par sujet pour un bien, un agent ou une agence (vérifiée par le
contrôleur, 422, **sous le verrou de la ligne parent** — le bien, l'agent, l'agence — autour du
contrôle et de l'écriture : verif-597 M4 a posé quatre avis par quatre envois simultanés sur un bien) ; une fois par auteur et par **intervention** pour un prestataire. La base la
garde par l'index unique partiel `reviews_author_context_uniq (author_id, reviewable_type,
context_type, context_id) WHERE context_id IS NOT NULL`. `reviewable_type` y figure — le ticket
nommait l'index sans lui — parce qu'un même bail rend éligible à noter le bien, l'agent **et**
l'agence : sans la cible dans la clé, le formulaire commun « bien + agent » se refuserait à
lui-même.

**Un avis retiré compte** (verif-597 M2). Un avis supprimé en douceur par la plateforme
(`remove`) interdit d'en déposer un autre sur le même sujet. Les quatre contrôles d'unicité et la
liste des invitations (`ReviewEligibility::opportunities`) le lisent `withTrashed()`, et le refus
est un 422 `review.*_already_reviewed`. L'index, de son côté, compte déjà les lignes supprimées.
La règle inverse (pouvoir noter de nouveau) aurait demandé `AND deleted_at IS NULL` dans l'index.
Elle est écartée : un retrait sanctionne l'avis, et le redéposer le contournerait.

Avant ce correctif, le contrôleur ignorait les avis supprimés alors que l'index les comptait.
L'invitation revenait donc après un retrait, et la cliquer rendait 500.

### 4. Le levier du masquage : statut, visibilité et verrou plateforme

Masquer une annonce (`hide`) écrit `status = rejected`, `visibility = private`,
`published_at = null`, **et** pose `platform_hold_at`, `platform_hold_by_id`,
`platform_hold_reason`. Supprimer (`remove`) pose le même verrou puis supprime doucement le bien.

Le verrou tient en **un point** : `PropertyObserver::updating`. Tant que `platform_hold_at` est
posé, toute sauvegarde qui rendrait le bien public — `status` vers un statut affichable
(`available`, `published`, `pending`), `visibility = public`, ou `published_at` non nul — est
refusée en 422 (`moderation.platform_hold`), **quel que soit le chemin** : `publish`,
`PUT …/status`, `PUT …/visibility`, `PUT …/{id}`, un lot, un `fill()`, un `update()` direct. Effacer
le verrou est lui-même refusé hors du contournement décrit au § 5. Les colonnes du verrou ne sont
pas `$fillable`.

Seule `PropertyModerationService::approve` **par un super-admin** lève le verrou. Un admin d'agence
qui approuve un bien verrouillé reçoit 403 (`PropertyModerationPolicy::approve`, doublé dans le
service). Pour que le super-admin puisse le lever, le bien repasse par la file : son agence le
resoumet (`rejected → pending_review`, qui n'est pas un statut affichable), il apparaît dans la
file unifiée, et l'approbation le rend `available` — publiable, pas encore public.

**Le verrou se lève sous la même 2FA qu'il se pose** (verif-597 passe 3, M5). Le poser passe par
`/api/admin/moderation`, où 589 exige la 2FA de tout profil plateforme. Le lever passe par
`POST /api/properties/{id}/approve`, hors de la console. Un super-admin sans 2FA, ou un jeton qui n'a
jamais vu le second facteur (entrée OAuth), le levait donc, et retirait de même n'importe quel avis
publié par `PATCH /api/reviews/{id}/moderate`. Ces gestes (`PropertyModerationController@approve` et
`@reject`, `ReviewController@moderate`, `@approve` et `@reject`) sont rangés dans
`ProtectedActions::PLATFORM_TWO_FACTOR`, que `RequireTwoFactor` applique aux seuls profils
plateforme (ADR-0033 §8). L'admin d'agence garde sans 2FA ses gestes d'agence : avis en attente,
bien sans verrou. Aucun step-up n'est exigé, puisque la console n'en demande pas.

Le statut seul ne suffisait pas (contexte) ; la visibilité seule non plus (`publish` la réécrit).
Le verrou n'est pas un statut de plus : un statut neuf aurait dû être exclu de `scopePublic()` et de
`shouldBeSearchable()` (territoire de TCK-600), alors que `rejected` + `private` y sont déjà exclus.

### 5. La modération d'agence tient au même point

Dans la même méthode, **après** le verrou, l'activation se juge sur la **destination** et sur
l'**histoire** du bien, jamais sur le seul statut d'origine. Une **activation**, c'est une sauvegarde
dont le statut d'arrivée est affichable (`available`, `published`, `pending`) et qui rapproche le bien
de l'affichage : `status` passé à un statut affichable, `visibility` passée à `public` ou
`published_at` posé. Elle compte quand l'agence du bien est `moderation_required`, que le bien ne
porte pas d'**approbation debout** (`approved_at` non nul et postérieur à `rejected_at`), et qu'il
n'était pas **déjà en ligne**. Être déjà en ligne, c'est partir d'un statut affichable **et** porter
un `published_at`. Un bien `pending` ou `available` privé, jamais approuvé ni publié, n'est pas déjà
en ligne : le publier, le rendre public ou le passer `available` est une activation. Dans ce cas, la
sauvegarde est
réécrite en `status = pending_review` et `submitted_at = now()`. `submitted_at` est conservé s'il
était déjà posé et que le bien était déjà en attente. Le reste de la sauvegarde passe tel quel :
`pending_review` est exclu du catalogue.

Un retour en `draft`, `pending_review` ou `rejected` **annule** l'approbation : `approved_at` et
`approved_by_user_id` sont effacés. Un bien dépublié repasse donc par la file. La copie d'un bien
(`PropertyDuplicationService`) n'hérite pas de son approbation. En revanche, elle hérite
**délibérément** de son verrou plateforme : copier une annonce masquée ne la remet pas en ligne sous
un autre identifiant.

> **Corrigé après verif-597 (B1).** La première version jugeait le statut **d'origine** (`draft`,
> `pending_review`, `rejected` → `available` ou `published`). Un détour par `archived`,
> `unavailable`, `under_maintenance` ou `pending` blanchissait donc un brouillon, un bien refusé ou
> un bien en file en deux appels. Le témoin `test_unarchiving_is_not_an_activation` affirmait ce
> contournement.

**À la création** (`PropertyObserver::creating`), la même règle s'applique sans condition
d'histoire : un bien neuf ne porte jamais d'approbation debout. Dans une agence
`moderation_required`, tout statut affichable demandé, `pending` compris, est réécrit en
`pending_review` avec `submitted_at = now()`. Un bien `pending_review` n'est pas indexé
(`shouldBeSearchable()`).

> **Corrigé après verif-597 passe 2 (B1′).** `creating` n'interceptait que `available` et
> `published`, et `updating` exemptait tout départ affichable. Un bien **né** `pending` partait donc
> d'un statut affichable : `POST {status: pending}` puis `publish` (ou `PUT …/status available`) le
> mettait en ligne sans la file, et il était indexé dès sa création. L'exemption du départ
> affichable ne vaut plus que pour un bien déjà publié.

Seule `PropertyModerationService::approve` passe outre, par `Property::withoutModerationGate()` :
un drapeau **statique**, posé pour la durée de l'appel et remis à zéro dans un `finally`, jamais un
attribut de requête ni un rôle. **Pas d'exemption par rôle** : l'admin d'agence qui publie lui-même
passe par sa file, comme à la création. Un retour `archived` ou `unavailable` → `available` n'est
pas une activation **seulement** pour un bien qui porte une approbation debout.

`AgencyUpdateRequest` accepte `moderation_required` (booléen) : la case de configuration était
jetée sans erreur.

### 6. Un signalement range, il ne masque jamais

- Un avis signalé passe `reported` (seuil `ReviewReportService::REPORTED_THRESHOLD = 1`, constante
  et non réglage) : il entre dans la file **sans** quitter l'affichage public (`is_approved` reste
  vrai). Aucun nombre de signalements ne masque un avis ni une annonce : les signalements sont
  anonymes et contournables, un concurrent retirerait n'importe quelle annonce.
- **La moyenne publiée ne compte que `is_approved = true`**, le critère des lectures publiques —
  pas `status = approved`, qu'un visiteur ferait bouger en signalant. Le recompte stocké
  (`reviews_count`, `average_rating`) se refait à chaque changement de `is_approved` ou de `status`.
- **Signaler sans compte** : le dédoublonnage se fait par compte si l'auteur est connecté, sinon par
  **empreinte visiteur** — `HMAC-SHA256(IP, clé applicative)`, jamais l'IP en clair dans
  `reviews.metadata` ni dans un signalement d'annonce neuf. Pour une IPv6, l'« IP » est son **/64**,
  dans l'empreinte comme dans la clé des limiteurs publics (verif-597 m6) : un abonné IPv6 dispose
  d'un /64 entier, et l'adresse complète lui donnait autant d'empreintes et de compteurs qu'il en
  voulait. Une IPv4-mappée (`::ffff:a.b.c.d`) est déballée en IPv4 **avant** cette troncature
  (verif-597 passe 2, n1) : tronquée, elle rendait `::/64` à tous ces visiteurs, donc une seule
  empreinte et un seul compteur. Un champ piège rempli rend 204 sans rien enregistrer. Le limiteur `public-report` reste.

### 7. Aucune décision de la file ne se joue deux fois

`decide` verrouille la ligne source (`lockForUpdate`, piège PostgreSQL n° 2 : la ligne, jamais un
agrégat), vérifie qu'elle est encore ouverte et qu'aucun autre modérateur ne la tient, sinon **409**.
Pour un signalement ou une suspicion de doublon, **le bien se verrouille d'abord, puis la source** :
c'est l'ordre de `resolveReport` (le bien, puis tous ses signalements ouverts). L'ordre inverse
faisait se croiser deux décisions sur deux signalements du même bien, avec un interblocage 40P01 et
un 500 (verif-597 M1). Un interblocage résiduel rend 409 `moderation.concurrent_decision`.

Le motif est un **code** (`ModerationReasonCode`). Il voyage à part du texte libre jusque dans les
notifications et se traduit au rendu, dans l'API comme dans le front (`moderation.reasons.<code>`,
verif-597 m5) : le destinataire ne lit jamais le code brut.
Prendre en charge un élément (`POST …/claim`) le réserve **10 minutes** (`moderation_claims`,
`item_key` unique) ; une prise expirée ne protège plus rien. Les décisions valides dépendent du type
d'élément — `property` : `approve`|`reject` ; `property_report` : `hide`|`remove`|`reject` ;
`review` : `approve`|`hide`|`remove` ; `suspected_duplicate` : `hide`|`reject` — tout autre couple
rend 422. Le texte libre n'est requis que pour `other`.

## Conséquences

- Un avis existant sur un `User` reçoit `agency_id = null` à la reprise : il relève de la plateforme
  seule, faute de contexte pour le rattacher.
- L'admin d'agence voit dans sa file les avis sur son agence, mais ne peut pas les trancher ;
  l'écran le dit.
- La modération d'agence s'applique à l'admin qui publie lui-même. C'est voulu, et c'est un
  changement visible pour les agences qui l'ont activée — la case n'était jamais enregistrée, donc
  aucune ne l'avait activée par l'interface.
- Lever un verrou demande deux gestes (resoumission par l'agence, approbation par la plateforme) :
  le prix d'un point unique.
- Une prise de 10 minutes peut bloquer un élément le temps qu'un modérateur parte sans relâcher ;
  elle expire seule.

## Alternatives écartées

- **Laisser l'admin d'agence modérer les avis sur son agence** : il serait juge et partie.
- **Noter le prestataire comme `User`** : mélange des réputations (§ 2).
- **Masquer par le seul statut, ou par la seule visibilité** : chaque chemin d'écriture les réécrit.
- **Un statut `held`** : il aurait fallu l'exclure de `scopePublic()` et `shouldBeSearchable()`, et
  chaque `match` sur `PropertyStatus`.
- **Garder la règle dans les contrôleurs** (`publish`, `updateStatus`, `update`, lots) : cinq copies,
  et la sixième — un lot, un `fill()` — l'oublie. L'observateur voit toute sauvegarde Eloquent.
- **Exempter l'admin d'agence de sa propre modération** : un rôle n'est pas une validation.
- **Auto-masquer après N signalements** : contournable, et une arme contre un concurrent.
- **Créer `config/takussan.php` pour le seuil** : une seule valeur, que personne n'a jamais réglée.
- **Un verrou pessimiste seul, sans prise en charge** : deux modérateurs liraient le même élément
  et l'un perdrait son travail au moment de décider ; la prise le dit avant.

## Application

- `App\Policies\ReviewPolicy` (liée dans `AppServiceProvider::bootGatesAndPolicies`) ;
  `tests/Feature/Api/ReviewModerationScopeTest.php`.
- `PropertyObserver::updating`, `Property::withoutModerationGate()` ;
  `tests/Feature/Api/Admin/PropertyReportDecisionTest.php`, `tests/Feature/Api/PropertyModerationGateTest.php`.
- `ReviewReportService`, `ReviewObserver::updated` ; `tests/Feature/Api/PublicReportTest.php`,
  `tests/Feature/Api/ReviewAggregateTest.php`.
- `UnifiedModerationService::decide`, `moderation_claims` ;
  `tests/Feature/Api/Admin/ModerationQueueConcurrencyTest.php`.
- `scripts/check-agency-scope-clause.mjs` ne tolère plus `ReviewController` ni `ReplyReviewRequest`.

## Amendement du 2026-10-23 — qui le locataire peut noter comme agent

Décision du porteur du 2026-10-23, sur la piste P160.05 (angle 160 du fichier de pistes,
`docs/plans/2026-10-15-pistes-d-amelioration.md`). Il amende le point **agent** du § 3. Relu sur
`pre-dev` 4a12ba515.

**Constat.** Le § 3 disait : « **agent** : […] un bail ou une réservation honorés sur un bien dont
il est le publieur (`properties.user_id`) ». Le code l'applique à la lettre :

- `ReviewEligibility::forAgent` (`ReviewEligibility.php:62-73`) accepte un bail ou une réservation
  de l'auteur sur un bien dont l'agent noté est `user_id` (l. 68-72) ;
- `opportunities` propose comme sujet « agent » le `property->owner` de chaque bail et de chaque
  réservation (l. 125-130) ;
- le docblock écrit « un bien qu'il a publié » (l. 28-29).

Or `properties.user_id` n'est pas toujours un agent. Pour un bien de bailleur, c'est le bailleur
(ADR-0036, amendement du 2026-10-19 : le bien passe au bailleur). Le mesureur l'a constaté le
2026-10-22 sur un bien de bailleur avec un bail `active` dont `agent_id` est l'agent collaborateur :

- `opportunities` propose un seul avis « agent », et son sujet est le bailleur ;
- `forAgent(client, bailleur)` rend le bail ;
- `forAgent(client, agent du bail)` rend `null`.

Le locataire est donc invité à noter son bailleur comme agent, et il ne peut pas noter l'agent qui
a conclu son bail.

**Décision.** Pour un bail ou une réservation honorés, les sujets « agent » que l'auteur peut noter
sont les suivants :

1. **L'agent du bail**, `leases.agent_id` : le négociateur qu'ADR-0049 fait désigner par le bail.
2. **Les collaborateurs acceptés du bien**, de rôle `agent` ou `manager` (`property_collaborators`,
   `accepted_at` non nul), qui sont **encore du personnel** de l'agence du bien
   (`MembershipCapabilityResolver::isStaffAt`).
3. **Le créateur du bien** (`properties.user_id`), **seulement s'il est du personnel** de l'agence
   du bien.
4. **Jamais le bailleur.** Un créateur qui n'est pas du personnel ne devient pas sujet « agent ».
   Le bailleur est écarté **même s'il figure aux points 1 à 3** : le bailleur du bail
   (`leases.landlord_id`), le créateur qui tient un profil de bailleur dans l'agence du bien
   (`PersonnelDeLAgence::estBailleur`), et l'**hôte d'une agence `individual`**, à la fois personnel
   et bailleur de ses biens (décision du porteur du 2026-10-23).

**Une réservation n'a pas d'`agent_id`** (la table `bookings` n'en porte pas). Elle passe par les
points 2 et 3 seulement.

La visite `completed` reste une preuve à part, inchangée : l'auteur peut noter l'`agent_id` de la
visite. Le point « on ne se note jamais soi-même » vaut toujours.

« Encore du personnel » se juge au moment du dépôt, comme toute éligibilité du § 3 : dans le
`authorize()` du FormRequest, avant la validation. Un collaborateur parti de l'agence ou suspendu
n'est plus proposé et ne peut plus être noté. La règle est celle que TCK-1316 applique déjà aux
destinataires d'un bien : le créateur ne compte que s'il est bailleur ou personnel actif
(`PrimaryPropertyContact::createurDestinataire`), et les collaborateurs `manager|agent` acceptés
encore personnel (`BookingStakeholders::collaboratorsOf`).

**Pas d'effet rétroactif.** Les avis déjà déposés sur un bailleur noté comme « agent » restent tels
quels : ils ne sont ni retirés, ni déplacés, ni masqués. Ils restent soumis à la modération du
§ 1. La règle ne change que ce qui peut être déposé à partir de son application.

**Chaque agent éligible se note une fois, sur une même preuve : l'index d'unicité porte le sujet
noté** (décision du porteur du 2026-10-23). L'index
`reviews_author_context_uniq (author_id, reviewable_type, context_type, context_id) WHERE context_id IS NOT NULL`
(`2026_10_08_100000_add_moderation_scope_to_reviews_table.php:33`) ne contient pas
`reviewable_id`. Pour un même auteur et un même bail, il n'admettait donc qu'**un** avis de cible
`User`, alors que les points 1 à 3 peuvent rendre éligibles plusieurs agents pour un même bail
(l'agent du bail, puis un collaborateur). Le second avis aurait heurté l'index, puisque
`storeForAgent` (`ReviewController.php:422-448`) ne contrôle l'unicité que par agent.

- **L'index devient `(author_id, reviewable_type, reviewable_id, context_type, context_id) WHERE
  context_id IS NOT NULL`.** Une migration crée le nouvel index puis retire l'ancien. Le nouvel
  index est strictement plus large : toute ligne qui respectait l'ancien le respecte. Aucune donnée
  ne bouge, aucune ligne n'est perdue.
- **La règle d'unicité ne change pas pour les autres cibles.** Un bail ne porte qu'un bien et
  qu'une agence, une intervention qu'un prestataire : pour eux, ajouter `reviewable_id` ne rend
  rien possible de plus. L'unicité « une fois par auteur et par agent » que vérifie
  `storeForAgent` reste en place : un locataire note chaque agent éligible **une fois**, quelle
  que soit la preuve.
- **Le `down()` de la migration** recrée l'ancien index. Il échoue si un auteur a déjà noté deux
  agents sur une même preuve. Il le dit dans son message, plutôt que de supprimer un avis pour
  revenir en arrière.
- Le § 3 plus haut (« `reviewable_type` y figure… ») décrit l'index d'avant cet amendement.

**Application.** `ReviewEligibility::forAgent` et `::opportunities`, ainsi que le docblock de la
classe (l. 28-29), suivent les points 1 à 4. Les tests partent du cas mesuré ci-dessus et
demandent : le bailleur n'est pas proposé, et `forAgent(client, bailleur)` rend `null` ; l'agent du
bail est proposé, et `forAgent(client, agent du bail)` rend le bail ; un collaborateur `agent`
accepté dont le profil est suspendu n'est pas proposé ; une réservation sans bail propose ses
collaborateurs ; l'hôte d'une agence `individual` n'est pas proposé ; un locataire dépose un avis
sur l'agent du bail **et** un sur un collaborateur, avec la même preuve (201 les deux fois), et un
second avis sur le même agent rend 422. Une migration élargit `reviews_author_context_uniq`, et
son test vérifie qu'aucun avis existant ne la fait échouer. Chaque test se vérifie par ablation.

## Amendement du 2026-11-15 — l'admin d'agence supprime et ignore les signalements

Décision **déléguée** à la session d'implémentation par le porteur (« valide tes choix »,
2026-11-15), sur TCK-2930 et la maquette `app-moderation` (persona `admin`, écran e1), qui confie à
l'admin d'agence « Supprimer » et « Ignorer les signalements ». Réversible : la revenir, c'est
retirer les deux capacités ci-dessous de `ReviewPolicy`. Elle amende le § 1.

**Décision.** Sur un avis de **son périmètre** — cible bien ou agent
(`Review::AGENCY_MODERATED_TYPES`), `reviews.agency_id` égal à l'agence de son profil actif,
agence `standard`, `AgencyAdminProfile` actif —, l'admin d'agence peut, **quel que soit le statut
de l'avis** (en attente, publié, signalé) :

1. **supprimer** l'avis (`decision = delete`, capacité `ReviewPolicy::delete`) : suppression douce,
   moyenne recomptée par l'observateur ; l'avis supprimé compte toujours pour l'unicité (§ 3,
   verif-597 M2) ;
2. **ignorer ses signalements** (`decision = ignore`, capacité `ReviewPolicy::dismissReports`).

Ce qui **ne change pas** :

- **Approuver et masquer** restent, pour l'admin d'agence, des gestes de l'avis **en attente**
  (`AGENCY_DECISIONS`, verif-597 M3) : il ne masque pas un avis publié. `can_moderate` garde ce
  sens.
- **Les avis sur l'agence elle-même, sur un prestataire, d'une agence `individual` ou sans
  `agency_id`** restent à la plateforme seule, pour ces deux gestes aussi : 403.
- Un avis d'une autre agence : 403.
- `pending_count` de l'agence ne compte toujours que les avis en attente : un avis signalé
  n'est pas « à trancher » pour elle, elle peut seulement le supprimer ou en ignorer les
  signalements.

**Le contrepoids du « juge et partie ».** Le motif du § 1 tient toujours : supprimer un 1★ sur son
propre bien fait monter sa moyenne. Le geste n'est donc ouvert qu'à visage découvert :

- **un motif codé ET un texte** sont exigés de l'admin d'agence pour supprimer (la maquette :
  « demande un motif […] et quelques mots ») ; la plateforme garde la règle du § 7 (texte requis
  pour `other` seulement) ;
- **chaque suppression et chaque « ignorer » est journalisé** dans le journal d'activité
  (`review.removed`, `review.reports_ignored`), avec l'acteur, la décision, le code et le texte du
  motif, et le statut de l'avis avant le geste — pour l'agence comme pour la plateforme. Le motif
  reste aussi dans `reviews.metadata`.

La plateforme peut ainsi relire, agence par agence, ce qui a été supprimé et pourquoi. Si l'usage
le contredit (suppressions en série des avis défavorables), la réponse est de revenir sur cet
amendement, pas d'ajouter un plafond.

**Application.** `ReviewModerationScope::canDelete` / `::canDismissReports`, `ReviewPolicy::delete`
/ `::dismissReports`, `ModerateReviewRequest::authorize()` (la capacité suit la décision),
`ReviewResource` (`can_delete`, `can_dismiss_reports`), `ReviewModerationService` (journal) ;
`tests/Feature/Api/ReviewAgencyAdminDeleteTest.php`.


## Amendement du 2026-11-16 (TCK-611) — une annonce réécrite repasse par la file

Décision du **porteur** (2026-11-16) sur [TCK-611](../backlog/tickets/done/TCK-611-une-annonce-reecrite-repasse-par-la-file.md),
après verif-597 passes 2 et 3. Elle amende le § 5, qui ne modérait que l'**activation** : un bien
approuvé, ou déjà en ligne, changeait ensuite librement de contenu. Une agence
`moderation_required` voyait donc en ligne un texte, un prix ou des photos qu'elle n'avait pas
validés.

**1. Une réécriture d'un champ affiché annule l'approbation (option (a)).** Dans une agence
`moderation_required`, toute modification d'un champ que la fiche publique affiche, faite par un
utilisateur authentifié qui **ne modère pas** cette agence, efface `approved_at` et
`approved_by_user_id`. Si le bien était **en ligne** avant la sauvegarde (statut hors
`Property::NON_PUBLIC_STATUSES`, `published_at` posé, `visibility = public`, hors `is_test`) et que
la sauvegarde ne le retire pas déjà, il passe en `pending_review` avec `submitted_at = now()` : il
sort du catalogue et de l'index dans la même sauvegarde, la fiche en cache est invalidée
(`PropertyPublicCacheObserver`, ADR-0052) et les admins actifs sont prévenus (TCK-782). Hors ligne
(archivé, privé, brouillon), seule l'approbation tombe : la remise en ligne est alors une
activation au sens du § 5.

Les **champs affichés** sont ceux que `PropertyResource` sert sur la fiche et que le formulaire
écrit :

- colonnes de `properties` : `title`, `description`, `price`, `currency`, `type`, `contract_type`,
  `rent_period`, `title_type`, `condition`, `area`, `bedrooms`, `bathrooms`, `furnished`,
  `floor_number`, `total_floors`, `year_built`, `parking_spaces`, `available_from`,
  `check_in_from`, `check_out_before`, `virtual_tour_url`, `deposit_months`, `advance_months`,
  `agency_fee_months`, `monthly_charges` (le coût d'entrée) — la liste vit dans
  `PropertyRewriteModeration::DISPLAYED_COLUMNS` ;
- l'**adresse** (`location`) quand le `PUT /properties/{id}` en change réellement une valeur ;
- les **photos** : une photo ajoutée ou supprimée (`POST`/`DELETE …/media`) — pas leur
  réordonnancement, qui ne montre rien que l'agence n'ait validé ;
- les **équipements** (étiquettes de la fiche) quand leur synchronisation ou leur retrait change
  réellement la liste.

Ne sont **pas** des réécritures : les champs que la fiche ne montre pas (notes internes,
`metadata`, collaborateurs, `parent_id`, `reference_number`), ce qu'écrivent les boosts
(`featured`, `badge`, `badge_until`, `sponsored_until`, `ranked_at`), les compteurs, et
`status` / `visibility` / `published_at`, qui relèvent de l'activation (§ 5). Renvoyer une valeur
identique n'est pas une réécriture : le formulaire d'édition renvoie tous ses champs.

Non couverts à ce jour, faute d'un point d'écriture commun : les documents publics
(`metadata.public`) et les médias `videos` / `plans`.

**Qui n'est pas renvoyé en file.** L'utilisateur qui modère l'agence du bien
(`PropertyModerationPolicy::moderatesAt` : admin de l'agence ET `properties.publish`) et le
super-admin : sa propre réécriture garde l'approbation, puisqu'il l'aurait accordée. Cette
exemption ne vaut **que** pour la réécriture ; l'**activation** reste sans exemption par rôle
(§ 5). Une écriture sans utilisateur authentifié (job, console, seeder) n'est pas une réécriture
d'annonceur et ne touche pas l'approbation. Une agence sans modération n'est jamais concernée.

Dans la même sauvegarde, une réécriture qui efface l'approbation la retire aussi au jugement de
l'activation : `PUT {title, status: available}` sur un bien approuvé et archivé va en file.

**2. « Déjà en ligne » exige `visibility = public`.** Le § 5 définissait « déjà en ligne » par un
statut affichable et un `published_at`. Un bien rendu privé gardait son `published_at`, si bien
que son retour en public n'était pas une activation, alors que le même bien passé par `archived`
(qui efface `published_at` depuis TCK-1431) allait en file. Être déjà en ligne, c'est désormais :
statut affichable, `published_at` posé **et** `visibility = public` à l'origine. Le chemin
« privé puis public » est une activation, comme « archivé puis disponible ».

**Application.** `App\Services\Property\PropertyRewriteModeration` (liste des colonnes, prédicat,
effet), appelé par `PropertyObserver::updating` (colonnes, avant le jugement de l'activation),
`PropertyController::update` (adresse), `PropertyMediaController::store` / `::destroy`,
`PropertyTagController::sync` / `::destroy` ; `PropertyObserver::wasAlreadyOnline`.
`tests/Feature/Api/PropertyRewriteModerationTest.php`.

## Amendement du 2026-12-24 — l'espace individuel resoumet aussi (§ 4)

*Décisions du porteur du 2026-12-24 (« ok »), piste P279.03.*

« Son agence le resoumet » vaut pour un espace individuel, et pour un bien sous verrou plateforme seulement. Il n'approuve ni ne
rejette. Le verrou n'est levé que par l'approbation d'un super-admin.

## Amendement du 2026-12-25 — un avis masqué se republie depuis la console (§ 1, § 7)

*Décision de la session du 2026-12-25, sur la délégation que le porteur lui a donnée le 2026-12-23, piste P314.05.*

`rejected` n'est plus un état final pour un avis : la plateforme seule le remet à `approved`, avec un motif et une ligne de
journal. L'agence ne reprend pas son propre masquage : elle est juge et partie sur ses biens. Le § 7 reste vrai, deux
décisions concurrentes sur le même état rendent toujours 409.

## Amendement du 2026-12-26 — `accepted_at` ne conditionne plus un collaborateur

*Décision du porteur du 2026-12-26 (« ok pour tout »), piste P341.07.*

Modifie le point 2 de la décision du 2026-10-23. Aucun écran ni aucune route n'écrit `property_collaborators.accepted_at` : l'agent désigné
par l'agence ne pouvait donc jamais être noté à ce titre.

1. Les collaborateurs `agent` ou `manager` du bien, **encore du personnel actif** de son agence, peuvent être notés, `accepted_at` rempli ou non.
2. La même règle vaut pour l'agenda, la quittance et la tâche de remboursement. Le rôle, l'appartenance et l'espace ouvert restent exigés.
3. Le bailleur n'est toujours jamais noté comme agent (point 4).
