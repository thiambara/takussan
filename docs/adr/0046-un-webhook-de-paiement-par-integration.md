# ADR-0046 — Un webhook de paiement arrive par l'URL secrète de SON intégration, et ne rapproche que dans son agence

- **Statut** : Accepté, **§6 et Conséquences amendés le 2026-11-16** (cf. § *Amendement du 2026-11-16 (TCK-606)*)
- **Date** : 2026-10-08
- **Tickets** : [TCK-293](../backlog/tickets/done/TCK-293-webhook-paiement-scope-agence.md) ; lu par
  [TCK-602](../backlog/tickets/done/TCK-602-paiement-sans-compte-journal-webhooks.md)

## Contexte

`POST webhooks/payments/{provider}` ne dit rien de l'agence. Pour vérifier la signature, il faut
le secret d'une intégration, donc une agence ; pour connaître l'agence, il faut avoir lu la charge
utile, donc l'avoir crue avant de l'avoir vérifiée. `PaymentGatewayService::handleWebhook` sortait
de la boucle en prenant **la première intégration active du fournisseur**, toutes agences
confondues (ardoise D-50).

Re-mesuré le 2026-10-08 sur `dev` (2a755b71), deux agences ayant chacune leur intégration Wave et
leur secret : un webhook visant le paiement de A, signé avec le secret de **B**, rend **200** et
passe le paiement de A à `paid` ; signé avec le secret **légitime de A**, il rend **401**. Le
défaut est inversé dans les deux sens : une agence, qui connaît forcément son propre secret, solde
les encaissements de toutes les autres. C'est une violation du principe non négociable n° 2
(l'agence est la frontière d'isolation).

Deux autres chemins portaient le même défaut, relevés le même jour :

- `handleWebhookEvent` (le chemin du paquet Lemon Squeezy) résolvait l'intégration de la même façon ;
- `paymentsForEvent` appariait aussi par `custom_data.payment_id` avec **n'importe quelle classe**
  (`class_exists($type)`) et sans agence.

Le ticket proposait trois sorties : une URL par agence (1), l'essai successif des signatures (2),
une intégration unique et globale (3).

## Décision

**Le porteur a retenu l'option 1 le 2026-10-08, sur recommandation de la session : un webhook de
paiement arrive par l'URL secrète d'UNE intégration. Cette intégration est résolue par le jeton de
l'URL, la signature est vérifiée avec SON secret, et le rapprochement ne voit que les payables de
SON agence.**

1. **Route.** `POST /api/webhooks/payments/{provider}/{jeton}`, nom `payments.webhook`, limitée à
   60 requêtes par minute et par IP (`throttle:60,1`, comme l'ancienne).
2. **Le jeton.** Chaque intégration de paiement (fournisseur de `PaymentProvider` : Wave,
   Orange Money, Lemon Squeezy) en porte un, posé à sa création. 48 caractères alphanumériques tirés
   par `Str::random` (CSPRNG), soit ≈ 285 bits. Il est stocké deux fois :
   - `integrations.webhook_token_hash` — SHA-256 hexadécimal, **unique**, c'est par lui qu'on
     cherche : on hache le jeton reçu, on cherche l'empreinte, puis on la recompare par
     `hash_equals` ;
   - `integrations.webhook_token` — le clair, **chiffré** (cast `encrypted`, clé `APP_KEY`).

   Pourquoi pas le haché seul, comme les liens d'agenda (ADR-0034) : le clair doit être **relu**,
   à chaque paiement Orange Money (`notif_url`, ci-dessous) et chaque fois que l'admin d'agence
   rouvre l'écran pour coller l'URL chez Wave. Un jeton montré une seule fois obligerait à le
   régénérer — donc à reconfigurer le portail — à chaque oubli. La recherche, elle, ne lit jamais le
   clair : un vidage de la base sans `APP_KEY` ne donne aucune URL, et aucun index ne porte une
   valeur que l'on puisse comparer octet par octet.

   Les deux colonnes sont dans `$hidden`, hors de `$fillable` et hors de `$queryFields` : ni
   `fields[integrations]=…`, ni `toArray()`, ni une ressource ne les sortent. `Integration` ne
   porte pas `LogsActivity` ; le geste de régénération journalise l'intégration et le fournisseur,
   jamais le jeton.
3. **Ordre de traitement, et rien n'est muté avant la fin du 3.**
   1. Résoudre l'intégration **par le jeton**, toujours par la même requête, quel que soit le
      fournisseur demandé. Elle doit exister (non supprimée), être **active**, et son fournisseur
      doit être **celui de l'URL**. Sinon : **404**, avec le même corps octet pour octet (code
      `webhook.endpoint_unknown`) que le jeton soit inconnu, d'un autre fournisseur, d'une
      intégration désactivée ou supprimée, ou que le fournisseur n'existe pas.
   2. Vérifier la signature avec **le secret de cette intégration** (pilote : `Wave-Signature`,
      `X-OM-Signature`, `X-Signature`). Fausse : **401**, rien n'est muté.
   3. Rapprocher **dans le périmètre de cette intégration** (point 5).
