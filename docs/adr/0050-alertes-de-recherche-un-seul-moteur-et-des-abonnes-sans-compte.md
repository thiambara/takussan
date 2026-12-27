# ADR-0050 — Une alerte de recherche rend ce que la liste aurait rendu, par le même moteur et le même vocabulaire fermé ; un visiteur s'abonne sans compte, par un contact chiffré et doublement confirmé

- **Statut** : Accepté, **amendé le 2026-11-16** (cf. § *Amendement du 2026-11-16 (TCK-615)* : un e-mail parti ne
  repart pas, le premier envoi ne vend pas l'historique, la borne par contact évince au lieu de refuser)
- **Amendé le 2026-12-23** : un bien approuvé est daté de sa mise en ligne (cf. le dernier amendement)
- **Date** : 2026-10-08
- **Tickets** : [TCK-599](../backlog/tickets/done/TCK-599-alertes-de-recherche-et-favoris-qui-previennent.md)
- **Amende** : [ADR-0023](0023-recherche-geographique-par-distances-sans-postgis.md), chemin 3
  (« `SearchService` haversine — conservé, non convergé ») : les alertes convergent.
- **Applique** : [ADR-0024](0024-recherche-publique-conjonctive-avec-repli-nomme.md) (régime
  conjonctif — **sans** son repli), [ADR-0032](0032-l-api-n-ecrit-plus-de-prose.md) (aucune prose),
  [ADR-0044](0044-donnees-personnelles-chiffrement-journal-d-agence-registre-des-droits.md)
  (chiffrement, journaux sans donnée), [ADR-0026](0026-la-langue-est-un-segment-d-url-sur-la-surface-publique.md)
  (liens avec segment de langue).

## Contexte

Relu sur `dev` à `33932c60` (2026-10-08), détail dans les Notes d'implémentation du ticket.

1. **Les alertes qui partaient étaient fausses.** `SendSavedSearchAlerts` passait par
   `SearchService::search()`, qui lit `min_price`, `max_price`, `min_area`, `city`
   (`SearchService.php:48-62`) ; le front écrit `price_min`, `price_max`, `area_min`, `location`,
   `q`, `rent_period`… (`filtersToCriteria`, table `SEARCH_FILTER_KEYS` de
   `takussan-web/src/types/search.ts`). Sur les 22 clés de rôle `filtre`, 11 étaient ignorées sans
   erreur — une alerte « Location · Dakar · ≤ 300 000 F » signalait toute location de Dakar.
   `cities` (formulaire de préférences) n'était lu par aucun moteur. ADR-0023 justifiait la
   non-convergence par un vocabulaire stocké en `min_price` : **la prémisse est réfutée**, aucun
   écrivain réel ne produit ce vocabulaire (seul un test l'écrivait).
2. **Rien n'empêchait la classe du défaut** : `criteria` était validé `['required', 'array']`, sans
   schéma de clés ; une clé inconnue était stockée, puis ignorée.
3. **Les alertes exigeaient un compte** (`auth:sanctum`, `saved_searches.user_id` NOT NULL), alors
   que le visiteur est le premier public d'une alerte « prévenez-moi des nouveaux biens ».

## Décision

### 1. Un seul moteur : celui de `/properties`, sans repli

`SearchService::getMatchingProperties()` délègue à `PropertySearchService::alertMatches()`, qui
construit **le même filtre** que `GET /api/public/properties/search` (`buildFilter()`, dont les
quatre clauses de `publicFilter()`) et l'envoie à Meilisearch :

- **régime conjonctif seul** (`matchingStrategy: all`) — **jamais** le repli élargi d'ADR-0024 :
  une alerte qui relâche un critère prévient d'un bien que la personne n'a pas demandé ;
- **une fenêtre de publication**, filtrée dans le moteur sur `published_at` (timestamp,
  `filterableAttributes`) : `]borne précédente, maintenant − 10 min]`. La marge couvre le délai
  d'indexation : un bien publié dans les dix dernières minutes attend le passage suivant au lieu
  d'être perdu (s'il n'était pas encore indexé) ou renvoyé (s'il l'était). La borne haute devient
  `last_notified_at`. La borne reste un **argument** de méthode, jamais une clé de `criteria`
  (TCK-350) ;
- tri `published_at:desc`, **cinq** biens rendus, et `totalHits` comme total : le compte annoncé
  est celui du moteur, plus celui d'une page ;
- les biens rendus sont rechargés par `Property::public()` au moment de l'envoi — un bien sorti du
  public entre l'indexation et l'envoi n'est jamais décrit.

`cities` est ajouté au filtre du moteur (OU entre villes) ; les valeurs multiples (`type`,
`condition`, `tags`, `cities`) sont normalisées avant d'atteindre `buildFilter()`.

`SearchService::search()` (le chemin 3 d'ADR-0023) **n'a plus d'appelant de production** ; il reste
sous ses tests. Le retirer est un ticket de suite, pas une conséquence implicite de celui-ci.

### 2. Un vocabulaire fermé, en un seul endroit

`App\Support\SavedSearchCriteria::KEYS` = les 22 clés de rôle `filtre` de `SEARCH_FILTER_KEYS` +
`cities`. `StoreSavedSearchRequest` et `UpdateSavedSearchRequest` écrivent à l'identique
`'array:'.implode(',', KEYS)` : **toute autre clé rend 422**, jamais stockée pour être ignorée. Un
test paramétré sur `KEYS` prouve que chacune filtre. La migration
`normalize_saved_search_criteria_vocabulary` réécrit l'existant (`min_price→price_min`,
`max_price→price_max`, `min_area→area_min`, `neighborhoods[0]→location`) et **journalise** sans
les modifier les lignes qui gardent une clé hors liste.

`notification_frequency ∈ {off, daily, weekly}` : `instant` est **retiré par décision du porteur
le 2026-10-06** ; la migration `retire_instant_saved_search_frequency` le ramène à `daily`.

### 3. Une notification dédiée par alerte, gouvernée par son propre interrupteur

`SavedSearchMatchesNotification` (événement `saved_search_match`) et
`FavoriteChangesNotification` (`favorite_price_drop`, `favorite_unavailable` — deux événements
neufs de `PreferenceResolver::EVENTS`) sont des `Notification` Laravel émises directement, **pas**
par `NotificationService::notify()` : l'alerte cesse d'obéir à `threshold_alert`. Leurs textes sont
des clés `saved_search_alerts.*` / `favorite_alerts.*` (`lang/{fr,en,wo}/`), rendues dans la langue
du destinataire ; leur ligne de cloche passe par `toAppNotification()` (un `User` seulement :
`app_notifications.user_id` est une FK). Leur `via()` ne contient **jamais** `sms`.

### 4. L'abonné sans compte

- **Une table `alert_subscribers`, une ligne par DEMANDE** (option retenue par défaut, puis
  précisée ici) : canal (`email` | `whatsapp`), contact, locale, empreintes des jetons,
  `confirmed_at`, preuve de consentement (date, source, version du texte). `saved_searches.user_id`
  devient nullable et gagne `alert_subscriber_id` (FK `cascadeOnDelete`), avec une contrainte
  `CHECK` « exactement un des deux ». **Un seul modèle de recherche, un seul job.** L'abonné est un
  modèle `Notifiable` + `HasLocalePreference`, pas un `AnonymousNotifiable`.
- **Le contact est chiffré** (cast `encrypted`, ADR-0044 §1) et retrouvé par une **empreinte**
  `contact_hash = HMAC-SHA256(forme normalisée, app.key)` — la forme déjà retenue par
  `PayoutMethod` (TCK-594). L'e-mail est replié par `CaseInsensitive::fold()`, le téléphone ramené
  à E.164.
- **Rien ne part avant la double confirmation**, sauf l'unique message qui la demande :
  - e-mail : un lien porteur d'un jeton de 256 bits, stocké **haché** (SHA-256), à usage unique,
    valable tant que la demande n'est pas purgée (48 h) ;
  - WhatsApp : le code à 6 chiffres du **service de TCK-589** (`PhoneVerificationService::
    sendCodeTo('search_alert:<id>', …)`) — haché, 5 essais, envoyé par `SmsRouterDriver`. Sa durée
    de vie est **5 minutes** (celle du service réutilisé), non les 10 du ticket. La confirmation
    écrit `whatsapp_contacts` en `opted_in`, source `search_alert` (garde d'opt-in de 588).
- **Bornes** : au plus 2 messages de confirmation par contact et par 24 h, au plus 5 alertes non
  closes par contact, limiteur `public-search-alert` par visiteur (`visitorRateLimitKey`). La
  réponse de création est **202, toujours la même** — contact connu ou non, borne atteinte ou non.
- **Purge** : une demande non confirmée disparaît à 48 h (`search-alerts:purge-unconfirmed`,
  horaire). **Désinscription** : un jeton de 256 bits haché, valable jusqu'à la désinscription ;
  elle efface **toutes** les demandes de ce contact (et leurs recherches) — « effacer le contact »
  ne laisse pas une seconde copie. Un `GET` ne désinscrit jamais : l'e-mail porte
  `List-Unsubscribe` + `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058), et le lien
  visible ouvre une page à un bouton.
- **Rattachement** (`POST /api/saved-searches/claim`) : seulement par un e-mail **vérifié** égal,
  ou un téléphone **vérifié** égal ; jamais par déclaration.
- **WhatsApp n'est proposé que derrière un drapeau** (`search_alerts.whatsapp_enabled`, faux par
  défaut), lu par la route publique `GET /api/public/search-alerts/capabilities` : tant que le
  gabarit `utility` n'est pas approuvé, l'option n'existe pas.

### Décisions de session réversibles

Non tranchées par le ticket, structurantes, prises dans le sens le plus facile à défaire :

1. **Une ligne d'abonné par demande, pas par contact** — chaque nouvelle alerte se confirme ; un
   tiers ne peut pas greffer une alerte sur un contact déjà confirmé. Revenir à « une ligne par
   contact » est une migration de regroupement par `contact_hash`.
2. **Contact chiffré + empreinte sous `app.key`.** Une rotation d'`APP_KEY` change toutes les
   empreintes `contact_hash`, et `APP_PREVIOUS_KEYS` n'y peut rien : il sert au déchiffrement, pas
   au HMAC. Tant que les empreintes ne sont pas recalculées, **les abonnés existants deviennent
   introuvables par leur contact**. Concrètement :
   - **Le rattachement à un compte ne les trouve plus.** `SavedSearchController` hache l'e-mail et
     le téléphone du compte sous la nouvelle clé.
   - **« Effacer le contact » n'efface que les lignes postérieures à la rotation.**
     `eraseContact()` filtre par empreinte, si bien que les lignes antérieures survivent à une
     demande d'effacement.
   - **Les plafonds par contact repartent de zéro.** Cela vaut pour les 5 demandes ouvertes, les
     2 confirmations par 24 h et le limiteur `contact:`.
   - **Des doublons deviennent possibles.** Une nouvelle demande crée une nouvelle ligne sous la
     nouvelle empreinte, à côté de l'ancienne. La personne qui se réabonne reçoit alors deux fois
     la même alerte.

   Ce qui tient : la désinscription par lien et la confirmation, parce que leurs jetons sont hachés
   en SHA-256 sans clé. Le contact et le jeton de désinscription chiffrés se déchiffrent tant que
   l'ancienne clé figure dans `APP_PREVIOUS_KEYS`. Sans elle, les envois échouent au déchiffrement.

   C'est la même limite que `PayoutMethod`. Elle se traite par la commande de rotation qu'ADR-0044
   renvoie à son premier usage : déchiffrer avec l'ancienne clé, puis ré-hacher avec la nouvelle.
3. **Pas de repli SMS pour une alerte** : la notification déclare `smsFallbackAllowed(): false`, que
   `WhatsappChannel` lit avant de basculer (ajout voisin dans le fichier de 588). Sans ce crochet,
   un échec dur de WhatsApp enverrait l'alerte par SMS.
4. **La désinscription d'une recherche d'un compte** passe par une URL signée relative
   (`saved-searches.unsubscribe`), valable 60 jours, appelée en `POST` depuis la page à un bouton.
   Au-delà, la personne règle l'alerte depuis `/app/saved-searches`.

Ajoutées pendant l'implémentation (2026-10-08), même règle :

5. **Le jeton de désinscription est stocké chiffré ET haché** : l'empreinte sert la recherche, la
   forme chiffrée permet de le rejouer dans chaque envoi (un jeton seulement haché ne pourrait
   figurer que dans le premier). Le lien de confirmation, lui, n'est stocké que haché.
6. **Le premier passage d'une alerte n'a pas de borne basse** : il annonce les biens qui
   correspondent déjà (total réel, cinq décrits), puis la fenêtre ne porte que sur les nouveaux.
   Le borner à la création se fait en posant `last_notified_at` à la création.
   *Révoquée le 2026-11-16 par décision du porteur — cf. amendement (TCK-615).*
7. **Le rattachement ne prend que les abonnés confirmés**, et renomme `nom #id` une recherche dont
   le nom est déjà pris par le compte (`(user_id, name)` est unique) plutôt que de la refuser.
8. **La cloche reste toujours active** (invariant de 588) : couper `saved_search_match` ou
   `favorite_*` coupe l'e-mail (et WhatsApp), pas la ligne de cloche d'un compte.
9. **Un favori déjà hors du public avant la migration est marqué « annoncé »** : le premier passage
   de `SendFavoriteChangeAlerts` n'annonce pas tout l'historique. Les prix se comparent en
   centimes entiers (`Favorite::cents()`), jamais en flottants.
10. **Le formulaire visiteur fixe la fréquence à quotidienne** ; l'API accepte `weekly`, l'écran ne
    le propose pas encore.

Ajoutées à la fusion de TCK-600 (ADR-0048, suspension d'agence), même règle :

11. **Le favori d'un bien d'agence suspendue est gelé, pas annoncé.** `scopePublic()` exclut
    désormais ces biens. Sans précaution, `SendFavoriteChangeAlerts` aurait donc annoncé
    « n'est plus disponible » à tous les favoris de l'agence le jour de la suspension. Le
    moteur de recherche ne serait pas en cause : ce serait l'effet d'un geste de modération.
    Or ADR-0048 tient le bien pour **masqué** : il revient à la levée. Le job écarte donc ces
    favoris par `ofPublicAgency()` : il ne les annonce pas, ne les rebase pas, et ils reprennent
    contre leur base d'avant. Pour annoncer la suspension, il suffit de retirer ce filtre.
12. **L'ajout d'un favori sur un bien d'agence suspendue rend 404, pas 403.** TCK-600 avait écrit
    403 ; la contrainte 11 de 599 veut la même réponse pour un bien absent et un bien non visible.
    `AgencySuspensionAuthenticatedReadsTest` est aligné. La liste garde le filtre de TCK-600 (le
    favori est masqué, et le personnel de l'agence le garde), appliqué `withTrashed()` : un bien
    supprimé reste une carte éteinte.

Ajoutée à la demande de la session, même règle :

13. **La demande d'un visiteur est traitée hors de la requête.** Le corps de la réponse 202 était
    identique dans tous les cas, mais pas son temps : une borne atteinte répondait sans rien
    faire, alors qu'un contact neuf attendait l'envoi synchrone de l'e-mail de confirmation. Le
    contrôleur fait désormais le même travail dans tous les cas : il valide, normalise et pousse
    `RecordPublicSearchAlert`.

    Ce job est chiffré (`ShouldBeEncrypted`), car sa charge porte le contact. Il compte les
    demandes, écrit l'abonné, puis envoie le lien ou le code. Il tourne sur la file `default`,
    une seule fois (`tries = 1`). S'il échoue, il journalise `SafeExceptionContext` sans relancer
    l'erreur, et la purge efface la demande à 48 h.

    Le code WhatsApp vit 5 minutes : un worker en retard en consomme une partie. Pour revenir à un
    envoi synchrone, il suffit d'appeler `dispatchSync`, au prix de la fuite par le temps.

Ajoutées après la contre-vérification (verif-599), même règle :

14. **Aucune saisie n'est reprise avant consentement, et toute saisie reste du texte dans un
    e-mail.** Le gabarit Markdown de Laravel échappe le HTML, pas la syntaxe Markdown : le nom
    d'une alerte de visiteur devenait un lien dans l'e-mail de confirmation, envoyé à une adresse
    qui n'avait rien confirmé. L'e-mail de confirmation ne reprend donc plus le nom. Les autres
    e-mails passent chaque saisie (nom d'alerte, titre et lieu d'un bien) par
    `App\Support\MarkdownText::escape()`. Les deux e-mails de résumé y passent aussi le titre et le
    corps de chaque cloche.
15. **Une annonce est réservée avant d'être envoyée.** Le `withoutOverlapping()` du planificateur
    ne protège que la mise en file : deux passages concurrents annonçaient tout deux fois. Les
    deux jobs (`SendFavoriteChangeAlerts`, `SendSavedSearchAlerts`) ne sont annoncés qu'après un
    UPDATE conditionnel sur l'état lu. Un envoi qui échoue rend sa réservation. Les jobs portent
    en plus le middleware `WithoutOverlapping` (sans relâche, expiration à `$timeout` + 60 s),
    avec `$timeout = 1800` et `$tries = 1`. Le verrou seul ne suffirait pas : il expire, et rien
    ne garantit qu'un passage reste sous son délai.

    Une annonce qui échoue ne rend que SES réservations : la baisse déjà partie ne repart pas
    quand l'avis « indisponible » échoue. La cloche (`database`) part en DERNIER : un e-mail qui
    échoue lève avant qu'elle soit écrite, et la reprise ne la double pas. Si la cloche échoue
    après l'e-mail, l'e-mail repart : plutôt renvoyer que perdre.

    `$timeout = 1800` dépasse le `retry_after` de la connexion `database` (90 s). Avec plusieurs
    workers, un second worker reprendrait le job à 90 s et, `$tries = 1`, l'inscrirait en échec
    pendant que le premier tourne. La réservation et le verrou empêchent tout doublon d'envoi,
    mais `failed_jobs` porterait une fausse ligne. Sans effet avec un seul worker : à régler
    (file dédiée, ou `retry_after` relevé) le jour où l'on en ajoute.

    *Les deux derniers paragraphes sont amendés le 2026-11-16 (TCK-615) : « plutôt renvoyer que
    perdre » est révoqué par le porteur, et le constat sur `retry_after` est périmé depuis
    [ADR-0078](0078-une-connexion-de-file-pour-les-jobs-longs.md) — cf. amendement.*
16. **Les plafonds d'un contact portent sur sa boîte, pas sur l'adresse saisie.**
    `awa+promo@exemple.sn` et `awa@exemple.sn` arrivent au même endroit. `mailbox_hash` (HMAC
    sans le suffixe `+…`) porte les deux plafonds et la borne par contact. `contact_hash` garde
    l'adresse saisie : le rattachement et la désinscription visent ce que la personne a écrit. Un
    fournisseur qui ignore aussi les points (Gmail) n'est pas replié : la règle est propre à un
    fournisseur, et la manquer coûte une confirmation de plus, pas une fuite.
17. **La borne par contact n'est pas un limiteur de route.** `ThrottleRequests` publie dans
    `X-RateLimit-Remaining` le plus petit reste de toutes ses limites. Le compteur d'un contact
    devenait donc lisible par un tiers, quel que soit l'ordre des limites. La route garde la seule
    borne par visiteur. La borne par contact (5 par heure, par boîte) est comptée dans
    `RecordPublicSearchAlert`, hors de la requête. Atteinte, elle **se tait** (verif-599, passe 2) :
    un 429 propre au contact se distinguait encore du 429 par visiteur, et son `Retry-After`
    datait la première demande visant la boîte. La réponse est le même 202 que dans tous les
    autres cas, et le contrôleur ne lit plus rien qui dépende du contact.
    *La borne des 5 alertes ouvertes (§4) est amendée le 2026-11-16 (TCK-615) : elle ne retient plus
    que les demandes confirmées — cf. amendement.*
18. **La désinscription WhatsApp retire le consentement que l'alerte avait posé, et celui-là
    seul.** Confirmer par code inscrit le numéro `opted_in` dans `whatsapp_contacts`, source
    `search_alert`, sauf s'il l'était déjà. À la désinscription, une ligne posée par l'alerte, sans
    compte et sans message entrant, est supprimée. Une ligne liée à un compte ou ayant reçu un
    message passe `opted_out`. Un consentement d'une autre source n'est pas touché.

## Amendement du 2026-11-16 (TCK-615) — un e-mail parti ne repart pas, le premier envoi ne vend pas l'historique, un tiers n'épuise pas l'abonnement d'un contact

Trois décisions **du porteur** (2026-11-16), qui remplacent des décisions de session réversibles.

### A. Après un canal sortant parti, la réservation est gardée (remplace la fin de la décision 15)

« Plutôt renvoyer que perdre » est **révoqué**. Un e-mail répété chaque matin se lit comme du spam et
fait marquer l'expéditeur ; une cloche manquée se voit dans l'application.

- Les deux jobs envoient **canal par canal**, dans l'ordre de `via()` (cloche toujours en dernier,
  m11) : `notifyNow($notification, [$canal])`. Ils savent ainsi quels canaux sont partis.
- Un canal **sortant** (`mail`, `whatsapp`) parti, l'annonce est faite : un échec ensuite (la cloche,
  ou WhatsApp après l'e-mail) **garde** la réservation, se journalise, et l'alerte **perd** ce qui
  restait — la cloche ne sera pas réécrite. Aucun canal sortant parti : la réservation est rendue,
  le passage suivant renvoie (inchangé).
- `SendFavoriteChangeAlerts` applique la même règle à chaque annonce (baisse, indisponibilité).

Le dernier paragraphe de la décision 15 (`$timeout = 1800` contre `retry_after = 90`, « à régler le
jour où l'on en ajoute ») est **périmé** : ADR-0078 a mis les deux jobs sur la connexion
`database-long` (`retry_after` 1900 > 1800), consommée par `worker-long`, et
`scripts/check-queues.mjs` compare chaque `$timeout` au `retry_after` de sa connexion. Sous
plusieurs workers, la réservation conditionnelle et `WithoutOverlapping` empêchent toujours le
double envoi.

### B. Le premier envoi n'annonce pas l'historique (révoque la décision 6)

`last_notified_at` est posé **à la création** de la recherche d'un compte
(`SavedSearchController::store`, `SearchService::saveSearch()`) et **à la confirmation** de la
demande d'un visiteur (lien ou code) — la date à laquelle l'alerte existe pour son destinataire. Le
premier envoi ne porte que les biens publiés depuis (la fenêtre garde sa marge d'indexation) ;
s'il n'y en a aucun, rien ne part. Les biens qui correspondaient déjà se voient par la liste de
recherche, pas par l'alerte.

- Une alerte `weekly` parle pour la première fois sept jours après sa création.
- Les lignes existantes à `last_notified_at` nul reçoivent leur `created_at` (migration
  `borne_les_alertes_jamais_envoyees`, sans retour) : sans elle, la décision ne vaudrait que pour
  les recherches neuves.
- `results_count` (TCK-2470) ne reprend plus le total d'un premier envoi : la recherche est comptée
  par le moteur sans document, comme les autres.

### C. La borne par contact évince la plus ancienne demande muette au lieu de refuser (amende §4 et décision 17)

Avec des adresses IP tournantes, un tiers remplissait les 5 demandes ouvertes d'un contact pendant
48 h, et le titulaire ne pouvait plus s'abonner — sans le savoir, la borne se taisant.

- La borne de `max_open_per_contact` (5) ne retient plus que les demandes **confirmées** : à 5
  confirmées, une demande neuve se tait (inchangé).
- À 5 demandes **non confirmées**, la nouvelle demande **évince** la plus ancienne demande non
  confirmée **dont aucun message de confirmation n'est parti depuis 24 h** (`confirmation_sent_at`
  nul ou plus ancien), avec sa recherche — puis elle est créée. Une demande dont le message vient de
  partir n'est jamais évincée : elle porte le plafond de 2 confirmations par 24 h, qui se compte
  sur les lignes ; l'évincer rendrait ce plafond au tiers, qui ferait partir un e-mail par heure.
  Il y en a au plus deux : il reste toujours une demande évinçable.
- Compter, évincer et créer se font **sous un verrou par boîte** (`Cache::lock`, hors de la
  requête) : deux workers qui traitent deux demandes du même contact ne dépassent pas la borne.
- Le silence est gardé : la requête ne lit toujours rien qui dépende du contact, ni en base ni dans
  le cache — la garde de la fuite temporelle journalise aussi les clés de cache lues et écrites.

**Ce qui reste, et qui est à trancher par le porteur** : deux autres bornes par boîte, inchangées,
protègent la boîte du titulaire contre l'arrosage et laissent encore un tiers le retarder.

- Le limiteur horaire (`RecordPublicSearchAlert::PAR_CONTACT_PAR_HEURE`, 5 par heure) : cinq
  demandes d'un tiers dans l'heure font taire celle du titulaire avant toute éviction.
- Le plafond de 2 messages de confirmation par 24 h : épuisé par un tiers, il laisse la demande du
  titulaire créée mais **sans message** — rien ne le renvoie ensuite ; elle reste muette jusqu'à sa
  purge (48 h) ou son éviction, et le titulaire doit redemander après les 24 h.

L'éviction ferme donc le déni de 48 h par les demandes ouvertes, pas celui de 24 h par le plafond
de confirmations. Relever ou séparer ces bornes est un arbitrage entre l'arrosage d'une boîte et le
délai de son titulaire.

Application : `App\Jobs\SendSavedSearchAlerts`, `App\Jobs\SendFavoriteChangeAlerts`,
`App\Jobs\Concerns\EnvoieCanalParCanal`, `App\Jobs\RecordPublicSearchAlert`,
`PublicSearchAlertController` (confirmation) ; `tests/Feature/Search/AlertSendOnceTest.php`,
`AlertFirstRunTest.php`, `AlertContactQuotaTest.php`, et la garde
`PublicSearchAlertTest::test_la_requete_ne_fait_que_pousser_un_job_chiffre`.

## Conséquences

- Une alerte et la liste ne peuvent plus diverger sur le sens d'un critère : elles partagent
  `buildFilter()`. Une clé ajoutée au front sans être ajoutée à `KEYS` rend 422 à la sauvegarde —
  un rouge visible, au lieu d'une alerte silencieusement plus large.
- Les alertes dépendent de Meilisearch : un index indisponible fait échouer **une** recherche (le
  `catch` de la boucle la journalise par `SafeExceptionContext`, sans contact) et le passage suivant
  la reprend, la borne n'ayant pas avancé.
- Un bien publié dans les dix dernières minutes d'un passage part au passage suivant (24 h plus
  tard pour une alerte quotidienne).
- Un bien republié, ou dont `published_at` est rétrodaté, reste hors de la fenêtre (limite déjà
  écrite par TCK-350).
- Les abonnés sans compte sont une donnée personnelle neuve : leur droit d'effacement est servi par
  la désinscription et la purge ; leur export relève du registre de TCK-601 (hors de ce ticket).

## Application

- Demande d'un visiteur : `App\Jobs\RecordPublicSearchAlert` (décision 13).
- Saisie dans un e-mail : `App\Support\MarkdownText`, `tests/Feature/Search/SaisieDansLesEmailsTest.php`
  (décision 14).
- Moteur : `App\Services\Search\PropertySearchService::alertMatches()`,
  `App\Services\Model\SearchService::getMatchingProperties()`.
- Vocabulaire : `App\Support\SavedSearchCriteria`, `tests/Feature/Search/SavedSearchCriteriaVocabularyTest.php`.
- Envoi : `App\Jobs\SendSavedSearchAlerts`, `App\Notifications\SavedSearchMatchesNotification`,
  `tests/Feature/Search/SavedSearchAlertsTest.php`, `SavedSearchAlertFailureLogTest.php`.
- Abonnés : `App\Models\AlertSubscriber`, `App\Http\Controllers\Api\PublicSearchAlertController`,
  `tests/Feature/Search/PublicSearchAlertTest.php`, `SearchAlertClaimTest.php`.
- Favoris qui préviennent : `App\Jobs\SendFavoriteChangeAlerts`,
  `App\Notifications\FavoriteChangesNotification`, `tests/Feature/Favorites/FavoriteChangeAlertsTest.php`.
- Front : `components/favorites/PublicSearchAlertForm.tsx`, `SaveSearchButton.tsx`,
  `SavedSearchesList.tsx`, `components/search-alerts/SearchAlertLinkAction.tsx`, pages
  `[locale]/(public)/search-alerts/{confirm,unsubscribe}`.

## Amendement du 2026-12-23 — un bien approuvé est daté de sa mise en ligne

*Validé par la session, sur la délégation du porteur du même jour (piste P279.05).*

La fenêtre d'une alerte se lit sur `published_at`, posée à l'envoi en file de modération : un bien approuvé après le dernier
envoi n'était jamais annoncé. **À sa première mise en ligne, l'approbation écrit `published_at`.** Un bien qui a déjà quitté
le public (`left_public_at`) garde sa date : une retouche réapprouvée ne le rajeunit pas et ne le remet pas en alerte.