4. **Orange Money.** `notif_url` est envoyé à chaque paiement et construit avec le jeton de
   l'intégration qui initie (`Integration::webhookUrl()`, sur `APP_URL`). L'agence n'a rien à
   configurer. Le pilote n'accepte plus de `notif_url` fourni par l'appelant.
5. **Le périmètre du rapprochement** est porté par l'événement : le service attache à chaque
   `PaymentEvent` une `WebhookAuthority` — l'intégration qui a validé la signature et son agence.
   `paymentsForEvent` l'applique **aux trois chemins d'appariement** (`transaction_id`, historique
   des checkouts, `custom_data` de Lemon Squeezy, ce dernier restreint aux trois classes payables) :
   - **intégration d'agence A** : seuls les payables dont l'agence est A (acompte → réservation,
     échéance → bail, facture → `agency_id`) ;
   - **et, pour tous** : si le checkout de cette transaction a enregistré l'intégration qui l'a
     initié (`metadata.gateway.integration_id`, et la même clé dans l'entrée de
     `gateway.transactions` — écrites par `recordInitiation` depuis ce ticket), son **propriétaire**
     (l'agence de cette intégration, ou la plateforme) doit être celui de l'intégration qui valide.
     Un paiement de A encaissé par l'intégration de la plateforme ne peut pas être soldé avec le
     secret de A, et inversement ;
   - **un événement sans autorité ne rapproche rien.** C'est le défaut sûr : tout appelant futur
     (le rejeu de TCK-602, par exemple) doit dire qui a validé.

   Un événement validé dont la transaction vise un payable hors périmètre est traité comme un
   événement sans payable : **200** (le fournisseur ne doit pas rejouer à l'infini), rien n'est
   muté, et la trace `payment_webhook_unmatched` de TCK-593 porte en plus `integration_id` et
   `agency_id` (identifiants seulement).
6. **Intégrations de la plateforme** (`agency_id` nul). Elles reçoivent leur jeton comme les
   autres. Ce qui « leur revient » : les payables dont le checkout a été initié par une intégration
   de la plateforme — `initiate` y retombe quand l'agence n'a pas la sienne
   (`resolveIntegration`). Un payable **sans** intégration initiatrice enregistrée reste
   atteignable par la plateforme et par l'agence qui le possède. Ce ne sont **pas** seulement des
   lignes antérieures à ce ticket : tout payable **jamais initié en ligne** (échéance réglée en
   espèces, facture neuve) n'en porte aucune, aujourd'hui comme demain.

   **Limite connue, non fermée ici — fermée par TCK-606, voir l'amendement du 2026-11-16**
   (vérification adverse de TCK-293, M-1) : le chemin du paquet
   Lemon Squeezy, qui porte l'autorité de la plateforme, peut encore apparier par `custom_data` un
   payable d'agence jamais initié, et le solder **sans contrôle de montant**. Le montant rapporté
   est en USD, le payable en XOF, et le contrôle de couverture est sauté quand les devises
   diffèrent. Il faut qu'une commande du magasin de la plateforme porte un `custom_data` désignant
   ce payable. Le comportement est antérieur au ticket (`class_exists` acceptait plus large), mais
   il n'est **pas** borné par cette décision. Le correctif est renvoyé à un ticket de suite :
   - n'apparier par `custom_data` qu'un payable dont le checkout du même fournisseur a été initié
     par une intégration du propriétaire de l'autorité ;
   - comparer le montant rapporté au montant figé à l'initiation.

   **Le chemin du paquet Lemon Squeezy** (`webhooks/lemon-squeezy`) est validé par le secret de
   signature de la **configuration** (`config('lemon-squeezy.signing_secret')`), qui appartient à la
   plateforme : il porte donc l'autorité de la plateforme (`WebhookAuthority::platform`), avec
   l'intégration Lemon Squeezy de la plateforme si elle existe. Le webhook d'un magasin Lemon
   Squeezy **d'agence** passe par l'URL à jeton de son intégration, signé par son `signing_secret`
   — mais n'y solde encore rien (voir Conséquences).
7. **Régénération.** `POST /api/integrations/{integration}/webhook-endpoint` tire un nouveau jeton
   et **invalide l'ancien dans la même écriture** ; `GET` sur le même chemin rend l'URL. Mêmes
   personnes que pour modifier l'intégration (super-admin, admin de l'agence de l'intégration),
   même exigence de second facteur que les autres gestes de la famille « intégrations »
   (`ProtectedActions::AGENCY_TWO_FACTOR`, ADR-0033). Un changement de **fournisseur** ou
   d'**agence** d'une intégration, par quelque chemin que ce soit, régénère aussi le jeton
   (observateur du modèle).
8. **L'ancienne route** `POST /api/webhooks/payments/{provider}` rend **410** (`webhook.endpoint_gone`)
   sans rien lire ni muter. Elle n'a **pas** de repli « première intégration active » : ce repli
   est le défaut lui-même. Aucun tableau de bord marchand réel ne pointe dessus — l'API n'a jamais
   servi en production (D-04) ; ce qui pointe sur la préproduction est à relever par le porteur
   (TCK-293, « Au porteur »).

## Options écartées

- **(2) Essai successif des signatures.** Aucune reconfiguration externe, mais O(n) HMAC par
  webhook, et une sémantique qu'il aurait fallu inventer quand deux intégrations partagent un
  secret (ou quand une agence recopie celui d'une autre) : la première qui valide gagnerait, et le
  rapprochement suivrait. La sécurité dépendrait d'une propriété — l'unicité des secrets — que rien
  ne garantit, puisque c'est l'agence qui les saisit.
- **(3) Une intégration unique et globale par fournisseur.** La plus simple, mais un retrait de
  capacité : chaque agence encaisse aujourd'hui sur son propre compte marchand, et ce serait le
  modèle d'affaires qui changerait, pas le code.
- **Jeton haché seul, montré une fois (comme ADR-0034).** Incompatible avec `notif_url`, que le
  serveur doit recomposer à chaque paiement, et avec l'écran Wave, qui doit pouvoir réafficher
  l'URL. Voir Décision §2.
- **Jeton en clair indexé.** Un vidage de la base donnerait toutes les URL, et la recherche
  comparerait le secret lui-même. L'empreinte coûte une colonne.
- **Jeton dans `credentials`.** Le formulaire d'agence **remplace** `credentials` en entier à
  chaque enregistrement (`IntegrationController::update`, `fill($data)`) : le jeton disparaîtrait
  au premier changement de clé API.
- **404 différenciés** (jeton inconnu / intégration inactive / mauvais fournisseur). Ils
  renseigneraient qui énumère des jetons ; un seul corps, un seul code.

## Conséquences

- **Coût opérationnel, accepté par le porteur** : chaque agence qui encaisse par **Wave** doit
  coller l'URL de son intégration dans son portail Wave Business, et le refaire à chaque
  régénération ; l'onboarding d'une agence Wave gagne cette étape manuelle. Orange Money n'en
  demande aucune. ~~**Lemon Squeezy d'agence n'est pas invité à déclarer son URL**~~ (caduc depuis
  TCK-606, voir l'amendement du 2026-11-16) : son pilote ne
  relie la commande ni au checkout initié ni à `custom_data` (vérification adverse de TCK-293,
  m-1), l'URL ne solderait donc rien. L'écran le dit au lieu d'afficher l'adresse, jusqu'au ticket
  de suite de M-1.
- **Une régénération coupe les notifications des checkouts Orange Money déjà ouverts** : leur
  `notif_url` porte l'ancien jeton, qui rend désormais 404. Ils se rattrapent par la vérification
  forcée (`GET …/verify`), comme tout webhook perdu. L'écran le dit avant de régénérer.
- L'URL est un secret de **second rang** : elle ne suffit pas, il faut aussi la signature. Mais
  elle vit hors de notre contrôle (portail du fournisseur, journaux d'accès du proxy en amont de
  Laravel) : c'est pourquoi elle se régénère d'un geste. Laravel ne journalise aucune URL de
  requête (relevé : ni `fullUrl()` ni contexte d'URL dans `bootstrap/app.php`, aucun traceur
  d'erreurs installé).
- `PaymentDriverContract` ne change pas : chaque pilote vérifie toujours sa signature dans
  `handleWebhook()`, avec les identifiants de l'intégration qu'on lui donne. Ce qui change, c'est
  QUELLE intégration on lui donne.
- **TCK-602** lit l'intégration qui a validé dans `PaymentEvent::$authority->integration` (et son
  agence dans `->agencyId`) pour rattacher son journal, et doit en fournir une pour tout rejeu.
- Lacune assumée, hors de ce ticket : Wave signe un horodatage (`t=`), que le pilote ne compare à
  aucune fenêtre. Un webhook capturé se rejoue donc tant que son secret vit ; l'idempotence de
  `gateway_events` (fournisseur, transaction, type) en neutralise l'effet sur les montants.

## Amendement du 2026-11-16 (TCK-606)

La « Limite connue » du §6 devient la règle, et Lemon Squeezy d'agence solde ses commandes.

1. **Le chemin `custom_data` n'apparie qu'un payable initié.** Une commande qui désigne un payable
   par `custom_data` ne le rapproche que si son checkout **courant** a été ouvert chez **le même
   fournisseur** (`metadata.gateway.provider`), par une intégration **notée**
   (`metadata.gateway.integration_id`, ou l'entrée de `gateway.transactions` de ce checkout) dont le
   propriétaire est celui de l'autorité : une agence pour l'URL à jeton d'une intégration d'agence,
   la plateforme pour le chemin du paquet. Un payable **jamais initié** (échéance réglée en espèces,
   facture neuve) n'est **jamais** soldé par ce chemin, sous aucune autorité — la tolérance
   « aucune intégration notée ⇒ borné par l'agence seule » ne vaut plus que pour les chemins
   `transaction_id` et historique, où l'identifiant du fournisseur désigne déjà le checkout.
2. **Le montant se contrôle toujours sur ce chemin.** Le montant rapporté est comparé au montant
   figé à l'initiation **de ce checkout** (`gateway.transactions[]`), dans **la devise du checkout**
   (notée à l'initiation, à défaut celle du payable). Une devise rapportée différente rend **422**
   (`payment.currency_mismatch`), un montant absent ou inférieur **422** (`payment.amount_short`) —
   jamais un saut. Les chemins `transaction_id` et historique gardent la règle antérieure (Wave et
   Orange Money rapportent en XOF, à l'unité).
3. **Le pilote Lemon Squeezy porte `custom_data` dans l'événement** reçu sur l'URL à jeton, sous la
   même forme que le chemin du paquet. Le checkout note l'UUID du *checkout*, le webhook porte l'id
   de *commande* : c'est donc `custom_data`, sous la garde du point 1, qui relie la commande au
   payable. L'écran de l'URL de notification invite de nouveau l'agence Lemon Squeezy à la déclarer.
4. **Débit des webhooks par intégration.** `payment-webhook` compte par **empreinte du jeton**
   (`sha256`) — deux intégrations derrière une même IP n'épuisent plus le seau l'une de l'autre —,
   avec une borne par IP plus large qui freine l'essai de jetons ; `payment-webhook-gone` (410) a
   son seau. Aucun jeton n'apparaît en clair dans une clé de cache.

## Amendement du 2027-01-02 (TCK-4102)

Le point 3.2 vérifiait une signature Wave que Wave n'émet pas. Selon [docs.wave.com/webhook](https://docs.wave.com/webhook),
`Wave-Signature: t=<unix>,v1=<hex>[,v1=<hex>…]` porte `hmac_sha256(secret, horodatage suivi du corps brut)`, **sans
séparateur** ; le pilote intercalait un point, et aurait donc refusé chaque notification réelle. Il y a un `v1` par secret
vivant : pendant une rotation, **un seul** `v1` valide suffit. L'ancienne forme n'est pas gardée en repli. Aucune
notification réelle n'a encore été reçue : le contrôle est dans `docs/deploiement/actions/2026-11-19-webhooks-de-paiement-des-agences.md`.

## Application

- Route : `routes/api/payments.php` ; contrôleur `Api\Webhooks\PaymentWebhookController`
  (`__invoke`, `gone`).
- Modèle : `Integration::hashWebhookToken()`, `::rotateWebhookToken()`, `::webhookUrl()`,
  `::isPaymentIntegration()`, et l'observateur de `booted()` ; migration
  `2026_10_08_120000_add_webhook_token_to_integrations_table` (jetons posés aux intégrations de
  paiement existantes).
- Service : `PaymentGatewayService::resolveWebhookIntegration()`, `::handleWebhook(Integration, …)`,
  `::paymentsForEvent()` ; DTO `Dto\WebhookAuthority`, `PaymentEvent::$authority`.
- Pilote : `OrangeMoneyDriver::initiate()` (`notif_url`).
- Gestes : `IntegrationController::webhookEndpoint()` / `::rotateWebhookEndpoint()`, rangés dans
  `ProtectedActions::AGENCY_TWO_FACTOR` ; écran `IntegrationWebhookEndpoint` (front).
- Garde : `tests/Feature/Api/PaymentWebhookMultiTenantTest.php` (la sonde suspendue depuis août est
  retirée, les cas sont rallumés) et `PaymentWebhookEndpointTest.php`, chaque contrainte prouvée
  par ablation (TCK-293, Notes d'implémentation).
