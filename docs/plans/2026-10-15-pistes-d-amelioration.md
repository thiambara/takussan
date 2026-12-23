# Pistes d'amélioration et corrections — exploration du 2026-10-15

Relevé en lecture seule, un angle à la fois, par des agents d'exploration lancés depuis la
session de TCK-651 (branche `feat/reglages-metier-au-catalogue`). **Rien ici n'est un ticket** :
chaque piste qui mérite d'être faite passe par `/write-spec`, et toute décision structurelle par un
ADR.

Chaque constat cite `fichier:ligne` et dit comment il a été établi (lu, mesuré, déduit). *Une piste
déduite d'un nom ou d'un docblock n'est pas un constat* : elle est marquée **à vérifier**.

Gravité : 🔴 défaut avéré (comportement faux aujourd'hui) · 🟠 risque ou dette qui coûte · 🟢
amélioration.

**Depuis [ADR-0066](../adr/0066-trois-agents-sur-les-pistes-d-amelioration.md), trois agents
planifiés traitent ce fichier.** L'explorateur relève les angles « à faire ». Le mesureur
re-mesure, puis classe. L'implémenteur corrige ce qui est classé autonome ou validé. Chaque entrée
porte une `Réf` stable et un `Statut`. Le format, le vocabulaire et les critères de classement
sont dans l'ADR, et `node scripts/check-pistes.mjs` les tient. **Pour accorder une piste**, passez
sa ligne `Statut` à `validé` sur `pre-dev`. Les comptes courants se prennent par
`node scripts/check-pistes.mjs --report` : ceux du résumé ci-dessous sont ceux de la clôture.

## Résumé de la clôture (2026-10-15, 03 h 04)

**16 angles explorés** sur les 53 listés, de 00 h à 3 h, chacun par un agent en lecture seule. Chaque 🔴 a été relu
par la session dans le code avant d'être écrit. Aucun angle n'était en cours à la clôture : les angles 17 à 53
restent « à faire ».

| Gravité | Entrées |
|---|---|
| 🔴 défaut avéré | 48 |
| 🟠 risque ou dette | 92 |
| 🟢 amélioration | 23 |

Les entrées sont des sections `###`. Une section « Petites améliorations » regroupe plusieurs constats. Les trois 🔴
de l'angle 12 sont des **gardes absentes** (une régression passerait la CI au vert), pas des défauts de production.

### Les cinq à traiter d'abord

1. **L'argent des baux est faux à plusieurs endroits** (angles 4 et 13) :
   - « Enregistrer un paiement » crée une nouvelle échéance en attente au lieu de régler celle qui est due, et la voie
     gardée `mark-paid` n'a aucun appelant ;
   - « Générer l'échéancier » appelle une route absente (404) ;
   - un échéancier trimestriel ou annuel facture un seul mois de loyer ;
   - la révision de loyer n'atteint pas les échéances.

   Ce sont les montants que voient le bailleur et le locataire.
2. **Des écritures autorisées à qui ne devrait pas** (angles 3 et 13) :
   - `POST /api/payments`, sans appelant, laisse un locataire ou un client enregistrer son propre paiement comme réglé ;
   - `PUT /users/{user}/role` n'a aucune des gardes du parcours normal ;
   - `include=…Profiles` laisse sortir les profils d'autres agences.

   Retirer la route morte suffit pour le premier.
3. **Le locataire n'est jamais rattaché à un compte** (angle 15). Sur un bail créé depuis l'écran, la signature
   électronique (ADR-0042), l'espace résident et la check-list d'entrée sont donc inatteignables. La fiche reliée à un
   compte, celle d'une candidature, reste invisible à l'agence du bien.
4. **Le contrat front ↔ API est rompu en cinq endroits, sans aucune garde** (angles 6, 11 et 13). Les appels suivants
   visent des routes qui n'existent pas :
   - `PATCH /api/users/me` : la langue n'est jamais enregistrée, et toutes les notifications partent en français ;
   - `generate-schedule` ;
   - les pièces jointes de la messagerie ;
   - les documents de la fiche client.

   Une seule garde qui confronte les chemins littéraux du front à `route:list` (angle 45) attrape toute la famille.
5. **Ce qu'on ne verrait pas en production, à régler avant la phase F** (angles 11 et 14) :
   - l'alerte « file à l'arrêt » part sur la file arrêtée ;
   - un planificateur mort ne fait rien rougir, et `/api/health` répond 200 sur un statut inconnu ;
   - les SMS reportés la nuit gardent en clair, dans `jobs`, des liens porteurs de paiement et d'invitation.

**Concerne directement la branche de TCK-651** : les réglages d'agence vivent dans trois magasins, dont deux sans
voie d'écriture (angle 13, puis 47).

## Angles

| # | Angle | État |
|---|-------|------|
| 1 | Recherche d'un bien (public et `/app`) : pertinence, filtres, performances, UX | fait |
| 2 | Performances des requêtes : N+1, index manquants (FK non indexées sous PostgreSQL), pagination | fait |
| 3 | Isolation d'agence et autorisation : routes, policies, fuites entre agences | fait |
| 4 | Argent : montants, devises, arrondis, pénalités, factures, idempotence des paiements | fait |
| 5 | Jobs planifiés et files : idempotence, reprise, `withoutOverlapping`, échecs muets | fait |
| 6 | Texte affiché par l'API (principe n° 5) et trous d'i18n fr/en/wo | fait |
| 7 | Accessibilité du front : formulaires, focus, contrastes, lecteurs d'écran | fait |
| 8 | Parcours mobile : formulaires longs, tableaux, défilement, cibles tactiles | fait |
| 9 | Pages publiques : SEO, métadonnées, temps de chargement, images | fait |
| 10 | Médias : tailles, conversions, disques privés/publics, nettoyage | fait |
| 11 | Notifications (e-mail, SMS, WhatsApp, in-app) : doublons, préférences, échecs | fait |
| 12 | Tests : zones non couvertes, tests qui seraient verts sans le code qu'ils gardent | fait |
| 13 | Code mort et doublons : services, composants, routes, clés i18n | fait |
| 14 | Observabilité : erreurs avalées, journaux, alertes, ce qu'on ne verrait pas en production | fait |
| 15 | Parcours d'une agence neuve : inscription, mise en service, premier bien, premier bail | fait |
| 16 | Listes internes sur un modèle `Searchable` avec `defaultSort` en dur (documents, propriétaires, biens enfants) | fait |
| 17 | Qualité des adresses : référentiel ou texte libre, dans le formulaire de création de bien | fait |
| 18 | Statistiques Boost (clics, impressions) face aux robots, aux rendus serveur et aux revalidations | fait |
| 19 | Rétention des tables qui grossissent : `activity_log`, `app_notifications`, `scheduled_task_runs` | fait |
| 20 | Nombre réel de requêtes SQL par écran (`DB::listen`), machine au repos | fait |
| 21 | Données personnelles d'un `User` sorties par `include=` (`Lease.landlord`, `Booking.customer`, `Payout.landlord`) : qui voit quel téléphone et quel e-mail | fait |
| 22 | Les 28 FormRequests hors `BaseFormRequest`, et les règles d'autorisation restées dans des services | fait |
| 23 | Lectures de données personnelles sans step-up, face à `REFUSED_READS` (ADR-0055 §3) | fait |
| 24 | Crédits et Boost : idempotence et unité des achats Lemon Squeezy (`CreditLedger`, `BoostPurchaseService`) | fait |
| 25 | Rapprochement bancaire quand une pénalité est incluse dans l'encaissement | fait |
| 26 | PDF (quittances, contrats, factures) : loyer non mensuel, TVA arrondie, devise | fait |
| 27 | Routeur SMS (`SmsRouterDriver::walkChain`) : SMS envoyé et facturé deux fois sur un timeout suivi d'un repli | fait |
| 28 | Cache des pages publiques par langue : les `*_label` localisés entrent-ils dans la clé de cache ? | fait |
| 29 | Langue des destinataires sans compte (invitations, contacts) : `metadata.locale` jamais transmis ? | fait |
| 30 | Équipements stockés en français en base (`TagCatalog`) : traduction à l'affichage | fait |
| 31 | Passage axe ou Lighthouse au navigateur (CDP) sur les cinq parcours, pour trancher les « à vérifier » d'accessibilité | fait |
| 32 | Taille des envois côté API et proxy (`upload_max_filesize`, `post_max_size`, proxy Dokploy) face à un lot de 20 photos | fait (couvert par l'angle 10) |
| 33 | Poids JS par route publique sur un réseau 3G simulé (fiche bien, recherche) | fait |
| 34 | Plan de bascule de la phase F côté SEO : Search Console, redirections, ancien index | fait |
| 35 | Contenu des pages de facettes : texte propre par ville ou quartier, maillage interne | fait |
| 36 | Webhooks de statut SMS et WhatsApp : jeton dans l'URL, signature, rejeu ; puller DLR Mtarget | fait |
| 37 | `TRUSTED_PROXIES` derrière Traefik : les limiteurs par IP (`auth-phone-send`…) voient-ils le vrai client ? | fait |
| 38 | Messagerie : `message_received`, `ConversationInviteNotification`, isolation des conversations | fait |
| 39 | Webhook de paiement `refund` ou `failed` rejoué sur un paiement déjà soldé : effets, fenêtre de temps de la signature | fait |
| 40 | Ablation réelle, par la session, des trois 🔴 de l'angle 12 (isolation de l'initiation, obligations RGPD, signature OM) | fait (couvert par l'angle 12) |
| 41 | Chemins nominaux du BFF : cookie → Bearer, en-têtes relayés (`content-disposition` des exports RGPD) | fait |
| 42 | Sauvegardes PostgreSQL : existence, rétention, restauration à blanc mesurée | fait |
| 43 | File `database` sous charge : `retry_after`, verrous, `jobs` qui grossit | fait |
| 44 | Front en conteneur : healthcheck de `takussan-web-preview`, journaux Next | fait |
| 45 | Contrat front ↔ API : chemins, clés de réponse, champs écartés par `validated()` — une garde qui confronte les littéraux du front à `route:list` | fait |
| 46 | Voies d'écriture en double sur l'argent : `POST /api/payments` contre les routes imbriquées et `recordPayment` | fait |
| 47 | Réglages d'agence : table `settings` (portée agence), colonne `agencies.settings`, colonnes dédiées — un seul lecteur | fait |
| 48 | Parcours du locataire : de la candidature à la quittance, rattachement fiche ↔ compte, plusieurs agences | fait |
| 49 | Passage d'une agence `individual` à `standard` : capacités débloquées, données reprises | fait |
| 50 | Ce que voit le bailleur invité quand le titulaire du bien est l'agent : biens, baux, relevés | fait |
| 51 | Recherche de contacts de la messagerie (`MessagingContactController.php:94`, `User::search`) | fait |
| 52 | `index-settings` Meilisearch réellement appliqués en préproduction (`scout:sync-index-settings` joué partout ?) | fait |
| 53 | Index Meilisearch `testing_*` et `smoke_*` laissés sur l'instance docker locale | fait |
| 54 | FormRequests dont une règle `nullable` vise une colonne `NOT NULL` : 500 au lieu de 422 (confronter les règles à `information_schema.columns`) | fait |
| 55 | Places réservées et emplacements entre la page 1 et la page 2 de la recherche (`PropertySearchService::placements`, décalage `count($reserved)`) : biens sautés ou répétés, `total` | fait |
| 56 | Lecteurs d'`activity_log` depuis activitylog v5 : qui lit encore `properties` pour `old`/`attributes` au lieu d'`attribute_changes` (export, alertes, flux, `PropertyRedactor`) | fait |
| 57 | Téléphones et e-mails hors de `users` (`notification_delivery_attempts.to`, journaux, métadonnées, messages) face à `AccountDeletionService::anonymize` | fait |
| 58 | Ressources qui lisent `$this->x` quand `x` est à la fois une colonne et une relation (`Customer.notes`…) : relation chargée en repli sous sparse fieldset | fait |
| 59 | Requêtes SQL par page des listes passées par `filter[search]` (Scout puis Eloquent) et de la recherche publique, index peuplé | fait |
| 60 | `$requestLoadable` confronté aux clés émises par chaque ressource : relations chargées sans être rendues, et contrôleurs `show` qui ignorent `include=`/`fields` | fait |
| 61 | Modèles rendus bruts par un contrôleur (`->items()`, `relationsToArray()`, paginateur brut) : colonnes qui sortent sans projection, au-delà de `User` | fait |
| 62 | Règles `exists:` des FormRequests reçues par une route ouverte à tout compte connecté (`exists:users,id`, `exists:properties,id`…) : oracles d'existence par identifiant séquentiel, au-delà des routes en lot de P22.02 | fait |
| 63 | URL signées rangées en base ou dans un `metadata` (`app_notifications.data`, `LeaseDepositRefundNotification`, `DepositRefundService`, `MaintenanceRequestService::addPhotos`) : durée, lecteurs, liens morts à la relecture | fait |
| 64 | Pièces KYC des profils (`Document` d'`OwnerProfile`, `AgentProfile`, `ServiceProviderProfile`) à l'effacement du compte, à la fin du profil et au re-téléversement : fichier, versions et lignes réellement supprimés ? | fait |
| 65 | Durée cumulée des appels sortants synchrones dans une requête HTTP (OTP SMS, step-up, initiation de paiement) face au délai de PHP, du serveur web et de Traefik | fait |
| 66 | Valeurs d'enum métier ajoutées ou désactivées par le super-admin (`BusinessEnumService`, `settings` `enum.*.values`) : lues par aucune validation ni aucun écran hors de la console ? | fait |
| 67 | Critères nommés des recherches sauvegardées et des liens partagés (`tags=Piscine`, `location=<quartier>`) après un renommage, une fusion ou un rejet au référentiel (`TagModeration`, `GeoNeighborhoodModeration`) : alertes muettes, filtres vides | fait |
| 68 | Passage axe au navigateur des écrans connectés (`/app`, console super-admin) derrière un faux API : barre latérale, tableaux, dialogues et feuilles de `@base-ui/react` | fait |
| 69 | Fiche bien, recherche et accueil servis par `next start` avec l'API de dev, sous 3G simulé par CDP : LCP, TBT, octets du document RSC et ordre des préchargements | fait |
| 70 | Poids JS initial des écrans de `/app` (`(dashboard)`, 500 à 610 Kio gzip au build du 2026-10-17) : ce que la coque et la barre latérale chargent pour chaque écran | fait |
| 71 | Variables d'environnement des services de production du plan F3 (`takussan-web-prod`, `takussan-api-prod`) face au relevé de la préproduction dans `docs/infra/hebergement.md` : clés absentes, valeurs reprises de D1 | fait |
| 72 | Ce qu'un accusé `failed` reçu après coup (SMS ou WhatsApp) déclenche : repli sur un autre canal, renvoi, trace pour l'expéditeur — face aux envois critiques (OTP, code de signature de bail) | fait |
| 73 | URL signées absolues (`hasValidSignature`, `temporarySignedRoute`, `media.private.show`) derrière Traefik : schéma et hôte vus par l'API face à `APP_URL`, signature refusée en préproduction ? | fait |
| 74 | Ce que joint sans authentification un service voisin de `dokploy-network` (Dokploy, Compose `donnees`, autres projets) : API sur 8080, Redis, Meilisearch (clé maîtresse ?), PostgreSQL, front Next — et l'alias `api` partagé entre projets | fait |
| 75 | Classes `Notification` historiques de `AppDatabaseChannel::TYPES`, hors `NotificationCode` : sans `code` ni `target` dans la cloche, préférences lues à la main dans `via()`, couvertes par un test ? | fait |
| 76 | Effets aval d'un paiement soldé puis passé à `refunded` : quittance déjà envoyée, ligne prise par un reversement de la plateforme (`platform_payout_id`) ou du propriétaire (`PayoutCalculator`), commission, exports et totaux de l'historique | fait |
| 77 | Fichiers du disque `local` dans le volume `storage` des conteneurs (archives d'export RGPD, exports de rapports) : écrits par `worker`, servis par `api`, purge réelle, taille, et ce qui reste après `PurgeExpiredDataExports` | fait |
| 78 | Pic mémoire des jobs qui accumulent tout en tableau avant d'écrire (export RGPD `DataExportBuilder`, exports de rapports `GenerateReportExport`, relevés OFX) face à `memory_limit = 256M` et aux `mem_limit` des workers | fait |
| 79 | Appels du serveur Next vers l'API sans délai (`apiFetch`, `apiRequest`, relais BFF : aucun `AbortSignal.timeout`) : rendu d'une page publique ou d'une action quand l'API répond lentement, face au `requestTimeout` de Node (300 s) et aux délais de Traefik | fait |
| 80 | Champs envoyés par les formulaires montés du front et écartés en silence par `validated()` (aucune règle dans le FormRequest), et champs `required` jamais envoyés : reste de l'angle 45, non relevé | fait |
| 81 | État du bail face aux écritures d'argent (création d'échéance, `mark-paid`, lien de paiement, pénalité, restitution) sur un bail `draft`, `pending_signature`, `terminated` ou `renewed` | fait |
| 82 | Routes qui jugent un bailleur ou un membre par `landlord_id === user.id`, `user_id ===` ou `staffAgencyId()` en dur, au lieu de `landlordWrites` / `isStaffAt` / la policy : bailleur suspendu, rôle personnalisé sans la capacité, membre de plusieurs agences | fait |
| 83 | Clés des colonnes JSON hors `agencies.settings` (`agencies.metadata`, `users`, `properties`, `leases`, `customers` : `metadata`, `settings`, `preferences`) : lues sans écrivain, écrites sans lecteur — le relevé de l'angle 47 sur les autres modèles | fait |
| 84 | Valeurs qu'ADR-0044 chiffre (RIB, NINEA, numéro de pièce, revenu) recopiées en clair ailleurs : `wizard_drafts.data` des autres parcours (bailleur, prestataire, hôte), `metadata`, `activity_log.properties`, `app_notifications.data` | fait |
| 85 | Ce que le site public montre d'une agence `individual` : annuaire `/agencies`, fiche `/agencies/{slug}`, carte d'agence de la fiche bien (`PropertyResource.php:441-449`) — nom « Espace de {prénom} », slug, badge vérifié | fait |
| 86 | Collaborateurs `co_owner` et `viewer` d'un bien (`property_collaborators`, laissés hors du périmètre par ADR-0031 § 2) : ce qu'ils lisent et écrivent réellement — bien, lots, baux, loyers, relevé, reversement | fait |
| 87 | Tris alphabétiques sur colonnes texte sous la collation `C` (`sort=first_name`, `name`, `title` des listes de l'API et de la console) : minuscules et initiales accentuées rejetées après « Z » | fait |
| 88 | Comptes `blocked` (`UserStatus::Blocked`), qui n'ouvrent plus de session : ce qu'ils reçoivent encore (notifications, e-mails, SMS) et les sélecteurs qui les proposent encore (participants, agent responsable, collaborateurs, destinataires) | fait |
| 89 | Commandes jouées par `release.sh` et `seed.sh` (`geo:sync-referential`, `tags:sync-catalog`, `alerts:ensure-ops-rules`, `membership:reconcile-system-roles`, `scout:import`) : code de sortie réel sur une erreur, face à ce que le script en conclut | fait |
| 90 | Écritures explicites dans l'index (`->searchable()` / `unsearchable()` de `PropertyTagController`, `BoostLifecycle`, `GeoReindexation`, `SyncAgencyPropertiesSearchIndex`) : appelées dans une transaction qui peut être annulée, face à `SCOUT_AFTER_COMMIT` et `SCOUT_QUEUE` de chaque environnement | fait |
| 91 | FormRequests dont la borne `max:` dépasse la longueur `varchar(N)` de la colonne écrite, ou qui n'en ont pas : 500 (`22001`) au lieu de 422 — le pendant « longueur » de l'angle 54 | fait |
| 92 | Contraintes `UNIQUE` de la base sans règle `unique` ni verrou dans le FormRequest ou le service qui écrit : un doublon rend 500 (`23505`, que `bootstrap/app.php` ne traduit pas) au lieu de 422 ou 409 | fait |
| 93 | Indicateurs calculés des tableaux de bord et rapports (`DashboardAgencyService`, `KpiResolver`, `PortfolioMetrics`, `TeamPerformanceService`, `OwnerStatementService`) dont les tests n'assertent que la structure JSON : valeur toujours nulle ou fausse sur des données réelles ? | fait |
| 94 | Réponses assemblées à la main dans un contrôleur (`TaskController::format`, `Admin\AgencyUpgradeRequestController::show`, `Me\ServiceProviderProfileController::show`, 25 `toISOString()` sous `app/Http/Controllers`) : dates hors ADR-0018 et enums bruts, que `check-resource-date-format.mjs` ne lit pas | fait |
| 95 | Réponse d'une écriture (`store`, `update`, action) face au `show` ou à la liste du même modèle : forme, ressource, types (`commission_share` en chaîne ou en nombre), clés — `PropertyCollaboratorController`, `CustomerController::setPrimaryContact`, `PropertyTagController::sync` | fait |
| 96 | Règles `exists:` sans `whereNull('deleted_at')` sur une table à `SoftDeletes` (`exists:customers,id`, `exists:users,id`, `exists:leases,id`…) suivies d'un `find()` masqué par la portée : 404 ou 500 au lieu de 422, ou clé étrangère écrite vers une ligne supprimée | fait |
| 97 | Liens d'action des courriels (`->action(…)` des `toMail()`, boutons des Mailables) : la route ou la page visée existe-t-elle, un clic depuis un client de courriel porte-t-il l'authentification qu'elle exige, et vise-t-il l'hôte du front ou celui de l'API | fait |
| 98 | Autres écrans d'écriture de la console super-admin (modèles de notification `NotificationTemplateService`, annonces, intégrations, paramètres plateforme) : ce que chaque écran promet de changer est-il lu par le chemin qui envoie, affiche ou décide, hors de la console ? | fait |
| 99 | Critères de ville et de région rangés par nom (`city`, `cities`, `region` des recherches sauvegardées et des alertes sans compte, `seeking_cities` du CRM) face à une ville renommée par le chargeur du référentiel (`GeoReferentialLoader`, TCK-787) : alertes et rapprochements muets ? | fait |
| 98 | Supprimer, versionner ou partager un document que l'on ne fait que lire (`DocumentController::destroy`, `DocumentVersionController`, `DocumentShareLinkController`, `DocumentPolicy::share`) face aux règles écrites des tickets : locataire, bailleur invité, agent d'une autre agence, compte bloqué |
| 100 | Constantes `*_FIELDS` et `fields[…]` écrits du front face aux `$queryFields` du modèle visé : colonne demandée que l'API refuse (400 `http.bad_request`), rattrapée en `null` ou en page d'erreur — `src/lib/queries/*.ts`, `src/app/actions/*` | fait |
| 101 | Passage axe au navigateur des écrans `/app` des autres profils (propriétaire, locataire, prestataire, agent) et des pages de détail `[id]` (bien, bail, client, paiement), derrière le faux API en lecture seule de l'angle 68 | fait |
| 102 | État initial masqué au rendu serveur (`opacity-0`, `invisible`, `useReveal`, `animate-*` dépendant d'un effet) sur les autres listes et rangées publiques (`PropertyRow` de l'accueil, fiches agence et agent, favoris, biens similaires) : contenu présent dans le HTML et invisible jusqu'à l'hydratation, ou sans JS | fait |
| 103 | Appels du navigateur à l'hydratation des pages publiques (`geo/cities`, `geo/regions`, `amenities`, `property-types`, `maintenance/status`, préflights CORS) : lesquels pourraient venir du rendu serveur ou du cache de données, et ce qu'ils coûtent sous 3G | fait |
| 104 | Poids JS initial des écrans de la console `/super-admin` (`SuperAdminShell`, tableaux, dialogues importés statiquement, fichiers `index.ts` de `components/admin/super`) : le relevé de l'angle 70 sur l'autre console | fait |
| 105 | Charge RSC d'un document `/app` servi : dictionnaires imbriqués de `layout.tsx`, `(dashboard)` et `(dashboard)/app` (et `/app/agency`) sérialisés chacun avec l'ensemble cumulé de ses parents, mesurés sur le document compressé | fait |
| 106 | Branches que le code ne prend qu'en `APP_ENV=production` (`RestrictIpMiddleware` à liste vide, `DeletionStepUpService::sendCode`, `AddRobotsTagOutsideProduction` jugé sur `APP_URL`) : chacune éprouvée par un test en `production`, alors que la préproduction tourne en `staging` et ne les prend jamais ? | fait |
| 107 | Champs du profil que l'utilisateur déclare pour être joint (`phone_whatsapp`, `secondary_phone`, `secondary_phone_whatsapp`, `preferred_language`, heures calmes) : lus par les chemins qui envoient (canaux de notification, codes, relances), ou seulement affichés ? | fait |
| 108 | Ce que l'API tire encore de la requête sur le chemin interne du front (relais BFF, `impersonation/proxy`, `apiFetch` serveur) hors des URL rendues : `Location` des redirections que le `fetch` de Node suit seul (`PrivateMediaAccess::redirect`, téléchargements), `$request->secure()`, `getHost()` et `root()` lus par le code | fait |
| 109 | Images des PDF rendus par dompdf, `is_remote_enabled` laissé à faux (`spatie/laravel-pdf`, aucun `config/laravel-pdf.php`) : le logo d'agence passé en URL R2 (`DocumentPdfService::prepareData`, `getFirstMediaUrl('logo')`), les photos et signatures d'état des lieux — rendus, absents en silence, ou lus depuis le disque local | fait |
| 110 | Rapprochement bancaire (`bank_reconciled_at`, `bank_statement_line_id`, `Accounting\ReconciliationManager`) d'une échéance, d'un acompte ou d'une facture passés à `refunded` après rapprochement : la ligne de relevé reste-t-elle rapprochée, et le remboursement sortant a-t-il un pendant | fait |
| 111 | Jobs en file qui posent un statut de suivi (`processing`, `queued`) sur une ligne (`ReportExport`, `DataExport`, `ParseBankStatementJob`, versements) sans `failed()` — 7 jobs sur 43 en ont un : ce que voit l'utilisateur après l'échec définitif ou un arrêt brutal du worker, et ce qui bloque une nouvelle demande | fait |
| 112 | Exports synchrones de `ExportController` (`GET /api/exports/{entity}`, jusqu'à 10 000 lignes, 2 000 en PDF) et de `PrivacyRequestController` : requêtes par ligne des constructeurs d'entité, mémoire et durée dans la requête HTTP — le relevé de l'angle 78 sur les exports qui ne passent pas par un job | fait |
| 113 | Appels du navigateur vers l'API sans délai (`useApiQuery`, `apiRequest` client, mutations TanStack, `fetch` direct des composants) : bouton `isPending` figé et requête jamais abandonnée sur un réseau mobile qui ne coupe pas — le pendant client de l'angle 79 | fait |
| 114 | Champs écartés par `validated()` sur les modules `src/lib/queries/*.ts` de l à z et les server actions `src/app/actions/*.ts` : la moitié de l'angle 80 laissée sans relevé | fait |
| 115 | Statuts d'enum qu'aucun chemin de `app/` n'écrit et que seuls les seeders posent (`LeaseStatus::Expired`, les autres enums de statut de `app/Models/Enums`) : gardes, filtres, tableaux de bord et écrans du front qui attendent un état que la production n'atteindra jamais | fait |
| 116 | Gestes d'agence jugés par le type de profil (`isAgencyAdminAt`, `isAgentAt` : une quarantaine d'appels dans `app/Http` et `app/Services`) au lieu d'une capacité (`canActAt`) : admin à qui un rôle personnalisé retire la capacité, membre à qui il la donne — le relevé de P82.04 et P82.05 sur le reste de l'API | fait |
| 117 | Clés de `metadata` des profils (`owner_profiles`, `agent_profiles`, `service_provider_profiles` : `kind`, `source`, `intervention_zones`, `visit_fee`, `availability`, `has_insurance`, `trades`) écrites par les assistants `Me\*ProfileController` : lues par qui, à l'API et dans les listes du front (`ServiceProvidersList`, `OwnersList`, `MaintenanceAssignmentBlock`) qui y retombent à défaut de colonne | fait |
| 118 | Listes paginées triées sur une colonne non unique sans départage par `id` (`orderBy` écrits à la main des contrôleurs `Admin\*`, `defaultSort('-created_at')` seul, `$requestSortable` sur `status`, `name`, `first_name`) : ligne rendue deux fois ou jamais d'une page à l'autre sous PostgreSQL | fait |
| 119 | Requêtes de base passées à `buildQuery()` ou à `QueryBuilder::for()` avec un `orWhere`/`orWhereHas` non groupé ou un `orderBy` en dur : filtres de la requête qui ne s'appliquent qu'à une branche, `sort=` relégué après le tri fixe — le relevé de P87.04 sur le reste de l'API | fait |
| 118 | Données personnelles gardées dans le stockage du navigateur après déconnexion ou changement de compte (`localStorage`/`sessionStorage` : `takussan.coordonnees` nom et téléphone, cache TanStack « persisté par certains écrans » selon `OwnersList.tsx:83`, `useInitiatePayment`, `attribution.ts`) : ce que lit le compte suivant sur un poste partagé |
| 120 | Listes de personnes servies aux sélecteurs du front (`fetchAgencyAgents`, `role-delegations.ts`, `ContactLeadsInbox`, `AuditTrail`, `ParticipantPicker`) face au prédicat que l'API juge ensuite à l'écriture (`isStaffAt`, `PersonnelDeLAgence::estPersonnel`, `CollaboratorEligibleForProperty`) : candidat proposé puis refusé en 422, candidat légitime absent | fait |
| 121 | Passation de portefeuille (`AgentHandoverService::move`) : chaque catégorie réécrite par `DB::table()->update` ou `update(['user_id'])` sans rejuger la règle de cible du geste unitaire (visites `PersonnelDeLAgence`, référent `crm.assign`, maintenance TCK-592, collaborations), et le compte rendu `moved` / `unassigned` face à l'état écrit | fait |
| 122 | Écritures qui changent un champ de `toSearchableArray()` sans passer par l'observateur Scout (`saveQuietly`, `Model::query()->update`, `DB::table()->update`, relations `address`, `tagsVisibles`, `agency`) sur les sept modèles `Searchable` : document resté périmé dans l'index | fait |
| 123 | Gestes validés en base suivis, hors transaction, d'un appel réseau qui peut lever (Meilisearch, CDN, revalidation du front, envoi synchrone) avant leur ligne `activity()` ou leur notification : réponse 500 pour un geste fait, trace d'audit absente — le relevé de P90.03 hors de la modération | fait |
| 124 | Colonnes `varchar(N)` remplies par une valeur dérivée ou recopiée d'une source plus longue (masques, concaténations, codes et messages d'erreur de fournisseur : `lease_signatures.otp_destination`, `notification_delivery_attempts.failure_reason`, `integration_webhook_logs.error_code`, `property_calendar_feeds.last_error`, `bookings.expiry_reason`) sans `mb_substr` : écriture en 22001 hors de toute requête validée | fait |
| 125 | Téléphones écrits sans `TelephoneSaisi::normaliser` ni `TelephoneJoignable` (garants, agences, onboarding de la console, contacts sur place des biens) : numéro hors E.164 face aux lecteurs qui envoient un SMS, ouvrent un lien WhatsApp ou rapprochent un doublon | fait |
| 126 | Destinataires de notifications et de courriels choisis par un profil sans `->active()` (`MaintenanceParticipants.php:39`, autres `Notification::send` à l'équipe d'une agence) : agent ou admin suspendu ou archivé qui reçoit encore l'activité de l'agence — le relevé de P93.04 sur les autres envois | fait |
| 127 | Indicateurs de `DashboardAgentService`, `DashboardOwnerService` et des adaptateurs `*MeMetrics` de `/dashboard/me` : dénominateur nul rendu 0 au lieu de `null`, statut courant relu pour une période passée, clés que seul `assertJsonStructure` vérifie — le relevé de l'angle 93 sur les autres tableaux de bord | fait |
| 128 | Dates des charges utiles de notification (`toArray()` / `toDatabase()` de `app/Notifications`, `data` rendu par `AppNotificationResource`, diffusions) que l'ADR-0018 laisse hors de son périmètre : forme émise, et lecture par le centre de notifications du front | fait |
| 129 | Suppression douce d'une agence (`DELETE /api/agencies/{agency}`, `AgencyController::destroy`, `$agency->delete()` seul, ouvert à l'admin principal) : profils restés actifs et profil actif encore résolu, biens publiés, baux et échéances, abonnement, invitations ouvertes et tâches planifiées d'une agence supprimée | fait |
| 130 | Fiches supprimées en douceur et encore citées (`CustomerController::destroy`, `GuarantorController::destroy`, `PropertyController::destroy`) : baux, réservations, factures, relances, PDF et exports dont la relation `customer`, `guarantor` ou `property` rend `null` sous la portée `SoftDeletes` — 500, champ vide ou geste refusé ? | fait |
| 131 | Paramètres de requête des liens profonds émis par l'API ou le front (`?conversation=`, `?tab=`, `?id=`, `router.push('…?…')`, `href` des listes et des cloches) : lus par la page visée, et conservés à travers les redirections de connexion, d'onboarding et de changement de profil actif | fait |
| 132 | Liens portés par les SMS et WhatsApp (`payment_url`, `receipt_url`, lien d'invitation, gabarits WhatsApp à bouton) : hôte, durée de validité face au délai d'envoi des heures calmes, et page qu'ouvre un destinataire sans compte — le pendant de l'angle 97 hors du courriel | fait |
| 133 | Estimations et aperçus calculés au front par une constante qui recopie un réglage ou un calcul de l'API (`DEFAULT_*` des dialogues de bail : indemnité de résiliation, préavis de 30 jours, pénalités de retard, révision de loyer, échéancier) : chiffre affiché qui diverge du réglage de la plateforme, de l'agence ou du bail | fait |
| 134 | Tris `orderBy` / `orderByDesc` sur une colonne d'enum rangée en chaîne (`severity`, `priority`, `status`, `level` des annonces, alertes, maintenances, tâches) : ordre alphabétique pris pour un ordre métier dans une liste ou un « premier élément » affiché | fait |
| 135 | Listes écrites à la main, hors `buildQuery` (`LeasePaymentController::index`, `ConversationController::index`, `ReviewController::index`, contrôleurs `Admin\*`) : `sort`, `page` et `per_page` envoyés par le front face à l'ordre et au plafond rendus, et lecteurs qui ne lisent que la première page — le relevé de P100.01 sur les autres listes | fait |
| 136 | Lectures du navigateur au chargement d'un écran `/app` et `/super-admin` (`useApiQuery` en parallèle, clés en double, `enabled` en cascade qui attend une première réponse, données déjà lues par le rendu serveur) : allers-retours avant l'écran utile, chacun précédé d'un préflight puisqu'il porte `Authorization` — le relevé de l'angle 103 sur la console | fait |
| 137 | Écrans qui importent le fichier `index.ts` de `components/forms` pour `FormError` ou `FormGlobalError` seuls (pages `(auth)` `verify-email` et `reset-password`, `DefiSecondFacteur`, `ConnexionParTelephone`, `IntegrationsManager`, `ChampsLieu`) : react-hook-form et react-day-picker chargés pour afficher un message d'erreur — le motif de P104.01 hors de la console | fait |
| 138 | Lectures de l'API dédoublées dans un même rendu serveur : server actions `*Action` (`fetchAgencyAction`, et leurs pareilles) appelées par des pages et des layouts serveur qui relisent une ressource déjà lue hors de `cache()` (`agenceDuRendu`, `getMeAction`), mesurées par requête sur un document servi | fait |
| 139 | Colonnes déclarées par les exporteurs (`ActivityLogExporter::COLUMNS`, constructeurs d'entité d'`ExportController`, exports de rapports, archive RGPD `DataExportBuilder`) qu'aucun chemin n'écrit, ou qui lisent une clé que l'écrivain nomme autrement : colonne toujours vide dans le fichier rendu — le relevé de P108.02 sur les autres exports | fait |
| 140 | PDF figés face aux PDF recomposés à chaque téléchargement (`DocumentPdfService::store`, `signed_contract` de `LeaseSignatureService`, contre `InventoryController::downloadPdf`, `DocumentPdfController::stream*`, quittance publique `PublicPaymentLinkController::receipt`) : ce qu'un document signé ou acquitté imprime après un changement de l'agence, du bien, du locataire, d'un réglage ou d'un gabarit | fait |
| 141 | Encaissements soldés par une intégration de la plateforme (`PlatformPayoutService::isSettledByPlatform`) face au relevé de l'agence : proposés un à un par `ReconciliationMatcher` à un crédit qui ne les porte pas, et virement de clôture `PlatformPayout` qu'aucun candidat (`ALLOWED_PAYMENT_TYPES`, `fetchCandidates`) ne représente | fait |
| 142 | Notifications, Mailables et écouteurs en file (`ShouldQueue`, une quarantaine hors de `CodedNotification` : `TenantWelcomeNotification`, `ResetPasswordNotification`, `ActivityLogExportReadyNotification`, écouteurs `Lease\*` et `Accounting\*`) sans `backoff` ni `failed()` face au `--tries=3` sans délai des workers : ce qu'une panne du fournisseur de quelques secondes fait perdre, et la trace laissée — le relevé de P11.10 hors des notifications codées | fait |
| 143 | PDF à lignes variables rendus par dompdf pendant la requête HTTP (`DocumentPdfService` : relevé de gérance `pdf/statements/owner`, état des lieux `pdf/inventories/report` et ses photos en URI `data:`, factures et devis à nombreuses lignes) : mémoire et durée face à `memory_limit = 256M` et `max_execution_time = 60` — le relevé de P112.01 hors de l'export générique | fait |
| 144 | Écritures du navigateur qu'une réponse perdue invite à rejouer (envoi de message, création de réservation, de demande de maintenance, de facture, initiation de paiement : `POST` sans clé d'idempotence, hors les seuls boosts) : bouton réactivé après une erreur réseau ou un délai, doublon créé côté API — le pendant, hors des achats de crédits, des angles 4 et 24 | fait |
| 145 | Champs écartés par `validated()` sur ce que l'angle 114 n'a pas relevé : `lib/queries` `properties-server.ts`, `visits.ts`, `settings.ts`, `property-calendar.ts` et les modules à une ou deux mutations, les server actions `property.ts` (avis, signalements, contacts d'agent), `invitations.ts`, `account-deletion.ts`, `admin-tags.ts`, `super-admin-cooptation.ts`, `auth.ts`, et les écritures directes des composants | fait |
| 146 | Unions de statut et options de filtre du front (`src/types/*.ts`, `Record<…Status, …>`, `STATUS_VALUES`, `KNOWN_STATUSES`) face aux cas des enums de l'API : valeurs que l'API n'émet jamais (`banned`, agence `pending`), valeurs émises absentes (utilisateur `blocked`) — le relevé de P115.02 sur tous les types | fait |
| 147 | Statuts posés librement par un `Rule::enum` entier dans une requête de mise à jour (`UpdateCustomerRequest` `status` jusqu'à `blocked` et `deleted`, `UpdatePropertyRequest`, `StoreAgencyRequest`, `UpdatePrivacyRequestRequest`) : transitions que le geste dédié refuserait, et état posé à la main que rien d'autre ne lit | fait |
| 148 | Section `/app/agency/*` du front gardée par `isAdmin(user.roles)` (`(dashboard)/app/agency/layout.tsx:28`) et `PAGES_ADMIN` face aux gestes que l'API ouvre par capacité à un agent (`team.invite`, `team.assign_role`, `team.suspend`, `payouts.approve`, `agency.update_kyc`) : membre qui tient la capacité sans écran pour l'exercer, et admin sans elle à qui l'écran s'ouvre sur des 403 | fait |
| 149 | Champs `nullable` d'un `PATCH` partiel dont le `null` qu'envoie le front pour un champ vidé est lu comme « garder » (`!== null ? … : $model->x`, `?? $model->x`, `array_filter` du payload dans les contrôleurs et services de mise à jour) : valeur impossible à effacer, réponse 200 qui rend l'ancienne — le relevé de P117.02 sur le reste de l'API | fait |
| 150 | Paramètres `sort=`, `filter[…]` et `include=` écrits par le front (`src/lib/queries/*.ts`, `src/app/actions/*`, `buildQueryString`) face aux `$requestSortable`, `$requestFilterable` et inclusions du modèle visé : requête refusée en 400 `http.bad_request` et écran en erreur — le pendant de l'angle 100 hors de `fields[]`, né de P118.01 | fait |
| 151 | Valeurs de `filter[…]` passées brutes à une colonne typée (`AllowedFilter::callback` `date_from`/`date_to` comparés tels quels à `created_at`, `AllowedFilter::exact` sur une colonne `bigint`, `date` ou `boolean`, filtres lus à la main par `$request->string('filter.*')`) : 500 en `22P02`/`22007` au lieu d'un 400 ou d'une liste vide, et borne de fin qui exclut le jour choisi — le relevé de P119.02 et P119.03 sur toute l'API | fait |
| 152 | Boutons et dialogues hors de `/app/agency` montrés par un test de rôle (`isAdmin(user.roles)`, `hasAgentRole`, une vingtaine d'appels sous `takussan-web/src` hors de `app/agency`, dont `ContactLeadsInbox.tsx:149`) face à la capacité que l'API juge pour le même geste (`crm.assign`, `maintenance.assign`, `payouts.*`) : geste caché à qui la tient, montré à qui ne l'a pas — le pendant de l'angle 148 hors de la section agence | fait |
| 153 | Retrait d'un membre en `leave_unassigned` (`AgencyMemberRemovalService::remove`, seul ou après une passation partielle) : ce qui reste écrit au nom du retiré (lignes `property_collaborators` marquées, `properties.user_id`, tâches et visites à venir, interventions, référent client, participations aux fils) et ce qui le lit encore — contact public, listes, notifications, droits d'accès — né de P121.04 | fait |
| 154 | Relations lues puis écrites dans la même requête par `relation()->create()` ou `associate()` sans `setRelation()` ni `load()` (`$model->address ? … : $model->address()->create()`, et leurs pareilles dans les contrôleurs et services) : relation restée nulle ou périmée en mémoire, lue ensuite par un observateur, une notification, un job ou la ressource rendue — le motif de P122.01 hors de l'index | fait |
| 155 | Mailables et notifications que la suite ne rend jamais (tests sous `Mail::fake()` ou `Notification::fake()` seuls ; gabarits `resources/views/emails/*` rendus par `view:` qui s'appuient sur les composants `mail::`, `toMail()` sans test qui appelle `render()`) : courriel qui lève au rendu en production pendant que la suite est verte — né de P123.01 | fait |
| 156 | Variables d'environnement dont `phpunit.xml`, `.env.docker` et `.env.example` posent des valeurs différentes (`SCOUT_AFTER_COMMIT`, `SCOUT_QUEUE`, et leurs pareilles) : comportement que la suite éprouve face à celui du développement et de la préproduction, et tests qui ne jouent qu'un régime — né de P123.03 | fait |
| 157 | Lignes de relevé importées face au rapprochement : `currency` lue dans le fichier (`CsvDriver.php:126-128`) puis comparée telle quelle par `ReconciliationMatcher::fetchCandidates` (`where('currency', …)`), devise de trois lettres autre que celle de l'agence (`CFA`, `XAF`, `EUR`), sens et montants lus, `FITID` répété d'un relevé à l'autre : lignes importées qu'aucun candidat ne peut jamais apparier, sans le dire — né de P124.01 | fait |
| 158 | Fiches client créées hors de `CustomerController::store` (`ContactLeadService::convert`, `CustomerService::findOrCreateFromUser`, invitations et onboardings qui créent un `Customer`, visites) face à `CustomerDuplicateDetector` : fiche en double dans le CRM d'une agence, sans le dire — né de P125.02 | fait |
| 159 | Exemples et formats montrés à la saisie (messages de `lang/*/validation.php` qui citent un exemple, `placeholder` des champs et clés `*Placeholder`, aides sous les champs) face à la règle de l'API qui jugera la valeur : exemple que la règle refuse — né de P125.03 et P125.04 | fait |
| 160 | `properties.user_id` (le créateur du bien) lu comme le bailleur dans une décision métier sur un bien d'agence saisi par un agent : `OwnerApprovalThreshold::isLandlord` et `MaintenanceQuoteWorkflow` (plafond de travaux d'ADR-0037, devis `awaiting_owner`), `BookingExpirationService::resolveAgent`, `BookingRefundTaskService` — qui tranche, et qui est prévenu, à la place du bailleur — né de P126.04 | fait |
| 161 | Notifications dont la `NotificationTarget` ouvre un écran que la capacité ou le profil du destinataire ferme (`finances` de `PayoutDue` et `BankStatementImported`, `agency_settings`, `audit`, `review_moderation`, `kyc_review`) : destinataire choisi par une colonne (`issued_by_id`, `uploaded_by_id`) ou par un rôle, et clic qui mène à un 403 — né de P126.03 | fait |
| 162 | Compteurs « ouverts », « en cours » ou « à traiter » écrits par une liste de statuts à la main (`whereIn('status', [Open, InProgress])` et leurs pareilles sur interventions, tâches, réservations, baux, litiges) face aux états non terminaux de la machine à états ou de l'enum : élément qui avance d'un état et sort du compteur, ou état terminal encore compté — né de P127.03 | fait |
| 163 | Bornes de fin saisies en date seule (`<input type="date">`) et rangées dans une colonne `datetime` (délégations de rôle, absences d'agent `StoreAgentAbsenceRequest`, annonces, fenêtres de maintenance, abonnements d'agence) : fin à minuit UTC au début du jour choisi face au libellé « Fin », aux textes « jusqu'au » et aux jobs d'expiration — né de P128.01 | fait |
| 164 | Paramètres `text` des notifications codées qui portent un code ou une valeur d'enum (`role` des délégations, statuts, types, motifs hors `reason_code`) : valeur rendue brute par `NotificationRenderer` et par `valeursDeNotification` du front, dans la cloche, le courriel et le SMS — né de P128.02 | fait |
| 165 | Lectures `->agency->…` sans `?->` (une vingtaine sous `app/` : `MaintenanceRequestResource.php:302`, `PropertyBoostResource.php:34`, notifications, PDF et gabarits) sur les lignes d'une agence supprimée en douceur, que la portée `SoftDeletes` rend nulle : 500 ou champ vide là où la ligne reste lisible — le pendant pour l'agence de l'angle 130, né de P129.01 | fait (couvert par l'angle 129) |
| 166 | Notifications, jobs et écouteurs en file qui portent un modèle à `SoftDeletes` par `SerializesModels` (`PropertyApprovedNotification`, `PropertyRejectedNotification`, `PropertyProposedNotification`, et leurs pareilles sur `Customer`, `Lease`, `Booking`) : fiche supprimée entre l'envoi et le traitement, `ModelNotFoundException` au déroulement, essais perdus et trace laissée — né de P130.02 | fait |
| 167 | Tuiles, compteurs et lignes cliquables des tableaux de bord (bandeau `PropertyKpiStrip` de `/app/properties`, `DashboardLinkLine` des aperçus, files `AgencyQueues`, tuiles de la console) : filtre posé par le lien face à celui qui a compté le nombre affiché (statuts additionnés, portée « mes biens » ou agent, période) — la liste ouverte ne montre pas ce que la tuile comptait, né de P131.02 | fait |
| 168 | Onglets, filtres et pagination des listes de la console tenus en état local (`useState`) au lieu de l'URL (`BookingsList.tsx:35`, et leurs pareilles sous `components/*`) : retour arrière depuis un détail qui ramène au premier onglet, rechargement ou lien partagé qui perd la vue, paramètre `?status=` d'un lien entrant ignoré — né de P131.03 | fait |
| 169 | Rappels programmés à marque unique (`last_reminded_at`, `reminder_sent_at` et leurs pareilles : invitations, visites, échéances, reversements dus, relances de documents) face aux gestes qui remettent la marque à zéro sans déplacer la date de référence (relance, report, renouvellement) : rappel parti dans l'heure qui suit le geste, ou jamais renvoyé — né de P132.03 | fait |
| 170 | Montants envoyés par le navigateur et pris tels quels par l'API là où elle pourrait les dériver (`amount` de `POST /api/bookings/{id}/payments`, `subtotal` de `POST /api/invoices`, `amount` des paiements enregistrés et de `mark-paid`, montants des reversements et des restitutions) : montant que le payeur ou l'émetteur fixe à la place du calcul du serveur — né de P133.02 et P133.05 | fait |
| 171 | Sélecteurs et listes sans pagination nourris par la taille de page par défaut (appels `useApiQuery`, `apiRequest` et server actions sans `per_page` ni `page`, rendus en `EntitySelect`, `<select>` ou liste de liens sous `/app`), hors personnes (angle 120) : élément au-delà de la 20ᵉ ligne qu'on ne peut pas choisir ni ouvrir — le relevé de l'angle 135 sous 50 lignes | fait |
| 172 | Lectures du navigateur faites par `fetch` dans un `useEffect`, hors de TanStack Query (`useWelcomeOnce`, `useTenantWelcomeOnce`, `useAgencyStandardWelcomeOnce`, `MinimalProfileTriggerProvider`, `AuthContext`, `useSimilarProperties`, `usePropertyReviews`, `Navbar`) : ni cache ni dédoublonnage entre lecteurs, aucune relecture à l'invalidation, réponse tardive appliquée après un changement de compte ou de profil actif — né de P136.03 | fait |
| 173 | Autres fichiers `index.ts` réexportateurs (`components/feedback`, `components/map`, `components/media`, `components/console`, `components/property-form`, `components/customer-form`, `components/floating-dock`) : paquets lourds (carte, téléversement, éditeurs) qu'un écran charge pour un seul composant léger qu'il y prend — le relevé de l'angle 137 hors de `components/forms` | fait |
| 174 | Lectures serveur `apiRequest` qui ne transmettent pas le profil actif (`activeProfileId` absent : racine `getMe`, `sonderExistence`, `fetchDashboardProperty`, `fetchDashboardCustomer`, `fetchDashboardMe`, `fetchAgencyUpgradeRequests`, `getAccountDeletionRequestAction`, `fetchMyCapabilities`, et leurs pareilles sous `src/lib/queries` et `src/app/actions`) face aux lectures du navigateur, qui le portent : pour un compte présent dans plusieurs agences, rendu serveur sans profil actif (404 ou 403 d'une fiche, liste vide, agence nulle) — né de P138.03 | fait |
| 175 | Relations vers un `User` supprimé en douceur par la suppression de compte (`causer`, `author`, `sender`, `issued_by`, `collector`, `handler`, `landlord` : portée `SoftDeletes` d'un `belongsTo` ou `morphTo` nu) lues dans les listes, les exports, les PDF et les notifications : auteur rendu « système », vide, ou 500 là où la ligne reste lisible — le pendant pour le compte des angles 130 et 165, né de P139.01 | fait |
| 176 | Rôles lus toutes agences confondues par `profileTypes()` là où l'écran montre le rôle dans une agence donnée (`AgencyDetailController.php:184` de la console, `UserRoleController.php:90`, `UserResource.php:90` rendu dans les listes d'équipe, ciblage par rôle de `AnnouncementResolver` et `FeatureFlagEvaluator`) : rôle d'une autre agence affiché ou appliqué — né de P139.02 | fait |
| 177 | Relevés de gérance d'une période close recalculés à chaque lecture (`OwnerStatementController`, `OwnerStatementService`, PDF `pdf/statements/owner`, avis mensuel `SendOwnerStatements`) face aux remboursements, annulations, rapprochements et reversements écrits après la clôture : relevé envoyé au bailleur que plus rien ne reproduit — le pendant des relevés de l'angle 140 | fait |
| 178 | Loyers et acomptes encaissés par la plateforme et pas encore reversés, comptés comme argent de l'agence (`PayoutCalculator` et la préparation des reversements au bailleur, `CollectedPayments` et tableaux de bord, relevé de gérance `OwnerStatementService`) : reversement au bailleur d'un argent que la plateforme détient encore, ou qu'elle a rendu — né de P141.01 | fait |
| 179 | `try`/`catch` qui entourent un envoi en file et promettent un repli (`AgencyProvisioningService::sendActivationLink`, `SendSavedSearchAlerts.php:141`, `SendFavoriteChangeAlerts.php:164`, et leurs pareils autour de `notify()`, `Notification::send()` ou `Mail::send()` d'une classe `ShouldQueue`) : 502, annulation, statut d'échec ou marque de reprise que le `catch` ne peut jamais poser, l'envoi n'ayant lieu qu'au worker — né de P142.01 | fait |
| 180 | Téléversements d'images sans `PixelsAuPlus` hors de ceux que P143.02 relève (`MediaUploadRequest` collections `photos` et `avatars`, photos de maintenance, pièces jointes de messages et de litiges, documents image) face aux décodages GD qui les suivent (conversions `nonQueued`, `AvatarReencode`, `PdfImageEmbedder`) : RSS hors de `memory_limit` face au `mem_limit` du conteneur — né de P143.02 | fait |
| 181 | Tableaux reçus sans `max:` par les FormRequests et rangés en `jsonb` (`rooms` d'état des lieux hors du PDF, `metadata`, critères de recherches enregistrées, brouillons d'assistant, réglages) puis relus en entier : taille de ligne, de réponse JSON et de rendu sans borne — le relevé de P143.01 hors du PDF | fait |
| 182 | Gestes de transition rejoués sur un état déjà atteint (`POST …/confirm`, `cancel`, `send` d'une facture, `convert` et `handle` d'une demande de contact, `accept` d'une intervention, `activate` d'un bail) : second appel après une réponse perdue qui rend 422 ou 409 au lieu de l'état déjà écrit, écran en erreur pour un geste fait — le pendant pour les transitions de l'angle 144 | fait |
| 183 | Statuts recalculés par le navigateur à partir des dates au lieu de ceux que l'API sert (`displayStatus` de `LeaseSchedule.tsx:44-56`, échéance `pending` passée affichée « En retard », et leurs pareilles pour réservations, visites, délégations, abonnements) : écart avec les compteurs et relances de l'API, et lignes que le calcul ne vise pas (restitution de dépôt due par l'agence) — né de P146.02 | fait |
| 184 | Champs hors statut que le `PATCH` générique écrit alors qu'un geste dédié les garde (`assigned_to` et `scheduled_at` d'`UpdateMaintenanceRequestRequest` face à l'assignation d'intervention, `scheduled_at` et `agent_id` d'`UpdatePropertyVisitRequest` face au report et à la réaffectation de visite, `pipeline_stage` d'`UpdateCustomerRequest` face à `…/pipeline-stage`) : capacité, contrôle de chevauchement, transition, avis et journal du geste sautés — le pendant hors statut de P147.01 | fait |
| 185 | Formulaires d'édition du front hors du bien, du client et du profil (`src/components/**` et `src/app/actions/*` qui construisent un corps `PATCH`/`PUT` : `|| undefined`, `blank()`, `transform(… ? v : undefined)`, `z.coerce.number()` sur un champ facultatif) : champ vidé omis du corps, ou lu comme `0`, alors que l'API efface sur `null` — le relevé de P149.01 à P149.04 sur le reste des écrans | fait |
| 186 | Paramètres `filter[…]`, `sort=` et `include=` envoyés par le front à une liste écrite à la main hors de `buildQuery()` (`ConversationController::index`, `ReviewController::index`, `PaymentController::history`, `Admin\AgencyModerationController::index` et leurs pareilles) qui ne les lit pas : filtre ou tri accepté en 200 et sans effet, liste non filtrée montrée comme filtrée — le pendant silencieux de l'angle 150, né de P150.05 | fait |
| 187 | Paramètres des routes publiques sans compte (`/api/public/properties/search` et `PropertySearchService`, `PublicAgencyController`, `PublicAgentController`, `IndexPublicProfilesRequest`, fiches par slug) face à une valeur mal formée, une liste `[]` ou une virgule : 500 servi à un visiteur anonyme ou à un robot d'indexation au lieu d'un 400 ou d'une liste vide — le relevé de l'angle 151 hors des listes connectées | fait |
| 188 | Paramètres hors `filter[…]` lus à la main puis passés à `Carbon::parse()`, `DayRange` ou une colonne typée (`?from=`/`?to=`/`?start=`/`?end=` du calendrier `CalendarEventCollector` et des tableaux de bord, `?period=`, `?month=`, `?year=`) : 500 sur une date ou un nombre mal formés, et borne de fin en date seule qui exclut le jour — le pendant de l'angle 151 hors de `filter[…]` | fait |
| 189 | Gestes montrés par une comparaison d'identité dans les détails (`isAssignedAgent` de `VisitDetail.tsx:98`, `user.id === landlord_id`, `issued_by_id`, `uploaded_by_id`, auteur d'une note ou d'un message) face à la policy, qui exige en plus le personnel actif de l'agence (`PersonnelDeLAgence::personnelActifDe`) ou un bailleur non bloqué (`isBlockedOwnerAt`) : agent parti, suspendu ou bailleur bloqué à qui le geste reste montré et rend 403 — né de P152.04 | fait |
| 190 | Créateur d'un bien d'agence (`properties.user_id`) encore membre mais suspendu ou archivé dans l'agence, face aux policies qui l'acceptent par la seule identité (`BookingPolicy::view` et `::update` l. 36 et 51, `InventoryPolicy::view` l. 32, `MaintenanceRequestPolicy::isPrincipalFor` l. 302, `PropertyPolicy::view` l. 51, `ReviewPolicy` l. 85) : lecture et gestes laissés à un agent que l'agence a suspendu — le pendant pour le membre suspendu de P153.01 à P153.03 | fait |
| 191 | Fils rattachés à un bail ou à une réservation (`conversations.lease_id`, groupes à contexte de bail, type `lease` et `booking`) face à la policy du porteur : `ConversationAccess` ne juge que la participation hors intervention et fil de prospect, si bien qu'un locataire sorti, un bailleur remplacé ou un agent suspendu qui y reste participant lit et écrit encore — né de P153.04 | fait |
| 192 | Libellés que l'API résout par une clé bâtie sur une valeur (`__('invitations.roles.'.$role)`, `enumLabel()` de `BaseResource`, gabarits PDF, exports CSV, `__("…{$this->kind}…")`) face aux valeurs que la validation, les constantes et les enums acceptent réellement : clé brute rendue sans erreur au lecteur — né de P155.01 | fait |
| 193 | Avis et textes bâtis sur l'e-mail d'un compte ou d'une invitation (`:email` des notifications, `toMail()` et `routeNotificationForMail`, exports, journaux d'équipe) face aux comptes et invitations sans e-mail depuis TCK-589 (`PHONE_LOGIN_ENABLED`) : texte à trou, courriel vers une adresse nulle, ou personne nommée par rien — né de P155.03 | fait |
| 194 | Règles `mimes:` et `mimetypes:` des téléversements (`StoreBankStatementRequest`, documents, pièces jointes, imports ; 13 sous `app/Http/Requests`) face au type que `finfo` lit dans un fichier réel (OFX 2 lu `xml`, CSV à point-virgule, PDF ou image d'un téléphone), et tests qui déposent par `UploadedFile::fake()`, dont le type se déduit du nom : format annoncé à l'écran refusé en 422 sans qu'aucun test le voie — né de P157.05 | fait |
| 195 | Seuils de saisie recopiés en constantes du front (`MIN` de `GlobalSearch.tsx`, `MOTIF_MIN`, `REASON_MIN`, `MAX_ATTACHMENT_BYTES`, `AGENCY_LOGO_MAX_BYTES`, `maxLength`, `.min()`/`.max()` des schémas de `src/lib/schemas`) face à la règle de la FormRequest ou au seuil du service qui juge la valeur (`FREE_TEXT_MIN`, `min:`, `max:`) : écran qui laisse passer ce que l'API refuse ou ignore, ou qui refuse ce qu'elle accepte, sans test qui compare les deux — né de P159.01 | fait |
| 196 | Cas d'enum déclarés que rien n'écrit, mais que des filtres, compteurs, transitions ou libellés lisent (`AgencySubscriptionStatus::PastDue`, `PaymentStatus::PartiallyPaid` sur les loyers, `PaymentStatus::Late` sur les paiements de réservation, et leurs pareils sous `app/Models/Enums`) : branche qui fait croire à un état géré, compteur toujours nul, ou état réel rangé ailleurs — né de P162.06 | fait |
| 197 | Clés TanStack Query des lectures portées par l'agence du profil actif sans l'agence ni le profil dans la clé (`PROPERTY_MODERATION_COUNT_KEY`, `AGENCY_INVITATIONS_COUNT_KEY` d'`agency-queues.ts`, et leurs pareilles sous `src/lib/queries`) face au changement de profil actif, qui n'invalide que `profiles`, `roles` et `permissions` (`useProfiles.ts:109-117`) : compte ou liste de l'agence quittée servis depuis le cache — né de l'angle 167 | fait |
| 198 | Un même mot compté par des règles différentes d'un écran à l'autre (« publié » : `status = published` du `PlatformMetricsSnapshotter`, `available`+`published` de `STATUTS_QUI_PUBLIENT` et de la santé d'agence, `visibility=public` de la tuile de `/app/properties` ; et leurs pareils pour « actif », « ouvert », « en retard ») : deux nombres sous un même libellé qui ne se rejoignent pas — né de P167.07 | fait |
| 199 | Listes chargées par morceaux (« Voir plus », `useInfiniteQuery` : `ConversationList`, `CustomerActivityFeed`, `PipelineKanban`/`PipelineColumn`, `announcements`, `AgencyCombobox`) puis triées, filtrées ou comptées côté client sur les seules pages chargées : colonne, onglet ou recherche vide alors que le total de l'API en compte, et chargement de la suite qu'aucun bouton n'offre plus — né de P168.02 | fait |
| 200 | Gestes d'argent qui créent ou encaissent une ligne sans juger l'état de son parent (`BookingPaymentController::store` et `PaymentGatewayService::isPayable` face à `BookingStatus`, `POST /api/invoices` d'un `invoiceable` annulé ou terminé, liens de paiement `LeasePaymentLinkService` d'un bail sorti, reversement d'une ligne dont la réservation a été annulée après encaissement) : paiement ouvert ou encaissé sur un dossier clos, que seul l'écran empêche — né de P170.01 | fait |
| 201 | Gestes à usage unique jugés par une lecture d'éligibilité faite une fois au montage (avis d'agence, d'agent et de prestataire hors de la fiche de bien, signalement `report` d'un bien ou d'un avis, demande de contact, candidature, inscription à une alerte) : après l'envoi réussi, formulaire réaffiché et second envoi en 422 — né de P172.02 | fait |
| 202 | Gestes qui changent ce que rend `/api/auth/me` (rôles, profils, agence, téléphone, e-mail vérifié, second facteur, intention) suivis du seul `router.refresh()` sans `refreshUser()` : `AuthProvider` garde l'utilisateur de son premier rendu (`useState(initialUser)`, `AuthContext.tsx:80`) et ignore le nouvel `initialUser` de la mise en page racine, si bien que menus, gardes et lectures du navigateur jugent l'ancien état — né de l'angle 172 | fait |
| 203 | Code hors requête HTTP qui lit l'agence d'un compte par `$user->agency_id` ou `$notifiable->agency_id` (`SmsChannel.php:115`, `WhatsappChannel.php:262`, `SendSmsAfterLateWhatsappFailureJob.php:105`, et leurs pareils dans les jobs, écouteurs et commandes) : sans requête, pas de profil actif, et l'accesseur rend `null` pour un compte présent dans plusieurs agences — envoi rattaché à aucune agence, ou à la mauvaise, pour le quota, le fournisseur et le journal — né de P174.01 | fait |
| 204 | Comptes d'agent ou de prestataire effacés par `AccountDeletionService` sans passer par le retrait d'agence : tâches (`assigned_to_id`), interventions (`assigned_to`), demandes de contact (`handled_by_id`, `recipient_user_id`), baux (`agent_id`) et collaborations de bien laissés au compte effacé, que `AgentHandoverService::move` sait déplacer mais dont la passation rend 404 (liaison de route sous `SoftDeletes`) : travail à son nom que personne ne reprend — né de P175.02 | fait |
| 205 | Pièces déjà reversées au bailleur (reversement `completed`, `payout_lease_payment`, `payout_booking_payment`) puis remboursées par `BookingPaymentService::refund` ou par webhook (`PaymentGatewayService::applyRefund`) : aucune reprise sur le bailleur — ni ligne négative au reversement suivant, ni dette, ni avis à l'agence —, si bien que l'agence rend au locataire un argent déjà versé — né de P177.01 | fait |
| 206 | Pénalités de retard réglées sur la ligne du loyer (`late_fee_amount`, `late_fee_paid_at`, en ligne ou par `LateFeeSettlement`) face aux lecteurs de l'argent qui ne lisent que `amount − refund_amount` (`CollectedPayments::LEASE_NET_SQL`, `PayoutCalculator::kept`, relevé de gérance, exports, métriques) alors que la clôture plateforme les reverse à l'agence (`lateFeeSettledWith`) : pénalité encaissée absente de l'« Encaissé », du relevé et de tout reversement au bailleur, sans texte qui dise à qui elle revient — né de P178.03 | fait |
| 207 | Rappels et relances planifiés passés par `NotificationService::send()` (file `CodedNotification`) dont la marque se pose à la mise en file (`SendLeasePaymentReminders`, `SendPropertyVisitReminders`, relances de documents et d'échéances) : e-mail épuisé après `failed()`, ou SMS et WhatsApp refusés par tous les fournisseurs sans exception (`SmsRouterDriver`, `WhatsappChannel`), rappel perdu sans reprise ni trace lisible — le pendant de P142.02 pour les notifications codées, né de P179.01 | fait |
| 208 | Invitations émises par l'endpoint générique `POST /api/invitations` (`CreateInvitationRequest`, `InvitationController::store`) face aux services par rôle qui gardent le même geste (`SuperAdminCooptationService::invite` et ses verrou, avis aux autres super-admins et journal ; `InviteServiceProviderRequest` et sa règle de `metadata.from_maintenance_request_id` ; `AgentInvitationService`, `OwnerInvitationController`) : garde, contrôle de `metadata` ou effet du geste dédié sautés par le chemin générique — né de P181.05 | fait |
| 209 | Requêtes de modification qui ne rejouent pas les règles de valeur de leur création (`UpdateSettingRequest` face au catalogue de `StoreSettingRequest::after()`, et leurs pareilles : un `after()`, une règle de catalogue, un `Rule::unique` ou une sous-règle `x.*` présents dans `Store*Request` et absents de `Update*Request` du même modèle) : valeur refusée en 422 à la création et enregistrée en 200 à la modification — né de P181.01 | fait |
| 210 | Gestionnaires `async` du front qui attendent `mutateAsync()` sans `try`/`catch` et sont passés tels quels à `onClick` ou par `void handleSubmit()` (`BookingDecisionDialog`, `VisitDetail` et leurs pareils sous `src/components/**`, hors gestes de transition) : erreur de l'API rendue en promesse rejetée non rattrapée, sans message à l'écran ni fermeture du dialogue — le relevé de P182.01 sur le reste des écrans | fait |
| 211 | Gestes d'écriture qui jugent le statut sur le modèle lié à la route, hors transaction ou sans verrou, alors que leurs voisins verrouillent et relisent la ligne (`PlatformPayoutService::cancel`, `PropertyVisitController::cancel`, `MaintenanceRequestService::accept`, et leurs pareils sous `app/Services` et `app/Http/Controllers/Api`) : transition concurrente écrasée, effet ou avis émis deux fois — né de P182.05 et P182.06 | fait |
| 212 | Dates calendaires `Y-m-d` de l'API lues par `new Date(…)` au navigateur puis comparées à l'instant ou ramenées à minuit local (`setHours(0, 0, 0, 0)`, `getDate()` : `EarlyTerminationBanner.daysFromTodayTo`, `LeaseRenewalDialog.tsx:44`, `refine` de `lib/schemas/lease.ts:81` et `booking.ts:42`, et leurs pareilles sous `src/components`) au lieu de la comparaison littérale de jours qu'ADR-0018 pose : jour décalé pour un navigateur hors UTC, ou dès minuit UTC du jour même — né de P183.01 et P183.04 | fait |
| 213 | Contrôleurs et services qui écrivent (`fill()->save()`, `update()`, `recordOwnerCost`) puis appellent une garde ou un service qui peut encore lever un 4xx, hors `DB::transaction` (`MaintenanceRequestController::update` l. 211-219 et ses pareils sous `app/Http/Controllers/Api` et `app/Services`) : réponse d'erreur sur une écriture déjà faite, que l'écran présente comme un échec — né de P184.02 | fait |
| 214 | Formulaires d'édition qui renvoient en entier une colonne JSON qu'ils ne montrent qu'en partie (`saved_searches.criteria` de `SearchPreferencesForm`, `announcements.segment`, `integrations.metadata`, `available_slots`, `limits` des plans), face à un `fill()` qui remplace la colonne : clés posées par un autre écran ou une autre version effacées par un simple enregistrement — né de P185.01 | fait |
| 215 | Identifiants numériques de route hors de `bigint` sur les routes connectées : liaisons implicites `{model}` et paramètres `whereNumber()` (30 sous `routes/`) ou actions typées `int $id`, face à vingt chiffres dans l'URL — 500 `22003` ou `TypeError` au lieu d'un 404 — le relevé de P187.05 hors des routes publiques | fait |
| 216 | Paramètres hors `filter[…]` castés `(string)` ou passés à un argument typé `string` dans les listes et lectures écrites à la main (`(string) $request->input('include')` des trois tableaux de bord, `(string) $request->query('sort')` de `ReviewController` et `UserDetailController`, `$request->query('q')` de `PaymentSearchController`, et leurs pareils sous `app/Http/Controllers`) : une liste `x[]=` rend 500 « Array to string conversion » ou `TypeError` au lieu d'un 422 ou d'un défaut — né de P188.06 et P188.07 | fait |
| 217 | Clauses de périmètre des listes `index` écrites à la main (`BookingController`, `LeaseController`, `InventoryController`, `PaymentController::history`, `InvoiceController`, `PropertyVisitController`, `MaintenanceRequestController`) face à la policy `view` de leur modèle, resserrée seule par TCK-587, TCK-1705, TCK-1707 et TCK-1718 à TCK-1722 : ligne refusée en lecture qui reste listée avec ses relations chargées (fiche client, bien) — hors du créateur du bien relevé à l'angle 190 | fait |
| 218 | Effets que le retrait d'un membre applique (`AgencyMemberRemovalService` : fils de bail quittés, marque d'agent principal retirée, passation) et que la suspension n'applique pas (`TeamMemberSuspensionService::apply` : statut des profils et jetons seulement), face aux lectures qui jugent la participation, la marque ou l'assignation sans le statut du profil : agent suspendu qui garde ce que le retiré perd, alors qu'il se reconnecte — né de P191.01 | fait |
| 219 | Clés next-intl bâties sur une valeur venue de l'API (``t(`status.${row.status}`)`` et leurs pareilles, environ 250 sous `takussan-web/src` ; `CommissionsLedger.tsx:126`, `DataExportsPanel.tsx:157`, `agency-upgrade-requests/page.tsx:185`) sans `t.has()` ni liste de valeurs connues, face aux cas que l'enum de l'API peut rendre : `MISSING_MESSAGE` qui lève au rendu hors production et peint le chemin de la clé en production (`src/i18n/erreurs.ts`) — né de l'angle 192 | fait |
| 220 | Noms de comptes rendus par le front en `${first_name} ${last_name}` ou `full_name` sans repli (listes d'équipe, locataires et bailleurs de bail, interlocuteurs de la messagerie, sélecteurs de membre, cartes de client, sous `takussan-web/src/components`) face aux comptes créés par téléphone, dont les deux noms sont vides (`PhoneLoginService::createAccount`) : ligne, option ou titre sans nom ni autre désignation — né de P193.05 | fait |
| 221 | Arguments typés `string` de méthodes privées et de constructeurs nourris par une colonne `nullable` ou un repli `?:`/`??` qui peut rendre `null` (`AdminGlobalSearchService::hit`, et leurs pareils sous `app/Services` et `app/Http/Controllers`) : `TypeError` rendu en 500 pour une ligne réelle qu'aucune fabrique de test ne produit — né de P193.01 | fait |
| 222 | Photos et pièces téléversées hors de `MediaManager` et `MediaDropzone` (avatar de `ProfileHeader`, pièces de devis, photos de contestation et de création d'une intervention, `KycUploader`, pièce du surclassement, document client) face au patron « réduire puis juger sous le plafond » de TCK-542 et TCK-596 : photo de téléphone refusée au front, ou envoyée entière et refusée en 422 après la saisie — né de P195.03 et P195.07 | fait |
| 223 | Agrégats en SQL brut (`DB::selectOne`, `DB::table(…)->join(…)`, `fromSub`) sur des tables à `SoftDeletes` qui ne posent pas `deleted_at IS NULL` là où la portée Eloquent l'aurait posé (`AgencyDetailController::health`, `PaymentSupervisionService::leaseBase`, et leurs pareils sous `app/Services` et `app/Http/Controllers`) : bien, bail ou paiement supprimé encore compté par un compteur ou listé — né de P198.02 et P198.05 | fait |
| 224 | Factures de prestataire et devis d'une intervention annulée, rejetée ou close (`ServiceProviderBillController`, `ServiceProviderBill` soumise ou validée, payable par mobile money et imputée par `PayoutCalculator::rechargeableBills` sans lire `maintenance_requests.status`) : frais d'un travail abandonné encore payés au prestataire ou déduits du bailleur — le pendant de l'angle 200 côté interventions | fait |
| 224 | Lectures TanStack dont le cache est augmenté à la main par `setQueryData` (pages ajoutées par un « Charger plus » fait main, lignes insérées après un geste) alors que leur `queryFn` ne relit qu'une partie de ce cache : relecture par défaut (focus, remontage, `refetchInterval`, `invalidateQueries`) qui efface ce que l'écran montrait — né de P199.01 |
| 225 | Ce qu'une agence attache à son administrateur principal (`agencies.primary_admin_id` : passe-droits d'`AgencyPolicy`, `RoleDelegationPolicy`, `BankStatementPolicy`, `AgencyIndicatorPolicy`, `MediaPolicy`, destinataire nommé des avis comme `KycWorkflowService`) quand ce compte est effacé, bloqué, suspendu ou n'a plus de profil d'administrateur : titre jamais transmis, gestes réservés que personne ne tient, avis envoyés à un compte qui ne les lira pas — né de P204.02 | fait |
| 225 | Tuiles, bandeaux et badges de compte posés au-dessus d'une liste paginée (`ModerationStats`, titres de groupe, onglets, résumés « n en retard ») qui comptent `items.filter(…).length` sur la page reçue, à côté d'un `meta.total` de toute la liste : chiffres de deux portées côte à côte, sans libellé qui le dise — né de P199.02 et P199.03 |
| 226 | Paires polymorphes `*_type` / `*_id` et identifiants de ligne cible reçus du client sur les routes d'écriture (`invitable_*` hors du générique, `documentable_*`, `taskable_*`, `attachable_*`, `subject_*`, et leurs pareils dans `app/Http/Requests`), validés par `integer` ou `Rule::in` sans juger que la ligne visée existe et relève de l'agence de l'appelant : écriture ou effet posé sur la ligne d'une autre agence — né de P208.01 | fait |
| 227 | Requêtes de création (`Store*Request` et leur contrôleur) restées plus larges que les gestes dédiés et les requêtes de modification resserrés depuis (statut, visibilité, assignation, contact principal, commission : `StorePropertyRequest` face à TCK-1341 et TCK-1427, `StoreLeaseRequest`, `StorePropertyCollaboratorRequest`, et leurs pareilles sous `app/Http/Requests`) : ce qu'un `PATCH` ou un geste refuse s'obtient en créant la ligne — né de P209.01 et P209.02 | fait |
| 228 | Mutations lancées par `mutate()` sans `onError` et dont l'écran ne lit ni `error` ni `isError` (`generateSchedule` de `LeaseDetail.tsx:185`, `revoke` d'`AgentAbsencesSection.tsx:132`, `submit` d'`InventoryDetail.tsx:331`, et leurs pareilles sous `takussan-web/src/components`) : geste refusé par l'API sans rejet ni message, le bouton se réactive et rien ne dit l'échec — le pendant de l'angle 210 pour `mutate()` | fait |
| 229 | Commandes et jobs planifiés qui chargent un lot de lignes puis appliquent une transition à chacune sur le modèle chargé, sans réclamation conditionnelle ni relecture sous verrou (`AutoCloseMaintenanceRequests`, `ProcessRoleDelegationsJob`, `KycExpiryService::run`, `ExpireInvitations`, `ExpireBookings`, `ExpireEndedLeasesJob`, `BoostLifecycle::endExpired`, et leurs pareils sous `app/Console` et `app/Jobs`) face au geste de l'utilisateur joué pendant le passage : geste écrasé, avis envoyé pour une ligne déjà sortie de l'état — né de P211.03 et P211.06 | fait |
| 230 | Règles de date relatives au jour des requêtes de l'API (`after:today`, `after_or_equal:today`, `before_or_equal:today`, `before_or_equal:+60 days`, une trentaine de lignes sous `app/Http/Requests`) face au `min`, au `max` et à la valeur pré-remplie du champ du front qui les nourrit (`DatePicker`, `<input type="date">`, défauts calculés) : jour proposé ou pré-rempli que l'API refuse en 422, ou borne de l'API absente du champ — le relevé systématique dont l'angle 212 n'a vu que quatre sites (P212.01, P212.03, P212.04, P212.06) | fait |
| 231 | Gestes qui « modifient » en clôturant une ligne et en ouvrant une neuve (`AgencySubscriptionService::assign`, et leurs pareils sous `app/Services` : renouvellement, reconduction, passation, re-téléversement) face aux champs de l'ancienne ligne que le geste ne reçoit pas (dérogations, essai, période, notes) : valeur négociée ou état en cours perdu sans que l'écran l'ait montré — né de P214.01 | fait |
| 232 | Lecteurs hors policy et hors liste qui tiennent `leases.landlord_id` ou `properties.user_id` pour le bailleur sans `BailleurDuBien` (`DashboardOwnerService:49`, `ExportDataService::scopeToActor`, `DataExportBuilder:121`, `OwnerStatementService:110,131`, `PayoutApprovalRule:66`, `ConversationAccess::constrainContext:199`) : agent créateur suspendu ou retiré qui compte, exporte ou lit encore les baux et loyers d'un bien qu'il a saisi — né de P217.03 | fait |
| 233 | Colonnes d'auteur qui désignent du personnel (`issued_by_id`, `created_by_id`, `conducted_by`, `uploaded_by`, `requester_id`, `submitted_by`, `reviewed_by`, `invited_by`, et leurs pareilles) admises seules par une branche de policy ou une clause de liste sous `app/Policies` et `app/Http/Controllers/Api`, hors des factures, reversements, réservations et états des lieux de l'angle 218 : membre suspendu ou retiré qui garde ce qu'il a saisi — né de P218.03 et P218.04 | fait |
| 234 | Ce que l'invitation porte dans `metadata` du profil brouillon (prénom, nom, téléphone, raison sociale, type de bailleur, métiers) face à l'acceptation par un compte déjà existant (`InvitationService::acceptForUser` → `finalizeAccept`, sans recopie) et aux lecteurs qui préfèrent le compte dès qu'il est lié (`nomDe` d'`OwnersList` et `ServiceProvidersList`) : valeur saisie par l'agence perdue à l'acceptation — né de P220.06 et P220.07 | fait |
| 235 | Replis `??` de l'API sur des colonnes texte non nulles que des écrivains remplissent de `''` (`CustomerService::rattacherOuCreer` `?? 'Client'`, et leurs pareils sous `app/Services` et `app/Http/Resources` sur `first_name`, `last_name`, `username`, `title`, `name`) : repli écrit qui ne joue jamais, chaîne vide rangée ou rendue — né de P220.03 | fait |
| 236 | Réponses d'erreur sans corps JSON (413 de la borne de 25 Mio de `docker/Caddyfile`, 502 et 504 du proxy, page d'erreur de PHP) lues par `apiRequest`, `jsonOrThrow` de `lib/queries/kyc.ts` et les relais BFF, puis rendues par `useMessageErreurApi` et `messageErreur` : envoi refusé pour sa taille ou coupé par le proxy affiché comme une erreur générique ou de réseau, sans dire quoi changer — né de P222.02 et P222.04 | fait |
| 237 | Gestes en deux requêtes, création puis complément (photos, pièces, invitations, lignes), dont le second échec est avalé par un `catch {}` ou un `.catch(() => undefined)` sous `takussan-web/src/components` et `src/app/actions` (`MaintenanceForm.tsx:89-92` et ses pareils) : ligne créée sans son complément, et rien ne le dit — né de P222.01 | fait |
| 238 | Observateurs et écouteurs qui créent une ligne fille au passage d'un statut (`wasChanged('status')` sous `app/Observers` et `app/Listeners`, `insertOrIgnore` contre un index unique partiel) face aux transitions de retour de la machine d'état du parent (contestation, réouverture, reprise, annulation après coup) : ligne née d'un état que le parent a quitté, jamais retirée ni recalculée — né de P224.01 et P224.03 | fait |
| 239 | Avis envoyés par `Notification::send()` ou `->notify()` directs, hors de `NotificationService::send` qui écarte les comptes non joignables (l. 73-78, TCK-1350) : une cinquantaine de sites sous `app/Jobs`, `app/Console`, `app/Services` et `app/Http/Controllers` (`EscalateUrgentMaintenanceJob`, `RemindTenantOnboarding`, `BookingExpirationService`, `MaintenanceRequestController::sendUrgentAlert`, et leurs pareils) dont le destinataire peut être un compte `blocked` : courriel et avis remis à un compte que la plateforme a fermé — né de P225.01 et P225.02 | fait |
| 240 | Gestes qui rattachent à une ligne d'agence une fiche jugée par `can('view', …)` de l'appelant plutôt que par l'agence du parent (`LeaseService::create` locataire et garant, `BookingService` client, `attachGuarantor`, `TaskController` et `DocumentPolicy::attachTo` pour un client ou un bien, `AddParticipantsRequest`, et leurs pareils sous `app/Services` et `app/Http/Controllers/Api`) face au compte membre de plusieurs agences : fiche d'une agence rattachée à la ligne d'une autre, puis lue par son personnel — né de P226.01 | fait |
| 241 | Termes du mandat d'agence écrits hors de `LeaseService::COMMISSION_TERMS` (`commission_amount`, `agent_id`) : `leases.commission_rate` à la création et au renouvellement, `property_collaborators.commission_share` (`StorePropertyCollaboratorRequest` et `UpdatePropertyCollaboratorRequest` jugés par `can('update', $property)`), et leurs pareils lus par `PayoutCalculator` et `CommissionLedgerService` : compte qui n'est pas le personnel de l'agence sous la capacité qui garde la commission, et qui fixe ce que l'agence ou ses agents perçoivent — né de P227.01 | fait |
| 242 | `POST /api/agencies/{id}/members` (`AgencyController::addAgent`), qui rattache un compte existant désigné par identifiant ou par e-mail en créant d'emblée son profil actif, face au parcours d'invitation (`InvitationService`, acceptation par le compte) : accord du compte visé, compte bailleur ou client d'une autre agence, avis envoyés, quota et profils restaurés — né de P227.03 | fait |
| 243 | Écritures optimistes du front posées avant la réponse (bascules du store local `favoritesStore` et pareils, `setQueryData` dans `onMutate`, `useState` mis à la valeur visée avant l'appel, sous `takussan-web/src/components` et `src/hooks`) sans retour arrière dans `onError` ni relecture sur l'échec : écran qui montre fait un geste que l'API a refusé — né de P228.03 | fait |
| 244 | Champs de saisie remis à zéro dans le même gestionnaire que l'envoi, avant la réponse (`onAdd(x); setX('')` de `NotesTab`, `mutate(x); reset()`, fermeture du dialogue au clic, sous `takussan-web/src/components`) face aux bornes de l'API que le champ ne porte pas (`max:` sans `maxLength`) : texte saisi perdu quand l'API refuse — né de P228.02 | fait |
| 245 | Colonnes JSON recomposées depuis le modèle chargé puis réécrites en entier (`$m->metadata = [...]; save()`, `forceFill(['reminders_sent' => …])`, `expiry_reminders`, sous `app/Jobs`, `app/Console`, `app/Services` et `app/Observers`) face à un second écrivain de la même colonne pendant l'écriture : clé posée entre-temps effacée, ou clé effacée remise — né de P229.03 | fait |
| 246 | Montants calculés hors de la transaction sur le modèle reçu, puis écrits après une relecture sous verrou qui ne rejuge que le statut (`LateFeeCalculator::apply`, et leurs pareils sous `app/Services` : pénalités, commissions, remboursements, reversements, crédits) : montant d'une ligne que la relecture a vue changer — né de P229.05 | fait |
| 247 | Archive RGPD `DataExportBuilder::payloads` : clauses par colonne d'auteur ou d'encaisseur (`bookings.created_by_id`, `lease_payments.collector_id`, `documents.uploaded_by`, `messages` des fils encore ouverts) qui font entrer dans l'archive du titulaire, par `toArray()` entier, des lignes qui décrivent un tiers (client, locataire, bailleur) : données d'autrui remises par le droit d'accès d'un membre du personnel — né de P232.02 | fait |
| 248 | Branches « demandeur » d'une intervention (`MaintenanceRequestPolicy::view`, `respondToResolution`, `MaintenanceRequest::scopeVisibleTo`, l'accès au fil de l'intervention par `ConversationAccess`) quand le demandeur est un locataire dont le bail du bien a pris fin (`ACTIVE_TENANT_LEASE_STATUSES`, jugé par `MaintenanceRequestController::store` seulement) : ancien locataire qui lit, liste, confirme ou conteste les interventions et leurs photos privées du logement (ADR-0029 § 3) — né de P233.03 | fait |
| 249 | Valeurs de choix acceptées par une FormRequest ou une constante (`Rule::in`, `in:`, `ALLOWED_*`) et offertes par un sélecteur du front, rangées dans une colonne ou un `metadata` sans qu'aucun lecteur n'en tire d'effet (`invitations.role` `agent_senior`/`agent_manager`, et leurs pareils sous `app/Http/Requests`, `app/Services` et `takussan-web/src/components`) : choix montré à l'écran, sans conséquence — né de P234.01 | fait |
| 250 | Relations `HasOne` et lectures `->first()` sans ordre sur une table où plusieurs lignes par parent sont possibles, unicité retirée ou jamais posée (`User::serviceProviderProfile` depuis la migration `2026_05_10_170000`, `ServiceProviderProfile::query()->where('user_id')->first()` de `Me\ServiceProviderAgenciesController`, et leurs pareils sous `app/Models/Concerns` et `app/Http/Controllers`) : seconde ligne invisible, ou ligne prise au hasard — né de P234.02 | fait |
| 251 | Gardes d'existence et dédoublonnages écrits sur l'e-mail seul (`where email`, `lookup*ForEmail`, `assertNoActive*`, `firstOrCreate(['email' => …])`) hors des invitations — fiches client, garants, contacts, rattachement de compte — face aux comptes et fiches créés par numéro depuis TCK-589 (`PHONE_LOGIN_ENABLED`) : doublon créé, ou contrainte heurtée en 500 — né de P234.02 et P234.03 | fait |
| 252 | Fil de messagerie et temps réel (`takussan-api/app/Services/Messaging`, `takussan-web/src/components/messages`, ADR-0128 à ADR-0130) : canaux Reverb, droits de lecture, engagements et compteurs de non-lus face à un participant retiré, suspendu ou reconnecté après une coupure | fait |
| 253 | Pont WhatsApp et SMS et liens d'action (`takussan-api/app/Services/Pont`, ADR-0132) : signature et expiration des liens, rejeu d'un même geste, message entrant rattaché au mauvais fil, échec d'envoi que l'écran ne dit pas | fait |
| 254 | Console `/super-admin` refondue (`takussan-web/src/components/admin/super`, `takussan-api/app/Services/Admin`, ADR-0142 et ADR-0144) : gestes montrés à un niveau que l'API refuse, routes de la console atteignables hors d'elle, impersonation en lecture seule et ses écritures | fait |
| 255 | Collecte et réclamations du radar (`takussan-api/app/Services/Radar`, `takussan-api/app/Jobs/Radar`, ADR-0143) : reprise d'un job interrompu, doublons d'annonces, rétention des données collectées, relances envoyées deux fois ou après un refus | fait |
| 256 | Référencement et pages de lieu (`takussan-api/app/Services/Seo`, `takussan-api/app/Services/Places`, `takussan-web/src/app/[locale]/(public)`, ADR-0141) : canoniques, `hreflang`, plan du site, indexation des pages vides et biens dépubliés encore exposés | fait |
| 257 | Listes et fiches qui partagent la règle « qui peut lire » (ADR-0138) et gestes de fiche lus sur l'API (ADR-0139) : contrôleurs et écrans restés hors des deux patrons, bouton offert puis refusé, ou geste permis que la fiche ne montre pas | fait |
| 258 | Finances et rapprochement (`takussan-web/src/components/admin/finances`, `takussan-web/src/components/admin/reconciliation`, `takussan-api/app/Services/Payments`) : totaux de l'écran face à ceux de l'API, écritures concurrentes, arrondis XOF et rapprochement rejoué | fait |
| 259 | Espace au téléphone de `/app` : clavier, feuilles du bas, barres qui s'effacent et profils d'espace (ADR-0133 à ADR-0136, `takussan-web/src/components/layout`) : pages ou formulaires hors du patron, champ masqué, focus perdu, action inatteignable à 360 px | fait |
| 260 | Coffre de documents (`takussan-api/app/Services/Documents`, `takussan-web/src/components/documents/coffre`) : droits après la fin d'un bail ou le retrait d'un membre, liens de téléchargement encore valides, fichier orphelin après une suppression | fait |
| 261 | Copilote du fil et services d'IA (`takussan-api/app/Services/Ai`, ADR-0131) : données personnelles envoyées au fournisseur, consigne injectée par un message entrant, quota et panne du fournisseur, proposition fondée sur un objet que le lecteur ne peut pas voir | fait |
| 262 | Écran resté ouvert quand le droit tombe : relectures périodiques, signaux et retours de focus qui rendent 403 ou 404 alors que React Query garde la dernière réponse (fiches de `/app`, listes, coffre de documents, sous `takussan-web/src/lib/queries` et `takussan-web/src/hooks/useApiQuery.ts`), hors du fil de messagerie : contenu encore affiché, geste offert puis refusé, aucun avis — né de P252.06 | fait |
| 263 | Compte bloqué ou supprimé face aux voies qui n'emploient ni session ni jeton d'API : liens porteurs (`GestesParLien`, `LeasePaymentLinkService`, invitations, alertes), jobs et balayages planifiés qui agissent ou écrivent en son nom, règles qui lisent le profil sans lire `users.status` (`PrimaryPropertyContact::joignable`, `AccountTokenRevoker`), hors du pont : geste encore accepté, envoi encore fait — né de P253.05 | fait |
| 264 | Routes `GET` qui écrivent hors journal de consultation et jeton (`firstOrCreate`, `updateOrCreate`, `increment`, `save` atteints depuis `index` ou `show` sous `takussan-api/app/Http/Controllers` et `takussan-api/app/Services`), sous un jeton ordinaire, un lien porteur ou sans session : ligne créée par une simple ouverture, compte faussé, écriture par un robot ou un préchargement, deux lectures simultanées en conflit — né de P254.01 | fait |
| 265 | Publication pour l'annonceur et mandat du radar (`RadarPublisher`, `RadarMandate`, `RadarMandateTakeBack`, `AdvertiserProvisioner`, `RadarPhotoReserve` sous `takussan-api/app/Services/Radar`, ADR-0079) : double publication d'un même bien, photos copiées puis transaction défaite, compte ou espace créé à moitié, reprise des biens par l'annonceur pendant qu'un visiteur réserve ou écrit, bien resté en ligne après un refus — né de l'angle 255, qui ne les a pas relevés | fait |
| 266 | Indice des prix demandés (`takussan-api/app/Services/Market/IndiceDesPrix.php`, `takussan-api/app/Http/Controllers/Public/PublicMarketIndexController.php`, `takussan-web/src/components/public/indice`, ADR-0141 § 3) : cases sous le seuil révélées par recoupement, mois figé avant ses dernières annonces ou jamais rattrapé, biens de test, doublons ou loyers à la nuit comptés, quartier fusionné ou refusé après coup, écart entre la page, l'historique et le CSV — né de l'angle 256, qui ne l'a pas relevé | fait |
| 267 | Écritures jugées sur un parent mis en corbeille : policies et services qui lisent `->property?->agency_id`, `->lease?->` ou `->booking?->` sous la portée `SoftDeletes` et rabattent leur règle sur l'auteur ou l'assigné quand le parent est nul (`MaintenanceRequestPolicy.php:441`, `DocumentPolicy.php:642`, `MediaPolicy`, `ReviewPolicy`, et leurs pareilles sous `takussan-api/app/Policies` et `takussan-api/app/Services`), hors visites et états des lieux : geste encore accepté d'un membre parti, ou refusé à l'agence en place — né de P257.01 | fait |
| 268 | Agrégats d'argent qui somment `amount` sans lire `currency` (`PortfolioMetrics`, `DashboardAgencyService`, `DashboardOwnerService`, `AgingBalanceService`, `TeamPerformanceService`, `OwnerStatementService`, `PayoutCalculator`, sous `takussan-api/app/Services`), face à un bail ou une réservation dans une autre devise que celle de l'agence, que l'API accepte : total faux, devise affichée d'office, seuil d'approbation ou relevé jugé sur une somme mêlée — né de P258.03 | fait |
| 269 | Lectures en échec que l'écran rend comme un vide ou un chargement (`useApiQuery` et `useQuery` dont ni `isError` ni `error` n'est lu, `data?.data ?? []` suivi d'un état vide, squelette gardé tant que `data` manque, sous `takussan-web/src/components`), hors des mutations de l'angle 228 : « aucun » affirmé pendant une panne, squelette sans fin, aucun « Réessayer » — né de P258.05 | fait |
| 270 | Site public au téléphone pendant la saisie : tunnel de réservation, liens porteurs (`BasDeLien`), demande de visite, filtres et dialogues (`takussan-web/src/components/bookings/BookingTunnel.tsx`, `takussan-web/src/components/lien-public`, `PropertyVisitDialog`, `FilterSidebar`, `AnonymousLeadDialog`, `ReportDialog`) face à la mesure de la fenêtre d'ADR-0133 : pied collé en `bottom: 0` ou dialogue centré resté sous le clavier, bouton d'envoi masqué, écran non abonné — né de P259.02 | fait |
| 271 | Liens porteurs dont l'objet est supprimé en douceur ou sort de l'agence (`GestesParLien`, `LeasePaymentLinkService`, favoris partagés, agenda, invitations, désinscriptions, hors du partage de document) : 500 sur une relation nulle, objet supprimé encore servi, lien que plus personne ne peut révoquer — né de P260.02 et P260.04 | fait |
| 272 | Lignes créées avant leur fichier, hors transaction (`BookingDossierService`, `KycWorkflowService`, `BankStatementController`, `PayoutMethodService`, contrôleurs de profil sous `takussan-api/app/Http/Controllers/Api/Me`), et fichiers écrits dans une transaction défaite, quand le disque des médias échoue : ligne sans fichier, doublon au nouvel essai, fichier sans ligne que `media:cleanup` ne voit pas — né de P260.06 | à faire |
| 273 | Écriture accordée à qui la lecture est refusée : dans chaque policy de `takussan-api/app/Policies`, gestes (`update`, `delete`, et abilities propres) dont une branche est plus large que `view`, dont celles qui passent `properties.user_id` à `landlordWrites` (`MaintenanceRequestPolicy.php:199,391`, `PropertyVisitPolicy.php:54`), hors parent en corbeille de l'angle 267 : agent parti, compte d'une autre agence — né de P260.01 | à faire |
| 274 | Console IA du super-admin (`AiRoleController`, `AiUsageController`, `AiDashboardController`, évaluations et catalogue de modèles sous `takussan-api/app/Services/Ai`, `takussan-web/src/components/admin/super/ai`) : chaîne de modèles acceptée mais que le job n'a pas le temps de jouer, modèle sans tarif compté à zéro face au plafond, réglage affiché différent de ce que la passerelle joue, évaluation lancée deux fois — né de P261.09 | à faire |
| 275 | Ce qu'un membre suspendu ou retiré de l'agence a émis et qui vit après lui (`TeamMemberSuspensionService`, `AgencyMemberRemovalService` face aux invitations d'équipe par `invited_by`, aux liens de partage par `created_by_id`, aux demandes de renouvellement d'invitation et aux délégations programmées), hors du compte bloqué de l'angle 263 et de l'objet supprimé de l'angle 271 : accès encore donné en son nom, rappel encore envoyé, geste que plus personne ne peut reprendre — né de P263.04 | à faire |
| 276 | Gardes tenues par une liste de chemins écrite à la main, face aux routes ajoutées depuis (`EnforceImpersonationReadOnly::REFUSED_READS`, `EnsureAgencyWritable::WHITELIST`, `ProtectedActions`, listes d'exemption des tests d'architecture sous `takussan-api/tests`), hors des trois routes de l'angle 264 : préfixe qui ne couvre plus une route de la même famille, paramètre déclaré « non rempli » qui cache une route au balayage, exemption devenue trop large — né de P264.01 et P264.02 | à faire |
| 277 | Requêtes venues d'un autre site vers les route handlers de Next (`takussan-web/src/app/api`, cookie `auth_token` et son `SameSite`) : `GET` qui efface ou écrit (`auth/session-expired`, relais d'export et de la console), `POST` sans contrôle d'origine, navigation de premier niveau sous la session de la personne — né de P264.06 | à faire |
| 278 | Phrases du front qui promettent ce que devient un numéro de téléphone (`unverifiedWarning` et ses pareilles dans `takussan-web/src/messages/fr.json`, hors de la page de réclamation du radar, politique de confidentialité, messages et relances sous `takussan-api/resources`) face à ce que rendent `PropertyContactNumbers`, `GET /api/public/properties/{slug}/contact` et les profils publics : numéro servi alors qu'on le dit caché, numéro non vérifié affiché, promesse contraire d'un écran à l'autre — né de P265.01 | à faire |
| 279 | Gestes hors du radar qui annoncent un bien « publié » ou « en ligne » alors que `PropertyObserver` l'a mis en file de modération ou refusé (`publish`, `PATCH`, actions en lot, réactivation, approbation, partage après publication, sous `takussan-api/app/Http/Controllers/Api/PropertyController.php` et `takussan-web/src/components/properties`), pour une agence `moderation_required` ou jamais vérifiée : succès affiché à tort, lien partagé qui rend 404, lot à moitié refusé sans le dire — né de P265.03 et P265.05 | à faire |
| 280 | Guides publics (`takussan-web/content/guides/fr` et `en`) : phrases qui décrivent ce que fait Takussan (sens de « Agence vérifiée », mise en ligne avant la première vérification, espace du bailleur, réservation à la nuit, renvoi vers l'indice des prix) face au code qui les tient, et écart entre les deux langues : promesse que le produit ne tient pas ou plus, sous une page signée et citée — né de P266.04 | à faire |
| 281 | Écrans de préparation face à l'écriture qui les suit (`GET /api/payouts/preparation`, `leases/defaults`, `leases/contract-preview`, `suggested-providers`, suggestions du rapprochement bancaire sous `takussan-api/app/Services/Accounting`) : ligne proposée par une requête, refusée par une autre règle à l'enregistrement (statut, agence, bailleur, date), ou acceptée sans avoir été proposée, hors du bien supprimé de P267.01 — né de P267.01 | à faire |
| 282 | Balayages planifiés dont la boucle n'isole pas un élément en échec (`EscalateUrgentMaintenanceJob`, `ApplyLateFeesJob`, `SendLeasePaymentReminders`, `ExpireEndedLeasesJob`, `ProcessRoleDelegationsJob`, `RemindDuePayouts`, et leurs pareils sans `try` sous `takussan-api/app/Console/Commands` et `takussan-api/app/Jobs`), hors de l'envoi des relevés de P268.02 et des écritures concurrentes de l'angle 229 : un bail ou un compte qui lève prive toutes les agences suivantes, marque posée avant l'envoi qui l'écarte de la reprise — né de P268.02 | à faire |
| 283 | Réglage d'argent d'une agence changé alors que des pièces sont ouvertes (`commission_rate`, `default_tax_rate`, `payout_approval_threshold`, jour de versement, pénalités, sous `takussan-api/app/Services/Payout`, `Lease` et `Model`), hors de la devise de P268.04 et des PDF de l'angle 140 : loyer déjà encaissé, relevé d'un mois passé ou reversement en attente jugés au réglage du jour, face à ce que promet l'écran de réglage — né de P268.04 | à faire |
| 284 | Composants qui montrent un squelette tant qu'une lecture est `isLoading` et dont l'enfant, monté ensuite, relit la même clé (parents d'aiguillage et de préchoix sous `takussan-web/src/components`, fiches ouvertes depuis une liste), hors du bail de P269.01 : lecture en échec relancée à chaque montage, enfant démonté puis remonté, requêtes sans fin et saisie perdue — né de P269.01 | à faire |
| 285 | Écritures dont le corps dépend d'une lecture en échec (formulaires de réglages et de fiche montés sur leurs valeurs par défaut quand la lecture manque, `?? 0`, `length === 0` ou `?? false` envoyés à l'API, sous `takussan-web/src/components`), hors des écrans de l'angle 269 : réglage écrasé, drapeau posé à tort, liste remplacée par une liste vide — né de P269.02 et P269.08 | à faire |
| 286 | Pages et mises en page serveur qui avalent une lecture en échec (`.catch(() => null)`, `.catch(() => [])` sous `takussan-web/src/app`, dont `agency/billing`, `settings/agency/upgrade`, `owners/[id]`, `onboarding`), hors des lectures du navigateur de l'angle 269 : absence affirmée, choix ou geste caché, donnée initiale vide tenue pour fraîche par React Query — né de P269.12 | à faire |
| 287 | Échecs dits par un toast seul pendant qu'un dialogue, une feuille ou un panneau reste ouvert (`toast.add` de type `error` sous `takussan-web/src/components`, hors du contact sans compte de P270.03 et des erreurs non rattrapées de l'angle 210) : raison du refus partie avant d'être lue, toast annoncé ou atteint ou non quand le reste de la page est inerte, champ fautif jamais désigné — né de P270.03 | à faire |
| 288 | Téléphone couché et tablette, de 768 à 1024 px de large ou 390 px de haut (`/app`, site public, `takussan-web/src/app/globals.css`, seuils `md` et `lg` lus par `useMatchesMedia`), hors du clavier de P270.06 : barres et en-têtes collés qui mangent la hauteur, panneau ou assistant sans place pour son contenu, seuil CSS et seuil JavaScript qui se contredisent — né de P270.06 | à faire |


---

## Angle 1 — Recherche d'un bien

*Exploré le 2026-10-15 vers 0 h 30. Les trois 🔴 ont été relus contre le code par la session ; les
chiffres « mesurés » viennent de l'agent, sur la base et l'index Meilisearch de développement.*

## Angle 2 — Performances des requêtes

*Exploré le 2026-10-15 vers 0 h 45, sur la base de développement : `EXPLAIN` sans `ANALYZE` et
catalogue `pg_index`. Les deux 🔴 ont été relus contre le code par la session.*

Déjà sain (mesuré ou lu) :
- toutes les colonnes `agency_id` sont indexées ;
- `staleTime` vaut 5 min par défaut (`takussan-web/src/lib/query-client.ts:18`) ;
- les ressources utilisent `whenLoaded`.

## Angle 3 — Isolation entre agences et autorisation

*Exploré le 2026-10-15 vers 0 h 50, en lecture du code (aucune requête envoyée). Les trois 🔴 ont
été relus contre le code par la session.*

Ce qui tient (lu) :
- les listes de biens, baux, factures, reversements, contacts et documents ;
- `ResolveActiveProfile` refuse un profil non actif ;
- `PayoutMethodPolicy` et `MediaPolicy` ;
- la route privée signée `media.private.show` ;
- les proxys BFF à segments filtrés (`cheminAmont`).

## Angle 4 — Argent : montants, devises, arrondis, factures, paiements

*Exploré le 2026-10-15 vers 0 h 55, en lecture (et une mesure jsdom). Les quatre 🔴 ont été relus
contre le code par la session.*

**Ce qui tient** (lu) :
- la conversion ×100 est faite une seule fois, puis re-divisée par Wave et Orange Money (`PaymentGatewayService.php:215`, `WaveDriver.php:48`, `OrangeMoneyDriver.php:55`) ;
- la numérotation des factures est sérialisée sur la ligne de l'agence, avec un index unique en dernier recours (`InvoiceNumberAllocator.php:36-58`) ;
- les reversements verrouillent leurs pièces (`PayoutService.php:414-473`) ;
- un webhook rejoué n'est pas recompté.
- Mesure (2026-10-25, ece5a91ea, humain) : validation du porteur en bloc (2026-10-25) sur la re-vérification de la session à c35c20d16 ; statut précédent : « retenu · à valider — V1 : montant d'une restitution de caution ; porteur (2026-10-15) : plus tard, après P13.01 ».
- Mesure (2026-10-25, b4d905cd3, humain) : implémentée puis retirée avant fusion par la session, car la décision est inapplicable telle quelle. Aucun chemin n'écrit d'échéance `deposit` : `generateSchedule` (`LeaseService`) n'écrit que des loyers, et `POST /leases/{id}/payments` refuse `deposit` depuis TCK-1920 (`lease_payment.type_from_schedule`). La « caution encaissée » des rapports vaut donc 0 pour tout bail créé dans l'application. Bornée à elle, la restitution refusait toute caution en 422. Reste au porteur : (a) l'échéancier écrit l'échéance de caution à l'activation, et la borne s'applique ensuite ; (b) la borne ne vaut que pour un bail qui porte une échéance `deposit`, avec repli sur `deposit_amount` ; (c) garder la restitution actuelle. Recommandation de la session : a.
- Mesure (2026-10-25, b9c58e007, humain) : décision du porteur (2026-10-25) sur le constat de la session (aucun chemin n'écrit de paiement `deposit` : `generateSchedule` n'écrit que des loyers, la saisie manuelle refuse `deposit` depuis TCK-1920, la borne seule refuserait toute restitution) : l'échéancier écrit l'échéance de caution à l'activation ; statut précédent : « validé — validation du porteur (2026-10-25) : la restitution d'une caution est bornée à la caution réellement encaissée (Σ des échéances `deposit` payées − déjà rendu − retenue vivante), la définition qu'emploient déjà les rapports ».
- Mesure (2026-10-25, 21043302e, implementeur) : re-mesuré sur 0553e6c38 — l'activation n'écrivait aucune ligne `deposit` (`DepositInstalmentScheduleTest`, 5 rouges sur 7) → `LeaseService::writeDepositInstalment` écrit l'échéance `deposit` de `deposit_amount`, due à `start_date`, à toute génération de l'échéancier (activation, renouvellement, bouton), sauf bail sans caution, renouvellement (la caution est celle de la chaîne) et ligne `deposit` non annulée déjà posée ; la borne de TCK-2340 est reprise (min(`deposit_amount`, Σ `deposit` payées) − rendu − retenue, refus `deposit_refund.not_collected`), encaissé et rendu lus sur la chaîne de renouvellements. Vérifié : `DepositInstalmentScheduleTest` (activation, sans caution, renouvellement, régénération, douze loyers d'un bail sans fin, `mark-paid` puis restitution, paiement Wave et balance âgée) et `DepositRefundBoundedToCollectedTest` (19 tests) ; 8 ablations, chacune rouge (1 à 6 tests) puis remise ; 20 classes voisines vertes. Aucune reprise des baux déjà activés (ADR-0039, amendement du 2026-10-25 sur la caution).
- Mesure (2026-10-25, 493cae8b7, implementeur) : compléments demandés par la session — `SendLeasePaymentReminders` écarte l'échéance `deposit` (aucun texte de relance de caution) et `LeaseExitScheduleService::cancelAfterExit` annule celle encore due (`pending`, `late`, `failed`) à la résiliation immédiate et à la confirmation d'une résiliation anticipée, sauf engagée (réglée en partie, checkout ouvert), sans refuser la sortie. Vérifié : `SendLeasePaymentRemindersTest` et `LeaseExitScheduleTest` (3 rouges avant correctif, 24 verts après) ; 3 ablations (filtre de relance, annulation, garde « engagée »), chacune rouge puis remise ; 7 classes voisines vertes (relances, résiliation anticipée).

## Angle 5 — Jobs planifiés et files

*Exploré le 2026-10-15 vers 1 h 05, par lecture, avec une mesure sur `scheduled_task_runs` en dev. Aucun
défaut avéré : ce sont des risques, dont trois coûtent cher le jour où ils se produisent.*

## Angle 6 — Texte affiché par l'API et i18n fr/en/wo

*Exploré le 2026-10-15 vers 1 h 15, par lecture et par scripts node en lecture seule. Les six 🔴
ont été relus contre le code par la session ; le premier est mesuré (`route:list`).*

## Angle 7 — Accessibilité du front (WCAG 2.2 AA)

*Exploré le 2026-10-15 vers 1 h 25. Les ratios ont été calculés par script depuis `globals.css`, et
la session en a recalculé un (pastille de prix : 3,14:1). Les cinq 🔴 ont été relus contre le code.*

Sain (vérifié par l'agent) :
- `lang` de `<html>` et des fragments ;
- toasts en région `aria-live` ;
- `h1` unique sur les pages principales ;
- cibles tactiles ;
- aucun bouton-icône sans nom ;
- connexion et assistant de publication.

## Angle 8 — Parcours sur téléphone

*Exploré le 2026-10-15 vers 1 h 35, par lecture et comptage ; aucun rendu réel. Les deux premiers
🔴 ont été relus contre le code par la session, y compris dans le code de Next.*

Sain (vérifié par l'agent) :
- `tel:`, WhatsApp et `navigator.share` sont présents ;
- les cartes Leaflet sont chargées en différé ;
- les actions au survol sont gardées par `pointer-fine:` ;
- les coques sont en `h-dvh` ;
- l'authentification pose ses `autoComplete`.

## Angle 9 — Pages publiques : SEO et partage

*Exploré le 2026-10-15 vers 1 h 45. Par lecture, et par `curl` en local et sur www.takussan.com
(15 requêtes au plus). La session a relu les deux 🔴 : `git rev-list` et `curl` refaits sur la
production.*

Correct (mesuré ou lu) :
- canoniques et `hreflang` absolus, avec `x-default` ;
- `noindex` sur les pages privées ;
- `robots.ts` ;
- 404 réel pour un slug inconnu ;
- bien retiré en 200 `noindex, follow`, par choix (TCK-598) ;
- `next/image` avec `sizes` et `priority` ;
- `alt` traduits ;
- `remotePatterns` R2 ;
- canonique propre malgré les `utm_*`.

## Angle 10 — Médias : tailles, conversions, disques, nettoyage

Les deux 🔴 ont été relus par la session dans le code : le `catch` de `PropertyMediaController::store`, `FileAdder::processMediaItem` (la ligne est enregistrée avant la copie et la conversion), et l'absence de toute règle `dimensions:` dans `app/Http`.

Angles voisins : mémoire et `--timeout` de `worker-media` face aux originaux de 48 Mpx ; contenu réel de `storage/media-library/temp` en préproduction ; facture Transformations et R2 au tableau de bord Cloudflare.

## Angle 11 — Notifications : doublons, préférences, échecs

Les trois 🔴 ont été relus par la session dans le code :
- `AuthController::register` crée l'utilisateur sans `preferred_language`, et `NotificationService.php:89` lit `preferredLocale()` ;
- `AgentInvitationService.php:84` appelle `send()` depuis son propre `DB::transaction`, et `InvitationMailable` n'implémente pas `ShouldQueue` ;
- `SmsRouterDriver::deferAll()` (l. 214) remet le texte rendu à `SendDeferredSmsJob`, qui n'implémente que `ShouldQueue`.

## Angle 12 — Tests : zones non gardées, tests verts sans leur code

Les trois 🔴 ont été relus par la session dans le code :
- `PaymentGatewayInitiateTest.php:187-204` n'asserte qu'un `assertOk()`, sous un `Http::fake` Wave qui répond 200 à toute clé ;
- `AccountDeletionRequestTest.php:151-168` ne crée qu'un bail actif ;
- le seul test qui envoie `X-OM-Signature` (`PaymentDriverTest.php:131-150`) envoie une signature valide, et aucun test PHP ne contient « om-signature ».

**Ce sont des tests qui manquent, pas des défauts de production** : le code gardé est juste aujourd'hui. Le 🔴 dit qu'une régression passerait la CI au vert. Aucune ablation n'a été faite : c'est l'angle 40.

## Angle 14 — Observabilité : ce qu'on ne verrait pas en production

Les deux 🔴 ont été relus par la session dans le code :
- `AlertRuleService.php:76` appelle `SendAdminAlert::dispatch()` sans `onQueue`. `SendAdminAlert` n'implémente que `ShouldQueue` et ne déclare aucune file, donc `default`. Dans `compose.api.yml:55`, seul le `worker` consomme `default`.
- `HealthcheckService.php:139-143` : la sonde `scheduler` n'a pas de `status`, et le statut global ne prend en compte que les autres sondes. Dans `compose.api.yml`, seul `api` déclare un healthcheck (l. 44).

## Angle 13 — Code mort et doublons

Les cinq 🔴 ont été relus par la session dans le code, et les routes relevées par `php artisan route:list --json` :
- `POST api/leases/{lease}/payments/generate-schedule` existe, et `api/leases/{id}/generate-schedule` n'existe pas ;
- aucune route ne contient `attach` ;
- aucune route `api/customers/{customer}/documents` ;
- `POST api/lease-payments/{payment}/mark-paid` existe, et le front n'appelle que `…/late-fee/mark-paid` ;
- `PaymentController::store` transmet `status` et `paid_at`, puis `authorizeLeaseManage` admet le locataire.

L'angle a trouvé des **fonctions cassées par un contrat rompu** plus que du code mort au sens strict. C'est l'objet de l'angle 45.

## Angle 15 — Parcours d'une agence neuve

Les trois 🔴 ont été relus par la session dans le code :
- `CustomerService::findOrCreateFromUser` (l. 33-48) crée la fiche avec `agency_id = $user->agency_id` et `added_by_id` = le candidat, et `linkUser()` n'a aucun appelant ;
- `LeaseSignatureService.php:55` refuse un locataire sans `user_id` ;
- seuls `AgentProfileController` et `OwnerProfileController` mentionnent `metadata.kyc` ;
- dans `AgencyConfigForm.tsx`, la case `moderation_required` (l. 401-423) est rendue avant le bloc `individual ? null` (l. 497) ;
- `/app/agency/moderation/properties` exige `agence: 'standard'` (`pages-admin.ts:93-94`), et `PropertyObserver` (l. 120-140) n'exempte personne.

## Angle 16 — Listes internes sur un modèle `Searchable`

Les deux 🔴 ont été relus par la session dans le code :
- `YearOfActivitySeeder::SEARCHABLE_MODELS` (l. 123-127) ne contient que `Property`, `Document` et `Message` ;
- les cinq requêtes du front (`customers.ts:91`, `maintenance.ts:111`, `documents.ts:75`, `super-admin.ts:102`, `admin-users.ts:60`) envoient `sort` avec `'-created_at'` comme valeur de repli ;
- le docblock de `HasQueryBuilder.php:150-160` confirme que `defaultSorts()` ne fait rien dès qu'un `sort=` explicite est présent.

⚠ Les comptes d'index ont été pris sur le Meilisearch brew (port 7700) que vise `takussan-api/.env`, alors que la base est celle de docker (5433). C'est le piège D-48 : les nombres décrivent ce poste, pas un environnement déployé.

## Angle 17 — Qualité des adresses : référentiel ou texte libre

*Exploré le 2026-10-15 sur `pre-dev` c8f7f127, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent : `GeoAddressCanonicalizer`, `GeoNeighborhoodResolver`, `GeoAddressRules`, `GeoAddressAttacher`, `GeoReferentialLoader`, les trois FormRequests d'adresse, `ChampsLieu.tsx`, `combobox.tsx` et les seeders. Les comportements des entrées P17.01 et P17.02 ont été établis par un test temporaire (`tests/Feature/Geo/`, retiré), charge `3.22 3.28 2.35` sur 8 cœurs. Les comptes viennent de la base docker (5433), en `SELECT` : ils décrivent un environnement seedé, pas la production. Le formulaire est déjà branché sur le référentiel (TCK-633, ADR-0062) : l'angle relève ce qui lui échappe encore.*

## Angle 18 — Statistiques Boost face aux robots, aux rendus serveur et aux revalidations

*Exploré le 2026-10-15 sur `pre-dev` 6c8a08b0, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : `BoostStatsRecorder`, ses trois appelants, `boosts:tick`,
la console super-admin, et côté front l'accueil, la recherche et le compteur de vue. Une mesure par
un test temporaire, retiré depuis, sur la base de test et le Meilisearch du conteneur (charge
2,85 / 2,43 / 2,13 sur 8 cœurs). La production et la préproduction n'ont pas été lues : aucun
volume réel de robots n'est connu. Le double appel de la recherche après un changement de filtre et
les 304 ETag sont déjà décrits par P01.04, et ne sont pas repris ici.*

## Angle 19 — Rétention des tables qui grossissent

*Exploré le 2026-10-15 sur `pre-dev` 8ebb0cc3, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : `routes/console.php`, `config/activitylog.php`, la
commande `activitylog:clean` du paquet, `AccountDeletionService::anonymize`, `User::getActivitylogOptions`,
`ActivityLogExporter`, `ScheduledRunRecorder`, `ScheduledTaskInspector`, `NotificationController`,
TCK-537, ADR-0044 § 4 et `privacy.ts` § 6. Volumes lus en `SELECT` sur la base de développement
(port 5433) : une base de dev, alimentée par les seeders et un planificateur qui ne tourne pas en
continu ; elle ne dit rien des volumes de préproduction, qui n'ont pas été lus. Un test temporaire,
retiré depuis, sur la base de test (charge 3,34 / 3,11 / 2,67 sur 8 cœurs). Ce qui touche la purge
du journal d'activité elle-même est déjà porté par TCK-537 et P02.11 : les entrées ci-dessous n'y
ajoutent que des faits neufs.*

## Angle 20 — Nombre réel de requêtes SQL par écran

*Exploré le 2026-10-15 sur `pre-dev` ccabd662, par l'explorateur. Mesure par un test temporaire,
retiré depuis : pour chaque liste, l'appel exact du front (champs, `include`, tri, `per_page`, lus
dans `takussan-web/src/lib/queries/*.ts`) est joué par un admin d'agence sous
`DB::enableQueryLog()`, à 2 lignes puis à 12, après un appel d'amorce. Les requêtes en plus sont
attribuées par `debug_backtrace` à leur ligne de `app/`. Charge relevée avant : `vm.loadavg`
2,57 sur 8 cœurs. Tout a été relu par l'explorateur, sans sous-agent. Limites : base de test
`RefreshDatabase`, une ligne de chaque liste a son bien, son client et sa photo propres (le pire
cas, pas la moyenne) ; les listes passées par `filter[search]` et la recherche publique n'ont pas
été mesurées (Scout coupé dans la suite) ; un appel HTTP mesuré n'est pas un écran entier, qui en
fait parfois plusieurs (voir P02.08, P02.10).*

Déjà sain (mesuré, 2 puis 12 lignes) : `GET /api/property-visits` 17 → 17 requêtes,
`GET /api/contact-leads` 23 → 23, `GET /api/invoices` 13 → 13 ; la fiche publique
`GET /api/public/properties/{slug}` 18 requêtes avec 1 photo, 19 avec 10 photos et 5 documents
publics ; `GET /api/auth/me` 12 requêtes pour un admin d'agence. La liste pro des biens, le tableau
de bord, les membres d'agence et les signalements d'avis ont déjà leur budget gardé par un test
(`PropertyIndexQueryBudgetTest`, `DashboardQueryBudgetTest`, `AgencyMembersQueryCountTest`,
`ReviewFlagsQueryCountTest`).

## Angle 21 — Données personnelles d'un `User` sorties par `include=`

*Exploré le 2026-10-15 sur `pre-dev` 6e43fe24, par l'explorateur. Tout a été relu par
l'explorateur, sans sous-agent. Mesures par trois tests temporaires (`tests/Feature/Tmp/`), retirés
depuis : base de test `RefreshDatabase`, appels HTTP sous `Sanctum::actingAs`. Charge relevée avant
chaque passage : `vm.loadavg` 1,54 à 1,71 sur 8 cœurs. Le schéma de `users` a été lu en `SELECT`
sur `information_schema.columns` de la base de développement. Constat de cadrage : les trois
relations de l'intitulé ne sortent pas de `User` brut. `Booking.customer` est une fiche `Customer`
rendue par `CustomerResource`, et `Lease.landlord` et `Payout.landlord` ne sont jamais émis
(P21.05). Les ressources qui projettent un `User` champ par champ (`PayoutResource`,
`MaintenanceRequestResource`, `CommissionEntryResource`, `PropertyContactLeadResource`,
`KycDossierResource`) ont été relues. Les fuites mesurées passent par les contrôleurs qui rendent
le modèle brut. Le périmètre d'agence de `/api/users` relève de P03 (« `include=…Profiles` ») et
n'est pas repris ici.*

## Angle 22 — FormRequests sans autorisation propre, et règles d'autorisation dans les services

*Exploré le 2026-10-15 sur `pre-dev` 0b57251a, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent. Le balayage des FormRequests et des méthodes de contrôleur qui les reçoivent est un script jetable (Node, hors du dépôt) : il apparie par nom court de classe, et `UpdateIntegrationRequest` existe deux fois (`Api/` et `Api/Admin/`), donc un faux « aucune » au moins ; ses comptes sont un relevé, pas un inventaire. Les codes de réponse viennent de deux tests temporaires (`tests/Feature/TmpExplo/`, retirés), charge `2.31 1.95 1.76` puis `2.68 2.17 1.87` sur 8 cœurs, base de test propre au processus. P03.05 couvre déjà l'inversion 422/403 sur dix endpoints ; cet angle en mesure l'étendue réelle et ce qui échappe à la garde qu'il propose.*

Ce qui tient (lu ou mesuré) :
- les neuf FormRequests de `Api/Admin/` rendent `true`, mais `php artisan route:list --path=api/admin -vv` montre `EnsureSuperAdmin` sur chacune des routes `api/admin/*` : le refus précède la validation ;
- les capacités jugées sans contexte dans `LeasePolicy` (`can('leases.terminate')`, `can('leases.rent_review')`…) le sont sur l'agence du profil actif (`AppServiceProvider.php:782-800`), et `isStaffOf()` exige déjà que cette agence soit celle du bail (`BasePolicy.php:108-117`, `MembershipCapabilityResolver.php:450-458`) : pas d'écart entre agences ;
- `StoreAgentAbsenceRequest`, `StoreAgentHandoverRequest`, `RejectQuoteRequest`, `SubmitQuoteRequest` étendent `FormRequest` mais délèguent à une policy dans `authorize()`.

## Angle 23 — Lectures de données personnelles sans step-up, face à `REFUSED_READS`

*Exploré le 2026-10-15 sur `pre-dev` 69360e19, par l'explorateur. Tout a été relu par
l'explorateur, sans sous-agent. Mesures par un test temporaire (`tests/Feature/TmpExplo/`), retiré
depuis : base de test `RefreshDatabase`, session d'impersonation ouverte par le trait
`SessionsDImpersonation`, comme le BFF. Charge relevée avant le passage : `vm.loadavg` 1,65 sur
8 cœurs. Inventaire des `GET` par `php artisan route:list --method=GET --json` (294 routes),
filtré sur documents, médias, KYC, versements, jetons, liens et exports. Comptes de la base de
développement lus par `tinker` en `SELECT` : aucune fiche client ni caution n'y porte de
`id_number`, aucun `Document` de profil n'y existe. Les ordres de grandeur réels ne sont donc pas
mesurés. Relu et trouvé conforme : flux iCal importés (hôte seul), moyens de versement côté agence
(masqués), export CSV des clients (sans `id_number`), demandes de passage en agence (masquées),
pièces des dossiers KYC d'agence (refusées sous impersonation, journalisées). La lecture en clair
des comptes de versement sous impersonation est déjà en P03 (« Sous impersonation, l'opérateur lit
en clair les comptes de reversement de la cible ») et n'est pas reprise.*

## Angle 24 — Crédits et Boost : idempotence des achats, remboursements, ce que voit l'espace

*Exploré le 2026-10-15 sur `pre-dev` afc07775, par l'explorateur. Tout a été relu par
l'explorateur, sans sous-agent : `CreditLedger`, `BoostPurchaseService`, `BoostLifecycle`,
`WelcomeCreditService`, `CreditExpiryNotifier`, `BoostsTick`, les contrôleurs `Credits/` et
`AdminCreditWalletController`, `PropertyBoostPolicy`, l'ADR-0061 et, côté front, `BoostDialog`,
`BoostButton`, `CreditsPanel` et `components/boost/api.ts`. Mesures par deux tests temporaires
(`tests/Feature/TmpExplo/`), retirés depuis : base de test `RefreshDatabase`, catalogue initial
d'ADR-0061 § 6. Charge avant les tests : `vm.loadavg` 1,35 sur 8 cœurs. **La moitié « Lemon
Squeezy » de l'intitulé est sans objet** : aucun achat de crédits n'existe (`CreditLedger::grant()`
refuse l'origine `purchase`, `CreditLedger.php:45-47` ; `CreditLotOrigin.php`), et ADR-0061 § 11
prévoit la phase 2 par Wave ou Orange Money, non par Lemon Squeezy. La devise et le montant des
paiements Lemon Squeezy sont déjà en P04 (« Lemon Squeezy ignore la devise du payable », « La garde
de sous-paiement ne s'applique pas à Lemon Squeezy… »). Relu et trouvé conforme : verrou de l'espace
avant la lecture des lots (`spend`), réclamation des clôtures par `UPDATE … WHERE status IN (live)`,
offre de bienvenue par `insertOrIgnore` sur deux index, préavis réclamé par lot, délai de Remontée
(un second achat immédiat rend 422). La pause et la reprise non réclamées sont déjà en P05 et ne
sont pas reprises.*

## Angle 25 — Rapprochement bancaire quand une pénalité est incluse dans l'encaissement

*Exploré le 2026-10-15 sur `pre-dev` bdb71428, par l'explorateur. Tout a été relu par l'explorateur
lui-même, sans sous-agent : `ReconciliationMatcher`, `ReconciliationManager`, `PaymentSearchService`,
`MatchBankStatementJob`, `LateFeeSettlement`, `LeasePaymentService::markPaid` et les parties de
`PaymentGatewayService` qui figent le montant (`recordInitiation`, `markManualSettlement`,
`supersedeOpenCheckout`, `amountDue`). Mesures par un test temporaire (`tests/Feature/Tmp/…`, retiré),
bâti sur `Tests\Support\LeaseDueFixture` (échéance de 150 000, pénalité de 7 500) et lancé seul,
`load average` 1,44 / 1,99 / 2,30 sur 8 cœurs, base de test propre au processus. Non mesuré : un
relevé réel (D-67), et ce que le front affiche d'une suggestion.*

## Angle 26 — PDF : quittances, contrats, factures

*Exploré le 2026-10-16 sur `pre-dev` 5fa8aefe, par l'explorateur, sans sous-agent. Relus par
l'explorateur : les sept gabarits de `resources/views/pdf/`, `DocumentPdfService`,
`DocumentPdfController`, `PaymentReceiptPdf`, `CurrencyDirective`, `CurrencyFormatter`, les
créateurs de factures et le diff de la PR #453 (P04.01, ouverte). Les rendus sont mesurés en HTML
par `view(…)->render()` dans `tinker`, sur la base de développement en lecture ou sur un modèle non
enregistré : ni le moteur PDF ni la locale `fr` d'une requête n'ont joué (la CLI est en `en`,
d'où « May 2026 », déjà porté par P06.03). Déjà couverts et non repris : la langue des PDF (P06.03),
l'arrondi au centime à la création (P04.08), la devise par défaut d'une facture (P04, « Devise
forcée »).*

## Angle 27 — Routeur SMS : double envoi sur un timeout suivi d'un repli

*Exploré le 2026-10-16 sur `pre-dev` b57126b7, par l'explorateur. Relu par l'explorateur lui-même :
`SmsRouterDriver`, les trois pilotes, `SmsChannel`, `SendDeferredSmsJob`, `config/sms.php`,
`routes/api/sms-webhooks.php`, `CloudApiWhatsappDriver`, TCK-102 et `docs/integrations/sms.md`. Aucun
sous-agent. Mesures par un test temporaire (retiré) sur `SmsRouterDriver` avec `Http::fake`, charge
1,40 / 1,71 / 1,88 sur 8 cœurs. Ce qu'un fournisseur réel fait d'une requête coupée par le timeout,
et le format réel d'une réponse Mtarget à plusieurs numéros, ne se mesurent pas depuis le poste.*

## Angle 28 — Cache des pages publiques par langue

*Exploré le 2026-10-16 sur `pre-dev` aa45a57f, par l'explorateur, seul (aucun sous-agent). Relu : les
lectures partagées du front (`public-property.ts`, `facettes.ts`, `sitemap-catalogue.ts`, route BFF
`api/maintenance/status`), `apiFetch` (`api.ts:99-138`), la clé du cache de données de Next 16.3.1
(`node_modules/next/dist/server/lib/incremental-cache/index.js:213-290` : les en-têtes de la requête
entrent dans la clé, `Accept-Language` compris), et toutes les réponses de l'API qui portent un
`Cache-Control: public` (`grep -rn "Cache-Control\|cache.headers" routes app/Http`). Ce qui tient sans
défaut, et n'a donc pas d'entrée : la fiche (`getProperty`) passe la langue en `Accept-Language`, que la
clé de Next sépare ; les domaines de facettes et le sitemap ne portent aucun libellé ; `discovery` émet
`Vary: Accept-Language, Authorization`, gardé par `CataloguePublicCacheTest` ; `search` est en
`no-cache` + ETag calculé sur le corps ; `/api/enums/{key}` et `/api/maintenance/status` rendent les
trois langues dans un même corps ; le cache Laravel `search:suggest:types:{locale}` porte la langue.
Mesures par tests temporaires, retirés, sur la base de test ; charge 1,69 sur 8 cœurs. Le
comportement d'un cache partagé (Cloudflare, Traefik) devant `api.takussan.com` n'a pas été observé.*

## Angle 29 — Langue des destinataires sans compte

*Exploré le 2026-10-16 sur `pre-dev` 39b5fd85, par l'explorateur, seul (aucun sous-agent). Relu :
`InvitationService` (`send`, `deliver`, `remindPending`, `preferredLocale`), les quatre services
d'invitation par rôle et la cooptation super-admin, `InvitationMailable`, `ContactSansCompte` et ses
sept appelants, `NotificationService::send()` pour un contact, `PropertyVisitController::store`,
`ContactLeadService`, `RecordPublicSearchAlert`, `Application::setLocale()` du framework, et côté
front `apiRequest` (`api.ts:620-665`) et les actions publiques de `actions/property.ts`. Ce qui tient
sans défaut, et n'a donc pas d'entrée : la demande de contact et la demande de visite publiques
enregistrent la langue de la page (`apiRequest` la transmet en `Accept-Language`, repli serveur
`getLocale()`), et leurs envois la relisent ; l'abonné aux alertes publiques porte sa `locale`
validée (`AlertSubscriber implements HasLocalePreference`) ; l'avis à l'ancien numéro prend la
langue du compte. Mesures par test temporaire, retiré, sur la base de test ; charge 1,72 sur
8 cœurs. La valeur d'`APP_LOCALE` en préproduction n'a pas été lue (hors du poste) : `.env.example`
déclare `fr`, `config/app.php:83` replie sur `en`.*

## Angle 30 — Équipements du catalogue : traduction par slug, renommage et fusion

*Exploré le 2026-10-16 sur `pre-dev` 11df6a87, par l'explorateur, seul (aucun sous-agent). Relu :
`TagCatalog`, `TagProposals`, `TagModeration` (`renommer`, `fusionner`), `TagController::index`
et `update`, `GeoReferentialController::amenities`, `PropertyResource` (bloc `tags`),
`Property::toSearchableArray` et `config/scout.php`, ADR-0062 § 7 ; côté front
`libelle-equipement.ts` et son test, `libelle-equipement-par-nom.ts`, `ChampEquipements`,
`combobox.tsx`, `PropertyAmenities`, `amenity-icons.ts`, `compare-rows.ts`, `CustomerTagPicker`,
`CustomerListFilters`. Ce qui tient, et n'a pas d'entrée : les six écrans publics et le formulaire
traduisent les équipements du catalogue par leur slug, une proposition en attente reste telle que
saisie, et un test rougit sur un équipement sans ses trois traductions ; l'API n'émet aucun nom
d'équipement dans un e-mail, un SMS ou un PDF (`grep tags` sur `app/Mail`, `app/Notifications`,
`resources/views` → rien). Mesures : un test temporaire, retiré, sur la base de test (charge 2,33
sur 8 cœurs) ; `SELECT` et `Property::search()` en lecture par `tinker` sur la base et l'index de
développement (35 équipements approuvés, 1 proposition, 802 documents indexés). Rien n'a été lu en
préproduction : on ne sait pas si un équipement du catalogue y a déjà été renommé ou fusionné.*

## Angle 31 — Passage axe au navigateur sur les parcours publics

*Exploré le 2026-10-16 sur `pre-dev` 7abe36d, par l'explorateur. Tout a été lancé et relu par
l'explorateur lui-même, sans sous-agent. Montage : `next dev` de l'arbre de l'explorateur (port
3199) devant un **faux API** local qui rend des réponses réelles, prises une fois en lecture dans
le processus (`tinker`, `CACHE_STORE=array`, `Request::create` en `GET` sur la base de dev) ; Chrome
sans tête piloté par CDP, `axe-core` 4.13.0 du `node_modules` du front injecté, règles `wcag2a`,
`wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` et `best-practice`, à 1280 et 390 px. Pages passées :
accueil, recherche, fiche bien, index et fiche d'agence, index des agents, comparateur, favoris,
mentions légales, les cinq pages `/auth/*`, `/invitations/accept`, `/maintenance`. **Limites** :
l'API réelle n'a pas tourné (elle aurait écrit dans la base de dev : compteur de vues, jetons de
connexion), les photos de la base de dev sont absentes, et **l'espace connecté (`/app`) n'a pas été
passé** : il demandait de relancer le faux API, et la garde refuse l'arrêt d'un processus. Le
contraste n'est pas tranché par axe : il rend `color-contrast` « incomplete » sur 631 nœuds de
l'accueil et 104 de la recherche, tous « overlapped by another element » — le lien étiré
`a.absolute.inset-0` de `LienDeCarte` couvre chaque carte (mesuré par `elementsFromPoint`). Un
calcul maison sur les styles calculés s'est trompé sur le texte posé sur photo : aucun constat de
contraste n'en est tiré. Sous `prefers-reduced-motion: reduce` émulé, l'accueil ne garde aucune
animation (mesuré), rien n'est donc ajouté à P07.11.*

## Angle 33 — Poids JS des routes publiques

*Exploré le 2026-10-17 sur `pre-dev` eb6aee73, par l'explorateur, seul (aucun sous-agent). Deux
`next build` de production (Turbopack, `takussan-web/`, charge 6 à 11 sur 8 cœurs : les temps ne
valent rien, les octets si), l'un sur l'arbre tel quel, l'autre avec `<ChatWidget />` remplacé par
`() => null` dans `src/app/layout.tsx` (ablation, retirée depuis). Le JS initial d'une route est
l'union des `entryJSFiles` de son `page_client-reference-manifest.js` (racine, frontières d'erreur,
layouts, page ; `global-error` intégré exclu) et des `rootMainFiles` de `build-manifest.json`,
compressés en gzip niveau 9 par Node ; les polices viennent de `.next/server/next-font-manifest.json` ;
l'attribution par paquet vient de `next experimental-analyze -o`. **Le réseau 3G n'a pas été
simulé** : `next start` demande l'API (absente pendant le passage), et la charge RSC du document
(dictionnaire, ADR-0022) n'est pas comptée ici. Les durées citées sont des calculs, pas des mesures.*

## Angle 34 — Plan de bascule de la phase F côté SEO

*Exploré le 2026-10-17 sur `pre-dev` dfff1f69, par l'explorateur, seul (aucun sous-agent). Tout est
relu dans le dépôt : TCK-517, la phase F du plan d'auto-hébergement
(`docs/plans/2026-09-13-auto-hebergement-vps-dokploy.md:3951` et suivantes), `images.yml`, le
`Dockerfile` du front, `robots.ts`, `sitemap.ts`, `alternates.ts`, `proxy.ts`, et les pages de
`origin/master` (`fefe2c87`) par `git ls-tree` et `git show`. Les deux artefacts cités viennent du
`next build` resté dans `takussan-web/.next` (2026-10-17, 01 h 17) ; aucun des fichiers qui les
produisent n'a changé depuis le 2026-10-16 (`git log --since`). **Rien n'a été mesuré hors du poste** :
ni l'index Google actuel, ni la Search Console, ni le site de production. Ce que Google a gardé de
l'ancien site reste donc inconnu. Déjà couverts, et pas repris ici : le build du 15 août en
production (P09.01), le 307 des URL sans préfixe (P09.07), les trois langues indexables (P09.05).*

## Angle 35 — Pages de facettes : texte propre et maillage interne

*Exploré le 2026-10-17 sur `pre-dev` d3380eb58, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent : `(liste)/page.tsx`, `titre-de-la-liste.ts`, `facettes.ts`, `canonique.ts`, `fil-d-ariane.ts` et son test, `bien-retire.tsx`, `sitemap.ts`, `Footer.tsx`, `data/navigation.ts`, `SearchAutocomplete.tsx`, `PublicPropertyController::cities()` et `::neighborhoods()`, `GeoAddressCanonicalizer`, la migration du référentiel géographique. Les comptes viennent de la base de développement (SELECT par `docker exec … psql`, et `cities()`/`neighborhoods()` appelés par tinker), dont toutes les adresses publiques sont rattachées au référentiel : ce que la production contient n'est pas mesuré. Aucune page n'a été rendue : front et API locaux arrêtés.*

## Angle 36 — Webhooks de statut SMS et WhatsApp

*Exploré le 2026-10-17 sur `pre-dev` 8ef0d0915, par l'explorateur. Relu par l'explorateur lui-même :
les routes `sms-webhooks.php` et `whatsapp-webhooks.php`, les quatre contrôleurs de `Webhook/`,
`DeliveryAttemptUpdater`, `UpdateWhatsappDeliveryStatusJob`, `DlrReportApplier`, `MtargetDlrPuller`,
`MtargetTicketMatcher`, `SmsPullMtargetDlr`, `RestrictIpMiddleware`, `WebhookJournal`,
`WebhookReplayer`, `LAfricaMobileSmsDriver`, `config/sms.php`, `config/whatsapp.php`, TCK-283,
`docs/integrations/sms.md` et D-49 de l'ardoise. Aucun sous-agent. Mesures par un test temporaire
(retiré) sous `php artisan test`, charge 1,50 / 1,63 / 2,01 sur 8 cœurs. Ce que LAfricaMobile,
Orange, Mtarget et Meta envoient réellement ne se mesure pas depuis le poste : les formats viennent
des docblocks et de `docs/integrations/sms.md`. La validation d'une URL signée derrière Traefik
(schéma, hôte) relève de l'angle 37 et n'est pas traitée ici.*

## Angle 37 — `TRUSTED_PROXIES` derrière Traefik et clés des limiteurs par IP

*Exploré le 2026-10-17 sur `pre-dev` 0f8959c99, par l'explorateur. Relu par l'explorateur lui-même :
`bootstrap/app.php` (`trustProxies`), `TrustProxies` et `ThrottleRequests::resolveRequestSignature`
dans `vendor/`, `AppServiceProvider::bootRateLimiters()` et `visitorRateLimitKey()`,
`VisitorFingerprint`, `RestrictIpMiddleware`, `PropertyViewCounter`, `BoostStatsRecorder`,
`ContactLeadService`, `docker/Caddyfile`, `deploy/takussan/compose.api.yml`, `takussan-web/src/lib/api.ts`,
`src/app/actions/property.ts` et les route handlers de `src/app/api/`, ADR-0028 § 8, ADR-0052 § 5-6,
`docs/infra/hebergement.md` (relevé de Dokploy), D-71 de l'ardoise et `php artisan route:list -v`.
Aucun sous-agent. Une mesure par un test temporaire (retiré) sous `php artisan test`, charge
2,54 / 2,49 / 2,58 sur 8 cœurs. La chaîne de confiance elle-même est déjà épinglée par
`PublicReadLimiterPerVisitorTest` (mandataire de confiance, entrée de gauche forgée, client hors
chaîne) et prouvée sur `preview.api` par l'ablation D5 : elle n'est pas reprise ici. Rien n'a été
mesuré hors du poste (Traefik, Cloudflare, réseau `dokploy-network`). Le débit des webhooks d'accusés
est traité par P36.07 ; le schéma et l'hôte des URL signées, par l'angle 73.*
- Mesure (2026-10-18, ab982dbcc, humain) : fait en session : `WHATSAPP_WEBHOOK_IPS` retirée, `dlr_signature_ttl_days` déclaré, domaine de la documentation corrigé, statut non signé refusé dès qu'un jeton est posé, quel que soit l'environnement. Ablations rouges, vérification adverse acceptée après correction du groupe.

## Angle 38 — Messagerie : notifications et isolation des conversations

*Exploré le 2026-10-17 sur `pre-dev` 63fb933cd, par l'explorateur. Relu par l'explorateur lui-même : `ConversationController`, `ConversationParticipantController`, `GroupConversationService`, `ConversationAccess`, `ConversationPolicy`, `MessagingReach`, `PropertyConversationResolver`, `PublicPropertyController::contactMessage()`, `NotifyNewMessageJob`, `ConversationInviteNotification`, `AppDatabaseChannel`, `MessageSearchService`, les FormRequests de la messagerie, et côté front `conversations.ts`, `NewGroupDialog.tsx`, `ConversationList.tsx`, `NotificationRow.tsx`. Aucun sous-agent. Les mesures viennent de deux classes de test temporaires (`QUEUE_CONNECTION=sync`, base de test propre, charge 12,9 sur 8 cœurs au lancement), retirées avant la fin. Rien n'a été mesuré en préproduction.*

## Angle 39 — Webhooks de paiement `refund` et `failed` sur un paiement déjà soldé

*Exploré le 2026-10-17 sur `pre-dev` 0cbbf5371, par l'explorateur. Relu par l'explorateur lui-même :
`PaymentGatewayService::applyEventToMatchingPayment`, `applyStatusToPayment`, `paymentsForEvent`,
`isSettledBy`, `isAlreadyProcessed`, `writeStatus`, `isPayable` ; `HasPaymentAttributes` (matrice
des transitions, `paid_amount`) ; `handleWebhook()` de `WaveDriver` et `OrangeMoneyDriver` ;
`BookingPaymentService::refund`, `BookingRefundTaskService::closeIfSettled` ; `PlatformPayoutService`
(sélection des lignes). Mesuré par un test temporaire `tests/Feature/Tmp/ExplorateurTmpTest.php`
(retiré), sur le `LeaseDueFixture` et le vrai pilote Wave signé, charge 2,24 / 2,61 / 2,55 puis
2,54 / 2,62 / 2,55 sur 8 cœurs. Aucun sous-agent. Limite : le nom réel des événements de
remboursement de Wave et d'Orange Money n'est écrit nulle part dans le dépôt ; les mesures envoient
`checkout.session.refunded`, que `WaveDriver` range en `refunded`. La fenêtre de temps de la
signature Wave est déjà l'objet de P12.04 : ce passage n'y ajoute que ses effets (P39.01 à P39.04
sont atteignables par un webhook légitime, sans rejeu).*

## Angle 41 — Chemins nominaux du BFF : cookie → Bearer, en-têtes relayés

*Exploré le 2026-10-18 sur `pre-dev` 51fe0cfa4, par l'explorateur. Relu par l'explorateur lui-même :
les 36 `route.ts` de `takussan-web/src/app/api/`, `apiRequest` et `enTetesServeurAmont`
(`src/lib/api.ts`), `origineApi()`, `ResolveActiveProfile` et `SetLocaleMiddleware` côté API, et
les appelants de la console (`src/lib/queries/super-admin.ts`). Aucun sous-agent. Mesures par un
test vitest temporaire, retiré depuis (charge `vm.loadavg` 2,42 sur 8 cœurs), qui appelle chaque
relais avec un `fetch` remplacé ; l'API réelle n'a pas été jointe par le BFF. Le profil actif du
relais `admin-users` est déjà P03.07 (« Le proxy `admin-users` ne relaie pas le profil actif »,
`validé`) : il n'est pas repris. L'export RGPD (`data-exports/[id]/download`) et `export/[entity]`
relaient bien `content-disposition` et sont tenus par leurs tests (TCK-760, TCK-595).*

## Angle 42 — Sauvegardes PostgreSQL : existence, rétention, restauration

*Exploré le 2026-10-18 sur `pre-dev` bcd11595a, par l'explorateur. L'explorateur a tout relu
lui-même, sans sous-agent : `deploy/`, `takussan-api/docker/release.sh`, `docs/infra/hebergement.md`,
le plan `2026-09-13-auto-hebergement-vps-dokploy.md` (tâches D6 et F), ADR-0028 § 7, ADR-0044,
ADR-0069 § 5, l'ardoise (D-05bis) et l'historique git des guides supprimés. **Limite de la mesure :
rien n'est relu sur le serveur ni dans R2** (sortie du poste interdite). Ce que le relevé
d'`hebergement.md` affirme de la préproduction est pris comme relevé daté, jamais re-mesuré ici.
L'existence et la rétention des sauvegardes (`takussan_preview`, `0 3 * * *`, 14 exemplaires,
restauration à blanc du 2026-09-14) sont déjà écrites, comme le verrou de rétention absent
(TCK-548, ADR-0069 § 5) : elles ne font pas d'entrée.*

## Angle 43 — File `database` sous charge : `retry_after`, verrous, `jobs` qui grossit

*Exploré le 2026-10-18 sur `pre-dev` 91998f351, par l'explorateur. L'explorateur a tout relu
lui-même, sans sous-agent : `config/queue.php`, la migration `0001_01_01_000002_create_jobs_table`,
`DatabaseQueue` et `Worker` du framework, `deploy/takussan/compose.api.yml`, `docker/php.ini`, les
`$timeout`, `$tries` et `failed()` de `app/Jobs` et `app/Notifications`, `RecordQueueHeartbeat`,
`HealthcheckService`, `EvaluateOperationalAlerts`, et la chaîne des relevés bancaires
(`BankStatementController`, `StoreBankStatementRequest`, `ParseBankStatementJob`,
`MatchBankStatementJob`, `ReconciliationMatcher`). Mesures : `SELECT` et `EXPLAIN` (sans `ANALYZE`)
sur la base de développement ; le parseur CSV joué par `tinker` sur des fichiers générés dans
`/tmp`, sans écriture en base (charge 2,96 sur 8 cœurs). **Limites** : rien n'est mesuré en
préproduction, et le comportement du conteneur sous `mem_limit` n'est pas éprouvé. Déjà couverts
ailleurs, sans entrée neuve : `retry_after` sous les `$timeout` longs et le worker partagé
(P05.06), `after_commit` (P05.05, fait), le verrou du planificateur qui ne couvre que la mise en
file (P05.07), la purge de `failed_jobs` (angle 19). Le verrou de dépilement est
`FOR UPDATE SKIP LOCKED` sous PostgreSQL (lu, `DatabaseQueue.php:492-497`). Le plan de dépilement
est un parcours de `jobs_pkey` arrêté au premier job (mesuré : `EXPLAIN` avec 3 531 jobs en file
`media`) : pas de défaut à ce volume.*

## Angle 44 — Front en conteneur : healthcheck de `takussan-web-preview`, journaux Next

*Exploré le 2026-10-18 sur `pre-dev` a5ed738b4, par l'explorateur. Tout a été relu par l'explorateur
lui-même, sans sous-agent : `takussan-web/Dockerfile`, `docker/demarrer.mjs`, `next.config.ts`,
`src/app/robots.ts`, les `console.*` de `src/`, `.github/workflows/images.yml`,
`deploy/takussan/smoke-web.sh`, `docs/infra/hebergement.md`, et `start-server.js` de Next 16.3.1.
Les mesures « standalone » ont été prises en lançant `.next/standalone/server.js` sur le poste
(port 3998, origines fictives, API éteinte). Ce build date du 2026-10-17, 01:17 : il est antérieur au
dernier commit de `robots.ts` et de `public-discovery.ts`, et il tourne sous macOS, pas dans l'image.
Rien n'a été mesuré sur la préproduction : la configuration de Traefik et de Dokploy est hors du
poste.*
- Mesure (2026-10-18, ab982dbcc, humain) : fait en session : RSS relevé en préproduction (52 MiB au repos sous un conteneur de 256 Mo pour `memory_limit` 256M) ; `mem_limit` du worker relevé au-dessus de `memory_limit` plus la marge, calcul en commentaire de `compose.api.yml`. Prend effet au prochain déploiement.

## Angle 45 — Contrat front ↔ API : chemins, verbes, clés de réponse

*Exploré le 2026-10-18 sur `pre-dev` 955796904, par l'explorateur. Les chemins et les verbes ont été
mesurés par l'explorateur lui-même : `php artisan route:list --json` (688 routes, 679 sous `api/`)
confronté à un balayage des littéraux de `takussan-web/src` (1 252 fichiers `.ts`/`.tsx`, tests
exclus), avec deux scripts jetables gardés hors du dépôt. Le balayage réécrit les relais BFF à joker
vers leur amont (`/api/super-admin/*` → `/api/admin/*`, `/api/admin-users` → `/api/users`,
`/api/super-admin-properties` → `/api/properties`, `/api/impersonation/proxy/*` → `/api/*`), et
les segments d'action dynamiques ont été dépliés à la main depuis leurs unions de types. Les clés
de réponse viennent d'un sous-agent (34 couples comparés) ; les deux constats retenus ont été
relus par l'explorateur. Les champs écartés par `validated()` n'ont **pas** été relevés : le
sous-agent chargé de cette partie a été arrêté avant son rapport, faute de budget.*
- Mesure (2026-10-18, ab982dbcc, humain) : fait en session : `poweredByHeader: false` (mesuré : « aucun X-Powered-By » dans `smoke-web.sh`) et `X-Request-Id` tiré par requête côté serveur dans `apiRequest`, envoyé à l'API et écrit dans les `console.error`. Vérification adverse acceptée.

## Angle 46 — Voies d'écriture en double sur l'argent

*Exploré le 2026-10-18 sur `pre-dev` 1011b4c6f, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent. Les routes viennent de `php artisan route:list`. Les comportements viennent d'un test temporaire (`tests/Feature/TmpAngle46/SondeAngle46Test.php`, base de test PostgreSQL, charge 4,74 sur 8 cœurs), retiré avant la fin. Les effets en aval (tableaux de bord, relevés) sont lus, pas exécutés.*

*Ce qui a été confronté : `POST /api/payments` (`PaymentController::store`) contre `POST /api/leases/{id}/payments`, `POST /api/lease-payments/{id}/mark-paid`, `POST /api/bookings/{id}/payments` et `POST /api/leases/{id}/deposit-refund`. Depuis TCK-681, le front n'appelle plus aucune des deux voies de création d'échéance : il règle par `mark-paid`. Les deux créations n'ont donc que des appelants d'API. `POST /api/payments` n'a toujours aucun appelant (voir P13.05, dont le correctif a gardé la route).*
- Mesure (2026-10-18, ab982dbcc, humain) : fait en session : types alignés sur la réponse réelle (prouvé par exécution après la vérification adverse : `PATCH …/participants` rendait des `{}`, corrigé par `resolve()`), `GET /api/dashboard/stats` retiré faute d'appelant, docblock corrigé ; TCK-619 mis à jour.

## Angle 47 — Réglages d'agence : trois magasins, un seul lecteur ?

*Exploré le 2026-10-18 sur `pre-dev` 33535e36a, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent. P13.07 (fait, TCK-778) a déjà ramené la table `settings` à un seul lecteur, `ScopedSetting::value()` : ce passage relève ce qui reste autour. Mesures prises par deux tests temporaires, retirés depuis (`php artisan test`, charge 3,56 sur 8 cœurs). La base de développement n'a aucune ligne `settings` et quatre agences sans réglage : elle ne dit rien de l'usage réel (D-48).*

## Angle 48 — Parcours du locataire : candidature, bail, quittance, plusieurs agences

*Exploré le 2026-10-19 sur `pre-dev` af79ceda5, par l'explorateur. Relu par l'explorateur lui-même : la candidature publique (`PublicPropertyController::bookingRequest`), `CustomerService`, `LeaseService::create`, `BookingService::confirm`, les policies de bail, d'échéance et de quittance, `DashboardTenantService`, les écouteurs `NotifyTenantOf*` et `SendTenantWelcomeNotification`, `LeasePaymentService::markPaid`, `NotificationCode::reachesContacts`, et côté front le widget de check-list, le hook de bienvenue, la barre latérale et `/app/payments`. Un sous-agent a relevé les écrans locataire du front ; ses deux défauts ont été relus ici, l'un est retenu (P48.01), l'autre écarté (un compte prestataire et locataire garde « Mes baux » par `occupeUnLogement`, qui inclut `customer`). Tout est lu, rien n'a été exécuté : le front ne tournait pas sur le poste. Le rattachement d'un compte à une fiche n'est pas repris ici : c'est P15.01, dont trois constats ci-dessous sont des conséquences. Le locataire de plusieurs agences est bien servi par l'API (`tenantLeases`, l'historique des paiements, `LeasePolicy::view` et la quittance jugent par `tenant.user_id`, toutes agences confondues) : rien n'est écrit sur ce point.*

## Angle 49 — Passage d'une agence `individual` à `standard`

*Exploré le 2026-10-19 sur `pre-dev` 2e257fc72, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent : la chaîne demande → revue → bascule (`AgencyUpgradeRequestService`, `AgencyUpgradeReviewService`, `AgencyKindFlipService`, `FlipAgencyKindOnUpgradeApproved`), tous les lecteurs du `kind` côté API (`AgencyKindGuard`, policies, `PayoutService`, `PlatformPayoutService`, `AgencyUpdateRequest`, onboarding hôte) et côté front (`server-guards.ts`, `pages-admin.ts`, `espaces.ts`, `espaceActif.ts`, `usePublishIntent.ts`, `useAgencyStandardWelcomeOnce.ts`, formulaire de demande). Trois comportements mesurés par un test temporaire (`tests/Feature/TmpExplorateur/SondeAngle49Test.php`, base de test PostgreSQL, charge 1,81 sur 8 cœurs), retiré avant la fin. Rien n'a été lu en base de développement. Ce qui tient sans défaut relevé : les capacités ne dépendent pas du `kind` (`MembershipCapabilityResolver` ne le lit pas), chaque garde relit `agencies.kind` à la requête, et le front relit le profil toutes les 30 s au plus (`useProfiles.ts:60`) : rien n'est figé après la bascule. Les rôles système sont semés à la création, quel que soit le `kind` (`AgencyObserver::created`).*

## Angle 50 — Le bailleur invité face aux biens dont l'agent est titulaire

*Exploré le 2026-10-19 sur `pre-dev` d0c98c6ae, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent : l'invitation du bailleur (`OwnerInvitationService`), le titulaire d'un bien (`PropertyController::store`, `PropertyDuplicationService`, `PropertyChildrenController`, `PropertyPolicy::view`), le bail (`LeaseService::create`), le relevé (`OwnerStatementPolicy`, `OwnerStatementRequest`, `SendOwnerStatements`), le reversement (`PayoutService::create`, `PayoutCalculator`), et côté front `PropertyForm.tsx`, `CreatePayoutDialog.tsx`, `PaymentsTabs.tsx`, `OwnerStatementPanel.tsx`. Comportements mesurés par deux tests temporaires (`tests/Feature/TmpExplorateur/SondeAngle50Test.php` et `SondeAngle50bTest.php`, base de test PostgreSQL, charge 1,75 sur 8 cœurs), retirés avant la fin ; les étapes de reversement ont été jouées avec les middlewares de second facteur retirés du test. Rien n'a été lu en base de développement. `docs/models-spec.md:549` écrit que le titulaire d'un bien d'agence est « aussi bien le membre du personnel qui l'a saisi » : ce qui suit décrit les effets de ce choix, pas un écart à la spec. Le bail qui désigne l'agent est déjà P15.06 ; le bail d'un agent parti, TCK-616.*

## Angle 51 — Recherche de contacts de la messagerie

*Exploré le 2026-10-19 sur `pre-dev` 637b7c822, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent : `MessagingContactController`, `MessagingReach`, `MessagingContactResource`, `SearchRelevanceSort`, `ConversationAccess::participatingQuery()`, l'index `users` de `config/scout.php`, `User` (`toSearchableArray`, `nameWithoutContact`, `canOpenSession`, collections de médias), `PhoneLoginService::createAccount()`, `MessagingContactsTest`, et côté front `ParticipantPicker.tsx` et `useMessagingContacts`. Les mesures viennent de deux tests temporaires (base de test propre, Meilisearch du docker local, charge 1,60 sur 8 cœurs), retirés avant la fin, et de comptes en `SELECT` sur la base de développement (305 comptes, aucun sans nom ni bloqué : elle ne contient pas les cas mesurés). Rien n'a été mesuré en préproduction ni au navigateur.*

## Angle 52 — Réglages Meilisearch réellement appliqués en préproduction

*Exploré le 2026-10-19 sur `pre-dev` fe4966f90, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent : `docker/release.sh`, `docker/lib.sh`, le `Dockerfile` (empreinte `.search-shape`), `vendor/laravel/scout` v11.3.0 (`SyncIndexSettingsCommand`, `MeilisearchEngine::updateIndexSettings()`), `vendor/meilisearch/meilisearch-php` (`Indexes::updateSettings()`), `config/scout.php` (sept modèles déclarés, les sept `Searchable` de `app/Models`), `scripts/test-release-reindex.sh`, `dev.sh:774`, `deploy/takussan/smoke-api.sh`, `.github/workflows/images.yml`, `deploy/server/compose.data.yml`, `docs/infra/hebergement.md` et l'étape 6 du plan d'auto-hébergement (clé `preview_*`). Une mesure par un test temporaire (moteur et gestionnaire Scout simulés, aucun appel à Meilisearch, charge 1,40 sur 8 cœurs), retiré avant la fin. La garde des agents refuse `php artisan scout:*`, même contre un hôte injoignable : la commande réelle n'a pas été lancée. Rien n'a été lu en préproduction (hors poste) : ce qu'elle a réellement appliqué reste inconnu. Le Meilisearch local du port 7701 ne porte que des index `testing_*` et `smoke_*`, et aucune tâche `settingsUpdate` en échec.*

## Angle 53 — Index Meilisearch `testing_*` et `smoke_*` laissés sur l'instance docker locale

*Exploré le 2026-10-19 sur `pre-dev` f4746633e, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent : `tests/Support/TestSearchIndex.php`, `tests/Support/TestProcessToken.php`, `tests/Concerns/InteractsWithMeilisearch.php`, `tests/TestCase.php`, `phpunit.xml`, `.github/workflows/api-ci.yml` (l. 284-298, 354-359), `dev.sh:761-775`, `deploy/takussan/smoke-api.sh`, `deploy/takussan/.env.smoke.example`, `takussan-api/docker/release.sh` et `seed.sh`, `vendor/laravel/scout` (`Searchable`, `ModelObserver`). Mesures en lecture sur le Meilisearch du port 7701 (`GET /indexes`, `/stats`, `/tasks`) et sur PostgreSQL 5433 (`SELECT` sur `pg_database`), plus trois classes de test lancées (charge 1,21 sur 8 cœurs). Limites : l'instance a été recréée le 2026-10-18 vers 07:04 Z (première tâche `uid 0` à cette heure, incident de TCK-880) ; son historique ne remonte pas plus loin. Le `.env` du porteur n'a pas été lu : ses index de travail ne sont pas sur le port 7701 (aucun index autre que `smoke_*` et `testing_*`), un Meilisearch natif répond sur 7700 (D-48). Les deux index `testing_*` que les mesures ont laissés n'ont pas été supprimés (écriture dans un index partagé, refusée aux agents) : le balayage des orphelins les retirera au premier test de recherche lancé deux heures plus tard.*

## Angle 54 — Règles `nullable` face aux colonnes `NOT NULL`

*Exploré le 2026-10-19 sur `pre-dev` 22da7f13d, par l'explorateur, sans sous-agent. Méthode : les
colonnes `NOT NULL` lues dans `information_schema.columns` de la base de développement (5433, en
`SELECT` ; toutes les migrations du dépôt y sont jouées, la table `migrations` en compte 5 de plus,
venues d'autres branches), puis rapprochées par nom des clés `nullable` des 286 FormRequests
(`app/Http/Requests`) : 182 rapprochements, dont une quarantaine visent la table que la requête écrit
et ont été relus jusqu'à l'écriture. Les 500 ont été établis par un test Feature temporaire, un cas par
méthode (la transaction abandonnée masque les cas suivants), retiré depuis ; charge 1,63 / 1,93 / 1,75
sur 8 cœurs. Rappel qui élargit la portée : `ConvertEmptyStringsToNull` et
`BaseFormRequest::prepareForValidation()` changent `""` en `null`, si bien qu'un champ vide d'un
formulaire non JS vaut un `null` explicite. Le front de ce dépôt n'envoie aucun des `null` ci-dessous
(lu) : le défaut touche les clients directs de l'API.*

## Angle 55 — Places réservées et emplacements entre deux pages de la recherche

*Exploré le 2026-10-19 sur `pre-dev` bcd756f2f, par l'explorateur. Relu par l'explorateur lui-même : `PropertySearchService::search()` et `placements()`, `featuredPool()`, `organicExcluding()`, `hydrate()`, `SponsoredRotation`, `CountBoostImpressions`, `ReservedTopResultsTest`, l'ADR-0061 § 7, et côté front `(liste)/page.tsx`, `useSearch.ts`, `public-search.ts`, `PropertiesDiscoveryPage.tsx`. Aucun sous-agent. Mesure par un test temporaire sur le Meilisearch de test (retiré depuis), charge 3,42 sur 8 cœurs. Ce qui tient : à heure constante, le décalage `count($reserved)` est juste. Neuf biens dont trois vedettes, un emplacement et deux places réservées, `per_page=4` : pages 1 à 3 jouées dans la même heure, pour chacune des 24 heures d'une journée → aucun doublon, aucun absent, `total` 9. Les places réservées sont un sous-ensemble du résultat nominal, donc `total` et `last_page` restent justes. La graine ignore `page` et `per_page`, et le front construit la même requête au rendu serveur et au client (`parametresDeRecherche`). La réponse de recherche n'a pas de `Cache-Control` partagé.*

## Angle 56 — Lecteurs d'`activity_log` restés sur `properties` depuis activitylog v5

*Exploré le 2026-10-19 sur `pre-dev` 5a57ec202, par l'explorateur. Relu par l'explorateur lui-même,
sans sous-agent : tous les fichiers de `app/` qui lisent `Activity` ou `activity_log`
(`PipelineStatsService`, `CustomerActivityFeed`, `ActivityLogExporter`, `AuditLogController`,
`CrossTenantAuditController`, `UserDetailController`, `AgencyDetailController`, `LeaseRentController`,
`DataExportBuilder`, `AlertRuleService`, `GovernanceAlertService`, `AuditAgencyResolver`,
`PersonalDataAccessLogger`, `AccountDeletionService`, `RepairReassignedOwners`), le cast du modèle
spatie (`vendor/…/Models/Activity.php:36-40`), et les lecteurs du front. Deux tests temporaires,
retirés depuis (charge 1,38 / 1,32 / 1,43 sur 8 cœurs). La base de dev a été lue en `SELECT`
seulement. L'export du journal (`ActivityLogExporter`) est déjà corrigé par TCK-692 (angle 19) : il
n'est pas repris ici. Les lectures de `properties` pour des clés écrites par `withProperties()`
(`reason`, `old_rent`, `failing`, `entity`, `surface`, `agency_id`) sont justes : seules les clés
`old`/`attributes` des événements de modèle ont quitté `properties`.*

## Angle 57 — Téléphones et e-mails hors de `users` face à l'anonymisation

*Exploré le 2026-10-19 sur `pre-dev` 47b6af771, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : `AccountDeletionService::anonymize()`, `SmsRouterDriver`,
`PhoneVerificationService::deliver()`, `PublicPropertyController` (demande de visite),
`PropertyVisitResource`, `SavedSearchController::claim()`, `PublicSearchAlertController`, les
migrations des tables qui portent un `email`, un `phone` ou un `to` (relevées par `grep` sur
`database/migrations`), `routes/console.php`, TCK-691 et TCK-799, `privacy.ts` § 6. Un test
temporaire, retiré depuis, sur la base de test (charge 3,28 / 2,84 / 2,53 sur 8 cœurs) : un compte
créé avec un e-mail et un numéro, puis un SMS envoyé par le pilote lié sans notification, une
visite, un jeton de réinitialisation, une invitation et un contact WhatsApp à son nom, puis
`executeDeletion()`. Déjà traités, et non repris ici : `activity_log` (P19.01) et les tentatives
liées à une notification (P19.02). Les journaux applicatifs ont été balayés par `grep` sur les
`Log::` qui citent un numéro ou une adresse : seuls les pilotes `log` de SMS et de WhatsApp le
font. Non relus : le corps des messages et `metadata` des modèles (angles 83 et 84).*

## Angle 58 — Colonnes absentes du sparse fieldset : relation, valeur par défaut ou `null` à la place

*Exploré le 2026-10-19 sur `pre-dev` bceb948f2, par l'explorateur. Relu par l'explorateur : les
modèles par réflexion (`tinker`, lecture seule : méthodes publiques typées `Relation` confrontées à
`Schema::getColumnListing`), les ressources de `app/Http/Resources`, `HasQueryBuilder`, les
contrôleurs des relevés bancaires et des membres d'agence, `Model::toArray()` du framework. Deux
tests temporaires, retirés avant la fin (charge 1,43 / 1,52 / 1,57 sur 8 cœurs). Le croisement
« `include=` du front face aux champs demandés » vient d'un sous-agent : 42 appels `fields` +
`include` examinés, **aucune clé étrangère manquante** sur un endpoint qui passe par `buildQuery`
(les trois omissions qu'il relève visent des contrôleurs qui ignorent `fields`, sujet de l'angle 60) ;
résultat négatif non re-mesuré par l'explorateur. Le cas d'origine, `Customer.notes`, est fermé par TCK-705 (P20.01) : `CustomerResource.php:47-54`
ne rend plus la clé qu'en colonne lue ou en relation chargée.*

## Angle 59 — Requêtes SQL des listes `filter[search]` et de la recherche publique, index peuplé

*Exploré le 2026-10-19 sur `pre-dev` 76d3c2f5a, par l'explorateur, sans sous-agent. Relu par
l'explorateur : `HasQueryBuilder.php` (callback `search`, `defaultSortsWithRelevance`),
`SearchRelevanceSort.php`, `PropertySearchService.php` (`search`, `placements`, `hydrate`),
`DocumentSearchService.php`, `MessageSearchService.php`, `MessageResource.php`,
`MessagingContactController.php:106-118`, Scout v11.3.0 (`Builder::keys()`,
`MeilisearchEngine::search()`, `performSearch()`, `keys()`) et les appels du front
(`properties-server.ts`, `customers.ts`, `conversations.ts`). Mesure par un test temporaire,
retiré avant la fin : `InteractsWithMeilisearch` (index `testing_*` propres au processus, base de
test `RefreshDatabase`), lignes garnies comme `ProListQueryBudgetTest` (photo, adresse,
propriétaire agent avec avatar, étiquette), admin d'agence, appel d'amorce non compté, puis 2 et
12 lignes. Charge relevée : 7,76 puis 3,36 et 2,94 sur 8 cœurs ; les durées ci-dessous sont
celles d'un poste chargé, pas une référence. Limites : aucune mesure sur la base ni l'index de
développement ; le corpus de 5 000 correspondances est synthétique (copies d'un même document
`toSearchableArray()` sous des ids absents de la base) ; `/api/users` et `/api/admin/…` non
mesurés.*

Déjà sain (mesuré, 2 puis 12 lignes, appel du front) : `GET /api/properties?filter[search]=…`
21 → 21 requêtes, autant que la même liste sans recherche ; `GET /api/customers?filter[search]=…`
21 → 21 ; `GET /api/maintenance-requests?filter[search]=…` 23 → 23 ;
`GET /api/search/documents?q=…` 8 → 8 ; `GET /api/public/properties/search?q=…` 4 → 4 sans
vedette, et 7 puis 10 avec des vedettes : une hydratation de trois requêtes par jeu
(emplacements, places réservées, organique), jamais une par ligne. La recherche ajoute à la liste
pro le `whereIn` sur les ids rendus par Meilisearch, dans le `count(*)` comme dans la page, et
le `CASE` de la pertinence.

## Angle 60 — `include=` acceptés, chargés et non émis ; `show` qui ignorent `include=` et `fields`

*Exploré le 2026-10-19 sur `pre-dev` 2f829055e, par l'explorateur. Relus par l'explorateur : la garde
`RequestLoadableEmittedTest`, les `$requestLoadable` des 35 modèles qui en déclarent, les ressources
qu'emploient leurs listes, et les `show` cités dans les entrées. Un test temporaire, retiré depuis, a
mesuré trois routes (journal des requêtes SQL, base de test). Le relevé des 19 `show` vient d'un
sous-agent ; chaque cas cité ici a été relu. P21.05 (TCK-807) a déjà traité `Lease`, `Payout` et
`Booking`, et compte quatorze modèles exemptés : ce passage ne les reprend pas. Le coût de chaque
chargement mort n'est pas mesuré au-delà du nombre de requêtes.*

## Angle 61 — Modèles rendus bruts par un contrôleur, au-delà de `User`

*Exploré le 2026-10-19 sur `pre-dev` 89acf8152, par l'explorateur, sans sous-agent. Relus par
l'explorateur : les sorties de `app/Http/Controllers` repérées par `grep` (`->items()`,
`relationsToArray()`, `->toArray()`, `'data' => $modèle`, `'data' => …->get()`), puis chaque
contrôleur retenu ici, `IncludedUserResource`, `OwnerProfileResource`, `AgencyResource` et les
appelants du front. Un test temporaire, retiré depuis, a mesuré les clés rendues sur la base de test
(`vm.loadavg` 2,93 sur 8 cœurs). P21.01, P21.02 et P21.06 ont déjà traité le `User` inclus des
listes d'agence et `/api/users` : ce passage ne les reprend pas. Les vues PDF qui reçoivent des
modèles (`DocumentPdfController`, `InventoryController::pdf`) ne rendent pas de JSON et sont hors
du relevé. Le format des dates hors ressource relève de l'angle 94.*

## Angle 62 — Règles `exists:` des routes ouvertes à tout compte connecté : oracles d'existence

*Exploré le 2026-10-19 sur `pre-dev` 6b21600d9, par l'explorateur. Relu par l'explorateur lui-même : l'inventaire `grep -rnE "exists:|Rule::exists" app/Http app/Services` (37 FormRequests), l'`authorize()` de chacun hors `Admin/`, puis le contrôleur ou le service des treize routes dont l'`authorize()` rend `true` ou `user() !== null` ; middlewares relevés par `php artisan route:list --json -v` (`api` et `auth:sanctum` seuls, aucun `throttle` sauf visites et invitations). Mesuré par un test temporaire, retiré depuis : un compte `User::factory()` sans agence ni profil, face à des lignes d'une agence tierce et à l'identifiant absent `99999999`, charge `{ 2.81 2.67 2.39 }` sur 8 cœurs. Aucun sous-agent. Hors périmètre : les routes en lot (P22.02, faites), `POST /api/documents` (P03.06, fait) et `participants` des conversations, laissé tel quel par la décision de P03.06. Les routes `Admin/` (super-admin) n'ont pas été mesurées.*

## Angle 63 — URL signées et liens de téléchargement rangés ou envoyés : durée, lecteurs, liens morts

*Exploré le 2026-10-19 sur `pre-dev` e46a8d564, par l'explorateur. Tout a été relu par
l'explorateur, sans sous-agent : les appelants de `URL::temporarySignedRoute`, `URL::signedRoute`
et `PrivateMediaAccess::signedUrl()` sous `app/`, les notifications qui portent une URL,
`NotificationService::send` (les paramètres porteurs y sont retirés, `bearerParams()`), et les
écrans du front qui affichent une URL signée. Les quatre noms de l'intitulé : la notification de
caution est déjà traitée par P23.05 (TCK-821) ; `DepositRefundService::state()` et
`MaintenanceRequestService::addPhotos()` ne rangent rien, ils rendent l'URL dans la réponse qui
l'a autorisée (lu, `DepositRefundService.php:248-256`, `MaintenanceRequestService.php:406-421`,
appelés par `LeaseDepositRefundController` et `MaintenanceRequestController.php:332`). Aucune URL
signée n'est donc rangée en base aujourd'hui ; les défauts trouvés portent sur les liens de
téléchargement envoyés par courriel. Deux tests temporaires, retirés depuis, sur la base de test
(charge 2,67 sur 8 cœurs). Le désabonnement signé sans expiration est déjà relevé (mesure de
P11.08) ; le schéma et l'hôte des URL signées relèvent de l'angle 73, la purge des fichiers
d'export de l'angle 77.*

## Angle 64 — Pièces KYC des profils à l'effacement, à la fin du profil et au re-téléversement

*Exploré le 2026-10-20 sur `pre-dev` 205da7c39, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : les trois `uploadKyc` (`Me\OwnerProfileController`,
`Me\AgentProfileController`, `Me\ServiceProviderProfileController`), `Document`, `DocumentPolicy`,
`DocumentController`, `DocumentVersionController`, `AccountDeletionService::anonymize()`,
`AgencyMemberRemovalService::remove()`, `MediaCleanup` (TCK-750), `DataExportBuilder`,
`privacy.ts` § 6, TCK-097, TCK-306 et TCK-537. Deux tests temporaires, retirés depuis, sur la base
de test et un disque de médias factice (charge 1,68 / 2,05 / 2,34 sur 8 cœurs). Le stockage réel
(R2, volume des conteneurs) n'a pas été regardé. Déjà suivi, et non repris ici : les champs des
profils (RIB, `tax_id`, pièce, revenu) que l'effacement laisse, et l'absence de toute purge à
« la relation + 5 ans » (TCK-537, `todo`). Le KYC d'agence (`KycDossier`) n'est pas couvert.*

## Angle 65 — Durée des appels sortants synchrones d'une requête HTTP face aux délais de PHP, du serveur web et de Traefik

*Exploré le 2026-10-20 sur `pre-dev` 0ba226223, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : `docker/php.ini`, `docker/Caddyfile`, `Dockerfile`,
`deploy/takussan/compose.api.yml`, `hebergement.md` (§ Caddy), `SmsTimeBudget`, `OrangeSmsDriver`,
`PhoneVerificationService`, `DeletionStepUpService`, `LeaseSignatureService::sendCode()`, les
pilotes Wave, Orange Money et Lemon Squeezy, `PaymentGatewayService::initiate()/verify()`,
`InvitationService::deliver()/resend()`, `PropertyMediaController::store()`, `GeoLinkResolver`,
`SafeOutboundUrl`, `HealthcheckService`, `config/filesystems.php`, `PendingRequest` (Laravel),
`Resend::client()` (resend-php 1.14.0). Un test temporaire, retiré depuis, sur la base de test
(charge 5,39 / 4,25 / 3,80 sur 8 cœurs), et une lecture en `tinker` de la configuration du client
S3. Non mesuré : l'image de l'API (FrankenPHP 1.12.7, PHP ZTS), Traefik et Cloudflare, qu'on ne
joint pas depuis le poste ; la configuration de Traefik (`traefik.yml`) est hors dépôt. Les codes
à usage unique par SMS sont déjà bornés (30 s par traversée, TCK-842, angle 27) : rien de neuf à
leur sujet, sinon qu'ils tiennent sous les 60 s. La résolution des liens de carte (3 sauts de 4 s)
et la synchronisation de calendrier (10 s, hors verrou) le sont aussi.*

## Angle 66 — Valeurs d'enum métier éditées par le super-admin : qui les lit hors de la console

*Exploré le 2026-10-20 sur `pre-dev` 341c01a24, par l'explorateur. Relu par l'explorateur lui-même : `BusinessEnumService.php`, `EditableBusinessEnums.php`, les deux contrôleurs et les deux FormRequests de la console, `StorePropertyRequest.php`, `UpdatePropertyRequest.php`, les casts de `Property.php`, `BaseResource::enumLabel`, `business-enums.tsx`, la page `/super-admin/enums`, `lib/enums/property.ts`, `property-form/options.ts`, le ticket TCK-214. Mesures par un test temporaire (retiré), base de test créée par la suite, charge 1,96 sur 8 cœurs. Aucun sous-agent. Le relevé porte sur les quatre clés du catalogue (`property_type`, `contract_type`, `title_type`, `rent_period`) ; seule `property_type` a été mesurée, les trois autres suivent le même chemin (lu).*

## Angle 67 — Critères nommés des recherches sauvegardées après un renommage ou une fusion au référentiel

*Exploré le 2026-10-20 sur `pre-dev` 550abfd75, par l'explorateur, seul (aucun sous-agent). Relu :
`TagModeration`, `GeoNeighborhoodModeration`, `QuartierDuFiltre`, `PropertySearchService::buildFilter`
et `alertMatches`, `SavedSearchCriteria`, `SearchService::getMatchingProperties`,
`SendSavedSearchAlerts::traiter`, `ProspectMatcher`, `SendProspectMatchDigest::handle`,
`GeoReferentialController::neighborhoods` et `amenities` ; côté front `types/search.ts` (clé
`tags`), `FilterSidebar` (équipements écrits par nom), `canonique.ts` et la page de liste,
`CustomerForm` (quartiers du prospect en texte libre). Mesures : un test temporaire, retiré, sur
la base de test (charge 2,03 sur 8 cœurs), qui appelle `alertMatches(toSearchParams(criteria))`
— le chemin exact de l'alerte — et `GET /api/public/properties/search` ; `SELECT` par `tinker` sur
la base de développement : 85 recherches sauvegardées, 0 critère `tags`, aucun quartier fusionné
ni renommé, aucun prospect avec des quartiers. Rien n'a été lu en préproduction. Ce qui tient, et
n'a pas d'entrée : un quartier **refusé** garde son texte, et `location=<son nom>` trouve toujours
le bien (mesuré, 1 avant, 1 après) ; un équipement du catalogue ne se renomme ni ne se fusionne
plus (TCK-729, TCK-846) ; une URL `location=<ancien nom>` déjà indexée par un moteur se replie sur
la page de la ville, hors domaine des facettes, et une liste vide porte `noindex`
(`canonique.ts:341-345`, `page.tsx:83`, lu). Aucun service de modération ne lit
`saved_searches` ni `customers` (`grep` sur `app/Services/Geo`, `app/Services/Tags`), et aucun
test ne rejoue une recherche sauvegardée après une décision de modération.*

## Angle 68 — Passage axe au navigateur des écrans connectés (`/app`, console super-admin)

*Exploré le 2026-10-20 sur `pre-dev` 9ddfe61fa, par l'explorateur. Tout a été lancé et relu par
l'explorateur lui-même, sans sous-agent. Montage : `next dev` de l'arbre (port 3298) devant un
**faux API** qui est l'API de l'arbre elle-même servie par `php -S` avec un routeur hors du dépôt :
connexion PostgreSQL passée en `SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY` (aucune
écriture possible dans la base de dev), cache, session et file en mémoire, utilisateur posé en
mémoire depuis le jeton (`auth_token=u<ID>`), second facteur marqué vérifié en mémoire pour ouvrir
la console. Chrome 155 sans tête piloté par CDP, un contexte de navigateur isolé par passage,
`axe-core` 4.13.0 du front injecté, règles `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`
et `best-practice`. Passé à 1280 px : les 51 pages statiques de `/app` en admin d'agence (Dakar
Immo, u2) et les 33 de `/super-admin` (u1) ; à 390 px : la feuille de navigation de cinq pages ;
ouverts au clic : feuille, menu utilisateur, centre de notifications, dialogue d'invitation, menu
« Plus d'actions », sélecteur de date, combobox des agences. **Limites** : base de dev (peu de
lignes par table, photos absentes), un seul profil par coque (ni propriétaire, ni locataire, ni
prestataire, ni agent), aucune page de détail `[id]`, contraste rendu « incomplete » sur les
textes posés sur image non tranché. Un premier passage a été jeté : deux onglets du même profil
Chrome partageaient le cookie `auth_token`, et u1 et u2 s'écrasaient. **Sain** : la feuille
mobile (`role=dialog` nommée, focus dedans, Échap la ferme et rend le focus au bouton), le menu
utilisateur (`role=menu`, focus sur le premier élément), le centre de notifications et le
dialogue d'invitation (nommés, focus dedans) ; aucun tableau, aucune liste de la console ne sort
de violation hors `region`.*

## Angle 69 — Fiche bien, recherche et accueil sous 3G simulé, servis par `next start`

*Exploré le 2026-10-20 sur `pre-dev` f163a4726, par l'explorateur. Tout a été lancé et relu par
l'explorateur lui-même, sans sous-agent. Montage, hors du dépôt : `next build` de production de
l'arbre puis `next start` (port 3392), devant l'API de l'arbre servie par `php -S` avec un routeur
qui journalise chaque appel et sa durée. La session PostgreSQL est en lecture seule
(`PGOPTIONS=-c default_transaction_read_only=on`, relu par `show default_transaction_read_only` →
`on`), cache et session en mémoire, `FRONTEND_URL` posé sur l'origine du montage pour le CORS. Chrome
155 sans tête piloté par CDP, un contexte de navigateur et un cache vide par tour, préréglage « Fast
3G » de DevTools (562,5 ms, 1,47 Mbit/s descendant, 675 kbit/s montant), CPU ×4, écran 412 × 823.
LCP, FCP et tâches longues sont relevés par `PerformanceObserver`, le TBT est la somme des
dépassements de 50 ms après le FCP. Trois tours par page, médianes citées.
**Limites** :
- base de dev, sans photos : les URL de médias visent `localhost:8002`, et toutes les images ont
  échoué. Le LCP mesuré est donc un texte, jamais une photo ;
- `POST …/view` rend 500 sous la lecture seule ;
- la charge de la machine a varié de 2,5 à 12 sur 8 cœurs, donc les TBT ne valent rien, sauf
  quand l'écart est massif ;
- un premier passage a été jeté : CORS refusé, et la fiche montrait alors 16 à 45 tâches longues
  qui ont disparu une fois le CORS corrigé ;
- l'ablation des polices (`Network.setBlockedURLs *.woff2`) n'a rien départagé sous cette charge
  (FCP médian 2 864 ms avec les polices, 2 532 ms sans), et n'a pas d'entrée ;
- les TTFB viennent de `php -S`, pas de PHP-FPM.*

## Angle 70 — Poids JS initial des écrans de `/app`

*Exploré le 2026-10-20 sur `pre-dev` e0275f6b6, par l'explorateur. Tout a été lancé et relu par
l'explorateur lui-même, sans sous-agent. Quatre `next build` de production (Turbopack,
`takussan-web/`, charge 2,3 à 2,5 sur 8 cœurs au départ) : l'arbre tel quel, puis trois ablations
temporaires, retirées depuis (`git checkout -- src`), dont chacune remplace un import par un module
sans dépendance ou un composant par `() => null`. Le JS initial d'une route est compté comme
`scripts/poids-des-routes.mjs` le fait : union des `rootMainFiles` et de tous les `entryJSFiles` du
manifeste client de la route, gzip niveau 6 de Node. La part de chaque module vient de `next
experimental-analyze -o`, dont les morceaux ont été appariés à ceux du build par leur taille brute
(écart sous 1 %). Ces parts sont compressées module par module : elles se comparent entre elles,
pas aux totaux. Aucune page n'a été servie, faute d'API et de session : les durées de chargement ne
sont pas mesurées, ni la charge RSC du document.*

## Angle 71 — Variables d'environnement des services de production du plan F3

*Exploré le 2026-10-20 sur `pre-dev` 1ddc38cd0, par l'explorateur. Tout a été lu et lancé par
l'explorateur lui-même, sans sous-agent : plan F3 étape 1 et D1 étape 2
(`docs/plans/2026-09-13-auto-hebergement-vps-dokploy.md`), relevé des clés de
`docs/infra/hebergement.md`, `docs/infra/prod-drivers.json`, ADR-0060, TCK-720, `config/` et les
lecteurs d'`APP_ENV` dans `app/`. Les clés lues par `config/` ont été confrontées au relevé par
`grep -rhoE "env\('[A-Z0-9_]+'" config` puis `comm`. Limite : les valeurs de Dokploy ne sont pas
lisibles depuis le poste (secrets, et hors du périmètre de l'agent). Les valeurs citées viennent donc
des documents datés qui les ont relevées, et chaque entrée le dit. Côté front, les variables lues par
le serveur Next (`process.env.*` sous `src/`, `docker/`, `next.config.ts`) sont toutes dans la table
F3 de `takussan-web-production` : rien à signaler de ce côté.*

## Angle 72 — Accusés `failed` reçus après coup (SMS et WhatsApp)

*Exploré le 2026-10-20 sur `pre-dev` 90019ce08, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : `UpdateWhatsappDeliveryStatusJob`,
`DeliveryAttemptUpdater`, `DlrReportApplier`, `WhatsappStatusController`, `WhatsappChannel`,
`ServiceWindow`, `SmsRouterDriver`, `PreferenceResolver`, `PhoneVerificationService`,
`DeletionStepUpService`, `LeaseSignatureService::sendCode()`, `LeaseSignatureCodeNotification`,
`HealthcheckService::sms()`, `NotificationDeliveryAttempt`, `docs/features.md` § « Canal WhatsApp
sortant » et `docs/models-spec.md` § 69. Un test temporaire, retiré depuis, sur la base de test
(charge 1,60 / 1,68 / 2,06 sur 8 cœurs). Non mesuré : ce que Meta, Orange, Mtarget et LAfricaMobile
renvoient réellement, en particulier si Meta accepte en 200 un envoi vers un numéro absent de
WhatsApp avant de le dire `failed` par le webhook ; cela est noté « à vérifier » là où une entrée en
dépend. Les webhooks eux-mêmes (jeton, signature, précédence des statuts) sont l'angle 36.*

## Angle 73 — URL signées absolues derrière Traefik et sur le chemin interne du front

*Exploré le 2026-10-20 sur `pre-dev` 14ba88061, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : `bootstrap/app.php` (`trustProxies`), `TrustedProxyList`,
`TrustedProxiesTest`, `docker/Caddyfile`, `PrivateMediaAccess`, les ressources qui émettent une URL
signée ou `route()` (`KycDossierResource`, `DocumentResource`, `PropertyResource`, `MediaResource`,
`InventoryResource`, `MaintenanceRequestResource`, `MessageResource`, `DataExportResource`),
`CrossTenantAuditController::export`, `ExportActivityLogJob`, `ActivityLogExportController`,
`KycDocumentController` et sa route, `LAfricaMobileSmsDriver::buildReturnUrl`, les routes `signed`
de `routes/`, côté front `src/lib/api.ts` (`baseServeur`, `enTetesDuCheminInterne`, `apiFetch`),
`src/lib/relais-api.ts`, les relais `super-admin`, `agencies` et `impersonation/proxy`,
`public-property.ts`, `PropertyDocuments.tsx`, `kyc-queue.tsx`, `kyc.ts`, `CrossTenantAuditTable.tsx`,
ADR-0052 § 5, TCK-853, TCK-546 et `docs/infra/hebergement.md`. Deux tests temporaires, retirés
depuis, sous `php artisan test`, charge 11,94 / 6,23 / 4,78 sur 8 cœurs (forte, mais les mesures
lisent des chaînes, pas des durées). Rien n'a été mesuré hors du poste : ni la préproduction, ni
Traefik, ni Cloudflare. Les hôtes réels ont été remplacés dans les tests par `api-interne:8080` et
`api-publique.example`. Ce que la préproduction sert aujourd'hui se déduit de deux relevés écrits :
`API_INTERNAL_URL` posée sur `takussan-web-preview` le 2026-10-18 (`hebergement.md`), et TCK-853
(`a8cb93116`) contenu dans la référence locale `origin/preview` (`git merge-base --is-ancestor`).*

## Angle 74 — Ce que joint un service voisin de `dokploy-network`

*Exploré le 2026-10-20 sur `pre-dev` a233822b8, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : `deploy/server/compose.data.yml`,
`deploy/takussan/compose.api.yml`, `scripts/check-reseau-par-environnement.mjs`, `docker/Caddyfile`,
`bootstrap/app.php` (`trustProxies`), `TrustedProxyList`, `RestrictIpMiddleware` et les routes qui
l'emploient, `SafeOutboundUrl`, `GeoLinkResolver`, le pilote dompdf de `spatie/laravel-pdf`, côté
front `src/lib/api.ts` (`sautsDeConfiance`, `ipDuVisiteur`, `resolveVisitorIp`), le `Dockerfile` et
`next.config.ts` (`remotePatterns`), `docs/infra/hebergement.md` (relevé de Dokploy, clés par
service, authentification basique), le plan d'auto-hébergement (A4 étapes 5 à 9, D1, F1) et D-71.
Aucun test lancé, rien n'a été mesuré hors du poste : ni le serveur, ni la liste réelle des services
attachés à `dokploy-network`, ni les droits réels des clés Meilisearch. Ce qui est déjà fermé et
n'est pas repris : Redis, un par pile sur le réseau `interne`, injoignable depuis `dokploy-network`
(TCK-880, mesuré sur le serveur le 2026-10-18) ; l'hôte `api` partagé, que la garde
`check-reseau-par-environnement.mjs` refuse dans les URL ; l'étanchéité des bases PostgreSQL entre
environnements (`REVOKE CONNECT`, prouvé par un refus au plan, A4 étape 9 et F1 étape 2) ; les
appels sortants de l'API vers une URL d'utilisateur, bornés aux adresses publiques
(`SafeOutboundUrl`) ou à une liste d'hôtes (`GeoLinkResolver`). La confiance de Laravel envers tout
le sous-réseau est P37.04.*

## Angle 75 — Classes `Notification` historiques hors `NotificationCode`

*Exploré le 2026-10-20 sur `pre-dev` 96392a9cb, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent : `AppDatabaseChannel`, les 22 classes de `AppDatabaseChannel::TYPES` (`via()`, `toArray()`, `toAppNotification()`, émetteurs), `PreferenceResolver`, `NotificationCode::mobile()`/`preferenceEvent()`, `NotificationTarget::derive()`, `AppNotificationResource`, `MobileClassEventsTest`, `AppDatabaseChannelTest`, et côté front `texteNotification.ts` et `NotificationRow.tsx`. Mesures : `php artisan tinker` en lecture (aucune écriture), et une classe de test temporaire (base de test propre, charge 2,24 sur 8 cœurs) qui envoie cinq classes par le canal `database` et relit la ligne par `AppNotificationResource`, retirée avant la fin. La colonne Push (`broadcast` dans ces classes) n'est pas reprise : c'est P13.06. Les quatre classes de bail fermées aux contacts sans compte sont le reste de P48 (TCK-1002), non repris.*

## Angle 76 — Effets aval d'un paiement soldé puis passé à `refunded`

*Exploré le 2026-10-20 sur `pre-dev` 89dbcf997, par l'explorateur. Relu par l'explorateur lui-même :
la branche `REFUNDED` d'`applyStatusToPayment` et `reportedRefundAmount` (`PaymentGatewayService`),
`HasPaymentAttributes` (`paid_amount`, `remaining_amount`), `BookingPaymentService::refund` et
`RefundBookingPaymentRequest`, `SendRentReceiptAfterOnlinePayment`, les trois points qui servent une
quittance (`DocumentPdfController::receipt`, `PublicPaymentLinkController::receipt`,
`BookingPaymentController::receipt`), `PlatformPayoutService` (clôture, `breakdown`, `approve`,
`markPaid`, `cancel`), `PayoutCalculator`, `PayoutService` (`assertItemsInScope`, `createLocked`,
`markProcessed`), `CollectedPayments`, `ExportDataService::payments`, `LeasePaymentResource`,
`CommissionLedgerService`. Mesuré par un test temporaire `tests/Feature/Tmp/ExplorateurTmp76Test.php`
(retiré), sur des payables soldés par l'intégration globale (`EncaissementsPlateforme`) et un
remboursement appliqué par `applyEventToMatchingPayment()` sous son autorité, comme
`PaymentWebhookRefundTest` ; charge 4,66 / 5,07 / 4,61 sur 8 cœurs. Aucun sous-agent. Hors constat,
parce que le code est juste : la quittance n'est plus servie après un remboursement (les trois
points exigent `paid`), et la commission d'agent se calcule sur le bail (`generateFor`), pas sur
l'échéance. La quittance déjà envoyée et l'absence de tout événement sur la transition vers
`refunded` sont P39.07 : elles ne sont pas reprises.*

## Angle 77 — Fichiers du disque `local` dans le volume `storage`

*Exploré le 2026-10-20 sur `pre-dev` 7a867b653, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : écrivains et effaceurs du disque `local` (`grep -rn
"Storage::"` sous `app/`), `deploy/takussan/compose.api.yml`, `Dockerfile`, `docker/seed.sh`,
`AccountDeletionService::anonymize()`, ADR-0044 § A et § D. Deux tests temporaires, retirés
(charge 3,8 puis 4,8 sur 8 cœurs). Limites : ni la préproduction ni son volume n'ont été lus (la
garde interdit ssh et Dokploy) ; la valeur de `FILESYSTEM_DISK` de la préproduction est hors dépôt.
Le partage du volume entre `api`, `worker`, `worker-media` et `scheduler` est sain (lu,
`compose.api.yml:36`, même ancre `x-api` pour les quatre), et le disque de la machine est déjà
surveillé (`deploy/server/seuils.sh`, 75 %) : pas d'entrée pour eux.*

## Angle 78 — Pic mémoire et durée des exports accumulés en tableau

*Exploré le 2026-10-20 sur `pre-dev` 48e7c901f, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : `DataExportBuilder`, `ProcessDataExport`,
`GenerateReportExport`, `ReportingController::export`, `PlatformReportingService`,
`ExportActivityLogJob`, `ActivityLogExporter`, `ActivityLogExportController`,
`CrossTenantAuditController::export`, `HasProfiles::profileTypes()`, `OfxDriver`, `docker/php.ini`,
`deploy/takussan/compose.api.yml`. Mesures par un test temporaire (retiré) sur la base de test
PostgreSQL locale, `XDEBUG_MODE=off`, `memory_limit=-1` : lignes de journal insérées pour un admin
d'agence et un bien (diff `attribute_changes` d'environ 250 octets), surcroît de mémoire par
`memory_reset_peak_usage()` puis `memory_get_peak_usage(true)` au-dessus de l'usage courant (les
mesures successives d'un même processus réutilisent la mémoire déjà prise : les surcroîts sont des
planchers), charge 4,16 / 4,17 / 3,85 sur 8 cœurs. Les durées sont celles du poste, base locale :
celles de la préproduction ne sont pas mesurées. **Écartés, sans entrée** : l'export RGPD
(`DataExportBuilder::payloads()` avec 20 000 lignes de journal dont le titulaire est l'auteur :
8 Mo, 2,9 s) ; le relevé OFX de 10 Mo (`file_get_contents` + `preg_match_all` de `OfxDriver.php:21-34`,
61 515 transactions : 36 Mo de surcroît sous `memory_limit=256M`, rejoué hors application dans
`/tmp`) ; le CSV, déjà traité par TCK-932 (P43.01). Le `failed()` absent des jobs d'export est
l'angle 111.*

## Angle 79 — Appels du serveur Next vers l'API sans délai

*Exploré le 2026-10-20 sur `pre-dev` 4bc743f93, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : `src/lib/api.ts` (`apiFetch`, `apiRequest`),
`src/lib/relais-api.ts`, les 21 route handlers de `src/app/api` qui appellent `fetch`,
`src/app/layout.tsx`, `src/app/(dashboard)/layout.tsx`, `src/lib/queries/public-property.ts`,
`src/lib/access/server-guards.ts`, `MaintenanceBanner.tsx`, `docker/demarrer.mjs` et le Dockerfile
du front, l'adaptateur `NextRequest` de Next 16.3.1. Deux mesures en Node 24.18.0 sur le poste (la
version de l'image, `node:24-bookworm-slim`), contre un serveur TCP local qui accepte la connexion
et ne répond jamais ; charge 2,54 / 3,15 / 3,90 sur 8 cœurs. Non mesuré : un rendu réel de page
(ni `next start` ni build lancés), la préproduction, Traefik et Cloudflare, qu'on ne joint pas
depuis le poste. Le chemin serveur Next → API ne traverse pas Traefik (`API_INTERNAL_URL` vise
`http://takussan-api-preview:8080`, lu `docs/infra/hebergement.md:96`) : devant l'API, la seule
borne est celle de P65.01, dont le sens dans l'image n'est pas établi.*

## Angle 80 — Champs envoyés par les formulaires et écartés par `validated()`

*Exploré le 2026-10-20 sur `pre-dev` 52deccdf8, par l'explorateur. Le balayage vient d'un
sous-agent, sur les modules `src/lib/queries/*.ts` de a à k (environ 60 mutations, aucun champ
`required` jamais envoyé trouvé). Les deux écarts retenus ont été relus par l'explorateur. Les
modules de l à z, les server actions et les écritures directes des composants n'ont **pas** été
relevés : les deux sous-agents qui les couvraient ont été arrêtés avant leur rapport, faute de
budget (angle 114). Les cas déjà connus (P13 `LeasePaymentDialog`, `settings` et `slug` d'agence)
n'ont pas été rouverts.*

## Angle 81 — État du bail face aux écritures d'argent

*Exploré le 2026-10-20 sur `pre-dev` 88d019565, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent : `LeaseService` (`terminate`, `activate`, `completeActivation`, `scheduleUnderLock`), `EarlyTerminationService` (`request`, `confirm`), `LeaseRenewalService::handOver`, `LeasePaymentService::markPaid`, `LeasePaymentController::store`, `LateFeeCalculator`, `ApplyLateFeesJob`, `SendLeasePaymentReminders`, `PaymentGatewayService::isPayable`, `LeasePaymentLinkService::isPayableByNature`, `DepositRefundService::refund`, `RentReviewService`, `LeaseSignatureService`, `AccountDeletionService::collectOpenObligations`, et côté front `DepositRefundBanner`. Les comportements viennent d'un test temporaire (`tests/Feature/TmpExplo81/SondeAngle81Test.php`, base de test PostgreSQL, charge 3,04 / 2,60 / 2,50 sur 8 cœurs), retiré avant la fin. Les comptes de baux viennent de la base de développement, lue en `SELECT` par `tinker` : ils décrivent des seeders, pas la préproduction. Ce qui tient déjà et n'est pas écrit ici : l'échéancier n'est émis que sur un bail `active` (`lease.not_active_schedule`), la création d'une ligne est refusée hors `active` et `terminating` (P46.04), la signature ne s'ouvre qu'en `pending_signature`, le renouvellement annule les échéances du chevauchement, la révision de loyer n'est permise qu'en `active`. La restitution d'une caution jamais encaissée est P04.10 et n'est pas reprise.*

## Angle 82 — Bailleur et membre jugés en dur, hors de `landlordWrites` et des capacités

*Exploré le 2026-10-20 sur `pre-dev` 8dd5b10d6, par l'explorateur. Tout est relu par l'explorateur
lui-même, sans sous-agent : les `landlord_id ===`, `user_id ===`, `staffAgencyId()` et
`isAgencyAdminAt()` de `app/Http`, `app/Rules`, `app/Services` et `app/Policies`, et les dix helpers
d'`EXEMPTIONS_JUSTIFIEES` de `scripts/check-controller-authorization.mjs`. Deux tests temporaires,
retirés, sur la base de test PostgreSQL (charge 2,95 sur 8 cœurs) : bailleur dont l'`OwnerProfile`
est `blocked`, admin d'agence dont le rôle ne porte aucune capacité, agent dont le rôle les porte
toutes (`CreatesAgencyMembers`). Relus et conformes, donc sans entrée : `MarkPaidLeasePaymentRequest`
et `MarkLateFeePaidRequest` (la policy passe avant la branche en dur), `InvoiceService::create`,
`BookingService::create`, `LeaseService::create`, `PropertyVisitController`,
`SuspendTeamMemberRequest`, `ExportController::show`, `PropertyPolicy::update`. Le membre de
plusieurs agences jugé sur l'agence de son profil actif (`staffAgencyId()`) est la règle écrite de
TCK-591 : il n'a pas d'entrée ici. Le cas `POST /api/payments` est déjà en P46.*

## Angle 83 — Clés des colonnes JSON hors `agencies.settings`

*Exploré le 2026-10-20 sur `pre-dev` 33142365f, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent : `agencies.metadata`, `users.metadata`, `users.preferences`, `properties.metadata`, `leases.metadata`, `customers.metadata`, recherchés par `grep` dans `takussan-api/app`, `database/seeders`, `database/factories` et `takussan-web/src`. `users.settings`, `properties.settings`, `leases.settings`, `customers.settings` et `*.preferences` hors `users` n'existent pas (aucun cast, aucune migration). Deux mesures par un test temporaire, retiré depuis (`php artisan test`, charge 5,28 sur 8 cœurs). La base de développement n'a pas été lue : `docker ps` a mis plus de deux minutes à répondre, et la mesure ne dit donc rien des données réellement présentes. Les clés de `users.metadata` (verrou, `force_2fa_reconfigure`) et de `users.preferences` (`city`, `search_intent`, `entry_intent`) ont chacune leur écrivain et leur lecteur. Les clés de l'assistant d'hôte (`primary_city`, `primary_property_type`) acceptées sans être enregistrées relèvent d'une décision du porteur (TCK-966) et ne sont pas reprises ici.*

## Angle 84 — Valeurs chiffrées par ADR-0044 recopiées en clair ailleurs

*Exploré le 2026-10-20 sur `pre-dev` 7fcec6bf3, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent : les types de données des cinq assistants qui écrivent `wizard_drafts` (`OwnerOnboardingWizard`, `AgentOnboardingWizard`, `ServiceProviderOnboardingWizard`, `HostIndividualWizard`, `PropertyWizard`), `Auditable` et la liste blanche de chaque modèle chiffré, les `activity()->withProperties()` d'`app/`, `NotificationService::send` et les trois notifications de passage en agence, `AgencyKindFlipService`, `PayoutService` et les pilotes de versement, `DocumentPdfService` et les vues PDF, les constructeurs de jobs et d'événements qui reçoivent un tableau, `PropertyRedactor`. Rien de chiffré n'est recopié en clair par ces chemins, hors du NINEA d'agence (P84.02) : les brouillons des quatre parcours d'onboarding ne portent que des booléens (`cni_uploaded`, `rib_uploaded`…) et le téléphone, les pièces KYC vont en fichier sur le disque privé, les versements ne gardent que `payout_method_id` et l'identifiant masqué, les notifications ne portent ni RIB ni pièce. Base de développement lue en `SELECT` (tinker) : 0 brouillon ; 0 ligne d'`app_notifications` (`data`, `params`) et 0 `metadata` de `owner_profiles`, `customers`, `agencies`, `leases`, `users`, profils et `documents` avec une clé `rib`, `rib_pro`, `iban`, `ninea`, `tax_id`, `id_number`, `id_document_number`, `monthly_income`, `account_identifier` ; dans `activity_log`, 4 lignes seulement (`Agency`, `created`), qui portent `ninea` vide. La base semée n'a aucun NINEA, aucune demande de passage ni aucun moyen de versement : elle ne dit rien des chemins qu'elle n'exerce pas, d'où la lecture.*

## Angle 85 — Ce que le site public montre d'une agence `individual`

*Exploré le 2026-10-20 sur `pre-dev` 822618abe, par l'explorateur. Relu par l'explorateur lui-même :
`PublicAgencyController` (index, show, properties), `PublicAgentController` (index, show),
`PublicProfileFacts::rolesPublics`, `PropertyResource::buildAgency` et `actsAsAgent`,
`HostIndividualOnboardingService` (`autoOnboard`, `autoSpaceName`, `createAgency`),
`AgencyUpdateRequest`, la fiche `/agencies/[slug]/page.tsx`, `ContactSheet.tsx`,
`PropertyAgentCard.tsx`, `AgencyConfigForm.tsx`, `jsonld-profil.ts`, `docs/features.md:122,399,430`.
Mesuré par un test temporaire (base de test PostgreSQL, charge 5,76 sur 8 cœurs), retiré ensuite :
compte `Awa Diop` (`preferred_language = en`), `POST /api/host/individual/auto-onboard`, un logo
déposé dans la collection `logo`, un bien `published()` de l'agence, puis `GET /api/public/agencies`,
`/api/public/agencies/{slug}`, `/api/public/agents` et `/api/public/properties/{slug}` en anonyme.
Le front n'a été que lu : aucun rendu au navigateur. Le slug de l'espace après le passage en
professionnel est déjà couvert par P49.04 et n'est pas repris. Aucun sous-agent.*

## Angle 86 — Collaborateurs `co_owner` et `viewer` d'un bien

*Exploré le 2026-10-20 sur `pre-dev` 9c967349f, par l'explorateur. Tout est relu par l'explorateur lui-même, sans sous-agent. Les comportements cités comme mesurés viennent d'un test temporaire unique (`TmpExplorateurP86Test`, base de test PostgreSQL, charge 2,99 sur 8 cœurs), retiré avant la fin. La base de développement est lue en `SELECT` seulement : elle ne contient aucune ligne `co_owner` ni `viewer` (voir P86.05). Hors du périmètre de l'angle : ce que l'absence d'écriture de `accepted_at` fait aux rôles `agent` et `manager` (`BookingStakeholders::collaboratorsOf`), laissé sans relevé.*

## Angle 87 — Tris alphabétiques sous la collation `C`

*Exploré le 2026-10-20 sur `pre-dev` a5e212eee, par l'explorateur. Tout est relu par l'explorateur
lui-même, sans sous-agent. Les ordres sont mesurés de deux façons : un test temporaire sur la base
de test PostgreSQL (charge 3,84 / 3,77 / 3,68 sur 8 cœurs, retiré ensuite), et des `SELECT` en
transaction en lecture seule sur la base de développement (`datcollate` = `C`, mesuré), qui ne
contient que des données semées. La règle de référence est l'amendement du 2026-10-19 d'ADR-0025 :
une liste triée sur un nom de personne affiché trie en `COLLATE "und-x-icu"` ; les autres listes
« suivent quand on les touche ». P51.05 (contacts de la messagerie, `fait · TCK-1007`) n'est pas
repris ici : `App\Sorts\CollatedNameSort` n'a qu'un appelant, `MessagingContactController`.*

## Angle 88 — Comptes `blocked` : ce qu'ils reçoivent et qui les propose encore

*Exploré le 2026-10-20 sur `pre-dev` 3eff8de82, par l'explorateur. Tout est relu par l'explorateur
lui-même, sans sous-agent : `User::canOpenSession()`, `UserLifecycleController::block`,
`NotificationService::send`, `CodedNotification::via`, `PreferenceResolver::shouldSend`,
`SendTaskDueReminders`, `SendSavedSearchAlerts`, `SendFavoriteChangeAlerts`,
`MembershipCapabilityResolver::isStaffAt`, `PersonnelDeLAgence`, `PrimaryPropertyContact`,
`ResponsibleAgentAssigner`, `AgentHandoverService`, `AgentAbsenceService`, `TaskController`,
`SetPrimaryContactCustomerRequest`, `CollaboratorEligibleForProperty`, `AgencyController::listMembers`
et, côté front, `fetchAgencyAgents` et ses trois appelants. Les mesures viennent d'un test temporaire
(base de test PostgreSQL, `Notification::fake()`, charge 1,43 / 2,25 / 2,71 sur 8 cœurs), retiré
avant la fin. Le sélecteur de participants de la messagerie est déjà traité (P51.01, fait ·
TCK-972) et n'est pas repris. Rien n'a été mesuré en préproduction ni au navigateur.*

## Angle 89 — Commandes de `release.sh` et `seed.sh` : code de sortie et conclusion du script

*Exploré le 2026-10-21 sur `pre-dev` 05baee08e, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent : `takussan-api/docker/release.sh`, `seed.sh` et `lib.sh` ; les commandes `GeoSyncReferential`, `TagsSyncCatalog`, `EnsureOperationalAlertRules`, `MembershipReconcileSystemRoles` et `SearchVerifyIndexes` ; `GeoReferentialSync`, `GeoReferentialLoader`, `GeoAddressAttacher`, `GeoReindexation` et `TagCatalog` ; `vendor/laravel/scout` (`ImportCommand`, `FlushCommand`, `MeilisearchEngine::flush()`) ; `scripts/test-release-reindex.sh` ; `deploy/takussan/compose.api.yml` et `smoke-api.sh` ; `docs/infra/prod-drivers.json` et `hebergement.md`. Une mesure par un test temporaire (moteur Scout en panne simulé, puis Meilisearch du port 7701, charge 7,43 sur 8 cœurs), retiré avant la fin. Une lecture `SELECT` de la base de développement (port 5433), qui est une base seedée et non la préproduction. Rien n'a été lu en préproduction : la valeur de `SCOUT_QUEUE` qui y est déployée reste inconnue (`hebergement.md:173` n'en cite que la clé). Les codes de sortie de `membership:reconcile-system-roles`, `alerts:ensure-ops-rules` et `scout:import` ont été relus et sont justes : une exception non attrapée sort en 1, et le rejeu au déploiement suivant rattrape bien, comme le script l'annonce. Ils ne font pas l'objet d'une entrée.*

## Angle 90 — Écritures explicites dans l'index face aux transactions et à `SCOUT_QUEUE`

*Exploré le 2026-10-21 sur `pre-dev` b3ea9be21, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent : les sept appels explicites de `app/` (`PropertyTagController`, `BoostLifecycle::writeProperty`, `GeoReindexation`, `SyncAgencyPropertiesSearchIndex`, `RefreshNewBuildSearchLabel`) et leurs appelants (`BoostPurchaseService`, `PropertyObserver`, `AgencyBoostObserver`, `AgencyObserver`, `TagModeration`, `GeoNeighborhoodModeration`, `TagCatalog`, `TagController`, `PropertyController::update`) ; `vendor/laravel/scout` (`Searchable`, `SearchableScope`, `ModelObserver`, `Jobs/MakeSearchable`, `MeilisearchEngine::update`) ; `config/scout.php`, `config/queue.php`, `.env.docker`, `phpunit.xml`, `hebergement.md`. Mesures par un test temporaire `TmpExplorateurP90Test` (base de test PostgreSQL, Meilisearch du port 7701, charge 4,33 / 3,78 / 7,29 sur 8 cœurs, retiré ensuite), sous la configuration de la suite (`SCOUT_QUEUE=false`). La valeur de `SCOUT_QUEUE` en préproduction n'est pas relevée (`hebergement.md:173` nomme la clé, sans valeur) : tout ce qui suit vaut pour `SCOUT_QUEUE=false`, défaut de `config/scout.php:59` et valeur de `.env.docker:210`.*

## Angle 91 — Bornes `max:` des FormRequests face aux `varchar(N)`

*Exploré le 2026-10-21 sur `pre-dev` 1c496b042, par l'explorateur, sans sous-agent. Méthode : les 394 colonnes `character varying` lues dans `information_schema.columns` de la base de développement (5433, en `SELECT` ; 264 en 255, 130 plus courtes), puis les règles de 269 FormRequests sur 288 instanciées par un script hors dépôt (les 19 autres exigent une route liée, relues à la main), rapprochées par nom de clé. Le rapprochement par nom est approximatif : il a donné 134 candidats, dont 66 couples « `string` sans `max` ». Seuls ceux qui visent la table écrite ont été relus jusqu'à l'écriture. Les 500 ont été établis par deux tests Feature temporaires, un cas par méthode, retirés depuis ; charge 2,90 / 2,65 / 4,57 puis 1,75 / 2,29 / 4,10 sur 8 cœurs. Le front de ce dépôt borne tous les champs ci-dessous avant l'envoi (lu, `src/lib/schemas/`). Le défaut touche donc les clients directs de l'API, comme à l'angle 54. Une `QueryException` n'est pas traduite par `bootstrap/app.php` (l. 129-131, voir P54.07) : chaque cas rend un 500 générique et un rapport d'erreur. Ce qui tient : tous les téléphones validés par `TelephoneJoignable` (clients, visites gérées, profil, `ResendPhoneVerificationRequest`) sont réduits à l'E.164, 16 caractères au plus (lu, `TelephoneJoignable.php`) ; la visite demandée par un non-gestionnaire prend nom et téléphone du compte, pas de la requête (lu, `PropertyVisitController.php:142-147`, noms bornés à 100) ; `platform_hold_reason` reçoit le `reason_code` requis (lu, `DecideModerationQueueRequest.php:37`) ; `POST /api/conversations` avec un `subject` de 256 caractères rend 422 (mesuré).*

## Angle 92 — Contraintes `UNIQUE` sans garde : doublon rendu en 500

*Exploré le 2026-10-21 sur `pre-dev` 50b3bab4d, par l'explorateur. Relu par l'explorateur :
`bootstrap/app.php:131-178` (aucun rendu de `UniqueConstraintViolationException` : seule une
`ApiError` ou une `HttpException` est traduite, l. 129-130), `SavedSearchController.php:29-48`,
`StoreSavedSearchRequest.php:50-60`, `UpdateSavedSearchRequest.php:46-55`,
`SaveSearchDialog.tsx:66-79,103,141-142`, `AgencyMemberRoleController.php:120-146`, `SoftDeletes` des
deux profils, `StoreKpiConfigRequest.php:44`, `UpdateKpiConfigRequest.php:44`,
`KpiConfigController.php:50-56`, les règles `license_number`, `StoreTagRequest.php:40`,
`OAuthProvisioningService.php:64-67`, `GroupConversationService.php:117-160`,
`AgencyRoleService.php:166-180`, et l'inventaire des index uniques des migrations (`grep`). Le reste
vient de trois sous-agents en lecture seule (inventaire des écrivains, 60 contraintes) ; ce qu'il
en reste non relu est écrit « à vérifier ». Mesure : un test temporaire (retiré) sur la base de test
PostgreSQL, charge `3.09 4.12 4.86` sur 8 cœurs. Hors de l'angle : `firstOrCreate` et
`updateOrCreate` de Laravel 13.25 rattrapent la course par `createOrFirst` (rapport de sous-agent,
`vendor/…/Eloquent/Builder.php:710-750`, à vérifier), donc les écrivains qui les emploient sur un
modèle sans `SoftDeletes` n'ont pas été retenus.*

## Angle 93 — Indicateurs des tableaux de bord et du relevé : valeurs fausses sur des données réelles

*Exploré le 2026-10-21 sur `pre-dev` 964dded11, par l'explorateur, sans sous-agent. Relu par
l'explorateur : `DashboardAgencyService.php` (en entier), `KpiResolver.php`, `PortfolioMetrics.php`
(en entier), `CollectedPayments.php`, `PortfolioScope.php`, `TeamPerformanceService.php` (en entier),
`OwnerStatementService.php` (en entier), `PayoutCalculator.php:38-76`, `AgencyStatsController.php`,
`CheckThresholdAlertsCommand.php`, `ThresholdAlert.php`, `AgencyMeMetrics.php`,
`SendOwnerStatements.php:27-34`, `AgencyKpis.tsx:1-60`, le ticket TCK-595 (§ 5 bis, § 6, AC5, AC12) et
les tests `DashboardAgencyTest`, `DashboardOwnerMetricsTest`, `TeamPerformanceTest`,
`OwnerStatementTest`, `ThresholdAlertTest`. La prémisse de l'angle ne tient qu'en partie : TCK-595 a
écrit des tests de valeur pour l'occupation, l'encaissé, l'impayé, le net reversé et les cautions. Les
mesures viennent d'un test temporaire (`tests/Feature/TmpExplorateur/SondeAngle93Test.php`, retiré),
lancé sur la base de test PostgreSQL, charge 2,28 / 3,14 / 3,98 sur 8 cœurs. `DashboardAgentService`,
`DashboardOwnerService` et `AgingBalanceService` n'ont pas été relus au-delà de leurs appels.*

## Angle 94 — Réponses composées à la main dans les contrôleurs : dates hors ADR-0018

*Exploré le 2026-10-21 sur `pre-dev` 4ac33ffcb, par l'explorateur. J'ai relu moi-même les sites
cités : `TaskController::format`, `Admin\AgencyUpgradeRequestController::show`,
`Me\ServiceProviderProfileController::show`, `AgencyDetailController`, `ScheduledTaskInspector`,
`HealthcheckService::scheduler`, `FailedJobService::present`, `CalendarEventCollector`,
`PaymentController::leaseRow`, `AuditLogController`, et côté front `lib/format.ts`,
`calendar-date.ts`, `components/calendar/dates.ts`. Un sous-agent a balayé les services `Admin`,
`Dashboard`, `Reporting` et les contrôleurs `Api/` à la recherche de valeurs SQL brutes. Il a
trouvé `FailedJobService:75`, `CustomerController:208` et `AgentProfileController:39`, et je les ai
relus tous les trois. Les types de colonne et les chaînes rendues par PostgreSQL ont été lus en
`SELECT` sur la base de développement. Les contrôleurs hors `Api/` (`Public/`, iCal) n'ont pas été
balayés. Sur les enums : un enum adossé sort en `value` par `json_encode`, et je n'ai trouvé aucun
écart de fond entre les contrôleurs et les ressources (voir P94.05).*

## Angle 95 — Réponse d'une écriture face au `show` du même modèle

*Exploré le 2026-10-21 sur `pre-dev` 9e538f79b, par l'explorateur. Les trois exemples de l'intitulé sont déjà couverts : `PropertyCollaboratorController` (P61.01, `commission_share` en chaîne compris), `PropertyTagController::sync` et `CustomerController::setPrimaryContact` (P61.04, P94.04) ; ils ne sont pas repris. Le relevé des autres contrôleurs vient de deux sous-agents en lecture seule (contrôleurs A–L et M–Z), chacun chargé de dire si le front lit la réponse d'écriture. Relu par l'explorateur lui-même : `LeaseController` (`store`, `show`, `update`), `InventoryController` (`store`, `show`, `update`), `LeaseResource.php:14-22,101-105`, `InventoryResource.php:18-24,56-66`, `BookingController.php:46-104`, `MaintenanceRequestController` (`index`, `store`, `show`, `update`), `MaintenanceRequestResource::isDetailRequest`, `PropertyResource.php:48-61`, `ConversationController::update`, `::sendMessage` et `::messages`, `ConversationParticipantController.php:80-85`, `ConversationResource.php:61`, `InvoiceController.php:55-95`, `PayoutController.php:60-81`, `PayoutResource.php:26,45`, `Admin/PlatformPayoutController.php:30-70`, `TagController.php:54-60,161`, `Admin/AgencySubscriptionController.php:36-44`, `ReviewController.php:160-171`, `Me/AgentProfileController.php:175-183`, `Me/ServiceProviderProfileController.php:196-203`, `PropertyContactController`, `AgencyController` ; côté front, les dix-neuf `setQueryData` de `src/`, `ContactsSurPlaceDuBien.tsx:64-77`, `PropertyCollaboratorsPanel.tsx:56-62`, `useSendMessage`, `lib/queries/bookings.ts:102-134`, `AgencyConfigForm.tsx:125-220`, `lib/queries/agencies.ts:121-150`, les actions de `admin-agency.ts` et `dashboard-customers.ts`. Les lignes front citées en « (sous-agent) » n'ont pas été relues. Aucun test lancé, aucune requête en base : tout est établi en lecture.*

*Ce que le relevé n'a pas trouvé : aucune écriture dont la réponse divergente est aujourd'hui rendue à l'écran. Les seuls appelants qui réutilisent une réponse d'écriture (`BookingTunnel`, `DocumentShareDialog`, `NotificationBell`, `NotificationPreferencesMatrix`, `PropertyCollaboratorsPanel`, `AgencyConfigForm`, `ContactLeadsInbox`) lisent des clés présentes des deux côtés ; les autres invalident et relisent, ou ne gardent que `id` ou `status`. Les entrées ci-dessous sont donc des risques, pas des défauts.*

## Angle 96 — Règles `exists:` sur une table à suppression douce

*Exploré le 2026-10-21 sur `pre-dev` 3246a9611, par l'explorateur. Relu par l'explorateur lui-même : l'inventaire `grep -rnE "exists:(users|agencies|properties|customers|leases|guarantors|conversations)|Rule::exists"` sur `app/` (tables dont le modèle porte `SoftDeletes`, relevées par `grep -rl SoftDeletes app/Models` et les migrations), puis, pour chaque règle restante, le contrôleur ou le service qui consomme l'identifiant, et les règles maison de `app/Rules/`. Les `exists:leases,id`, `exists:conversations,id` et `exists:properties,id` de l'angle 62 ont déjà été retirés (TCK-1069 à TCK-1072) ; seul `UpdatePropertyRequest.php:75` borne déjà sa règle par `->whereNull('deleted_at')`. Mesuré par un test temporaire `tests/Feature/TmpExplorateur/SondeAngle96Test.php` (base de test créée par le test, charge `{ 6.59 6.40 4.09 }` sur 8 cœurs), retiré depuis ; les comptes et agences y sont supprimés par `->delete()`, pas par `AccountDeletionService`. Aucun sous-agent. Hors périmètre : les contraintes `unique` face aux lignes supprimées (angle 92).*

## Angle 97 — Liens d'action des courriels : page visée, authentification, hôte

*Exploré le 2026-10-21 sur `pre-dev` 6e5cee59b, par l'explorateur. Relu par l'explorateur lui-même : l'inventaire `grep -rn -e '->action(' -e frontend_url -e "url(" -e "route(" -e SignedRoute app/Notifications app/Mail` (17 classes à lien, plus `CodedNotification` et ses 20 cibles de `NotificationTarget::PATHS`), les trois vues `resources/views/emails/*`, `AppServiceProvider.php:917-940` (liens de vérification et de réinitialisation), `routes/web.php`, puis côté front l'arborescence des `page.tsx`, `src/proxy.ts`, la mise en page de la console super-admin et les lecteurs de chaque paramètre de requête émis. Mesuré : `php artisan tinker` (hôte de `url()` hors requête), `php artisan route:list --path=app/overview`, et un test Vitest temporaire du proxy (`src/__tests__/expl97-temp.test.ts`, charge `{ 2.02 3.20 3.64 }` sur 8 cœurs), retiré depuis. Écarté parce que déjà traité : l'archive RGPD (TCK-575), l'export de rapport (`ReportExportDownloadTest`) et l'export du journal d'audit (ligne `Mesure` du 2026-10-20 sur `AgencyAuditScopeTest`). Les envois aux contacts sans compte ne portent pas de lien de console : les visites et l'accusé de demande passent `null` comme cible, et `ContactSansCompte::fromCustomer` ne porte pas d'e-mail (lu, `ContactSansCompte.php:39-48`). Hors périmètre : les liens des SMS et WhatsApp. Aucun sous-agent.*

## Angle 98 — Écrans d'écriture de la console super-admin : ce qu'ils changent hors de la console

*Exploré le 2026-10-21 sur `pre-dev` ff503b661, par l'explorateur. Relus par l'explorateur lui-même : les réglages plateforme (catalogue `EditablePlatformSettings`, chaque clé suivie jusqu'à son lecteur), les modèles de notification (`NotificationTemplateService`, `NotificationRenderer`, `NotificationCode`), l'évaluation des drapeaux, le tri des annonces, le schéma des intégrations et les pilotes SMS, la route de webhook Lemon Squeezy et `shouldBlock` de la maintenance. Deux sous-agents en lecture seule ont balayé annonces, drapeaux et maintenance d'une part, intégrations de l'autre ; chaque 🔴 ci-dessous a été relu à la source. Mesures par `tinker` en lecture sur la base de développement : une ligne `feature_flags` (`host_auto_space`, `segments_json` nul), aucune annonce, l'évaluation faite sur des modèles non enregistrés. Les valeurs réelles des environnements (secret Lemon Squeezy, intégrations de préproduction) ne se voient pas d'ici. Déjà couverts et non repris : P66.* (enums métier), les libellés mêlés des schémas (entrée sur `MailProvider`), les langues des gabarits (TCK-748), la route `settings/public` sans appelant, D-64.*

## Angle 99 — Critères de ville et de région rangés par nom face au chargeur du référentiel

*Exploré le 2026-10-21 sur `pre-dev` 061983a9f, par l'explorateur, seul (aucun sous-agent). Relu :
`GeoReferentialLoader` (ville, région, quartier), `GeoAddressCanonicalizer` (règles 1 et 5),
`PropertySearchService::buildFilter()` (`city`, `region`, `cities`), `SavedSearchCriteria`,
`QuartierDuFiltre::idsDuReferentiel()`, `GeoNeighborhoodModeration::renommer()`,
`ProspectMatcher` (`propertiesFor`, `customersFor`, `whereListAccepts`), `extract.mjs` et
`corrections.json` du jeu, `docker/release.sh:21` (`geo:sync-referential` à chaque mise en
service), ADR-0062 §3, §4 et §8, TCK-787 et TCK-1080 ; côté front `FilterSidebar`,
`ChoixDuReferentiel` (`region` écrite pour une ville homonyme seulement) et `CustomerForm`
(villes du prospect en texte libre). Mesures : un test temporaire, retiré, sur la base de test
(charge 1,52 puis 1,49 sur 8 cœurs), qui charge le jeu `tests/fixtures/geo/v1` modifié par
`geo:sync-referential` et rejoue `alertMatches(SavedSearchCriteria::toSearchParams(criteria))` —
le chemin des alertes, comptes et sans compte (`RecordPublicSearchAlert` écrit un
`SavedSearch`) — et `ProspectMatcher` dans les deux sens. `SELECT` par `tinker` sur la base de
développement : 85 recherches sauvegardées, aucune avec `city`, `cities` ou `region` ; 564
prospects, aucun avec `seeking_cities` ; 504 villes. Rien n'a été lu en préproduction, et aucun
renommage n'a été observé dans le jeu versionné : les entrées décrivent ce que fera le prochain
jeu qui renomme. Ce qui tient, et n'a pas d'entrée : une ville renommée par le jeu réécrit
`addresses.city` et réindexe (TCK-787, mesuré : `city=<nouveau nom>` → 1) ; le sitemap tire ses
villes des facettes de l'index et suit donc le nouveau nom.*

## Angle 100 — `fields[…]` du front face aux `$queryFields`, et ce que l'écran lit hors de sa demande

*Exploré le 2026-10-21 sur `pre-dev` 6e44a0b91, par l'explorateur. Relu et mesuré par l'explorateur lui-même :
- l'inventaire des `fields[…]` du front, extrait par l'API du compilateur TypeScript, constantes importées résolues : 97 occurrences, 82 sites d'appel, `__tests__` exclus ;
- les listes blanches réelles de l'API, prises par réflexion dans `tinker` sur les 95 modèles (`getAllAllowedQueryFields`, imbriquées comprises) ;
- l'endpoint de chaque site, relié par `route:list` au contrôleur et à son `buildQuery`.

Ce qui vient d'un sous-agent, relu ensuite : il a lu les composants de dix listes, et c'est lui qui a relevé `deposit_paid`, que l'explorateur a revérifié avant d'écrire P100.02.

Limites :
- la résolution est statique, et 4 sites aux colonnes calculées ont été relus à la main ;
- le rapprochement chemin → route est fait par proximité dans le fichier, puis revérifié pour les sites ambigus ;
- les mesures sont prises sur une base de test et sur la base de développement en `SELECT`.*

## Angle 101 — Axe au navigateur des écrans `/app` des autres profils et des pages de détail

*Exploré le 2026-10-21 sur `pre-dev` 464389140, par l'explorateur. Tout a été lancé et relu par
l'explorateur lui-même, sans sous-agent. Montage de l'angle 68 rejoué hors du dépôt : `next dev` de
l'arbre (port 3298) devant l'API de l'arbre servie par `php -S` (connexion PostgreSQL en
`SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY`, toute méthode autre que `GET` refusée en
405), utilisateur posé depuis le jeton `u<ID>`, Chrome 156 sans tête par CDP, un contexte isolé par
passage, `axe-core` du front, règles `wcag2a/aa`, `wcag21a/aa`, `wcag22aa`, `best-practice`. Passé à
1280 px : propriétaire u7 (18 pages), locataire u103 (13), prestataire u17 (9), agent u3 (12) ; pages
de détail en admin d'agence u2 (`/app/properties/1`, `/app/customers/1`, `/app/maintenance/21`,
`/app/inventories/1`, `/app/leases/1`, `/app/bookings/1`, `/app/visits/2387`, `/app/documents/1`),
u7 (`/app/leases/29`, `/app/properties/1`) et u103 (`/app/leases/366`). **Limite payée en cours de
passage** : sous l'API en lecture seule, le `POST /api/me/welcome-seen` est refusé, et la fenêtre de
bienvenue (`WelcomeModal`) se rouvre à chaque page du propriétaire, du locataire et de l'agent. Axe
ignore ce qu'elle rend inerte : le premier relevé de ces trois profils (zéro violation hors de la
fenêtre) ne mesurait qu'elle, et a été repris en fermant la fenêtre par « Passer » sur quelques pages
seulement (u7 : 4, u103 : 3, u3 : 3). Le reste de ces trois profils n'est donc **pas**
relevé. Non relevés non plus : 390 px, dialogues des pages de détail, base de dev (peu de lignes).
`region` (lien d'évitement hors repère) sort partout et relève de P68.08, non repris. **Sain** :
la fenêtre de bienvenue elle-même (nommée, aucune violation), les fiches bien, client, maintenance,
état des lieux, bail, réservation et visite hors `region`.*

## Angle 102 — Cartes de bien masquées au rendu serveur hors de la grille de recherche

*Exploré le 2026-10-21 sur `pre-dev` dadb26e5c, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent : `PropertyCard.tsx` et ses six appelants (`grep -rn "<PropertyCard\b" src`), les quatre variantes de `cards/` et `PropertyRow`, `HomepageDiscovery`, `PortfolioTabs` (fiches agence et agent), `IndexDeProfils`, `PublicFavoritesPage`, `FavoritesList`, `PropertySimilar`, `CompareClient`, `card-stagger.ts` et les animations de `globals.css`. Un test vitest temporaire, retiré, a rendu la page d'un bien retiré par `renderToString`. Rien n'a été mesuré au navigateur : ni LCP, ni rendu sans JS, ni position du pli. Écartés après lecture, parce que leur état initial ne dépend d'aucun effet : l'accueil (`PropertyRow` et ses quatre variantes en `animate-card-enter`, sections en `animate-section-enter`, CSS seul, données reçues du serveur), les fiches agence et agent (`PropertyCardStandard`), les index de profils (aucune animation), les favoris et les biens similaires de la fiche (données chargées au client, donc absentes du HTML de toute façon, et premières cartes en `priority`).*

## Angle 103 — Appels du navigateur à l'hydratation des pages publiques

*Exploré le 2026-10-21 sur `pre-dev` 0acc2203f, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent : le layout racine et ses fournisseurs montés pour tout le site (`UserLocationProvider`, `FeatureFlagProvider`, `AuthProvider`, `BandeauxDuSite`, `MaintenanceBanner`, `GlobalAnnouncementBanner`), `Navbar`, `HomepageDiscovery` et `useHomepageDiscovery`, `PropertySimilar`, `usePropertyReviews`, `useSuggest`, `referentiel-public.ts`, `apiFetch` et `apiRequest` (`src/lib/api.ts`), `config/cors.php`, `routes/api/geo.php`, `routes/api/public.php`, `PublicPropertyTypeController`, `HomepageDiscoveryService::resolveNearRow()`. Mesures par trois tests PHPUnit temporaires, retirés, sur la base de test (charge 9,00 / 6,45 / 7,14 sur 8 cœurs). Ni le front ni l'API ne tournaient : aucune frise réseau n'a été relevée, les durées sous Fast 3G citées viennent de l'angle 69 (P69.06). Ce que P69.06 a déjà traité (le référentiel du panneau chargé à la seule visibilité, TCK-1088) n'a pas d'entrée.*

## Angle 104 — Poids JS initial des écrans de la console `/super-admin`

*Exploré le 2026-10-21 sur `pre-dev` 71e1c1286, par l'explorateur. Tout a été lancé et relu par
l'explorateur lui-même, sans sous-agent. Deux `next build` de production (Turbopack,
`takussan-web/`, charge 5,4 puis 2,5 sur 8 cœurs au départ, 11 min chacun) : l'arbre tel quel, puis
une build d'ablation où quatre retraits temporaires portent chacun sur un écran différent, retirés
depuis (`git checkout -- src`). Le JS initial est compté comme `scripts/poids-des-routes.mjs` le
fait (union des `rootMainFiles` et des `entryJSFiles`, gzip 6), par un script temporaire hors dépôt
qui sépare aussi la coque (tout sauf l'entrée de la page) et la part propre à la page. Les chemins
d'import viennent de `src/test/graphe-client.ts`, appelé hors de Vitest sur les 37 pages et le
layout ; c'est un plancher, la mesure est celle du build. Aucune page n'a été servie : ni durée de
chargement, ni charge RSC. Ce qui n'a pas donné d'entrée : il n'existe **aucun** fichier `index.ts`
sous `components/admin/super` (mesuré, `find`), contrairement à ce que l'intitulé de l'angle
supposait ; la coque pèse 310,8 à 310,9 Kio sur chacun des 37 écrans, moins que celle de `/app`
(P70.05), et `TotpEnrollment` y est comme dans `/app` (voir P70.05, classée V2) ; deux ablations sont
restées dans la marge : `PayoutDetailPanel` remplacé par `() => null` sur `/super-admin/payouts`
(388,4 → 385,1, react-day-picker reste par un autre chemin, non relevé) et `AgencyOnboardingDialog`
sur `/super-admin/agencies` (380,6 → 377,2) ; les graphiques de `/super-admin/reports` ouvrent sur
l'onglet `growth`, qui affiche lui-même le sélecteur de dates.*

## Angle 105 — Charge RSC d'un document `/app` servi : les dictionnaires imbriqués

*Exploré le 2026-10-21 sur `pre-dev` 711bafca3, par l'explorateur. Tout a été lancé et relu par
l'explorateur lui-même, sans sous-agent. Documents servis par `next start` sur le build de
production déjà présent dans l'arbre (construit à 23:30, après le dernier commit de
`takussan-web/`, 28d065a6e), derrière une **API factice** locale (un serveur Node hors dépôt qui
rend un utilisateur à `/api/auth/me` et une liste vide partout ailleurs) : ni la base de
développement ni l'API réelle n'ont été touchées. Les données des écrans sont donc vides, et la
part des dictionnaires est un **plafond** : sur un écran rempli, le reste du document pèse plus.
Deux profils simulés : `tenant` (`/app/overview/tenant`, `/app/favorites`, `/app/profile`) et
`agency_admin` (`/app/agency`, `/app/properties`). La charge RSC est relue dans les
`self.__next_f.push` du document ; « gzip » est un `zlib.gzipSync` niveau 6, recoupé par l'octet
servi (`/app/favorites` : 89 115 o sur le fil en `Content-Encoding: gzip`). La part d'un
dictionnaire est la différence entre le document et le même document où chaque objet
`"messages":{…}` est remplacé par `{}`. Les espaces « atteints » par un écran sont comptés par
`espacesAtteignables` de `scripts/i18n-namespaces-scan.mjs`, sur la page et la chaîne de ses
layouts, `loading` et `error` : c'est le même dérivateur que la table, appliqué page par page.
Charge de la machine au départ : 4,99 / 4,15 / 4,84 sur 8 cœurs. Ce qui n'a pas donné d'entrée :
le préchargement (`prefetch`) des liens vers `/app/agency` n'a pas été observé au navigateur.*

## Angle 106 — Branches que le code ne prend qu'en `APP_ENV=production`

*Exploré le 2026-10-21 sur `pre-dev` 34ddbb0b1, par l'explorateur. Tout a été lu et lancé par
l'explorateur lui-même, sans sous-agent : les lecteurs de l'environnement dans `app/`, `bootstrap/`,
`config/` et `routes/` (`grep -rnE "environment\(|isProduction\(|'production'"` → quatre sites
d'`APP_ENV` et deux d'`APP_URL`), `takussan-api/docker/release.sh` (aucune commande `Confirmable`),
et côté front les branches sur `NODE_ENV` (préproduction et production servent toutes deux un
`next build`, donc les prennent ensemble : rien à signaler). Ablation : les deux branches
`production` de l'API retirées ensemble, puis les huit classes qui citent leurs fichiers lancées une
à une (charge 3,38 / 3,22 / 3,85 sur 8 cœurs), puis le code remis. Limite : la sélection des classes
vient d'un `grep` sur les tests, non de la carte d'impact. Réponse à la question de l'angle :
`AddRobotsTagOutsideProduction` (`AddRobotsTagOutsideProductionTest.php:38-57`), `OtpPreview::enabled()`
(`OtpPreviewTest.php:115-123`), le pilote `log` de `config/sms.php` (`SmsLogFallbackTest`, `staging`
et `production` compris) et la signature WhatsApp (`WhatsappStatusWebhookTest.php:217-229`) sont
éprouvés dans leur environnement ; les deux branches ci-dessous ne le sont pas.*

## Angle 107 — Champs de contact du profil : lus par les chemins qui envoient, ou seulement affichés

*Exploré le 2026-10-22 sur `pre-dev` cb29105b6, par l'explorateur. Tout a été lu et lancé par
l'explorateur lui-même, sans sous-agent : les lecteurs de chaque champ dans `app/` et
`takussan-web/src` (`grep -rn` champ par champ), les canaux `SmsChannel` et `WhatsappChannel`,
`PreferenceResolver`, les envois de codes (`PhoneVerificationService::deliver`, `PhoneChangeGuard`,
`LeaseSignatureService::sendCode`, `PhoneLoginService`), et la base de développement en `SELECT`
(305 comptes, seedés : elle ne dit rien d'une production). Un test temporaire, retiré, a mesuré
deux comportements (charge 3,65 sur 8 cœurs). Ce que l'angle demandait et qui tient sans entrée :
`phone_whatsapp` est lu par le routage depuis TCK-1094 (P72.02) ; `preferred_language` est suivi
par les notifications (`HasLocalePreference`), les codes SMS, le résumé, le flux d'agenda et le
PDF de devis ; `secondary_phone*` est, comme TCK-633 l'écrit, un numéro de publication que seul
`PropertyContactNumbers` sert, jamais un canal d'envoi ; les heures calmes ne sont pas un champ
du profil mais une fenêtre ARTP de la plateforme (`config/sms.php:125-130`, Dakar, SMS seuls).
Le résumé et `email_frequency` sont déjà relevés par P11.08.*

## Angle 108 — Ce que l'API tire encore de la requête sur le chemin interne du front

*Exploré le 2026-10-22 sur `pre-dev` 87a515abd, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : `AppServiceProvider::bootUrlRoot()` (TCK-1058),
`RelativeSignedUrl`, `PrivateMediaAccess`, ses trois appelants qui redirigent
(`PrivateMediaController`, `PublicPropertyDocumentController`, `DocumentVersionController::download`),
`NotificationUnsubscribeController`, `AbstractOAuthController`, `CountBoostImpressions`,
`VisitorFingerprint`, `ContactLeadService`, `LeaseSignatureService`, `ActivityLogExporter`,
`PaginationMeta`, `Illuminate\Pagination\PaginationState` et `Request::url()` du framework ; côté
front `src/lib/api.ts` (`apiFetch`, `apiRequest`, `enTetesServeurAmont`), `src/lib/relais-api.ts`,
le relais `impersonation/proxy`, les 26 fichiers qui joignent l'API par `urlApiServeur`/`apiUrl()`
hors d'`apiRequest`, `src/app/actions/property.ts`, `share-reception.ts`, `profile-portfolio.ts`.
Balayage par `grep` de `app/` pour `secure()`, `getHost()`, `root()`, `url()`, `fullUrl()`,
`userAgent()`, `ip()`, `header('Origin'|'Referer'|'Host')` : aucune lecture directe de l'hôte ni du
schéma dans le code de l'application ; ce qui reste passe par le framework (pagination) ou par les
en-têtes que le front ne relaie pas (`User-Agent`). Un test temporaire, retiré, sous
`php artisan test` (charge 4,18 / 4,22 / 4,00 sur 8 cœurs) ; une mesure de `fetch` de Node 24.18 sur
un écouteur local ; deux lectures en `SELECT` de la base de développement (données de seeders, pas
de trafic réel). Rien n'a été mesuré hors du poste.*

*Ce qui a été écarté : les redirections `Location` que suivrait le `fetch` de Node. Les trois
`PrivateMediaAccess::redirect()` ne sont atteintes que par le navigateur (liens signés en `href`,
lien du document publié) ou par personne (`document-versions.download`, P108.04) ; le partage de
document sert en flux et se télécharge du navigateur (`share-reception.ts:49-58`) ; aucun relais
serveur ne vise aujourd'hui une route qui redirige (lu). L'hôte des URL signées et des `route()` est
fixé par `APP_URL` depuis TCK-1058 (lu, `AppServiceProvider.php:392-403`).*

## Angle 109 — Images des PDF rendus par dompdf

*Exploré le 2026-10-22 sur `pre-dev` a49b315a0, par l'explorateur, sans sous-agent. Relus par
l'explorateur : `DocumentPdfService`, `PdfImageEmbedder`, `PaymentReceiptPdf`, les huit vues de
`resources/views/pdf/`, `InventoryController::downloadPdf` et `groupRoomPhotos`,
`InventorySignRequest`, `LeaseSignatureService::request`, `MediaUploadRequest`, `Agency::registerMediaCollections`,
la configuration du paquet (`vendor/spatie/laravel-pdf/config/laravel-pdf.php`, aucun
`config/laravel-pdf.php` dans le dépôt), `DomPdfDriver` et, dans dompdf 3, `Image\Cache::resolve_url`,
`Css\Style` (`display`) et le rendu de `alt`. Mesures par scripts PHP hors du dépôt (`/tmp`),
rendu en mémoire, base de développement lue en `SELECT` (4 agences, 4 logos `image/png` sur le
disque `public`). Le pilote de la préproduction n'est pas relevé : `LARAVEL_PDF_DRIVER` y est une
clé « fixée par le plan » (`docs/infra/hebergement.md:169`), que le plan d'auto-hébergement pose à
`dompdf` (`docs/plans/2026-09-13-auto-hebergement-vps-dokploy.md:3532`) ; sa valeur dans Dokploy
n'est pas relue. `.env.example`, `.env.docker` et `phpunit.xml` déclarent `dompdf`. Déjà fermé et
non repris : les photos d'état des lieux, embarquées en URI `data:` depuis le disque privé
(TCK-538, `MediaDiskPrivatePhotosTest`), et les signatures, stockées en URI `data:image/png`
(`InventorySignRequest`) ; la photo HEIC absente du PDF est P10.06 (`PdfImageEmbedder.php:30`,
déjà relevée).*

## Angle 110 — Rapprochement bancaire d'un encaissement remboursé après coup

*Exploré le 2026-10-22 sur `pre-dev` 6d216605a, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `ReconciliationManager`, `ReconciliationMatcher`, `PaymentSearchService`, la branche `REFUNDED` de `PaymentGatewayService` (l. 796-830) et `applyPendingRefund` (l. 1362-1395), `BookingPaymentService::refund`, `InvoiceService` (`markPaid`, `cancel`), `OverdueReminderService`, `BankStatementLineResource`, `StatementDetail.tsx`, ADR-0039. Mesuré par un test Feature temporaire (`tests/Feature/TmpExplorateur/SondeP110Test.php`, retiré depuis), par les services et non par HTTP, pour ne pas passer la 2FA des sorties d'argent. Charge 2,85 / 3,94 / 4,20 sur 8 cœurs. Il n'existe que deux chemins vers `refunded` : le webhook (loyer ou acompte) et le geste manuel `POST /api/booking-payments/{p}/refund` (acompte seul). Une facture n'a pas de statut `refunded`, et le webhook n'y écrit rien (`writeStatus`, l. 1565-1595, question ouverte D-51). Voir les angles 25 (rapprochement), 39 et 76 (effets d'un remboursement). Ce qui tient : la caution rendue passe par un `Payout`, et son débit se rapproche de ce reversement (ADR-0039 l. 151-160, `DepositRefundService.php:136-161`) ; un `Payout` `completed` ne repasse à aucun autre statut (`PayoutService.php:356,385`) ; aucun rapport ni export ne lit `bank_reconciled_at`, qui ne sert qu'à écarter un payable des candidats (mesuré, `grep -rn bank_reconciled_at app` : modèles, `Accounting`, `PayoutResource`).*

## Angle 111 — Jobs à statut de suivi sans `failed()`

*Exploré le 2026-10-22 sur `pre-dev` 728be0ac7, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : les 43 fichiers de `app/Jobs` (recherche de
`function failed`, puis des écritures de statut), `DataExportBuilder`, les deux
`DataExportController`, `GenerateReportExport`, `ReportExportDownloadController`, les deux
notifications « prête », `BuildUserDigestJob`, `DigestBuilderService`, `NotificationDigestMail`,
`PropertyCalendarSyncService` et ses deux jobs, `MatchBankStatementLinesJob`,
`DataExportsPanel.tsx`, `Worker.php` et `Mailer.php` du framework, `compose.api.yml`. Mesures par un
test temporaire (retiré) sur la base de test PostgreSQL locale, canal `mail` remplacé par un canal
qui lève, charge 3,78 / 3,31 / 3,61 sur 8 cœurs. La durée de `DataExportBuilder::payloads()` n'a
pas pu être mesurée sur la base de dev : peu de données, et `tinker` y lève un `TypeError` de
`BaseUrlGenerator::getDiskName()` (disque de médias du `.env` local, D-48) ; l'angle 78 l'a mesurée
à 2,9 s pour 20 000 lignes de journal. **Déjà traités, sans entrée** : `ParseBankStatementJob`
(`failed()` posé par TCK-932, P43.01), `GenerateReportExport` (`failed()` posé par TCK-1145,
P77.04), `MatchBankStatementJob` (P43.02), l'export d'audit `ExportActivityLogJob`, sans ligne de
suivi (P78.01). **Écartés, sans entrée** : les versements (`PayoutService`, `PlatformPayoutService`)
ne passent par aucun job ; le flux iCal `pending` est rattrapé par la synchronisation horaire,
qui relit tous les flux, et le service ne lève pas sur une erreur réseau (`SafeOutboundUrl::get`
rend `UnsafeOutboundUrl`, compté par `recordFailure`).*

## Angle 112 — Exports synchrones de `ExportController` et du registre des demandes de droits

*Exploré le 2026-10-22 sur `pre-dev` f396fa470, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : `ExportController`, `ExportDataService`, `ExportWriter`,
`ShowExportRequest`, `routes/api/export.php`, `Admin\PrivacyRequestController::export`,
`HasPaymentAttributes::remainingAmount()`, `docker/php.ini`, `docker/Caddyfile`, et côté front
`src/lib/queries/exports.ts`, `ExportForm.tsx`, le relais `src/app/api/export/[entity]/route.ts`.
Mesures par un test temporaire (retiré) sur la base de test PostgreSQL locale, `XDEBUG_MODE=off` :
un admin d'agence, un bail, N échéances de paiement insérées en masse, puis
`GET /api/export/payments?format=…&limit=…` ; surcroît de mémoire par `memory_reset_peak_usage()`
puis `memory_get_peak_usage(true)` au-dessus de l'usage courant ; requêtes comptées par
`DB::listen`. Charge 4,5 à 9,9 sur 8 cœurs selon les passes (relevée à chaque fois) : les durées sont
celles du poste, sous charge, et ne disent rien de la préproduction. Seule l'entité `payments`
(13 colonnes) est mesurée ; les autres sont lues. **Écartés, sans entrée** : les requêtes par ligne
(les neuf constructeurs chargent leurs relations par `with()` à colonnes choisies, et le compte de
requêtes reste le même de 150 à 10 000 lignes, mesuré) ; le CSV (10 000 lignes : 4,0 s, 54 Mo de
surcroît, mesuré) ; `PrivacyRequestController::export`, sans plafond mais sur un registre saisi à la
main par le super-admin, `handler` et `media` préchargés (lu, l. 83-98). L'export du journal d'audit
passe par un job (angle 78).*

## Angle 113 — Appels du navigateur vers l'API sans délai

*Exploré le 2026-10-22 sur `pre-dev` b69261b77, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : `src/lib/api.ts` (`apiRequest`, `messageErreurApi`),
`src/hooks/useApiQuery.ts`, `src/lib/query-client.ts`, `src/context/AuthContext.tsx`,
`src/app/api/auth/logout/route.ts`, `UserMenu.tsx`, `Navbar.tsx`, `PaymentProviderPicker.tsx`,
`useInitiatePayment.ts`, `PaymentReturnClient.tsx`, `ChatView.tsx`, `ChatComposerShell.tsx`,
`lib/queries/conversations.ts`, `KycUploader.tsx`, `useTelechargementApi.ts`, et dans
`@tanstack/query-core` 5.101.4 `query.js` et `queryObserver.js`. Mesures sur le poste, charge
4,93 / 4,74 / 4,63 sur 8 cœurs : Google Chrome 156.0.8078.47 en `--headless=new` contre un serveur
Node local qui accepte la requête et ne répond jamais ; trois tests vitest temporaires, retirés.
Non mesuré : un réseau mobile réel, Safari et Firefox, un rendu de l'application dans le
navigateur, la préproduction. Les `fetch` directs d'`OwnerStatementPanel`, `InventoryPdfButton`,
`QuoteActions`, `AuditTrail` et `WizardDraftsBanner` n'ont été vus que par `grep`. Le pendant
serveur est l'angle 79 (P79.01 à P79.06), en cours dans la PR #972 : rien ici ne le reprend.*

## Angle 114 — Champs écartés par `validated()`, modules de l à z et server actions

*Exploré le 2026-10-22 sur `pre-dev` c6abf5343, par l'explorateur. Le balayage vient de quatre
sous-agents : `super-admin.ts` (30 mutations, aucun écart de clé), les modules d'argent et de baux
(`payments`, `maintenance`, `leases`, `pay-link`, `reconciliation`, `owners`, `pipeline`), et une
partie des server actions. Le quatrième, sur `properties-server`, `visits`, `settings`,
`property-calendar` et les petits modules, a été arrêté avant son rapport, faute de budget : ce
reste est proposé en angle 145. Chaque entrée ci-dessous a été relue par l'explorateur aux lignes
citées, sauf mention « sous-agent ». Rien n'a été exécuté. Les cas déjà connus (angle 80, P13
`LeasePaymentDialog`, `settings` et `slug` d'agence, D-70 `processed_at`) n'ont pas été rouverts.*

## Angle 115 — Statuts d'enum qu'aucun chemin de `app/` n'écrit

*Exploré le 2026-10-22 sur `pre-dev` 135b23834, par l'explorateur, sans sous-agent. Relevé de départ mesuré par script (retiré) : pour chaque cas des 37 enums `*Status` et de `CustomerPipelineStage`, le nombre de `Enum::Cas` dans `app/` hors `app/Models/Enums`, dans `database/seeders`, et de littéraux `'valeur'` dans `app/`. Chaque cas à zéro ou presque a été relu à la main : écrivain par littéral (tables de transition, `selectRaw`), par `Rule::enum` d'une requête, ou par le formulaire du front. Ceux qui ont un écrivain sont écartés (`MaintenanceStatus::Assigned` par `GENERIC_TARGETS`, `CustomerStatus` et `CustomerPipelineStage` par le formulaire client, `PropertyStatus` par `Rule::enum`, `PrivacyRequestStatus::Rejected` par `UpdatePrivacyRequestRequest`). `LeaseStatus::Expired`, cité par l'intitulé, est déjà P81.02 (fait, TCK-1153). P115.01 est mesurée par un test temporaire (retiré), charge `1.72 2.27 2.59` sur 8 cœurs ; le reste est lu.*

## Angle 116 — Gestes d'agence jugés par le type de profil au lieu d'une capacité

*Exploré le 2026-10-22 sur `pre-dev` 3390f9116, par l'explorateur. Tout est relu par l'explorateur
lui-même, sans sous-agent : les 70 appels `isAgencyAdminAt` / `isAgentAt` de `takussan-api/app`
(`grep -rn`), le résolveur (`MembershipCapabilityResolver::roleAllows`, l. 613-633 : un admin tient
les capacités de son rôle, et un rôle personnalisé peut les lui retirer), l'inventaire
`CapabilityEnforcementInventory::AWAITING` et la dette D-69. Un test temporaire, retiré, sur la base
de test PostgreSQL (charge 1,91 sur 8 cœurs) : pour six capacités, un admin dont le rôle la retire
(`adminWithout`) et un agent dont le rôle l'ajoute (`agentWith`), face aux routes. Écartés parce
que le type de profil y est la règle écrite : `viewSensitive` des clients, garants et bailleurs
(ADR-0070 § 5), suspendre un admin (`TeamMemberSuspensionService.php:66`, ADR-0031), modérer les
avis (`ReviewModerationScope`, ADR-0043 § 1), le choix du tableau de bord (`DashboardRoleResolver`,
`ReceivedReviews`). Écarté aussi : la demande de passage en `standard`
(`AgencyUpgradeRequestPolicy`), seulement pour une agence `individual`, qui n'a pas d'éditeur de
rôles (`docs/features.md:531`). Les indicateurs et alertes (P82.04) et le KYC (P82.05) ne sont pas
repris. Les rendus du front n'ont pas été rejoués.*

## Angle 117 — Clés de `metadata` des profils écrites par les assistants

*Exploré le 2026-10-22 sur `pre-dev` efa6796ea, par l'explorateur. Tout relu par l'explorateur lui-même, sans sous-agent : les trois `Me\*ProfileController`, `ServiceProviderInvitationService`, `OwnerInvitationService`, `ServiceProviderDirectoryResource`, `OwnerProfileResource`, et côté front `ServiceProvidersList`, `OwnersList`, `MaintenanceAssignmentBlock`, `ProfileServiceProviderSection`, `ProfileAgentSection`, `ProfileOwnerSection`. Un test temporaire, retiré depuis (charge 1,98 sur 8 cœurs), a mesuré P117.01 et P117.02. La base de développement ne porte aucune de ces clés (`SELECT` en lecture : 0 profil de prestataire sur 24 avec `metadata.trades`, `has_insurance`, `availability` ou `visit_fee`, 0 agent sur 20 avec `intervention_zones`, 0 bailleur `company` sur 44) : les seeders ne passent pas par les assistants, rien ne s'y mesure. Les clés `kind` et `source` que l'intitulé de l'angle prête aux profils sont celles des `Document` de KYC (`documents.metadata`), pas des profils (lu).*

## Angle 118 — Listes paginées triées sur une colonne non unique

*Exploré le 2026-10-22 sur `pre-dev` f1c28db8d, par l'explorateur. Tout relu par l'explorateur, sans sous-agent. Deux mesures : des `SELECT` sur la base de développement (données des seeders, dont les `created_at` se partagent par lots), et un test temporaire `tests/Feature/Tmp/ExplorateurTmp118Test.php` sur la base de test PostgreSQL, charge 2,63 / 1,95 / 1,90 sur 8 cœurs, retiré ensuite. Seuls `InvoiceController`, les deux `PlatformPayoutController` et `BankStatementLineController` ont été exécutés ; les autres listes sont lues. Les tris par nom (angle 87) et les listes écrites à la main hors `buildQuery` (angle 135) ne sont pas repris.*

## Angle 119 — Requêtes de base passées à `buildQuery()` et `QueryBuilder::for()`

*Exploré le 2026-10-22 sur `pre-dev` fc967bccf, par l'explorateur, sans sous-agent. Relu par l'explorateur : les 89 appels de `buildQuery(` et de `QueryBuilder::for(` sous `app/`, chaque `orWhere`/`orWhereHas` des 54 contrôleurs qui les portent et des modèles (`grep -n "orWhere"`, puis lecture du contexte), les `customQueryFilters()` de `User` et `ServiceProviderProfile`, `HasQueryBuilder::getAllowedQueryFilters()`, les relations des modèles (aucune ne porte d'`orderBy`, aucun `addGlobalScope`), et `SortsQuery::defaultSorts()` de spatie 7.3.0. **Le motif de l'intitulé ne se retrouve nulle part hors de P87.04** : tous les `orWhere` d'une base sont dans un `where(fn …)` ou dans une portée locale, et les `orderBy` posés après `defaultSort()` (`PublicAgencyController`, `PublicAgentController`, `ConversationContextController`) sont des départages placés là exprès, spatie appliquant ses tris à l'appel. Les constats ci-dessous sont ce que la relecture des bases a montré à côté : ce que la base garde, et ce que les filtres font de la valeur reçue. Mesures : base de développement en `SELECT` et `tinker` en lecture (D-48 : la base de dev est celle du `.env`), et un test temporaire `tests/Feature/Tmp/TmpExplorateur119Test.php` sur la base de test PostgreSQL (charge 1,35 / 1,65 / 1,78 sur 8 cœurs), retiré ensuite.*

## Angle 120 — Listes de personnes des sélecteurs face au prédicat d'écriture

*Exploré le 2026-10-22 sur `pre-dev` cf4986336, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent : `AgencyController::listMembers`, `User::buildAgencyMembersQuery`, `AgencyMemberRoleController` et `UserRoleController` (`setAgencyAdmin`), `UserAdminController::index`, `Admin\AgencyDetailController`, `AssignContactLeadRequest`, `ContactLeadService::assign`, `PersonnelDeLAgence`, `RoleDelegationService::create`, `ProviderEligibility`, `AssignableProvider`, `ServiceProviderProfileController`, `PayoutService::create`, `MaintenanceParticipants` ; côté front `ContactLeadsInbox` (`AttribuerDialog`), `AuditTrail`, `role-delegations.ts`, `CreateDelegationDialog`, `agent-crm.ts` (`fetchAgencyAgents`), `TeamConsole`, `MaintenanceAssignmentBlock`, `useAssignableProviders`, `CreatePayoutDialog`. Les mesures viennent d'un test temporaire (`SondeP120Test`, base de test PostgreSQL, charge 1,54 / 1,72 / 1,73 sur 8 cœurs), retiré avant la fin. `fetchAgencyAgents` et ses trois sélecteurs (P88.03, fait · TCK-1096) et `ParticipantPicker` (P51.01, fait · TCK-972) ne sont pas repris, sauf pour le fait neuf de P120.02. Rien n'a été mesuré au navigateur ni en préproduction.*

## Angle 121 — Passation de portefeuille : chaque catégorie face au geste unitaire

*Exploré le 2026-10-22 sur `pre-dev` 851bd88b9, par l'explorateur. Tout est relu par l'explorateur
lui-même, sans sous-agent : `AgentHandoverService`, `AgentPortfolio`, `StoreAgentHandoverRequest`,
`AgencyMemberRemovalService`, `ResponsibleAgentAssigner`, `PrimaryAgentDesignator` (en-tête et
écritures), `MaintenanceRequestService::assign`, `SyncMaintenanceConversation`, `ConversationAccess`,
`ProviderEligibility`, `CollaboratorEligibleForProperty`, `TaskController::authorizeAssignee` et
`routeToSubstitute`, `PropertyVisitController::update`, `VisitSchedulingService::assertNoOverlap`,
`CustomerController::setPrimaryContact`, et les tests `AgentHandoverTest`, `AgentHandoverPropertiesTest`.
Les mesures viennent d'un test temporaire (base de test PostgreSQL, `Notification::fake()`,
`Http::preventStrayRequests()`, charge 1,67 / 1,84 / 1,76 sur 8 cœurs), retiré avant la fin. Rien
n'a été mesuré au navigateur. Écartés après lecture : les tâches (le repreneur est jugé par
`PersonnelDeLAgence::estPersonnel()`, comme `authorizeAssignee` ; une tâche passée à un repreneur
absent n'est pas routée vers son remplaçant, mais celui-ci la voit déjà dans sa liste,
`TaskController.php:39-43`), les visites (le chevauchement n'est jugé que par bien,
`VisitSchedulingService.php:142-148`, la passation ne le change pas) et le référent client (même
règle de cible que `setPrimaryContact`). Le document Scout resté périmé après les mises à jour en
masse relève de l'angle 122 et n'est pas repris.*

## Angle 122 — Écritures qui changent un document indexé sans passer par l'observateur Scout

*Exploré le 2026-10-22 sur `pre-dev` a988d3f51, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent : `toSearchableArray()` et `shouldBeSearchable()` des sept modèles `Searchable` ; `vendor/laravel/scout/src/ModelObserver.php` ; `config/scout.php:59,72`, `phpunit.xml:104-105`, `.env.docker:210-211` ; `PropertyController::store` et `::update`, `PropertyDuplicationService`, les trois services de lot des biens, `AgentHandoverService`, `AccountDeletionService::anonymize`, `AgencyObserver`, `BoostLifecycle::writeProperty`, `GeoAddressAttacher`, `PropertyTagController`, `TagController`, `NormalizeCustomerPhones`, `LegacyFeaturedConversion`, `docker/release.sh` et l'empreinte `.search-shape` du `Dockerfile`. Relevés `grep` sur `app/` : `saveQuietly`/`updateQuietly`/`withoutEvents`, `Model::query()->update`, `DB::table(<table indexée>)->update`, `->toBase()->update`, `forceDelete`, `tags()->sync|attach|detach`. Écartés après lecture, parce qu'ils réindexent ou ne touchent aucun champ indexé : les lots (archivage, visibilité, attribution passent par `save()`), la passation (`assigned_to`, `tasks`, `property_visits` ne sont pas indexés ; `user_id` passe par `save()`), l'anonymisation d'un compte (`forceFill()->save()` puis `delete()`), le statut d'une agence (`AgencyObserver`), les boosts, le référentiel géographique et les étiquettes (réindexation explicite), les `saveQuietly` de `app/` (aucun ne touche un champ indexé). Mesures par un test temporaire `TmpAddressReindexTest` (base de test PostgreSQL, Meilisearch du port 7701, charge 1,41 / 1,67 / 1,68 sur 8 cœurs), retiré avant la fin, sous trois réglages : celui de la suite (`SCOUT_AFTER_COMMIT=false`, `SCOUT_QUEUE=false`), `scout.after_commit = true` (le réglage de `.env.docker`), et `scout.queue = true` sur la file `sync`. Les valeurs de `SCOUT_QUEUE` et `SCOUT_AFTER_COMMIT` en préproduction ne sont pas connues (`hebergement.md:173-174` nomme les clés, sans valeur), et une file Redis réelle n'a pas été mesurée.*

## Angle 123 — Appels réseau entre un geste validé et sa trace ou sa notification

*Exploré le 2026-10-22 sur `pre-dev` 2abc59353, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : les appels réseau de `app/` (`grep` sur `Http::`, `Mail::`, `searchable()`, `GeoReindexation`, `BoostLifecycle`), les quatorze Notifications et le Mailable sans `ShouldQueue`, et leurs appelants (`InvitationService`, `CheckThresholdAlertsCommand`, `PropertyModerationService`, `ConversationController::sendMessage`, `LeaseSignatureService::sendCode`, `AccountDeletionService::anonymize`) ; `vendor/laravel/scout/src/ModelObserver.php` ; `config/scout.php`, `.env.docker`, `phpunit.xml`, `docs/infra/prod-drivers.json`, `docker/Caddyfile`. Les observateurs de CDN et de revalidation du front ne passent que par des jobs en file (`PurgeCdnCacheJob`, `RevalidatePublicPropertyPage`, `afterCommit()`) : rien à relever là. Déjà relevé, non repris : la modération (P90.03), l'achat d'un boost (P90.04), la création d'invitation hors de la transaction de l'appelant (P11.02, TCK-690 ; `afterCommit`, l. 248), `AccountDeletionExecutedNotification` (reste de P11.04). Mesures par un test temporaire `TmpExplorateurP123Test` (base de test PostgreSQL, Meilisearch du port 7701 puis rebranché sur `http://127.0.0.1:9`, transport de courriel qui lève, charge 2,22 / 1,98 / 1,82 sur 8 cœurs), retiré ensuite. La valeur de `SCOUT_AFTER_COMMIT` en préproduction n'est pas relevée (`hebergement.md:174` nomme la clé, sans valeur).*

## Angle 124 — Colonnes bornées remplies par une valeur dérivée ou recopiée

*Exploré le 2026-10-22 sur `pre-dev` 86138895e, par l'explorateur. Tout est relu par
l'explorateur lui-même, sans sous-agent. Les longueurs viennent d'`information_schema` sur la base de
développement (242 lignes dans `migrations`, lue en `SELECT` seulement ; D-48), et les relevés de
code de `grep` sur `takussan-api/app`. Trois tests temporaires, ajoutés puis retirés, ont tourné sur
leur propre base (charge 1,51 / 1,93 / 1,97 sur 8 cœurs). Écartés après lecture, déjà bornés :
`property_calendar_feeds.last_error` (`mb_substr(…, 0, 60)`, `PropertyCalendarSyncService.php:166`),
`property_unavailabilities.external_uid` (`IcalReader.php:88`), `integration_webhook_logs.external_id`
(`WebhookJournal.php:148`), le motif WhatsApp (`WhatsappStatusController.php:166`, TCK-1046),
`payout_methods.masked_identifier` (`Masking::tail`, identifiant borné à 64), le nom et le slug d'un
quartier proposé (`GeoNeighborhood::NOM_MAX`, `slugLibre` borné à 130). `bookings.expiry_reason` et
`integration_webhook_logs.error_code` ne reçoivent que des constantes ou des codes internes (lu,
`BookingExpirationService.php:31-35`, `WebhookJournal.php:208-218`). `lease_signatures.otp_destination`
est déjà P91.06.*

## Angle 125 — Téléphones écrits sans normalisation, et leurs lecteurs

*Exploré le 2026-10-22 sur `pre-dev` 9662e2ff4, par l'explorateur. Tout est relu par l'explorateur
lui-même, sans sous-agent. Les colonnes viennent des migrations (le conteneur PostgreSQL du dépôt
n'était pas lancé : `information_schema` non relu). Les cinq normaliseurs ont été comparés par un
`php -r` hors application sur neuf saisies. Trois tests Feature temporaires, retirés depuis, ont
tourné sur leur propre base (charge 3,67 / 2,68 / 2,21 puis 1,70 / 2,33 / 2,13 sur 8 cœurs). Ce qui
tient, et a été écarté après lecture : les contacts sur place des biens (`ReplacePropertyContactsRequest.php:27`,
regex E.164 + `TelephoneJoignable`, saisis par `PhoneInput`), le numéro principal et secondaire du
compte (`UpdateMeRequest.php:42`, `SecondaryPhoneRequest.php:20`), les clients (`CustomerPhoneNormalizer`
en `prepareForValidation` et dans le mutateur du modèle), les visites et demandes de contact
(`TelephoneSaisi`). Les numéros qui partent en SMS ou WhatsApp sont donc tous en E.164, et le
bouton WhatsApp d'un bien ne lit que ces colonnes (`PropertyContactNumbers.php:37-44`). Les garants
(P91.03) n'ont aucun lecteur SMS ou WhatsApp : le front les saisit par `PhoneInput` depuis TCK-913
(`GuarantorSection.tsx:198-207`).*

## Angle 126 — Destinataires d'équipe choisis sans juger le profil actif

*Exploré le 2026-10-22 sur `pre-dev` 64db86d28, par l'explorateur. Tout est relu par l'explorateur lui-même, sans sous-agent : `MaintenanceParticipants`, `NotifyMaintenanceParticipants`, `SendTaskDueReminders`, `SendPropertyVisitReminders`, `VisitNotifier::agencyRecipients`, `RemindDuePayouts`, `PayoutApprovers`, `ReviewNotifier`, `BookingStakeholders`, `BookingExpirationService::resolveAgent`, `PropertyCalendarSyncService`, `ContactLeadService::agencyAdmins`, `KycExpiryService`, `GovernanceAlertService`, `PropertyModerationNotifier`, `PropertyController::notifyAgencyAdminsOfProposal`, `TeamMemberSuspensionService`, ADR-0031 § 2-3. Les comportements dits mesurés viennent d'un test temporaire unique (`TmpExplorateurP126Test`, base de test PostgreSQL, `Notification::fake()`, charge 2,23 / 2,18 / 2,05 sur 8 cœurs, retiré ensuite) : un agent dont le profil d'agence est passé en `suspended`, `isStaffAt` vérifié faux. L'exemple de l'intitulé ne tient plus : `MaintenanceParticipants.php:36-43` filtre déjà l'équipe par `isStaffAt` (TCK-587), et les listes d'admins d'agence relues ci-dessus portent toutes `->active()`. Les défauts restants sont ailleurs : un destinataire désigné par une colonne (`assigned_to_id`, `agent_id`, `issued_by_id`, `user_id`) que personne ne rejuge. Le compte bloqué est hors de cet angle (voir P88, entrée « Un compte bloqué reçoit toujours ses notifications »).*

## Angle 127 — Indicateurs des tableaux de bord de l'agent, du bailleur et de `/dashboard/me`

*Exploré le 2026-10-22 sur `pre-dev` 230f917df, par l'explorateur, sans sous-agent. Relu par
l'explorateur : `DashboardAgentService.php` et `DashboardOwnerService.php` (en entier), les quatre
adaptateurs `Adapters/*MeMetrics.php`, `KpiResolver.php`, `PortfolioScope.php`,
`PortfolioMetrics.php:40-135,200-240,380-410`, `DashboardAgencyService.php:35-85,140-155`,
`TeamPerformanceService.php:85-110`, `DashboardTenantService.php:105-108`,
`MaintenanceStateMachine.php:67-90`, `DashboardMeKpis.tsx`, `overview/owner/page.tsx:100-200`, et les
assertions de `DashboardAgentTest`, `DashboardAgentScopeTest`, `DashboardOwnerTest`,
`DashboardOwnerMetricsTest`, `DashboardMeTest`. Les mesures viennent d'un test temporaire
(`tests/Feature/TmpExplorateur/SondeAngle127Test.php`, retiré), lancé sur la base de test PostgreSQL,
charge 1,45 / 2,02 / 2,23 sur 8 cœurs. Le bailleur lu par `properties.user_id` relève de P126.04 et de
l'angle 160 : il n'est pas repris ici.*

## Angle 128 — Dates des charges utiles de notification, et leur lecture par le front

*Exploré le 2026-10-22 sur `pre-dev` 1f9dea9cd, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `NotificationCode::params()` (types `date`/`datetime`), `NotificationRenderer`, `AppNotificationResource`, `AppDatabaseChannel::payload()`, les `toArray()`/`toAppNotification()`/`toMail()` de `app/Notifications` qui portent une date, les émetteurs des quatorze codes à paramètre daté (`SendLeasePaymentReminders`, `BookingNotificationParams`, `VisitNotifier`, `SendPropertyVisitReminders`, `NotifyMaintenanceParticipants::stepCode`, `KycExpiryService`, `NotifyDelegationActivated`, `NotifyStatementFinalized`, `PropertyCalendarSyncService`, `ImpersonationService`), `AppNotificationSeeder` ; côté front `texteNotification.ts`, `lib/notifications.ts`, `NotificationBell.tsx`, `NotificationsHistory.tsx`, `format.ts`, `CreateDelegationDialog.tsx` et `messages/{fr,en}.json` (`notifications.codes`). Constat d'ensemble : les quatorze émetteurs rangent bien `Y-m-d` pour un paramètre `date` et un instant ISO pour un `datetime`, et le front choisit le même formateur par la forme de la chaîne ; aucun écart de forme n'est relevé là. Les diffusions (`NewNotification`, canal `broadcast`) ne sont pas reprises : personne ne les écoute (P11, refusé par le porteur). Le fuseau `users.timezone` lu par le rendu est P107.03, la langue figée des classes sans code P75.05. Mesures : `SELECT` en lecture sur la base de développement (port 5433, `docker exec … psql`), et un test temporaire `TmpExplorateurP128Test` (base de test PostgreSQL, temps figé, charge 1,37 / 1,84 / 2,04 sur 8 cœurs), retiré avant la fin.*

## Angle 129 — Suppression douce d'une agence

*Exploré le 2026-10-22 sur `pre-dev` 045f8ae56, par l'explorateur. Relu par l'explorateur lui-même : `AgencyController::destroy`, `AgencyObserver`, `AgencyBoostObserver`, `SyncAgencyPropertiesSearchIndex`, `Property::agencyIsPublic` et `scopeOfPublicAgency`, `PropertySearchService::hydrate`, `MembershipCapabilityResolver::resolveDirect`, `EnsureAgencyWritable`, `CustomerPolicy::create`, `PropertyPolicy::create`, `ApplyLateFeesJob`, `SendLeasePaymentReminders::claim`, `InvitationService::remindPending` et `lookupActiveInvitation`, `AgencySubscriptionService::processTrialExpirations`, ADR-0048. Mesuré par deux tests temporaires (`tests/Feature/TmpExplorateur/SondeAngle129Test.php`, `SondeAngle129bTest.php`, base créée par le test, charge `{ 2.88 1.87 1.86 }` puis `{ 4.66 2.83 2.25 }` sur 8 cœurs), retirés depuis : une agence avec un admin principal, un agent, un bailleur, un bien, un bail actif à pénalité de 5 % et un loyer échu, une invitation ouverte, joués **avec** et **sans** `DELETE /api/agencies/{id}` (témoin). Aucun sous-agent. Hors périmètre : les règles `exists:agencies,id` qui laissent écrire vers une agence supprimée (P96.03) et le slug ou le numéro d'agrément d'une agence supprimée (angle 92).*

## Angle 130 — Fiches client, garant et bien supprimées en douceur et encore citées

*Exploré le 2026-10-22 sur `pre-dev` 487aba964, par l'explorateur. Relu par l'explorateur lui-même : `CustomerController::destroy`, `GuarantorController::destroy` (sa garde VERIF-596), `PropertyController::destroy`, `Property::booted` (`deleting`), `PropertyObserver::deleted`, `CustomerPolicy::delete`, `LeasePolicy::view`, `MaintenanceRequestPolicy::view` et `isPrincipalFor`, `MaintenanceRequest::scopeVisibleTo`, `DocumentPdfController::streamRentReceipt`, `invoice` et `leaseContract`, `PublicPaymentLinkController::receipt`, les gabarits `pdf/receipts/rent`, `pdf/leases/contract`, `pdf/inventories/report` et `pdf/invoices/default`, `SendLeasePaymentReminders::notifyTenant`, `ApplyLateFeesJob`, `PropertyVisitResource`, et le relevé `grep` des lectures `->customer->`, `->property->`, `->guarantor->` et `->tenant->` sans `?->` sous `app/` et `resources/views` (la plupart sont gardées par un `&&` ou un ternaire). Mesuré par un test temporaire `tests/Feature/TmpExplorateur/SondeAngle130Test.php` (base créée par le test, charge `{ 1.77 1.92 1.98 }` sur 8 cœurs), retiré depuis : une agence avec un admin, un bailleur, un locataire à compte, un bien, un bail actif, une échéance payée, une facture, une intervention ouverte, un état des lieux signé, une réservation confirmée et une visite programmée, joués **avec** et **sans** la suppression (témoin), toujours par l'admin de l'agence. Aucun sous-agent. Hors périmètre : les règles `exists:` qui laissent écrire vers une fiche supprimée (angle 96) et l'agence supprimée (angles 129 et 165). Le garant n'a pas été sondé : sa suppression est refusée tant qu'un bail ouvert le porte (lu, `GuarantorController.php:98-107`).*

## Angle 131 — Paramètres de requête des liens profonds, et leur survie aux redirections

*Exploré le 2026-10-22 sur `pre-dev` d94868488, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent. Inventaire des liens à paramètre écrits par le front (`grep` des chaînes `'/app…?x='` et des gabarits `` `/…?x=${…}` `` sous `takussan-web/src`, tests exclus) et par l'API (`NotificationTarget::PATHS`, `toMail()`, vues, pilotes de paiement), puis lecture de la page visée pour chacun. Ce qui tient (lu) : `?conversation=` et `?property=` (`MessagesPage.tsx:77,82`), `?lease=` (`inventories/new/page.tsx:26`), `?tags=` (`customers/(liste)/page.tsx:62`), `?tab=` des finances d'agence (`AdminFinancesTabs.tsx`, `TAB_VALUES`) et des rapports de la console (`ReportingShell.tsx:46`), `?status=` et `?is_verified=` de la console (`agencies/page.tsx:79-80`, `agency-upgrade-requests/page.tsx:91`), `?scope=`, `?booster=1`, `?action=reserver`, `?ids=`, `?property=` de `/bookings`. La survie à la connexion et à l'onboarding tient aussi : la connexion, l'inscription et le retour OAuth relaient `redirect` par `avecRedirection`, `/onboarding/intention` le rend après le prénom (`EtapePrenom` fait `router.refresh()`, l'URL reste), et le changement de profil actif fait `router.refresh()` sans quitter la page (`useProfiles.ts:97`). Déjà couverts ailleurs, non repris : la requête jetée par le proxy (P97.02), la console après connexion (P97.03), `?lead=` (P97.04), `?unsubscribed=1` (P97.06). Écarté vers l'angle 161 : un membre de deux agences qui ouvre la notification de l'agence non active (la cible ne porte pas l'agence, `LeasePolicy::view` juge `staffAgencyId()`, donc le profil actif). Aucun test lancé, rien de mesuré au navigateur.*

## Angle 132 — Liens portés par les SMS et WhatsApp : hôte, validité, page ouverte

*Exploré le 2026-10-22 sur `pre-dev` 1a9420e6e, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `LeasePaymentLinkService`, `LeasePaymentService::markPaid`, `SendRentReceiptAfterOnlinePayment`, `MarkPaidLeasePaymentRequest`, `InvitationService` (`deliver`, `resend`, `revoke`, `remindPending`, `acceptAsNewUser`), `SmsRouterDriver::deferAll`, `SendDeferredSmsJob`, `WhatsappChannel`, `TemplateResolver`, `CloudApiWhatsappDriver::payload`, `CodedNotification::whatsappTemplateParams`, `NotificationRenderer::format`, la migration `2026_10_07_100100_seed_whatsapp_templates_for_coded_notifications`, et au front `proxy.ts`, `i18n/routing.ts`, la page `/[locale]/pay/[token]`, `PayLinkReception` et `AccepterInvitation`. Deux tests temporaires (retirés) et une lecture `tinker` de la base de développement, qui ne dit rien de la préproduction. L'hôte des liens (`frontend_url ?: app.url`) n'est pas repris ici : c'est P97.06. Écarté après lecture : la durée de validité face aux heures calmes tient — un SMS reporté part au plus tard à 6 h, quand le lien de paiement vit 60 jours après l'échéance et l'invitation 7 jours, et les relances d'échéance partent à 8 h (`routes/console.php:53`), hors de la fenêtre. Aucun bouton n'existe dans les gabarits WhatsApp : le pilote n'envoie qu'un composant `body` (lu, `CloudApiWhatsappDriver.php:124-131`).*

## Angle 133 — Estimations et aperçus calculés au front face au calcul de l'API

*Exploré le 2026-10-22 sur `pre-dev` c270baa6b, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : les dialogues de `takussan-web/src/components/leases/`
(`EarlyTerminationDialog`, `LeaseRenewalDialog`, `DepositRefundModal`, `CreateLeaseForm`),
`payments/CreateInvoiceDialog`, `bookings/BookingDetail` (`CustomerPayCta`),
`maintenance/QuoteSubmitForm`, `visits/VisitDetail`, `admin-agency/AgencyConfigForm`,
`boost/effet-achat.ts`, `lib/booking-quote.ts`, `lib/cout-d-entree.ts`, face à
`EarlyTerminationService`, `LeaseRenewalService`, `InvoiceService`, `BookingPaymentService`,
`MaintenanceQuoteWorkflow`, `PropertyVisitController`. Deux tests temporaires (paiement de
réservation, renouvellement), retirés ensuite, charge 1,32 sur 8 cœurs. Écarté parce que
concordant : le préavis de 30 jours du dialogue de résiliation (`DEFAULT_NOTICE_DAYS = 30` des deux
côtés, `EarlyTerminationService.php:52`), le nombre de mois d'indemnité (P98.05, fait), l'acompte
de réservation et le coût d'entrée, jumeaux gardés par une fixture commune
(`tests/fixtures/booking-quote.json`, `cout-d-entree.json`), l'effet d'achat d'un boost, et la
restitution de caution, qui ne calcule que le reste retenu.*

## Angle 134 — Tris sur une colonne d'enum rangée en chaîne

*Exploré le 2026-10-22 sur `pre-dev` 70e5c1cc7, par l'explorateur. Tout relu par l'explorateur
lui-même, sans sous-agent : `grep` des `orderBy`/`orderByDesc`/`sortBy`/`defaultSort`/`orderByRaw` de
`takussan-api/app` et des `$requestSortable`, des `sort=` et `sortKey` écrits par `takussan-web/src`,
et des `.sort(` du front. Ordre PostgreSQL mesuré par `tinker` en lecture sur la base de développement
(`VALUES`, aucune table lue sauf `tasks` en `SELECT`). Le cas des annonces (`AnnouncementResolver`)
est déjà corrigé par TCK-1126 (P98.02) et n'est pas repris.*

## Angle 135 — Listes écrites à la main, et lecteurs qui ne lisent que la première page

*Exploré le 2026-10-22 sur `pre-dev` 294f70acc, par l'explorateur. Relu par l'explorateur lui-même : les 25 contrôleurs qui appellent `paginate(` sans `buildQuery` (`grep -rln "paginate(" app/Http/Controllers | xargs grep -L buildQuery`), le `tailleDePage` du contrôleur de base et `HasQueryBuilder::getPerPage` (plafond 100), puis l'appelant front de chacun quand il en a un. Deux mesures par un test temporaire, retiré (`tests/Feature/Tmp/MesureP135Test.php`, charge 1,94 sur 8 cœurs), et trois `SELECT` sur la base de développement.

Ce qui vient d'un sous-agent, relu ensuite : le relevé des 23 lecteurs du front qui demandent `per_page` ≥ 50, endpoints `buildQuery` compris. L'explorateur a relu lui-même chaque cas retenu ici (P135.03 à P135.05).

Écarté :
- `LeasePaymentController` (P100.01, fait), `RoleDelegationController` (angle 119), `rent-history` et les autres routes sans appelant (P13.08) ;
- les sélecteurs de personnes (attribution d'un contact, bénéficiaire d'un reversement, membres de l'audit), déjà relevés par l'angle 120 (P120.01, P120.04, P120.05) ;
- le `sort=posted_at` des lignes de relevé bancaire, que `BankStatementLine` ne déclare pas : c'est l'objet de l'angle 150.

Limites : les volumes de la base de développement sont trop petits pour montrer ces défauts (au plus 26 conversations actives par utilisateur, 4 notes par client). Les lecteurs relevés sont ceux qui demandent `per_page` ≥ 50, ou qui s'appuient sur une liste écrite à la main : un sélecteur nourri par la taille par défaut (20) n'est pas dans ce relevé.*

## Angle 136 — Lectures du navigateur au chargement de la console `/app` et `/super-admin`

*Exploré le 2026-10-22 sur `pre-dev` a5154e95a, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent : la coque `/app` (`(dashboard)/layout.tsx`, `app/layout.tsx`, `AppShell`, `AppSidebar`, `AppTopbar`, `NotificationBell`, `ProfileSwitcher`, `PastilleCredits`, les cinq assistants de bienvenue, `MinimalProfileTriggerProvider`), les fournisseurs du layout racine (`AuthContext`, `FeatureFlagProvider`, `BandeauxDuSite`, `ChatWidget`/`CorpsDuWidget`), `apiRequest` et `useApiQuery`, `useCan`, `pages-admin-server.ts`, les tableaux de bord d'agence, agent, bailleur et locataire, la liste et la fiche d'un bien, la fiche d'une réservation et d'un bail, `PaymentsTabs`, `TeamConsole`, l'accueil de `/super-admin` et sa barre. Une mesure par un test PHPUnit temporaire, retiré, sur la base de test (charge 4,59 / 2,89 / 2,14 sur 8 cœurs). Ni le front ni l'API ne tournaient, et se connecter aurait écrit un jeton dans la base de développement : aucune frise réseau n'a été relevée, les comptes d'appels sont lus dans le code. Le préflight de chaque appel direct vient de P103.01 (`Access-Control-Max-Age: 0`) et de l'en-tête `Authorization` (lu, `api.ts:700-702`) ; il n'a pas d'entrée ici. Les lectures dédoublées dans le seul rendu serveur relèvent de l'angle 138.*

## Angle 137 — Écrans qui chargent les champs de formulaire et le calendrier par le fichier `index.ts` de `components/forms`

*Exploré le 2026-10-22 sur `pre-dev` 20d495dfd, par l'explorateur. Tout est relu par l'explorateur lui-même, sans sous-agent. La mesure est celle du graphe client statique (`src/test/graphe-client.ts`), par un test Vitest temporaire retiré depuis : il balaie les 180 `page.tsx` et `layout.tsx` de `src/app`, puis rejoue le même parcours en renvoyant chaque import de `@/components/forms` au fichier propre de chaque nom importé (et, pour `useTraducteurValidation`, `@/hooks/useApiForm` à `hooks/useTraducteurValidation.ts`). C'est un plancher, pas un poids : aucun build n'a été lancé, et les Kio ne sont pas mesurés. `next.config.ts` ne déclare ni `optimizePackageImports` ni `sideEffects` (lu), et l'ablation de P104.01 sur un build a montré que ce même `index.ts` n'est pas élagué (−52,6 Kio). Des six importeurs que l'intitulé nomme, `ChampsLieu` (comme `ChampsPosition`, `NombreEnListe` et `PropertyWizard`) ne change rien : les pages qui le montent chargent déjà react-hook-form et `FormDatePicker` pour le formulaire du bien (mesuré, aucune différence).*

## Angle 138 — Lectures de l'API dédoublées dans un même rendu serveur

*Exploré le 2026-10-22 sur `pre-dev` f42212ee7, par l'explorateur. Tout a été lu et lancé par
l'explorateur lui-même, sans sous-agent. Documents servis par `next start` sur le build de
production déjà présent dans l'arbre (construit le 2026-10-21 à 23:31 ; les 23 commits de
`takussan-web/src` postérieurs ne touchent ni les layouts de `/app`, ni `actions/auth.ts`, ni
`ressource-de-detail.ts`, ni `server-guards.ts` ; le seul changement de `lib/api.ts` ajoute
`User-Agent`), derrière une **API factice** locale hors dépôt qui journalise chaque appel (méthode,
chemin, `X-Active-Profile-Hint`, `X-Request-Id`) et rend un utilisateur à `/api/auth/me`, `{ id }` à
toute route de détail et une liste vide ailleurs. Ni la base de développement ni l'API réelle n'ont
été touchées. Les 101 pages de `(dashboard)` et `(super-admin)` ont été chargées en document, avec
un cookie de session et `active_profile_id`, sous deux profils simulés (`agency_admin`,
`agent`) : 37 rendent 500 et 9 à 19 redirigent faute de données réalistes, si bien que les
lectures des pages en erreur ne sont comptées que jusqu'à l'erreur. La console `/super-admin` tombe
en 500 dès son layout sous l'API factice : seules ses trois premières lectures sont mesurées. Le
coût de chaque appel côté API n'est pas mesuré ici.*

## Angle 139 — Colonnes des exports qu'aucun chemin n'écrit, ou qui lisent une clé nommée autrement

*Exploré le 2026-10-22 sur `pre-dev` fe8f1ef28, par l'explorateur. Tout a été lu et lancé par
l'explorateur lui-même, sans sous-agent. Relus : `ActivityLogExporter` (export d'agence et export
de la console, `CrossTenantAuditController::export`), les neuf constructeurs d'`ExportDataService`,
`ExportWriter`, le registre RGPD de `PrivacyRequestController::export`, le CSV du relevé de gérance
(`OwnerStatementController::csv` et `PayoutCalculator::compute`), les deux chemins des rapports de
la console (`ReportingController::downloadPayload`, `GenerateReportExport`), et
`DataExportBuilder::payloads()`. Pour chaque colonne des constructeurs d'entité, l'écrivain a été
cherché dans `app/` (`signed_at`, `refund_amount`, `late_fee_amount`, `tax_amount`, `approved_at`,
`paid_at` des commissions) : tous ont un écrivain, et aucune colonne n'y lit une clé absente. Les
taux de remplissage pris dans la base de développement décrivent les seeders, pas un usage réel.
Mesures par un test temporaire (retiré), charge 1,23 / 1,65 / 1,88 sur 8 cœurs. L'`ip_address`
toujours vide de l'export du journal est déjà P108.02, et la lenteur de `causer_role` P78.01 : ni
l'une ni l'autre n'est reprise ici.*

## Angle 140 — PDF figés face aux PDF recomposés à chaque téléchargement

*Exploré le 2026-10-22 sur `pre-dev` a518e2cd2, par l'explorateur. Relu par l'explorateur lui-même,
sans sous-agent : `DocumentPdfService` (`render`, `stream`, `store`, `prepareData`),
`DocumentPdfController` (quittance, facture, contrat), `PublicPaymentLinkController::receipt`,
`BookingPaymentController::receipt` et `PaymentReceiptPdf`, `InventoryController::downloadPdf` et
`InventorySignatureService::frozenTraceabilityHash`, `MaintenanceQuoteController::pdf`,
`LeaseSignatureService` (gel du contrat, `executionTerms`), `LeaseRenewalService::renew`,
`RentReviewService`, `LeaseController::update`, les gabarits `pdf/leases/contract`,
`pdf/receipts/rent`, `pdf/invoices/default` et `pdf/layouts/base`, `docs/pdf-templates.md` et
ADR-0039 § 7. Mesuré par un test temporaire `tests/Feature/Tmp/ExplorateurTmp140Test.php` (retiré),
qui remplace `DocumentPdfService::render` par une sous-classe gardant le HTML que l'appel aurait
rendu (mêmes données, même `prepareData`) ; charge 1,61 / 1,85 / 1,83 sur 8 cœurs. Hors constat,
parce que le code est juste : le contrat d'un bail figé est servi octet pour octet et fermé à
l'échec, les termes imprimés d'un bail signé sont refusés en `PATCH` (`lease.terms_locked`), le
devis d'intervention est remis à zéro à la réassignation (son prestataire imprimé reste donc
l'auteur du devis), et un état des lieux signé est immuable. Le logo d'un état des lieux signé,
laissé recomposé par décision, est P109.04 : il n'est pas repris.*

## Angle 141 — Encaissements soldés par la plateforme face au relevé bancaire de l'agence

*Exploré le 2026-10-22 sur `pre-dev` cc061fbb7, par l'explorateur, sans sous-agent. Relu par
l'explorateur lui-même : `ReconciliationMatcher`, `ReconciliationManager`, `PaymentSearchService`,
`BankStatementLineController` et `MatchBankStatementLineRequest`, `PlatformPayoutService` (clôture,
`isSettledByPlatform`, `settlement`, `breakdown`), `Api/Me/PlatformPayoutController`,
`PlatformPayoutResource`, les migrations qui ajoutent `bank_reconciled_at`, ADR-0039 (§ 2, § 3,
Conséquences) et TCK-593. Mesuré par un test Feature temporaire
`tests/Feature/TmpExplorateur/SondeAngle141Test.php` (retiré), sur la base de test PostgreSQL,
charge 1,87 / 1,93 / 1,82 sur 8 cœurs : loyer de 150 000 payé le 2026-04-10, soldé par
l'intégration globale (trait `EncaissementsPlateforme`, `isSettledByPlatform` → `true`),
commission de 5 %, clôture du 2026-04-30 par `PlatformPayoutService::closePeriod`, reversement
passé `paid` à la main le 2026-05-02 (référence `VIR-PLAT-1`), crédits du relevé créés par
fabrique. Aucun texte (spec, ADR, ticket) ne dit comment l'agence rapproche l'argent que la
plateforme encaisse puis lui reverse : ADR-0039 ne prévoit le rapprochement que pour le `Payout`
de l'agence (Conséquences, « le rapprochement bancaire (TCK-593) la confronte au débit »). Voir
les angles 25 et 110 (rapprochement), 76 (remboursement d'un payable de la plateforme).*

## Angle 142 — Notifications et écouteurs en file sans `backoff` ni `failed()`, hors `CodedNotification`

*Exploré le 2026-10-22 sur `pre-dev` 2662d382c, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : les 41 fichiers `ShouldQueue` hors `app/Jobs`
(`grep -rln ShouldQueue app | grep -v app/Jobs`, avec pour chacun le compte de `backoff`,
`function failed` et `$tries`), les douze écouteurs, l'appelant de chaque notification à marque,
`AgencyProvisioningService`, `CodedNotification`, `AlertsOnFirstFailure`, `config/queue.php` et
`deploy/takussan/compose.api.yml`. Une mesure par test temporaire (retiré), charge 1,59 / 1,95 / 1,90
sur 8 cœurs, transport SMTP pointé sur `127.0.0.1:1` : elle établit ce que rend la requête, pas ce
que fait un worker réel, dont la reprise est lue (`--tries=3`, sans `--backoff`). Hors du relevé :
`NotificationDigestMail` (P111.04) et la sérialisation de modèles supprimés (angle 166).*

## Angle 143 — PDF à contenu variable rendus par dompdf dans la requête HTTP

*Exploré le 2026-10-22 sur `pre-dev` 3452fbaaf, par l'explorateur, sans sous-agent. Relus par
l'explorateur : `DocumentPdfService`, `PdfImageEmbedder`, `InventoryController::downloadPdf` et
`groupRoomPhotos`, `OwnerStatementController` et `OwnerStatementService::statement`,
`DocumentPdfController` (quittance, facture, bail), `MaintenanceQuoteController::pdf`, les gabarits
`pdf/inventories/report`, `pdf/statements/owner`, `pdf/invoices/default`, `pdf/maintenance/quote`,
`InventoryStoreRequest`, `InventoryUpdateRequest`, `UploadRoomPhotosInventoryRequest`,
`MediaUploadRequest`, `MediaController::store`, `PixelsAuPlus`, `Inventory` et `Agency`
(`registerMediaCollections`), `docker/php.ini`, `deploy/takussan/compose.api.yml`, et
`InventoryPdfButton` et `schemas/inventory.ts` côté front. Mesures par un test temporaire (retiré)
lancé par `XDEBUG_MODE=off php -d memory_limit=256M vendor/bin/phpunit <fichier>`, sur la base de
test PostgreSQL locale et les disques de médias simulés (`Storage::fake`), charge 1,4 à 2,8 sur
8 cœurs relevée avant chaque passe ; images produites par GD hors du dépôt (`/tmp`, supprimées). Le
RSS est celui du processus PHPUnit entier (`/usr/bin/time -l`), pas celui d'un fil FrankenPHP : il
se lit en écart à un témoin. Durées du poste, sans le temps de lecture sur R2 de la préproduction.
**Écartés, sans entrée** : le relevé de gérance n'imprime qu'une ligne par bien et une par
reversement (`owner.blade.php:39-77`), le détail par encaissement n'allant qu'au CSV ; la facture
n'imprime qu'une ligne, le contrôleur ne passant pas `$lines` (`default.blade.php:11-16`,
`DocumentPdfController::invoice`) ; le devis est borné à 50 lignes (`SubmitQuoteRequest.php:33`) ;
quittances, reçus et bail ont un contenu borné, et le bail signé est servi figé. L'export PDF
générique est P112.01.*

## Angle 144 — Écritures du navigateur qu'une réponse perdue invite à rejouer

*Exploré le 2026-10-22 sur `pre-dev` c9060d7f9, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent. Les doublons viennent d'un test temporaire (`tests/Feature/TmpExplo/RejeuTest.php`, retiré) qui envoie deux fois le même `POST` à 30 s d'écart (`travel`), charge `2.21 2.06 1.99` sur 8 cœurs, base de test propre au processus : il établit ce que l'API fait d'un rejeu, pas la fréquence des réponses perdues en production. Écartés : l'initiation de paiement (`POST …/initiate`), dont le second règlement d'une même échéance est déjà marqué doublon (voir P39.01) ; `mark-paid` des loyers, qui refuse une échéance déjà réglée (`lease_payment.cannot_mark_paid`, lu `LeasePaymentDialog.tsx:28-34`) ; la réponse 500 rendue après un geste fait, qui relève de l'angle 123 ; la durée des appels sortants qui fait perdre la réponse, de l'angle 65. Les avis et les signalements n'ont pas été relus.*

## Angle 145 — Champs écartés par `validated()`, reste de l'angle 114

*Exploré le 2026-10-22 sur `pre-dev` 83f10e21d, par l'explorateur. Trois sous-agents en lecture
seule : les server actions (`property.ts`, `property-contacts.ts`, `invitations.ts`,
`account-deletion.ts`, `admin-tags.ts`, `super-admin-cooptation.ts`, `auth.ts`,
`contact-preferences.ts`, `secondary-phone.ts`, `alerts.ts`, `kpis.ts`, `locale.ts`,
`notification-preferences.ts`, `security.ts`, `profiles.ts`), les écritures directes de 41
composants et hooks, et les modules `lib/queries` `properties-server`, `visits`, `settings`,
`property-calendar` et les petits modules (une trentaine de mutations ; restent non comparés les
messages de `conversations` et les clés de `criteria` des recherches enregistrées). L'explorateur a relu lui-même
`DepositRefundModal` et `ProfileServiceProviderSection` (aucun écart neuf : le taux horaire qu'on
ne peut pas vider est déjà dans l'angle 117), ainsi que chaque entrée ci-dessous, aux lignes
citées. Aucune clé envoyée puis perdue faute de règle (type de P114.01) n'a été trouvée dans ce
qui a été relevé. Rien n'a été exécuté.*

## Angle 146 — Unions de statut et options de filtre du front face aux enums de l'API

*Exploré le 2026-10-22 sur `pre-dev` 559c9e83d, par l'explorateur, sans sous-agent. Relevé de départ mesuré par deux scripts (retirés, hors du dépôt) : les cas des 41 enums `*Status`/`*Stage`/`*State` de `takussan-api/app/Models/Enums`, puis toutes les clés des dictionnaires `*.status`/`*.statuses`/`*.paymentStatus` de `fr.json`. Confrontés à la main aux unions `export type …Status` de `src/types` et `src/lib/queries`, aux tables `Record<…, StatusTone>` et aux listes d'options de filtre. Aligné et écarté : factures, reversements, baux, maintenance, visites, réservations, KYC, inventaires, délégations, demandes RGPD, relevés bancaires, rapprochement, référentiels, exports, tâches planifiées, abonnements, boosts, commissions, intégrations (`healthy`/`failed`/`disabled`/`unknown` posés par `IntegrationService.php:109,153`), modération (`flagged` traduit par `ReviewController.php:88` et `UnifiedModerationService.php:326-368`). Déjà relevés et non repris : utilisateur `banned`/`blocked` (P115.02), agence `pending`, relation, conversation, facture de prestataire (P115.07), abonnement `past_due`/`suspended` (P115.03), prestataire `suspended`/`inactive` (P115.04), visite `no_show` (P115.05). Tout est lu ; aucun écran n'a été rendu.*

## Angle 147 — Statuts posés par un `Rule::enum` entier dans les requêtes d'écriture

*Exploré le 2026-10-22 sur `pre-dev` d2a6902c9, par l'explorateur, sans sous-agent. Relevé de départ : `grep -rn "Rule::enum\|Enum(" app/Http/Requests` restreint aux clés `status`, `state` et `stage`, puis, pour chaque requête, le contrôleur ou le service qui écrit la valeur et le geste dédié qui pose le même état. Relu par l'explorateur lui-même : `UpdatePropertyRequest.php`, `UpdateStatusPropertyRequest.php`, `PropertyController.php` (`store`, `update`, `publish`, `unpublish`, `updateStatus`), `PropertyPublication.php`, `PublishReadiness.php`, `PropertyObserver.php`, `PropertyPolicy.php`, `PropertyModerationService.php`, `Property::scopePublic` et `shouldBeSearchable`, `PropertySearchService::publicFilter`, `UpdateCustomerRequest.php`, `CustomerController.php`, `CustomerPolicy.php`, `PipelineStatsService.php`, `ProspectMatcher.php`, `StoreAgencyRequest.php`, `AgencyController::store`, `AgencyModerationController.php`, `EnsureAgencyWritable.php`, `UpdatePrivacyRequestRequest.php`, `PrivacyRequestController::update`, `PrivacyRegistryObserver.php`, ADR-0044 l. 135-143, `TaskController.php`, `BookingPaymentController::store`, `BookingPaymentService::create`, `ServiceProviderCollaborationService::change` (écarté : chaque statut passe par son geste), le formulaire de bien du front (`property-form/payload.ts`). Mesuré par un test temporaire `tests/Feature/TmpExplorateur/SondeAngle147Test.php` (base de test créée par le test, agence `moderation_required = false`, charge `{ 1.38 1.85 1.96 }` sur 8 cœurs), retiré depuis. Le rendu à l'écran n'a pas été vu.*

## Angle 148 — Section `/app/agency` gardée par le rôle, gestes jugés par la capacité

*Exploré le 2026-10-22 sur `pre-dev` a8174784f, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `(dashboard)/app/agency/layout.tsx`, `lib/access/pages-admin.ts` et `pages-admin-server.ts`, `lib/roles.ts:61-63`, les douze `page.tsx` de la section, `InviteMemberButton.tsx`, `TeamConsole.tsx` (gestes par `useCan`), `AgencyRolesConsole.tsx`, `CapabilityMatrix.tsx`, `AgencyKycClient.tsx` ; côté API `HasProfiles::profileTypes` et `isAgencyAdminAt`, `MembershipCapabilityResolver::delegationsAllow`, `config/role_delegations.php`, `SystemRoleCapabilities`, `AgencyRoleService::assign`, `SyncCapabilitiesRequest`, `AgencyRolePolicy`, `AgencyPolicy::update` et `updateKyc`, `UserAdminController::index`, `AgencyController::listMembers`, `Agency\KycController`. Mesuré par un test temporaire `tests/Feature/Tmp/Angle148TmpTest.php` (base de test créée par le test, agence `standard`, charge `{ 1.11 1.69 1.83 }` sur 8 cœurs), retiré depuis. Aucun écran n'a été rendu : ce qui est dit de l'écran est lu dans le code. Le rôle lu toutes agences confondues (`profileTypes()`) relève de l'angle 176 et n'est pas repris ; `payouts.approve` a déjà un écran hors de la section (`PaymentsTabs.tsx:57`, `/app/payments`), écarté ici.*

## Angle 149 — Champs vidés d'un `PATCH` partiel lus comme « garder »

*Exploré le 2026-10-22 sur `pre-dev` 54828b9cc, par l'explorateur, sans sous-agent. Côté API, relevé par `grep` des formes `?? $model->x`, `!== null ? … : $model->x`, `array_key_exists(…) && … !== null`, `array_filter` du payload et `isset`/`! empty` dans `app/Http/Controllers` et `app/Services`, puis relu en entier chacune des 41 méthodes `update*` des contrôleurs et les `update` des services qu'elles appellent : presque toutes passent par `fill($validated)`, qui efface bien sur `null`. Hors de P117.02, l'API n'a que deux lectures « `null` = garder » sur un champ effaçable (P149.05) ; `AlertRuleService::update` est P114.02 (PR #1051), et le renouvellement de bail (`LeaseRenewalService.php:117-133`) reprend le parent pour une clé vide par choix écrit (`LeaseRenewalDialog.tsx`, « vide = reprendre »). Le défaut vit surtout **dans le front**, qui retire la clé avant l'envoi : le résultat est le même, une réponse 200 et l'ancienne valeur. Mesuré par deux tests Vitest temporaires, retirés depuis (charge 3,10 / 3,64 / 3,80 sur 8 cœurs) : le schéma et les normaliseurs du bien et du client rejoués sur des champs vidés, et `updateProfileAction` avec `@/lib/auth` simulé. Le trajet complet jusqu'à la base n'a pas été joué : le côté API se lit (`fill` des seules clés validées). Formulaires parcourus sans défaut : agence (`normaliseAgencyForm`, `emptyToNull`), intervention (`maintenanceUpdateSchema`, `null`), annonces (`ends_at: null`), état des lieux (`InventoryController::update`, clés présentes), garant et avis (création seule).*

## Angle 150 — `sort=`, `filter[…]` et `include=` du front face aux listes blanches de l'API

*Exploré le 2026-10-22 sur `pre-dev` 788016695, par l'explorateur. Tout relu par l'explorateur, sans sous-agent. Les listes blanches des 89 modèles à `HasQueryBuilder` ont été relevées par `tinker` en lecture (`$requestSortable`, filtres, `$requestLoadable`, `$requestCountable`) ; comme `User`, `Tag`, `AgencyRole`, `Customer` et `MaintenanceRequest` surchargent `buildQuery()`, ce relevé statique n'a servi qu'à choisir les cas, et le verdict vient d'un test temporaire `tests/Feature/Tmp/ExplorateurTmp150Test.php`, retiré ensuite (charge 3,18 / 3,72 / 3,45 sur 8 cœurs), qui rejoue sur la base de test PostgreSQL environ 75 requêtes telles que le front les écrit (`src/lib/queries/*`, composants, pages de la console ; un administrateur d'agence, puis un super-admin sur les chemins `/api/admin/*` que visent les relais `/api/super-admin/*`). Les `filter[search]` des modèles indexés ont été rejoués sans `search` : l'index Meilisearch n'existe pas dans la base de test (500 « Index not found », sans rapport avec l'angle). Le tri des lignes de relevé (P118.01) n'est pas repris. Les server actions de `src/app/actions` n'écrivent aucun `sort`, `filter` ni `include` en propre (`grep`). Les paramètres ignorés sans erreur sont laissés à l'angle 186.*

## Angle 151 — Valeurs de `filter[…]` passées brutes à une colonne typée

*Exploré le 2026-10-22 sur `pre-dev` 94cf4eeaa, par l'explorateur, sans sous-agent. Relu par l'explorateur : `HasQueryBuilder::getAllowedQueryFilters()`, `ExactIdentifierFilter`, `RangeFilter`, `DayRange`, les 38 `AllowedFilter::callback` et les 25 lectures `$request->…('filter.*')` sous `app/`, les `$requestFilterable` et `$requestRangeFilters` de tous les modèles (relevé par un script PHP en lecture, puis colonnes lues dans les migrations), `AllowedFilter::splitFilterValue()` et `QueryBuilderRequest::getFilterValue()` de spatie (`vendor/`), et les lecteurs du front cités. Mesures : un test temporaire `tests/Feature/Tmp/TmpExplorateur151Test.php` sur la base de test PostgreSQL (une requête par cas, une erreur SQL abandonnant la transaction), charge 3,5 à 7,2 sur 8 cœurs, retiré ensuite. L'index Meilisearch n'existe pas dans ce test : une recherche sans virgule y rend 500 « Index not found », sans rapport avec ce relevé. P119.02 et P119.03 (console, PR #1071) et P150.02 (`submitted_from`/`submitted_to` refusés en 400) ne sont pas repris.*

## Angle 152 — Gestes hors de `/app/agency` montrés par le rôle, jugés par la capacité

*Exploré le 2026-10-22 sur `pre-dev` 8295ae4a6, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : les appels `isAdmin`, `isAgent`, `isOwner`, `roles.includes` sous `takussan-web/src` hors de `app/agency` (`grep -rnE`), puis pour chaque geste trouvé la garde de l'API : `OwnerProfilePolicy::invite`, `ServiceProviderProfilePolicy::invite` et `canInviteIn`, `LeasePolicy` (`recordPayment`, `refundDeposit`, `renew`, `reviewRent`), `LeaseService::create`, `PropertyPolicy::create` et `createsProposal`, `PropertyVisitController::agitPourLeBien`, `PropertyContactLeadPolicy::assign`, `CustomerPolicy::viewSensitive`, `OwnerProfilePolicy::viewSensitive`, `KpiConfigController`, `ThresholdAlertController`, `BookingDetail.tsx` (déjà jugé par capacité, écarté). Mesuré par un test temporaire `tests/Feature/Tmp/TmpExplorateur152Test.php` (base de test créée par le test, agence `standard`, rôles personnalisés par `AgencyRoleService`, charge `{ 1.92 3.08 3.34 }` sur 8 cœurs), retiré depuis. Aucun écran n'a été rendu : ce qui est dit de l'écran est lu dans le code. Écartés : le côté agent d'« Attribuer » une demande (P120.05), les délégations et la section `/app/agency` (angle 148), le rôle lu toutes agences confondues (angle 176). Les révélations de pièce et de RIB (`customers/[id]/page.tsx:73`, `owners/page.tsx:59`) sont jugées par le profil des deux côtés : justes.*

## Angle 153 — Ce que le retrait en `leave_unassigned` laisse au nom du retiré, et ce qui le lit encore

*Exploré le 2026-10-22 sur `pre-dev` 53f6599d7, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent : `AgencyMemberRemovalService`, `AgentPortfolio`, `AgentHandoverController`, `PrimaryPropertyContact`, `ConversationAccess`, `MessagingReach`, `SendPropertyVisitReminders`, `SendTaskDueReminders` (l. 89, filtre `isStaffAt` : conforme), `VisitNotifier::agencyRecipients` (l. 138-165, filtre `estPersonnel` : conforme), `SendProspectMatchDigest::recipientFor` (filtre `isStaffAt` : conforme), `NotifyMaintenanceParticipants::plan`, et les policies `Property`, `PropertyVisit` (l. 41-48 et `agitPourLeBien` du contrôleur : conformes), `Booking`, `Inventory`, `MaintenanceRequest`, `Task` (l. 44, `isStaffOfParent` : conforme). Écartés parce que déjà relevés : la marque `is_primary` et le titre `user_id` restés au retiré (P121.04, validé) ; les notifications envoyées au créateur du bien comme à un bailleur (P126.04, validé). Le contact public, lui, est protégé : `PrimaryPropertyContact` écarte un retiré par `estPersonnel` et `estProprietaire`. Mesures par un test temporaire `TmpRetireTest` (base de test PostgreSQL, charge 3,28 / 3,52 / 3,81 sur 8 cœurs), retiré avant la fin : agence, admin, agent A, bailleur B ; un bien saisi par A (`user_id` = A), un bien de B où A est collaborateur `agent` ; une fiche client de l'agence liée à un compte, dont A est référent principal actif ; une réservation `pending` sur le bien saisi ; une intervention `open` sur le bien saisi ; un bail du bien de B et un fil de type `lease` rattaché à ce bail (`lease_id`), A et le locataire participants ; une visite `confirmed` du bien de B dans 24 h, agent A. Puis `AgencyMemberRemovalService::remove($agency, A, admin, leaveUnassigned: true)`, et les lectures faites au nom de A, profil supprimé (`staffAgencyId()` → null). Les gestes ont été mesurés par `Gate` et, quand c'est noté, par la route.*

## Angle 154 — Relations restées en mémoire après une écriture faite à côté d'elles

*Exploré le 2026-10-22 sur `pre-dev` 1c871e3c0, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent. Relevés sur `app/` : les 20 appels `$x->relation()->create(…)` (multi-lignes compris), l'unique `associate()` (`DocumentPdfService.php:124`, sur un document neuf), les `sync`/`attach`/`detach`/`updateExistingPivot` (`ConversationController`, `GroupConversationService`, `LeaseController`, `CustomerTagController`, `PropertyTagController`, `PayoutService`, `PropertyDuplicationService`) ; un balayage par script de toute écriture `$v->rel()->…(` dont `$v->rel` est lu à moins de 60 lignes avant ou après, qui ne rend que `PropertyController::update` l. 230-232, déjà corrigé par `load('address')` (TCK-1262, P122.01) ; un second balayage des `update`/`fill`/affectations d'une colonne `*_id` suivies d'une lecture de la relation (seuls `ReconciliationManager` et `GeoAddressAttacher`, qui relisent par `refresh()` ou ne lisent pas l'instance modifiée). Écartés après lecture parce qu'ils relisent (`refresh()`, `fresh()`, `load()`) ou ne lisent pas la relation après l'écriture : `PropertyController::store`, `::duplicate`, `::assignAgent`, `PropertyDuplicationService`, `PropertyCollaboratorController` (`collaboratorsPayload` fait `load()`), `PrimaryAgentDesignator`, `PropertyContactController`, `ConversationController::store`, `::storeGroup`, `::sendMessage`, `PublicPropertyController::contactMessage`, `PropertyVisitController::update`, `::claim`, `::reschedule`, `LeaseController::update`, `TaskController::update`, `MaintenanceRequestController::store`, `::update`, `ContactLeadService::assign`, `AgencyProvisioningService`, `AgencyRoleController`, et les `toSearchableArray()` d'`Agency`, `User`, `Customer`, `MaintenanceRequest`, `Document`, `Message` (aucune relation lue). Les écouteurs `ShouldQueue` relisent le modèle à la désérialisation et sont hors du motif. Le seul mécanisme vivant trouvé hors de P122.01 est dans `SyncMaintenanceConversation`, et aucun appelant d'aujourd'hui ne le déclenche. Mesure par un test temporaire `TmpStaleAssigneeTest` (base de test PostgreSQL, charge 3,92 / 3,65 / 3,08 sur 8 cœurs), retiré avant la fin.*

## Angle 155 — Courriels que la suite ne rend jamais

*Exploré le 2026-10-22 sur `pre-dev` 4382e9f60, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : les 36 classes de `app/Notifications` qui ont un `toMail()`, les deux Mailables (`InvitationMailable`, `NotificationDigestMail`) et les trois gabarits de `resources/views/emails`, `NotificationRenderer::render`, `::key` et `::fromTemplate`, `LangGroupParityTest`, `AgentInvitationService::invite`, `InvitationService` (`expire`, `accept`, `deliver`). La part « gabarit rendu par `view:` qui s'appuie sur `mail::` » de l'intitulé est close : les trois gabarits passent désormais par `markdown:` (lu, `InvitationMailable.php:51`, `NotificationDigestMail.php:55`, `SavedSearchMatchesNotification.php:98` ; P123.01, fait). L'échappement des saisies dans le corps Markdown n'est pas repris : TCK-605 (`todo`) l'inventorie. Les notifications codées ne sont pas relevées : `NotificationRenderer::key` retombe de `mail_*` sur `title`/`body`, que `LangGroupParityTest` garde, et un script de lecture (hors dépôt) n'a trouvé aucun paramètre de `codes.*` hors des paramètres du code dans les trois langues. Mesures par un test temporaire `TmpExplorateurP155Test` (base de test PostgreSQL, charge 3,49 / 3,23 / 3,25 sur 8 cœurs), retiré ensuite : 38 rendus `toMail()->render()` et `Mailable::render()` sous `fr`, `en` et `wo`, à la recherche d'une exception, d'une clé brute (`domaine.…`) ou d'un `:paramètre` resté ; seuls les cas ci-dessous en sortent. La valeur de `PHONE_LOGIN_ENABLED` en préproduction n'est pas relevée.*

## Angle 156 — Variables d'environnement que la suite, le développement et la préproduction posent différemment

*Exploré le 2026-10-22 sur `pre-dev` 1800d4d36, par l'explorateur. Relus par l'explorateur :
`phpunit.xml` (bloc `<php>`), `.env.example`, `.env.docker`, `config/queue.php`, `config/cache.php`,
`config/media-library.php`, `config/app.php`, `bootstrap/app.php` (rendu des erreurs),
`MediaController::store()`, `MediaResource::conversionUrl()`, `QueueAfterCommitTest`,
`MediaConversionTest`, `ApiErrorFormatTest`, `docs/infra/prod-drivers.json` et
`docs/infra/hebergement.md` (clés de la préproduction). Les écarts de valeurs viennent d'un script
qui compare les trois fichiers, clés secrètes exclues. Un sous-agent a cherché dans `app/` un job
mis en file dans une transaction et suivi d'une écriture qu'il lit : il n'en a trouvé aucun, et ce
résultat n'a pas été relu ici cas par cas. Mesures par un test temporaire (retiré) et par
`QUEUE_CONNECTION=database` posé dans le shell (que `phpunit.xml` n'écrase pas, faute de
`force="true"`), charge 3,6 / 3,4 / 3,3 sur 8 cœurs. La préproduction n'est pas mesurée : ses
valeurs viennent des relevés écrits. Écartés : `SCOUT_QUEUE` et `SCOUT_AFTER_COMMIT` (P123.03 et
P123.06), l'échec d'envoi sous `sync` (P142.01 et P142.06), `APP_ENV` `staging` en préproduction
(P71.04), `BROADCAST_CONNECTION=log` (P11.07) ; `CACHE_STORE=array` est en `serialize => false`,
mais les valeurs mises en cache relues sont des scalaires et des tableaux, sans écart trouvé ;
`SESSION_DRIVER=array` n'est lu par aucune route de l'API, qui s'authentifie par jeton.*

## Angle 157 — Lignes de relevé importées face au rapprochement

*Exploré le 2026-10-22 sur `pre-dev` 4b1384d0b, par l'explorateur, sans sous-agent. Relu par
l'explorateur lui-même : `CsvDriver`, `OfxDriver`, `ParsedLine`, `ParseTally`,
`ParseBankStatementJob`, `StoreBankStatementRequest`, `UpdateBankCsvMappingRequest`,
`ReconciliationMatcher`, `ReconciliationManager::confirmMatch`, `PaymentSearchService`, la
migration de `bank_statement_lines`, et côté front `StatementDetail.tsx`, `ImportStatementForm.tsx`
et `lib/format/currency.ts`. Mesuré par un test Feature temporaire
`tests/Feature/TmpExplorateur/SondeAngle157Test.php` (retiré), sur la base de test PostgreSQL,
charge 3,57 / 3,10 / 3,35 sur 8 cœurs : agence en XOF, admin d'agence, échéance `LeasePayment`
de 150 000 XOF payée le 2026-04-01 (`LP-77`), relevés déposés par `POST
/api/agencies/{agency}/bank-statements` puis analysés et rapprochés en ligne (`QUEUE_CONNECTION=sync`).
Les fichiers sont déposés comme `UploadedFile` réels en mode test, pour que la règle `mimes:` lise le
type par `finfo` : `UploadedFile::fake()` le déduit du nom et refusait tout `.ofx` de la sonde. Le
type que `finfo` rend est celui du PHP de développement (macOS) ; celui du conteneur n'est pas
mesuré. Hors du relevé : la devise de quatre lettres (`FCFA`) et les cellules de plus de 255
caractères, qui font échouer le relevé entier (P124.01).*

## Angle 158 — Fiches client créées hors de `CustomerController::store`

*Exploré le 2026-10-22 sur `pre-dev` ccfd4f947, par l'explorateur. Tout est relu par l'explorateur lui-même, sans sous-agent : `CustomerController::store`, `::refuseDuplicate`, `::update`, `CustomerDuplicateDetector`, `CustomerService`, `Customer::setPhoneAttribute`, `ContactLeadService::convert` et `::refuseDuplicate`, `PublicPropertyController::bookingRequest`, `BookingService::create`, `PropertyVisitController::store` et `::planForCustomer`, `User::getAgencyIdAttribute`, `CustomerPolicy::create` ; côté front `CustomerForm`, `dashboard-customers.ts`, `ContactLeadsInbox`, `PlanifierUneVisite`. Relevé des créateurs (`grep -rnE "Customer::(create|forceCreate|insert|firstOrCreate|updateOrCreate|firstOrNew)|customers\(\)->(create|firstOrCreate)|new Customer\(|->replicate\("` sous `app/`) : trois écritures seulement, `CustomerController.php:63`, `CustomerService.php:14` (appelé par la seule conversion) et `CustomerService.php:40` (`findOrCreateFromUser`). L'intitulé surestimait le périmètre : aucune invitation, aucun onboarding et aucune visite ne crée de fiche (les visites cherchent une fiche par `user_id` et agence, `PropertyVisitController.php:132-134`, ou reçoivent un `customer_id` choisi). La conversion d'une demande consulte le détecteur depuis TCK-1343 (P125.02). Mesure par un test temporaire `TmpExplorateurP158Test` (base de test PostgreSQL, charge 4,62 / 3,51 / 3,33 sur 8 cœurs), retiré avant la fin. Rien n'a été mesuré au navigateur ni en préproduction.*

## Angle 159 — Exemples et formats montrés à la saisie, face à la règle qui jugera la valeur

*Exploré le 2026-10-22 sur `pre-dev` e8d4ddf4c, par l'explorateur. Tout est relu par l'explorateur lui-même, sans sous-agent. Relevé des exemples : les clés `*Placeholder`, `*Hint`, `*help` et `validation.*` de `takussan-web/src/messages/fr.json` qui citent un chiffre, un format ou un exemple (script `node` sur le JSON), les `placeholder="…"` littéraux des `.tsx`, et les messages de `takussan-api/lang/fr/*.php` qui citent un exemple ou une borne. Un test Feature temporaire, retiré depuis, a tourné sur sa propre base (charge 4,39 / 3,92 / 3,56 sur 8 cœurs). Écarté après lecture, parce que l'exemple et la règle s'accordent : mots de passe de l'acceptation d'invitation (`Password::defaults()`), tailles et types des pièces de KYC (8 Mo), du statut de surclassement et des documents (10 Mo, `AcceptedUploads`), motifs de rejet KYC (5), d'impersonation (10), de devis (10) et de modération (20), liste d'entiers des réglages de plateforme (« 3, 7, 15 », découpée par `parseIntegerList`), adresse d'expéditeur Orange (`tel:+221…`, forme qu'envoie `OrangeSmsDriver`), visite virtuelle (`www.youtube.com` est dans `catalogue.virtual_tour_hosts`), téléphone des garants et des agences (enregistré tel que saisi), devises (`EUR` est dans `currency.supported` par défaut), durées des codes (5 et 60 minutes). Le message `validation.rules.phone` n'est plus émis que par `PhoneRule`, sans appelant (déjà relevé, entrée de l'angle du code mort). Le téléphone des invitations est traité par P125.04.*

## Angle 160 — `properties.user_id` lu comme le bailleur dans une décision métier

*Exploré le 2026-10-22 sur `pre-dev` 60a024c89, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `OwnerApprovalThreshold`, `MaintenanceQuoteWorkflow::approveQuote`, `MaintenanceRequestPolicy` (`decideQuote`, `actAsPrincipal`, `transitionTo`, `principalWrites`, `isTeamPrincipalFor`, `isPrincipalFor`), `BookingMoneyAccess`, `BookingPolicy` (`validate`, `cancel`, `landlordOf`), `LeasePolicy` (`refundDeposit`, `renew`, `requestEarlyTermination`), `BasePolicy::landlordWrites`, `LeaseService::create`, `BookingService::cancel`, `BookingExpirationService::resolveAgent`, `BookingRefundTaskService::assigneeFor`, `ReviewEligibility`, `SystemRoleCapabilities::agent`, `PrimaryPropertyContact`, et l'amendement d'ADR-0036 du 2026-10-19. Écartés parce que déjà relevés : le bail qui désigne l'agent et le bailleur qu'on ne peut pas désigner (P15.06, P50.01), les loyers et reversements suivis par `properties.user_id` (P50.02, angle 178), les avis au créateur (P126.04, fait), les droits du membre **retiré** (P153.01 à P153.03) et du créateur **suspendu** (angle 190). Ce qui suit porte sur l'agent **actif** créateur du bien, dont le rôle refuse le geste. Mesures par un test temporaire `tests/Feature/TmpExplorateur/SondeAngle160Test.php` (base de test PostgreSQL, charge 2,79 / 3,23 / 3,00 sur 8 cœurs), retiré avant la fin, sur le jeu de `BuildsBookingStakeholders` (agence, bailleur, agent collaborateur, client) et des agents à rôle personnalisé `agentWithout(...)` de `CreatesAgencyMembers` ; le créateur est posé par `forceFill(['user_id' => …])`, ce que fait `PropertyController::store` pour un agent qui saisit le bien. Rien n'a été lu en base de développement.*

## Angle 161 — Cibles de notification qui ouvrent un écran fermé au destinataire

*Exploré le 2026-10-22 sur `pre-dev` 788e2c037, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `NotificationTarget::PATHS` et les dix-huit appels `NotificationTarget::of(…)` des cibles d'administration (`grep -rn "NotificationTarget::of(" app`), chacun suivi jusqu'à son destinataire (`RemindDuePayouts`, `PayoutService::notifyApprovers`, `PayoutApprovalThreshold`, `PayoutApprovers::holders`, `NotifyDelegation{Activated,Revoked,Expired}`, `NotifyStatementImported`, `NotifyStatementFinalized`, `BankStatementPolicy`, `ReviewNotifier::toModerate`, `KycWorkflowService`, `KycExpiryService`, `PropertyModerationNotifier`, `GovernanceAlertService`, `WelcomeCreditService`), `SystemRoleCapabilities::agent`, `StoreRoleDelegationRequest`, `RoleDelegationPolicy`, `HasProfiles::profileTypes`, `AppNotification::$fillable`, `NotificationService::send` ; côté front `(dashboard)/app/agency/layout.tsx`, `PAGES_ADMIN`, les pages `finances`, `audit`, `roles`, `team`, `PaymentsTabs.tsx`, `NotificationRow.tsx`. Mesuré par un test temporaire (`TmpExplorateurP161Test`, base de test PostgreSQL, `Notification::fake()`, charge `{ 4.61 5.22 4.45 }` sur 8 cœurs, retiré avant la fin). La base de développement ne porte ni délégation ni reversement (tinker en lecture : 0 et 0) : rien n'y a été mesuré. Ce qui tient : `bank_statements` ne s'importe et ne se finalise que par un admin (`BankStatementPolicy:17-18`), `review_moderation` ne part qu'à une agence `standard` (`ReviewNotifier.php:38-40`), `kyc_review` qu'aux super-admins (`KycWorkflowService.php:208-212`), `property_moderation` et `audit` qu'à `AdminsDeLAgence::destinataires`. L'émetteur suspendu de `PayoutDue` est P126.03, non repris ; la section fermée au délégataire `agency_admin` est P148.01, citée là où elle recoupe. Aucun rendu au navigateur.*

## Angle 162 — Compteurs et sélecteurs « en cours » écrits par une liste de statuts à la main

*Exploré le 2026-10-22 sur `pre-dev` e2959c84c, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent : les `whereIn`/`whereNotIn('status', …)` et `where('status', …)` de `app/` (92 occurrences, relues une à une hors FormRequests), les enums de statut concernées, et les filtres `status:` du front sous `src/`. Le cas d'origine (interventions, P127.03) est fait par TCK-1357 et n'est pas repris. Quatre constats sont mesurés par un test temporaire retiré (`tests/Feature/Tmp/ExplorateurAngle162Test.php`, charge 3,2 sur 8 cœurs) ; le reste est lu. Écartés après lecture : tâches (deux états non terminaux, tous comptés), visites, réservations, factures, délégations et absences (listes complètes), escalade des urgences (`[open, acknowledged]` : une demande non encore confiée, sens voulu), désassignation d'un prestataire (`UNSTARTED` + `in_progress`, complet).*

## Angle 163 — Bornes de fin saisies en date seule et rangées dans une colonne `datetime`

*Exploré le 2026-10-22 sur `pre-dev` bba57a9e0, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : les 26 écrans du front qui portent un `DatePicker` ou un `<input type="date">`, les FormRequests de `app/Http/Requests` qui valident en `date` un champ de fin (`ends_at`, `expires_at`, `valid_until`, `due_at`, `trial_ends_at`, `period_end`), les migrations des colonnes de fin en `timestamp`/`dateTime`, et les jobs qui les comparent à `now()`. Ce que l'intitulé de l'angle nomme ne tient pas partout : les annonces (`announcements.tsx:823-824`), les fenêtres de maintenance (`maintenance.tsx:45-46`) et les tâches (`CustomerTasksPanel.tsx:68`, `MyTasks.tsx:190`) se saisissent par un `DateTimePicker` et envoient un instant ; l'abonnement d'agence n'a aucun écran qui écrive `trial_ends_at` (`assignAdminAgencySubscription`, `super-admin.ts:231`, sans appelant) ; les délégations sont corrigées par TCK-1320 (`RoleDelegationService::finInclusive`, l. 141-146) ; le devis (`quote_valid_until`, colonne `date`, jugé par `endOfDay()` dans `MaintenanceQuoteWorkflow.php:206`) et les indisponibilités (`ends_on` exclusif, libellé « Jour de reprise ») sont cohérents ; les bornes de filtre de la console (`created_to`, `submitted_to`) relèvent de l'angle 151 et sont traitées. Mesure : un test temporaire `TmpExplorateur163Test` (base de test PostgreSQL, temps figé, charge 3,10 / 2,95 / 3,25 sur 8 cœurs), retiré avant la fin. L'application tourne en UTC (`config/app.php:70`), qui est aussi l'heure de Dakar.*

## Angle 164 — Paramètres `text` des notifications codées qui portent un code

*Exploré le 2026-10-22 sur `pre-dev` 9beb64329, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `NotificationCode::params()` (chaque paramètre `text` des 100 codes), `NotificationRenderer::format`, `::role`, `::reasonCode`, et pour chaque paramètre `text` son émetteur (`GovernanceAlertService::paramsFor`, `AgencyRoleService::replaceCapabilities`, `IntegrationController::rotateWebhookEndpoint`, les fournisseurs de `app/Domain/Integrations/Providers`, `SendOwnerStatements`, `NotifyStatementImported`, `SendPropertyVisitReminders`, `PayoutService`, `PropertyCalendarSyncService::feedName`, `KycWorkflowService`, `MaintenanceRequestService::decline`, `UserLifecycleController`, `AgencyModerationController`, et les FormRequests des motifs) ; au front `texteNotification.ts`, `messages/{fr,en}.json` (`notifications.codes`, `common.moderationReasons`, `profile.roles`), `AgencyRolesList.tsx`. Mesures : un test temporaire `SondeAngle164Test` (base de test PostgreSQL, charge 3,07 / 2,92 / 2,85 sur 8 cœurs), retiré avant la fin, qui rend par `NotificationRenderer::render` trois codes sous `fr` et `en` avec les paramètres que leurs émetteurs rangent ; un `SELECT` en lecture sur la base de développement (`app_notifications` : 9 409 lignes, aucune à code, donc rien à y lire de ces codes ; `agency_roles` système : quatre noms français). Écarté après lecture : les motifs `reason` (KYC, blocage, suspension, révocation, refus d'intervention, échec de reversement) sont des saisies libres d'un opérateur ou d'un membre (`RejectKycDossierRequest`, `BlockUserRequest`, `SuspendAgencyRequest`, `MarkFailedPayoutRequest`…), pas des codes ; `feed` est le libellé du flux ou son hôte ; le `window` du rappel de visite n'entre dans aucun texte (son envoi à WhatsApp est P132.03) ; le fuseau en identifiant IANA est le reste de P128.06 ; les libellés des motifs de modération sont à parité entre l'API et le front (neuf codes des deux côtés). Les courriels hors code de l'alerte de seuil et de l'export sont P155.04 (PR #1157 ouverte) : seul le titre in-app, laissé en reste par P155.04, est repris ici.*

## Angle 166 — Modèles portés en file par `SerializesModels`, supprimés entre l'envoi et le worker

*Exploré le 2026-10-22 sur `pre-dev` c61a98ec9, par l'explorateur. Relu par l'explorateur lui-même : `Model::newQueryForRestoration` (`vendor/laravel/framework/src/Illuminate/Database/Eloquent/Model.php:1920-1923`, `newQueryWithoutScopes()`), `SerializesAndRestoresModelIdentifiers::restoreModel` (l. 108-113, `firstOrFail()->loadMissing(relations)`), `CallQueuedHandler::handleModelNotFound` et `::failed` (l. 324-335, 410-432), `SendQueuedNotifications` (`deleteWhenMissingModels` à `false`, l. 78), les 29 notifications en file et le relevé de leurs constructeurs, les écouteurs en file d'`app/Listeners` et leurs événements, les jobs de `app/Jobs/Media` (ils portent des identifiants entiers), `NewMessage` et `NewNotification` (`ShouldBroadcastNow`, donc hors file), `AccountDeletionService::requestDeletion`, `::cancelDeletion` et l'anonymisation, `ExecuteScheduledAccountDeletions`, `BuildUserDigestJob`, `RetriesWithBackoff`, `NotificationsEnFileTest`. `grep forceDelete app` → aucun. Mesuré par un test temporaire `tests/Feature/TmpExplorateur/SondeAngle166Test.php` (base créée par le test, charge `{ 5.51 4.14 3.50 }` sur 8 cœurs), retiré depuis. Aucun sous-agent.*

*La prémisse de l'angle ne tient pas pour les modèles à `SoftDeletes` : Laravel les restaure sans portée globale (lu, `newQueryForRestoration` → `newQueryWithoutScopes()`). Mesuré : `PropertyApprovedNotification` sérialisée dans un `SendQueuedNotifications`, bien supprimé en douceur, puis désérialisée → bien rendu `trashed() = true`, titre lisible, `toArray()` sans erreur. Seules les relations rechargées par `loadMissing()` subissent la portée ; les notifications qui en lisent passent par `?->` (lu, `BookingExpiredNotification.php:71`, et `grep` des lectures de relation sous `app/Notifications`). Le défaut que l'angle cherchait existe pour les modèles **sans** `SoftDeletes` que le code supprime pour de bon, et pour le destinataire lui-même : ce sont les deux entrées ci-dessous.*

## Angle 167 — Tuiles et lignes cliquables des tableaux de bord : ce que le lien ouvre face à ce que le nombre compte

*Exploré le 2026-10-22 sur `pre-dev` cd4517db8, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même, pour chaque nombre cliquable, la requête qui le compte côté API et la liste que son lien ouvre : aperçus du bailleur, de l'agent et du locataire (`overview/owner`, `overview/agent`, `overview/tenant`), files `AgencyQueues` et tuiles `AgencyKpis` de `/app/overview/agency`, tuiles de `/app/properties`, `SystemMetricsGrid` et `ConsoleQueues` de `/super-admin`. Ce qui tient (lu) : les tuiles de `/app/properties` depuis TCK-1289 ; la file « Échéances impayées » (`PortfolioMetrics::overdue` et `AgingBalanceService` appliquent la même règle `leaseOwed`, même agence, `due_date < aujourd'hui`) ; la file de modération (même endpoint, `meta.total`) ; « Visites à confirmer » du bailleur (onglet par défaut de `VisitsList` = `scheduled` à venir, la règle du compte) ; « Demandes en attente » du bailleur (`?status=pending`, lu par `BookingsList` depuis TCK-1293) ; les quatre files de la console (`super-admin-queues.ts`, chacune alignée sur le filtre par défaut de sa page) et les tuiles d'agences de la console (`?is_verified=1`, `?status=`). Les tuiles `AgencyKpis` ne portent aucun lien. Une lecture `tinker` de la base de développement (P167.07), qui ne dit rien de la préproduction. Aucun test lancé, rien de joué au navigateur.*

## Angle 168 — Onglets, filtres et pagination des listes tenus en état local plutôt que dans l'URL

*Exploré le 2026-10-22 sur `pre-dev` 11a127594, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : l'inventaire `grep` des `useState` d'onglet, de filtre, de recherche et de page sous `components/` et `app/` (50 lignes), chaque lien interne du front et de l'API qui porte un paramètre de requête vers `/app` ou `/super-admin` (`NotificationTarget::PATHS`, tuiles, files, `router.push`), et la page de destination de chacun : `PaymentsTabs`, `AdminFinancesTabs`, `CustomerListFilters`, `MessagesPage`, `ContactLeadsInbox`, `/super-admin/properties`, `/super-admin/reports` et `ReportingShell`, `/super-admin/agencies`, `/super-admin/agency-upgrade-requests`, `VisitsList`, `InventoryList`, `CommissionsLedger`, `AuditTrail`, `CalendarPage`, `agency-detail.tsx`, `PortfolioTabs` ; `next.config.ts` et le guide `preserving-ui-state.md` de Next 16 (`node_modules/next/dist/docs`). Deux tests Vitest temporaires, retirés. Ce qui tient (lu) : tous les liens entrants à paramètre aboutissent aujourd'hui (`?tab=` des paiements et des finances bornés à `TAB_VALUES`, `?tags=` des clients, `?conversation=`, `?lead=` depuis TCK-1120, `filter[status]` de `/super-admin/properties`, `?status=`/`?is_verified=` de la console en amorce, `?status=` de `BookingsList` depuis TCK-1293). Les liens des aperçus vers `/app/maintenance` et `/app/leases` sont déjà relevés (P167.01, P167.03) et ne sont pas repris. Rien n'a été joué au navigateur : le retour arrière est déduit de la configuration, et dit « à vérifier ».*

## Angle 169 — Rappels à marque unique face aux gestes qui déplacent leur date de référence

*Exploré le 2026-10-22 sur `pre-dev` 88c684c67, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `SendPropertyVisitReminders`, `VisitSchedulingService::rescheduleOrFail` et `::confirmOrFail`, `PropertyVisitController::update` et `::reschedule`, `SendTaskDueReminders`, `TaskController::update`, `UpdateTaskRequest`, `EscalateUrgentMaintenanceJob`, `MaintenanceRequestController::store` et `::update`, `UrgentMaintenanceCreatedNotification`, `lang/fr/notifications.php:869-876`, et, pour les écarter, `RemindDuePayouts` (aucun geste ne déplace `scheduled_at` d'un reversement), `KycExpiryService` (`verify()` remet `expiry_reminders` à zéro), `AccountDeletionService::requestDeletion` (remet `reminder_sent_at` à nul), `CreditExpiryNotifier` et `CreditLedger::applyRefund` (le lot remboursé reprend le préavis, TCK-826), `RemindTenantOnboarding` (checklist créée à l'activation), `OverdueReminderService` et `SendLeasePaymentReminders` (aucune route n'écrit `due_date` après coup), `SendSavedSearchAlerts` (premier passage sans borne basse assumé par ADR-0050 § 6, recherche modifiée assumée par son en-tête), `dashboard:check-alerts` (fenêtre `cooldown_hours`). La relance d'invitation est P132.02, déjà faite (TCK-1252). Mesures : un test temporaire `SondeAngle169Test` (base de test PostgreSQL, charge 3,32 / 3,10 / 2,86 sur 8 cœurs), retiré avant la fin, qui joue les jobs eux-mêmes ; la visite est reportée par le service, la tâche et l'intervention sont modifiées par `fill()->save()`, la forme exacte des contrôleurs (lu), et non par HTTP.*

## Angle 170 — Montants envoyés par le navigateur et pris tels quels par l'API

*Exploré le 2026-10-22 sur `pre-dev` 5a015cfa1, par l'explorateur. Tout a été relu par
l'explorateur lui-même, sans sous-agent : les FormRequests qui reçoivent un montant
(`grep` de `amount|cost|price|fee|total|subtotal` sous `app/Http/Requests`), `BookingPaymentController`,
`BookingPaymentService`, `LeasePaymentController`, `LeasePaymentService`, `InvoiceService`,
`DepositRefundService`, `PayoutController` et `StorePayoutRequest`, `PayoutCalculator::bookingPayments`,
`PaymentGatewayService::isPayable`, `LeaseService::create`, et côté front `BookingPaymentDialog`,
`BookingDetail` (`CustomerPayCta`) et `lib/queries/leases.ts`. Les comportements viennent d'un test
temporaire (`tests/Feature/TmpExplo170/SondeAngle170Test.php`, base de test PostgreSQL, charge 4,31
puis 3,14 sur 8 cœurs), retiré avant la fin. Écarté parce que déjà dérivé ou borné par l'API : le
paiement de réservation du client (P133.05, TCK-1309), le sous-total d'une facture à lignes
(P133.02), le brut, la commission et les frais d'un reversement (`prohibited`, TCK-594), le montant
de `mark-paid` et de la pénalité réglée (aucun champ de montant), le remboursement d'un acompte (borné
par le payé, TCK-1214), le coût réel d'une intervention (plafond du bailleur, `OwnerApprovalThreshold`),
le devis (`amount` `prohibited`, lignes recomptées), le boost (prix lu du produit), le total et
l'acompte d'une réservation (`BookingQuote`, TCK-530). La restitution d'une caution bornée par la
caution du contrat et non par l'encaissée est P04.10, et n'est pas reprise.*

## Angle 171 — Sélecteurs et listes sans pagination nourris par la taille de page par défaut

*Exploré le 2026-10-23 sur `pre-dev` 55543164c, par l'explorateur. Relu par l'explorateur lui-même : `HasQueryBuilder::getPerPage` (15 sans `per_page`, défaut `Model::$perPage` de `vendor/…/Eloquent/Model.php:121`), `KpiConfigController` et `ThresholdAlertController` (`index`), `kpis.ts`, `alerts.ts`, `KpiConfigList.tsx`, `AlertList.tsx`, `MaintenanceNewLauncher.tsx`, `maintenance/new/page.tsx`, `MaintenanceList.tsx`, `MaintenanceRequestPolicy::openRequests`, `LeasesList.tsx`, `BookingsList.tsx`, `VisitsList.tsx`, `fetchAdminAgencyProperties` et `AgencyPropertiesTab` (`super-admin.ts`, `agency-detail.tsx`), `fetchCustomerLinked` et `CustomerLinkedRecords.tsx`, `toSpatieParams` et `useMaintenanceHistoryForProperty` (`maintenance.ts`), `CalendarPage.tsx`, `PlanifierUneVisite.tsx`, `searchTaskables`. Quatre `SELECT` par `php artisan tinker --execute` sur la base de développement (volumes ci-dessous). Ce qui vient d'un sous-agent en lecture seule : le relevé des lecteurs du front qui rendent une liste paginée en choix ou en liste sans pagination ; les cas de P171.06 et P171.07 que l'explorateur n'a pas rouverts sont marqués « lu par le sous-agent ». Aucun test lancé, rien mesuré au navigateur.

Écarté : `PlanifierUneVisite` et `searchTaskables` (recherche serveur), `useLeasePropertyOptions` et `useAllOngoingLeases` (lisent toutes les pages), plans, moyens de versement, annonces actives et calendrier (l'API ne pagine pas), les sélecteurs de personnes (angle 120), et les listes déjà relevées par l'angle 135.*

## Angle 172 — Lectures du navigateur faites par `fetch` dans un `useEffect`, hors de TanStack Query

*Exploré le 2026-10-23 sur `pre-dev` ece77b521, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent : les douze fichiers de `takussan-web/src` qui appellent `fetch`, `apiFetch` ou `apiRequest` dans un `useEffect` (relevé par `grep`), les lecteurs par server action ou `.then` dans un effet (`AccountDeletionSection`, `PropertyMediaPanel`, `PropertyReviews`, les deux assistants d'accueil, `useCreneaux`, `useSimilairesDesVus` et les hooks publics), `AuthContext`, le relais `app/api/auth/me/route.ts`, `useProfiles`, et côté API `ReviewController::storeForProperty` et `PublicPropertyController::reviews`. Trois tests vitest temporaires, retirés, ont mesuré le relais `/api/auth/me` et `refreshUser` (charge 5,43 / 4,16 / 4,10 sur 8 cœurs). Ni le front ni l'API ne tournaient. Hors de l'entrée : les quatre lectures de `welcome-seen` et la relecture de l'agence (P136.03), la lecture des favoris à chaque chargement (P136.05), `useSimilarProperties` et `usePropertyReviews` déjà passés au rendu serveur, et `Navbar`, qui ne lit plus rien dans un effet. Les lectures à garde d'annulation (`cancelled`, `actif`, clé comparée au rendu) n'appliquent pas de réponse tardive : elles n'ont pas d'entrée.*

## Angle 173 — Écrans qui chargent les composants client de la console par les autres fichiers `index.ts` réexportateurs

*Exploré le 2026-10-23 sur `pre-dev` e44d49859, par l'explorateur. Tout est relu et lancé par l'explorateur lui-même, sans sous-agent. Deux mesures. (1) Le graphe client statique, par un test Vitest temporaire retiré depuis, qui reprend le parcours de `src/test/graphe-client.ts` sur les 236 `page`, `layout`, `loading`, `not-found`, `error` et `template` de `src/app`, puis le rejoue en renvoyant chaque nom importé d'un des sept `index.ts` de l'intitulé au fichier qui le déclare : c'est un plancher, pas un poids. (2) Le build de production déjà présent dans l'arbre (`.next`, construit le 2026-10-21 à 23:31, aucun commit depuis sur `src/components/console` ni `src/components/property-form`, mesuré par `git log --since`), relu par ses `*_client-reference-manifest.js` (`entryJSFiles`) et ses morceaux `static/chunks`, gzip 6 ; aucun build n'a été relancé, aucune page servie. Ce qui n'a pas donné d'entrée : `components/map/index.ts` ne réexporte que le chargeur `PropertyMapLoader` (`next/dynamic`) et un type, `components/media/index.ts` un seul fichier, `components/customer-form/index.ts` n'ajoute que `options.ts` (listes `as const`), `components/floating-dock/index.ts` un fournisseur déjà monté par le layout racine : le renvoi au fichier propre ne retire de leurs importeurs que l'`index.ts` lui-même (mesuré). L'écran client `CustomerDetailTabs` monte `CustomerForm` statiquement, mais dans l'onglet ouvert par défaut (lu, l. 63, 83-84) : pas de défaut.*

## Angle 174 — Lectures serveur sans profil actif, et le navigateur non plus

*Exploré le 2026-10-23 sur `pre-dev` b5e5b0401, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent. Le côté API est mesuré par un test temporaire (`TmpExplorateurP174Test`, base créée par le test, charge 4,28 / 3,83 / 3,21 puis 3,19 / 3,59 / 3,16 sur 8 cœurs, retiré ensuite) : un utilisateur à `AgentProfile` dans deux agences A et B, un bien et une fiche client de A, chaque lecture faite sans indice puis avec `X-Active-Profile-Hint: agent:<A>`. Le côté front est lu, et rien n'a été rendu au navigateur. **La prémisse de l'angle ne tient pas** : les lectures du navigateur ne portent pas non plus le profil actif (P174.01). Deux noms de l'intitulé sont périmés : `fetchMyCapabilities` a été retiré par TCK-1376, et `sonderExistence` ne rend pas un 404 sur un 403 (P174.02). `getAccountDeletionRequestAction` vise une ressource du compte, pas de l'agence : non retenu. Déjà couvert, non repris : le relais `admin-users` (P03.07), la racine `getMe` (P138.03, fait).*

## Angle 175 — Relations vers un compte supprimé en douceur par la suppression de compte

*Exploré le 2026-10-23 sur `pre-dev` a92368d50, par l'explorateur, sans sous-agent. Relu par
l'explorateur lui-même : `AccountDeletionService` (`anonymize`, `collectOpenObligations`,
`endProfiles`), l'inventaire des 105 `belongsTo(User::class)` de `app/Models` (aucun en
`withTrashed()`), les lectures `->relation->champ` de ces relations dans `app/Http/Resources`,
`app/Http/Controllers`, `app/Notifications`, `app/Services/Export` et `resources/views/pdf`,
`GuarantorPolicy`, `GuarantorController::index`, `PropertyVisit::getAllowedQueryFilters`,
`AgentHandoverController`, `OwnerStatementRequest`, `PayoutPreparationController`,
`MessageResource`, `ConversationResource`, `ReviewResource`, et côté front `VisitDetail.tsx`,
`VisitsList.tsx`, `ChatView.tsx`. Aucune lecture nue qui rendrait 500 n'a été trouvée : les
ressources passent par `whenLoaded` (qui rend `null` sans appeler la fermeture quand la relation
chargée est nulle) ou par un `?->`, les gabarits PDF par `?? '—'`. Le nom vide d'un compte effacé
est voulu (`anonymize()` écrit `first_name` et `last_name` à `''`) : il n'est pas relevé. Les défauts
trouvés sont ailleurs : des décisions prises sur la relation nulle. Mesures par un test temporaire
(retiré), charge 2,65 / 3,39 / 3,21 sur 8 cœurs. La part de commission d'un agent effacé suit la
règle de l'agent parti (`CommissionLedgerService`, `isStaffAt`) : non relevée.*

## Angle 176 — Rôles lus toutes agences confondues par `profileTypes()`

*Exploré le 2026-10-23 sur `pre-dev` c4adeb298, par l'explorateur, sans sous-agent. Relu par
l'explorateur lui-même : `HasProfiles::profileTypes()` et `profileRelationExists()`, les relations
`*Profiles()` (sans filtre de statut), `User::getAgencyIdAttribute()`, les sept appelants de
`profileTypes()` sous `app/` (`UserResource`, `UserDetailResource`, `UserRoleController`,
`Admin\AgencyDetailController::team`, `AnnouncementResolver::matches`, `FeatureFlagEvaluator::evaluate`,
`ActivityLogExporter`, ce dernier déjà corrigé par TCK-1717), `AgencyController::listMembers`,
`UserAdminController::index`, ADR-0031 § 1 ; côté front `lib/roles.ts`, `(dashboard)/app/layout.tsx`,
`(dashboard)/app/agency/layout.tsx`, `pages-admin.ts` (`pageAccessible`), `pages-admin-server.ts`
(`contexteAdmin`), `AppShell.tsx`, `ProfileAdminSection.tsx`, `agency-detail.tsx` de la console,
`TeamConsole.tsx`, `AdminUsersTable.tsx`, `UserRolesEditor.tsx`, `UserDetailDrawer.tsx`,
`queries/admin-users.ts`, et les consommateurs de `/api/agencies/{id}/members`. Mesuré par un test
temporaire (`tests/Feature/Tmp/Angle176TmpTest.php`, base de test PostgreSQL, charge `{ 2.05 2.17 2.42 }`
sur 8 cœurs), retiré avant la fin. Aucun écran n'a été rendu : ce qui est dit de l'écran est lu dans
le code. `UserDetailResource` de la console (fiche d'un compte, toutes agences par nature, avec
`agencies` et le détail par profil) n'est pas relevé. Les boutons montrés par `isAdmin(user.roles)`
face à une capacité relèvent de l'angle 152 et les délégations absentes de `roles` de P148.01 : non
repris, sauf là où l'autre agence ou le statut du profil ajoutent un fait.*

## Angle 177 — Relevés de gérance d'une période close recalculés à chaque lecture

*Exploré le 2026-10-23 sur `pre-dev` 7e626b8bf, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `OwnerStatementService` (en entier), `PayoutCalculator` (en entier), `OwnerStatementController`, `SendOwnerStatements`, le gabarit `pdf/statements/owner`, `PayoutService` (`create`, `cancel`, `markFailed`, `detachItems`, colonnes rangées l. 475-477), `BookingPaymentService::refund`, `PaymentGatewayService::applyRefund`, `LeasePaymentService::markPaid`, `MarkPaidLeasePaymentRequest`, `AgencyUpdateRequest`, `UpdateLeaseRequest`, `PortfolioMetrics` (en-tête), ADR-0039 § 3, TCK-594 (§ 2, partie 6) et `docs/features.md:220`. Mesures : un test temporaire `tests/Feature/TmpExplorateur/SondeAngle177Test.php` (base de test PostgreSQL, charge 1,83 / 1,68 / 1,80 sur 8 cœurs), retiré avant la fin, qui crée le reversement par `POST /api/payouts` puis le passe `completed` par `forceFill` (les gestes d'approbation et de versement, couverts par leurs propres tests, n'ont pas été rejoués) ; les remboursements y sont écrits par `forceFill` avec les valeurs que posent `applyRefund` et `BookingPaymentService::refund` (lus), pas rejoués par leur route. Rien n'a été lu en base de développement. Hors constat : le relevé d'un reversement avant versement relu après un remboursement est P76.03 ; la borne `before_or_equal:now` de `paid_at` est le reste de P132.01 ; la période écrite `2026-09` dans l’avis est P164.02.*

## Angle 178 — Argent encaissé par la plateforme et reversé au bailleur avant que l'agence l'ait reçu

*Exploré le 2026-10-23 sur `pre-dev` f733dcaca, par l'explorateur, sans sous-agent. Relu par
l'explorateur lui-même : `PayoutCalculator` (en entier), `PayoutPreparationService`,
`PayoutService::create` et `assertItemsStillPaid`, `OwnerStatementService`, `CollectedPayments`,
`PlatformPayoutService` (`closePeriod`, `closeForAgency`, `approve`, `markPaid`, `cancel`,
`isSettledByPlatform`), `RemindDuePayouts`, ADR-0039 § 2 et § 3, `docs/features.md` l. 232-233,
le type front `PayoutPreparation` (`takussan-web/src/types/invoice.ts:158-183`). Mesuré par un test
Feature temporaire `tests/Feature/TmpExplorateur/SondeAngle178Test.php` (retiré), sur la base de
test PostgreSQL, charge 4,99 / 4,39 / 2,99 puis 11,48 / 5,62 / 3,55 sur 8 cœurs : loyer de 150 000
payé le 2026-09-15, soldé par l'intégration globale (trait `EncaissementsPlateforme`),
`platform_fee_pct_at_payment = 5`, bail à 10 % (puis à 0 %), admin d'agence sous step-up. Aucun
texte (spec, ADR, ticket) ne dit si l'agence peut reverser au bailleur un argent que la plateforme
détient encore : ADR-0039 § 3 dit « pièces encaissées » sans dire par qui ; seul le cas de
l'agence `individual` est écrit (§ 2 : « le `Payout` n'y trace que ce que la plateforme rend à
l'hôte »). Hors du relevé : la pièce remboursée après un reversement au bailleur `completed`
(angle 205), le relevé recalculé (angle 177), le rapprochement (angle 141).*

## Angle 179 — `try`/`catch` autour d'un envoi en file qui promettent un repli

*Exploré le 2026-10-23 sur `pre-dev` 9fa26e6ce, par l'explorateur, sans sous-agent. Relu par
l'explorateur lui-même : tous les blocs `try` de `app/` qui contiennent un envoi (relevé par un
script `token_get_all` hors du dépôt : `notify()`, `Notification::send`, `Mail::`, appels
`->…send…(`, `->…notify…(`, `event(`, `dispatch(`), leurs `catch`, et pour chaque classe envoyée
la présence de `ShouldQueue` ; `NotificationService::send()` et `sendToContact()`,
`CodedNotification`, `SmsChannel`, `SmsRouterDriver`, `WhatsappChannel`, `CloudApiWhatsappDriver`,
`InvitationService` (`deliver`, `resend`, `remindPending`), `VisitNotifier`,
`PropertyVisitController::avecSortDuSms`, `phpunit.xml`. Le cas d'`AgencyProvisioningService` que
l'intitulé cite est fermé par P142.01 (TCK-1388) ; `SendSavedSearchAlerts` et
`SendFavoriteChangeAlerts` entourent des notifications **synchrones** (ni l'une ni l'autre n'est
`ShouldQueue`), et leur `catch` voit bien un échec d'e-mail. Les sept autres `try` directs entourent
un envoi synchrone ou ne font que `report()` : rien à relever, hors ce qui suit. Mesures par un test
temporaire `TmpExplorateurP179Test` et par une modification temporaire de
`SavedSearchMatchesNotification`, toutes deux retirées (base de test PostgreSQL, charge 1,43 / 1,79 /
2,05 puis 3,00 / 2,95 / 2,52 sur 8 cœurs). Le comportement d'un worker réel n'est pas joué : il est
lu.*

## Angle 180 — Images téléversées sans borne de pixels, face aux décodages GD qui les suivent

*Exploré le 2026-10-23 sur `pre-dev` b2dba7888, par l'explorateur, tout relu par lui-même, sans
sous-agent. Résultat principal, qui réduit l'angle : **côté serveur, chaque chemin qui décode une
image téléversée est aujourd'hui borné à 20 Mpx**. Les décodeurs GD de `app/` (relevé :
`grep -rln 'Spatie\\Image\|imagecreate\|AvatarReencode' app`) sont les conversions de `Property`,
`User` (`HasMediaConversions`), `Inventory` (`room_photos`) et `Agency` (`logo`), `AvatarReencode`,
`PdfImageEmbedder`, `PhotoFingerprint` et `WatermarkService`. Les collections qu'ils lisent ne se
remplissent que par `StorePropertyMediaRequest`, `MediaUploadRequest` (`photos`, `avatars`, `logo`),
`UpdateProfileRequest` et `UploadRoomPhotosInventoryRequest`, qui portent toutes `PixelsAuPlus`
depuis TCK-677 et TCK-1423 (lu). Les images sans borne (photos de maintenance, pièces de devis,
documents, KYC, preuves RGPD, restitution de dépôt, contrat d'activation) vont dans des modèles sans
conversion. Aucune n'est décodée par le serveur (lu). L'imagick n'est pas installé dans l'image
(`Dockerfile:24`), donc le générateur `Pdf` de la médiathèque ne tourne pas. Les messages n'acceptent
que de l'audio (`SendMessageConversationRequest.php:71`). Ce qui reste porte sur ce qui est décodé
*trop souvent* et sur ce que le navigateur décode. Limites : mesures de mémoire prises sur la GD de
Homebrew (bibliothèque externe), pas sur celle de l'image (voir P180.04) ; aucune mesure sur R2 ni
sur Cloudflare.*

## Angle 181 — Tableaux sans borne rangés en `jsonb` et relus en entier

*Exploré le 2026-10-23 sur `pre-dev` 10b5781d7, par l'explorateur, sans sous-agent. Relus par
l'explorateur : les règles `array` sans `max:` de `app/Http/Requests` qui écrivent une colonne
`jsonb` (`grep` des règles `metadata`, `settings`, `data`, `value`, `preferences`, `segment`,
`messages`, `limits`, `rooms`, `criteria`), `UpsertWizardDraftRequest`, `WizardDraftController`,
`routes/api/me.php:59-72`, la migration de `wizard_drafts`, `WizardDraftsBanner.tsx` et
`lib/wizard-drafts.ts`, `StoreSettingRequest`, `UpdateSettingRequest`, `SettingController`,
`ScopedSetting`, `OverdueReminderService::offsets`, `AgencyUpdateRequest`, `AgencySettings`,
`AgencyController::update`, `CreateInvitationRequest`, `InvitationService::send`,
`InvitationResource`, `ServiceProviderOnboardingService`, `SuperAdminTwoFactorController`,
`StoreGuarantorRequest` et `GuarantorController::format`, `KpiConfigController`,
`ThresholdAlertController`, `IntegrationService`, `SavedSearchCriteria`, `docker/php.ini`,
`docker/Caddyfile`. Mesures par deux tests temporaires (retirés), `XDEBUG_MODE=off php artisan test
<fichier>`, base de test PostgreSQL locale, charge 1,9 à 2,7 sur 8 cœurs. Les tailles en base sont
`pg_column_size` : un tableau de chaînes répétées s'y compresse (5 Mo → 94 Ko), un tableau de
chaînes aléatoires non (1 Mo → 1,04 Mo) ; seules les secondes disent le pire cas. La borne du corps
est celle de Caddy et de PHP, 25 Mio (`Caddyfile:22-23`, `php.ini:5-6`).
**Écartés, sans entrée** : les critères de recherche enregistrée sont fermés et bornés
(`SavedSearchCriteria::rules`, `array:` + `max:` par clé) ; `agencies.settings` n'écrit que les
clés du catalogue (mesuré : une clé inconnue de 1 Mo dans `PATCH /api/agencies/{id}` → 200, rien
d'écrit, `pg_column_size` 30) ; `messages`, `segment`, `title`, `body` de la console déclarent leurs
sous-clés ; `preferences` de notification est filtré par liste blanche avant écriture
(`PreferenceResolver::updateMany`) et n'est pas en `jsonb` ; `rooms` n'est pas dans
`Inventory::$queryFields`, la liste des états des lieux ne le relit pas sous les sparse fieldsets.
Le PDF de l'état des lieux est P143.01.*

## Angle 182 — Gestes de transition rejoués sur un état déjà atteint

*Exploré le 2026-10-23 sur `pre-dev` 93bbd0cfb, par l'explorateur. Relu par l'explorateur lui-même : les routes de transition (`routes/api/{bookings,invoices,contact-leads,maintenance-requests,leases,property-visits,payouts,commissions,admin}.php`), les gardes d'état de `BookingService`, `InvoiceService`, `ContactLeadService`, `MaintenanceRequestService`, `LeaseSignatureService::signOnPaper`, `EarlyTerminationService::confirm`, `VisitSchedulingService::confirmOrFail`, `PropertyVisitController::cancel`, `PayoutService::cancel`, `CommissionLedgerService`, `PlatformPayoutService`, `AgencySubscriptionService::cancel`, `BoostLifecycle::cancel`, `InvitationService::revoke`, puis `useApiMutation`, `createQueryClient`, `signalLectureNavigateur`, `BookingDetail.tsx`, `VisitDetail.tsx`, `InvoiceDetailDialog.tsx`, `ContactLeadsInbox.tsx`. Le relevé des écrans de chaque geste (traitement de l'erreur, relecture, bouton) vient d'un sous-agent en lecture ; les deux 🔴 et l'entrée des demandes de contact ont été relus ici. Aucun test lancé ; aucune course n'a été jouée.*

## Angle 183 — Statuts recalculés par le navigateur à partir des dates

*Exploré le 2026-10-23 sur `pre-dev` 164a559be, par l'explorateur, sans sous-agent. Relevé de départ : `grep` sous `takussan-web/src` des comparaisons d'une date à l'instant (`new Date()`, `Date.now()`, `Date.parse`, `setHours`, `isPast`) hors tests, puis lecture de chaque site. Écartés après lecture, parce qu'ils suivent une règle écrite et la même condition que l'API : l'état effectif d'une délégation (`RoleDelegationsSection.tsx:118-129`, affichage seul, gestes jugés sur `status`), l'état de diffusion d'une annonce (`announcements.tsx:96-106`, aucune colonne d'état en base), l'échéance KYC (`lib/kyc-echeance.ts`, TCK-1453), la prise de modération (`moderation.tsx:324-326`), la disponibilité d'un bien (`lib/property-availability.ts`, comparaison littérale de jours). Aucun recalcul trouvé pour les réservations, les visites (onglets filtrés par l'API ; `isPastSlot` ne garde que des gestes que l'API rejuge ; la fenêtre d'avis est le reste de TCK-1729), les tâches ni les abonnements. Tout le reste est lu ; un seul point est mesuré au navigateur simulé (vitest, test temporaire retiré), charge 1,85 / 2,03 / 2,30 sur 8 cœurs ; aucun écran réel n'a été rendu.*

## Angle 184 — Champs hors statut que le `PATCH` générique écrit alors qu'un geste dédié les garde

*Exploré le 2026-10-23 sur `pre-dev` a551560b0, par l'explorateur, sans sous-agent. Relevé de départ : `php artisan route:list --method=PATCH` et `--method=PUT` hors `admin`, puis, pour chaque `update` générique qui a un geste voisin, la requête, le contrôleur et le geste dédié. Relu par l'explorateur lui-même : `UpdateMaintenanceRequestRequest`, `MaintenanceRequestController::update`, `MaintenanceRequestService::assign`, `NotifyMaintenanceParticipants` (l. 17-38, 187-197), `MaintenanceRequestResource` (`can_assign`, l. 212), `MaintenanceAssignmentBlock.tsx` (front) ; `UpdatePropertyVisitRequest`, `StorePropertyVisitRequest` (l. 108-114), `ReschedulePropertyVisitRequest`, `PropertyVisitController` (`update`, `claim`, `reschedule`, `noShow`), `VisitSchedulingService` (`ACTIVE_STATUSES`, `assertNoOverlap`, `rescheduleOrFail`, `confirmOrFail`), `VisitDetail.tsx:118` ; `UpdateCustomerRequest`, `UpdatePipelineStageCustomerRequest`, `CustomerController::update` et `::updatePipelineStage`, `CustomerPolicy::view`/`update`. Écartés après lecture, parce que le `PATCH` passe déjà par le geste ou sa garde : l'assignation d'intervention (`assigned_to` retiré du `fill()` et confié à `MaintenanceRequestService::assign`, l. 207-219), la réaffectation de visite (`crm.assign` exigé pour changer un agent déjà posé, l. 233-238, conforme à la contrainte 2 de TCK-590), l'étape de pipeline (les deux routes écrivent la même colonne, avec la même autorisation `view` et la même note épinglée), `UpdateLeaseRequest` (loyer refusé vers `…/rent`, termes et commission figés), `InventoryController::update` (brouillon seul), `AgencyController::update` (`payout_approval_threshold` par `PayoutApprovalThreshold::change`, slug marqué), `PropertyCollaboratorController::update` (plafond sous verrou), `ConversationController::update` et `ConversationParticipantController::update` (service de groupe), `MeController::update` et `AuthController::updateProfile` (`PhoneChangeGuard`, preuve exigée pour l'e-mail vérifié), `TaskController::update` (aucun geste voisin). Mesuré par deux tests temporaires `tests/Feature/TmpExplorateur/SondeAngle184Test.php` et `SondeAngle184VisiteTest.php` (base de test créée par le test, charge `{ 1.53 1.81 2.38 }` puis `{ 2.09 1.97 2.39 }` sur 8 cœurs), retirés depuis. Le rendu à l'écran n'a pas été vu.*

## Angle 185 — Formulaires d'édition du front hors du bien, du client et du profil : champ vidé omis du corps

*Exploré le 2026-10-23 sur `pre-dev` b3fecb747, par l'explorateur, sans sous-agent. Relevé par `grep` de tous les appels `PATCH`/`PUT` du front hors de `src/app/api/` (56, plus les trois envois `_method` en FormData), recoupés avec les routes `Route::patch`/`Route::put` de `routes/`, puis relu chaque formulaire qui les alimente. Parcourus sans défaut, au sens de l'angle : visite (`useUpdateVisit`, seul `scheduled_at` envoyé), tâches (statut seul), étiquettes (nom seul), rôles d'agence (`description` vide → `null`), prestataire du profil (`hourly_rate`/`visit_fee` vides → `null`) et de l'assistant, carte d'agent (TCK-1779), intégrations d'agence (`metadata` toujours envoyée en édition, TCK-110) et de la console (secrets vides gardés exprès), réglages plateforme (vide → `null` sur un réglage `nullable`), drapeaux (`rollout_percentage` vide → 0, que `FeatureFlagEvaluator.php:84` lit comme `null`), annonces (`segment` reconstruit en entier), modèles de notification, demandes RGPD (`''` relayé, `ConvertEmptyStringsToNull`), correspondance CSV (colonne vide → `null`), favoris (note vide → `null`), contacts du bien (libellé vide → `null`). Le prix et la commission d'un plan (`AdminPlansClient.tsx:89-90`) vidés valent 0 par `Number('')`, mais l'écran l'affiche aussitôt : rien de silencieux, non retenu. Mesuré par un test Vitest temporaire, retiré depuis (charge 1,83 / 2,33 / 2,44 sur 8 cœurs). Le trajet jusqu'à la base n'a pas été joué : le côté API se lit.*

## Angle 186 — Paramètres du front lus par une liste écrite à la main

*Exploré le 2026-10-23 sur `pre-dev` 36d7fa950, par l'explorateur, sans sous-agent. Tout relu par l'explorateur. Relevé : les contrôleurs de `app/Http/Controllers/Api` qui listent sans `buildQuery()` ni `QueryBuilder::for()` (44 routes `GET`, par `grep` puis `php artisan route:list --json`), plus les lectures à la main de `filter.*` et de `sort` dans les contrôleurs et services (`grep`). Chacune a été confrontée à la requête que le front écrit (`src/lib/queries/*`, pages et composants). La plupart lisent bien ce que le front envoie : `ConversationController` (filtres retirés par TCK-1286), `ReviewController::index` (`moderation_status`, `reported`, `subject_type`, tri `pending_first`), `PaymentController::history`, `Admin\AgencyModerationController`, `Admin\ModerationQueueController`, `Admin\PaymentSupervisionController`, `Admin\AdminBoostController`, `Admin\AdminCreditWalletController`, `NotificationController`, `AgentAbsenceController`, `LeasePaymentController`, `PayoutMethodController`, `CalendarController`. Les `fields[…]` inertes de ces listes sont déjà relevés par P100.05 et ne sont pas repris. Mesures : un test temporaire `tests/Feature/Tmp/ExplorateurTmp186Test.php` sur la base de test PostgreSQL, retiré ensuite (charge 2,08 / 1,84 / 1,80 sur 8 cœurs).*

## Angle 187 — Paramètres des routes publiques sans compte face à une valeur mal formée

*Exploré le 2026-10-23 sur `pre-dev` c6d3283e8, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `routes/api/public.php`, `routes/api/geo.php`, les `FormRequest` de `app/Http/Requests/Public/` et `Geo/`, `PublicPropertyController` (`index`, `sitemap`, `search`, `compare`, `byIds`, `map`, `show`, `reviews`, `similar`), `PublicAgencyController` et `PublicAgentController` (`index`, `properties`), `PublicPropertyDocumentController`, `PublicPropertyAvailabilityController`, `PropertySearchService::search()` et `::buildFilter()`, `FiltresDeLaCarte`, `AllowedFilter::splitFilterValue()` de spatie (`vendor/`). Mesures : un test temporaire (`tests/Feature/Tmp/TmpExplorateur187Test.php`, retiré avant la fin), un cas par test pour qu'un 500 SQL n'avorte pas la transaction des suivants, deux agences, deux agents et deux biens publics indexés dans le Meilisearch du test ; 82 requêtes anonymes, charge 2,3 sur 8 cœurs. Ce qui rend 422, 400 ou 404 proprement n'est pas repris ci-dessous (dont `filter=abc`, `sort[]=`, `page[]=` des annuaires, `q[]=`, `tags[]=`, `available_from` illisible, `radius_km` hors borne de la recherche, slugs de 300 caractères ou `%00`, `compare`/`by-ids` avec `1e30` ou 20 chiffres). Les routes `POST` (contact, signalement, demande de visite) n'ont pas été relevées.*

## Angle 188 — Paramètres de date et de nombre lus à la main, hors de `filter[…]`

*Exploré le 2026-10-23 sur `pre-dev` e8f752ba9, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : tous les `Carbon::parse()`, `CarbonImmutable::parse()` et `createFromFormat()` de `app/Http` et `app/Services` qui lisent une valeur de la requête, les `FormRequest` qui les portent (`IndexCalendarRequest`, `BoostStatsRequest`, `PreparePayoutRequest`, `ClosePlatformPayoutPeriodRequest`, `MarkPlatformPayoutPaidRequest`, `OwnerStatementRequest`, `ShowTeamPerformanceRequest`, `IndexPaymentSupervisionRequest`, `SearchQueryRequest`, `ShowExportRequest`, les quatre requêtes de `ReportingController`, `PublicPropertyAvailabilityRequest`, `IndexPropertyUnavailabilityRequest`), les seize `after()`/`withValidator()` de `app/Http/Requests`, `CalendarEventCollector` (bornes par `DayRange` et `endOfDay()`), `PayoutCalculator::period()`, `PlatformPayoutService::closePeriod()`, `PlatformReportingService::window()` et `::bucketsFor()`, les `monthlyTimeseries()` des trois services de tableau de bord, et chaque lecture `$request->input|query|integer|float|string(…)` hors `filter`, `fields`, `include`, `sort`, `page` sous `app/Http/Controllers`. Ce que l'intitulé nommait (calendrier, rapports, relevé, reversements, `?period=`, `?month=`) est déjà jugé par une règle `date`, `date_format`, `regex` ou `Rule::in` avant toute lecture, et les bornes de fin y vont jusqu'à la fin du jour : ce passage n'y relève rien. Les constats viennent des lectures à la main voisines. Mesures : un test temporaire (`tests/Feature/Tmp/TmpExplorateur188Test.php`, base de test PostgreSQL, charge 4,35 sur 8 cœurs), une requête fautive par test là où PostgreSQL abandonne la transaction ; retiré ensuite.*

## Angle 189 — Gestes montrés par une comparaison d'identité ou de rôle dans les détails, refusés par la policy

*Exploré le 2026-10-23 sur `pre-dev` 1ac04b8ac, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : les comparaisons d'identité du front (`grep -rnE "(user|me|currentUser)\??\.id\s*===|_id\s*===\s*…user…"` sous `takussan-web/src`, hors tests), puis pour chaque geste trouvé la garde de l'API : `DocumentPolicy` (`update`, `share`, `delete`), `DocumentVersionController`, `InventoryPolicy::update`, `InventoryController::submit` et `uploadRoomPhotos`, `LeasePolicy::requestEarlyTermination`, `LeaseController::attachGuarantor`, `LeasePaymentLinkController::store`, `SetPrimaryContactCustomerRequest::authorize`, `PropertyVisitController::feedback` et `PropertyVisitPolicy::view`, `BookingPolicy::cancel`. Mesuré par un test temporaire `tests/Feature/Tmp/TmpExplorateur189Test.php` (base de test créée par le test, agence de fabrique, bailleur `withOwnerProfile` passé `blocked` comme `InventorySignatureTest::test_blocked_landlord_cannot_sign_as_landlord`, agents par `CreatesAgencyMembers::agentWithout`, charge `{ 4.02 3.87 3.15 }` sur 8 cœurs), avec un témoin non bloqué, retiré depuis. Aucun écran n'a été rendu : ce qui est dit de l'écran est lu dans le code. Écartés après lecture : le retour d'agent de `VisitDetail` (`canAgent`, l. 349 — l'agent parti ne lit plus la visite, `PropertyVisitPolicy::view` l. 43-45, et `feedback()` passe par `view`), les quatre yeux de `PayoutDetailDialog` et `PayoutDetailPanel` (l'identité y cache un geste, elle n'en ouvre aucun), l'annulation par le client de `BookingDetail` (l. 180-181, acceptée par `BookingPolicy::cancel` l. 81), les fils de discussion (angle 191). Que `roles` garde `owner` pour un bailleur bloqué est mesuré ici, la cause est celle de P176.03.*

## Angle 190 — Créateur d'un bien d'agence, suspendu ou retiré, face aux règles qui l'acceptent par la seule identité

*Exploré le 2026-10-23 sur `pre-dev` 61dba15e4, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `PropertyPolicy` (`view`, `update`, `isMemberOf`), `PropertyController::index`, `BookingPolicy` (déjà jugée par `BailleurDuBien` depuis TCK-1707 et TCK-1722 : conforme pour le suspendu), `MaintenanceRequestPolicy::isPrincipalFor` (`BailleurDuBien` depuis TCK-1720 : conforme), `ReviewPolicy::publisherReplies` (`isOwnerAt` ou `isStaffAt` : conforme), `InventoryPolicy`, `InventoryController::index`, `BookingController::index`, `BookingPaymentPolicy`, `PaymentGatewayController`, `PaymentController::history`, `PropertyModerationPolicy::resubmit`, `LeasePolicy::view`, `LeaseController::index`, `DocumentPolicy::reaches`, `PropertyVisitPolicy::update` (la branche `landlordWrites` ne décide plus que pour un bien sans agence depuis TCK-590 : écartée), `TeamMemberSuspensionService` et `AuthController::login`. Les lignes citées par l'intitulé de l'angle pour `BookingPolicy`, `MaintenanceRequestPolicy` et `ReviewPolicy` ne valent plus : l'angle 160 (TCK-1718 à TCK-1722) les a traitées. Écartés parce que déjà relevés : le bailleur **suspendu** et ses documents (P82.02, fait), les avis au créateur (P126.04, fait), le bail qui désigne l'agent créateur (P15.06, à valider). Mesures par un test temporaire `tests/Feature/TmpExplorateur/SondeAngle190Test.php` (base de test PostgreSQL, charge 5,08 / 3,50 / 3,06 puis 4,05 / 3,79 / 3,24 sur 8 cœurs), retiré avant la fin, sur le jeu de `BuildsBookingStakeholders` : bien de l'agence au `user_id` de l'agent (`forceFill`, ce que fait `PropertyController::store`), réservation `pending` et acompte `pending`, état des lieux conduit par un tiers, bail `active` au `landlord_id` de l'agent (ce que recopie `LeaseService::create`), document du bien déposé par un tiers. Deux cas : l'agent **suspendu** par `TeamMemberSuspensionService::suspend` (profil `suspended`, `staffAgencyId()` → null), et l'agent **retiré** par `AgencyMemberRemovalService::remove(…, leaveUnassigned: true)`. Le statut `archived` n'a pas été mesuré. Rien n'a été lu en base de développement.*

*Dans les deux cas, la suspension ou le retrait suppriment ses jetons, mais `POST /api/auth/login` lui en rend un neuf : mesuré 200 avec jeton après suspension et après retrait (le login ne refuse que le compte `blocked`, lu `AuthController.php:94`). Les mesures par `Sanctum::actingAs` ci-dessous valent donc pour un agent qui se reconnecte.*

## Angle 191 — Fils rattachés à un bail ou à un bien face à la policy de leur contexte

*Exploré le 2026-10-23 sur `pre-dev` 60fd5f865, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `ConversationAccess` (`allows`, `branchesAllow`, `constrainListing`), `AgencyMemberRemovalService::leaveUnreadableLeaseThreads` (TCK-1711), `TeamMemberSuspensionService`, `LeasePolicy::view`, `ConversationController::store`, `StoreConversationRequest`, `CreateGroupConversationRequest`, `GuardsConversationScope`, `GroupConversationService::create`, `ConversationPolicy::addParticipant`, `MessagingReach` (règles 1 à 4), `NotifyNewMessageJob`, `ConversationSeeder`, et côté front `types/message.ts`, `ConversationList.tsx`, `ChatView.tsx`. Mesures par un test temporaire `tests/Feature/TmpExplorateur/SondeAngle191Test.php` (base de test PostgreSQL, charge 1,76 / 1,80 / 2,08 sur 8 cœurs), retiré avant la fin, sur le jeu de `MaintenanceActors` (`maintenanceScenario`, bail passé à l'agence, agent de l'agence) : deux fils de groupe créés par l'agent avec le locataire, l'un portant `lease_id` et `property_id`, l'autre `property_id` seul ; agent **suspendu** par `TeamMemberSuspensionService::suspend`, ou **retiré** par `AgencyMemberRemovalService::remove(…, leaveUnassigned: true)`. Lu en base de développement, en `SELECT` : `conversations` y compte 94 `direct` sans contexte et 146 `property` à `property_id`, aucun fil à `lease_id`. Écartés : le locataire « sorti » (fin de bail) garde la lecture du bail par `LeasePolicy::view` (lu, l. 76-78), son fil suit donc la policy ; le bailleur « remplacé » n'a pas de chemin (aucune écriture de `landlord_id` hors création, mesuré par `grep -rn "landlord_id' =>\|->landlord_id =" app`) ; le bail qui désigne l'agent créateur est P190.04 ; aucun fil ne se rattache à une réservation (`conversations` n'a pas de `booking_id`, lu `Conversation::$fillable`).*

## Angle 192 — Libellés résolus par une clé bâtie sur une valeur

*Exploré le 2026-10-23 sur `pre-dev` f00975dc7, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : chaque appel `__()`, `trans()`, `trans_choice()` et `Lang::get()` de `app/` et `resources/views` dont la clé n'est pas un littéral (45 lignes, relevées par `grep -E`) face à la source de sa valeur — `BaseResource::enumLabel` et ses six appels dans `PropertyResource`, `BankStatementResource`, `BankStatementLineResource`, `SystemMessageFactory::humanise` (`maintenance.status.*`), `notification-digest.blade.php` (`notifications.types.*`), `IcsCalendarRenderer` et `CalendarEventCollector` (`calendar.feed.summary.*`), `LeaseEarlyTerminationNotification`, `FavoriteChangesNotification`, `ThresholdAlertTriggered`, `ReportExportReadyNotification`, `NotificationTemplateService::langText`, `NotificationRenderer` (`role`, `reasonCode`, paramètres texte), `quote.blade.php` (`kinds.*` face à `SubmitQuoteRequest`), `BookingQuote::CODE_*`, `PasswordResetController` ; les codes d'`ApiError` passés par une variable ou un ternaire (5 sites, relevés par un script de jetons hors dépôt) ; les gabarits PDF et les quatre écrivains CSV. Mesures : scripts PHP hors dépôt qui amorcent l'application et lisent `Lang::hasForLocale()` dans les trois langues (aucune base touchée) ; un test temporaire `TmpExplorateurP192Test` (base de test PostgreSQL, charge 2,23 / 1,79 / 1,67 sur 8 cœurs), retiré ensuite. Tout le reste de la liste ci-dessus est propre aujourd'hui : chaque valeur possible a sa clé dans les trois langues, ou l'appel a déjà un repli. Les exports CSV écrivent des codes et des en-têtes techniques, sans clé bâtie. Les clés next-intl du front bâties sur une valeur de l'API ne sont pas relevées ici : c'est l'angle 219 proposé.*

## Angle 193 — Comptes et invitations sans e-mail face aux textes et avis bâtis sur l'e-mail

*Exploré le 2026-10-23 sur `pre-dev` 2bf213d9d, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `PhoneLoginService::createAccount` (le compte créé par téléphone porte `first_name` et `last_name` vides et `email` nul), `MailChannel::send` du framework, les 37 classes de `app/Notifications` qui déclarent `mail` et leurs `via()`, puis un `grep` de `->email` sous `app/Services`, `app/Http/Controllers`, `app/Jobs` et `app/Listeners`, et les écrans qui lisent ces valeurs (`AuditTrail.tsx`, `moderation.tsx`, `ModerationDetail.tsx`). L'avis d'expiration et d'acceptation d'une invitation (P155.03, fait) n'est pas repris pour son texte. Mesures par un test temporaire `tests/Feature/Tmp/TmpExpl193Test.php` (base de test PostgreSQL, charge 1,79 / 1,65 / 1,67 puis 1,34 / 1,56 / 1,63 sur 8 cœurs), retiré ensuite. Le compte « sans e-mail » de la mesure est celui que pose `createAccount` : `email` nul, noms vides, numéro vérifié. La valeur de `PHONE_LOGIN_ENABLED` est `true` en préproduction d'après le relevé humain du 2026-10-20 (ligne `Mesure` de l'entrée de la table F3) ; elle n'a pas été relue.*

## Angle 194 — Règles `mimes:` et `mimetypes:` face au type que `finfo` lit dans un fichier réel

*Exploré le 2026-10-23 sur `pre-dev` c87ef2ebc, par l'explorateur. Tout est relu et mesuré par
l'explorateur lui-même, sans sous-agent. Mesure : fichiers réels produits sur le poste (`textutil`
pour `.doc`/`.docx`, PhpSpreadsheet pour `.xlsx`/`.xls`/`.csv`, dompdf pour `.pdf`, `sips` pour
`.heic`/`.jpg`/`.png`, `afconvert` pour `.m4a`/`.mp4`, CSV écrits à la main), passés comme
`UploadedFile` réels (mode test) et comme `UploadedFile::fake()` du même nom dans un test unitaire
temporaire (retiré) qui juge chaque jeu de règles par `Validator::make` ; charge `{ 3.45 2.13 2.01 }`
sur 8 cœurs. Limites : `finfo` de macOS (PHP de développement), celui de l'image de l'API n'est pas
mesuré ; aucun enregistrement réel de Safari ni fichier réel d'Excel ou de Google Docs. Le cas OFX 2
de P157.05 est corrigé (`mimes:csv,txt,ofx,xml`, `StoreBankStatementRequest.php:24`) et n'est pas
repris ; les CSV à point-virgule, en latin-1, à BOM ou à tabulation passent l'import bancaire
(`finfo` → `text/plain` → `txt`, dans la liste).*

## Angle 195 — Seuils de saisie recopiés en constantes du front, face à la règle de l'API

*Exploré le 2026-10-23 sur `pre-dev` 5fbd7f78f, par l'explorateur, sans sous-agent. Tout est relu par l'explorateur lui-même : les constantes `*_MIN`, `*_MAX`, `*_BYTES` des `.ts`/`.tsx` de `takussan-web/src` (relevé `grep -rnE "const [A-Z_]*(MIN|MAX|BYTES|LIMIT|LENGTH)[A-Z_]* *="`), les `.min()`/`.max()` de `src/lib/schemas/{tag,customer,document,inventory,maintenance,message,property}.ts`, et en face la FormRequest ou le service qui juge la valeur. Un test Feature temporaire, retiré depuis, a tourné sur sa propre base (charge 2,00 / 2,28 / 2,24 sur 8 cœurs). Écarté après lecture, parce que le front et l'API s'accordent ou que le front est seulement plus strict sans conséquence : motifs déjà relevés par l'angle 159 (KYC, impersonation, devis, modération, recherche globale), refus d'une demande de surclassement (`min:5`, `max:2000` des deux côtés), contestation et refus d'une intervention (`min:3`), participants d'un groupe (2 à 19, total de 20 à l'ajout), durée d'une délégation (366 jours depuis maintenant des deux côtés), coût d'entrée (`MOIS_MAX = 24`), notes de favori (500), note vocale (60 s), photos d'état des lieux (5 Mo, réduites sous le plafond par `MediaDropzone`), photos de bien (10 Mo), étiquettes (front plus strict, colonnes `varchar(255)` et `text`). Les `maxLength` absents de la réservation, de l'offre et du contact sans compte sont déjà traités par P145.03.*

## Angle 196 — Cas d'enum déclarés que rien n'écrit, mais que des filtres, compteurs, transitions ou libellés lisent

*Exploré le 2026-10-23 sur `pre-dev` f683c2956, par l'explorateur, sans sous-agent. Relevé de départ mesuré par script (retiré, hors du dépôt) : pour chacun des cas des 96 enums de `takussan-api/app/Models/Enums`, le compte des `Enum::Cas` dans `app/`, `database/` et `routes/` hors du dossier des enums, et des littéraux `'valeur'` dans `app/` ; chaque cas à zéro ou une référence relu à la main, écrivain cherché par affectation, table de transition, `Rule::enum` d'une requête ou formulaire du front. Les trois cas cités par l'intitulé sont déjà suivis et ne sont pas repris : `AgencySubscriptionStatus::PastDue` (P115.03, reste de TCK-1303), `PaymentStatus::PartiallyPaid` des loyers (P04.11, reste de TCK-891 « terminer ou retirer le paiement partiel »), `PaymentStatus::Late` des réservations (P162.06, reste de TCK-1432) ; non plus ceux d'angle 115 (P115.01 à P115.07), `UserStatus::Inactive` (P115.02, reste de TCK-1287), ni les capacités sans garde (`CapabilityEnforcementInventory::AWAITING`, dette D-69). Écartés parce qu'ils ont un écrivain : les cas d'entrée libre (`MaintenanceCategory`, `VisitType`, `InventoryCondition`, `InventoryElementState`, `TaskPriority`, `PaymentMethod`, `BookingPaymentType::Fee` par `BookingPaymentDialog`), `ReviewStatus::Reported` (`ReviewReportService.php:70`), `ScheduledTaskRunStatus` (écouteurs), `PayoutStatus::Scheduled`/`AwaitingApproval` (`PayoutService.php:249,750`), `OwnerProfileStatus::Blocked` (`TeamMemberSuspensionService.php:160`), `PlatformAbility::KycView`/`SettingsManage` (accordés au `super_admin` par `cases()`, lus par la barre latérale). Lecture seule : base de dev lue en `SELECT` (`users.status` : 305 `active`, défaut `'active'`) ; aucun test lancé, aucun écran rendu.*

## Angle 197 — Clés TanStack Query des lectures de l'agence active face au changement de profil

*Exploré le 2026-10-23 sur `pre-dev` a7a1616fd, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent : `useSwitchActiveProfile` (`useProfiles.ts`), `agency-queues.ts`, `credits-solde.ts`, `AdminFinancesClient.tsx`, `FinanceKpis.tsx`, `AmorceLectures`, les relais BFF qui posent `X-Active-Profile-Hint` (`grep -rln profilActifEspaceApplicatif src/app/api` → `admin-users`, `agencies`, `kyc/documents`, `me/subscription`, `me/payouts`, `me/profiles`) et leurs lecteurs du navigateur, les server actions qui passent `getActiveProfileId()`, les `useState(initial…)` nourris par une page serveur, et un relevé `grep` des `queryKey` sans agence. Un test vitest temporaire (`src/hooks/__tests__/tmp-explorateur-197.test.tsx`, charge 2,05 / 2,03 / 2,14 sur 8 cœurs), retiré ensuite, a rendu ce que `useSwitchActiveProfile` invalide. Aucun écran n'a été rendu au navigateur, et rien n'a été lu en base. **La prémisse de l'angle ne tient qu'en partie** : les lectures du navigateur faites par `useApiQuery` ou `apiRequest` vont droit à l'API sans aucun profil (P174.01), leur réponse ne change donc pas avec le profil actif aujourd'hui, et leurs clés sans agence sont une dette latente (P197.04). Le défaut est réel pour les lectures qui passent par un relais BFF ou une server action, qui portent l'indice du cookie (P197.01 à P197.03). Ce qui tient : les clés bâties sur `user.agency_id` (`agencyKycKey`, `cleMiseEnService`, `['owners', agencyId]`, `['service-providers', agencyId]`) changent avec `refreshUser()`, et `AmorceLectures` amorce des lectures serveur faites sans indice (P174.02), qu'un nouveau rendu réécrit (`HydrationBoundary` garde la plus récente, `lueA`).*

## Angle 198 — Un même mot compté par des règles différentes d'un écran à l'autre

*Exploré le 2026-10-23 sur `pre-dev` 107a81fb6, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même, mot par mot : « publié » (`PlatformMetricsSnapshotter`, `DashboardAgencyService`, tuiles de `/app/properties`, `AgencyDetailController::health`), « actif » (baux, agences, utilisateurs, biens), « ouvert » (interventions, tâches, baux), « en retard » (échéances, tâches), « biens gérés » et « revenu ». Ce qui tient (lu) : les baux « actifs » partout sur `Lease::ONGOING_STATUSES` depuis TCK-1714 ; les interventions « ouvertes » partout sur `MaintenanceRequest::open()` depuis TCK-1357, et la liste du locataire sur `MAINTENANCE_OPEN_STATUSES` ; les agences « actives » (instantané et `ofPublicAgency`) sur `status = active` ; les impayés du bailleur, de l'agence, du locataire et du relevé de gérance sur `CollectedPayments::leaseOwed()` + `due_date < aujourd'hui`. « Publiés » de la console reste celui de P167.07, non repris ici. Deux lectures `tinker` de la base de développement, qui ne disent rien de la préproduction ; la base de dev n'a aucun dépôt payé dans les 30 derniers jours, si bien que P198.02 n'y est pas mesurable. Aucun test lancé, rien de joué au navigateur.*

## Angle 199 — Listes chargées par morceaux, puis comptées, groupées ou triées sur la seule page chargée

*Exploré le 2026-10-23 sur `pre-dev` 85e53b525, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : les six `useInfiniteQuery` du front (`ConversationList`, `ChatView`, `CustomerActivityFeed`, `MyTasks`, `AgencyCombobox`, `useAgencesCiblables` d'`announcements.tsx`), le « Charger plus » fait main de `PipelineKanban`/`PipelineColumn` et `useCustomerStageMutation`, `query-client.ts`, puis les listes paginées dont la page est filtrée, groupée ou comptée au navigateur (`ModerationStats`, `DocumentsLibrary`, `MaintenanceList`, `CustomerPayments`, `ParticipantPicker`, `CustomerMatches`, `TagsManager`) ; côté API, `PipelineStatsService::scopedQuery` (même portée et même `status = active` que la colonne), `CustomerActivityFeed::paginate`, `TaskController::index`, `PaymentController::history`, `MaintenanceRequestController::index`, `DocumentController::index`, `UnifiedModerationService::paginate`. Écartés après lecture : `AgencyCombobox`, `useAgencesCiblables` et `ParticipantPicker` cherchent côté serveur (`filter={null}`, `filter[exclude]`) ; `MyTasks` filtre par `filter[due]`, et `buildQuery()` départage les tris par `id` (`DepartageQueryBuilder`) ; les noms d'agence des pastilles d'annonce tirés des seules pages chargées sont une conséquence écrite et assumée (`announcements.tsx:131-137`) ; `CustomerMatches` et `TagsManager` sont déjà relevés (P171.05, reste de TCK-1747 ; P171.06). Une mesure par un test Vitest temporaire (charge 2,13 / 2,25 / 2,38 sur 8 cœurs), retiré avant la fin ; rien de joué au navigateur ni en base.*

## Angle 200 — Gestes d'argent sur un dossier clos : réservation fermée, facture d'un objet clos

*Exploré le 2026-10-23 sur `pre-dev` 2a944b073, par l'explorateur, sans sous-agent. Relu par
l'explorateur lui-même : `BookingService::cancel` et `::reject`, `BookingExpirationService::expire`,
`OpenBookingRefundTask`, `BookingRefundTaskService::openFor` et `::closeIfSettled`,
`BookingPaymentService::refund`, `PaymentGatewayService::applyStatusToPayment` (cas `SUCCESS`) et
`::isPayable`, `PayoutCalculator::bookingPayments` et `::compute`, `PayoutService` (création,
`assertItemsStillPaid`), `PayoutPreparationService::prepare`, `InvoiceController::store`,
`StoreInvoiceRequest`, `InvoiceService::create` et `::resolveInvoiceableTarget`,
`LeasePaymentController::store`, `LeasePaymentService::markPaid`, `LeaseExitScheduleService`,
`ExpireEndedLeasesJob`, `LeasePaymentLinkService` (`isGone`, `isPayableByNature`), et
`docs/features.md:161`. Mesuré par un test temporaire `tests/Feature/TmpExplo200/SondeAngle200Test.php`
(base de test PostgreSQL, charge 3,88 / 4,42 / 3,95 sur 8 cœurs, 3 cas verts), retiré avant la fin ;
le webhook est joué en appelant `applyStatusToPayment` par réflexion, sans fournisseur ni signature.
Rien n'a été lu en base de développement. Écarté parce que déjà relevé : la création d'une ligne de
paiement par le client ou le personnel sur une réservation close, et `isPayable()` qui ne lit pas le
statut de la réservation (P170.01, P170.02) ; un remboursement après reversement (angle 205).
Écarté parce que gardé : la ligne de loyer posée sur un bail qui ne court pas (422
`lease_payment.lease_not_active`, P46.04), les échéances postérieures à la sortie du locataire,
annulées par `LeaseExitScheduleService` (TCK-1151), dont le lien de paiement rend alors 410
(`isPayableByNature`) ; les échéances antérieures à la sortie restent dues, et leur lien vivant
est conforme à `docs/models-spec.md` § 14 tel que le cite TCK-1151.*

## Angle 201 — Gestes à usage unique jugés par une lecture d'éligibilité faite au montage

*Exploré le 2026-10-23 sur `pre-dev` 49aa336db, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : côté front, `PropertyReviews.tsx` (après TCK-1762), `getReviewEligibility` et les actions de `app/actions/property.ts`, `ProfileReviewsList.tsx` et `lib/queries/reviews.ts` (`useReviewOpportunities`, `usePostReview`), `reviewEligibility.ts` et ses deux appelants (`LeaseDetail.tsx`, `BookingDetail.tsx`), `LeaveReviewCta.tsx`, `ReportDialog.tsx` et ses deux boutons, `AnonymousLeadDialog.tsx`, `useCleIdempotence.ts`, `useVisitRequest.ts`, `PublicSearchAlertForm.tsx`, `UpgradeRequestForm.tsx` et sa page ; côté API, `PublicPropertyController::reviewEligibility` (l. 899-948), `::report`, `::contactLead`, `PublicReviewController::report`, `ReviewReportService`, `ReviewController::store*` (l. 288-490), `StoreForPropertyReviewRequest::authorize`, `ReviewEligibility` (règles et `opportunities`), `ReviewModerationService::remove`, `ContactLeadService`, `PublicSearchAlertController::store`, `AgencyUpgradeRequestController::store` ; et TCK-180. Deux tests temporaires, retirés : un test PHPUnit de `review-eligibility` face au dépôt (charge 7,60 / 4,32 / 3,67 sur 8 cœurs), un test vitest de `LeaseDetail` (charge 2,55 / 3,12 / 3,24). Ni le front ni l'API ne tournaient ; rien n'a été vu dans un navigateur. **Ce que l'intitulé nomme ne tient que pour les avis** : le signalement d'un bien ou d'un avis est dédoublonné en silence et rend toujours un succès (lu, `PublicPropertyController.php:780-795`, `ReviewReportService` l. 44-49) ; la demande de contact ferme son dialogue au succès et ne refuse pas un second envoi (lu, `AnonymousLeadDialog.tsx:130-140`, `ContactLeadService::forProperty`) ; l'alerte publique rend toujours 202 (lu, `PublicSearchAlertController`) ; la demande de passage en agence standard fait `router.refresh()` et la page masque le formulaire tant qu'une demande est `pending` (lu, `UpgradeRequestForm.tsx:186-189`, `upgrade/page.tsx:86-126`) ; les avis sur un agent, une agence ou un prestataire ne se déposent que depuis `/app/profile/reviews`, dont la liste d'invitations est relue après chaque envoi (lu, `reviews.ts:180-195`, clé `['profile-reviews']`) et exclut déjà les avis retirés (lu, `ReviewEligibility.php:101-103`). La demande de visite rejouée relève de l'entrée de la l. 14021 et n'a pas d'entrée ici.*

## Angle 202 — Gestes qui changent `/api/auth/me` sans relire le contexte d'authentification

*Exploré le 2026-10-23 sur `pre-dev` e261b5ef2, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent : `AuthContext.tsx`, le layout racine, les 25 fichiers de `src` qui appellent `router.refresh()` et les 12 qui appellent `refreshUser()` (relevé par `grep`), les 69 lecteurs de `useAuth()` qui prennent `user`, la page du profil et ses sections (`ProfileHeader`, `ProfileContactSection`, `ProfileSecuritySection`, `TwoFactorSection`, `PhoneVerificationSection`, `SecondaryPhoneSection`, `AccountDeletionDialog`), `AccepterInvitation`, `/publish` et `autoOnboardAction`, `CoordonneesPublication`, la `Navbar` publique, et côté API `HasProfiles::profileTypes`, `TwoFactorController::enable`, `RequestAccountDeletionRequest`, `HostIndividualOnboardingService::autoOnboard`. Un test vitest temporaire, retiré, a mesuré `AuthProvider` (charge 3,27 / 3,17 / 3,27 sur 8 cœurs). Ni le front ni l'API ne tournaient, aucun écran n'a été rendu au navigateur. La coque de `/app` (barre du haut, barre latérale, menu du compte) reçoit l'utilisateur du serveur en propriété et suit donc `router.refresh()` : elle n'est pas en cause. Hors de l'entrée, déjà relevés : `refreshUser` sur une panne et ses réponses inversées (P172.01, P172.03, PR #1365), et le profil actif absent des appels du navigateur (P174.01). L'impersonation recharge la page entière, délibérément (`super-admin/users/page.tsx:535-539`) : elle n'a pas d'entrée.*

## Angle 203 — Agence d'un compte lue hors requête HTTP

*Exploré le 2026-10-24 sur `pre-dev` 820c142e0, par l'explorateur. Tout a été relu par l'explorateur lui-même, sans sous-agent : `User::getAgencyIdAttribute` (`User.php:446-473`), `HasProfiles::activeProfile` (l. 463-475), `SmsChannel`, `WhatsappChannel`, `CloudApiWhatsappDriver`, `SmsRouterDriver`, `IntegrationLocator`, `SendSmsAfterLateWhatsappFailureJob`, `NotificationService::send` et `::sendToContact`, `CodedNotification`, `ContactSansCompte`, la Gate des capacités (`AppServiceProvider.php:888-916`), et un relevé `grep` des lectures de `->agency_id` sur un compte sous `app/Jobs`, `app/Listeners`, `app/Console`, `app/Notifications`, `app/Mail`, `app/Observers` et `app/Services`. Hors des trois lecteurs de l'intitulé, aucun job, écouteur ni commande ne lit l'accesseur : les services qui le lisent (`InvoiceService`, `PayoutService::issuingAgency`, `ExportDataService::scopeToActor`, `LeaseService::create`…) ne sont appelés que par des contrôleurs, et `ExportActivityLogJob` reçoit l'agence en argument (TCK-601). Deux tests temporaires (`tests/Feature/TmpExplo/`, base créée par le test, charge 3,75 / 3,26 / 3,17 puis 3,54 / 3,29 / 3,19 sur 8 cœurs), retirés ensuite. Deux points de l'intitulé ne tiennent pas : aucun quota SMS n'est tenu par agence, et `notification_delivery_attempts` n'a pas de colonne d'agence. L'agence ne sert qu'à choisir l'intégration du fournisseur, et à un `Log::warning`. `WhatsappChannel::resolveAgencyId` est à la l. 270, et non 262. Déjà couvert, non repris : le compte de plusieurs agences rendu à `null`, donc à la plateforme (P11.06, fait), et la fiche client née dans l'agence du candidat (P15.01).*

## Angle 204 — Travail d'un agent laissé à son compte effacé

*Exploré le 2026-10-24 sur `pre-dev` 39749955d, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent : `AccountDeletionService` (`anonymize()`, `collectOpenObligations()`, `endProfiles()`), `RequestAccountDeletionRequest`, `AgentHandoverService`, `AgentPortfolio`, `AgentHandoverController`, `routes/api/agent-handover.php`, `AgencyMemberRemovalService`, `SendTaskDueReminders`, `SendProspectMatchDigest`, `PropertyContactLead`, `PropertyContactLeadPolicy`, `ContactLeadService`, `CalendarFeedService::resolve`, `CommissionLedgerService`, `LeaseRenewalService`, `ErasedAccountListings`, `PrimaryPropertyContact`, et côté front `TeamConsole.tsx`, `HandoverWizard.tsx`, `MaintenanceDetail.tsx`, `MaintenanceAssignmentBlock.tsx`. Mesures par un test temporaire (`tests/Feature/TmpExplorateur/SondeAngle204Test.php`, retiré), base créée par le test, charge 3,72 / 3,72 / 4,40 sur 8 cœurs. L'intitulé de l'angle prête à `AgentHandoverService::move` les demandes de contact et les baux : il ne les connaît pas (lu, `AgentPortfolio::TRANSFERABLE` = `tasks`, `visits`, `maintenance`, `responsible_properties`, `held_properties`, `collaborations`, `customers`). Les visites sont traitées par TCK-2011 (P175.02) et ne sont pas relevées. Le `agent_id` d'un bail (négociateur, ADR-0049 § 1) n'est relevé nulle part comme défaut : la commission lit le taux d'un `AgentProfile` actif, donc 0 pour un compte effacé (lu, `CommissionLedgerService.php:68-75`). Le flux iCalendar d'un compte effacé n'est plus servi : `resolve()` charge `user` sous la portée `SoftDeletes` et rend `null` (lu, `CalendarFeedService.php:86-96`).*

## Angle 205 — Pièces déjà reversées au bailleur puis remboursées : aucune reprise

*Exploré le 2026-10-24 sur `pre-dev` d0e881f2e, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `PayoutCalculator` (l. 1-140), `PayoutService` (`markProcessed`, `assertItemsStillPaid`, `refundedSincePreparation`, garde `payout.net_negative` l. 457), `BookingPaymentService::refund`, `PaymentGatewayService::applyRefund`, `BookingRefundTaskService`, `BookingPaymentController::refund`, `PortfolioMetrics::netPaidOutByMonth`, `BookingRefundPanel.tsx`, ADR-0039 (amendement du 2026-10-23, points 7 à 9 et tableau des lecteurs), et les entrées voisines P39.07, P76.01 à P76.04 et P177.01. Mesure : un test temporaire `tests/Feature/TmpExplorateur/SondeAngle205Test.php` (base de test PostgreSQL, charge 5,43 / 5,41 / 5,16 sur 8 cœurs), retiré avant la fin. Le remboursement du loyer y est écrit comme `applyRefund` l'écrit (`refund_amount`, puis `status = refunded`), par `forceFill`, non par un vrai webhook. Hors constat : le versement d'un reversement encore ouvert est déjà refusé (P76.03, `payout.items_changed`), et le relevé de gérance est P177.01.*

## Angle 206 — Pénalités de retard réglées face aux lecteurs de l'argent

*Exploré le 2026-10-24 sur `pre-dev` 3d494704a, par l'explorateur, sans sous-agent. Relu par
l'explorateur lui-même : `PayoutCalculator` (l. 1-240), `OwnerStatementService` (en entier),
`CollectedPayments` (en entier), `PlatformMetricsSnapshotter::flowsBetween`,
`PlatformPayoutService::closeForAgency` (l. 300-380) et `lateFeeSettledWith`, `LateFeeSettlement`,
les écritures de `late_fee_paid_at` dans `PaymentGatewayService` (l. 720-750) et son
remboursement (`applyRefund`, `reportedRefundAmount`, l. 1332-1370), `ExportDataService::payments`,
`docs/features.md:192-234`, ADR-0039 § 3, ADR-0057 § 2, TCK-594 (options retenues) et TCK-593 § 13.
Mesuré par un test temporaire (retiré), charge 3,54 / 6,02 / 5,17 sur 8 cœurs, base de test propre.
Non mesuré : les écrans du front, et le remboursement par webhook (lu seulement).*

## Angle 207 — Rappels planifiés par code marqués à la mise en file, face à un envoi perdu

*Exploré le 2026-10-24 sur `pre-dev` 4b0b7a4b8, par l'explorateur, sans sous-agent. Relu par
l'explorateur lui-même : `NotificationService` (en entier), `CodedNotification` (en entier),
`SendLeasePaymentReminders` (en entier) et son test, `SendPropertyVisitReminders`,
`VisitNotifier::reminderToContact`, `RemindDuePayouts`, `KycExpiryService`, `SmsChannel::send` et
`withinRateLimit`, `SmsRouterDriver` (l. 190-240, 344-400), `WhatsappChannel::send`,
`fallbackToSms` et `logAttempt`, `SendSmsAfterLateWhatsappFailureJob`,
`DeliveryAttemptUpdater::lateFailure`, `HealthcheckService` (l. 240-290),
`AlertsWhenMarkedDeliveryFails`, `ContactSansCompte::fromVisit`, `docs/features.md:190,558`.
Une mesure par un test temporaire `TmpExplorateurP207Test` (retiré), base de test PostgreSQL,
file `sync` de `phpunit.xml`, charge 2,07 / 2,83 / 3,84 sur 8 cœurs, routeur SMS remplacé par
un `FakeSmsRouter` qui rend `SmsResult::failed` comme le routeur réel le fait d'une exception de
fournisseur (l. 204-207). Le worker réel n'est pas joué. Ce que l'angle ne retient pas :
`RemindDuePayouts` écrit lui-même qu'un avis perdu est accepté (« c'est un rappel, pas
l'argent », l. 44-45) et ne vise que des comptes ; la réservation d'une échéance dont l'envoi lève
en synchrone est un contrat épinglé par
`test_tck740_un_envoi_qui_leve_ne_prive_pas_les_echeances_suivantes` (« n'est pas relancée deux
fois ») ; pour un compte, la cloche est écrite en synchrone avant toute mise en file
(`NotificationService.php:84-95`), et le rappel n'est donc pas perdu, seul son canal sortant.*

## Angle 208 — L'endpoint générique `POST /api/invitations` face aux services d'invitation par rôle

*Exploré le 2026-10-24 sur `pre-dev` e5b64edf6, par l'explorateur. Tout relu par l'explorateur lui-même, sans sous-agent : `CreateInvitationRequest`, `InvitationController`, `InvitationPolicy`, `InvitationService::send()` et `finalizeAccept()`, `SuperAdminCooptationService::invite()`, `SuperAdminTwoFactorController`, les trois services par rôle, et côté front `lib/double-facteur.ts` et le layout `(dashboard)`. Mesuré par un test temporaire `tests/Feature/TmpMesureAngle208Test.php` (retiré), `XDEBUG_MODE=off php artisan test <fichier>`, PostgreSQL de test, charge 2,8 à 3,7 sur 8 cœurs. Aucun écran du front n'appelle `POST /api/invitations` (grep de `takussan-web/src`, ce que la mesure de P181.05 avait déjà relevé) : la route ne sert aujourd'hui qu'un client de l'API. Les parcours du front n'ont pas été joués dans un navigateur.*

## Angle 209 — Requêtes de modification qui ne rejouent pas les règles de la création

*Exploré le 2026-10-24 sur `pre-dev` 2e22065b6, par l'explorateur. Relu par l'explorateur lui-même, sans sous-agent : les 23 paires `Store*Request` / `Update*Request` de `app/Http/Requests` (relevées par `find`), `StoreAgencyRequest` et `AgencyUpdateRequest`, `InventoryStoreRequest` et `InventoryUpdateRequest`, `RenewLeaseRequest`, l'inventaire des routes `PUT` et `PATCH` (`php artisan route:list --method=…`), et les contrôleurs des cas retenus. Les règles croisées (`after:`, `gte:`, `different:`) ont été cherchées par `grep` dans tout `app/Http/Requests`. Mesures par un test temporaire `tests/Feature/TmpMesureAngle209Test.php` (retiré), `XDEBUG_MODE=off php artisan test <fichier>`, PostgreSQL de test, charge 2,1 à 2,9 sur 8 cœurs. La paire des réglages d'agence est déjà P181.01 et n'est pas reprise. Paires relues et trouvées symétriques : tâche, garant, client (hors budget), alerte de seuil, configuration d'indicateur, étiquette, recherche enregistrée, intégration, favori, intervention, forfait, moyen de versement, rôle d'agence, collaborateur, visite, conversation, produit de mise en avant, demande RGPD, règle d'alerte, état des lieux, agence. Le relevé a trouvé surtout le sens inverse : la création d'un bien accepte ce que les gestes de modification refusent depuis TCK-1341 et TCK-1427.*

## Angle 210 — Gestionnaires `async` du front qui attendent `mutateAsync()` sans rattraper l'erreur

*Exploré le 2026-10-24 sur `pre-dev` a197fdaca, par l'explorateur, sans sous-agent. Relevé de départ : un script de lecture qui liste, sous `takussan-web/src` hors tests, chaque appel `mutateAsync(` qu'aucun `try` ni `.catch(` n'entoure dans les 60 lignes précédentes → 52 appels dans 29 fichiers ; puis chaque appel relu ici. Écartés après lecture : les `onSubmit` de `useApiForm` (le hook rattrape et pose `globalError`, lu `useApiForm.ts:269-296` : `BookingPaymentDialog`, `BookingRefundPanel`, `DocumentUploadDialog`, `GuarantorSection`, `LeasePaymentDialog`, `CreateLeaseForm`, `InventoryForm`, `MaintenanceForm`, `MaintenanceCompleteForm`, `QuoteRejectionModal`, `CreateInvoiceDialog`), les gestes passés à un assistant qui rattrape (`agir` de `StatementDetail` et `CommissionsLedger`, `handleAction` d'`InvoiceDetailDialog` et `PayoutDetailDialog`, `act` de `ServiceProviderBillsTable`, `run` de `PayoutMethodsSection` et `PropertyCalendarPanel`, `PaymentSearchDialog.onChoisir`, `FileDePropositions`), les cinq appels `void x().catch(() => undefined)` dont l'écran lit `mutation.error` (`MaintenanceAssignmentBlock`, `MaintenanceGallery`, `MaintenanceResolutionResponse`, `QuoteSubmitForm`), et `BookingDetail`/`VisitDetail`, corrigés par TCK-1818 (P182.01). Un second relevé des `try … finally` sans `catch` a donné `SavedSearchesList`. Les fonctions de `src/lib/*.ts` qui appellent `apiRequest` sans `catch` passent par des actions serveur qui rendent un résultat (`failure(...)`) : écartées. Deux tests vitest temporaires, retirés avant la fin, charge 6,11 / 3,82 / 3,09 sur 8 cœurs. Le rendu au navigateur et l'incrustation d'erreur de Next en développement n'ont pas été observés.*

## Angle 211 — Gestes d'écriture qui jugent le statut sur le modèle lié, hors verrou

*Exploré le 2026-10-24 sur `pre-dev` 8a765515d, par l'explorateur, sans sous-agent. Les trois exemples de l'intitulé sont faits (P182.05 → TCK-2056, P182.06 → TCK-1820, P182.07 → TCK-1822) ; le passage relève « leurs pareils ». Relu par l'explorateur lui-même : la différence entre les fichiers de `app/Services` et `app/Http/Controllers` qui écrivent un statut et ceux qui posent un `lockForUpdate` (31 fichiers sans verrou), puis `KycWorkflowService`, `KycExpiryService`, `AgencyUpgradeReviewService`, `MaintenanceRequestService` (`transition`, `complete`, `confirmResolution`, `contestResolution`), `MaintenanceQuoteWorkflow`, `MaintenanceStateMachine::TRANSITIONS`, `AutoCloseMaintenanceRequests`, `InventoryService`, `InventoryController` (`update`, `uploadRoomPhotos`, `destroyRoomPhoto`), `InventorySignatureService::sign`, `RoleDelegationService`, `RoleDelegation::mark*`, `ProcessRoleDelegationsJob`, `routes/console.php`, `BoostLifecycle::cancel` (réclamation conditionnelle `whereIn('status', live)` : sain, écarté), `AgencyModerationController`, `UserLifecycleController`. Mesuré par un test temporaire `tests/Feature/TmpExplorateur/TmpSonde211Test.php` (retiré), `XDEBUG_MODE=off php artisan test <fichier>`, PostgreSQL de test, charge 1,50 / 1,80 / 2,14 sur 8 cœurs : chaque cas charge deux fois la même ligne, joue le premier geste sur l'une, puis le second sur la copie périmée — ce qu'une seconde requête ou une tâche planifiée voit pendant la première. Aucune course réelle n'a été jouée (deux processus) : la copie périmée en tient lieu.*

## Angle 212 — Dates calendaires et « aujourd'hui » calculés au navigateur, face au jour UTC de l'API

*Exploré le 2026-10-24 sur `pre-dev` 5471a5047, par l'explorateur, sans sous-agent. Relevé de départ : `grep` sous `takussan-web/src`, hors tests, de `new Date(` sur un champ `*_date`, de `setHours(0`, `getDate()`, `getMonth()`, `getFullYear()`, `setDate(`, `Date.parse(`, `toISOString().slice(0, 10)` et des divisions par `86_400_000`, puis lecture de chaque site et de la règle de l'API qui le juge (`app/Http/Requests`, `BookingService`, `LeaseRenewalService`). Écartés après lecture : les deux `refine` que l'angle nommait (`lib/schemas/lease.ts:80-89`, `lib/schemas/booking.ts:41-51`) lisent les DEUX bornes par `new Date(…)`, toutes deux à minuit UTC : leur comparaison est juste sous tout fuseau ; `EarlyTerminationBanner.daysFromTodayTo` (corrigé par TCK-1827) ; le compte de nuits de `BookingTunnel.tsx:112-118` et `PropertyReservationDialog.tsx:155-159` (deux dates de champ lues de même) ; `DatePicker` (`parseISO` puis `format`, aller-retour en heure locale cohérent) ; `lib/format.ts` (formate à `Africa/Dakar`) ; les compteurs d'ancienneté sur des instants (`TenantOnboardingPendingList`, `agency-upgrade-requests`, `useDateRelative`). L'agenda (`calendar-date.ts`, `CalendarPage`) relève de P94.02 et n'est pas relu. Mesures : `node` sur les fonctions recopiées, sous `TZ=Africa/Dakar`, `UTC`, `Europe/Paris`, `America/New_York`, `Asia/Tokyo` ; `php artisan tinker` en lecture sur le validateur. Aucun écran rendu, aucun test lancé. Le fuseau de l'API est `UTC` (`config/app.php:70`, relu par P183.01) et Dakar vit à UTC+0 sans heure d'été : tous les écarts ci-dessous épargnent un navigateur réglé sur Dakar, sauf le premier.*

## Angle 213 — Écritures faites avant un refus 4xx, hors de la transaction qui porte le refus

*Exploré le 2026-10-24 sur `pre-dev` a87b21700, par l'explorateur. L'exemple de l'intitulé (`MaintenanceRequestController::update`) est fait (P184.02 → TCK-2010). Relu par l'explorateur lui-même : trois balayages heuristiques de `app/` (méthode sans `DB::transaction` qui écrit puis appelle `abort_code*`, `ApiError`, `ValidationException` ou une méthode qui en lève), puis `MaintenanceRequestController::store`, `MaintenanceQuoteWorkflow::approveQuote`, `AgencyMemberRoleController::set*`, `AgencyRoleService::assign`, `AgencyController::update`, `PayoutApprovalThreshold::confirm`, `BookingPaymentController::store`, les `update` de `Guarantor`, `Task`, `PropertyVisit`, `Customer` et `Integration` (tous écartés : refus jugés avant l'écriture, écriture sous transaction, ou ordre voulu et commenté), et les trois premiers cas ci-dessous. Un sous-agent en lecture seule a balayé `app/Services` et `app/Http/Controllers/Api` ; ses cas 4 et 5 (OAuth) ne sont pas relus ici et restent « à vérifier ». Rien n'a été exécuté : aucun test temporaire, faute de budget du passage ; chaque constat est lu, jamais mesuré.*

## Angle 214 — Formulaires d'édition qui renvoient en entier une colonne JSON qu'ils ne montrent qu'en partie

*Exploré le 2026-10-24 sur `pre-dev` 97f136cdd, par l'explorateur, sans sous-agent. Relevé des 70 casts `array` de `app/Models`, puis des requêtes et contrôleurs qui les écrivent, recoupés avec le formulaire du front qui les nourrit. Relus sans défaut au sens de l'angle : `saved_searches.criteria` (fusion de TCK-1839, P185.01), `agencies.settings` (fusion clé par clé de TCK-593, `AgencyController.php:107-117`, clés toutes de premier niveau dans `AgencySettings`), `integrations.metadata` (le formulaire d'agence porte toutes les clés que les pilotes SMS lisent, `setting.ts:151-205` face aux trois pilotes ; remplacement voulu par TCK-110 ; la console n'envoie que `credentials`, fusionnés par `IntegrationService.php:61-63`), `announcements.segment`, `title`, `body` (reconstruits en entier depuis l'annonce, `announcements.tsx:278-291,819-828`), `feature_flags.segments_json` (agences renvoyées, TCK-1125), `alert_rules.recipients_json` (le formulaire porte `emails` et `webhooks`, les deux seules clés que lit `SendAdminAlert`), `agencies.bank_csv_mapping` (les treize clés de la règle sont dans `CsvMappingForm.tsx`), `customers.seeking_*` (la liste de types du formulaire est l'enum entier), `metadata.availability` et `visit_fee` du prestataire (fusionnés dans `ServiceProviderProfileController.php:151-201`), `users.preferences` (fusionnées, `MeController.php:53-65`), `inventories.rooms` (aucun formulaire d'édition au front), `plans.limits` (le brouillon renvoie le plan lu en entier, `AdminPlansClient.tsx:66-68`). Les commandes du déploiement (`geo:sync-referential`, `tags:sync-catalog`, `alerts:ensure-ops-rules`) ajoutent sans réécrire. Mesuré par un test PHPUnit temporaire, retiré depuis (charge `{ 1.70 1.76 1.89 }` sur 8 cœurs, base de test).*

## Angle 215 — Identifiants numériques de route hors de `bigint` sur les routes connectées

*Exploré le 2026-10-24 sur `pre-dev` e89d8cd91, par l'explorateur. Tout relu par l'explorateur
lui-même, sans sous-agent. Mesure par un test temporaire (`tests/Feature/Tmp/SondeExplorateur215Test.php`,
retiré) qui parcourt `Route::getRoutes()`, garde les routes `api/*` à paramètre, remplace chaque
paramètre par une même valeur (`{paymentType}` mis à `invoices`), joue la requête une fois, sans
corps, chacune dans sa propre transaction annulée (point de sauvegarde, pour qu'un `22003`
n'abandonne pas les suivantes), limiteurs retirés ; deux acteurs : admin d'agence à second facteur
et step-up, et opérateur `super_admin` (`agirEnOperateur`). Charge `{ 1.50 1.50 1.68 }` sur
8 cœurs. Base de test PostgreSQL de la suite, pas la base de développement. Le parcours ne prouve
pas qu'une route soit atteignable par le front avec ces valeurs : il prouve ce que l'API rend à qui
les envoie.*

## Angle 216 — Paramètres lus à la main en chaîne, hors de `buildQuery()`, reçus en liste

*Exploré le 2026-10-24 sur `pre-dev` fe931c088, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : les `(string) $request->…` et `$request->string(…)` de `app/Http/Controllers`, `app/Http/Resources` et `app/Services` (grep), puis chaque site sur une action à `Request` nu ; les sites lus après une `FormRequest` qui juge la clé en `string` (`validated()`, `ReportingController`, `PlatformPayoutController`, `KycController`…) sont écartés, ainsi que les webhooks (gardés par jeton d'URL) et `ActivityLogExportController::download` (lien signé). Mesure : test temporaire `tests/Feature/Tmp/ExplorateurTmp216Test.php` (retiré), une requête par paramètre, d'abord sans gestionnaire d'exceptions pour lire l'exception et sa ligne, puis avec pour quatre cas (tous 500 « Server Error »), charge `{ 2.21 2.52 2.22 }` sur 8 cœurs. Les sites déjà traités par P188.06 (`PaymentSearchController`, TCK-1864) et P188.07 (tableaux de bord et boosts, TCK-1866) ne sont pas repris. Le front sérialise ces paramètres en chaînes (`buildQueryString`, `takussan-web/src/lib/api.ts:894-915`, joint les listes par des virgules) : seule une URL tapée ou forgée atteint ces 500.*

## Angle 217 — Clauses de périmètre des listes écrites à la main face à la policy `view`

*Exploré le 2026-10-24 sur `pre-dev` 7edaeb8d3, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : les `index` de `BookingController`, `LeaseController`, `InventoryController`, `InvoiceController`, `PropertyVisitController`, `MaintenanceRequestController`, `GuarantorController`, `PayoutController`, `ServiceProviderBillController`, `PaymentController::history` et `applyEntityFilter`, les scopes `visibleTo` de `MaintenanceRequest`, `Customer` et `CommissionEntry`, `ConversationAccess` (`maintenanceAllows`, `constrainListing`), et le `view` des policies correspondantes, avec `BasePolicy` (`isStaffOf`, `landlordWrites`, `bailleurEcrit`), `BailleurDuBien`, `PersonnelDeLAgence`, `ProviderEligibility`, `LeasePaymentPolicy` et `PaymentGatewayController`. L'intitulé de l'angle date d'avant les correctifs de l'angle 190 : les listes des réservations, des baux, des états des lieux et des acomptes de l'historique suivent désormais `BailleurDuBien::restreindre` (TCK-1926 à TCK-1932), et les clauses de `BookingController`, `LeaseController`, `InventoryController`, `InvoiceController`, `PropertyVisitController` et `PayoutController` rendent, à la lecture, les mêmes lignes que leur `view` (à l'exception mineure notée en P217.05). Les défauts restants sont sur des lecteurs que l'angle 190 n'a pas relus. Mesures par un test temporaire `tests/Feature/TmpExplorateur/SondeAngle217Test.php` (base de test PostgreSQL, charge 1,92 / 1,73 / 1,85 puis 1,78 / 1,73 / 1,84 sur 8 cœurs), retiré avant la fin, sur le jeu de `BuildsBookingStakeholders` : bien de l'agence passé au `user_id` de l'agent (`forceFill`, ce que fait `PropertyController::store`), intervention demandée par le client, fil de groupe à `maintenance_request_id` dont l'agent est participant avec un message d'un admin, bail `active` au `landlord_id` de l'agent (ce que recopie `LeaseService::create`) et une échéance `pending`. Deux cas : l'agent **suspendu** par `TeamMemberSuspensionService::suspend`, et l'agent **retiré** par `AgencyMemberRemovalService::remove(…, leaveUnassigned: true)` ; `staffAgencyId()` → null dans les deux. Rien n'a été lu en base de développement.*

## Angle 218 — Ce que le retrait éteint et que la suspension laisse : délégations de rôle et colonnes d'auteur

*Exploré le 2026-10-24 sur `pre-dev` 3c014cb04, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `AgencyMemberRemovalService` (en entier), `TeamMemberSuspensionService` (en entier), `MembershipCapabilityResolver` (`allows`, `delegationAllows`, `delegationsAllow`, `loadActiveDelegations`, `isStaffAt`, `isMemberAt`), `RoleDelegation::scopeActive`, `RoleDelegationService::create` (l. 54-80), `CalendarFeedService::resolve`, `AgentAvailability`, `SendProspectMatchDigest::recipientFor`, `PrimaryPropertyContact` et `PropertyCollaboratorController::collaboratorsPayload` (marque d'agent principal), ADR-0031 § 1, `docs/features.md:527`, et les branches d'identité des policies (`grep -rn 'user->id' app/Policies`) : `InvoicePolicy`, `PayoutPolicy`, `BookingPolicy`, `InventoryPolicy`, `InvitationPolicy`, `CustomerPolicy`, `TaskPolicy`, `PropertyVisitPolicy`, `MaintenanceRequestPolicy`. Mesure : deux tests temporaires sous `tests/Feature/TmpExplorateur/` (base de test PostgreSQL, charge 1,50 / 1,65 / 1,69 puis 1,32 / 1,57 / 1,65 sur 8 cœurs), retirés avant la fin. Écarté après lecture : le flux d'agenda (`resolve` juge `isStaffAt`, mais voir P218.01), le remplaçant d'une absence (`AgentAvailability` juge `isStaffAt`, idem), la marque d'agent principal (ADR-0053 § 2 la garde délibérément sur un agent inéligible, et `PrimaryPropertyContact` l'écarte : `designated_unavailable`), les fils de bail et de bien (P191.01, fait), les tâches (`isMemberOf`/`isStaffOfParent` jugent le statut), les visites (`personnelActifDe`, `agitPourLeBien`), le prestataire assigné (`ProviderEligibility`).*

## Angle 219 — Clés next-intl bâties sur une valeur venue de l'API

*Exploré le 2026-10-24 sur `pre-dev` 4866d0b88, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : les 282 appels `t…(\`…${…}…\`)` de `takussan-web/src` hors tests (relevés par un script temporaire hors dépôt qui résout l'espace de noms du traducteur et liste les clés `fr` sous le préfixe ; il se trompe d'espace dans les fichiers à plusieurs composants, ces cas ont été relus à la main), puis, pour chaque site nourri par une valeur d'API, l'enum ou le code PHP qui l'émet (`app/Models/Enums`, `HealthcheckService`, `UnifiedModerationService::DECISIONS`, `EditablePlatformSettings`, `PlatformPayoutService`, `ReviewEligibility`, `DepositRefundService::state`, `EtatPublicDuBien::etat`, `CustomerDuplicateDetector`, `AgingBalanceService`, `AgencySetupStatus::STEPS`, `BankStatementLineResource::PAYMENT_TYPE_MAP`). Résultat principal : l'hypothèse de l'angle ne tient pas aujourd'hui pour les sites qu'il nomme — `CommissionsLedger.tsx:126`, `DataExportsPanel.tsx:157` et `agency-upgrade-requests/page.tsx:185` ont une clé pour chaque cas de leur enum, et 37 des lignes relevées passent déjà par `t.has()` ou une liste de valeurs connues. Le seul écart vivant trouvé est la page de santé de la console. Un test vitest temporaire (retiré) l'a rendu, charge 1,90 / 1,88 / 1,68 sur 8 cœurs. Les autres affichages n'ont pas été rendus.*

## Angle 220 — Noms de comptes rendus par le front sans repli face aux comptes créés par téléphone

*Exploré le 2026-10-24 sur `pre-dev` 54f0f14b4, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : les 36 compositions `first_name` + `last_name` et les 27 lectures de `.full_name` de `takussan-web/src` hors tests (relevées par `grep`), les ressources de l'API qui les nourrissent (`ConversationResource`, `LeaseResource`, `User::getFullNameAttribute`, `nameWithoutContact`), `CustomerService::findOrCreateFromUser` et l'acceptation d'une invitation par un compte existant. Mesuré par deux tests temporaires retirés (un fichier Vitest, une classe PHPUnit sur la base de test ; charge 2,79 / 2,60 / 2,55 puis 3,60 / 2,96 / 2,70 sur 8 cœurs). Non mesuré : qu'une fiche client sans `agency_id` apparaisse au CRM d'une agence, et le parcours complet d'acceptation d'une invitation d'agent par un compte créé par téléphone. Les écrans publics (`agents/[slug]`, `TeamStrip`) et la console super-admin n'ont pas été relevés : un opérateur a toujours un e-mail (voir P193.06).*

## Angle 221 — Arguments typés `string` nourris par une colonne nullable ou un repli qui rend `null`

*Exploré le 2026-10-24 sur `pre-dev` 9a4272e37, par l'explorateur, en lecture seule, sans base ni test lancé. Relu par l'explorateur lui-même : les 284 méthodes privées et protégées à paramètre `string` sous `app/Services` et `app/Http/Controllers` (relevé par `grep`), et l'appelant de chacune dont l'argument est une colonne de modèle ou un repli ; tous les replis `?? $x->col` et `?: $x->col` passés en argument sous `app/Services`, `app/Http/Controllers`, `app/Listeners`, `app/Jobs`, `app/Console` ; les colonnes nullables de nom courant (`email`, `phone`, `title`, `reference_number`, `transaction_id`, `locale`…) passées telles quelles en argument ; les constructeurs à paramètre `string` (DTO de paiement, notifications de boost et de crédits, `MatchCandidate`, `ContactSansCompte`) et leurs sites de construction ; les aides de `app/Support` (`CaseInsensitive::fold`, `CanonicalPhone::fold`, `Masking`, `MarkdownText::escape`, `VisitorFingerprint`, `PhoneFingerprint`) et leurs appelants. Un sous-agent en lecture seule a balayé les méthodes publiques des services, les accesseurs et retours `: string` des modèles et les constructeurs de notifications, d'événements et de tâches : il n'a rien trouvé d'avéré, et son seul candidat, relu ci-dessous par l'explorateur, est l'entrée P221.01. Résultat de l'angle : le motif de P193.01 est déjà fermé dans tout le périmètre relevé. Chaque site relu caste en `(string)`, garde par `!== null` ou `is_string()`, ou reçoit une valeur validée `required`. Les fonctions internes de PHP (`strtolower`, `mb_substr` sur `messages.content`) ne lèvent pas sans `declare(strict_types=1)`, que seul un fichier de `app/` déclare : elles sont hors de l'angle.*

## Angle 222 — Photos et pièces téléversées hors de `MediaManager` et `MediaDropzone`

*Exploré le 2026-10-24 sur `pre-dev` 1335a630c, par l'explorateur, sans sous-agent. Relus par
l'explorateur : chaque `<input type="file">` de `takussan-web/src` hors de `MediaManager`
(`MaintenanceForm`, `MaintenanceGallery`, `MaintenanceCompleteForm`, `MaintenanceResolutionResponse`,
`QuoteSubmitForm`, `AgencyConfigForm`, `ProfileHeader`, `KycUploader`, `kyc-components`,
`UpgradeRequestForm`, `DocumentUploadDialog`, `DocumentVersionsList`, `DepositRefundModal`,
`LeaseSignaturePanel`, `PrivacyRequestsConsole`, `ImportStatementForm`, et l'envoi des photos de
pièce d'`InventoryDetail`), `lib/reduire-photo.ts`, `lib/__tests__/reduire-photo.branchement.test.ts`,
les FormRequests qui reçoivent un fichier (`grep "'file'\|'image'\|AcceptedUploads"` sous
`app/Http/Requests`), `docker/Caddyfile`, `docker/php.ini`, TCK-542 (« Hors périmètre » et l. 114-119)
et TCK-673. Rien n'a été envoyé à l'API ni au navigateur : les bornes de 25 Mio et de 20 fichiers
sont celles de la configuration de l'image (`Caddyfile`, `php.ini`), non mesurées sur un conteneur,
et le poids d'une photo réduite est la mesure de TCK-542 (1 446 048 o), non refaite.
**Écartés, sans entrée** : l'avatar réduit déjà sous son plafond avant de juger (TCK-1887) ; le
devis, le KYC des profils, les documents et la pièce du surclassement refusent avant l'envoi au
plafond de l'API, et TCK-542 exclut les pièces justificatives de la réduction (la garde
`PIECES_JUSTIFICATIVES` le tient) ; la contestation est bornée à cinq photos réduites (TCK-1889) ;
l'import de relevé bancaire n'envoie qu'un CSV ou un OFX.*

## Angle 223 — Agrégats en SQL brut sur des tables à `SoftDeletes` sans `deleted_at IS NULL`

*Exploré le 2026-10-24 sur `pre-dev` 058af276c, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : chaque `DB::table`, `DB::select(One)`, `fromSub`, `->from(…)` et `join` d'`app/` qui nomme une des 27 tables à `SoftDeletes`, et les sous-requêtes SQL en chaîne (`FROM`/`JOIN` d'une de ces tables). La prémisse de l'angle tient mal pour les tables qu'il cite : aucun chemin de l'application ne supprime un bail, une échéance, une réservation, un paiement de réservation, une facture, une intervention, un reversement ni une agence (lu : `php artisan route:list --method=DELETE`, 48 routes, et `grep -rnE "->delete\(\)" app`), et les deux exemples nommés sont fermés (TCK-2032 pour `AgencyDetailController::health`, TCK-2034 pour `PaymentSupervisionService::leaseBase`). Les tables qu'un geste supprime vraiment sont `properties` (`PropertyController::destroy`, retrait de modération), `customers`, `customer_notes`, `tasks`, `documents`, `guarantors`, `integrations`, `reviews`, `payout_methods`, `users` et les profils. Sur ces tables, les lectures relues posent `deleted_at IS NULL` (`AgencyModerationController`, `PortfolioMetrics`, `TeamPerformanceService`, `UnifiedModerationService` pour les biens, `WatermarkRequirement`, `PublicProfileFacts`, `AgentPortfolio`, `AgencyController`), passent par une portée Eloquent, ou lisent volontairement la ligne supprimée (`ConversationAccess::contextAllows`, pour l'agence d'un fil ; les reversements d'une réservation d'un bien supprimé, argent réellement encaissé). Deux tests temporaires (retirés), charge `{ 2.79 2.23 2.51 }` puis `{ 3.58 2.65 2.64 }` sur 8 cœurs, base de test. Rien de joué au navigateur.*

## Angle 224 — Factures de prestataire d'une intervention annulée, contestée ou réassignée

*Exploré le 2026-10-24 sur `pre-dev` a03cd3caf, par l'explorateur, sans sous-agent. Relu par
l'explorateur lui-même : `MaintenanceRequestObserver`, `ServiceProviderBillController`,
`PayoutService::createForBill`, `PayoutCalculator::rechargeableBills`, `MaintenanceStateMachine`,
`MaintenanceRequestService` (`complete`, `contestResolution`, `assign`), la migration de
`service_provider_bills`, `ServiceProviderBillsTable.tsx`. Mesuré par un test temporaire (retiré),
bâti sur les aides de `tests/Feature/Api/ServiceProviderBillTest.php`, charge `{ 2.46 2.53 2.65 }`
sur 8 cœurs, trois cas joués par `MaintenanceRequestService` puis les routes de la facture. Hors
mesure : les devis (`MaintenanceQuoteController`), que la table d'états ferme déjà depuis
`cancelled` ; une intervention ne se supprime par aucune route (`routes/api/maintenance-requests.php`
sans `delete`).*

## Angle 225 — Ce que l'agence attache à son administrateur principal quand ce compte part

*Exploré le 2026-10-24 sur `pre-dev` 4ac84c0e7, par l'explorateur, sans sous-agent.*

*Relu par l'explorateur lui-même :*
- *tous les lecteurs de `primary_admin_id` et de `primaryAdmin` sous `app/` (`grep -rn`) : `AgencyPolicy`, `AgencyIndicatorPolicy`, `RoleDelegationPolicy`, `BankStatementPolicy`, `InvitationPolicy`, `MediaPolicy`, `RegenerateWatermarksController`, `StoreRoleDelegationRequest`, `AgencyController::store`, `UserRoleController::assertRoleChangeable`, `TeamMemberSuspensionService`, `AgencyMemberRemovalService`, `UserLifecycleController::block`, `AgencyProvisioningService`, `HostIndividualOnboardingService`, `EscalateUrgentMaintenanceJob`, `MaintenanceRequestController::sendUrgentAlert`, `RemindTenantOnboarding`, `BookingExpirationService::resolveFallbackAgent`, `KycWorkflowService::notifyReviewed`, `NotifyStatementFinalized`, `PaymentGatewayService::notifyDuplicatePayment`, `AgencySetupStatus`, `WelcomeCreditService`, `PlatformPayoutService::assertNotBeneficiary` ;*
- *les pièces voisines : `AdminsDeLAgence`, `NotificationService::send` et `RienPourUnCompteEfface` ;*
- *côté front : `RegenerateWatermarksCard.tsx` et `pages-admin.ts`.*

*Mesures par un test temporaire (`tests/Feature/TmpExplorateur/SondeAngle225Test.php`, retiré), sur une base créée par le test, charge 1,98 / 2,86 / 3,37 sur 8 cœurs. Le compte « effacé » y est simulé par `status = deleted` puis `delete()` (suppression douce), sans passer par `AccountDeletionService::executeDeletion()`.*

*Ce que ce passage ne relève pas :*
- *l'effacement de l'administrateur principal lui-même, sujet de P204.02. Son correctif est validé (le titre passe à un autre administrateur à l'exécution, ou l'agence devient `inactive`) mais pas encore implémenté. Les entrées ci-dessous relèvent les lecteurs du titre, et ce que ce correctif ne couvre pas : le compte bloqué, et les agences déjà dans cet état ;*
- *les passe-droits des policies, comme défauts. Un compte bloqué ou effacé n'ouvre aucune session (lu, `User::canOpenSession()`, l. 789-793), donc il ne s'en sert pas. Le vrai défaut est que personne d'autre ne tient le geste (P225.04) ;*
- *les avis qui passent par `NotificationService::send` (verdict KYC, relevé finalisé, paiement en double). Ce service écarte déjà les comptes bloqués ou effacés (lu, l. 73-78) : ces avis ne partent à personne, sans erreur.*

## Angle 226 — Identifiants de ligne cible reçus du client sur les routes d'écriture

*Exploré le 2026-10-24 sur `pre-dev` 5e00c117b, par l'explorateur, sans sous-agent. Tout relu par l'explorateur lui-même. Relevé : les champs `*_type` / `*_id`, `*_ids.*` et `model_*` des FormRequests d'écriture (`grep` sur `app/Http/Requests`, 67 champs `*_id` hors listes et routes publiques), puis le contrôleur ou le service qui les lit. Trouvés gardés, et écartés : `invitable_*` (le générique est l'angle 208, les services par rôle créent le brouillon eux-mêmes), `documentable_*` et `taskable_*` (`attachTo`, angles 62 et 98), `invoiceable_*` (`InvoiceService::resolveInvoiceableTarget`, agence, statut et destinataire), `payment_type` / `payment_id` du rapprochement (`ReconciliationManager`, `reconciliation.cross_agency`), `payout_method_id` (`PayoutService`, `foreign_destination`), `agency_role_id`, `substitute_id`, `assigned_to_id` des tâches, `booking_id` du bail (même bien), `lease_id` de l'état des lieux (`update` du bail), `customer_id` et `agent_id` des visites (`ClientDeLAgence`, `PersonnelDeLAgence`), les contextes des fils (`guardContext`, `guardLeaseMatchesProperty`, `guardMaintenanceMatchesContext`), `*_profile_id` de l'onboarding (titulaire comparé), `model_type` des médias pour `KycDossier` et `Message` (sans policy ni `user_id`, le repli refuse). Mesuré par un test temporaire `tests/Feature/TmpMesureAngle226Test.php` (retiré), `XDEBUG_MODE=off php artisan test <fichier>`, PostgreSQL de test, charge 2,1 à 2,9 sur 8 cœurs. Aucun écran du front n'a été joué.*

## Angle 227 — Requêtes de création plus larges que les gestes et les modifications resserrés

*Exploré le 2026-10-24 sur `pre-dev` 47223cd19, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : les requêtes de création dont les règles portent un statut, une assignation, un rôle, une commission ou une agence (relevées par `grep` sur `app/Http/Requests`), face à leur requête de modification ou à leur geste dédié, et les contrôleurs et services qui les servent. Paires trouvées symétriques : tâche (statut et `assigned_to_id` jugés par `authorizeAssignee` des deux côtés), bail (`commission_amount` et `agent_id`, `LeaseService::assertMaySetCommissionTerms` à la création comme au `PATCH`), collaborateur d'un bien (même `authorize()`, même plafond de part), configuration d'indicateur et alerte de seuil (`agency_id` rejugé au contrôleur), client (`pipeline_stage` permis au `PATCH`), visite (un `agent_id` saisi à la création équivaut à une visite sans agent que le `PATCH` attribue sans `crm.assign`, l. 246-249). Le bien (`StorePropertyRequest`, statut et visibilité) est déjà P209.01 et P209.02 et n'est pas repris. Mesures par un test temporaire `tests/Feature/TmpMesureAngle227Test.php` (retiré), `XDEBUG_MODE=off php artisan test <fichier>`, PostgreSQL de test, charge 5,39 / 3,78 / 3,25 sur 8 cœurs. Le front n'a été relu que pour les deux formulaires cités.*

## Angle 228 — Mutations lancées par `mutate()` sans `onError` et dont l'écran ne lit pas l'erreur

*Exploré le 2026-10-24 sur `pre-dev` 157e11cb4, par l'explorateur, sans sous-agent. Relevé de départ : un script de lecture (hors dépôt) qui liste, sous `takussan-web/src` hors tests, chaque appel `x.mutate(` dont ni l'appel, ni la déclaration de `x` dans le même composant, ni le crochet enveloppant (`useGenerateSchedule`, `useSubmitInventory`…) ne porte d'`onError`, et dont le composant ne lit ni `x.error` ni `x.isError` → 133 appels, 22 suspects ; aucun `mutate` déstructuré (`grep`). Chaque suspect a été relu ici, avec la route et le service de l'API qu'il appelle. Écartés après lecture : `ProfileSwitcher` (`useSwitchActiveProfile` rattrape et affiche, `useProfiles.ts:116-125`), `ImpersonationBanner` (`onSettled` qui quitte quoi qu'il arrive, le relais efface les cookies même sur un échec amont, `app/api/impersonation/stop/route.ts`), l'exemple du docblock de `useApiQuery.ts:165`, et les sites que le premier relevé signalait à tort (`PendingInvitationsSection`, `OwnersList`, `ServiceProvidersList`, `InviteOwnerSheet`, `InviteServiceProviderSheet`, `CrossTenantAuditTable`, `PrivacyRequestsConsole`, `IntegrationEditDialog` portent leur `onError`). Il n'y a pas de `MutationCache` global qui rattraperait les erreurs (`grep MutationCache` → 0 ; `query-client.ts` lu). Aucun test lancé, aucun rendu observé au navigateur : les constats sont lus des deux côtés.*

## Angle 229 — Tâches planifiées qui transitent une ligne chargée en lot, face au geste joué pendant leur passage

*Exploré le 2026-10-24 sur `pre-dev` 94407183e, par l'explorateur, sans sous-agent. Les deux exemples nés de l'angle 211 ne sont pas repris : `maintenance:auto-close` est P211.03 (validé), `ProcessRoleDelegationsJob` est P211.06 (fait, TCK-2111), et `kyc:expire-dossiers` est dans P211.07. Relu par l'explorateur lui-même : `routes/console.php`, puis chaque tâche qui écrit un statut ou envoie un avis par ligne. Sont sains, et écartés : `ExpireBookings` et `ExpirePendingBookingsJob` (`BookingExpirationService::expire`, verrou puis `refresh()` puis `canBeExpired`), `CompleteEndedBookingsJob` et `ExpireEndedLeasesJob` (sélection rejouée sous `lockForUpdate`), `ConfirmEarlyTerminationsJob` (`EarlyTerminationService::confirm` relit sous verrou et lève, la tâche saute), `RenewAgencySubscriptionPeriods` (relu sous verrou), `boosts:tick` (`BoostLifecycle::end`, `claimTransition`, `closeWithRefund` : mises à jour conditionnelles sur `whereIn('status', live)`), `CreditLedger::expireDue` (verrou sur l'agence puis relecture des lots), `impersonation:close-expired` (`stop` relit sous verrou), `search-alerts:purge-unconfirmed` (un seul `delete` conditionnel), `account:execute-deletions` pour l'exécution (une annulation est refusée dès l'échéance passée, `AccountDeletionService.php:166`). Mesures : un test temporaire `tests/Feature/TmpExplorateur/TmpSonde229Test.php` (retiré), `XDEBUG_MODE=off php artisan test <fichier>`, PostgreSQL de test, charge 2,14 / 2,30 / 2,75 puis 2,93 / 2,51 / 2,80 sur 8 cœurs. Chaque cas joue le geste concurrent dans un écouteur `retrieved` du modèle, une seule fois : la tâche a déjà lu ses lignes, le geste passe et commite (par le service réel quand il existe, sinon par la mise à jour qu'il écrit), puis la tâche continue sur sa copie. Aucune course entre deux processus n'a été jouée ; la largeur réelle de la fenêtre (durée de la boucle, envois synchrones) n'est pas mesurée.*

## Angle 230 — Règles de date relatives au jour de l'API face aux bornes des champs du front

*Exploré le 2026-10-24 sur `pre-dev` fc8c717f8, par l'explorateur, sans sous-agent. Relevé de départ : `grep` sous `takussan-api/app/Http/Requests` des règles `after`, `after_or_equal`, `before_or_equal` contre `today`, `now`, `+N days` ou une date calculée (`now()->addDays(…)`, `now()->addMonths(24)`, `now()->addDay()`), soit 21 lignes dans 19 requêtes ; pour chacune, lecture du champ du front qui la nourrit. Écartés après lecture : les quatre sites de l'angle 212 (P212.01, P212.03, P212.04, P212.06, faits), `BookingTunnel.tsx:345,353` et `PropertyReservationDialog.tsx:210,221` (`min` au jour UTC, juste face à `after_or_equal:today`), `DocumentShareDialog.tsx:45-49` (instant calculé, jamais passé), `EarlyTerminationDialog` (P212.06), `AdminAgencySubscriptionPanel` (n'envoie pas `trial_ends_at`), `MarkLateFeePaidRequest` (le front n'envoie pas `paid_at`), et les règles sans borne relative au jour (`scheduled_at` de maintenance et de reversement, `due_date`, `available_from`). Mesures : `php artisan tinker` en lecture sur les règles (`Validator::make`, aucune écriture) ; `node` sur deux fonctions recopiées, chaque heure de 2026, sous `TZ=Africa/Dakar`, `UTC`, `Europe/Paris`, `America/New_York`, `Asia/Tokyo`. Charge relevée : `vm.loadavg` 2,29 / 2,94 / 2,77 sur 8 cœurs. Aucun écran rendu, aucun test lancé.*

## Angle 231 — Gestes qui clôturent une ligne et en ouvrent une neuve, face aux champs qu'ils ne reportent pas

*Exploré le 2026-10-24 sur `pre-dev` af738adb4, par l'explorateur. Relu par l'explorateur lui-même :
`LeaseRenewalService::renew` et `handOver`, `LeaseSignatureService::freezeRenewal`, le gabarit
`pdf/leases/contract.blade.php`, `DocumentVersionService`, `DocumentVersionController`,
`DocumentController::store` et `verify`, `DocumentShareLinkController`,
`PublicPropertyDocumentController`, `DocumentResource`, `InvoiceService::cancel` et `creditNoteFor`,
`Invoice::lines` et `designation`, le gabarit `pdf/invoices/default.blade.php`. Un sous-agent en
lecture seule a recensé les autres gestes de la forme. Ses cas retenus ont été relus ici : la nouvelle
version de document, l'avoir, la passation des clients. Ses autres cas sont écartés : le changement de
profil d'un membre est déjà traité par l'angle des profils restaurés (`MemberProfileRestoreTest`) ; la
langue du lien de paiement régénéré n'est pas perdue, puisque le contrôleur n'en passe jamais ; la
duplication de bien est annoncée partielle par son docblock ; l'échéance KYC est exigée pour la seule
pièce qui en porte une. La passation des clients (`AgentHandoverService.php:322-333`) perd `notes`,
`started_at` et `metadata` de la ligne fusionnée, mais aucune écriture de l'API ne remplit ces trois
colonnes : elle n'est pas retenue. `AgencySubscriptionService::assign` relève de P214.01, et
`renewPeriods` reconduit sur place. Mesures par trois tests PHPUnit temporaires, retirés depuis.
Charge `{ 6.32 5.77 4.72 }` puis `{ 3.88 5.23 4.68 }` sur 8 cœurs. Base de test de la suite, pas la
base de développement. Les écrans n'ont pas été joués.*

## Angle 232 — Lecteurs hors policy et hors liste qui tiennent `landlord_id` ou `user_id` pour le bailleur

*Exploré le 2026-10-24 sur `pre-dev` 0277a8163, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `BailleurDuBien`, `DashboardOwnerService::summary`, `DashboardOwnerController`, `DashboardRoleResolver`, `OwnerMeMetrics`, `PortfolioScope`, `ExportDataService::scopeToActor`, `ExportController::show`, `DataExportBuilder::payloads`, `OwnerStatementService`, `OwnerStatementRequest`, `OwnerStatementPolicy`, `PayoutCalculator::leasePayments` et `lateFees`, `PayoutApprovalRule`, `PayoutPreparationService::prepare`, `PayoutService` (l. 90-99), `PayoutController::index`, `ConversationAccess` (`contextAllows`, `inactiveOnlyAgencyIds`, `constrainContext`), `ConversationContextController` (`leases`, `visiblePropertiesOnly`), `AccountDeletionService` (`collectOpenObligations`, `agenciesOwingPayout`), `RequestAccountDeletionRequest` (l. 172-180), `HasProfiles::hasProfile`, et TCK-997 (décisions du porteur du 2026-10-19). Écartés après lecture : le relevé de gérance (`OwnerStatementPolicy::isLandlordAt` exige un profil propriétaire dans l'agence, et `PayoutCalculator` borne par `leases.agency_id` : la règle de `BailleurDuBien`), `PayoutApprovalRule` (cumul par bénéficiaire, pas un lecteur), `PayoutController::index` (`landlord_id` y désigne le bénéficiaire du reversement, pas le bailleur d'un bien). Les lignes citées par l'intitulé pour `OwnerStatementService` (110, 131) ont bougé. Mesures par un test temporaire `tests/Feature/TmpExplorateur/SondeAngle232Test.php` (base de test PostgreSQL, charge 2,98 / 3,74 / 4,46 puis 4,66 / 4,07 / 4,54 sur 8 cœurs), retiré avant la fin, sur le jeu de `BuildsBookingStakeholders` : bien de l'agence passé au `user_id` de l'agent (`forceFill`, ce que fait `PropertyController::store`), bail `active` à 150 000 au `landlord_id` de l'agent (ce que recopie `LeaseService::create`), un fil de groupe à `lease_id` et un à `property_id` dont l'agent et un admin sont participants. Trois cas : agent actif (témoin), **suspendu** par `TeamMemberSuspensionService::suspend`, **retiré** par `AgencyMemberRemovalService::remove(…, leaveUnassigned: true)` ; `staffAgencyId()` et `agency_id` → null, `can('view')` du bail et du bien → faux dans les deux derniers. Un quatrième cas pour deux agences : l'agent tient en plus un profil propriétaire dans une agence B, puis est suspendu dans A. Rien n'a été lu en base de développement.*

## Angle 233 — Colonnes d'auteur du personnel restées hors de la règle d'auteur d'ADR-0031

*Exploré le 2026-10-24 sur `pre-dev` 86282b9ed, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : ADR-0031, amendement du 2026-10-24, partie B ; `BasePolicy::landlordWrites` et `auteurEncoreMembre` ; les branches `=== $user->id` de toutes les policies (`grep -nE … app/Policies/*.php`), dont `GuarantorPolicy`, `MaintenanceRequestPolicy`, `PropertyVisitPolicy`, `RoleDelegationPolicy` (absences), `CommissionEntryPolicy`, `MediaPolicy`, `AgencyUpgradeRequestPolicy`, `CustomerPolicy`, `TaskPolicy` ; les clauses `where('<colonne d'auteur>', $user->id)` sous `app/Http/Controllers/Api`, `app/Services` et `app/Models` ; `PaymentController::history`, `InvitationController::visibleScope`, `MaintenanceRequestController::store` et `confirmResolution`, `MaintenanceRequest::scopeVisibleTo`, `AgencyUpgradeRequestController::destroy`, `TeamMemberSuspensionService` et `AgencyMemberRemovalService` (gardes de l'administrateur principal) ; le ticket TCK-2194. Mesure : un test temporaire `tests/Feature/TmpExplorateur/Sonde233Test.php` (base de test PostgreSQL, charge `{ 9.33 3.73 2.62 }` puis `{ 7.55 3.76 2.66 }` sur 8 cœurs, 12 cas verts), retiré avant la fin ; « suspendu » y est le profil d'agent (ou d'admin) passé à `suspended`, « retiré » le profil supprimé, comme `AuteurEncoreMembreTest`, et non les services eux-mêmes. Écarté après lecture : les garants (`GuarantorPolicy::view`, `GuarantorController.php:25`, déjà au reste de P217.05), les visites (`update` admet `agent_id`, mais chaque geste passe aussi par `agitPourLeBien`, personnel actif), les absences (`revokeAbsence` exige d'abord `viewAbsences`, personnel), `CommissionEntryPolicy::view` (sans lecteur, écrit par TCK-2237), les tâches et l'agenda (`parentAgencyIn($memberAgencyIds)`), les fiches client (`isAuthorStillMember`, `scopeVisibleTo`), `primary_admin_id` (l'administrateur principal ne se suspend ni ne se retire : `TeamMemberSuspensionService.php:59`, `AgencyMemberRemovalService.php:59`), les avis (`author_id`, l'auteur n'est pas du personnel), les exports de la console (`ReportExportDownloadController`, compte de plateforme), `DocumentPolicy` (P218.06).*

## Angle 234 — Ce que l'invitation porte face à l'acceptation par un compte existant

*Exploré le 2026-10-24 sur `pre-dev` e10646f47, par l'explorateur. Tout relu par l'explorateur lui-même, sans sous-agent : `InvitationService` (`accept`, `acceptForAuthenticatedUser`, `acceptAsNewUser`, `acceptForUser`, `finalizeAccept`, `ensureServiceProviderCollaboration`, `liveSlotOccupant`), les trois services par rôle, `HasAgencyRole`, `HasProfiles`, `Me\ServiceProviderAgenciesController`, `OwnerStatementService`, `pdf/leases/contract.blade.php`, et côté front `InviteAgentDialog`, `InviteMemberDialog`, `OwnersList`, `InviteServiceProviderSheet`, `DeleteRoleDialog`. Mesuré par deux tests temporaires (`tests/Feature/Tmp/TmpMesureAngle234Test.php` et `TmpMesureAngle234bTest.php`, retirés), `XDEBUG_MODE=off php artisan test <fichier>`, PostgreSQL de test, charge 2,3 à 3,3 sur 8 cœurs. Les parcours par numéro (P234.02, P234.03) passent par le drapeau `auth.phone_login.enabled` (`PHONE_LOGIN_ENABLED`, éteint par défaut, `config/auth.php:155-157`), allumé dans les tests ; sa valeur dans les environnements déployés n'a pas été relevée. Les noms d'un compte existant qui accepte sont déjà sous P220.07, le repli du front sous P220.06, le type de bailleur sur le profil sous P117.04 : non repris. Aucun parcours n'a été joué dans un navigateur.*

## Angle 235 — Replis `??` de l'API sur des colonnes texte non nulles que des écrivains remplissent de `''`

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, en session (groupe A). Relu par l'explorateur lui-même : les replis `??` et `?:` sur `first_name`, `last_name`, `full_name`, `username`, `title` et `name` sous `app/Services`, `app/Http/Resources`, `app/Http/Controllers`, `app/Notifications`, `app/Listeners`, `app/Jobs` et `resources/views/pdf` (relevés par `grep`) ; les écrivains de `''` (`PhoneLoginService.php:172-173`, `AccountDeletionService.php:309-310`, les services d'invitation, `CustomerService` depuis TCK-2281) ; la nullabilité des colonnes dans les migrations. Deux tests temporaires, retirés (charge 1,44 / 1,60 / 2,10 puis 1,66 / 1,71 / 2,01 sur 8 cœurs). Le repli `?? 'Client'` / `?? '#id'` de `CustomerService::rattacherOuCreer`, qui a fait naître l'angle, est retiré par TCK-2281 (P220.03) : ce n'est pas un constat. Les replis sur `title` et `name` de `properties`, `agencies` et `maintenance_requests` ne jouent que sur une relation absente (`?->`), et leurs écrivains exigent la valeur (`required`, et `ConvertEmptyStringsToNull`) : écartés, sauf une ligne des petites améliorations.*

## Angle 236 — Réponses d'erreur sans corps JSON lues par `apiRequest`, `jsonOrThrow` et les relais, puis rendues comme une erreur générique ou de réseau

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, en session (groupe A). Relu par l'explorateur lui-même : dans `lib/api.ts`, `apiRequest`, `apiFetch`, `ApiError.codeErreur` et `messageErreurApi` ; `useMessageErreurApi` ; `lib/relais-api.ts` ; le relais `api/me/profiles/[id]/kyc/upload` ; `jsonOrThrow` de `lib/queries/kyc.ts` ; `docker/Caddyfile` ; `docker/php.ini` ; `config/cors.php` ; `next.config.ts` ; `lib/borne-du-corps.ts` ; les envois de photos (`maintenance.ts`, `inventory.ts`, `MaintenanceForm`, `MaintenanceGallery`, `InventoryDetail`, `MediaDropzone`). Rien n'a été envoyé à l'image de l'API ni au navigateur. L'absence d'en-tête CORS sur le 413 de Caddy est déduite de l'ordre des directives (`respond` avant `php_server`), non mesurée. L'arbre de lecture n'a pas de `node_modules` côté front : aucun test Vitest lancé. Le devis et la caution jugent déjà la somme sous la borne du corps (`borne-du-corps.ts`, TCK-2330, P222.05 et P222.04) : écartés.*

## Angle 237 — Gestes en deux requêtes dont le second échec est avalé

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, en session (groupe A). Un sous-agent en lecture seule a relevé, sous `takussan-web/src/components`, `src/app` et `src/hooks` hors tests, les `catch {}`, `.catch(() => …)`, `Promise.allSettled` et les gestionnaires qui enchaînent plusieurs `await`. L'explorateur a relu lui-même chaque site retenu ci-dessous. Le cas d'origine, `MaintenanceForm.tsx:89-92`, est corrigé par TCK-2146 (toast persistant, lu l. 91-101) : ce n'est pas un constat. Écartés après lecture :*
- *les gestes qui lisent chaque `ok` et le disent : `PropertyWizard` (`echecs`), `PropertyForm` (`tagsWarning`), `AgencyRoleEditor`, `ServiceProviderOnboardingWizard`, `LeaseSchedule` ;*
- *les `.catch(() => undefined)` qui coupent seulement un rejet déjà rendu par l'état de la mutation (`MaintenanceGallery`, `QuoteSubmitForm`, `MaintenanceAssignmentBlock`, `DocumentVersionsList`, `CreateRoleDialog`) ;*
- *la sortie d'impersonation (`useImpersonation`, intention écrite) et la vérification de retour de `PayLinkReception` (le webhook fait foi, intention écrite).*

## Angle 238 — Lignes nées au passage d'un statut, face aux transitions de retour du parent

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, sans sous-agent. Relu par
l'explorateur lui-même : tous les `wasChanged`, `getOriginal('status')`, `insertOrIgnore`,
`firstOrCreate` et `create()` de `app/Observers` et `app/Listeners` (`MaintenanceRequestObserver`,
`InventoryOnboardingObserver`, `LeasePaymentOnboardingObserver`, `PaymentPlatformFeeObserver`,
`ReviewObserver`, `PropertyObserver`, `AgencyObserver`, `AgencyBoostObserver`,
`PlatformProfileObserver`, `PrivacyRegistryObserver`, `PropertyVisitObserver`,
`GenerateCommissionEntries`, `CreateTenantOnboardingChecklist`, `SendTenantWelcomeNotification`,
`OpenBookingRefundTask`, `SyncMaintenanceConversation`, `FlipAgencyKindOnUpgradeApproved`), puis
la machine d'état de chaque parent (`LeaseStatus` et `EarlyTerminationService::cancel`,
`InventoryStatus` et `InventoryService::dispute`, `PaymentStatus`). Écartés : la facture de
prestataire, fermée par TCK-2270 (P224.01 à P224.03, `ReopenedRequestBills`) ; les lignes de
commission, car aucun chemin ne ramène un bail actif en brouillon (`UpdateLeaseRequest` sans
`status`), et le retour `terminating → active` n'en crée ni n'en retire ; la commission figée au
paiement, qui est voulue (`PaymentPlatformFeeObserver.php:26-31`) ; la tâche de remboursement d'une
réservation, refermée par `closeIfSettled`. Une mesure par un test temporaire
(`tests/Feature/TmpExplorateurB/SondeGroupeBTest.php`, retiré), base de test PostgreSQL, file
`sync`, charge 1,69 / 1,71 / 2,01 sur 8 cœurs.*

## Angle 239 — Avis envoyés hors de `NotificationService::send`, vers un compte bloqué

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, sans sous-agent. Relu par
l'explorateur lui-même : chacun des 46 appels `Notification::send(`, `->notify(` et
`->notifyNow(` de `app/` (`grep -rn`), avec la provenance de son destinataire ; le filtre de
`NotificationService::send` (l. 89-94), `NotificationCode::reachesUnreachableAccount()`,
`RienPourUnCompteEfface`, `PrimaryPropertyContact::joignable()`, `AdminsDeLAgence`,
`BookingStakeholders`, `UserLifecycleController::block`, et le ticket TCK-1350 (P88.04). Écartés,
car ils jugent déjà le compte : `SendTaskDueReminders`, `SendSavedSearchAlerts`,
`SendFavoriteChangeAlerts`, `EscalateUrgentMaintenanceJob`, `CreditExpiryNotifier`,
`notifyAgencyAdminsOfProposal` (par `AdminsDeLAgence`), et les avis de compte ou de session
(mot de passe, inscription, effacement, code de signature à l'utilisateur de la session,
activation d'un administrateur neuf). Trois sites mesurés par un test temporaire (le même que
l'angle 238, retiré), les envois relevés par un écouteur de `NotificationSent` sur les vrais
canaux (`MAIL_MAILER=array`, file `sync`), charge 1,69 / 1,71 / 2,01 sur 8 cœurs.*

## Angle 240 — Gestes qui rattachent une fiche à une ligne d'agence par `can('view')` de l'appelant

Aucun constat : relu sur `pre-dev` e243019a1, par l'explorateur, sans sous-agent. Les trois sites de P226.01 sont fermés par TCK-2285 (`ContactDeLAgenceDuBien` dans `LeaseService::create`, `BookingService::create` et `LeaseController::attachGuarantor`). Les autres sites ne rattachent rien d'une autre agence :
- `TaskPolicy::attachTo` et `TaskController::store`/`authorizeAssignee` : la tâche n'a pas d'agence propre, elle prend celle de son parent, et l'assigné est jugé contre cette agence ;
- `DocumentPolicy::attachTo`/`reaches` : un seul porteur, jugé par son agence ;
- `AddParticipantsRequest`, `GuardsConversationScope` (contexte, paire bail/bien, intervention/bien, lecteurs du bail) : rien ne rattache ;
- `InvoiceService::create`/`resolveInvoiceableTarget` : `staffAgencyId()` = l'agence du client, cible de la même agence, destinataire = client ou locataire ;
- `MaintenanceRequestController::store` : bail du même bien (TCK-2204), `AssignableProvider` jugé par le bien ;
- `ReconciliationManager::confirmMatch` : `reconciliation.cross_agency` ;
- `SetPrimaryContactCustomerRequest`, `AssignContactLeadRequest`, `UpdateLeaseRequest` (`agent_id`) : `PersonnelDeLAgence` de l'agence de la ligne ;
- `ContactLeadService::convert` : la fiche naît dans l'agence de la demande ;
- `StorePropertyRequest`/`UpdatePropertyRequest` (`parent_id`) : même agence, et `update` sur le parent.

Le seul passage restant est `CustomerService::findOrCreateFromUser`, dans la réservation pour soi et dans les demandes et offres du tunnel public (`PublicPropertyController.php:974,1015`). Il prend `->first()` sur `user_id` seul, ou crée la fiche dans l'agence active du compte. Une réservation du bien de B y porte donc la fiche de A. C'est P15.01, validé le 2026-10-25 (« `first()` borné à cette agence ») : pas de nouvelle entrée.

## Angle 241 — Termes du mandat d'agence écrits hors de `LeaseService::COMMISSION_TERMS`

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, sans sous-agent.*

*Relu par l'explorateur :*
- *`LeaseService::COMMISSION_TERMS` et `maySetCommissionTerms` : `commission_rate` y est depuis TCK-2286, ce que P227.01 a fermé, sans nouveau constat ;*
- *`StorePropertyCollaboratorRequest`, `UpdatePropertyCollaboratorRequest`, `PropertyCollaboratorController`, `CollaboratorEligibleForProperty`, `PropertyPolicy::update`, `SystemRoleCapabilities`, `CommissionLedgerService::generateFor` ;*
- *les écrivains de `agent_profiles.commission_rate` et `agencies.commission_rate` (`AgencyUpdateRequest`, jugé par `configure`).*

*Mesuré par un test temporaire `tests/Feature/TmpExplorateurC/SondeC241Test.php` (retiré), lancé par `XDEBUG_MODE=off php artisan test <fichier>`. Base de test PostgreSQL, charge 1,44 / 1,65 / 2,16 sur 8 cœurs.*

## Angle 242 — `POST /api/agencies/{id}/members` face au parcours d'invitation

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, sans sous-agent.*

*Relu par l'explorateur :*
- *`AgencyController::addAgent`, `AddAgentAgencyRequest` (avec la garde TCK-2205 de P227.03, fermée) et `ProfileMaterializer::materializeOrRestore` ;*
- *`AgencyMemberRemovalService::remove`, `AgentInvitationService::invite` et `docs/features.md:501-510` ;*
- *côté front, `InviteMemberDialog.tsx` (« Ajouter un compte existant », par e-mail).*

*Mesuré par un test temporaire `tests/Feature/TmpExplorateurC/SondeC242Test.php` (retiré), lancé par `XDEBUG_MODE=off php artisan test <fichier>`. `Notification::fake()`, base de test PostgreSQL, charge 1,80 / 1,73 / 2,08 sur 8 cœurs.*

## Angle 243 — Écritures optimistes du front posées avant la réponse, sans retour arrière ni relecture sur l'échec

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, en session (groupe A). Un sous-agent en lecture seule a relevé les `onMutate`, les écritures du store local et les `useState` posés avant un appel, sous `takussan-web/src` hors tests. L'explorateur a relu lui-même chaque site retenu, plus les trois `onMutate` du dépôt (`grep onMutate` → `NotificationPreferencesMatrix.tsx:131`, `useCustomerStageMutation.ts:59`, `useProfiles.ts:75`) : tous trois remettent l'instantané dans l'`onError` du crochet, et deux affichent l'erreur. Écartés :*
- *`FavoriteButton` et `useFavorite`, qui remettent le store dans le `catch` d'un `mutateAsync` (lu, `useFavorite.ts:47-56`) ;*
- *les accueils « déjà vus » (`useAccueilsVus` et les quatre crochets qui l'appellent) : l'écriture locale avant la réponse y est voulue et écrite (relevé du sous-agent, commentaire de `useWelcomeOnce.ts:42-43`).*

*`stores/` n'existe pas, et le seul store local est `lib/favoritesStore.ts` (lu). Le comportement de TanStack Query invoqué ci-dessous n'est pas mesuré : pas de `node_modules` dans l'arbre de lecture.*

## Angle 244 — Champs de saisie remis à zéro avant la réponse, face aux bornes de l'API que le champ ne porte pas

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, en session (groupe A). Un sous-agent en lecture seule a relevé, sous `takussan-web/src/components` et `src/app` hors tests, les remises à zéro (`set*('')`, `reset(`, `form.reset`, fermeture de dialogue) placées dans le même gestionnaire qu'un envoi non attendu. Il a aussi relu à la main chaque fichier qui porte un `Textarea`. L'explorateur a relu lui-même les sites retenus et l'API qu'ils appellent, et refait le relevé `grep -A2 "\.mutate("` suivi d'une remise à zéro (→ `CustomerStageControl.tsx:75` et `NotificationBell.tsx:228`, qui n'a pas de champ). Le cas d'origine, `NotesTab`, est corrigé par TCK-2212 (vidage passé en rappel de `onSuccess`, `maxLength={5000}`, lu `CustomerDetailSheet.tsx:139`, `205`, `217`) : ce n'est pas un constat. Écartés, parce qu'ils vident après un `await` réussi ou après un `ok` vérifié : `ChatView`, `MaintenanceResolutionResponse`, `QuoteSubmitForm`, `CustomerNotesTimeline`, `BookingDetail` (`ReasonForm`) et les dialogues d'invitation.*

## Angle 245 — Colonnes JSON recomposées depuis le modèle chargé puis réécrites en entier

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, sans sous-agent. Relu par
l'explorateur lui-même : chaque écriture de `metadata`, `settings`, `reminders_sent` et
`expiry_reminders` relevée par `grep -rnE` sous `app/Jobs`, `app/Console`, `app/Services`,
`app/Observers`, `app/Listeners` et `app/Http/Controllers`, puis, pour chacune, les autres
écrivains de la même colonne et la présence d'un verrou. Écartés, car relus sous verrou des deux
côtés : `SendTaskDueReminders`, `SendPropertyVisitReminders`, `SendLeasePaymentReminders`,
`EscalateUrgentMaintenanceJob` (depuis TCK-2225, P229.03), `ReviewReportService`,
`ReviewModerationService`, `LateFeeSettlement`, `PlatformPayoutRefundSignal`, `PayoutService`
(`approve`, `markProcessed`), `PaymentGatewayService::initiate`. Écartés, faute d'un second
écrivain : `KycExpiryService::remind` (seul `verify`, qui exige `submitted`, écrit la même clé),
`RemindTenantOnboarding` (`reminders_sent` n'a pas d'autre écrivain). Mesures par le test
temporaire de l'angle 238 (retiré) : l'écrivain concurrent est joué une fois dans un écouteur
`retrieved` du modèle, après la lecture et avant l'écriture, comme à l'angle 229. Aucune course
entre deux processus n'a été jouée. Charge 1,69 / 1,71 / 2,01 sur 8 cœurs.*

## Angle 246 — Montants calculés hors de la transaction, écrits après une relecture qui ne rejuge que le statut

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, sans sous-agent. L'exemple de
l'intitulé, `LateFeeCalculator::apply`, est P229.05 (validé, TCK-2310, PR #1530 non fusionnée sur
cet arbre) : il n'est pas repris. Relu par l'explorateur lui-même : les `DB::transaction(… use (…
$amount …))` de `app/` (`grep -rnE`), et pour chacun l'endroit où le montant est calculé, puis
`BoostLifecycle` (`cancel`, `closeWithRefund`, `refundableCredits`, `claimTransition`),
`BoostPurchaseService::featured`, `CreditLedger::refundPlan`, `DepositRefundService::refund`,
`BookingPaymentService::refund`, `LateFeeSettlement`, `PayoutService` (`create`, `createLocked`,
`createForBill`, `approve`, `markProcessed`), `PlatformPayoutService`, `EarlyTerminationService`,
`RentReviewService`, `PaymentGatewayService::initiate`, `CommissionLedgerService`. Sains, et
écartés : chacun calcule son montant sur la ligne verrouillée. Une mesure par le test temporaire
de l'angle 238 (retiré), charge 1,69 / 1,71 / 2,01 sur 8 cœurs.*

## Angle 247 — Archive RGPD `DataExportBuilder::payloads` : clauses par colonne d'auteur ou d'encaisseur

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, sans sous-agent.*

*Relu par l'explorateur :*
- *`DataExportBuilder::payloads` en entier, et `ConversationAccess::participatingQuery` ;*
- *les `$fillable` de `Booking`, `LeasePayment` et `Document`, sans `$hidden` ;*
- *ADR-0070 § 7, et les précédents TCK-1017 (journal : « une ligne dont le titulaire n'est que le causeur décrit un tiers ») et TCK-2275 (P232.02, `leases.json` borné par `BailleurDuBien`).*

*Mesuré par un test temporaire `tests/Feature/TmpExplorateurC/SondeC247Test.php` (retiré), qui appelle `payloads()` directement. Base de test PostgreSQL, charge 2,11 / 1,79 / 2,05 sur 8 cœurs.*

*`messages.json` n'est pas écrit en constat. Il prend les messages d'autrui des seuls fils que la garde ouvre encore, par décision de TCK-592 (passe 2, N1, lu l. 92-94). Il reste cité dans la Piste.*

## Angle 248 — Branches « demandeur » d'une intervention face au locataire dont le bail a pris fin

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, sans sous-agent.*

*Relu par l'explorateur :*
- *`MaintenanceRequestPolicy` (`view`, `respondToResolution`, `actorsOf`, `isRequester` réécrit par TCK-2290, `openRequests`) et `MaintenanceRequest::scopeVisibleTo` ;*
- *`MaintenanceRequestController::store` et `::uploadPhotos`, `UploadPhotosMaintenanceRequestRequest` (décision TCK-445) ;*
- *`ConversationAccess` (`allows`, `branchesAllow`, `maintenanceAllows`, `contextAllows`) et `SyncMaintenanceConversation::open` ;*
- *ADR-0031, amendement D2.*

*Mesuré par un test temporaire `tests/Feature/TmpExplorateurC/SondeC248Test.php` (retiré), sur le jeu de `MaintenanceActors`. Base de test PostgreSQL, charge 1,75 / 1,72 / 1,98 sur 8 cœurs.*

*TCK-2290 a fermé P233.03 pour le personnel. Ce qui suit ne touche que le locataire.*

## Angle 249 — Valeurs de choix acceptées et rangées sans effet

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, sans sous-agent. P234.01, d'où naît l'angle, est fermé (TCK-2280 : `AgentInvitationService::ALLOWED_ROLES` = `['agent']`), et n'est pas repris. Relu par l'explorateur lui-même : toutes les constantes `ALLOWED_*` de `app/`, tous les `in:` et `Rule::in([…])` de `app/Http/Requests`, puis un à un les lecteurs des valeurs (`grep -rn` dans `takussan-api/app` et `takussan-web/src`). Ont un lecteur, et ne sont pas repris : `search_intent`, `entry_intent`, `preferred_language`, `notification_frequency` (`SendSavedSearchAlerts`), `frequency` des alertes publiques, `channels` des règles d'alerte (Slack, Discord), `mode` et `severity` de la maintenance, `collection` des photos d'intervention, `decision` de modération, `role` de `POST /members`, `payment_frequency` des baux, `currency` de l'agence. Les clés de `metadata` des profils sont sous l'angle 117 et ne sont pas reprises. Mesuré par un test temporaire (`tests/Feature/TmpExplorateurD/TmpMesureGroupeDTest.php`, retiré), `XDEBUG_MODE=off php artisan test <fichier>`, PostgreSQL de test, charge `{ 1.51 1.68 1.98 }` sur 8 cœurs. Aucun parcours joué dans un navigateur.*

## Angle 250 — `HasOne` et `->first()` sans ordre là où plusieurs lignes par parent sont possibles

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, sans sous-agent. P234.02, d'où naît l'angle, est fermé (TCK-2280 : réutilisation du profil par e-mail ou numéro vérifié, et refus 409 `invitation.service_provider_profile_exists` à l'acceptation). Seul le reste est repris. Relu par l'explorateur lui-même : tous les `hasOne` de `app/Models` et leurs contraintes en migration, tous les `->first()` de `app/Models/Concerns` et `app/Http/Controllers` hors clé, ordre ou verrou, et ceux de `app/Services` filtrés par `user_id`, `tenant_id`, `customer_id`, `lease_id`, `agency_id` ou `email`. Écartés après lecture : les `->first()` bornés par clé ou par une unicité (fiches d'accueil, favoris, abonnement courant, intégrations depuis `2026_10_14_120100` en `NULLS NOT DISTINCT`), `PublicAgentController` et `PublicAgencyController` (profil d'agent pris dans l'agence affichée). `CustomerService::findOrCreateFromUser` (`->first()` sur `user_id` seul) est déjà sous P15.01, validé, et n'est pas repris. Mesuré par le même test temporaire (retiré), même charge.*

## Angle 251 — Gardes d'existence et dédoublonnages sur l'e-mail seul, face aux comptes créés par numéro

*Exploré le 2026-10-25 sur `pre-dev` e243019a1, par l'explorateur, sans sous-agent. Les gardes des invitations (P234.02, P234.03) sont fermées par TCK-2280 et n'ont pas été reprises. Relu par l'explorateur lui-même : `grep -rn` de `where('email'`, `ForEmail(`, `assertNoActive`, `firstOrCreate`, `CaseInsensitive::…('email')` et des comparaisons sur `->email` sous `app/`, hors `Services/Invitation`. Lus de bout en bout : `AgencyController::addAgent`, `AgencyProvisioningService`, `OAuthProvisioningService`, `SuperAdminCooptationService`, `PasswordResetController`, `AuthController::login` et `LoginRequest`, `CustomerDuplicateDetector`, `CustomerService::ficheARattacher`, `ContactLeadService::convert`, `RecordPublicSearchAlert`, `SavedSearchController::claim` et `PhoneVerificationService`. Les fiches client, les demandes de contact, les alertes et leur rattachement cherchent sur le téléphone ET sur l'e-mail (détecteur, ou contact vérifié). La vérification d'un numéro refuse en 409 `phone.taken` un numéro déjà vérifié ailleurs. Rien de tout cela n'est repris. Les garants n'ont aucune détection de doublon, ni par e-mail ni par numéro : ce n'est pas l'objet de l'angle (voir « Hors angle »). L'angle 242, à faire, porte sur le même `POST /members` (accord du compte, quota, avis) : le constat ci-dessous ne touche que la recherche du compte. Mesuré par le même test temporaire (retiré), même charge.*

## Angle 252 — Fil de messagerie et temps réel, face à un participant retiré, suspendu ou reconnecté

*Exploré le 2026-12-23 sur `pre-dev` ee9f845e2, par l'explorateur, sans sous-agent. Lus par l'explorateur : `app/Support/TempsReel`, `routes/channels.php`, `ConversationAccess`, `NonLus`, `FileDuFil`, `EquipeDuFil`, `FaitsDesMessages`, `ConversationWriter`, `GroupConversationService`, `ConversationPolicy`, `NotifyNewMessageJob`, les contrôleurs de conversation, de participants, de pilotage et d'engagements, `CommitmentPolicy`, `SignalDesEngagements`, et côté front `src/lib/temps-reel`, `conversations.ts`, `useFilEnDirect` et les parties de `ChatView` qui relisent et envoient. Mesuré par trois tests temporaires, retirés : un d'API (`MaintenanceActors`, groupe rattaché au bail), un sur les hooks du front, un sur `ChatView` avec le faux Echo du dépôt ; charge 2,27 à 3,53 sur 8 cœurs. Rien trouvé à redire à l'autorisation des canaux (registre fermé, `ConversationAccess::allows`, refus sous impersonation), au signal sans donnée, ni aux droits sur les engagements (chaque geste passe par `allowsWriting`, la liste par `participatingQuery`). L'abonnement gardé après une perte de droit et l'engagement `open` d'un porteur parti sont des choix écrits (ADR-0129 § 1, ADR-0130) : non repris. Limites : aucun essai contre un vrai Reverb, aucune mesure de deux requêtes simultanées. Le pont WhatsApp et SMS (angle 253) et le copilote (angle 261) ne sont pas couverts.*

### Envoyer un message fait sauter celui que l'autre vient d'écrire : la relecture repart après le mien, et le fil est quand même marqué lu
- Réf : P252.01
- Statut : fait · TCK-3104
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/messages/ChatView.tsx:196-204`, `takussan-web/src/lib/queries/conversations.ts:236-311,356-380,733-763`
- Constat :
  - L'ancre de la relecture (`after_id`) est le plus grand identifiant du cache (lu, `ChatView.tsx:196-201`). Un envoi réussi fusionne aussitôt mon message dans ce cache (lu, `useSendMessage`, `useSendVoiceNote` et `useSendAttachment`, par `mergeNewMessages`). Si un message 101 est arrivé au serveur depuis le dernier relevé, mon message 102 porte l'ancre à 102, et 101 n'est plus jamais demandé par `after_id`.
  - mesuré (test temporaire sur les hooks) : cache à 100, 101 écrit au serveur, envoi de 102 → requêtes `after_id=100`, `POST`, puis `after_id=102` trois fois ; affichés après 7,5 s : 100 et 102. Deux `PUT …/read` sont partis, dont un après l'envoi.
  - mesuré (test temporaire sur `ChatView`, sans temps réel) : 101 absent 8 s après l'envoi, présent à 17 s. C'est la relecture de la coche « Lu » qui le rattrape (15 s, ou 60 s sous un canal tenu : lu, `ChatView.tsx:213-227`).
  - Ce rattrapage n'existe que si mon message attend une coche. mesuré : avec `read_by_recipient` à `null`, 101 est toujours absent à 17 s. C'est la valeur que l'API rend pour une note d'équipe dans une directe dont l'autre ne lit pas les notes (lu, `FaitsDesMessages::luParLeDestinataire`). Il faut alors un retour de focus, un rechargement, ou un `event` ou une carte neufs.
  - Sous temps réel, la fenêtre se réduit au délai entre le signal `message.created` et la fin de sa relecture (déduit, à vérifier). En mode dégradé, c'est l'intervalle de 3 s.
  - Établi comment : lu, puis mesuré.
- Piste : tenir l'ancre à part du cache. Elle n'avance que par une lecture du serveur (première page ou `after_id`), jamais par la réponse d'un envoi ; `mergeNewMessages` dédoublonne déjà par `id`. Garde : un test où un message d'autrui arrive entre le dernier relevé et l'envoi, qui exige les deux à l'écran dans l'ordre au relevé suivant.
- Mesure (2026-12-23, db8a6f4d6, mesureur) : relu `ChatView.tsx:196-204` (ancre = plus grand identifiant du cache) et `conversations.ts` (`useSendMessage`, `useSendVoiceNote`, `useSendAttachment` fusionnent la réponse dans ce cache), inchangés ; test temporaire sur `ChatView`, vrais hooks de requête et API doublée (retiré, charge 3,08 / 3,93 / 3,49 sur 8 cœurs), sans temps réel, cache à 100, 101 d'autrui écrit au serveur, envoi de 102 → `after_id=100`, `POST`, `after_id=102` ensuite, deux `PUT …/read` ; 101 absent à 8 s, présent à 17 s si la coche est attendue, toujours absent à 17 s avec `read_by_recipient` nul → le constat tient ; la fenêtre sous temps réel reste déduite. Classement : A1, le contrat est écrit (`useNewMessagesPolling` et `useFilEnDirect` : les messages neufs sont fusionnés, « un message apparaît à sa place ») ; seule l'ancre du relevé quitte le cache, celle de « lu » et de la coche ne change pas.
- Mesure (2026-12-23, 3c21af78b, implementeur) : test neuf sur `ChatView`, vraies requêtes et réseau simulé, avant correctif : 101 d'autrui écrit juste avant mon 102 n'est jamais affiché après le relevé suivant, ni dans un fil à un message, ni dans un fil vide (2 rouges) → l'ancre du relevé ignore mes envois jusqu'à ce qu'une lecture les rende (`ancreDuReleve`) ; 100, 101, 102 à l'écran dans l'ordre ; ablations : ancre rendue au plus grand identifiant du cache 2 rouges, ancre d'un fil vide 1. Les notes vocales et les pièces jointes passent par le même `mergeNewMessages`, sans test à elles.

### L'agent suspendu, administrateur d'un groupe de bail, y nomme encore des administrateurs et en retire le bailleur
- Réf : P252.02
- Statut : fait · TCK-3114
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Policies/ConversationPolicy.php:72-96,120-131`, `takussan-api/app/Http/Requests/Api/UpdateConversationParticipantRequest.php:29-32`, `takussan-api/app/Http/Controllers/Api/ConversationParticipantController.php`
- Constat :
  - P191.03 (TCK-2023) a fait passer `addParticipant` par `ConversationAccess::allows`. `promote`, `rename` et la branche « retirer un autre » de `removeParticipant` ne jugent toujours que `isActiveAdmin` : rôle `admin` et `left_at` nul (lu). Un membre suspendu n'est pas retiré du fil (lu, docblock de `ConversationAccess`, P191.01), il garde donc ce rôle.
  - mesuré (test temporaire), agent suspendu par `TeamMemberSuspensionService`, administrateur du groupe rattaché au bail : `GET /api/conversations/{id}` 403 ; `PATCH …/participants/{locataire}` `{role: admin}` → 200, avec le fil dans la réponse (sujet, bien, aperçu) ; `DELETE …/participants/{bailleur}` → 200, `left_at` posé.
  - Le renommage est refusé (mesuré : 403), par `UpdateConversationRequest`, qui juge aussi `isActiveParticipant` (lu). La policy seule l'accepterait.
  - La même garde manquante vaut pour tout fil dont `allows` refuse la lecture (intervention devenue illisible, déduit, à vérifier).
  - Établi comment : lu, puis mesuré.
- Piste : juger `ConversationAccess::allows` dans `isActiveAdmin` même, pour que tout geste d'administrateur en hérite. Test : agent suspendu → promotion, retrait et renommage en 403 ; réactivé → permis.
- Mesure (2026-12-23, db8a6f4d6, mesureur) : relu `ConversationPolicy` (`promote`, `rename` et « retirer un autre » ne jugent que `isActiveAdmin` ; seul `addParticipant` passe par `allows`), inchangé ; test temporaire (retiré, charge 3,08 / 3,93 / 3,49 sur 8 cœurs), agent suspendu par `TeamMemberSuspensionService`, administrateur d'un groupe de bail → `GET` du fil 403, `PATCH …/participants/{locataire}` `{role: admin}` 200 avec le fil dans la réponse, `DELETE …/participants/{bailleur}` 200 et `left_at` posé, renommage 403 par la requête alors que `can('rename')` est vrai → le constat tient ; le cas de l'intervention illisible reste déduit. Classement : A1, la règle est écrite (docblock de `MembreSuspenduFilsDeContexteTest` : le suspendu n'a plus « ni geste d'administrateur » ; décisions du porteur sur P191.01 et P191.03) ; pas V2, aucun appelant à qui `allows` ouvre le fil ne perd un geste.
- Mesure (2026-12-23, 3c21af78b, implementeur) : `MembreSuspenduFilsDeContexteTest`, cas neuf (agent suspendu, administrateur d'un groupe de bail), rouge avant correctif (`can('promote')` vrai) → `ConversationPolicy::isActiveAdmin` juge `ConversationAccess::allows` : promotion, retrait d'un autre et renommage en 403 sans écriture, permis une fois réactivé. Ablation : garde retirée → 2 rouges (ce cas et celui de P191.03).

### Retirer un membre de l'agence laisse sans administrateur les groupes qu'il administrait seul, et rien ne le dit dans le fil
- Réf : P252.03
- Statut : fait · TCK-3100
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Agency/AgencyMemberRemovalService.php:125-158`, `takussan-api/app/Services/Messaging/GroupConversationService.php:293-306`
- Constat :
  - Un groupe ne doit jamais rester sans administrateur : `GroupConversationService` refuse le départ et la rétrogradation du dernier (lu, l. 293-306 et 340-352), et `docs/features.md` (« Infos d'un groupe ») le dit : « Quitter » est refusé à la dernière personne qui administre.
  - Le retrait d'un membre pose `left_at` directement sur sa participation, sans passer par ce service (lu, l. 142 et 157). Il ne transmet pas le rôle et n'écrit pas l'avis « X a quitté le groupe ».
  - mesuré (test temporaire) : agent seul administrateur d'un groupe de bail à quatre, retiré de l'agence → restent locataire, bailleur et collègue de l'agence, tous `member`. Le collègue reçoit 403 en renommant le groupe et 403 en y ajoutant un agent de l'agence. Plus personne ne peut rien administrer, hors super-admin.
  - mesuré, signaux émis : `participants.updated` et `boite.updated` seulement. Le témoin, un retrait par `GroupConversationService`, émet aussi le `message.created` de l'avis.
  - Le créateur d'un groupe en est le seul administrateur tant qu'il ne nomme personne (lu, `GroupConversationService::create`) : c'est le cas ordinaire.
  - Établi comment : lu, puis mesuré.
- Piste : au retrait, transmettre le rôle à un membre actif de l'agence présent dans le groupe, à défaut à un participant désigné par une règle à écrire, et écrire l'avis de départ. Dire aussi ce que devient un groupe dont le seul administrateur est suspendu. Test : retrait du seul administrateur → le groupe garde un administrateur actif et porte l'avis.
- Mesure (2026-12-23, db8a6f4d6, mesureur) : relu `AgencyMemberRemovalService::leaveUnreadableLeaseThreads` (`left_at` posé sur la participation, sans `GroupConversationService`), inchangé ; test temporaire (retiré, charge 3,08 / 3,93 / 3,49 sur 8 cœurs), agent seul administrateur d'un groupe de bail à quatre, retiré de l'agence → trois actifs, tous `member`, aucun message dans le fil, signaux `participants.updated` et `boite.updated` seulement ; le collègue lit le fil (200) et reçoit 403 au renommage, à l'ajout et à la promotion → le constat tient. Classement : V7, aucune spec ne dit qui hérite du rôle, ni ce que devient le groupe dont le seul administrateur est suspendu.
- Mesure (2026-12-23, db8a6f4d6, humain) : validation du porteur (2026-12-23) sur la recommandation de la session ; statut précédent : « retenu · à valider — V7 : à qui passe le rôle d'administrateur, et l'avis de départ ».
- Mesure (2026-12-23, 3c21af78b, implementeur) : `RelaisDAdministrateurDuGroupeTest` (neuf), 5 rouges avant correctif (aucun administrateur, aucun avis) → `RelaisDAdministrateur`, appelé par le retrait et par la suspension : collègue actif, puis bailleur, puis plus ancien participant, et avis de départ ; à la suspension, un collègue seulement. Ablations : héritier → 3 rouges, avis → 2, appel à la suspension → 1, lecture du fil dans l'éligibilité → 1 ; verrou des groupes pris avant `users` retiré → interblocage 40P01 avec un envoi (course temporaire à deux connexions, retirée).

### Marquer un fil lu marque aussi ce qui n'a pas été affiché : le message perd son « non lu » et son auteur voit « Lu »
- Réf : P252.04
- Statut : fait · TCK-3106
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Http/Controllers/Api/ConversationController.php:558-575`, `takussan-web/src/lib/queries/conversations.ts:321-345`
- Constat :
  - `PUT /api/conversations/{id}/read` pose `last_read_at = now()` et ne reçoit pas le dernier message affiché (lu). Le front le connaît : il n'envoie qu'un appel par `newestMessageId` (lu, l. 334), sans le transmettre.
  - mesuré (test temporaire) : le lecteur charge « un » ; un second message arrive ; son `PUT /read` part une seconde après → `unread_count` 0 et `read_count` 1 rendu à l'auteur pour un message jamais affiché.
  - P252.01 élargit la fenêtre : le `PUT` qui suit mon envoi couvre le message sauté.
  - La file de la boîte reste juste : le fil est encore « À vous » (mesuré), car elle ne lit pas `last_read_at`.
  - Établi comment : lu, puis mesuré.
- Piste : recevoir l'identifiant du dernier message affiché et poser `last_read_at` à son `created_at`, sans jamais reculer. Sans identifiant, garder le comportement actuel. Test : un message postérieur à l'identifiant envoyé reste non lu et sans coche.
- Mesure (2026-12-23, db8a6f4d6, mesureur) : relu `ConversationController::markAsRead` (`last_read_at = now()`, aucun identifiant reçu) et `useMarkConversationRead` (n'envoie pas `newestMessageId`), inchangés ; test temporaire (retiré, charge 3,08 / 3,93 / 3,49 sur 8 cœurs), le lecteur charge « un », « deux » arrive, puis son `PUT /read` → `unread_count` 0 pour lui et `read_by_recipient` vrai rendu à l'auteur pour « deux », jamais affiché → le constat tient (mesuré sur une directe). Relevé en plus : `ConversationWriter.php:110-112` pose aussi `last_read_at = now()` à l'envoi, donc répondre marque lu ce qui n'a pas été affiché, et la piste seule ne le couvre pas. Classement : V7, TCK-579 écrit « ouvrir un fil le marque lu » et « répondre marque lu » ; borner la lecture au dernier message affiché change ce sens et le contrat de la route.
- Mesure (2026-12-23, db8a6f4d6, humain) : validation du porteur (2026-12-23) sur la recommandation de la session ; statut précédent : « retenu · à valider — V7 : ce que « Lu » affirme, y compris quand on répond ».
- Mesure (2026-12-23, 3c21af78b, implementeur) : `LuVeutDireAfficheTest` avant correctif, 5 rouges sur 6 : « Deux », jamais affiché, passe lu avec sa coche quand le lecteur marque le fil lu, et quand il répond → `last_seen_message_id` facultatif sur les deux routes, `LectureDuFil::avancer` ne recule jamais ; 58 tests API verts avec six classes voisines ; ablations API 1, 1 et 2 rouges, front 1, 1 et 2. L'identifiant est figé au premier essai d'un envoi : la clé d'idempotence refuse un corps différent. Poser une carte n'envoie pas d'identifiant et garde le comportement d'avant.

### Un membre ajouté à un groupe reçoit tout l'historique en « non lu », et un membre qui revient retrouve son ancien rappel et sa sourdine
- Réf : P252.05
- Statut : fait · TCK-3102
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Messaging/GroupConversationService.php:204-225`, `takussan-api/app/Services/Messaging/SallesDuFil.php:271-291`, `takussan-api/app/Services/Messaging/PropertyConversationResolver.php:166-179`, `takussan-api/app/Services/Messaging/FileDuFil.php`
- Constat :
  - Un arrivant neuf est attaché sans `last_read_at` (lu, l. 221). mesuré : cinq messages avant son arrivée → `unread_count` 5, `unread_total` 5, file « À vous », `gestes` 1.
  - Un membre qui revient reçoit `last_read_at = now()` : « ce qui s'est écrit pendant l'absence n'est pas "non lu" » (lu, l. 214-216, TCK-861). Mais ni `handled_at`, ni `snoozed_until`, ni `is_muted` ne sont remis à zéro. mesuré : rappel à cinq jours et sourdine posés, départ, message, retour → `unread_count` 0, mais file « Rappel » et `is_muted` vrai. Le rappel retiré à la main, la file est « À vous », sur le message écrit pendant l'absence.
  - Les trois chemins de retour divergent (lu) : le groupe et la salle gardent la sourdine, la transmission d'un fil de prospect la lève (« participation neuve »). Aucun ne touche au rappel ni à « Traité », colonnes venues ensuite (TCK-2967).
  - Ce que doit voir un arrivant neuf n'est écrit que pour le fil d'un prospect (ADR-0068, il voit tout) : c'est un choix, d'où 🟠.
  - Établi comment : lu, puis mesuré ; les chemins de la salle et du prospect sont lus seulement.
- Piste : une seule méthode « entrer ou revenir dans un fil », appelée par les trois chemins, qui dit quoi faire de `last_read_at`, `handled_at`, `snoozed_until`, `is_muted` et `archived_at`. Test : un cas neuf et un cas de retour par chemin.
- Mesure (2026-12-23, db8a6f4d6, mesureur) : relu `GroupConversationService::addParticipants`, `SallesDuFil` (l. 279-291) et `PropertyConversationResolver::transmitLocked`, inchangés ; test temporaire (retiré, charge 3,08 / 3,93 / 3,49 sur 8 cœurs), cinq messages puis ajout d'un collègue → `unread_count` 5, mais file « En attente » et `gestes` 0, car l'auteur est de son équipe (« À vous » ne vaut que si le dernier message vient de l'autre côté) ; locataire avec rappel à cinq jours et sourdine, retiré, message, ré-invité → `unread_count` 0, file « Rappel », sourdine gardée ; rappel retiré → « À vous » → le constat tient, sauf que la file de l'arrivant dépend de son côté. Lu en plus : la transmission d'un prospect remet `last_read_at` à nul, le groupe et la salle à l'heure du retour ; salle et prospect non rejoués. Classement : V7, aucune spec ne dit ce que voit un arrivant de groupe, ni si le rappel, « Traité » et la sourdine survivent à un départ.
- Mesure (2026-12-23, db8a6f4d6, humain) : validation du porteur (2026-12-23) sur la recommandation de la session ; statut précédent : « retenu · à valider — V7 : ce que retrouve un arrivant, et un membre qui revient ».
- Mesure (2026-12-23, 3c21af78b, implementeur) : `EntreeDansLeFilTest` avant correctif, 4 rouges sur 6 : 5 non-lus pour l'arrivant de groupe, rappel gardé au retour dans un groupe, une salle et un fil de prospect → `EntreeDansLeFil::entrer` porte la règle pour les trois chemins ; 69 tests verts avec les cinq classes voisines ; ablations : prospect marqué lu 1 rouge, arrivant de groupe non marqué 1, quatre états non levés 3. Le nouveau membre d'une salle garde l'historique non lu, la décision n'en parle pas.

### Le participant retiré garde le fil ouvert à l'écran, messages et champ de saisie compris, sans aucun avis
- Réf : P252.06
- Statut : fait · TCK-3108
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/messages/useFilEnDirect.ts:47-59`, `takussan-web/src/components/messages/ChatView.tsx:173-182,344,763-770`, `takussan-web/src/components/messages/MessagesPage.tsx:198,246`
- Constat :
  - À `participants.updated`, l'écran relit le détail du fil, son contexte et ses correspondants (lu, l. 54-58). L'API les refuse en 403 à qui n'est plus participant (lu, `ConversationAccess::allows`), et React Query garde la dernière réponse. `ChatView` ne lit l'erreur que de la liste des messages, que ce signal ne relit pas (lu, l. 174-182, 768).
  - mesuré (test temporaire sur `ChatView`, faux Echo, toute l'API en 403 après le signal) : 1,5 s plus tard, le message est encore affiché, le champ de saisie aussi, et aucune alerte n'est rendue.
  - Un envoi serait refusé par l'API (lu, `allowsWriting`) : rien ne fuit de neuf. La personne écrit un texte qui ne partira pas, et ne sait pas pourquoi.
  - Établi comment : lu, puis mesuré.
- Piste : sur un 403 du détail, remplacer le fil par un état « Vous n'avez plus accès à cette conversation », vider ses requêtes du cache et retirer la saisie. Le texte est à valider. Test : signal puis 403 → ni message ni saisie.
- Mesure (2026-12-23, db8a6f4d6, mesureur) : relu `useFilEnDirect.ts` (`participants.updated` relit détail, contexte et correspondants) et `ChatView.tsx` (`isError` lu de la seule liste des messages), inchangés ; test temporaire sur `ChatView`, vrais hooks de requête et API doublée (retiré, charge 3,08 / 3,93 / 3,49 sur 8 cœurs), faux Echo, toute l'API en 403 après le signal `participants.updated` → 1,5 s plus tard, deux relectures refusées, message et champ de saisie toujours affichés, aucune alerte → le constat tient. Classement : V7, la piste demande un état d'écran et un texte neufs.
- Mesure (2026-12-23, db8a6f4d6, humain) : validation du porteur (2026-12-23) sur la recommandation de la session ; statut précédent : « retenu · à valider — V7 : un état et un texte neufs à l'écran ».
- Mesure (2026-12-23, 3c21af78b, implementeur) : test neuf sur `ChatView`, faux Echo, vraies requêtes et réseau simulé, avant correctif : après `participants.updated` puis 403, le message et la saisie restent (2 rouges) → `AccesPerdu` remplace le fil, vide son cache et rouvre le fil si la personne est réinvitée ; 93 tests verts avec `MessagesPage` et huit fichiers de `ChatView` ; ablations : cache non vidé 1 rouge, `boite.updated` non écouté 1, accès perdu non retenu 1. Sans temps réel, l'état attend la prochaine relecture du détail. Texte `wo` : le français, à traduire.

### Deux administrateurs qui quittent un groupe en même temps peuvent le laisser sans administrateur
- Réf : P252.07
- Statut : fait · TCK-3098
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Messaging/GroupConversationService.php:279-318,325-365`
- Constat :
  - `removeParticipant` et `setRole` comptent les administrateurs restants avant d'ouvrir la transaction, et sans verrou (lu, l. 293-306 et 340-352). `addParticipants`, dans la même classe, verrouille la conversation d'abord (lu, l. 188).
  - Avec deux administrateurs, deux départs simultanés, ou un départ et une rétrogradation, comptent chacun l'autre et passent tous deux (déduit de la lecture, à vérifier par deux connexions).
  - Établi comment : lu.
- Piste : compter dans la transaction, après `lockForUpdate` sur la conversation, comme `addParticipants`. Test à deux connexions, sur le patron de `CreateDirectConversationRaceTest`.
- Mesure (2026-12-23, db8a6f4d6, mesureur) : relu `GroupConversationService::removeParticipant` et `setRole` (compte des administrateurs avant la transaction, sans verrou ; `addParticipants` verrouille la conversation), inchangés ; test temporaire (retiré, charge 3,08 / 3,93 / 3,49 sur 8 cœurs) à deux connexions, sur le patron de `CreateDirectConversationRaceTest` : B verrouille la conversation, quitte le groupe et commite une seconde plus tard, pendant que A, l'autre administrateur, quitte ou se rétrograde → les deux gestes de A passent, après 1,02 s d'attente sur l'écriture de la conversation, et il reste 0 administrateur actif → le constat, qui était déduit, est confirmé. Classement : A1, l'invariant est écrit (`docs/features.md`, « Quitter » refusé à la dernière personne qui administre ; refus `promote_admin_before_leaving` et `cannot_demote_last_admin`) et le verrou existe dans la même classe (TCK-1492).
- Mesure (2026-12-23, 3c21af78b, implementeur) : `DernierAdministrateurDuGroupeRaceTest` (neuf, deux connexions PostgreSQL), rouge avant correctif : 0 administrateur actif, que A quitte ou se rétrograde → `removeParticipant` et `setRole` lisent le rôle et comptent sous le verrou de la conversation ; A attend, puis reçoit le refus et reste administrateur. Ablation : verrou retiré, compte laissé dans la transaction → 2 rouges.

### Petites améliorations
- Réf : P252.08
- Statut : fait · TCK-3110 — reste : les signaux de l'archivage, de la sourdine et de la fermeture d'un fil, qui changeraient ADR-0129
- Gravité : 🟢 amélioration
- Où : `takussan-web/src/lib/temps-reel/moteur.ts:73-108`, `takussan-web/src/components/messages/ChatView.tsx:332`, `takussan-web/src/components/messages/useFilEnDirect.ts:33,51`, `takussan-api/app/Http/Controllers/Api/ConversationController.php:380-395,629-660`, `takussan-api/app/Observers/FermeLeFilDeSonObjet.php`
- Constat :
  - Connexion perdue, l'autre participant reste marqué « dans la conversation » : `presence.ids` n'est vidé qu'au remplacement de la connexion (lu, l. 80), pas à l'état `perdue`. mesuré : présent avant, connexion passée à `unavailable`, toujours présent 500 ms après.
  - `useFilEnDirect` annonce qu'à la reconnexion « tout ce qui précède » est relu (lu, l. 33), mais ne relit le fil chargé que si une coche est attendue (lu, l. 51). Un `message.updated` perdu pendant la coupure, dont celui de la transcription d'une note vocale (`TranscrireLaNoteVocale.php:106`), n'est donc pas rattrapé par elle (déduit, à vérifier).
  - Archiver, désarchiver et mettre en sourdine n'émettent aucun `boite.updated` (lu), alors que « Traité » et « Rappelez-le-moi » en émettent un. Un second onglet garde l'ancienne pastille jusqu'à sa relecture, 60 s au plus sous un canal tenu.
  - La fermeture d'un fil par la suppression de son objet n'émet aucun signal (`Conversation` n'a pas `EmetDesSignaux`, lu). Le détail du fil, qui porte `can_send_message`, n'est pas relu périodiquement et reste frais cinq minutes (lu, `query-client.ts`) : la saisie reste offerte puis refusée.
  - Établi comment : lu, et mesuré pour le premier point.
- Piste : vider les présences à l'état `perdue` ; relire le fil chargé à la reconnexion, ou corriger le commentaire ; émettre `boite.updated` au seul lecteur pour l'archivage et la sourdine ; signaler au fil sa fermeture et sa réouverture, avec un code que le front relit par le détail.
- Mesure (2026-12-23, db8a6f4d6, mesureur) : relu les lignes citées, inchangées ; test temporaire sur `ChatView`, vrais hooks de requête et API doublée (retiré, charge 3,08 / 3,93 / 3,49 sur 8 cœurs), faux Echo → présence encore affichée 500 ms après la perte de connexion ; à la reconnexion, seul `after_id=100` repart et un message modifié pendant la coupure reste dans son ancien texte (ce point était déduit) ; test temporaire (retiré, charge 3,08 / 3,93 / 3,49 sur 8 cœurs), `TempsReel::fake()` → archiver, désarchiver et mettre en sourdine : aucun signal, « Traité » : `boite.updated` ; bail supprimé → sa salle passe `closed`, aucun signal → les quatre points tiennent. Relevé en plus : `MessagerieEnDirectTest::test_archiver_ou_mettre_en_sourdine_ne_change_pas_la_composition` exige aujourd'hui qu'aucun signal ne parte (`assertRienSignale`), ce que la piste contredit. Classement : V6, le troisième point renverse cette attente et le quatrième ajoute un signal ou un code au registre fermé ; les deux premiers relèveraient d'A1 (ADR-0129 § 4 : à la reconnexion, relecture de tous les sujets ouverts), mais l'entrée ne se scinde pas ici.
- Mesure (2026-12-23, db8a6f4d6, humain) : validation du porteur (2026-12-23) sur la recommandation de la session ; statut précédent : « retenu · à valider — V6 : les signaux de l'archivage, de la sourdine et de la fermeture changent ce qu'ADR-0129 et TCK-2955 ont posé ».
- Mesure (2026-12-23, 3c21af78b, implementeur) : test neuf sur `ChatView`, faux Echo, vraies requêtes et réseau simulé, avant correctif : l'autre reste marqué présent après la perte de connexion, et un message modifié pendant la coupure garde son ancien texte après la reconnexion (2 rouges) → `moteur.ts` vide les présences à l'état `perdue`, `useFilEnDirect` relit toujours les pages chargées à la reconnexion ; 47 tests verts avec les quatre fichiers voisins du temps réel ; ablations 1 rouge chacune.

## Angle 253 — Pont WhatsApp et SMS, et liens d'action

*Exploré le 2026-12-23 sur `pre-dev` 3c21af78b, par l'explorateur, sans sous-agent. Lus par l'explorateur : `app/Services/Pont` presque en entier (les pilotes `WhatsappCloud` et `Sms` compris), `ActionLinkController`, `GesteParLienRequest`, `MessagerieWebhookController`, `NotifyNewMessageJob`, `RelayerMessageAuPont`, `SmsRouterDriver`, `SignatureOtpService`, ADR-0132, et côté front `components/messages/pont` et `components/lien-d-action`. Mesuré par un test temporaire, retiré (18 sondes, sur `SceneDuPont` et le `FauxCanal` du dépôt, qui remplace WhatsApp ; charge de 5,72 à 8,91 sur 8 cœurs). Aucun appel réel à Meta ni à un opérateur SMS. Rien trouvé à redire au jeton (aléatoire, haché, 7 jours, relu sous verrou), au lien mort (410 et son seul code), à la signature du webhook, ni au rejeu d'un message déjà rangé.*

### Un accusé « lu » ou « remis » arrivé après l'accord efface l'accord : la personne redevient « en attente » et plus rien ne lui est relayé
- Réf : P253.01
- Statut : fait · TCK-3097
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Pont/AccusesDuPont.php:27,33-75`, `takussan-api/app/Services/Pont/JointsParLePont.php:72-86`
- Constat :
  - L'accord est rangé dans la colonne `status` de l'invitation (`accepte`), celle que les accusés font avancer. `accepte` n'a pas de rang dans `RANG` : il vaut 0, donc tout accusé `sent`, `delivered` ou `read` le remplace, et `failed` aussi (lu, `avance()`).
  - `JointsParLePont` ne tient pour jointe qu'une invitation `accepte`, ou une personne dont le dernier message vient du pont (lu).
  - mesuré (test temporaire) : invitation, accord, puis accusé `read` de l'invitation → état `joint`, puis `en_attente` ; invitation au statut `lu` ; le message suivant de l'agent ne part pas et reste `en_attente_accord`.
  - L'écran de l'agent dit alors « Invitation envoyée, en attente d'accord » (lu, `ElementsDuPont.tsx:338`).
  - La fréquence dépend de l'ordre de livraison des webhooks de Meta (déduit, à vérifier) : l'accusé et la réponse au bouton sont deux appels distincts.
  - Établi comment : lu, puis mesuré.
- Piste : ne jamais appliquer un accusé au `status` d'une invitation acceptée (n'écrire que `delivered_at` et `read_at`), ou tenir l'accord dans une colonne à part. Test : accord puis `delivered`, `read` et `failed` → toujours joint.
- Mesure (2026-12-23, a3731bba4, mesureur) : relu `AccusesDuPont::avance` et `JointsParLePont::juger`, inchangés ; test temporaire (retiré, charge 2,72 / 4,77 / 6,51 sur 8 cœurs) sur `SceneDuPont` et `FauxCanal` : invitation, accord, puis un accusé de l'invitation → `delivered` et `read` : `joint` devient `en_attente`, l'invitation passe à `remis` / `lu`, le message suivant reste `en_attente_accord` ; `failed` : `joint` devient aucun état et le message suivant n'a même pas de relais → le constat tient ; l'ordre de livraison réel des webhooks de Meta n'a pas été mesuré. Classement : A1, ADR-0132 § 4 écrit qu'une personne est jointe quand elle a accepté l'invitation et ne cesse de l'être qu'en écrivant depuis l'application ; le correctif attendu, sans migration, laisse `accepte` en place quel que soit l'accusé, n'écrit que `delivered_at` et `read_at`, et sans toucher `updated_at`, que `juger` compare au dernier message (P253.02).
- Mesure (2026-12-23, e7c7be552, implementeur) : rejoué avant correctif par `RelaisSortantTest::test_un_accuse_de_l_invitation_apres_l_accord_ne_defait_pas_l_accord` (`delivered`, `read`, `failed`) → `accepte` remplacé par `remis`, `lu`, `echec`, et une personne revenue dans l'application passée à `en_attente` ; `AccusesDuPont` n'écrit plus que `delivered_at` et `read_at` sur une invitation `accepte`, sans toucher `updated_at`, et lit le relais sous verrou (les deux webhooks peuvent se croiser) → 19 tests verts ; ablation (écriture qui touche `updated_at`) → 3 rouges.

### L'effacement des numéros à 90 jours rejoint de force qui était revenu dans l'application
- Réf : P253.02
- Statut : fait · TCK-3099
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Console/Commands/EffacerLesNumerosDuPont.php:25-28`, `takussan-api/app/Services/Pont/JointsParLePont.php:76-79`
- Constat :
  - Une personne cesse d'être jointe quand elle écrit depuis l'application : son message est comparé à `updated_at` de l'invitation (lu, `created_at > updated_at`).
  - `pont:effacer-numeros` pose `updated_at = now()` sur chaque relais effacé, invitations comprises (lu). L'invitation paraît alors plus récente que le message.
  - mesuré (test temporaire) : accord, message depuis l'application le lendemain → plus jointe ; 95 jours plus tard, la commande passe → `joint`, et le message suivant de l'agent part sur son WhatsApp.
  - La commande est planifiée chaque nuit (lu, `routes/console.php:327`).
  - Établi comment : lu, puis mesuré.
- Piste : comparer à une date d'acceptation propre, que rien d'autre n'écrit ; à défaut, ne pas toucher `updated_at` dans la commande. Test : la commande ne change l'état de personne.
- Mesure (2026-12-23, a3731bba4, mesureur) : relu `EffacerLesNumerosDuPont::handle` (`updated_at = now()` sur les relais effacés), `JointsParLePont::juger` (`created_at > updated_at`) et `routes/console.php:327`, inchangés ; test temporaire (retiré, charge 2,72 / 4,77 / 6,51 sur 8 cœurs) sur `SceneDuPont` et `FauxCanal` : accord, message depuis l'application le lendemain → plus joint, et toujours pas 95 jours plus tard ; `pont:effacer-numeros` passe → `joint`, et le message suivant de l'agent part au numéro → le constat tient. Classement : A1, ADR-0132 § 4 écrit que la personne cesse d'être jointe dès qu'elle écrit depuis l'application, et sa « Rétention » n'efface que le numéro ; le correctif attendu est l'option sans migration de la piste : la commande ne touche plus `updated_at` des relais. Une colonne de date d'acceptation serait un V4 et n'est pas ce qui est classé ici.
- Mesure (2026-12-23, e7c7be552, implementeur) : rejoué avant correctif par `FenetreEtRetentionDuPontTest::test_l_effacement_des_numeros_ne_change_qui_est_joint_pour_personne` (accord, message depuis l'application, 96 jours, commande) → la personne passe de non jointe à `joint` ; la commande n'écrit plus que `phone` sur les relais, par `toBase()` → vert, et qui était joint le reste ; ablation (`toBase()` retiré, Eloquent écrit alors `updated_at` de lui-même) → rouge.

### Invitée dans deux fils, la personne accepte une fois : les messages en attente de l'autre fil ne partent jamais
- Réf : P253.03
- Statut : fait · TCK-3101
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Pont/AccordDuPont.php:71-84,129-143`, `takussan-api/app/Services/Pont/InvitationsDuPont.php:65-76`
- Constat :
  - ADR-0132 § 3 : l'accord « vaut pour ce numéro, pas pour un fil », et les messages écrits avant l'accord « partent à l'accord ».
  - L'accord ne marque acceptée que l'invitation touchée. La file est vidée pour tous les fils, mais le job rejuge l'état fil par fil et remet le message en attente dans l'autre (lu, `RelayerMessageAuPont::handle`).
  - « Joindre » dans ce second fil la joint d'emblée, sans appeler `viderLAttente` (lu).
  - mesuré (test temporaire) : deux invitations, un message dans le fil B, accord dans le fil A → B reste `en_attente`, relais `repris` puis `en_attente_accord`. « Joindre » de nouveau dans B → 201, `joint`, mais le message n'est toujours pas parti.
  - Seul le bouton de la seconde invitation la débloque (déduit, à vérifier).
  - Établi comment : lu, puis mesuré.
- Piste : à l'accord, marquer acceptées les autres invitations en attente du même compte et du même numéro ; vider aussi l'attente dans la branche « joint d'emblée ». Test : les deux chemins, avec un message en attente dans chaque fil.
- Mesure (2026-12-23, a3731bba4, mesureur) : relu `AccordDuPont::lire` et `viderLAttente`, et la branche « joint d'emblée » d'`InvitationsDuPont::joindre`, inchangés ; test temporaire (retiré, charge 2,72 / 4,77 / 6,51 sur 8 cœurs) sur `SceneDuPont` et `FauxCanal` : invitée dans A et B, un message en attente dans B, accord dans A → A `joint`, B `en_attente`, relais `repris` puis `en_attente_accord`, rien n'est parti ; « Joindre » de nouveau dans B → 201, B `joint`, le message n'est toujours pas parti ; dans une autre sonde, le bouton de la seconde invitation le fait partir (ce point était déduit) → le constat tient. Classement : A1, ADR-0132 § 3 écrit que l'accord vaut pour le numéro et non pour un fil, et que les messages en attente partent à l'accord ; le correctif attendu marque acceptées les autres invitations en attente du même compte, du même numéro et du même canal, avec l'avis et les liens que la branche « joint d'emblée » émet déjà, et vide l'attente dans cette branche.
- Mesure (2026-12-23, e7c7be552, implementeur) : rejoué avant correctif par `RelaisSortantTest` (accord dans A avec un message en attente dans B ; « Joindre » d'emblée dans B ; bouton de la première invitation après une réinvitation dans le même fil) → 3 rouges, personne `en_attente` et messages non partis ; `AccordDuPont::lire` accepte aussi les invitations sans réponse du même compte, du même numéro et du même canal, avec l'avis et les liens de chaque fil, et la branche « joint d'emblée » d'`InvitationsDuPont` vide l'attente → 22 tests verts ; ablations : filtre du canal retiré → rouge, filtres du compte et du numéro retirés → rouge.

### Le pont écrit au numéro principal du compte, pas à celui qui a accepté ou qui a écrit, et le STOP de ce dernier ne l'arrête pas
- Réf : P253.04
- Statut : fait · TCK-3171
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Jobs/RelayerMessageAuPont.php:81-97`, `takussan-api/app/Services/Pont/LiensDAction.php:169-175`, `takussan-api/app/Services/Pont/JointsParLePont.php`
- Constat :
  - « Jointe » se juge par compte (lu, `JointsParLePont`), alors que l'accord et l'opposition se tiennent par numéro (ADR-0132 § 3). L'envoi prend `users.phone` sans relire l'accord de ce numéro ; seule son opposition est vérifiée (lu, `RelaisSortant::envoyer`).
  - mesuré (test temporaire), second numéro vérifié : la personne écrit depuis `+33…` → `joint`, et la réponse de l'agent part au `+221…` principal. Elle envoie STOP depuis `+33…` → le message suivant part encore au `+221…`.
  - mesuré, numéro remplacé après l'accord (posé en base par le test) : le relais part au nouveau numéro, qui n'a jamais accepté. Un compte peut remplacer un numéro vérifié s'il en donne la preuve (lu, `PhoneChangeGuard`).
  - Les liens d'action prennent le même numéro (lu), et le code de signature suit celui du lien (lu, `ActionLinkController::sendCode`).
  - Établi comment : lu, puis mesuré ; les liens sont lus seulement.
- Piste : tenir pour joint un couple (compte, numéro) : envoyer au numéro de l'invitation acceptée ou du dernier message reçu, et n'écrire à un autre qu'après son accord. Tests : second numéro, numéro remplacé, STOP depuis le second numéro.
- Mesure (2026-12-23, a3731bba4, mesureur) : relu `RelayerMessageAuPont::handle` et `LiensDAction::emettreEtRelayer` (tous deux sur `users.phone`), inchangés ; test temporaire (retiré, charge 2,72 / 4,77 / 6,51 sur 8 cœurs) sur `SceneDuPont` et `FauxCanal` : la personne écrit depuis son second numéro vérifié → `joint`, la réponse part au numéro principal ; STOP depuis le second → seul le second est opposé, le message suivant part encore au principal ; numéro principal remplacé en base après l'accord → le relais et le lien d'action (qui était seulement lu) partent au nouveau numéro, sans accord → le constat tient. Classement : V3, le correctif décide à quel numéro partent les messages et les liens d'une personne ; ADR-0132 tient l'accord par numéro mais ne dit ni lequel des deux numéros prendre, ni s'il faut réinviter après un remplacement, et le lien de signature envoie son code à ce même numéro.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V3 : à quel numéro écrire, et que faire d'un numéro qui n'a pas accepté ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : rejoué avant correctif par `NumeroDeLaPersonneTest` (faux canal, vrai webhook générique) : réponse et lien au principal alors que la personne écrit du second numéro, relais au numéro neuf sans accord, STOP du second numéro sans effet → 6 rouges sur 7 ; `PersonneDuPont` donne le numéro et l'opposition de la personne au relais, au lien, à l'invitation et à l'écran → 7 verts, avec les onze classes du pont et le résumé du lundi ; ablations : numéro principal remis 3 rouges, opposition retirée 2, état joint sans numéro 1.

### Un compte bloqué continue d'écrire dans le fil par WhatsApp et d'y recevoir les messages de l'agence
- Réf : P253.05
- Statut : fait · TCK-3173
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Pont/RoutageEntrant.php:36-52`, `takussan-api/app/Jobs/RelayerMessageAuPont.php:55-64`, `takussan-api/app/Services/Messaging/ConversationAccess.php`
- Constat :
  - Bloquer un compte pose `status = blocked` et révoque ses jetons (lu, `UserLifecycleController::block`). Le pont n'utilise aucun jeton, et ni `RoutageEntrant::compte` ni `ConversationAccess::allowsWriting` ne lisent ce statut (lu).
  - mesuré (test temporaire), bailleur joint puis bloqué : son message WhatsApp est écrit dans le fil, et le message suivant de l'agent lui est relayé.
  - La règle existe pour les notifications : un compte bloqué ou supprimé ne reçoit que les codes de son compte (lu, `NotificationService::send`, TCK-1350). Le relais ne passe pas par elle.
  - Le lien d'action, lui, a rendu 403 sur la confirmation d'une visite (mesuré, sans témoin sur un compte actif dans la même sonde) ; les deux autres gestes n'ont pas été essayés.
  - Établi comment : lu, puis mesuré.
- Piste : juger `PrimaryPropertyContact::joignable` à l'entrée (dire ce que devient le message : prospect ou rien), au départ du relais et à l'émission d'un lien. Test : compte bloqué → ni message, ni relais, ni lien ; compte rétabli → les trois.
- Mesure (2026-12-23, a3731bba4, mesureur) : relu `RoutageEntrant::compte`, `RelayerMessageAuPont::handle` et `ConversationAccess` (aucun ne lit `users.status`), inchangés ; test temporaire (retiré, charge 2,72 / 4,77 / 6,51 sur 8 cœurs) sur `SceneDuPont` et `FauxCanal`, avec un témoin sur le même compte actif : actif → message écrit dans le fil, message de l'agent relayé, lien de visite émis ; bloqué → message encore écrit dans le fil, message de l'agent encore relayé, mais aucun lien de visite émis → le constat tient pour l'entrée et le relais ; pour les liens, l'émission est déjà arrêtée sur la confirmation d'une visite, les deux autres gestes n'ont pas été essayés. Classement : V7, la piste laisse ouvert le sort du message entrant (prospect ou rien), qu'aucune spec n'écrit ; l'arrêt du relais seul suivrait la règle de TCK-1350, mais l'entrée ne se scinde pas ici.
- Mesure (2026-12-23, e7c7be552, humain) : reclassement par la session, le porteur garde les droits d'accès (2026-12-23) : le correctif décide de l'accès d'un compte bloqué à un fil. Classement : V2 ; statut précédent : « retenu · à valider — V7 : ce que devient le message d'un compte bloqué, prospect ou rien ».
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V2 : ce qu'un compte bloqué peut encore écrire et recevoir par WhatsApp ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : rejoué avant correctif par `CompteBloqueAuPontTest` (témoin actif, même compte bloqué puis rétabli) : message du compte bloqué écrit dans le fil, relais, SMS retenu et lien d'un prestataire encore partis, accord encore pris ; STOP et START déjà lus → 5 rouges sur 6 ; `PersonneDuPont::coupee` lu à l'entrée, à l'accord, au relais, au SMS retenu et au lien → 7 verts ; ablation de chaque garde : 1, 1, 2, 1 et 1 rouge.

### Retirée du fil avant d'accepter, la personne reçoit quand même les messages en attente
- Réf : P253.06
- Statut : fait · TCK-3103
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Jobs/RelayerMessageAuPont.php:55-72`, `takussan-api/app/Services/Pont/AccordDuPont.php:44-84`
- Constat :
  - ADR-0132 § 4 ne joint qu'un « participant actif ». Le job juge le message et l'état d'invitation, jamais `left_at` (lu). `NotifyNewMessageJob` le filtre, mais la file d'attente d'accord et le repli tardif n'y passent pas (lu).
  - mesuré (test temporaire) : invitation, message de l'agent, retrait du fil, puis accord → le message part à la personne retirée.
  - Dans l'application, ce fil lui est refusé (lu, `ConversationAccess::allows`).
  - Établi comment : lu, puis mesuré.
- Piste : rejuger la participation active au départ, dans le job même, comme il rejuge déjà la visibilité. Test : retrait avant l'accord → aucun envoi.
- Mesure (2026-12-23, a3731bba4, mesureur) : relu `RelayerMessageAuPont::handle` et `AccordDuPont::lire` (`left_at` lu nulle part), inchangés ; test temporaire (retiré, charge 2,72 / 4,77 / 6,51 sur 8 cœurs) sur `SceneDuPont` et `FauxCanal` : invitation, message de l'agent, retrait du fil, puis accord → le message part à la personne retirée, alors que la lecture du fil lui rend 403 ; un message écrit après le retrait n'a pas de relais → le constat tient. Relevé en plus : une visite reprogrammée avant le retrait émet et envoie son lien d'action à l'accord (`LiensDAction::aLaJonction` ne lit pas non plus `left_at`). Classement : A1, ADR-0132 § 4 ne joint qu'un « participant actif » ; le correctif attendu rejuge `left_at` nul dans le job au départ, et dans `aLaJonction`, sans changer qui est joint par ailleurs.
- Mesure (2026-12-23, e7c7be552, implementeur) : rejoué avant correctif (`RelaisSortantTest` : retrait puis accord, retrait puis accusé `failed` ; `EmissionDesLiensTest` : intervention assignée, retrait puis accord) → 3 rouges, message, repli SMS et lien partis vers la personne retirée ; `RelayerMessageAuPont::handle` et `LiensDAction::aLaJonction` rejugent la participation active (`ConversationAccess::idsDesParticipantsActifs`) → 37 tests verts ; ablations : garde du job retirée → 2 rouges, garde d'`aLaJonction` retirée → 1 rouge.

### « Invitation envoyée » s'affiche alors que rien n'est parti
- Réf : P253.07
- Statut : fait · TCK-3105
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Pont/InvitationsDuPont.php:78-81,119-139`, `takussan-api/app/Http/Controllers/Api/PontInvitationController.php:31`, `takussan-web/src/components/messages/pont/ElementsDuPont.tsx:262,338,347`
- Constat :
  - `envoyerLInvitation` ne rend rien de son résultat, et la route répond 201 `{statut: ok}` dans tous les cas (lu).
  - mesuré (test temporaire) : envoi refusé par le canal → 201, invitation au statut `echec` ; fenêtre fermée et aucun gabarit → 201, statut `non_envoye`. Le contexte rend ensuite `invitation_en_attente: false` et `invitable: true`.
  - L'écran affiche « Invitation envoyée, en attente d'accord » et retire le bouton dès que l'appel réussit, sans attendre le contexte (lu). Au remontage du panneau, la ligne revient à « Lit dans Takussan », sans un mot de l'échec (déduit, à vérifier).
  - Le texte du refus existe déjà : « L'invitation n'a pas pu partir. Réessayez. » (lu, `messaging.pont.refus.inconnu`).
  - Le cas « aucun gabarit approuvé » est celui d'un environnement où l'action de déploiement d'ADR-0132 § 7 n'est pas faite (lu).
  - Établi comment : lu, puis mesuré côté API ; le front est lu seulement.
- Piste : rendre un refus à code quand rien n'est parti, distinct de l'échec ambigu ; côté écran, ne dire « envoyée » que sur `invitation_en_attente`. Tests : les deux cas côté API, et l'écran sur ce refus.
- Mesure (2026-12-23, a3731bba4, mesureur) : relu `InvitationsDuPont::envoyerLInvitation`, `PontInvitationController::store` et `ElementsDuPont.tsx`, inchangés ; test temporaire (retiré, charge 2,72 / 4,77 / 6,51 sur 8 cœurs) sur `SceneDuPont` et `FauxCanal` : refus du canal → 201 `{statut: ok}`, invitation `echec` ; échec ambigu → même réponse, `echec` aussi ; fenêtre fermée sans gabarit → 201, `non_envoye` ; dans les trois cas le contexte rend `invitation_en_attente: false`, `invitable: true` ; test temporaire du front (retiré, charge 3,04 / 4,46 / 6,28 sur 8 cœurs), API doublée sur ces valeurs → « Invitation envoyée, en attente d'accord » sans bouton, puis, au remontage, « Lit dans Takussan » et le bouton, sans un mot de l'échec (ce point était déduit) → le constat tient. Classement : V7, il faut choisir ce que l'écran dit dans chaque cas : « Réessayez. » existe, mais ne convient ni à l'échec ambigu (une seconde invitation peut partir), ni au gabarit absent (réessayer n'y change rien).
- Mesure (2026-12-23, e7c7be552, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; statut précédent : « retenu · à valider — V7 : ce que l'écran dit d'un envoi refusé, d'un échec ambigu et d'un gabarit absent ».
- Mesure (2026-12-23, abc2b15c3, implementeur) : rejoué avant correctif (`RelaisSortantTest` : refus, échec ambigu, fenêtre fermée sans gabarit → 201 au lieu d'un code ; `InvitationAuPont.test.tsx` : « envoyée » sur un contexte qui ne le dit pas) → 1 rouge côté API, 6 côté écran ; trois codes 422 (`pont.invitation_refused`, `invitation_uncertain`, `invitation_unavailable`), et l'état lu du seul contexte → 27 tests d'API et 44 du front verts ; ablation : code d'avant remis → les mêmes rouges.

### Un lien d'action qui n'arrive pas reste « Lien envoyé » pour l'agence, ne se replie pas sur le SMS, et a déjà tué le lien précédent
- Réf : P253.08
- Statut : fait · TCK-3175
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Pont/AccusesDuPont.php:56`, `takussan-api/app/Services/Pont/LiensDAction.php:71-79,169-199`, `takussan-api/app/Http/Resources/MessageResource.php`, `takussan-web/src/components/messages/pont/ElementsDuPont.tsx:96-124`
- Constat :
  - Le repli après un échec tardif ne vaut que pour `purpose = message` (lu). mesuré (test temporaire) : lien parti, puis accusé `failed` → relais `echec`, aucun second envoi.
  - La trace servie à l'agence ne porte que `sent_at`, `opened_at`, `used_at` et `expires_at` (lu). mesuré : après cet échec, `sent_at` est toujours rendu, donc l'écran garde « Lien envoyé à … » (lu, `TraceDuLien`). Un lien jamais parti n'affiche rien du tout (lu).
  - `emettre` révoque le lien vivant avant de tenter l'envoi du nouveau (lu). mesuré : second envoi en échec → premier lien révoqué, second jamais reçu. La personne ouvre le premier et lit « Un lien plus récent l'a remplacé : utilisez le dernier reçu » (lu, `lienPublic.action.mort.revoked`).
  - Aucun geste ne renvoie un lien (lu, ADR-0132 § 8, point 4).
  - Établi comment : lu, puis mesuré.
- Piste : rendre le statut du relais avec la trace et le dire à l'écran ; ne révoquer l'ancien lien qu'une fois le nouveau parti ; replier un lien en échec tardif par une émission neuve, puisque le jeton en clair n'est pas gardé. Tests : échec immédiat, échec tardif, opposition.
- Mesure (2026-12-23, a3731bba4, mesureur) : relu `AccusesDuPont::appliquer` (repli réservé à `purpose = message`), `LiensDAction::emettre`, `MessageResource` et `TraceDuLien`, inchangés ; test temporaire (retiré, charge 2,72 / 4,77 / 6,51 sur 8 cœurs) sur `SceneDuPont` et `FauxCanal` : lien parti puis accusé `failed` → relais `echec`, aucun second envoi, `sent_at` toujours rendu ; premier lien bien envoyé, second envoi en échec ambigu → premier révoqué (410 `action_link.revoked`), second au relais `echec` et `sent_at` nul ; test temporaire du front (retiré, charge 3,04 / 4,46 / 6,28 sur 8 cœurs) : une trace sans `sent_at` ne rend rien → le constat tient. Classement : V7, la piste ajoute à l'écran un état et un texte neufs, et une réémission automatique après échec tardif qu'ADR-0132 n'écrit pas ; garder l'ancien lien vivant tant que le nouveau n'est pas parti touche aussi la règle d'un seul lien vivant.
- Mesure (2026-12-23, e7c7be552, humain) : reclassement par la session, le porteur garde les droits d'accès (2026-12-23) : le correctif change la règle d'un seul lien d'action vivant. Classement : V2 ; statut précédent : « retenu · à valider — V7 : un état de lien non parti neuf à l'écran, et le renvoi d'un lien échoué ».
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V2 : quand un lien qui agit sans connexion est révoqué ou réémis ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : rejoué avant correctif par `EchecEtRenvoiDuLienTest` (vrai webhook d'accusé, faux canal) : après un échec tardif l'agence ne lit aucun statut, un second envoi en échec tue le premier lien, aucune route de renvoi → 8 rouges sur 8 ; révocation à l'envoi accepté, `action_links` par destinataire, `POST …/pont/liens` et « Renvoyer le lien » → 8 verts, et 8 verts à l'écran (`TraceDuLien.tck-3175`) ; ablations : révocation sans accord du canal 2 rouges, sans révocation 2, renvoi sans condition 1, « envoyé » malgré l'échec 1. En passant : l'événement de visite n'étant pas une carte chez l'agent, sa trace n'y était jamais affichée ; elle l'est.

### Un message secouru par SMS reste « envoyé » pour toujours, même refusé par l'opérateur ou retenu pour la nuit
- Réf : P253.09
- Statut : fait · TCK-3109
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Pont/Canaux/Sms.php:38-62,91-94`, `takussan-api/app/Services/Notifications/Sms/Dlr/DlrReportApplier.php`, `takussan-api/app/Services/Pont/AccusesDuPont.php`
- Constat :
  - Le pilote déclare `accuses: true`, mais les accusés SMS ne mettent à jour que `notification_delivery_attempts` : `AccusesDuPont` n'est appelé que par le webhook de la messagerie, que le pilote SMS refuse en 404 (lu). Un relais SMS n'atteint donc jamais `remis` ni `echec` après coup.
  - mesuré (test temporaire), à 23 h 30 : relais `sms`, statut `envoye`, `sent_at` 23:30, sans identifiant ni motif. Le SMS attend la fin des heures calmes (lu, `SmsRouterDriver::deferAll`), et rien ne relie ensuite son sort au relais.
  - L'écran dit « par SMS envoyé » dans les deux cas (lu).
  - `SendDeferredSmsJob` ne relit pas l'opposition (lu) : un STOP reçu dans la nuit n'arrête pas ce SMS (déduit, à vérifier).
  - Établi comment : lu ; le report de nuit est mesuré.
- Piste : appliquer les accusés SMS aux relais par (fournisseur, identifiant), donner au report un statut propre, et relire l'opposition au départ différé. Test : accusé `failed` d'un SMS du pont → relais `echec`.
- Mesure (2026-12-23, e7c7be552, mesureur) : relu `Canaux/Sms.php`, `DeliveryAttemptUpdater`, `AccusesDuPont` et `SendDeferredSmsJob`, inchangés ; test temporaire (retiré, charge 7,27 / 5,71 / 5,86 sur 8 cœurs) sur `SceneDuPont` et `FauxCanal` en échec sûr, puis le vrai routeur SMS sur le pilote `log` : de jour, l'accusé `failed` appliqué par `DeliveryAttemptUpdater`, l'écrivain commun des routes d'accusés SMS → tentative `failed`, relais toujours `envoye` ; à 23 h 30 → relais `envoye`, `sent_at` 23:30, ni identifiant ni motif ; STOP dans la nuit, puis `SendDeferredSmsJob` joué à 6 h 30 → le SMS part (ce point était déduit), le relais ne change pas → le constat tient en entier. Relevé en plus (lu) : un `failed` appliqué à un relais SMS par `AccusesDuPont` lancerait le repli « après `sms` », qui n'a plus de canal et écrirait un second relais `non_envoye`. Classement : V7, le statut propre au report est un état et un texte neufs à l'écran de l'agent ; les deux autres parties suivent ADR-0132 (§ 4, le statut du relais suit les accusés et rien ne part vers un numéro opposé) et relèveraient de A1 seules, mais l'entrée ne se scinde pas ici.
- Mesure (2026-12-23, 0873f6f2c, delegue) : relu l'entrée et la `Mesure` du mesureur, `Canaux/Sms.php`, `AccusesDuPont`, `RelaisSortant`, `RelayerMessageAuPont`, `SendDeferredSmsJob`, `SmsRouterDriver::deferAll`, `DeliveryAttemptUpdater`, la migration de `message_relays` (`status` est une chaîne sans contrainte, aucune colonne ne porte le fournisseur SMS), ADR-0132 § 3 et § 4 et TCK-2981 l. 187 ; aucun test lancé → le constat tient par lecture ; TCK-2981 écrit qu'« un SMS reporté par les heures calmes compte pour envoyé » : un état propre au report reviendrait sur ce choix. Délégation : V7, V4, la part validée suit ADR-0132 (§ 4 : le statut du relais est mis à jour par les accusés, et rien ne part vers un numéro opposé ; « Ce que ça interdit » : écrire à un numéro qui a dit STOP, même par SMS) et n'emploie que des états et libellés déjà à l'écran ; la colonne éventuelle est un ajout nullable, sans réécriture, avec `down()` ; se défait en un commit ; aucun critère réservé relevé. Recommandation pour le reste : un état « programmé » au libellé « partira à la fin de la nuit », ton neutre ; il manque l'accord du porteur sur ce texte et sur l'abandon de la règle de TCK-2981.
- Mesure (2026-12-23, 0873f6f2c, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; reprend la validation du délégué et accorde son reste, l'état d'un SMS retenu pour la nuit.
- Mesure (2026-12-23, abc2b15c3, implementeur) : rejoué avant correctif sur le vrai routeur SMS (`RelaisParSmsTest`, pilote `log`) : accusés `delivered` et `failed` sans effet sur le relais, 23 h 30 → `envoye`, STOP de la nuit → le SMS part → 6 rouges ; `SuiviDesSms`, branché sur `DeliveryAttemptUpdater` et `SendDeferredSmsJob`, colonne `provider`, état `programme` dit « Partira à la fin de la nuit » → verts, avec les classes SMS voisines ; ablations : accusé non transmis → 4 rouges, garde du dernier canal, opposition relue et fournisseur retirés → 1 rouge chacun.

### Qui rejoint le fil en écrivant sur WhatsApp ne reçoit pas le lien du geste que le fil attend de lui
- Réf : P253.10
- Statut : fait · TCK-3107
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Pont/PontEntrant.php:115-138`, `takussan-api/app/Services/Pont/LiensDAction.php:124-161`
- Constat :
  - ADR-0132 § 4 dit jointe la personne dont le dernier message est arrivé par WhatsApp ; le § 5 émet les liens « à l'accord ou à la jonction ».
  - `EmettreLesLiensALaJonction` n'est mis en file que par l'accord et par « Joindre » (lu : deux appels, `AccordDuPont` et `InvitationsDuPont`). `PontEntrant::dansLeFil` ne l'appelle pas.
  - mesuré (test temporaire) : visite replanifiée qui attend la confirmation du bailleur, puis message WhatsApp du bailleur → `joint`, 0 lien émis.
  - Une fois jointe ainsi, « Joindre » lui est refusé (`pont.already_joined`, lu) : l'agence ne peut pas provoquer le lien.
  - Établi comment : lu, puis mesuré.
- Piste : mettre le job en file quand un message entrant fait passer la personne à « jointe » ; il est déjà idempotent (un lien vivant n'est pas réémis). Test : ce cas, puis un second message sans second lien.
- Mesure (2026-12-23, e7c7be552, mesureur) : relu `PontEntrant::dansLeFil` et `LiensDAction::aLaJonction`, inchangés ; `grep` d'`EmettreLesLiensALaJonction::dispatch` dans `app/` → deux appels, `AccordDuPont` et `InvitationsDuPont` ; test temporaire (retiré, charge 7,27 / 5,71 / 5,86 sur 8 cœurs) sur `SceneDuPont`, par le webhook WhatsApp signé : `visit.rescheduled` attend le bailleur, non joint → 0 lien ; son message WhatsApp entre dans ce fil → `joint`, toujours 0 lien ; « Joindre » → 422 `pont.already_joined` ; témoin, le même job lancé à la main → 1 lien, et toujours 1 après un second lancement → le constat tient. Classement : A1, ADR-0132 § 4 dit jointe la personne dont le dernier message est arrivé par WhatsApp, et § 5 émet le lien « à l'accord ou à la jonction » ; le correctif attendu met ce job en file, après le COMMIT, quand un message entrant fait passer la personne de non jointe à jointe dans ce fil, et à ce passage seulement. Le numéro auquel part le lien reste celui d'aujourd'hui : c'est l'objet de P253.04, pas de celle-ci.
- Mesure (2026-12-23, abc2b15c3, implementeur) : rejoué avant correctif par le webhook du faux pilote (`EmissionDesLiensTest` : `visit.rescheduled` attend le bailleur non joint, puis son message) → aucun lien ; `PontEntrant::dansLeFil` met `EmettreLesLiensALaJonction` en file quand l'état lu avant l'écriture n'est pas `joint` → 1 lien, aucun de plus au second message, 37 tests verts ; ablations : job retiré → 1 rouge, job à chaque message → 1 rouge.

### La légende d'une photo reçue est perdue, une réaction crée un prospect vide, et la photo envoyée par l'agent ne part pas sans qu'on le lui dise
- Réf : P253.11
- Statut : fait · TCK-3111
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Pont/Canaux/WhatsappCloud.php:455-476`, `takussan-api/app/Services/Pont/PontEntrant.php:115-138,165-205`, `takussan-api/app/Http/Resources/MessageResource.php:224`
- Constat :
  - Le texte n'est lu que pour les types `text`, `button` et `interactive` (lu). mesuré (test temporaire) : image avec la légende « La fuite est ici, venez demain », numéro inconnu → prospect au message `null`. Dans un fil, l'avis `pont.media_non_relaye` ne porte que le type (lu).
  - mesuré : une réaction (👍) d'un numéro inconnu crée une demande de contact à traiter, sans texte. Dans un fil, elle écrit l'avis « Une pièce reçue … n'a pas été relayée » (lu).
  - En sortie, seul un `text` est relayé (ADR-0132 § 4). mesuré : une photo de l'agent vers une personne jointe → aucun envoi, et le message ne porte pas la clé `relays`. Rien à l'écran ne dit qu'elle n'est pas partie (lu), alors que l'ADR annonce des médias « signalés, pas relayés ».
  - Établi comment : lu, puis mesuré ; l'effet dans un fil est lu.
- Piste : lire la légende comme texte du message et garder l'avis pour la pièce ; ignorer les réactions ; dire sous une pièce envoyée qu'elle n'est lisible que dans Takussan pour les personnes jointes (texte à valider). Relayer les médias reste hors sujet.
- Mesure (2026-12-23, e7c7be552, mesureur) : relu `WhatsappCloud::normaliser`, `PontEntrant` et `MessageResource`, inchangés ; test temporaire (retiré, charge 7,27 / 5,71 / 5,86 sur 8 cœurs) sur `SceneDuPont`, par le webhook WhatsApp signé : image avec légende d'un numéro inconnu → prospect au message `null` ; réaction d'un autre inconnu → second prospect au message `null`, les deux comptés « à traiter » ; les mêmes d'un bailleur connu → deux avis `pont.media_non_relaye` (`image`, `reaction`), sans la légende (l'effet dans un fil était seulement lu) ; en sortie, sur `FauxCanal`, une personne jointe : un texte part, une photo légendée envoyée par la route (201) → aucun envoi, et pas de clé `relays` dans la page de l'agent ; `PontDuMessage` ne rend alors rien (lu) → le constat tient. Classement : V7, la mention sous une pièce envoyée est un texte neuf que la piste donne elle-même « à valider » ; ADR-0132 § 1 ne dit rien ni de la légende ni des réactions.
- Mesure (2026-12-23, 0873f6f2c, delegue) : relu l'entrée et la `Mesure` du mesureur, `WhatsappCloud::normaliser` (la légende n'est pas lue, et `media` n'est rempli que sans texte), `PontEntrant::dansLeFil` et `prospect`, `MessageResource` (`relays` réservé au type `text`), ADR-0132 § 1, § 2, « Ce que ça ne règle pas » et « Options écartées », TCK-2980 l. 187 (média d'un inconnu : « aucun libellé écrit côté serveur ») ; `grep` de « réaction » et « légende » dans ces documents → rien ; aucun test lancé → le constat tient par lecture. Délégation : V7, la légende est du texte écrit par la personne : ADR-0132 § 1 relaie le texte et signale la pièce, et l'option (B) est écartée parce que « ce que la personne écrit dans WhatsApp se perd » ; aucun libellé neuf, l'avis existant reste ; se défait en un commit ; aucun critère réservé relevé. Recommandation pour le reste : ignorer les réactions (ni avis, ni prospect), qu'aucun document ne tranche et dont un 👍 peut valoir réponse ; sous une pièce envoyée, « Pièce visible dans Takussan seulement, non envoyée {canal} », au seul personnel, l'ADR demandant de la signaler sans en écrire le texte ; il manque l'accord du porteur sur ces deux points.
- Mesure (2026-12-23, 0873f6f2c, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; reprend la validation du délégué et accorde son reste, les réactions et la mention sous une pièce.
- Mesure (2026-12-23, abc2b15c3, implementeur) : par le webhook WhatsApp signé, avant correctif : légende d'une image non écrite dans le fil et perdue pour le prospect, réaction → un avis et un prospect, aucune trace sous une photo envoyée à une personne jointe (5 rouges) → `PontEntrantTest`, `ProspectDuPontTest`, `RelaisSortantTest` (39 verts) et `PontDuMessage.test.tsx` (4 verts) ; ablations : pilote d'avant 4 rouges, `PontEntrant` d'avant 1, `NotifyNewMessageJob` d'avant 1, canal pris en tête du repli 1.

### Petites améliorations
- Réf : P253.12
- Statut : fait · TCK-3177
- Gravité : 🟢 amélioration
- Où : `takussan-api/app/Services/Pont/Canaux/WhatsappCloud.php:74,412`, `takussan-api/app/Services/Pont/GestesParLien.php:253-264`, `takussan-api/app/Services/Notifications/Whatsapp/CloudApiWhatsappDriver.php:160`, `takussan-web/src/components/lien-d-action/PageDuLienDAction.tsx:334`, `takussan-api/app/Jobs/NotifyNewMessageJob.php`
- Constat :
  - La fenêtre de 24 h part de l'heure de réception, pas de l'horodatage du message, lu par le pilote mais jamais employé pour un entrant (lu). mesuré : un message daté de plus d'un an ouvre la fenêtre. Un webhook rejoué du journal ou livré en retard fait donc tenter un texte libre que Meta refusera (déduit, à vérifier).
  - Accepter une intervention par lien ne montre pas le créneau. mesuré : une demande qui a un `scheduled_at` rend une projection sans lui, alors que l'ADR parle d'accepter « une intervention et son créneau » et que la page sait l'afficher et le renvoyer (lu).
  - Le bouton de l'invitation est coupé à 20 caractères par le pilote : « Accepter les messages » en compte 21 et devient « Accepter les message » (lu). Son libellé suit la langue du processus, pas celle du destinataire, au contraire du texte (lu).
  - Après le geste, « Créer mon mot de passe » mène à `/auth/forgot-password`, dont la route exige un e-mail (lu). Le compte créé par l'accord d'une fiche n'en a pas (lu, `AccordDuPont`).
  - Le retrait des canaux mobiles pour une personne jointe est sans effet : `MessageReceived` et `MessageMention` ne sont pas des codes mobiles (lu, `NotificationCode::mobile()`). mesuré : préférences WhatsApp et SMS allumées, personne non jointe → `mail` seul. Le contexte d'ADR-0132 et l'AC5 de TCK-2981 affirment l'inverse.
  - Établi comment : lu, et mesuré là où c'est écrit.
- Piste : dater la fenêtre par l'horodatage du fournisseur, borné à maintenant ; ajouter le créneau à la projection ; raccourcir le libellé et le rendre dans la langue du destinataire ; proposer à un compte sans e-mail la connexion par son numéro ; corriger l'ADR, ou décider que ces codes deviennent mobiles.
- Mesure (2026-12-23, e7c7be552, mesureur) : relu les cinq fichiers cités, inchangés ; test temporaire (retiré, charge 7,27 / 5,71 / 5,86 sur 8 cœurs) sur `SceneDuPont` : message daté du 2025-11-18 → la fenêtre passe de fermée à ouverte ; intervention avec `scheduled_at` → projection sans créneau (titre, catégorie, priorité, quartier, ville) ; invitation d'un bailleur en anglais par un agent en français → texte anglais, bouton « Accepter les messages » (ce point était lu) ; `NotificationCode::mobile()` → faux pour `MessageReceived` et `MessageMention`, et `CodedNotification::via` n'ouvre le mobile que si ce code l'est (lu) ; `php -r` → 21 caractères, coupés à « Accepter les message » ; `ForgotPasswordPasswordResetRequest` exige `email` (lu) → les cinq points tiennent. Deux précisions : la coupe ne vaut que pour l'invitation envoyée dans la fenêtre, le gabarit n'envoyant pas de libellé ; la page du mot de passe oublié propose déjà le code SMS, mais seulement si `phone_login` est ouvert, et il est fermé par défaut. Le refus de Meta après un webhook en retard n'a pas été mesuré. Classement : V7, un libellé neuf, une sortie neuve après le geste, et le choix entre corriger l'ADR et rendre ces codes mobiles ; le créneau (ADR-0132 § 5) relèverait de A1 seul, mais l'entrée ne se scinde pas ici.
- Mesure (2026-12-23, 0873f6f2c, delegue) : relu l'entrée et la `Mesure` du mesureur, ADR-0132 § 4 et § 5, `WhatsappCloud.php:74,412`, `GestesParLien` (projection sans créneau), `PageDuLienDAction.tsx:334,434`, `MotDePasseOublie.tsx`, `config/auth.php:155` (`phone_login` fermé par défaut), `lang/{fr,en}/pont.php` ; aucun test lancé → les cinq points tiennent par lecture ; la sortie d'un compte sans e-mail touche V2, que le mesureur n'avait pas cité : elle mène à la connexion par numéro, fermée par défaut. Recommandation : valider les quatre points sans accès au compte et garder la sortie pour le porteur : (1) dater la fenêtre par l'horodatage du fournisseur, borné à maintenant et sans jamais reculer ; (2) rendre `scheduled_at` dans la projection de l'intervention (ADR-0132 § 5, « une intervention et son créneau ») ; (3) libellé « Accepter » en français, « Accept messages » en anglais, dans la langue du destinataire ; (4) corriger le contexte de l'ADR-0132 et l'AC5 de TCK-2981 plutôt que rendre ces codes mobiles, ce qui enverrait des SMS et des WhatsApp neufs ; (5) V2 : ne montrer « Créer mon mot de passe » qu'à un compte qui a un e-mail, et la connexion par numéro aux autres seulement si `phone_login` est ouvert ; il manque la décision du porteur sur (5), et son accord sur le libellé (3).
- Mesure (2026-12-23, 0873f6f2c, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; trois points sur cinq ; la sortie d'un compte sans e-mail touche à la connexion et reste au porteur.
- Mesure (2026-12-23, abc2b15c3, implementeur) : avant correctif : message daté de deux jours → fenêtre ouverte, projection d'une intervention sans `scheduled_at`, bouton « Accepter les message » envoyé à un destinataire en anglais (4 rouges) → `FenetreEtRetentionDuPontTest`, `ChargeDuGabaritTest`, `LienDActionTest` (26 verts) et `CreneauDeLIntervention.test.tsx` (3 verts) ; sept ablations, un rouge chacune ; au passage, un créneau passé que la page renvoyait aurait été refusé (`after:now`) : elle accepte sans lui.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « fait · TCK-3113 — reste : la sortie « Créer mon mot de passe » d'un compte sans e-mail (V2, au porteur), et la phrase d'ADR-0132 sur les canaux mobiles, corrigée par la session ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : reste de TCK-3113 : la réponse du geste ne disait rien de la connexion possible, et la page offrait « Créer mon mot de passe » à tous → 3 rouges sur 3 côté API, 2 côté page ; `sign_in` (`password`, `phone` ou `null`) → `LienDActionTest` 21 verts, page 17 verts ; ablations : `password` pour tous 2 rouges, `phone` sans lire `phone_login` 1.

## Angle 254 — Console `/super-admin` refondue et impersonation

*Exploré le 2026-12-23 sur `pre-dev` 0873f6f2c, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : ADR-0142 § 1 à 8, ADR-0144, ADR-0055 § 1 à 6, `PlatformAbility`, `EnsurePlatformAbility`, `ConsoleCourante`, `ImpersonationService`, `EnforceImpersonationReadOnly`, `UserSupportService`, `UserLifecycleController`, `SuperAdminCooptationService`, `KycController` et `AgencyDetailController` de la console, l'inventaire de navigation, `Geste`, la fiche d'un utilisateur, les route handlers d'impersonation et `AuthContext`. Mesures : tests temporaires, retirés, sur la base de test (charge 5 à 7 sur 8 cœurs), et `php artisan route:list`. Rien n'a été essayé dans un vrai navigateur. Les écrans du Radar, des finances et de l'IA n'ont été lus que pour leur geste déclaré (angles 255, 258 et 261).*

*Sans défaut relevé : sous un jeton `viewer`, les `GET` de `/api/admin` au plus paramétrés par `{agency}` et `{user}` ne rendent ni nom, ni e-mail, ni téléphone d'une personne du jeu de test (seuls sortent ceux de l'agence), et aucun niveau n'y reçoit de 500 (mesuré).*

### Consulter le dossier KYC d'une agence le crée : une session d'impersonation en lecture seule écrit au nom de la cible
- Réf : P254.01
- Statut : fait · TCK-3172
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Kyc/KycWorkflowService.php:83-91`, `takussan-api/app/Http/Controllers/Api/Agency/KycController.php:18-25`, `takussan-api/app/Http/Controllers/Api/Admin/KycController.php:112-121`, `takussan-api/app/Http/Middleware/EnforceImpersonationReadOnly.php`
- Constat :
  - ADR-0055 § 3 : « Aucune écriture permise ». La garde refuse les méthodes d'écriture, pas un `GET` qui écrit (lu).
  - `GET /api/agencies/{agency}/kyc` et `GET /api/admin/agencies/{agency}/kyc` passent par `dossierForAgency()`, un `firstOrCreate` (lu).
  - mesuré, test temporaire bâti sur `ImpersonationReadSweepTest` : une session ouverte sur un admin d'agence lit les routes `GET` dont le balayage sait remplir les paramètres (186 réponses 200), en écoutant les requêtes SQL. Hors `personal_access_tokens`, une seule route écrit : `api/agencies/{agency}/kyc`, avec un `insert` dans `kyc_dossiers` et un autre dans `activity_log`.
  - mesuré : au jeton du `super_admin`, `GET /api/admin/agencies/{agency}/kyc` sur une agence sans dossier en crée un ; `meta.counts.pending` de `GET /api/admin/kyc` vaut ensuite 1. Ouvrir l'onglet KYC d'une fiche ajoute donc l'agence à « À compléter ». Le filtre `missing` des agences, lui, ne change pas : il prend aussi les dossiers `pending` (lu).
  - `AgencySetupStatus` évite déjà cette fonction, avec ce motif écrit : « une lecture n'écrit rien » (lu, l. 26-28).
  - Établi comment : lu, puis mesuré. Limite : le balayage ne lit pas les routes à paramètre non rempli.
- Piste : faire lire les deux `GET` sans créer (dossier existant, ou un dossier `pending` non enregistré rendu sous la même forme, `id` nul), et garder la création pour l'envoi et la soumission. Garde : le balayage d'impersonation rougit sur toute écriture hors `personal_access_tokens`.
- Mesure (2026-12-23, 38edf825f, mesureur) : relu `KycWorkflowService::dossierForAgency` et ses appelants, inchangés ; tests temporaires (retirés, charge 14,23 / 10,60 / 7,50 sur 8 cœurs) : session ouverte sur un admin d'agence sans dossier, `GET /api/agencies/{agency}/kyc` → 200, dossiers 0 → 1, activité `created` au nom de la cible, `impersonator_id` renseigné ; `ImpersonationReadSweepTest` copié avec une écoute SQL → 186 lectures, cette seule route écrit hors `personal_access_tokens` (`kyc_dossiers`, `activity_log`) ; au jeton du `super_admin`, la même lecture côté console → `meta.counts.pending` de 1 à 2 → le constat tient. Une précision que la piste ne tranche pas : `Admin\KycController::agency` passe le dossier à `PersonalDataAccessLogger::record`, qui a besoin d'un dossier enregistré. Classement : V3, le correctif décide ce que le journal des consultations garde pour une agence sans dossier, et vide la file « À compléter » des agences qui n'y entraient que par une lecture ; la route d'agence seule relèverait de A1 (ADR-0055 § 3).
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V3 : ce que journalise la console quand l'agence n'a pas de dossier ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : reproduit avant correctif : `ImpersonationReadSweepTest` doté d'une écoute SQL nomme `GET api/agencies/{agency}/kyc : kyc_dossiers` et `: activity_log`, et `KycWorkflowTest` reçoit un `id` d'une agence sans dossier → les deux `GET` passent par `readDossierForAgency`, qui ne crée rien : `id` nul, mêmes clés, aucune activité, `meta.counts.pending` inchangé, dossier né au premier envoi de pièce ; 42 tests verts sur 6 classes. Le balayage rougit désormais sur toute écriture hors `personal_access_tokens`. L'ouverture d'une agence par soi-même ouvre toujours son dossier, par une écriture.

### Quand le serveur ferme la session d'impersonation, la bannière disparaît et l'opérateur reste devant les données de la cible
- Réf : P254.02
- Statut : fait · TCK-3174
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/admin/super/ImpersonationBanner.tsx:32-49`, `takussan-web/src/hooks/useImpersonation.ts:27-46`, `takussan-web/src/app/api/impersonation/current/route.ts:31-34`
- Constat :
  - ADR-0055 § 6 : « À l'expiration, le relais efface le cookie et l'opérateur revient à la console. »
  - Le retour ne tient qu'à la minuterie de la bannière. Elle est annulée dès que la lecture courante rend `null`, et la bannière rend alors `null` sans mener nulle part (lu).
  - mesuré, test temporaire sur la bannière et `createQueryClient()` : si `current` rend 404 à la relecture de la minute, la bannière disparaît, aucune navigation n'a lieu en 15 minutes et le cache garde ce qui a été lu de la cible. Même résultat si le témoin échoit avant la minuterie. Témoin : session laissée ouverte, la minuterie mène à `/super-admin/users/42`.
  - Le cas est ordinaire : bloquer la cible, ou révoquer ses sessions, supprime le jeton. mesuré : après suppression des jetons de la cible, `GET /api/impersonation/current` → 401.
  - La page reste ensuite sans jeton ni relais : ses lectures partent sans identité (lu, `lib/api.ts:941-950`, `layout.tsx:123-124`).
  - Établi comment : lu, puis mesuré, hors navigateur réel.
- Piste : dans la bannière de `/app`, traiter le passage de « session ouverte » à « plus de session » comme une fin : retour à la fiche de la cible par un chargement complet, qui vide aussi le cache. Tests : 404 à la relecture, et témoin échu avant la minuterie.
- Mesure (2026-12-23, 38edf825f, mesureur) : relu les trois fichiers cités, inchangés ; tests temporaires (retirés, charge 10 à 14 sur 8 cœurs) : après `POST …/revoke-sessions` sur la cible, `GET /api/impersonation/current` → 401 ; bannière montée avec `createQueryClient()`, session de 10 minutes : 404 à la relecture → bannière disparue à 61 s, aucune navigation en 15 minutes, cache de la cible gardé ; témoin échu avant la minuterie → même résultat ; session laissée ouverte → navigation vers `/super-admin/users/42` → le constat tient, hors navigateur réel. La lecture sans identité qui suit n'a pas été rejouée. Classement : V2, le correctif change la sortie d'une session d'impersonation, bien que le retour à la console soit écrit (ADR-0055 § 6).
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V2 : fin d'une session d'impersonation ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : reproduit avant correctif dans `ImpersonationBanner.test.tsx`, horloge simulée : 404 à la relecture, puis témoin échu avant la minuterie → bannière disparue et aucun `window.location.assign`, les cinq autres cas verts → la bannière suit la session vue ouverte et, dès qu'elle devient nulle, revient une seule fois à `/super-admin/users/42` par un chargement complet ; un 502 ne ferme rien ; 7 tests verts. Ablation : l'effet absent est l'état d'avant, rouge sur les deux cas. Hors navigateur réel.

### Le support voit « Fermer les sessions » sur la fiche d'un opérateur, et l'API le lui refuse toujours
- Réf : P254.03
- Statut : fait · TCK-3134
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/admin/super/user-detail.tsx:557-568,799-803`, `takussan-api/app/Http/Middleware/EnsurePlatformAbility.php:33-37`, `takussan-api/app/Services/Admin/UserSupportService.php` (`guardTarget`)
- Constat :
  - ADR-0142 § 2 : « Rien de ce que la console affiche ne mène à un refus. »
  - L'API refuse au-dessous du `super_admin` toute écriture qui vise un opérateur actif (lu). `gestesDeDepannage` ne vide sa liste que si la cible est `super_admin` (lu).
  - mesuré : `gestesDeDepannage` d'une cible `viewer` ou `support` → `['revoke-sessions']`. Au jeton `support`, sur ces deux cibles, `POST …/revoke-sessions` et `DELETE …/sessions/{id}` → 403 `platform.target_is_operator`.
  - Le bouton « Fermer » de chaque session et « Débloquer » ne lisent que le geste `platform.users.support`, jamais la cible (lu). Sur un autre `super_admin`, même le `super_admin` reçoit un refus : mesuré, `DELETE …/sessions/{id}` → 409 `support.target_super_admin`.
  - Établi comment : lu, puis mesuré des deux côtés ; le rendu des boutons par session et de « Débloquer » est lu.
- Piste : une seule règle pour tous les gestes de dépannage de la fiche, sessions et déverrouillage compris : rien sur un `super_admin`, rien sur un opérateur quand le lecteur n'est pas `super_admin`. Mieux, la faire rendre par l'API, comme `can_impersonate`. Test : la table niveau du lecteur × niveau de la cible.
- Mesure (2026-12-23, 38edf825f, mesureur) : relu `gestesDeDepannage`, l'en-tête et `UserSessionsTable` dans `user-detail.tsx`, `EnsurePlatformAbility` et `guardTarget`, inchangés ; tests temporaires des deux côtés (retirés, charge 9 à 14 sur 8 cœurs) : la fiche d'une cible verrouillée, lue par un `support`, rend « Débloquer » et « Fermer la session … » sur un `viewer`, un `support` et un `super_admin`, et « Fermer toutes les sessions » sur les deux premiers ; l'API rend 403 `platform.target_is_operator` aux trois gestes sur les trois cibles ; lue par un `super_admin` sur un autre `super_admin`, la fiche rend « Débloquer » et « Fermer la session … », et l'API 409 `support.target_super_admin` ; un `super_admin` ferme les sessions d'un `viewer` ou d'un `support` (200) → le constat tient, rendu des boutons compris, qui n'était que lu. Classement : A1, ADR-0142 § 2 écrit que rien d'affiché ne mène à un refus ; le correctif tient au front, avec `fiche.operator` et `peut('super_admin')` déjà lus : aucun de ces gestes sur un `super_admin`, ni sur un opérateur pour un lecteur qui n'est pas `super_admin` ; aucun droit ne change dans l'API.
- Mesure (2026-12-23, 76a1da5c4, implementeur) : avant correctif, `fiche.test.tsx` sur la table lecteur (`support`, `super_admin`) × cible (aucun niveau, `viewer`, `support`, `super_admin`), au bureau et au téléphone : 8 cas rouges sur 16, « Fermer toutes les sessions », « Fermer la session … » ou « Débloquer » rendus là où l'API refuse → une seule règle pour les trois gestes, 42 tests verts ; quatre mutants (chaque clause de la règle, l'ancienne condition sur « Fermer » et sur « Débloquer »), tous rouges. L'API n'a pas changé.

### Un onglet chargé avant la session garde le jeton de l'opérateur sous la bannière « lecture seule »
- Réf : P254.04
- Statut : fait · TCK-3176
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/lib/api.ts:941-950`, `takussan-web/src/context/AuthContext.tsx:111-142`, `takussan-web/src/components/layout/console/BandeauDImpersonationDeConsole.tsx:60-62`
- Constat :
  - `apiRequest` ne passe par le relais que si l'appelant n'a pas de jeton (`!token && relaisImpersonationActif()`, lu). mesuré, test temporaire : témoin posé et jeton fourni, un `POST /api/tasks` part à l'API avec `Bearer` de l'opérateur.
  - `AuthContext` ne perd ce jeton que si la mise en page racine se rend de nouveau (lu). L'onglet où la session s'ouvre recharge la page (lu, `user-detail.tsx:543`) ; les autres onglets, non.
  - Or les cookies sont communs : dans un autre onglet de la console, le bandeau paraît en une minute au plus et propose « Ouvrir son espace », un lien de navigation interne (lu). `/app` y serait rendu en tant que la cible côté serveur, et lu ou écrit en tant que l'opérateur côté navigateur (déduit, à vérifier au navigateur).
  - Portée bornée par ADR-0144 : hors de la console, l'opérateur n'a que ses propres profils (lu).
  - Établi comment : lu ; le choix du jeton est mesuré ; le parcours entier est à vérifier.
- Piste : le témoin de session l'emporte sur le jeton de la page pour tout appel de l'espace applicatif, et le lien du bandeau charge la page en entier. Test : témoin posé et jeton fourni → le relais, sans `Authorization`.
- Mesure (2026-12-23, 38edf825f, mesureur) : relu `api.ts` (`!token && relaisImpersonationActif()`), `AuthContext` et `BandeauDImpersonationDeConsole` (`<Link href="/app">`), inchangés ; test temporaire (retiré, charge 10,03 / 10,85 / 8,19 sur 8 cœurs) : témoin posé et jeton fourni, `POST /api/tasks` part à l'API avec le `Bearer` de l'opérateur, pas au relais → le choix du jeton tient. Le parcours à deux onglets n'a pas été rejoué dans un navigateur : il reste déduit. Classement : V2, la piste change quel jeton porte chaque appel du navigateur pendant une impersonation.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V2 : jeton employé pendant une session d'impersonation ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : avant correctif, le jeton l'emporte : règle neutralisée, témoin posé et jeton fourni, `POST /api/tasks` part à `http://localhost:8002` au lieu du relais → `passeParLeRelais` décide seul, pour `apiRequest` et pour les dix `fetch` directs de fichiers (`appelDirect`), sans `Authorization` ; la console `/super-admin` garde le jeton de l'opérateur ; « Ouvrir son espace » est un vrai lien ; ablations rouges (jeton, `next/link`). 561 tests front de voisinage : 560 verts, un dialogue de `DocumentsDeLAgence` en échec sous charge 9, vert rejoué seul (29 sur 29). Parcours à deux onglets non joué au navigateur.

### 36 contrôleurs gardent une branche « console » qu'aucune route de la console n'atteint
- Réf : P254.05
- Statut : fait · TCK-3136
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Http/Controllers/Api/IntegrationController.php`, `takussan-api/app/Http/Controllers/Api/UserRoleController.php:49-64`, `takussan-api/app/Http/Controllers/Api/SettingController.php:26,93-96`, `takussan-api/app/Http/Controllers/Api/KpiConfigController.php`, et 32 autres
- Constat :
  - `agitEnConsole()` n'est vrai que sous `/api/admin` ou dans `ConsoleCourante::pendant()` (lu). `grep` : `pendant()` n'a aucun appelant dans `app/`, seulement dans les tests.
  - mesuré, `php artisan route:list --json` croisé avec `grep -rl agitEnConsole app/Http/Controllers` : 36 contrôleurs routés n'ont aucune route sous `api/admin` ; ils portent 55 appels, toujours faux.
  - TCK-3090 en nommait quelques-uns (« branches de code devenues inatteignables »), sans les retirer, et aucune piste ne les suit (mesuré : `grep` d'`agitEnConsole` et `TCK-3090` dans les pistes → l'intitulé de cet angle seulement).
  - Le risque : ces branches se lisent comme un pouvoir du super-admin sur les routes d'agence, qu'ADR-0144 a retiré.
  - Les services, policies et ressources n'ont pas été comptés : certains servent aussi la console.
  - Établi comment : mesuré pour le compte ; chaque branche reste à lire avant retrait.
- Piste : retirer ces branches contrôleur par contrôleur, avec leurs commentaires, sans changer une réponse. Garde : un test refuse `agitEnConsole()` dans un contrôleur dont aucune route n'est sous `api/admin`.
- Mesure (2026-12-23, 38edf825f, mesureur) : `php artisan route:list --json` croisé avec `grep -rl agitEnConsole app/Http/Controllers` → 42 contrôleurs, dont 36 sans aucune route sous `api/admin`, qui portent 55 appels ; les 6 autres ont au moins une route de console et restent hors du retrait ; `grep` de `pendant(` → aucun appelant dans `app/` ; `grep` de `app(…Controller::class)` et `new …Controller` → aucun des 36 n'est appelé depuis un autre code ; lu `User::agitEnConsole` et `ConsoleCourante::estActive` : faux hors de `/api/admin` → le constat tient, au compte près. Deux des 36 sont rangés sous `Api/Admin` (`BookingController`, `PropertyModerationController`) sans route de console : la garde doit juger la route, pas le dossier. Classement : A3, branches jamais atteintes, retirées en remplaçant l'appel par faux, sans changer une réponse ni un droit utilisé ; la garde ajoutée relève de A5.
- Mesure (2026-12-23, 76a1da5c4, implementeur) : `php artisan route:list --json` croisé avec les sources → toujours 36 contrôleurs sans route sous `api/admin`, 55 appels ; garde `VueConsoleHorsDeLaConsoleTest` écrite d'abord : rouge, elle nomme les 36 → branches et commentaires retirés, avec ce qui n'avait plus d'usage (`agencyFilter` de l'agenda, le code `user.no_active_agency`, le verrou consultatif des intégrations et son test, qui forçait la vue console sur une route de `/app`) ; garde verte, et 529 tests verts sur 67 classes choisies pour les contrôleurs touchés, sans autre test modifié ; ablation : une branche remise → rouge, une mention en commentaire → vert. Services, policies et ressources non touchés.

### Petites améliorations
- Réf : P254.06
- Statut : fait · TCK-3178
- Gravité : 🟢 amélioration
- Où : `takussan-api/app/Http/Controllers/Api/Admin/UserLifecycleController.php:45-63`, `takussan-api/app/Services/Admin/ImpersonationService.php:60-99`, `takussan-api/app/Services/Auth/AccountTokenRevoker.php`, `takussan-web/src/components/admin/super/ImpersonationBanner.tsx:37-46`
- Constat :
  - Bloquer un compte déjà bloqué est accepté. mesuré : deux `POST …/block` → 200 et 200, deux activités `super_admin_user_blocked` ; l'avis au compte part à chaque appel (lu). `reactivate` juge, lui, le statut sous verrou (P211.07). L'écran cache le bouton : le cas demande deux opérateurs ou deux onglets.
  - Révoquer les sessions de la cible coupe l'impersonation sans fermer sa ligne. mesuré : `ended_at` reste nul après la révocation ; le balayage la ferme ensuite en `expired`, avec une heure de fin postérieure à la coupure. Le journal et l'avis à la cible annoncent donc une consultation plus longue qu'elle ne l'a été.
  - `start` ferme les sessions précédentes hors transaction et sans verrou, et aucune unicité ne borne les sessions ouvertes par opérateur (lu). Deux ouvertures simultanées en laisseraient deux, et `stop` ne ferme que la plus récente (à vérifier).
  - La fin de la bannière se calcule sur l'horloge du poste : `Math.max(0, fin - Date.now())` (lu). Un poste en avance de plus de 15 minutes quitterait la session dès l'ouverture (déduit, à vérifier).
  - Établi comment : lu, et mesuré là où c'est écrit.
- Piste : refuser en 422 le blocage d'un compte déjà bloqué, sous verrou ; fermer la session d'impersonation avec sa propre cause quand son jeton est révoqué ; verrouiller la ligne de l'opérateur à l'ouverture ; compter la durée restante plutôt que l'heure du poste.
- Mesure (2026-12-23, 38edf825f, mesureur) : relu les fichiers cités, inchangés ; tests temporaires (retirés, charge 10 à 14 sur 8 cœurs) : deux `POST …/block` → 200 et 200, deux activités et deux avis au compte (l'avis n'était que lu) ; sessions de la cible révoquées → `ended_at` nul, puis fermeture en `expired` par le balayage, 960 s pour une session coupée aussitôt ouverte ; deux lignes ouvertes pour un même opérateur sont acceptées en base, et `stop` en laisse une ouverte (la course de deux ouvertures n'a pas été rejouée) ; bannière sur un poste dont l'horloge dépasse la fin → navigation vers la fiche dès l'ouverture (ce point était déduit) → les quatre points tiennent. Classement : V2, trois points sur quatre touchent la vie d'une session d'impersonation, dont une cause de fin neuve ; le refus du double blocage (modèle : `reactivate`, P211.07) relèverait de A1 seul, mais l'entrée ne se scinde pas ici.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V2 : ouverture et fermeture des sessions d'impersonation ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : avant correctif, cinq tests rouges : `block` sur un compte déjà bloqué → 200 au lieu de 422 ; aucune cause propre au jeton révoqué ; aucun verrou à l'ouverture ; `remaining_seconds` absent ; poste en avance de vingt minutes → `POST …/stop` dès l'ouverture → les quatre points livrés : 422 `user.already_blocked` jugé sous verrou, `token_revoked` à l'heure du geste avec un seul avis, opérateur et cible verrouillés avant la lecture des sessions, bannière sur la durée du serveur. 105 tests backend sur 15 classes et 8 tests de la bannière verts ; cinq ablations rouges. Course jugée sur l'ordre des requêtes, pas à deux processus.

## Angle 255 — Collecte et réclamations du radar

*Exploré le 2026-12-23 sur `pre-dev` 6fa1c2d58, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : ADR-0143, ADR-0077 § Décision, ADR-0081 § Décision, `RadarClaimReminders`, `RadarActivationReminders`, `ClaimLinks`, `ClaimDecline`, `AdvertiserRevocation`, `RadarClaims`, `RadarPurger`, `RadarFollowUps`, `RadarAdvertiserQueues`, `RadarOutreachWorkflow`, `RadarConsentWorkflow`, les trois services WhatsApp du radar (réponses, accusés, envoi), `RadarCrawler`, `RadarCrawlScheduler`, `RadarSnapshots`, `RadarSourceWatch`, `RadarAutoMerge`, `RadarListingIntake` et neuf des onze jobs de `app/Jobs/Radar` (`EmbedRadarListings` et `RefreshRadarDemandTargets` : seulement leurs réglages de file). Mesures : sept tests temporaires, retirés, sur la base de test (charge 3 à 5 sur 8 cœurs) ; Meta et les sites collectés sont simulés. Non relevés : la publication pour l'annonceur, le mandat, les cibles de la demande, les rapprochements et les écrans.*

*Sans défaut relevé (lu) : un passage de collecte interrompu est clos par `failed()` ou au bout de 60 minutes, un seul passage actif par site est tenu par un index unique ; un STOP exact d'un annonceur encore connu par son numéro ferme ses annonces et retire ses accords, et chaque voie d'envoi relit le refus sous verrou.*

### Un STOP reçu après la purge de 90 jours est ignoré, et le numéro redevient démarchable
- Réf : P255.01
- Statut : validé — après la purge, un STOP reçu se rattache par l'empreinte du numéro, et un lien bien signé accepte encore le refus, et lui seul ; l'empreinte ne sert qu'à enregistrer ce refus, jamais à réafficher ni à rétablir le numéro ; tests : STOP et refus par le lien après la purge, puis une nouvelle annonce du même numéro naît `do_not_contact` (ADR-0143, amendement du 2026-12-23)
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Radar/Whatsapp/RadarWhatsappInbox.php:108-112`, `takussan-api/app/Services/Radar/RadarPurger.php:403-443`, `takussan-api/app/Services/Radar/ClaimLinks.php:87-92`, `takussan-api/app/Services/Radar/RadarAdvertiserDirectory.php:56-63`
- Constat :
  - La purge vide `phone` d'un annonceur contacté dont toutes les annonces sont purgées, et garde sa ligne et son empreinte `phone_hmac` (lu). Le webhook ne cherche l'annonceur que par `phone`, jamais par l'empreinte (lu).
  - mesuré, test temporaire : annonceur contacté par l'API, annonce purgée à son échéance, puis « STOP » en réponse au message → webhook 200, `do_not_contact_at` nul. Le refus depuis le lien, encore dans ses 30 jours, → 410 `radar.claim.revoked`, sans rien enregistrer.
  - mesuré, à la suite : `refusedAmong()` de ce numéro → aucun ; `findOrCreate()`, ce que fait la prochaine annonce extraite, rend son numéro à la ligne. Rien n'empêche de le recontacter.
  - `privacy.ts` § 6 et le texte des messages promettent l'effet du STOP, sans limite de temps (lu). Le `context.id` du message reçu désigne pourtant encore l'annonceur (lu : `radar_outreaches.provider_message_id` n'est pas purgé).
  - Établi comment : lu, puis mesuré.
- Piste : dans le webhook, chercher aussi par les empreintes (`RadarPhone::hmacs()`), et accepter le refus depuis un lien bien signé même quand le numéro est purgé. Tests : STOP et refus par le lien après la purge, puis une nouvelle annonce du même numéro naît `do_not_contact`.
- Mesure (2026-12-23, 9cea0e286, mesureur) : relu `RadarWhatsappInbox::record()`, `RadarPurger::clearAdvertisers()`, `ClaimLinks::revoked()`, inchangés ; test temporaire (retiré, charge 6 à 11 sur 8 cœurs) : annonce échue, `radar:purge`, puis « STOP » en réponse → webhook 200, `do_not_contact_at` nul ; refus par le lien → 410 `radar.claim.revoked`, rien d'enregistré ; `refusedAmong()` → aucun ; `findOrCreate()` rend le numéro à la même ligne, sans refus ; l'empreinte et le `provider_message_id` du message restent en base après la purge → le constat tient en entier. Classement : V3, l'opposition est promise par `privacy.ts`, mais le correctif change l'usage de données gardées après effacement (empreinte, lien d'un annonceur purgé) ; dans le doute, au porteur.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V3 : retrouver par son empreinte une personne dont le numéro est effacé, et lui rouvrir un lien ».

### Une réponse reçue après l'accord n'entre dans aucune file et ne bloque pas la relance suivante
- Réf : P255.02
- Statut : validé — une réponse reçue après l'accord entre dans « Réponses à lire » et bloque tout envoi à cet annonceur tant qu'elle n'est pas tranchée ; elle se juge sur elle-même, par deux colonnes ajoutées à `radar_consents` (tranchée le, par qui) ; une réponse qui cite une relance, ou un accord envoyé à la main, se rattache au message d'accord ; le `support` a deux issues, « Lue, sans suite », qui rouvre les envois, et « STOP », qui applique `AdvertiserRevocation` ; un refus clair se tranche en STOP ; tests : les deux parcours mesurés, file et verrou compris (ADR-0143, amendement du 2026-12-23)
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Radar/Whatsapp/RadarWhatsappInbox.php:124-127,199-214`, `takussan-api/app/Services/Radar/RadarOutreachWorkflow.php:236-244`, `takussan-api/app/Services/Radar/RadarFollowUps.php:73-80`, `takussan-api/app/Services/Radar/RadarConsentWorkflow.php:154`
- Constat :
  - ADR-0081 § 2 : rien ne part tant qu'une réponse reçue par l'API n'est pas tranchée. ADR-0143 § 3 le reprend pour la relance de réclamation.
  - La réponse se rattache à un message d'accord, qui a déjà son issue finale. Or le verrou et la file « Réponses à lire » ne comptent que les messages sans issue, et `recordOutcome()` refuse un message à issue finale (lu) : l'opérateur ne peut donc pas trancher cette réponse.
  - mesuré, test temporaire, accord envoyé par l'API puis relance par l'API : « Non merci, retirez mes annonces » est enregistré ; la file `replied` ne contient pas l'annonceur ; huit jours après, l'aperçu ne bloque rien et la seconde relance part (201).
  - mesuré, même parcours avec un accord envoyé à la main : la réponse n'est pas enregistrée du tout, et le webhook rend 200. `target()` ne lit pas `radar_claim_reminders` (lu).
  - Seul le texte « STOP » exact échappe au défaut (lu).
  - Portée : il faut le numéro du radar branché sur l'API. La relance par l'API attend en plus son gabarit (`templates['reclamation.v1']` vide). Le cas d'une réponse tardive au message d'accord lui-même suit le même code (lu).
  - Connu à la livraison de TCK-3063 (« Écarts » : « donc hors du verrou d'ADR-0081 »), suivi par aucune piste (mesuré : `grep` dans le fichier et l'archive).
  - Établi comment : lu, puis mesuré.
- Piste : juger « non tranchée » sur la réponse elle-même et non sur l'issue de son message, avec un geste pour la trancher après un accord ; rattacher aussi une réponse par l'identifiant d'une relance. Tests : les deux parcours mesurés, file et verrou compris.
- Mesure (2026-12-23, 9cea0e286, mesureur) : relu `RadarOutreachWorkflow::replyPending()` et `RadarFollowUps::pendingReplies()` : tous deux exigent un message sans issue ; test temporaire (retiré, charge 6 à 11 sur 8 cœurs) : accord confirmé et relance posés en base, « Non merci, retirez mes annonces » reçu en réponse à la relance → réponse enregistrée sur le message d'accord, absente de la file `replied`, issue `refused` → 409 `radar.outreach.outcome_final`, huit jours après aperçu sans blocage et relance (manuelle ici) → 201 ; même parcours avec un accord envoyé à la main → webhook 200, aucune réponse enregistrée → le constat tient. Le défaut vaut donc aussi pour une relance manuelle après un accord par l'API. Classement : V7, le verrou est écrit (ADR-0081 § 2, ADR-0143 § 3), mais le poser seul bloquerait l'annonceur sans issue : il faut un geste de console neuf.
- Mesure (2026-12-23, 9d55e4841, delegue) : relu l'entrée et la `Mesure` du mesureur, `RadarWhatsappInbox::record()` et `target()`, `RadarOutreachWorkflow::replyPending()`, `RadarFollowUps::pendingReplies()`, `RadarConsentWorkflow::recordOutcome()`, ADR-0081 § 2 et § 5, ADR-0143 § 3, la livraison de TCK-3063, et les routes du radar ; aucun test lancé → le constat tient par lecture : après un accord, aucune route ne tranche une réponse, et le seul retrait est `POST …/advertisers/{advertiser}/revoke`, réservé au `super_admin` ; le verrou posé seul fermerait l'annonceur sans issue. La suite d'un refus reçu après l'accord touche V3 (retrait d'un accord et de ce qu'il a permis de publier), que le mesureur n'avait pas cité. Recommandation : juger « non tranchée » sur la réponse elle-même, par deux colonnes ajoutées à `radar_consents` (tranchée le, par qui), lues par le verrou, la file « Réponses à lire » et l'état de la fiche ; rattacher au message d'accord une réponse qui cite l'identifiant d'une relance de réclamation, et une réponse à un accord envoyé à la main ; offrir au `support` deux issues sur cette réponse, « Lue, sans suite », qui rouvre les envois, et « STOP », qui applique `AdvertiserRevocation` comme le STOP posé avant l'accord ; c'est ce qui rend vrai le verrou déjà écrit sans créer de nouvelle règle d'envoi. Il manque la décision du porteur sur ce geste de console neuf, et sur un « non » qui n'est pas un STOP : retirer l'accord et garder l'annonceur joignable, ou le traiter comme un STOP (recommandé : comme un STOP, le plus protecteur).
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V7 : un geste neuf pour trancher une réponse reçue après l'accord ».

### La relance promet un lien valable jusqu'à une date, et la purge le coupe avant
- Réf : P255.03
- Statut : validé — la relance annonce la plus proche des deux dates, échéance du lien ou purge de l'annonce, et la durée de conservation ne change pas ; test : aucune relance n'annonce une date postérieure à la purge (ADR-0143, amendement du 2026-12-23)
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Radar/RadarPurger.php:203-211,436`, `takussan-api/app/Services/Radar/ClaimLinks.php:87-92`, `takussan-api/app/Services/Radar/RadarClaimReminders.php:88-109`, `takussan-api/resources/radar/clauses/reclamation.v1.fr.md`
- Constat :
  - Une annonce se purge 90 jours après sa saisie, même `consented` : seules `published` et `purged` sont exclues (lu). Le lien, lui, vaut 30 jours depuis le message d'accord. Un message envoyé après le 60e jour porte donc un lien qui meurt avant sa date.
  - mesuré, test temporaire : relance envoyée le 30 novembre, texte « valable jusqu'au 20 décembre », annonce échue le 2 décembre. Après la purge du 2 : annonce `purged`, numéro effacé, et la page du lien → 410 `radar.claim.revoked`.
  - La page dit alors « Il a été désactivé » (lu, `radarClaim.revokedDescription`) à une personne qui a donné son accord et n'a rien refusé.
  - L'accord prouvé est perdu : ni l'annonceur ni le `super_admin` ne peuvent plus publier l'annonce, dont le contenu est effacé (lu).
  - La date de 90 jours est promise par `privacy.ts` § 6 : la purge suit sa règle, c'est la date annoncée qui est fausse.
  - Établi comment : lu, puis mesuré.
- Piste : au choix du porteur, soit l'échéance annoncée et celle du lien deviennent la plus proche des deux dates, soit une annonce couverte par un accord valide attend la fin de son lien, avec `privacy.ts` mis à jour. Test : aucune relance n'annonce une date postérieure à la purge.
- Mesure (2026-12-23, 9cea0e286, mesureur) : relu `RadarPurger::dueListings()` (seules `published` et `purged` exclues) et `RadarClaimReminders::text()` (échéance du lien seule, `purge_at` jamais lu) ; test temporaire (retiré, charge 6 à 11 sur 8 cœurs) : relance du 30 novembre, texte « 20 décembre 2026 », annonce échue le 2 décembre, `radar:purge` → annonce `purged`, numéro nul, page du lien → 410 `radar.claim.revoked` → le constat tient. Classement : V3, une des deux options allonge la conservation et change `privacy.ts` ; l'autre change la date annoncée, qu'ADR-0143 § 2 fixe à celle du lien (V7).
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V3 : durée de conservation des annonces, ou date promise à l'annonceur, au choix du porteur ».

### Relire N annonces d'un site fait environ N²/2 passages sur la file `default`
- Réf : P255.04
- Statut : fait · TCK-3117 — reste : étaler de même les annonces neuves d'un passage (`ExtractRadarListing`, file `ai`)
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Radar/Crawl/RadarCrawler.php:343-352`, `takussan-api/app/Jobs/Radar/RefreshRadarListing.php:122-129`, `takussan-api/app/Services/Radar/UrlFetcher.php` (`hold`), `deploy/takussan/compose.api.yml:154`
- Constat :
  - Un passage par sitemap met jusqu'à 300 relectures en file d'un coup, sans délai entre elles. Une seule lecture par domaine est permise toutes les 5 s ; les autres jobs se relâchent tous du même délai et reviennent ensemble (lu).
  - mesuré, test temporaire, file `database`, un worker, horloge simulée : 10 relectures → 55 passages ; 20 → 210 ; 40 → 820, pour 10, 20 et 40 pages lues. La suite est N(N+1)/2.
  - déduit : 300 relectures feraient environ 45 000 passages en 25 minutes, à vérifier. Le worker qui les porte lit `notifications-urgent,default` : les autres jobs de `default` attendent derrière.
  - Même forme pour les annonces neuves (200 par passage) : `ExtractRadarListing` se relâche du même délai sur la file `ai`, avec une écriture en base à chaque report (lu, non mesuré).
  - Portée : les sources sont éteintes par défaut, et le sitemap ne concerne qu'Expat-Dakar (lu).
  - Établi comment : lu ; la progression est mesurée, l'extrapolation est déduite.
- Piste : étaler les jobs à la mise en file (rang × délai du domaine), ou enchaîner les relectures d'un même site. Test : pour N relectures, le nombre de passages reste proche de N.
- Mesure (2026-12-23, 9cea0e286, mesureur) : relu `RadarCrawler` (`RefreshRadarListing::dispatch()` en boucle, sans délai) et `UrlFetcher::hold()` ; test temporaire (retiré, charge 6 à 11 sur 8 cœurs), file `database`, un worker, horloge simulée, pages servies en 404 : 10 relectures → 55 passages, 20 → 210, 40 → 820 ; les 40 mêmes mises en file avec un délai de rang × 5 s → 40 passages, pour la même durée simulée (195 s) → le constat tient, et l'étalement le corrige. Les 300 relectures n'ont pas été jouées ; `ExtractRadarListing` se relâche de même (lu, non mesuré). Classement : A2, moins de passages sans changer ce qui est lu : dans `RadarCrawler`, donner à chaque relecture un délai de rang × `radar.fetch.min_delay_seconds` ; 300 × 5 s = 25 min, sous la fenêtre de 6 h du job. Les annonces neuves, sur la file `ai`, restent hors de ce correctif.
- Mesure (2026-12-23, 9d55e4841, implementeur) : test écrit avant le correctif, vraie file `database`, worker qui regarde une file vide toutes les 3 s, 40 relectures → 860 passages, pages instantanées ou de 2 s. Avec le délai de rang × 5 s proposé → 213 et 370 : le créneau se compte depuis la fin de la lecture, et le retard s'accumule. Avec rang × 10 s → 41 et 42, chaque annonce lue. `RadarSitemapCrawlTest` : 22 verts ; sans le délai, les 2 cas neufs rouges.

### Une relance que Meta n'a pas remise reste « acceptée » et consomme une des deux relances permises
- Réf : P255.05
- Statut : fait · TCK-3119 — reste : le rapprochement d'une relance ambiguë, sans identifiant, par un jeton commité avant l'appel (amendement d'ADR-0081), et le choix de rendre ou non une relance non remise
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Radar/Whatsapp/RadarWhatsappReceipts.php:95-144`, `takussan-api/app/Services/Radar/RadarClaimReminders.php:307-326`
- Constat :
  - Les accusés de livraison ne se rapprochent que de `radar_outreaches` ; `radar_claim_reminders` n'est jamais lue (lu). Le jeton opaque envoyé avec la relance est tiré au hasard et n'est écrit nulle part : une relance ambiguë ne se rapprochera donc jamais (lu).
  - mesuré, test temporaire : relance par l'API, puis accusé `failed` (code 131026) sur son identifiant → webhook 200, `provider_status` toujours `accepted`, compteur « 1 sur 2 », prochaine possible sept jours plus tard.
  - Portée : ce canal est fermé tant que le gabarit `reclamation.v1` n'a pas de nom (lu, `config/radar_whatsapp.php`). Le défaut apparaîtra le jour de son ouverture.
  - Établi comment : lu, puis mesuré.
- Piste : étendre la lecture des accusés aux relances, garder le jeton sur la ligne, et montrer l'échec sur la fiche. Que l'échec rende ou non la relance est un choix à écrire. À faire avant l'action de déploiement du gabarit.
- Mesure (2026-12-23, 9cea0e286, mesureur) : relu `RadarWhatsappReceipts::apply()` (ne cherche que dans `radar_outreaches`), `RadarClaimReminders::dispatch()` (jeton tiré au hasard, écrit nulle part) et la migration de `radar_claim_reminders` (ni colonne de jeton, ni code d'erreur) ; test temporaire (retiré, charge 6 à 11 sur 8 cœurs) : relance par l'API, puis accusé `failed` 131026 sur son identifiant, remis au service des accusés → reçu 1, appliqué 0, `provider_status` toujours `accepted`, compteur 1 sur 2, prochaine possible sept jours après → le constat tient ; canal toujours fermé (`templates['reclamation.v1']` vide). Classement : V4 additif (jeton, code d'erreur), et V7 : décider si un échec rend la relance.
- Mesure (2026-12-23, 9d55e4841, delegue) : relu l'entrée et la `Mesure` du mesureur, `RadarWhatsappReceipts::apply()`, `RadarClaimReminders::dispatch()`, `RadarWhatsappOutreach`, la migration de `radar_claim_reminders`, `HistoriqueMessages.tsx`, `reponses.ts`, ADR-0143 § 4 et § 5, l'amendement d'ADR-0081 sur le jeton, TCK-2427, TCK-2437 et TCK-2444 ; aucun test lancé → le constat tient par lecture ; l'amendement d'ADR-0081 veut le jeton commité avant l'appel et écarte de l'écrire après, or une relance n'a pas de ligne avant son envoi : le cas ambigu demande une conception à part. Délégation : V4, V7, la part validée ajoute une colonne nullable, avec un `down()` qui la retire, sur le modèle de `provider_error_code` (TCK-2444) ; l'échec qui compte toujours est la règle en vigueur, et suit TCK-2427 (`failed` garde `sent_at`, défaire l'envoi rouvrirait un double envoi) et TCK-2444 (« Un échec reste un message envoyé dont l'opérateur juge la suite ») ; les libellés de remise existent déjà ; le canal est encore fermé, et le tout se défait en un commit.
- Mesure (2026-12-23, 4c33ff331, implementeur) : tests écrits avant le correctif : accusé `failed` 131026 sur l'identifiant d'une relance → `provider_status` toujours `accepted`, sans code ; historique de la fiche sans état de remise → la relance suit l'accusé, sans jamais reculer, avec son code au journal et sur la fiche, et compte toujours 1 sur 2. `RadarWhatsappReceiptTest` : 25 verts, `RelanceReclamation.test.tsx` : 15 verts ; ablations du filtre de canal et de la garde `failed` de la ressource : 2 et 1 rouges.

### Une écriture qui échoue après l'envoi laisse partir la même relance deux fois
- Réf : P255.06
- Statut : fait · TCK-3115
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Radar/RadarClaimReminders.php:126-175`, à comparer à `takussan-api/app/Services/Radar/Whatsapp/RadarWhatsappOutreach.php:74-89`
- Constat :
  - L'appel à Meta se fait dans la transaction, avant l'écriture de la relance. Si l'écriture lève, tout est défait et rien ne dit que le message est parti, hors une ligne de journal applicatif (lu).
  - mesuré, test temporaire, exception forcée à la création de la ligne : premier envoi → 500, aucune relance en base ; second clic → 201 ; Meta a reçu deux messages.
  - ADR-0081 § 3 traite ce cas pour le message d'accord : il est marqué envoyé et ambigu. ADR-0143 § 5 demande les mêmes verrous.
  - Écart assumé à la livraison de TCK-3063, parce que le canal est fermé (lu) ; aucune piste ne le suit.
  - Établi comment : lu, puis mesuré.
- Piste : reprendre le repli de `RadarWhatsappOutreach::send()` : marquer la relance envoyée et ambiguë, sans rappeler Meta. Test : écriture défaite après l'envoi → une ligne, un seul appel.
- Mesure (2026-12-23, 9cea0e286, mesureur) : relu `RadarClaimReminders::send()` (appel à Meta dans la transaction, aucun repli) et `RadarWhatsappOutreach::send()` (repli après une écriture défaite) ; test temporaire (retiré, charge 6 à 11 sur 8 cœurs), exception forcée à la première création de la ligne → 500 et aucune relance en base, second envoi → 201, une ligne, deux appels à Meta → le constat tient ; canal encore fermé, et l'écart est écrit dans la livraison de TCK-3063. Classement : A1, ADR-0081 § 3 écrit le comportement (écriture défaite après l'acceptation : marqué envoyé, ambigu, avec l'identifiant de Meta, sans le rappeler) et ADR-0143 § 5 l'étend à la relance ; les colonnes existent, aucune migration.
- Mesure (2026-12-23, 9d55e4841, implementeur) : test écrit avant le correctif, écriture défaite une fois après l'envoi → 500 au lieu de 201, que Meta ait accepté ou rendu un 5xx → la relance partie est gardée `ambiguous`, avec l'identifiant de Meta, un seul appel ; le second clic rend `too_soon`. Une erreur venue après la validation rend la relance écrite sans la doubler. `RadarClaimReminderTest` : 22 verts ; ablations du statut `ambiguous` et de la relecture : 1 rouge chacune.

### Le support peut relancer un annonceur qui a déjà réclamé ses annonces
- Réf : P255.07
- Statut : fait · TCK-3121
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Radar/RadarAdvertiserQueues.php:64-67`, `takussan-api/app/Services/Radar/RadarClaimReminders.php:198-224`, `takussan-api/app/Services/Radar/RadarClaims.php:644-661`
- Constat :
  - Une annonce réclamée reste `consented`, sans motif, jusqu'à sa publication par le job. La file « Accord reçu » ne regarde que cela, pas la preuve `otp` de l'annonceur (lu).
  - mesuré, test temporaire, accord `otp` posé sur le message : la page du lien rend 0 annonce à réclamer et 1 « en cours de publication » ; l'aperçu de la relance ne bloque rien et l'envoi → 201.
  - La personne reçoit donc « ouvrez votre lien » alors qu'elle vient de le faire.
  - Portée : d'ordinaire quelques minutes, au plus la fenêtre du job (7 h, lu), qui attend la lecture des photos.
  - Établi comment : lu, puis mesuré.
- Piste : retirer de la relance les annonces déjà couvertes par une preuve `otp` (`RadarConsentCoverage::coveredByOtpOf()` existe), et refuser `nothing_to_claim` s'il n'en reste aucune. Test : après une réclamation, avant la publication.
- Mesure (2026-12-23, 9cea0e286, mesureur) : relu `RadarAdvertiserQueues` (file « Accord reçu » : accord valide et annonce `consented` sans motif) et `RadarClaims::claimable()` ; test temporaire (retiré, charge 6 à 11 sur 8 cœurs), preuve `otp` confirmée posée sur le message → page du lien : 0 annonce à réclamer, 1 en cours de publication ; aperçu de la relance sans blocage, envoi → 201 → le constat tient. Classement : V7, ADR-0143 § 3 permet la relance dès qu'une annonce consentie n'est pas publiée, ce qui est le cas ici ; seul le docblock de `RadarClaimReminders` parle d'annonces « pas réclamées » : resserrer la règle est un choix, dans le doute au porteur.
- Mesure (2026-12-23, 9d55e4841, delegue) : relu l'entrée et la `Mesure` du mesureur, `RadarClaimReminders::blocking()`, `RadarAdvertiserQueues`, `RadarClaims::claimable()` et `publishing()`, `RadarConsentCoverage::coveredByOtpOf()`, `PublishClaimedRadarListings::failed()`, `RelanceReclamation.tsx`, ADR-0143, TCK-3063 et `docs/features.md:1407` ; aucun test lancé → le constat tient par lecture ; si la publication abandonne, `failed()` pose un motif et l'annonce passe dans « À reprendre » : le refus ne laisse personne sans suite ; le libellé actuel de `nothing_to_claim` serait faux dans ce cas, il se complète. Délégation : V7, TCK-3063 donne le but du geste (« si l'annonceur ne réclame pas ses annonces par son lien ») et ADR-0143 le même contexte ; son § 3 pose des conditions nécessaires (« Permise seulement si »), et TCK-3063 y a déjà ajouté ce même refus `nothing_to_claim` sans amendement ; la page du lien applique déjà la règle (TCK-2390) ; le changement n'ôte qu'un envoi sans objet et se défait en un commit.
- Mesure (2026-12-23, 4c33ff331, implementeur) : test écrit avant le correctif, preuve `otp` posée sur le message : aperçu sans blocage et envoi 201 → les deux rendent `nothing_to_claim` tant que rien d'autre n'est à réclamer ; une annonce consentie non réclamée de plus → 201 ; la file « Accord reçu » garde l'annonceur. `RadarClaimReminderTest` : 20 verts ; ablations du motif ignoré et du refus dès la première annonce réclamée : 1 rouge chacune.

### Petites améliorations
- Réf : P255.08
- Statut : validé — le reste de TCK-3123 : le texte des relances de réclamation s'efface au même moment que celui du message d'accord ; test : après le passage qui vide l'accord, aucune relance de l'annonceur ne garde son texte
- Gravité : 🟢 amélioration
- Où : `takussan-api/app/Jobs/Radar/PublishClaimedRadarListings.php:72-81`, `takussan-api/app/Services/Radar/RadarPurger.php`, `takussan-api/app/Services/Radar/RadarListingIntake.php:221-245`
- Constat :
  - `PublishClaimedRadarListings` a une fenêtre de reprise de 7 h et aucun `backoff()`, à la différence des cinq autres jobs du radar qui ont une fenêtre (mesuré : `grep` de `function retryUntil` et `function backoff` dans `app/Jobs/Radar`). Ses voisins écrivent pourquoi il en faut un : le worker n'a pas de délai par défaut. Une erreur imprévue durable le rejouerait en boucle sur `default` (déduit, à vérifier).
  - La purge n'efface jamais `radar_claim_reminders.message` (mesuré : `grep` de `ClaimReminder` dans `RadarPurger.php` → rien), alors qu'elle vide le texte du message d'accord avec sa preuve. Ce texte ne contient ni nom ni numéro, seulement le lien personnel (lu).
  - La même annonce saisie avec et sans `www.` donne deux URL canoniques (mesuré : `canonicalUrl()` d'`https://www.expat-dakar.com/annonce/x-1` et d'`https://expat-dakar.com/annonce/x-1`), donc deux empreintes, deux fiches et deux extractions (lu). Que le site serve les deux adresses reste à vérifier.
  - Établi comment : lu, et mesuré là où c'est écrit.
- Piste : poser le même `backoff()` que les voisins ; vider le texte des relances en même temps que celui de leur message d'accord ; replier `www.` pour les seuls hôtes que les adaptateurs déclarent, sans rendre méconnaissables les empreintes déjà écrites.
- Mesure (2026-12-23, 9cea0e286, mesureur) : trois points relus et mesurés, test temporaire (retiré, charge 6 à 11 sur 8 cœurs) : (1) `PublishClaimedRadarListings` a `retryUntil()` sans `backoff()`, les cinq autres jobs à fenêtre l'ont ; une panne durable forcée, avec un worker sans délai → 25 exécutions sur 25 essais sans que l'horloge avance, job toujours en file, malgré trois essais au plus (ce point était déduit) ; (2) après un refus par le lien puis `radar:purge`, le texte de la relance reste ; celui de l'accord reste aussi tant que sa preuve est gardée, et il est vidé au passage joué 1 200 jours plus tard, pas celui de la relance ; (3) `canonicalUrl()` rend deux URL avec et sans `www.`, et l'adaptateur d'Expat-Dakar déclare les deux hôtes ; que le site serve les deux n'a pas été vérifié → les trois points tiennent. Classement : V3 pour le point 2 ; le point 1 relèverait de A1 seul (motif écrit dans `PrepareRadarListingPhotos`), mais l'entrée ne se scinde pas ici.
- Mesure (2026-12-23, 9d55e4841, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; points 1 et 3 seulement, le point 2 touche à des données personnelles et reste au porteur ; statut précédent : « retenu · à valider — V3 : effacement du texte des relances, qui porte un lien personnel ».
- Mesure (2026-12-23, 4c33ff331, implementeur) : tests écrits avant le correctif : erreur imprévue durable → job remis en file sans attente ; même annonce d'Expat-Dakar avec et sans `www.` → deux fiches, à la saisie comme à la collecte → reprises à 10, 60 puis 300 s ; une seule fiche, les empreintes déjà écrites restent reconnues sous les deux formes et ne changent pas ; la page se lit à l'hôte saisi. `PublishClaimedRadarListingsTest`, `RadarListingStoreTest`, `RadarCrawlTest` et `RadarSitemapCrawlTest` verts ; six ablations, au moins 1 rouge chacune.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « fait · TCK-3123 — reste : (2) V3, l'effacement du texte des relances de réclamation, au porteur ».

## Angle 256 — Référencement et pages de lieu

*Exploré le 2026-12-23 sur `pre-dev` 4c33ff331, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : ADR-0141, TCK-3021, TCK-3022, TCK-3026 et TCK-3028 ; côté API, `app/Services/Places` (sauf `BrouillonDeTexteDeLieu`), `app/Services/Seo`, `PublicPlaceController`, `AdminPlaceTextController`, `GeoNeighborhoodModeration`, `EtatPublicDuBien`, `PropertyPublicCacheObserver` et les deux jobs de notification ; côté front, les pages `/places`, la fiche publique, la liste, `proxy.ts`, `robots.ts`, les sources du sitemap, `canonique.ts`, `alternates.ts`, `fil-d-ariane*.ts` et `jsonld-lieu.ts`. Mesures : trois tests PHP et un test vitest temporaires, retirés, sur la base de test (charge 4 à 5 sur 8 cœurs) ; API doublée dans le test du front. Limites : aucun appel à IndexNow n'a été joué, même simulé ; aucune page n'a été servie par un serveur Next ; la base de dev n'a aucun texte de lieu ni aucune location à la nuit publiée. Non relevés : le calcul de l'indice des prix, le contenu des guides, les pages d'agence et d'agent au-delà de leur métadonnée.*

*Sans défaut relevé (lu) : la fiche d'un brouillon, d'un bien privé, de test ou en attente rend 404 (mesuré) ; la canonique et les `hreflang` d'une page de lieu dérivent du même chemin ; les seuils d'indexation ne sont écrits que dans l'API ; l'hôte de préproduction pose `noindex` sur toute page que voit le proxy ; un bien remis en ligne peut répondre 410 pendant 5 minutes au plus, limite déjà écrite dans TCK-3022.*

### Un lieu dont seul le texte anglais est publié est annoncé au sitemap en trois langues, alors que deux de ses pages sont en `noindex`
- Réf : P256.01
- Statut : fait · TCK-3124
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Http/Controllers/Public/PublicPlaceController.php:75-150`, `takussan-api/app/Http/Controllers/Public/PublicPlaceController.php:178-210`, `takussan-api/app/Models/PlaceText.php:122-133`, `takussan-web/src/lib/sources-du-sitemap.ts` (source `quartiers-et-villes`)
- Constat :
  - L'énumération du sitemap compte un texte publié dans n'importe quelle langue. La page, elle, ne compte que le texte servi dans sa langue : la sienne, sinon le français (lu). Un texte anglais seul ne sert donc que `/en`.
  - mesuré, test temporaire, quartier sans annonce avec un seul texte publié, en `en` : `GET /api/public/places` rend le quartier avec `text_locales: ["en"]` ; sa page rend `indexable` à `false` en `fr`, `true` en `en`, `false` en `wo`.
  - Le front ne lit pas `text_locales` : il écrit trois URL par lieu, avec leurs `hreflang` (lu). `/fr` et `/wo` sont donc annoncées, puis déclarées `noindex, follow`.
  - Même écart dans la ville : lue en français, elle donne ce quartier pour indexable (mesuré) et pose sa tuile parmi les quartiers qui ont une page (lu).
  - TCK-3021 : « le sitemap ne liste que des pages indexables ».
  - Portée : un lieu sous 3 annonces, dont le texte anglais est publié avant le français, ou dont le français est repassé en brouillon par une modification. La base de dev n'a aucun texte (mesuré : `select locale, count(*) from place_texts` → vide).
  - Établi comment : lu, puis mesuré ; la sortie du sitemap du front est lue, pas jouée.
- Piste : une seule règle de « texte qui rend la page indexable », par langue, pour la page, le sitemap et les tuiles. Soit l'API énumère les langues indexables de chaque lieu et le front s'y limite (`PageIndexable.langues` existe, les guides s'en servent), `hreflang` de la page compris ; soit seul un texte français compte. Test : texte `en` seul → le sitemap n'annonce que des pages dont `indexable` est vrai.
- Mesure (2026-12-23, 81899178a, mesureur) : tests temporaires (retirés, charge 6 à 7 sur 8 cœurs), quartier sans annonce dont seul le texte `en` est publié : `GET /api/public/places` le rend avec `text_locales: ["en"]` ; `indexable` de sa page vaut `false` en `fr`, `true` en `en`, `false` en `wo` ; sa tuile dans la ville vaut `true` dans les trois langues ; `fichiersDuSitemap()` du front, nourri de cette réponse, produit les trois URL, chacune avec `fr`, `en`, `wo` et `x-default` (ce point n'était que lu) → le constat tient en entier. Classement : V7, la règle « le sitemap ne liste que des pages indexables » est écrite (TCK-3021), mais TCK-3026 écrit aussi qu'un texte publié « toute langue » fait entrer le lieu, et la piste laisse deux issues ; la première borne le `hreflang` d'une page à qui l'ADR-0141 § 5 garde ses trois langues, la seconde n'indexe plus un lieu sur son seul texte anglais. Recommandation : la première, par langue.
- Mesure (2026-12-23, e35ef8b48, delegue) : relu `PublicPlaceController`, `PlaceText::serviPour()`, `sources-du-sitemap.ts`, `entreesLocalisees()`, `alternates.ts`, ADR-0141 § 2 et § 5, TCK-3021, TCK-3026, TCK-3028 et `docs/features.md` (référencement) ; aucun test lancé → le constat tient par lecture : la page juge par langue, l'énumération et les tuiles non ; `PageIndexable.langues` sert déjà aux guides et à l'indice ; `x-default` reste le français, comme `alternates.ts` l'écrit ; la phrase « toute langue » de TCK-3026 est une note de livraison sur la présence du lieu dans la liste, et le lieu y reste. Délégation : V7, l'issue suit des règles écrites : « en dessous : `noindex, follow`, absente du sitemap » (ADR-0141 § 2, `docs/features.md`), « le sitemap ne liste que des pages indexables » (TCK-3021), et les trois `hreflang` de la page (ADR-0141 § 5, TCK-3028), que la décision ne touche pas ; l'autre issue retirerait de l'index une page anglaise que l'ADR admet ; ni migration ni texte neuf, un commit la défait.
- Mesure (2026-12-23, 4191d88f7, implementeur) : tests écrits avant le correctif : `GET /api/public/places` ne disait pas les langues indexables, et le front annonçait un lieu au seul texte `en` sous `/fr`, `/en` et `/wo` → `indexable_locales` par lieu, jugé par la règle de la page ; le sitemap n'annonce que `/en`, les facettes gardent trois langues ; la tuile suit la langue servie. `PublicPlaceTest`, `PlaceTextTest` et `sitemap.route.test.ts` verts ; trois ablations, 1 rouge chacune.

### La recherche par un type hors liste blanche (entrepôt, garage, ferme…) s'indexe, contre l'ADR-0141
- Réf : P256.02
- Statut : fait · TCK-3126
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/lib/canonique.ts:256-261`, `takussan-web/src/lib/canonique.ts:329-356`, `takussan-web/src/app/[locale]/(public)/properties/(liste)/page.tsx:65-102`
- Constat :
  - ADR-0141 § 2 : les types `warehouse`, `factory`, `farm`, `hotel`, `resort`, `garage`, `parking`, `other` « se cherchent sur `/properties` et ne s'indexent pas ».
  - Le domaine canonique de la liste contient tous les types, et la page ne pose `noindex` que pour une liste vide, une page au-delà de la dernière ou un lieu résolu (lu).
  - mesuré, test temporaire, recherche doublée à 7 résultats : `?type=warehouse`, `?type=garage` et `?contract_type=rent&type=farm` sont chacune canoniques d'elles-mêmes, sans aucun `robots`.
  - Avec une ville résolue, la page est bien en `noindex` et vise la page du lieu (lu) : seul le type sans ville est en cause.
  - Portée : la base de dev a des biens publiés et de visibilité publique dans chacun de ces huit types, dont 38 entrepôts et 30 garages (mesuré, `SELECT` sur `published_at` et `visibility`, sans le statut ni l'agence). Ces URL ne sont pas au sitemap ; un moteur ne les trouve que par un lien.
  - Le même ADR ne dit pas ce que devient `?type=villa` ou `?contract_type=rent` sans lieu, canoniques aussi (lu).
  - Établi comment : lu, puis mesuré.
- Piste : `noindex, follow` quand le type retenu n'a pas de groupe (`groupeDuType` rend `null`), sans toucher à la recherche. Dire dans l'ADR ce que valent le contrat et le type sans lieu. Test : chaque type hors `TYPES_REGROUPES` → `noindex`.
- Mesure (2026-12-23, 81899178a, mesureur) : test temporaire sur `generateMetadata` de la liste (retiré), recherche doublée à 7 résultats : les huit types `warehouse`, `factory`, `farm`, `hotel`, `resort`, `garage`, `parking` et `other`, et `contract_type=rent&type=farm`, sont chacun canoniques d'eux-mêmes, sans `robots` ; ADR-0141 § 2 relu : ces huit types « se cherchent sur `/properties` et ne s'indexent pas » ; base de dev (`SELECT`) : 38 entrepôts et 30 garages publiés et publics → le constat tient. Classement : A1 pour le seul `noindex, follow` d'une liste dont le type retenu n'a pas de groupe (`groupeDuType` rend `null`), que l'ADR écrit mot pour mot, sans toucher à la recherche ni à la canonique ; ce que valent le contrat seul et un type regroupé sans lieu (`?contract_type=rent`, `?type=villa`, sans `robots` eux aussi), et la phrase d'ADR qui le dirait, sont une décision (V6), hors de ce classement.
- Mesure (2026-12-23, 4191d88f7, implementeur) : test écrit avant le correctif : les huit types hors groupes, seuls ou avec `contract_type=rent`, sans `robots` (8 rouges) → `noindex, follow` pour chacun, canonique inchangée, aucun `robots` pour les types regroupés. `metadata.test.ts` vert ; sans le correctif, 8 rouges. Le contrat seul et le type regroupé sans lieu restent hors de ce classement (V6).

### Le fil d'Ariane d'une location à la nuit mène à une page qui exclut ce bien
- Réf : P256.03
- Statut : fait · TCK-3128
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/lib/fil-d-ariane-quartier.ts:29-35`, à comparer à `takussan-api/app/Services/Places/CompteursDuLieu.php:40-47`
- Constat :
  - Le maillon de ville prend `rent` pour toute location, sans lire la période (lu).
  - `/places/{ville}/rent` ne liste que les locations au mois, à l'année ou sans période ; la nuit et la semaine vont à `/short-stay` (lu, une seule définition pour le compteur et la liste).
  - mesuré, test temporaire, ville dont `rent` et `short-stay` sont indexables : une location à la nuit, à la semaine ou au mois mène toujours à `/places/dakar/rent`.
  - Le visiteur d'un séjour court arrive donc sur des loyers mensuels, et le fil balisé (`BreadcrumbList`) dit la même chose aux moteurs. La page `/short-stay` ne reçoit pas ce lien.
  - Suite de P35.05, qui avait ajouté le contrat à ce lien : TCK-3028 a depuis séparé le séjour court.
  - Portée : aucune location à la nuit ou à la semaine publiée en base de dev (mesuré : 432 locations publiées, toutes au mois).
  - Établi comment : lu, puis mesuré.
- Piste : choisir le segment par la période (`daily` et `weekly` → `short-stay`), avec le repli existant vers la page de la ville. Test : pour chaque période, le lien mène à une facette qui compte ce bien.
- Mesure (2026-12-23, 81899178a, mesureur) : test temporaire de `hrefDeLaVille` (retiré), ville dont `rent` et `short-stay` sont indexables : `daily`, `weekly`, `monthly`, `yearly` et sans période rendent tous `/places/dakar/rent` ; `CompteursDuLieu::definitions()` relu : `rent` n'admet que mois, année ou période absente, `short-stay` jour et semaine ; base de dev (`SELECT`) : 432 locations publiées et publiques, toutes au mois → le constat tient, sans bien touché en dev. Classement : A1, l'ADR-0141 § 2 écrit quelle période va à quel segment et le lien garde déjà le contrat du bien (P35.05) : `daily` et `weekly` visent `short-stay`, avec le repli existant vers la page de la ville puis le libellé quand la facette n'est pas indexable, sans texte ni choix neuf.
- Mesure (2026-12-23, 4191d88f7, implementeur) : test écrit avant le correctif : `daily` et `weekly` menaient à `/places/dakar/rent` (2 rouges) → `/places/dakar/short-stay`, avec le repli vers la page de la ville puis le libellé ; mois, année et période absente restent à `/rent`, une vente à `/sale`. `jsonld-fil-d-ariane.test.tsx` vert ; sans le correctif, 2 rouges.

### Modifier un brouillon, un bien privé ou un bien de test enverrait son adresse à IndexNow
- Réf : P256.04
- Statut : validé — IndexNow n'est notifié que pour un bien en ligne après l'écriture, ou qui l'était juste avant (`Property::isOnline()`), suppression et agence suspendue comprises ; la revalidation ne change pas ; tests : brouillon, bien privé et bien de test modifiés → revalidation, aucune notification ; bien en ligne dépublié → une notification
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Observers/PropertyPublicCacheObserver.php:44-68`, `takussan-api/app/Jobs/Property/RevalidatePublicPropertyPage.php:53-61`, `takussan-api/app/Services/Seo/IndexNow.php:76-85`
- Constat :
  - L'observateur met le job en file à toute modification de bien, sans regarder si le bien est ou était en ligne. Le job revalide le front, puis notifie IndexNow de tous les slugs reçus ; ni lui ni le service ne filtrent (lu). Ce déclencheur large était juste pour vider un cache ; TCK-3021 y a branché un envoi à un tiers.
  - mesuré, test temporaire, prix modifié : brouillon, bien privé, bien de test et bien en attente rendent 404 sur la fiche publique, et chacun met en file un job qui porte son slug, comme le bien en ligne.
  - Le slug contient le titre du bien (lu, `Property::booted()`). L'adresse d'une annonce jamais publiée partirait donc aux moteurs, en trois langues, vers une page 404.
  - ADR-0141 § 4 : IndexNow est notifié « à chaque changement public d'un bien ».
  - Portée : IndexNow est éteint partout aujourd'hui, et ne part que de l'origine de production, qui n'existe pas encore (lu). Le défaut apparaîtra le jour où la clé sera posée.
  - Établi comment : mise en file mesurée ; envoi lu, non joué.
- Piste : garder la revalidation telle quelle, et ne notifier que les slugs d'un bien en ligne, ou qui vient de quitter le public (`left_public_at`, une agence suspendue ou une suppression demandent leur propre règle). Test : brouillon modifié → revalidation, aucune notification ; bien en ligne dépublié → une notification.
- Mesure (2026-12-23, 81899178a, mesureur) : test temporaire (retiré), file synchrone et service `IndexNow` doublé pour relever ce qu'on lui demande, prix modifié : brouillon, bien privé et bien de test rendent 404 sur la fiche, et le job appelle `notifierFiches` avec leur slug, comme pour le bien en ligne (l'appel au service n'était que lu ; l'envoi lui-même reste lu, non joué) ; écart : un bien au statut `pending` rend 200, et le cas « en attente » du constat, sans doute `pending_review`, n'a pas été rejoué ; l'action de déploiement de la clé est encore `a-faire` en production → le constat tient, sans effet tant qu'IndexNow est éteint. Classement : V3, le défaut porte sur ce qui est exposé à un tiers d'une annonce jamais publiée, et la piste laisse sans règle la suppression et l'agence suspendue. Recommandation : ne notifier que si le bien est en ligne après l'écriture, ou l'était avant (`Property::isOnline()`, déjà calculé pour dater `left_public_at`), à trancher avant de poser la clé.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V3 : ce qui part à un tiers sur un bien non public, et la règle des sorties du public reste à écrire ».

### Une ville homonyme garde deux pages indexables, et son ancienne adresse ne redirige pas
- Réf : P256.05
- Statut : fait · TCK-3130 — reste : une page de choix entre les villes du même nom
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/lib/places/redirections.ts:28-35`, `takussan-web/src/lib/queries/places.ts:98-107`, `takussan-web/src/app/[locale]/(public)/properties/(liste)/page.tsx:65-102`, `takussan-api/app/Services/Places/SlugPublicDeLieu.php:81-86`
- Constat :
  - Le front devine le slug d'une ville par son nom. Pour un homonyme, l'API n'a pas de page sous le slug nu : elle rend 404 pour `velingara`, et 200 pour `velingara-kolda` (lu, `PublicPlaceTest::test_une_ville_homonyme_est_suffixee_de_sa_region`).
  - mesuré, test temporaire avec cette réponse : `/properties?city=Vélingara` n'a aucune cible de redirection ; la page est canonique d'elle-même, sans `robots`.
  - Elle s'indexe donc à côté de `/places/velingara-kolda`, et mêle les biens des deux villes du même nom, puisqu'elle filtre par le texte de la ville (lu dans TCK-3028).
  - Portée : trois noms sur le référentiel (mesuré en base de dev : Dinguiraye, Missirah, Vélingara), et seulement à partir de 3 annonces publiques sous ce nom (lu, `SEUIL_VILLE_INDEXABLE`).
  - Établi comment : lu, puis mesuré avec l'API doublée.
- Piste : pour un nom porté par plusieurs villes, ne pas deviner : `noindex, follow` sur la recherche libre, sans redirection. Test : ville homonyme au-dessus du seuil → `noindex`.
- Mesure (2026-12-23, 81899178a, mesureur) : test temporaire (retiré), API doublée en 404 pour `velingara` : `cibleDeLAncienneUrl` ne demande que ce slug et rend `null` ; `/properties?city=Vélingara` est canonique d'elle-même, sans `robots` ; `test_une_ville_homonyme_est_suffixee_de_sa_region` relu (404 au slug nu, page sous `velingara-kolda`) ; base de dev (`SELECT`) : trois slugs portés par deux villes chacun (dinguiraye, missirah, velingara), et aucun bien publié et public sous ces noms → le constat tient, sans page touchée en dev ; le mélange des biens des deux villes n'a pas été rejoué. Classement : V7, l'ADR-0141 § 1 ne prévoit qu'une redirection vers un chemin unique, qui n'existe pas pour un homonyme : `noindex`, page de choix entre les deux villes ou recherche laissée à l'index est un choix ; de plus le front reçoit le même 404 pour un homonyme et pour une ville hors référentiel, qu'il faudrait distinguer. Recommandation : `noindex, follow` sans redirection, comme la piste.
- Mesure (2026-12-23, e35ef8b48, delegue) : relu `redirections.ts`, `resoudreLieuParNoms()`, `facettes.ts`, `generateMetadata` de la liste, `SlugPublicDeLieu`, ADR-0141 § 1 et § 2, TCK-3028 et `docs/features.md` (référencement) ; aucun test lancé → le constat tient par lecture : 404 au slug nu, donc `lieu` nul, donc ni `noindex` ni redirection ; un homonyme, une ville hors référentiel et une panne rendent tous `null` à la page, d'où le signal demandé à l'API. Délégation : V7, l'ADR-0141 § 2 borne l'index à une liste blanche de pages de lieu (« Rien d'autre ne s'indexe ») et son § 1 garde `/properties` pour la recherche libre : `noindex` sans redirection applique les deux, et aucune cible unique n'existe pour rediriger ; trois noms en cause, aucun bien publié sous eux en base de dev (mesure du mesureur), rien ne change pour le visiteur, un commit la défait ; la page de choix serait un parcours neuf, laissée au porteur.
- Mesure (2026-12-23, 4191d88f7, implementeur) : tests écrits avant le correctif : l’API ne disait pas qu’un nom est partagé (1 rouge), et `/properties?city=…` d’une ville homonyme n’avait aucun `robots`, avec ou sans quartier, contrat ou type (4 rouges) → `shared_name` sur le domaine des villes, `noindex, follow` sans redirection, canonique gardée ; ville hors référentiel et panne inchangées. `PropertyCitiesTest`, `facettes.test.ts` et `metadata.test.ts` verts ; trois ablations : 1, 1 et 4 rouges.

### Petites améliorations
- Réf : P256.06
- Statut : fait · TCK-3132
- Gravité : 🟢 amélioration
- Où : `takussan-api/app/Services/Geo/GeoNeighborhoodModeration.php:85-160`, `takussan-web/src/lib/jsonld-lieu.ts:46`, `takussan-web/src/components/public/lieu/PageDuLieu.tsx:345-352`, `takussan-web/src/lib/places/metadonnees-du-lieu.ts:46-48`
- Constat :
  - Une fusion de quartiers déplace le texte publié vers la cible sans notifier IndexNow, alors que publier, dépublier et modifier ce texte le font (mesuré, test temporaire : la cible sert le texte `fr`, 0 job de notification).
  - Les données structurées d'un lieu déclarent l'auteur comme une personne (`Person`). La signature par défaut d'un brouillon est « Rédaction Takussan » (lu, `AdminPlaceTextController.php:40`) ; les guides déclarent, eux, une `Organization` (lu, `src/lib/guides/jsonld-guide.ts:31`).
  - Sur une page de contrat ou de type, le chapô français s'affiche sous `/wo`, et sous `/en` sans texte anglais, sans attribut `lang` (lu). La page du lieu le pose sur son article (lu, `TexteDuLieu.tsx:80`).
  - La description d'une page de contrat ou de type est la même phrase que celle du lieu, au compte près : « 7 annonces en ligne à Mermoz : prix, quartiers et agences actives ». Elle ne nomme ni le contrat ni le type (lu, clé `places.metaDescription`).
  - Établi comment : lu, et mesuré là où c'est écrit.
- Piste : notifier les deux chemins après une fusion validée ; poser `lang={lieu.text.locale}` sur le chapô ; choisir le type de l'auteur selon la signature ; une description qui reprend le titre de la facette (texte à valider).
- Mesure (2026-12-23, 81899178a, mesureur) : tests temporaires (retirés) et lecture : (1) fusion d'un quartier dont le texte `fr` est publié : la cible sert le texte et devient indexable, 0 appel au service `IndexNow` (doublé) ; (2) `jsonLdLieu` rend `{"@type":"Person","name":"Rédaction Takussan"}`, et `jsonld-guide.ts` pose une `Organization` ; (3) sur `/places/dakar/mermoz/rent`, le chapô français n'a aucun attribut `lang`, ni sur lui ni sur un parent rendu par la page, sous `/fr`, `/en` et `/wo` ; (4) la description du lieu, du contrat et du type sort du même gabarit, alors que leurs titres diffèrent → les quatre points tiennent. Classement : V7 pour le point 4, texte à valider ; les points 1 (ADR-0141 § 4) et 3 (A4) seraient autonomes seuls, le point 2 demande comment reconnaître une signature de rédaction, le champ étant libre, mais l'entrée ne se scinde pas ici.
- Mesure (2026-12-23, e35ef8b48, delegue) : relu `GeoNeighborhoodModeration::fusionner()` et `deplacerLesTextes()`, `NotifierLaPageDuLieu`, `AdminPlaceTextController`, `jsonld-lieu.ts`, `jsonld-guide.ts`, `PageDuLieu.tsx`, `metadonnees-du-lieu.ts` et les clés `places.heading` et `places.metaDescription` des trois langues ; aucun test lancé → les quatre points tiennent par lecture ; la description actuelle annonce « quartiers et agences actives », alors que le bloc des agences n'est rendu que hors des pages de contrat et de type : la phrase retenue ne dit que le titre et le compte. Délégation : V7, le seul texte neuf assemble le titre et le compte que la page affiche déjà, sans promesse ; (1) suit l'ADR-0141 § 4 (notifier chaque publication d'un texte de lieu, et l'ancienne adresse redirige) ; (2) suit `docs/models-spec.md` § 137 (« Rédaction Takussan » ou une personne) et la forme des guides ; (3) suit ce que `TexteDuLieu` fait déjà ; le tout se défait en un commit.
- Mesure (2026-12-23, 4191d88f7, implementeur) : tests écrits avant le correctif, les quatre points reproduits : fusion sans notification (2 rouges), auteur `Person` pour la rédaction, chapô sans `lang` (3), même description pour le lieu, le contrat et le type (2) → les deux chemins notifiés après la transaction (celui d’une cible en attente, sans page, ne part pas), `Organization`, `lang` du texte, « Locations à Mermoz, Dakar : 7 annonces en ligne. » avec le singulier. `PlaceTextTest`, `PublicPlaceTest`, `AdminPlaceTextTest`, `GeoNeighborhoodModerationTest` et les trois fichiers du front verts ; six ablations, au moins 1 rouge chacune.

## Angle 257 — Qui peut lire, et gestes de la fiche

*Exploré le 2026-12-23 sur `pre-dev` 22769adbc, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : ADR-0138, ADR-0139, TCK-3006, les modules `app/Services/Lecture`, les classes `GestesDe…`, les policies et contrôleurs cités, et les écrans du bien, de la visite, de la réservation, de la facture, des tâches et des reversements. Mesures : trois fichiers de test PHP temporaires, retirés, sur la base de test (charge 4 à 5 sur 8 cœurs). Limites : aucun test du front ni navigateur, donc tout constat d'écran est lu, non joué ; aucun fournisseur de paiement n'était configuré dans les tests ; la liste des bailleurs n'a pas été comparée à leur fiche.*

*Sans défaut relevé (mesuré) : pour dix acteurs, la liste et la fiche rendent le même verdict sur 30 couples de biens, 30 de demandes de contact et 20 d'invitations.*

### Quand un bien est supprimé, l'agent parti de l'agence écrit encore sur sa visite et son état des lieux, et l'agence ne peut plus rien y faire
- Réf : P257.01
- Statut : validé — les gestes de visite et d'état des lieux lisent le bien corbeille comprise, par la même règle que si le bien était en place : l'agent parti est refusé, le personnel et le bailleur gardent leurs droits ; un bien réellement absent vaut refus ; test : chaque geste × bien en corbeille × agent parti, agent en place, administrateur, bailleur (ADR-0138, amendement du 2026-12-23)
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Policies/PropertyVisitPolicy.php:38-55`, `takussan-api/app/Policies/PropertyVisitPolicy.php:149-158`, `takussan-api/app/Policies/InventoryPolicy.php:34-49`, `takussan-api/app/Services/Visit/GestesDeLaVisite.php`, `takussan-api/app/Services/Lecture/VisitesLisibles.php`, `takussan-api/app/Services/Lecture/InventairesLisibles.php`
- Constat :
  - La lecture retrouve le bien même en corbeille ; l'écriture lit `->property`, nul sous la portée `SoftDeletes`. Sans bien, `agitPourLeBien()` se rabat sur « l'agent de la visite est moi », et l'état des lieux tient son auteur pour encore membre (lu).
  - Agent parti, bien supprimé : la visite rend 403 en lecture, mais `complete` et `no-show` rendent 200 ; l'état des lieux rend 403 en lecture, mais `PATCH` réécrit les notes (200) et `submit` le passe en `pending_signature` (200) (mesuré : test temporaire, bien supprimé par `DELETE /api/properties/{id}` → 204).
  - Personnel en place, même bien : la visite se lit (200) avec toutes ses `abilities` à faux, et `complete`, `cancel`, `no-show` rendent 403 : elle reste `confirmed`. L'état des lieux se lit, `PATCH` et `submit` rendent 403 à l'admin (mesuré, même test).
  - Témoin, bien non supprimé : 403 partout pour l'agent parti, 200 partout pour l'admin et l'agent en place (mesuré).
  - Le cas s'atteint sans contourner de garde : la suppression du bien ne refuse que les réservations confirmées et les visites à venir (voir P130.04) ; une visite passée non close et un état des lieux en brouillon y survivent (lu).
  - Établi comment : lecture des deux côtés, puis requêtes HTTP de test avec et sans suppression du bien.
- Piste : faire lire le bien aux deux policies par le même `bien()`, corbeille comprise, que les modules de lecture (ADR-0138 § 4), et traiter un bien réellement absent comme un refus. Test : chaque geste de visite et d'état des lieux × bien en corbeille × agent parti, agent en place, admin.
- Mesure (2026-12-23, 4191d88f7, mesureur) : relu `PropertyVisitPolicy::update`, `report` et `agitPourLeBien` et `InventoryPolicy::update` (tous lisent `->property`, sans corbeille), face à `VisitesLisibles::bien()` et `InventairesLisibles::bien()` (`withTrashed`) ; test temporaire (retiré, base de test, charge 4 sur 8 cœurs) par HTTP, bien supprimé par `DELETE /api/properties/{id}` (204) → agent parti, sur sa visite et son état des lieux : lecture 403, mais `complete`, `no-show`, `PATCH` et `submit` rendent 200 et la base change (`cancel` : 403) ; admin et agent en place, sur les mêmes lignes de l'agent parti : lecture 200, `abilities` toutes fausses, tous les gestes 403 ; témoin, bien en place : 403 partout pour l'agent parti, 200 pour le personnel. Précision : le personnel en place garde ses gestes si la visite est à son nom ou s'il a conduit l'état des lieux. Le constat tient. Classement : V2, fermer l'écriture à l'agent parti suit ADR-0138 § 4, mais le même correctif rouvre au personnel (et au bailleur, pour l'état des lieux) l'écriture sur un bien supprimé, et TCK-3006 a mis les règles d'écriture hors de son périmètre : ouvrir ou figer ces lignes reste à trancher.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V2 : qui écrit sur la visite et l'état des lieux d'un bien supprimé ».

### Quand un bien est supprimé, un document de son état des lieux s'ouvre à l'agent parti et se ferme au bailleur
- Réf : P257.02
- Statut : validé — qui lit l'état des lieux lit ses pièces, par la règle de lecture de la fiche porteuse, bien en corbeille compris ; l'ajout d'une pièce suit la règle d'écriture de P257.01, à livrer avec ou après elle ; test de parité entre la fiche et sa pièce
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Policies/DocumentPolicy.php:318-325`, `takussan-api/app/Policies/DocumentPolicy.php:636-655`
- Constat :
  - L'agence du document d'un état des lieux se lit par `->property?->agency_id`, nul quand le bien est en corbeille : même cause que P257.01, dans une policy que TCK-3006 a laissée hors de son périmètre (lu).
  - Bien en place : agent parti 403, bailleur 200, admin 200. Bien supprimé : agent parti **200**, bailleur **403**, alors que la fiche de l'état des lieux rend toujours 200 à ce bailleur (mesuré : `GET /api/documents/{id}`, test temporaire).
  - L'admin garde 200, mais il était ici le téléverseur : pour la pièce d'un autre auteur, à vérifier. La branche d'écriture a la même forme (lu, non jouée : à vérifier).
  - Établi comment : lecture de la policy, puis même document lu par trois comptes avant et après la suppression du bien.
- Piste : la lecture du document délègue à la règle de lecture de son porteur (`InventairesLisibles::peut`). Test de parité entre la fiche porteuse et sa pièce, bien en corbeille compris.
- Mesure (2026-12-23, 4191d88f7, mesureur) : relu `DocumentPolicy::agenceDeLaRegle` et la branche `Inventory` de la règle du porteur (toutes deux par `->property`) ; test temporaire (retiré, base de test, charge 4 sur 8 cœurs), document déposé par un tiers sur l'état des lieux conduit par l'agent, `GET /api/documents/{id}` avant puis après suppression du bien → agent parti 403 puis 200, bailleur 200 puis 403 alors que la fiche de l'état des lieux lui rend toujours 200 ; les deux « à vérifier » le sont : l'admin et l'agent en place, ni auteurs ni conducteurs, passent aussi de 200 à 403, et en écriture `DocumentPolicy::attachTo` passe de faux à vrai pour l'agent parti. Le constat tient, et il est plus large : l'agence perd la pièce. Classement : V3, le correctif change qui lit une pièce de tiers, dans une policy régie par ADR-0099 et laissée hors du périmètre de TCK-3006 ; son volet d'écriture dépend de P257.01.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V3 : qui lit et complète les pièces de l'état des lieux d'un bien supprimé ».

### Sur le bien d'un collègue, l'agent se voit offrir « Modifier », « Dupliquer » et les changements de statut, que l'API refuse tous
- Réf : P257.03
- Statut : fait · TCK-3129
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/property-dashboard/PropertyRowActions.tsx:70-76`, `takussan-web/src/components/property-dashboard/PropertyRowActions.tsx:143-166`, `takussan-web/src/components/property-dashboard/PropertyHeaderActions.tsx:66-72`, `takussan-web/src/components/property-dashboard/PropertyHeaderActions.tsx:135-152`, `takussan-web/src/components/property-dashboard/useGestesDuBien.ts`, `takussan-web/src/components/property-dashboard/PropertyDetailTabs.tsx`, `takussan-api/app/Http/Resources/PropertyResource.php:326-337`, `takussan-api/app/Policies/PropertyPolicy.php:144`
- Constat :
  - Depuis ADR-0031, le rôle d'agent n'a plus `properties.update_any`. L'écran ne lit que `properties.publish` et `properties.delete` ; il ne juge ni `update_own`, ni `update_any`, ni l'auteur du bien. Les menus et les sections « Modifier » et « Médias » sont donc rendus (lu).
  - Agent du rôle système, bien saisi par l'admin de la même agence : le bien est dans sa liste et sa fiche rend 200 ; `PATCH`, `duplicate` et `PUT …/status` (loué, indisponible, archivé, disponible) rendent tous 403 ; seule `PUT …/visibility` rend 200 (mesuré : test temporaire).
  - Les `abilities` du bien ne portent que `transfer_owner` et `request_visit` : l'écran n'a rien à lire pour bien faire (lu).
  - Établi comment : lecture des conditions de rendu, puis requêtes HTTP de test ; le rendu lui-même n'a pas été joué.
- Piste : étendre au bien le patron d'ADR-0139 : `abilities` (modifier, dupliquer, changer le statut, archiver, publier, dépublier, supprimer), policy et état compris, servies à la fiche et à la ligne de liste ; menus et sections les lisent. Tests : chaque aptitude égale au verdict du geste, et menu de l'agent sur le bien d'un collègue.
- Mesure (2026-12-23, 4191d88f7, mesureur) : relu `PropertyRowActions.tsx`, `PropertyHeaderActions.tsx` (« Dupliquer », « Archiver » et les statuts hors publication rendus sans condition de droit), `PropertyDetailTabs.tsx` (sections « Modifier » et « Médias » sans condition) et `PropertyResource.php:326-337` ; test temporaire (retiré, base de test, charge 4 sur 8 cœurs), agent du rôle système, bien de l'admin de la même agence → bien listé et fiche 200, `abilities` réduites à `transfer_owner` et `request_visit`, `PATCH`, `duplicate` et `PUT …/status` (`rented`, `unavailable`, `archived`, `available`) 403, `PUT …/visibility` 200 ; rendu lu, non joué. Le constat tient. Classement : A1, ADR-0031 retire `properties.update_any` à l'agent et ADR-0139 écrit la forme (la fiche lit ses gestes dans `abilities`, policy et état compris ; une liste ne les sert que déclarées demandables) ; ne disparaissent que des gestes que l'API refuse toujours, et aucun droit ne change.
- Mesure (2026-12-23, 92f329147, implementeur) : avant correctif, les aptitudes de la fiche se réduisaient à `transfer_owner` et `request_visit`, et `include=abilities` valait 400 → `GestesDuBienTest` compare chaque aptitude au verdict de la route du geste (admin, agent, bailleur ; huit biens ; fiche et liste ; nombre de requêtes fixe) ; menus, aperçu et sections de l'annonce testés côté front ; ablations rouges des deux côtés ; rendu non joué au navigateur.

### « Publier » est offert sur un bien loué ou vendu, alors que l'API refuse toujours
- Réf : P257.04
- Statut : fait · TCK-3131
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/property-dashboard/PropertyRowActions.tsx`, `takussan-web/src/components/property-dashboard/PropertyHeaderActions.tsx`, `takussan-web/src/components/property-dashboard/fiche/BarreDuBien.tsx:49-54`
- Constat :
  - Le menu offre « Publier » à qui tient `properties.publish` dès que le bien n'est pas public ; le statut n'est pas lu (lu).
  - `POST /api/properties/{id}/publish` sur un bien `rented` de l'agent lui-même → 422 `property.cannot_publish` (mesuré : test temporaire).
  - Voisin : « Publier l'annonce » de la barre du bien mène un bailleur sans `properties.publish` à un aperçu où aucun bouton de publication n'est rendu (lu, non joué).
  - Établi comment : lecture de la condition, puis publication refusée en test ; le rendu n'a pas été joué.
- Piste : `abilities.publish` = policy et état publiable (P257.03) ; la barre ne propose l'étape qu'à qui peut la finir.
- Mesure (2026-12-23, 4191d88f7, mesureur) : relu les deux menus (« Publier » si `canPublish` et bien non public, statut non lu), `PropertyController::publish` (refus sur `sold` et `rented`), `BarreDuBien.tsx` (hors personnel, bien vacant hors ligne : « Publier l'annonce » ouvre l'aperçu) et `PropertyOverviewPanel.tsx` (aucun geste de publication) ; test temporaire (retiré, base de test, charge 4 sur 8 cœurs), agent sur son propre bien → `POST …/publish` 422 `property.cannot_publish` sur `rented` comme sur `sold`, et `PUT …/visibility` à `public` 422 de même ; `SystemRoleCapabilities.php:97` ne donne au bailleur que `properties.update_own` ; rendu lu, non joué. Le constat tient, cas voisin compris. Classement : A1, la règle est écrite dans l'API et dans ADR-0139 (policy et état), et le docblock de la barre dit déjà que « ce que l'appelant ne peut pas faire n'est pas rendu » ; à faire avec P257.03, qui sert la même aptitude.
- Mesure (2026-12-23, 92f329147, implementeur) : avant correctif, la barre offrait « Publier l'annonce » au bailleur sans `publish` et « Modifier l'annonce » sans `update` ; les menus ne lisaient pas le statut → `abilities.publish` faux sur un bien loué ou vendu (`GestesDuBienTest`), menus et barre testés ; ablations rouges (état retiré de l'aptitude, ancienne barre) ; rendu non joué au navigateur.

### Le remplaçant d'un agent absent voit ses tâches, mais l'écran l'empêche de les cocher alors que l'API l'accepte
- Réf : P257.05
- Statut : fait · TCK-3127
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/taches/FicheDeTache.tsx:24-27`, `takussan-web/src/components/taches/PageDesTaches.tsx:186-187`, `takussan-api/app/Services/Lecture/TachesLisibles.php`, `takussan-api/app/Policies/TaskPolicy.php`
- Constat :
  - ADR-0035 § 3 laisse le remplaçant lire et mettre à jour les tâches de l'absent pendant la période. `peutModifier()` n'admet que l'assigné et le créateur, et cite `TaskPolicy::update` pour une règle qui n'est plus la sienne (lu).
  - La tâche de l'absent est dans la liste du remplaçant ; `PATCH {status: done}` rend 200 et la base porte `done`. Aucune `abilities` n'est servie avec la tâche (mesuré : test temporaire).
  - Dans la page, la case de cette tâche est donc bloquée, et la fiche non modifiable (lu, non joué).
  - Établi comment : lecture des deux règles, puis lecture et écriture HTTP par le remplaçant.
- Piste : servir `abilities.update` et `abilities.delete` sur la tâche, et retirer `peutModifier` et `peutSupprimer` du front. Test : remplaçant en période, puis hors période.
- Mesure (2026-12-23, 4191d88f7, mesureur) : relu `FicheDeTache.tsx:24-32` (assigné ou créateur), ses appels dans `PageDesTaches.tsx` et `PiedDeFicheDeTache`, `TaskPolicy::update` (`TachesLisibles::participe`, remplaçant compris) et ADR-0035 § 3 ; test temporaire (retiré, base de test, charge 4 sur 8 cœurs), absence déclarée par l'API → la tâche de l'absent est dans la liste du remplaçant, `assignee` reste l'absent, aucune clé `abilities` ; `PATCH {status: done}` rend 200 et la base porte `done` ; hors période 403 ; `DELETE` 403 en période ; rendu lu, non joué. Le constat tient. Classement : A1, ADR-0035 § 3 écrit que le remplaçant lit et met à jour (cocher), jamais ne supprime, et l'API l'applique déjà : seul l'écran s'en écarte.
- Mesure (2026-12-23, 92f329147, implementeur) : avant correctif, la fiche de la tâche ne rendait aucune aptitude (`null`) et `include=abilities` valait 400 ; à l'écran, la case du remplaçant en période était désactivée → `AgentAbsenceTest` (en période, hors période, fiche, liste, réponse du geste, compte de requêtes fixe) et `PageDesTaches.test.tsx` verts ; ablations : `delete` à tout participant, verdict ligne par ligne, règle de l'écran remise, chacune rouge.

### Les états des lieux listés depuis un bien contournent la règle de lecture : on y voit une ligne dont la fiche est refusée
- Réf : P257.06
- Statut : fait · TCK-3125
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Http/Controllers/Api/InventoryController.php:56-67`, `takussan-api/app/Services/Lecture/InventairesLisibles.php`
- Constat :
  - `GET /api/properties/{property}/inventories` juge le droit de voir le bien, puis rend tous ses états des lieux, sans `InventairesLisibles::restreindre`. La route jumelle des interventions passe, elle, par sa règle (`MaintenanceRequestController.php:113`) (lu).
  - Compte présent dans deux agences, actif dans B, auteur d'un bien de A : la route imbriquée rend l'état des lieux conduit par un autre (200), sa fiche rend 403 et `GET /api/inventories` est vide (mesuré : test temporaire).
  - Cas étroit : il demande un compte dans deux agences. Aucun appelant trouvé au front (mesuré : `grep` de `/inventories` sous `takussan-web/src`). Voir P217.01.
  - Établi comment : lecture du contrôleur, puis les trois routes lues par le même compte.
- Piste : poser `InventairesLisibles::restreindre` sur la requête, ou retirer la route si rien ne l'appelle ; ajouter la route imbriquée au test `ListeEtFicheParityTest`.
- Mesure (2026-12-23, 4191d88f7, mesureur) : relu `InventoryController::indexForProperty` (`where('property_id', …)` seul) face à `index`, qui passe par `InventairesLisibles::restreindre` ; test temporaire (retiré, base de test, charge 4 sur 8 cœurs), compte agent dans A et B, actif dans B, auteur d'un bien de A, état des lieux conduit par l'admin de A → route imbriquée 200 avec 1 ligne, `GET /api/inventories` 0 ligne, fiche 403 ; sur le même bien, l'agent et l'admin de A lisent la ligne et sa fiche (200), le bailleur d'un autre bien, l'agent de B et l'agent parti reçoivent 403 des deux côtés ; `grep` des routes `/inventories` au front : aucun appel à la route imbriquée. Le constat tient. Classement : A1, ADR-0138 (accepté) écrit que toute liste d'un modèle applique la règle de sa fiche, jugée sur l'agence du profil actif (§ 5) ; le correctif retenu est `restreindre` sur la requête, pas le retrait de la route, et il n'ôte que des lignes dont la fiche est déjà refusée.
- Mesure (2026-12-23, 92f329147, implementeur) : route imbriquée ajoutée au test de parité avant le correctif, avec un bien de A saisi par le compte actif dans B : 8 lignes rendues, une seule fiche ouverte → avec `InventairesLisibles::restreindre`, la route rend exactement les lignes dont la fiche s'ouvre, pour chaque acteur et chaque bien. `ListeEtFicheParityTest` et `InventoryListTest` : 24 verts ; correctif retiré : rouge.

### Le client facturé ne peut pas payer sa facture en ligne, alors que l'agence se voit offrir ce geste
- Réf : P257.07
- Statut : validé — seul le client facturé ouvre le paiement en ligne de sa facture, par une aptitude `pay` distincte de `update` ; l'API refuse ce geste au personnel, qui garde l'enregistrement des paiements reçus ; l'espace du client montre ses factures (liste, fiche en lecture, « Payer en ligne »), livré dans le même ticket ou avant : le geste ne se retire pas au personnel tant que le client ne l'a pas ; test : client, autre client, agent, administrateur
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Invoice/GestesDeLaFacture.php:38`, `takussan-api/app/Policies/InvoicePolicy.php:46-55`, `takussan-api/app/Http/Controllers/Api/PaymentGatewayController.php:36-58`, `takussan-web/src/components/payments/InvoiceDetailDialog.tsx`
- Constat :
  - `pay` reprend `can('update')`, qui n'admet pas le client. Pour un paiement de réservation, la policy admet au contraire le client (`BookingPaymentPolicy::update`) (lu).
  - Facture envoyée : le client la lit (200) avec `pay: false`, et l'ouverture du paiement lui rend 403 ; l'admin et l'agent reçoivent `pay: true` et passent la policy (422 `payment.provider_not_available`, aucun fournisseur configuré dans le test) (mesuré).
  - Les deux côtés sont cohérents entre eux : c'est la règle qui interroge. L'espace client ne montre pas encore ses factures (`docs/features.md:250`, P3), donc aucun écran client n'est cassé aujourd'hui (lu).
  - Établi comment : lecture des policies, puis lecture et ouverture de paiement par trois comptes.
- Piste : décider qui paie une facture en ligne ; si c'est le client, une aptitude `pay` distincte de `update`, avant d'ouvrir ses factures dans son espace.
- Mesure (2026-12-23, 4191d88f7, mesureur) : relu `GestesDeLaFacture::pour` (`pay` par `can('update')`), `InvoicePolicy::update` et `PaymentGatewayController::initiate` ; test temporaire (retiré, base de test, charge 4 sur 8 cœurs), facture envoyée, fournisseur Wave factice actif sur l'agence → client : lecture 200, `pay: false`, ouverture du paiement 403 ; admin et agent : `pay: true`, ouverture 200 ; `InvoiceGestesTest` épingle déjà ce choix (`test_le_client_lit_sa_facture_sans_aucun_geste`), et `docs/features.md` l. 250 dit que l'espace du client ne montre pas encore ses factures. Le constat tient, sans écran client cassé aujourd'hui. Classement : V7 et V1, ouvrir le paiement au client, et le garder ou non au personnel, est une règle de produit sur de l'argent qu'aucune spec n'écrit.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V1, V7 : qui paie une facture en ligne ».

### Sur une réservation, « Payer en ligne » suit le statut du paiement et non l'aptitude que l'API envoie
- Réf : P257.08
- Statut : validé — seul le client de la réservation ouvre le paiement en ligne : le bouton lit `abilities.pay`, et l'API refuse par la même règle le personnel et le bailleur, qui gardent l'enregistrement des paiements reçus ; test : les quatre rôles, aptitude égale au verdict du geste
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/bookings/BookingDetail.tsx:175-178`, `takussan-web/src/components/bookings/BookingDetail.tsx:513`, `takussan-web/src/components/bookings/BookingDetail.tsx:1049-1061`, `takussan-api/app/Services/Booking/GestesDeLaReservation.php:67`
- Constat :
  - `GesteDuPaiement` s'affiche dès que la ligne est `pending` ; `abilities.pay` n'y est pas lue, contre ADR-0139 (lu).
  - Séjour confirmé, paiement en attente : `abilities.pay` vaut vrai pour le client, faux pour l'admin et le bailleur (mesuré).
  - L'API ne refuse pas davantage : l'ouverture du paiement franchit la policy pour les trois comptes (422 `payment.provider_not_available`, sans fournisseur configuré) (mesuré). Avec un fournisseur configuré, le personnel et le bailleur verraient donc le bouton et ouvriraient un paiement : à vérifier.
  - Établi comment : lecture du composant et de `GestesDeLaReservation`, puis requêtes de test ; rendu non joué.
- Piste : le bouton lit `abilities.pay` ; décider si l'ouverture par le personnel est voulue et, sinon, la refuser dans l'API par la même règle.
- Mesure (2026-12-23, 4191d88f7, mesureur) : relu `GesteDuPaiement` (`BookingDetail.tsx`, affiché sur `p.status === 'pending'`), `GestesDeLaReservation::peutPayer` (client payeur seul) et `BookingPaymentPolicy::update` (personnel, bailleur du bien, client) ; test temporaire (retiré, base de test, charge 4 sur 8 cœurs), séjour confirmé, acompte en attente, fournisseur Wave factice actif → `abilities.pay` vrai pour le client, faux pour l'admin, l'agent et le bailleur ; `providers` rend `wave` et `initiate` rend 200 aux quatre : l'« à vérifier » est levé, tous peuvent ouvrir un paiement ; rendu lu, non joué. Le constat tient. Classement : V7 et V1, lire `abilities.pay` retirerait au personnel et au bailleur un bouton qui fonctionne aujourd'hui, et fermer l'API est un choix sur l'ouverture d'un paiement ; ADR-0139 seul ne dit pas lequel des deux côtés a raison.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V1, V7 : le personnel et le bailleur peuvent-ils ouvrir le paiement en ligne d'une réservation ».

### Tout le personnel lit les factures d'intervention, alors que la policy écrit que seuls les détenteurs de `payouts.create` les lisent
- Réf : P257.09
- Statut : fait · TCK-3133
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Http/Controllers/Api/ServiceProviderBillController.php:150-170`, `takussan-api/app/Policies/ServiceProviderBillPolicy.php`, `takussan-api/app/Services/Lecture/ReversementsLisibles.php`
- Constat :
  - `visibleTo()` admet tout membre du personnel de l'agence, hors brouillons. Le commentaire de la policy réserve la lecture à qui détient `payouts.create`, et les reversements, eux, exigent cette capacité (lu).
  - Agent d'un rôle personnalisé réduit à `properties.create` : la liste rend la facture, la fiche rend 200, `validate` rend 403 (mesuré).
  - Liste et fiche sont cohérentes entre elles ; ADR-0039 § 8 ne dit pas qui lit. On ne sait donc pas lequel, du code ou du commentaire, est faux (lu).
  - Établi comment : lecture des deux règles, puis requêtes HTTP avec un rôle personnalisé.
- Piste : trancher la règle, puis l'écrire dans un module `FacturesDInterventionLisibles` à deux faces, au test de parité. À défaut, corriger le commentaire.
- Mesure (2026-12-23, 92f329147, mesureur) : relu `ServiceProviderBillController::visibleTo` (tout le personnel de l'agence, hors brouillon), le docblock de `ServiceProviderBillPolicy` et `ReversementsLisibles` ; test temporaire (retiré, base de test, charge 4 sur 8 cœurs), facture à valider → agent réduit à `properties.create` : liste 1 ligne, fiche 200, PDF 200, `validate` 403, reversement de la même agence 403 ; bailleur et agent parti : liste vide, fiche et PDF 404. Le constat tient, mais la règle est écrite, contrairement à ce qu'il dit : l'ADR-0099 (amendement du 2026-11-15, point 4) nomme lecteurs de la fiche « le prestataire de la facture, brouillon compris ; le personnel de l'agence, hors brouillon », le docblock de `downloadPdf` la répète, et l'ADR-0138 dit que la liste et la fiche partagent déjà une seule règle. C'est donc la phrase d'en-tête de la policy (« qui détient `payouts.create` les lit ») qui est fausse. Classement : A6, corriger ce seul commentaire : le personnel lit hors brouillon, `payouts.create` garde la validation, le rejet et le paiement ; aucun droit ne change, et restreindre la lecture serait une autre piste (V2).
- Mesure (2026-12-23, 76a1da5c4, implementeur) : l'en-tête de la policy liait encore la lecture à `payouts.create` ; agent sans cette capacité : brouillon 404, facture envoyée lue en liste et en fiche, `validate`, `reject` et `pay` 403 → en-tête corrigé, aucun droit changé ; le cas est gardé par `ServiceProviderBillTest` (9 verts, vert avant comme après) ; ablation : lecture soumise à la capacité, rouge.

### Biens, demandes de contact, invitations et bailleurs écrivent leur règle de lecture deux fois, hors du test de parité
- Réf : P257.10
- Statut : validé — la fiche d'une invitation sans agence ne s'ouvre qu'à la plateforme et à son émetteur ; biens, demandes de contact et invitations entrent au test de parité liste et fiche ; l'écart voulu des bailleurs y est déclaré avec son motif ; `InvitationPolicyTest` suit la règle neuve
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Property/PropertyListScope.php`, `takussan-api/app/Policies/PropertyPolicy.php`, `takussan-api/app/Policies/PropertyContactLeadPolicy.php:87`, `takussan-api/app/Http/Controllers/Api/InvitationController.php:162`, `takussan-api/app/Policies/InvitationPolicy.php`, `takussan-api/app/Http/Controllers/Api/OwnerProfileController.php:295`, `takussan-api/tests/Feature/Lecture/ListeEtFicheParityTest.php`
- Constat :
  - ADR-0138 donne une règle unique à dix modèles, gardée par un test. Ces quatre-là tiennent encore une clause de liste d'un côté et une policy de l'autre (lu).
  - Aucun écart aujourd'hui sur les trois premiers : dix comptes, dont un agent suspendu et un compte dans deux agences, sans divergence sur 80 couples (mesuré : test temporaire). Bailleurs : à vérifier.
  - C'est donc une garde qui manque, pas un défaut.
  - Établi comment : liste et fiche de chaque ligne demandées par chaque compte, verdicts comparés.
- Piste : ajouter d'abord ces modèles au test de parité ; ne les passer en module `…Lisibles` que lorsqu'une règle change.
- Mesure (2026-12-23, 92f329147, mesureur) : relu `PropertyListScope`, `PropertyPolicy::view`, `PropertyContactLeadPolicy`, `InvitationController::visibleScope`, `InvitationPolicy::view`, `OwnerProfileController` et `OwnerProfilePolicy` ; test temporaire (retiré, base de test, charge 4 sur 8 cœurs), dix comptes, liste et fiche par HTTP → biens (22, archivés demandés, hors corbeille) et demandes de contact (18) : aucun écart ; invitations (18, dont 9 sans agence) : **9 écarts**, l'admin d'agence ouvre en fiche toute invitation sans agence, que sa liste ne rend pas ; rejoué sur une invitation `super_admin` émise par un super-admin, sa fiche rend 200 avec l'adresse de l'invité à l'admin de A, et 403 aux autres comptes d'agence ; bailleurs : l'agent les liste et leur fiche lui rend 403, écart voulu et écrit dans `OwnerProfilePolicy::viewDetail`, donc hors d'une parité simple. L'absence de garde tient, mais « aucun écart sur les trois premiers » est inexact. Classement : V3, le test de parité rougirait sur les invitations tant qu'on n'a pas dit qui lit l'adresse d'un invité de la plateforme, et `InvitationPolicyTest` fige l'ouverture actuelle en écrivant que la resserrer doit être une décision ; l'ajout des biens et des demandes de contact au test serait A5 seul, mais l'entrée ne se scinde pas ici.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V3 : qui lit une invitation sans agence, que la fiche ouvre à tout admin d'agence ».

### Le reversement ne sert aucune aptitude, et son écran recalcule des droits qui ne sont pas tout à fait ceux de l'API
- Réf : P257.11
- Statut : validé — tous les gestes du reversement (approuver, payer, annuler, marquer en échec) exigent `payouts.create`, émetteur compris, et les quatre yeux ne changent pas ; l'API rend ces aptitudes et l'écran les lit ; le geste retenu par les quatre yeux reste un bouton grisé avec sa phrase ; un reversement en échec s'annule, mais ne se marque pas en échec une seconde fois (422) ; test : aptitude égale au verdict du geste, sur chacun des sept statuts
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/payments/PayoutDetailDialog.tsx:89-109`, `takussan-api/app/Policies/PayoutPolicy.php:47-67`, `takussan-api/app/Services/Model/PayoutService.php:386-408`
- Constat :
  - L'écran combine deux capacités, le statut et l'identité ; ni la ressource ni ADR-0139 ne couvrent le reversement (lu).
  - Premier écart : l'API laisse l'émetteur resté du personnel agir sans `payouts.create`, l'écran non (lu, non joué).
  - Second écart : l'API annule tout reversement ni payé ni déjà annulé, donc aussi `awaiting_approval` et `failed` ; ce dialogue n'agit que sur `pending`, `scheduled` et `processing` (lu, non joué). L'écran « Argent » offre un refus (`takussan-web/src/components/admin/finances/argent/gestes.tsx:34`) : qu'il couvre les deux statuts reste à vérifier.
  - Établi comment : lecture comparée de l'écran, de la policy et du service ; rien n'a été joué.
- Piste : `abilities` du reversement (approuver, payer, annuler, marquer en échec), quatre yeux compris, et l'écran les lit ; test « aptitude = verdict du geste ».
- Mesure (2026-12-23, 92f329147, mesureur) : relu `PayoutDetailDialog.tsx`, `ReversementsAApprouver.tsx`, `PayoutPolicy`, `PayoutService` (`markProcessed`, `markFailed`, `cancel`) et `PayoutResource` ; test temporaire (retiré, base de test, charge 4 sur 8 cœurs), reversement de l'agence dans chacun des sept statuts → aucune clé `abilities` ; l'émetteur resté agent, sans `payouts.create`, reçoit les mêmes réponses que l'admin : `cancel` 200 sur `awaiting_approval`, `pending`, `scheduled`, `processing` et `failed`, 422 sur `completed` et `cancelled` ; `mark-failed` et `mark-processed` 200 sur `pending`, `scheduled` et `processing` ; `mark-failed` rend aussi 200 sur un reversement déjà `failed`. Les deux écarts, « non joués » jusqu'ici côté API, le sont ; écrans lus, non joués. « À vérifier » levé en partie : la file « À approuver » offre « Refuser » sur `awaiting_approval`, à l'émetteur compris ; je n'ai pas trouvé de geste d'agence pour annuler un `failed`. Classement : V7 et V1, l'ADR-0139 donne la forme, mais lire telles quelles les réponses de l'API ouvrirait dans ce dialogue des gestes d'argent neufs (annuler un échec, agir sans `payouts.create`), et le dialogue explique aujourd'hui les quatre yeux par un bouton grisé et une phrase au lieu de le cacher : ce choix reste à trancher.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V7, V1 : quels gestes le dialogue du reversement offre, et à qui ».

### Petites améliorations : listes dont les gestes ne lisent pas d'aptitude
- Réf : P257.12
- Statut : fait · TCK-3135
- Gravité : 🟢 amélioration
- Où : `takussan-web/src/lib/reservations/appel-du-client.ts:63`, `takussan-web/src/components/visits/client/MesVisites.tsx`, `takussan-web/src/components/payments/ServiceProviderBillsTable.tsx`, `takussan-web/src/components/customer-dashboard/fiche/ResumeDuClient.tsx`
- Constat :
  - ADR-0139 § 5 veut qu'une liste qui porte des gestes serve leurs aptitudes. Ces quatre écrans jugent par le statut, ou par un champ voisin (lu) :
    - `clientPeutAnnuler` recalcule l'annulation d'une réservation ;
    - « Proposer » et « Annuler » de « Mes visites » ;
    - les gestes du tableau des factures d'intervention ;
    - « Confirmer » de la fiche client, qui lit `upcoming_visits[].manage` et non l'aptitude à confirmer.
  - Aucun refus n'a été constaté sur ces écrans : à vérifier cas par cas.
  - Établi comment : lecture des conditions de rendu.
- Piste : servir les aptitudes dans ces listes au prochain passage sur chacune, sans chantier dédié.
- Mesure (2026-12-23, 92f329147, mesureur) : relu les quatre écrans, `GestesDeLaReservation::annulable`, `GestesDeLaVisite`, `PropertyVisitPolicy::gere` et `PayoutService::createForBill` ; test temporaire (retiré, base de test, charge 4 sur 8 cœurs) → réservation, client : la règle de `clientPeutAnnuler` et l'API s'accordent sur 18 cas (six statuts, début passé, du jour, à venir) ; visite confirmée à venir : annuler et proposer permis au demandeur, par son compte comme par sa fiche ; fiche client : `manage` vrai et `confirm` 200 pour l'admin, `manage` vrai pour l'agent ; factures d'intervention, **deux refus constatés** : après « Payer le prestataire » (201), la ligne reste `validated`, `imputed_payout_id` nul, donc le bouton reste offert et le second appel rend 409 `service_provider_bill.already_in_payout` ; et le membre du personnel qui est aussi le prestataire se voit offrir « Valider », que l'API refuse (403 `segregation.approve`) ; rendu lu, non joué. Le constat tient pour les quatre listes, avec un défaut visible pour la seule table des factures. Classement : A1, l'ADR-0139 § 5 écrit qu'une liste ne porte un geste que si sa ressource sert `abilities` à la demande ; ne disparaissent que des gestes que l'API refuse, sans droit ni montant changé ; commencer par la facture (`validate`, `reject`, `pay`, reversement en cours compris).
- Mesure (2026-12-23, 76a1da5c4, implementeur) : tests écrits d'abord : `include=abilities` refusé (400) sur les factures d'intervention et les réservations, aucune aptitude `confirm` sur `upcoming_visits`, et 17 cas du front rouges, dont « Payer » offert sur une facture en reversement → les quatre listes servent l'aptitude à la demande et les écrans la lisent ; elle est comparée au verdict de la fiche ou de l'écriture par `GestesDeLaFactureDInterventionTest`, `BookingGestesTest`, `PropertyVisitAbilitiesTest` et `CustomerUpcomingVisitsManageTest`, verts ; sept ablations côté API, sept rouges. Aucun droit changé : payer une facture refacturable, que l'API accepte, reste absent de l'écran.

## Angle 258 — Finances et rapprochement

*Exploré le 2026-12-23 sur `pre-dev` 46484f796, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : les écrans « Argent », « Impayés » et « Reste à rapprocher », `PaymentHistory`, `FinanceSummaryService`, `CollectedPayments`, `ReconciliationManager`, `ReconciliationMatcher`, `ReconciliationOverviewService`, `IgnoredPaymentService`. Mesures : un test PHP et un test Vitest temporaires, retirés, sur la base de test (charge 9,5 sur 8 cœurs au premier lancement). Limites : aucun navigateur ; aucune course jouée entre deux processus ; `PaymentGatewayService` et les pilotes de paiement n'ont pas été relus, ils l'ont été par d'autres angles. Les angles 25, 110, 141 et 157 couvrent déjà le rapprochement ligne à ligne : rien n'en est repris.*

*Sans défaut relevé (mesuré) : l'encaissé d'un mois compte la pénalité au mois de son règlement ; un paiement ignoré, rapproché, puis délié redevient ignoré.*

### Un admin d'agence voit ses loyers personnels d'une autre agence dans les encaissements et les impayés de la sienne
- Réf : P258.01
- Statut : fait · TCK-3188
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Payments/PaymentHistory.php:60-110`, `takussan-web/src/components/admin/finances/argent/EncaissementsAgence.tsx`, `takussan-web/src/components/admin/finances/impayes/Impayes.tsx`
- Constat :
  - `GET /api/payments/history` ajoute aux lignes de l'agence celles où le lecteur est bailleur ou locataire, dans n'importe quelle agence. Les écrans d'agence la lisent sans dire quelle agence ils montrent (lu).
  - Admin de l'agence A, locataire dans l'agence B (mesuré) :
    - encaissé de novembre : 877 000 au registre, 100 000 à la tuile « Encaissé » ;
    - impayés : 1 ligne de 888 000 dans la liste, 0 au point du mois.
  - Admin de A, bailleur dans B, profil d'admin de A envoyé en `X-Profile-Id` : 555 000 au registre, 0 à la tuile (mesuré).
  - L'écran « Impayés » offre donc « Relancer » sur la dette personnelle de l'admin (lu, non joué). L'export du registre emploie la même sélection (lu, non joué).
  - Établi comment : test temporaire, registre et `finance/summary` lus par le même compte.
- Piste : un filtre d'agence sur l'historique, jugé par l'API et envoyé par les écrans d'agence et leur export. « Mes paiements » garde la lecture d'aujourd'hui. Garde : registre et tuile égaux pour un admin locataire ou bailleur ailleurs.
- Mesure (2026-12-23, d0b7ca9f1, mesureur) : relu `PaymentHistory::select` ; test temporaire (retiré, base de test, charge 6 à 7 sur 8 cœurs), admin de l'agence A, locataire dans B → encaissé de novembre 877 000 au registre (2 lignes) contre 100 000 à la tuile ; impayés : 1 ligne de 888 000 contre 0 à la synthèse ; le compte de l'export rend les 2 mêmes lignes ; en plus bailleur dans B, profil d'admin de A envoyé en `X-Profile-Id`, le registre gagne les 555 000 de ce bail et la tuile reste à 100 000. `filter[agency_id]` est ignoré sans erreur (mêmes lignes). « Relancer », non joué par l'explorateur : l'API donne à l'admin le lien de paiement de sa propre dette (200), puis refuse d'en noter la relance (403) ; écran non joué. Classement : V1, le correctif change des totaux d'argent affichés et exportés, et il faut choisir comment l'agence est donnée (filtre envoyé par l'écran ou profil actif).
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V1 : le correctif change les totaux d'encaissés et d'impayés, et l'agence de référence d'un compte à plusieurs profils est à fixer ».
- Mesure (2026-12-23, c458e09d4, implementeur) : test écrit d'abord : admin de A, locataire et bailleur dans B, 1 432 000 au registre contre 100 000 à la tuile, export de 2 lignes au lieu d'une, aucun 403 → `filter[agency_id]`, jugé par `AgencyPolicy::viewPayments`, est envoyé par « Argent », les impayés de Rapports, la pastille, l'accueil et l'export ; registre et tuile égaux, sans le filtre la lecture ne change pas ; 5 tests API et 68 tests front verts ; ablations : droit retiré 1 rouge, filtre non envoyé 8 rouges.

### Une caution rendue au locataire s'ajoute au total encaissé du registre au lieu d'en sortir
- Réf : P258.02
- Statut : fait · TCK-3190
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Http/Controllers/Api/PaymentController.php:72-84`, `takussan-api/app/Services/Dashboard/CollectedPayments.php:60-65,186-195`, `takussan-web/src/components/admin/finances/argent/EncaissementsAgence.tsx:193-250`, `takussan-web/src/components/admin/finances/argent/PointDuMois.tsx`
- Constat :
  - Le registre somme toutes les lignes payées, restitutions de caution (`deposit_refund`) comprises, alors que c'est de l'argent qui sort (lu).
  - Un loyer de 100 000 et une caution rendue de 300 000 (mesuré) : « Payé » vaut 400 000, la tuile 100 000, et `deposits_amount` vaut 0. L'écran ne dit donc rien de l'écart.
  - La caution d'un séjour (`security_deposit`) crée le même écart muet : 150 000 au registre, 100 000 à la tuile, `deposits_amount` à 0 (mesuré). TCK-2733 n'a prévu que la caution de bail ; celle du séjour est arrivée avec TCK-2892.
  - « Derniers encaissements » lit la même liste sans filtre de type : la caution rendue y paraît comme un encaissement (lu).
  - TCK-2733 a voulu que la restitution n'entre pas dans `deposits_amount` ; il ne dit pas qu'elle doive grossir le total.
  - Établi comment : test temporaire, les deux totaux lus sur le même décor.
- Piste : sortir la restitution de `paid_amount`, ou la servir dans une clé à part que l'écran affiche en moins ; compter la caution de séjour dans `deposits_*`. Garde : registre moins cautions égal à la tuile, avec ces deux types dans le décor.
- Mesure (2026-12-23, d0b7ca9f1, mesureur) : relu `PaymentController::history`, `CollectedPayments` et TCK-2733 ; test temporaire (retiré, base de test, charge 6 à 7 sur 8 cœurs) → loyer de 100 000 et caution rendue de 300 000 : registre 400 000, tuile 100 000, `deposits_amount` 0 ; avec une caution de séjour de 50 000 en plus : registre 450 000, tuile 100 000, `deposits_amount` toujours 0. TCK-2733 écrit que la caution rendue n'entre pas dans `deposits_amount`, sans dire ce que devient le total. « Derniers encaissements » lit la même route sans filtre de type (lu, non joué). Classement : V1, la piste change un total d'argent et laisse deux options (retirer la restitution, ou la montrer en moins).
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V1 : ce que le total « Payé » compte d'une caution rendue et d'une caution de séjour ».
- Mesure (2026-12-23, c458e09d4, implementeur) : test écrit d'abord : loyers, cautions, caution de séjour et caution rendue de 300 000, 1 100 000 au registre au lieu de 800 000, et 300 000 « en attente » pour une caution à rendre → `PaymentHistoryTotals` sort la caution rendue des trois montants, la sert dans `deposit_refunds_*`, compte `security_deposit` dans `deposits_*` ; registre moins cautions égal à la tuile ; l'écran dit « hors cautions rendues » ; 9 tests API et 25 tests front verts ; ablation du front : 2 rouges.

### Un encaissement en euros est additionné aux francs, et le total s'affiche en XOF
- Réf : P258.03
- Statut : fait · TCK-3192
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Reporting/FinanceSummaryService.php:73-126`, `takussan-api/app/Http/Controllers/Api/PaymentController.php:72-84`, `takussan-api/app/Http/Requests/Api/StoreLeaseRequest.php:101`
- Constat :
  - L'API accepte un bail dans toute devise de `Currency` (XOF, XAF, EUR, USD), quelle que soit celle de l'agence (lu, `StoreLeaseRequest`).
  - Agence en XOF, un loyer de 100 000 XOF et un de 1 000 EUR payés en novembre (mesuré) : la tuile rend `currency: XOF`, `amount: 101000` ; le registre rend aussi 101 000.
  - Les impayés, les reversements et les factures en brouillon de la même synthèse sont sommés sans lire la devise non plus (lu, non joué).
  - Combien d'agences ont un bail dans une autre devise : à vérifier.
  - Établi comment : test temporaire, bail en EUR créé par la factory et non par le formulaire.
- Piste : grouper par devise et rendre le total de la devise de l'agence, avec les autres à part ; `PaymentSupervisionService` groupe déjà ainsi. Garde : un loyer EUR ne change pas le total XOF.
- Mesure (2026-12-23, d0b7ca9f1, mesureur) : relu `FinanceSummaryService` et `StoreLeaseRequest` ; test temporaire (retiré, base de test, charge 6 à 7 sur 8 cœurs), agence en XOF, bail en EUR créé par la factory → 100 000 XOF et 1 000 EUR encaissés : 101 000 au registre et à la tuile, `currency` XOF ; joué aussi pour le reste de la synthèse : un impayé de 700 EUR compte 700, un reversement de 300 EUR compte 300, une facture brouillon de 200 EUR compte 200 ; la balance âgée rend de même 700, sans devise. La règle `currency` du bail accepte EUR (règle jouée seule, sans créer de bail par l'API). Nombre d'agences concernées : non mesuré. Classement : V1, calcul de montants, et la place des autres devises à l'écran est un choix de produit.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V1 : somme de montants de devises différentes, et présentation des autres devises à choisir ».
- Mesure (2026-12-23, c458e09d4, implementeur) : test écrit d'abord : agence en XOF, bail en EUR, 301 050 encaissés au lieu de 300 000, 7 rouges sur 7 (synthèse, balance âgée, PDF, registre) → un montant par devise, celle de l'agence sous les clés d'avant et les autres dans `other_currencies`, sans conversion ; les écrans disent « 300 000 F + 1 000,00 € » ; 7 tests API et 65 tests front verts ; ablation du front : 4 rouges sur 4. Les tableaux de bord restent à l'angle 268.

### « Encaisser un paiement » depuis « Impayés » laisse l'ancien total dû en tête d'écran
- Réf : P258.04
- Statut : fait · TCK-3140
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/admin/finances/impayes/Impayes.tsx:397-409,883`, `takussan-web/src/lib/queries/leases.ts:511-525`, `takussan-web/src/lib/queries/agency-reporting.ts:82-97`, `takussan-web/src/lib/queries/payments.ts:226-260,376-443`, `takussan-web/src/lib/query-client.ts:23`
- Constat :
  - Après l'encaissement, l'écran relit `['payments', 'history']` et les clés du bail, pas la balance âgée ni la synthèse (`['agencies', id, 'finance', …]`) (lu).
  - La ligne quitte donc la liste, mais « X F dus sur N échéances », la vue « Par bailleur » et le compte de l'onglet gardent l'ancienne valeur. La balance âgée reste fraîche cinq minutes, la synthèse trente secondes (lu).
  - Même manque pour les gestes de facture et de reversement (créer, envoyer, marquer payé, verser) : ils ne relisent que `['invoices']` ou `['payouts']`. Seuls « Approuver » et « Refuser » en ligne relisent la synthèse (lu, `ReversementsAApprouver.tsx:20,69,131`).
  - Établi comment : lecture des clés de chaque mutation ; l'écran n'a pas été joué, à vérifier.
- Piste : ajouter la famille `finance` de l'agence aux clés relues par ces mutations, écrite une seule fois. Garde : encaisser, puis lire le nouveau total sans recharger.
- Mesure (2026-12-23, d0b7ca9f1, mesureur) : relu les clés de `useMarkLeasePaymentPaid`, des mutations de facture et de reversement, et les deux `onEncaisse` d'`Impayes.tsx` ; test Vitest temporaire (retiré), bureau, faux serveur à deux échéances de 250 000, dialogue d'encaissement simulé → la ligne payée quitte la liste et la puce « Tous » passe de 2 à 1, mais l'en-tête garde « 500 000 F dus sur 2 échéances » : la balance âgée n'est pas relue (1 lecture avant, 1 après). Le « à vérifier » est levé pour l'en-tête ; la vue « Par bailleur », le compte de l'onglet et les gestes de facture et de reversement sont lus, non joués. Classement : A1, `ReversementsAApprouver.tsx` écrit déjà la règle (le geste abouti, la file et la synthèse se relisent) ; étendre cette relecture de la famille `finance` aux autres mutations ne change aucun montant ni aucune écriture.
- Mesure (2026-12-23, 8277c0fea, implementeur) : deux tests écrits d'abord, 14 rouges sur 14 : le vrai dialogue d'encaissement laisse « 500 000 F dus sur 2 échéances », et aucun des 13 gestes (échéance, pénalité, facture, reversement, facture d'intervention) ne relit la synthèse ni la balance âgée → la famille `agencyReportingKeys.finance` est relue par chaque mutation, le total passe à 250 000 F sans recharger ; 189 tests ciblés verts ; ablation (famille renommée) : 14 rouges.

### Quand l'API est en panne, « Argent » affirme « Aucun encaissement ce mois-ci »
- Réf : P258.05
- Statut : fait · TCK-3138
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/admin/finances/argent/PointDuMois.tsx:187-201,335-338,380-400,420-435,570-574`, `takussan-web/src/app/(dashboard)/app/agency/finances/AdminFinancesClient.tsx:114-115`
- Constat :
  - Toutes les lectures en 500 (mesuré, test Vitest) :
    - « Derniers encaissements » écrit « Aucun encaissement ce mois-ci. », au téléphone comme au bureau ;
    - la carte des impayés les plus anciens disparaît sans un mot ;
    - aucune alerte n'est rendue.
  - Les tuiles restent en squelette sans fin : seul un 403 est traité comme un refus. `syntheseEnCours` est transmis, mais aucun composant ne le lit (lu ; squelettes comptés au test, synthèse absente).
  - Le registre des encaissements, lui, dit l'erreur (lu, `EncaissementsAgence.tsx`).
  - Établi comment : les trois composants rendus avec un `fetch` qui répond 500.
- Piste : distinguer erreur et vide dans chaque bloc, avec « Réessayer », comme `ResteARapprocher`. Garde : ce même test à 500, qui refuse « Aucun encaissement ».
- Mesure (2026-12-23, d0b7ca9f1, mesureur) : relu `PointDuMois.tsx`, `AdminFinancesClient.tsx`, `QueryBoundary` et `docs/design-guidelines.md` ; test Vitest temporaire (retiré), historique en 500 et synthèse absente → « Aucun encaissement ce mois-ci » au bureau comme au téléphone, aucune alerte, pas de « Réessayer », carte des plus anciens absente ; 4 squelettes aux tuiles du bureau, 2 au téléphone. `syntheseEnCours` n'est lu par aucun composant (lu). Classement : A1, le guide de design prescrit `ErrorState` avec « Réessayer » pour une erreur, et les textes existent (`argent.encaissements.erreur`, `reconciliation.reste.erreurCompteurs`, le défaut de `QueryBoundary`) : aucun texte neuf, aucun montant touché.
- Mesure (2026-12-23, 8277c0fea, implementeur) : test `PointDuMois.test.tsx` écrit d'abord, API en 500 : 6 rouges sur 9 (« Aucun encaissement ce mois-ci » au bureau et au téléphone, tuiles en squelette, cartes « À faire » absentes) → chaque bloc dit son erreur avec « Réessayer », un 403 garde sa phrase sans reprise ; 80 tests verts sur « Argent » ; ablation des deux fichiers : les 6 mêmes rouges.

### Un filtre « Du / Au » rend des paiements ni dus ni payés dans la période
- Réf : P258.06
- Statut : fait · TCK-3194
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Payments/PaymentHistory.php:138-161`, `takussan-web/src/components/payments/PaymentsHistoryTable.tsx:65-79`, `takussan-web/src/components/admin/finances/argent/EncaissementsAgence.tsx:112-124`
- Constat :
  - `date_from` et `date_to` testent chacun « date de paiement OU début de période », séparément : une borne peut passer par une date, l'autre par l'autre (lu).
  - Loyer de septembre payé le 10 décembre, filtre du 1er au 30 novembre : la ligne sort (mesuré, statuts `paid` et `partially_paid`).
  - Les acomptes de réservation ont la même forme, avec `created_at` (lu).
  - Second écart : le registre dit borner « En attente » et « Échoué » par l'échéance (commentaire D2), mais l'API lit le début de période. En novembre, une échéance due le 5 décembre sort, et une due le 5 novembre pour la période d'octobre manque (mesuré, statut `pending`).
  - Établi comment : test temporaire, quatre échéances et trois statuts.
- Piste : juger les deux bornes sur la même date, `(paiement entre) OU (période entre)`. Dire ensuite si les statuts non payés se bornent par `due_date`. Garde : le loyer de septembre payé en décembre reste hors de novembre.
- Mesure (2026-12-23, d0b7ca9f1, mesureur) : relu `PaymentHistory::select` et `bornesSelonLeStatut` ; test temporaire (retiré, base de test, charge 6 à 7 sur 8 cœurs), filtre du 1er au 30 novembre → le loyer de septembre payé le 10 décembre sort, en `paid` comme en `partially_paid` ; en `pending`, l'échéance due le 5 décembre (période de novembre) sort et celle due le 5 novembre (période d'octobre) manque ; l'acompte de réservation, lu seulement par l'explorateur, est joué : créé en septembre et payé en décembre, il sort aussi. Classement : V1, le correctif change les lignes et les totaux « En attente » et « Échoué », et la piste laisse ouvert le choix entre `due_date` et `period_start`.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V1 : quelles échéances entrent dans les totaux d'une période, et par quelle date borner les statuts non payés ».
- Mesure (2026-12-23, c458e09d4, implementeur) : test écrit d'abord : loyer de septembre payé en décembre présent en novembre, échéance due le 5 novembre absente, 4 rouges sur 10 → les deux bornes jugent la même date, `paid_at` pour un paiement encaissé même en partie, `due_date` pour le reste (création pour une réservation en attente) ; 28 tests verts, `TimestampDayRangeTest` compris.

### Deux confirmations simultanées peuvent rapprocher deux lignes de banque du même paiement
- Réf : P258.07
- Statut : fait · TCK-3196
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Accounting/ReconciliationManager.php:165-205,328-353,438-460`
- Constat :
  - `confirmMatch` verrouille la ligne de relevé, puis relit le paiement sans verrou (mesuré : un seul `for update`, sur `bank_statement_lines`). Deux gestes sur deux lignes différentes ne s'attendent donc pas (à vérifier par une course).
  - Les index uniques portent sur la ligne désignée par le paiement ; ils n'empêchent pas deux lignes `confirmed` de désigner le même paiement (lu, migrations).
  - Une fois dans cet état, délier la seconde ligne efface le rapprochement de la première : `bank_reconciled_at` redevient nul, et la première ligne reste `confirmed` (mesuré, état posé à la main). `releasePayment` ne vérifie sa ligne que pour la pénalité seule (lu).
  - Établi comment : requêtes SQL relevées pendant une confirmation, puis `unmatch` sur l'état double.
- Piste : relire le paiement sous `lockForUpdate` dans un ordre fixe, et ne libérer que si le paiement désigne bien la ligne. Garde : l'ordre des requêtes, comme `DoubleEnvoiVerrouilleLaLigneMereTest`, et `unmatch` sur l'état double.
- Mesure (2026-12-23, d0b7ca9f1, mesureur) : relu `confirmMatch`, `unmatch`, `ignore` et `releasePayment` ; test temporaire (retiré, base de test, charge 6 à 7 sur 8 cœurs), la confirmation de la ligne B jouée entre la relecture du paiement par A et son écriture (entrelacement simulé dans un seul processus, pas une course entre deux) → les deux passent, les deux lignes restent `confirmed` sur le même paiement, qui désigne A ; les seuls `for update` relevés portent sur `bank_statement_lines` ; délier B met ensuite à nul le rapprochement du paiement alors que A reste `confirmed`. Une course à deux processus reste à jouer. Classement : V1 par prudence, le refus attendu est déjà écrit (`already_reconciled`), mais le verrou et la libération portent sur l'écriture d'un paiement, et la confirmation d'une facture la marque payée.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V1 : le correctif change l'écriture du rapprochement d'un paiement, et d'une facture qu'il solde ».
- Mesure (2026-12-23, c458e09d4, implementeur) : test écrit d'abord : aucun verrou sur le paiement, délier la seconde ligne de l'état double libère le paiement de la première, 4 rouges sur 5 → confirmation, lot, « délier » et « ignorer » verrouillent les paiements puis les lignes, et une ligne ne libère que le paiement qui la désigne ; 82 tests du rapprochement verts ; trois ablations séparées, 1 rouge chacune. Course à deux processus non jouée.

### Petites améliorations d'« Argent » et du rapprochement
- Réf : P258.08
- Statut : fait · TCK-3198
- Gravité : 🟢 amélioration
- Où : `takussan-web/src/components/admin/reconciliation/reste/pieces.tsx:113-116`, `takussan-web/src/components/admin/finances/argent/EncaissementsAgence.tsx`, `takussan-api/app/Services/Accounting/ReconciliationManager.php:317-353`, `takussan-api/app/Services/Accounting/IgnoredPaymentService.php:72-115`
- Constat :
  - **Jauge** : les paiements ignorés comptent dans le total, pas dans la part rapprochée. Un mois au seul paiement ignoré rend `payments_total` 1 et `to_reconcile` 0 (mesuré) : l'écran dit « Rien à rapprocher » et « 0 % déjà rapprochés » (lu).
  - **Plafond** : au-delà de 5 000 lignes, les totaux ne portent que sur les lignes gardées. L'API le dit (`meta.truncated`) et `PaymentsHistoryTable` l'affiche, pas le registre d'« Argent » (lu).
  - **Paiement ignoré** : sa ligne de banque reste `suggested`, et `confirm-batch` l'accepte (mesuré : 200). L'écran du reste ne la propose plus, la fiche du relevé si (lu).
  - **Délier** laisse `match_confidence` sur la ligne redevenue `unmatched` (lu).
  - Établi comment : lecture, et test temporaire là où c'est dit.
- Piste : sortir les ignorés du dénominateur ou les nommer dans la phrase ; afficher le plafond ; libérer la ligne proposée quand on ignore ; vider la confiance quand on délie.
- Mesure (2026-12-23, d0b7ca9f1, mesureur) : relu `CompteursDuReste`, `EncaissementsAgence.tsx`, `ReconciliationManager` et `IgnoredPaymentService` ; test temporaire (retiré, base de test, charge 6 à 7 sur 8 cœurs) → un mois au seul paiement ignoré : `payments_total` 1, `to_reconcile` 0, `ignored` 1, donc une part de 0 % (écran lu) ; sa ligne de banque reste `suggested` et `confirm-batch` l'accepte (200) ; déliée, la ligne est `unmatched` avec `match_confidence` 95. Le plafond : `PaymentsHistoryTable` lit `meta.truncated`, aucun fichier d'« Argent » ne le lit (lu). Les quatre constats tiennent. Classement : V7, la piste laisse deux options pour la jauge et demande un avis neuf au registre ; V1, libérer la ligne à l'ignorance change ce qui peut être rapproché. Seul le vidage de `match_confidence` serait autonome.
- Mesure (2026-12-23, 76a1da5c4, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; trois points d'affichage et de nettoyage sur quatre, le point 3 change ce qui peut être rapproché et reste au porteur ; statut précédent : « retenu · à valider — V7 : la phrase et la jauge d'un mois aux paiements ignorés, l'avis de plafond ; V1 : la ligne proposée d'un paiement ignoré ».
- Mesure (2026-12-23, 8277c0fea, implementeur) : tests écrits d'abord : 7 rouges (60 % au lieu de 75 % avec 2 ignorés sur 10, « 0 % » pour un mois aux seuls ignorés, aucun avis de plafond dans les quatre places du registre, `match_confidence` à 95 après avoir délié) → les points 1, 2 et 4 tiennent, le compte du mois est inchangé ; 119 tests front et 6 tests API verts ; ablations séparées : 2, 4 et 1 rouges.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « fait · TCK-3142 — reste : (3) V1, la ligne de banque encore proposée d'un paiement ignoré, au porteur ».
- Mesure (2026-12-23, c458e09d4, implementeur) : test écrit d'abord : la ligne proposée reste `suggested` après l'ignorance et la confirmation passe (200), 2 rouges sur 9 → ignorer rend la ligne `unmatched`, la confirmation seule ou par lot refuse un paiement ignoré (422), qui n'est plus reproposé ni trouvé par la recherche ; 167 tests du rapprochement verts ; ablation de l'exclusion : 1 rouge.

## Angle 259 — Espace au téléphone de `/app`

*Exploré le 2026-12-23 sur `pre-dev` 485de2596, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : ADR-0133 à ADR-0136, la coque (`AppShell`, `plein-ecran.ts`, `useEffacementDesBarres`), `fenetre.ts`, les règles du téléphone de `globals.css`, les primitives (`BarreDAction`, `FeuilleDuBas`, `PanneauDroit`, `Dialog`, `Sheet`) et leurs appelants cités. Mesures : composants montés par un test Vitest temporaire dans la vraie `AppShell`, données simulées, leur HTML et le CSS compilé du dépôt relus dans Chrome sans fenêtre, à 390 × 844 et 360 × 740 ; fichiers retirés. Limites : ce HTML est figé, sans React ; polices de repli ; le clavier est simulé (336 px, comme dans ADR-0133), aucun téléphone n'a été employé.*

*Sans défaut relevé : `check:champs` est à zéro ; `FeuilleDuBas` et `PanneauDroit` portent les réglages de saisie d'ADR-0133 et s'abonnent à la mesure (lu).*

### Au téléphone, « Enregistrer les modifications » d'un bien reste caché derrière la barre d'onglets, puis sous le clavier
- Réf : P259.01
- Statut : fait · TCK-3145 — reste : la garde générale de la piste, aucun `sticky bottom-0` visible sous `md` dans une page de `/app` en mode document
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/property-form/PropertyForm.tsx:575-578`, `takussan-web/src/components/property-dashboard/PropertyDetailTabs.tsx:229-234,267`, `takussan-web/src/app/globals.css:408-420,482-484`
- Constat :
  - Le pied du formulaire est collé en `sticky bottom-0` (lu). Depuis ADR-0134, c'est l'écran qui défile, et la barre d'onglets et la barre du bien y sont fixées au même bord, au-dessus de lui (`z-30` contre `z-10`, lu).
  - À 390 × 844, page défilée de 400 px (mesuré) : le bouton est de 784 à 828, la barre d'onglets de 780 à 844. Le point central du bouton rend la barre d'onglets. À 360 × 740, même recouvrement.
  - Clavier simulé, haut à 508 : le bouton reste de 784 à 828, dessous. La barre du bien, elle, se pose sur le clavier (mesuré).
  - Le bouton ne se voit qu'en arrivant à la fin du formulaire (mesuré : de 635 à 679 au bas de la page, contacts sur place non montés).
  - Établi comment : `PropertyForm` réel dans la coque, avec une barre d'action à deux boutons à la place de `BarreDuBien`.
- Piste : au téléphone, rendre ce pied par `BarreDAction`, à la place de la barre du bien pendant l'édition, comme `PiedDEnregistrement`. Garde : aucun `sticky bottom-0` visible sous `md` dans une page de `/app` en mode document.
- Mesure (2026-12-23, 8277c0fea, mesureur) : relu `PropertyForm.tsx`, `PropertyDetailTabs.tsx`, `BarreDuBien.tsx` et `globals.css` ; banc temporaire (retiré : composants réels dans la vraie `AppShell`, React vivant, données simulées, CSS du dépôt, Chrome sans fenêtre en émulation mobile, 390 × 844 et 360 × 740 ; polices de repli, aucun téléphone), `PropertyDetailTabs` monté sur la section Édition avec la vraie barre du bien → page défilée de 400 px, le bouton est de 784 à 828 et la barre d'onglets de 780 à 844, dont le rendu couvre son centre (680 à 724 sous 676 à 740 en petit) ; clavier simulé de 336 px, la barre du bien monte à 439-508 et le bouton reste à 784-828 ; au bas de la page en 360 × 740 il est visible, de 427 à 471. Le constat tient. Classement : V7, ADR-0136 veut bien une barre d'action posée sur le clavier pour une édition, mais TCK-2639 donne cette place aux deux gestes du bien, et la piste les retire pendant l'édition.
- Mesure (2026-12-23, a8cea9543, delegue) : relu `PropertyForm.tsx`, `PropertyDetailTabs.tsx`, `BarreDuBien.tsx`, `PiedDEnregistrement.tsx`, `ReglagesDeBail.tsx`, `FicheDeLAgence.tsx`, TCK-2635, TCK-2639 et ADR-0136 ; aucun test lancé → le constat tient par lecture : le pied est toujours en `sticky bottom-0`, et la barre du bien est rendue quelle que soit la section. Trois écrans de `/app` (profil, fiche de l'agence, réglages de bail) mettent déjà « Enregistrer » dans la barre d'action tant qu'il y a des modifications, et rendent la navigation ensuite ; `PropertyForm` compte déjà les siennes (`dirtyCount`), mais son `<form>` n'a pas d'`id`, que le bouton rendu en portail doit nommer. Délégation : V7, la règle est écrite (TCK-2635, arbitrage du 2026-11-12 : la barre d'onglets ne s'efface que devant un enregistrement à faire ; ADR-0136 : la barre d'action d'une édition se pose sur le clavier) ; les deux gestes de TCK-2639 restent hors saisie et reviennent après l'enregistrement, aucun texte neuf, un commit la défait.
- Mesure (2026-12-23, 553fc0800, implementeur) : test sur `PropertyForm`, téléphone simulé → avant correctif, le pied est `sticky bottom-0`, la barre d'action ne reçoit rien et « Enregistrer » reste dans le pied après une modification ; `BarreDuBien` rend ses gestes même quand un formulaire à enregistrer est déclaré. Après, le bouton, seul, passe dans la barre et enregistre, les gestes du bien cèdent la place, et tout revient quand la valeur est rendue à l'identique ; dès `md`, le pied colle comme avant. Les cinq tests étaient rouges sans le correctif. Aucun navigateur joué.

### Les dialogues et les anciens panneaux de `/app` ne suivent pas le clavier : leur bouton d'envoi reste dessous
- Réf : P259.02
- Statut : fait · TCK-3149 — reste : l'essai sur l'iPhone du porteur, où Safari décale la fenêtre visible
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/ui/dialog.tsx:45-69`, `takussan-web/src/components/ui/sheet.tsx:82-117`, `takussan-web/src/components/payments/CreateInvoiceDialog.tsx:178`, `takussan-web/src/components/leases/LeaseRenewalDialog.tsx:188`, `takussan-web/src/components/owners/InviteOwnerSheet.tsx:170-173`, `takussan-web/src/components/property-dashboard/PropertyListFilters.tsx:552-555`
- Constat :
  - ADR-0133 (amendement, § 7 et 9) cale `FeuilleDuBas`, `PanneauDroit` et trois écrans pleins sur la fenêtre visible. `DialogContent` et `SheetContent` n'ont aucun réglage de saisie (lu). L'ADR ne nomme que les feuilles `side="bottom"` comme exclues, pas les dialogues.
  - Clavier simulé de 336 px (mesuré) :
    - « Créer la facture », 390 × 844, haut du clavier à 508 : le dialogue va de 16 à 828. Défilé jusqu'au bout, son bouton est de 768 à 812 ;
    - même dialogue, 360 × 740, haut du clavier à 404 : bouton de 664 à 708 ;
    - renouvellement d'un bail, première étape : « Suivant » de 543 à 587 (390), de 491 à 535 (360).
  - Mêmes primitives, avec champs (lu, non mesuré) : caution rendue, reversement, dépôt de document, invitation d'un bailleur ou d'un prestataire, filtres de « Mes biens ».
  - À vérifier sur un téléphone : Safari peut décaler la fenêtre visible, et laisser atteindre le bouton en glissant l'écran.
  - Établi comment : les deux dialogues réels, ouverts dans la coque.
- Piste : donner à `DialogContent` et `SheetContent` le réglage des deux autres primitives sous `md` (fenêtre visible, champ ramené en vue). Garde : le pendant de `saisie-des-surfaces.tck-2995.test.tsx`.
- Mesure (2026-12-23, 8277c0fea, mesureur) : relu `dialog.tsx`, `sheet.tsx` et ADR-0133 (amendement) ; banc temporaire (retiré : composants réels dans la vraie `AppShell`, React vivant, données simulées, CSS du dépôt, Chrome sans fenêtre en émulation mobile, 390 × 844 et 360 × 740 ; polices de repli, aucun téléphone), clavier simulé de 336 px, surface défilée au bout → « Créer la facture » de 768 à 812 pour un clavier à 508 (664 à 708 pour 404) ; renouvellement, étape des montants : « Suivant » de 610 à 654 (558 à 602) ; « Envoyer l'invitation » d'un bailleur, seulement lu par l'explorateur, de 526 à 570 (546 à 590). Précision : la première étape du renouvellement, que cite le constat, n'a que des sélecteurs de date ; c'est à la deuxième que le clavier s'ouvre. Caution rendue, reversement, dépôt de document et filtres non joués ; le décalage que Safari peut imposer reste à voir sur un téléphone. Classement : V7, ADR-0133 énumère les primitives qui suivent le clavier, sans les dialogues, et écrit que les `SheetContent` du bas n'en héritent pas ; le changement touche tous les dialogues, site public et console compris.
- Mesure (2026-12-23, a8cea9543, delegue) : relu `dialog.tsx`, `sheet.tsx`, `feuille-du-bas.tsx`, ADR-0133 et son amendement ; `grep -rl` hors tests → 103 fichiers rendent `<DialogContent`, 16 `<SheetContent`, site public et console `/super-admin` compris ; `DialogContent` borne sa hauteur sur `100dvh`, que le clavier d'iPhone ne réduit pas, et aucune des deux primitives n'a de réglage `saisie:`. Aucune décision écrite ne les couvre : l'amendement énumère les surfaces, et exclut les feuilles `side="bottom"` d'avant. Recommandation : donner à `DialogContent` et à `SheetContent` le réglage de `FeuilleDuBas` et `PanneauDroit`, par le seul variant `saisie:` sous `md` (surface dans la fenêtre visible, corps défilant, champ ramené en vue par `SuiviDeLaFenetre`), rien ne changeant hors saisie, et l'écrire en amendement d'ADR-0133, parce qu'une correction dans les primitives vaut mieux qu'un réglage par dialogue et que le motif est déjà éprouvé ; elle touche tous les dialogues de l'application et demande un amendement d'ADR (V6), donc au porteur ; manque : son accord sur la portée (partout, ou `/app` d'abord), et un essai sur son iPhone, où Safari décale la fenêtre visible.
- Mesure (2026-12-23, a8cea9543, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; suit la recommandation du délégué, portée entière puisque le réglage vit dans les primitives ; statut précédent : « retenu · à valider — V7 : étendre aux dialogues et aux anciens panneaux le réglage de saisie d'ADR-0133, qui ne les cite pas ».
- Mesure (2026-12-23, 553fc0800, implementeur) : banc Chrome sans fenêtre temporaire (retiré : primitives réelles avec les classes de leurs appelants et un contenu d'essai, CSS du dépôt, clavier simulé de 336 px, 390 × 844 et 360 × 740) → avant correctif, à 390, le bouton d'un dialogue long est de 768 à 812 pour un clavier à 508, celui du panneau d'invitation de 776 à 820. Après, onze formes de dialogue et de `Sheet` tiennent dans la fenêtre visible avec leur bouton, fenêtre décalée de 150 px comprise ; hors saisie, rien ne bouge. Le banc a montré que « Nouvelle conversation » sortait à moitié de l'écran à cause du correctif : réparé et gardé. Sans le suivi de la fenêtre, huit tests rougissent. Aucun téléphone employé.

### État des lieux au téléphone : « Pièce suivante » ouvre la pièce sans remonter, là où la précédente était défilée
- Réf : P259.03
- Statut : fait · TCK-3137
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/inventory/terrain/ParcoursDeTerrain.tsx:141-145`
- Constat :
  - `allerA` remet en haut le `<main>` (`#contenu-principal`). Sous `md`, ce `<main>` ne défile plus depuis ADR-0134 : c'est le document (lu).
  - Page défilée, puis cet appel joué tel quel : `scrollY` ne revient pas à 0 (mesuré : 201 à 390 × 844, 300 à 360 × 740).
  - L'agent qui valide en bas d'une pièce arrive donc en bas de la suivante, premiers éléments hors de vue. La flèche « pièce précédente » passe par la même fonction (lu).
  - C'est le seul `scrollTo` de `/app` qui vise le `<main>`, et aucun test de l'état des lieux ne porte sur lui (`grep`).
  - Établi comment : l'écran réel dans la coque, l'appel rejoué dans Chrome ; l'enchaînement de deux pièces n'a pas été joué.
- Piste : remonter ce qui défile vraiment, document ou `<main>`, par une aide partagée. Garde : au téléphone, changer de pièce remonte le document.
- Mesure (2026-12-23, 8277c0fea, mesureur) : relu `allerA` et ses deux appelants ; banc temporaire (retiré : composants réels dans la vraie `AppShell`, React vivant, données simulées, CSS du dépôt, Chrome sans fenêtre en émulation mobile, 390 × 844 et 360 × 740 ; polices de repli, aucun téléphone), `InventoryDetail` sur un brouillon de trois pièces, page défilée au bout, puis « Pièce suivante » réellement touché → le `PATCH` part, le titre passe de « Séjour » à « Cuisine » et `scrollY` reste à 201 (305 en 360 × 740) ; la flèche « pièce précédente », jouée à 390 × 844, laisse aussi 201. L'enchaînement que l'explorateur n'avait pas joué est donc établi. Classement : A1, le code demande déjà la remontée en haut à chaque changement de pièce, il vise seulement le `<main>` qui ne défile plus sous `md` depuis ADR-0134.
- Mesure (2026-12-23, a8cea9543, implementeur) : test de « Pièce suivante » puis de la flèche sur `ParcoursDeTerrain` → avant correctif, la position du document reste à 305 quand la pièce change, le `<main>` seul revient à 0. Après, `remonterEnHaut()` remonte les deux ; ablation de chacun des deux appels : rouge à chaque fois.

### État des lieux au téléphone : l'en-tête de la pièce colle 56 px trop bas, et la page défile dans la bande laissée au-dessus
- Réf : P259.04
- Statut : fait · TCK-3139
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/inventory/terrain/ParcoursDeTerrain.tsx:356-357`, `takussan-web/src/components/layout/AppShell.tsx:247-254`, `takussan-web/src/app/globals.css:376-378`
- Constat :
  - L'écran déclare `conversation`, et la coque ne rend alors aucun en-tête. Mais `--haut-colle` vaut 3,5 rem sur toute route en mode document, en-tête présent ou non (lu).
  - L'en-tête propre à l'écran est à 56 px du haut, dès l'ouverture et page défilée (mesuré, aux deux tailles). Page défilée, les photos passent dans la bande au-dessus de lui (vu sur la capture).
  - Avec la barre d'action de 109 px, l'écran perd ainsi 56 px de plus, sur un parcours fait debout, au téléphone.
  - Le parcours est le seul écran hors messagerie qui déclare `conversation` (`grep`).
  - Établi comment : `InventoryDetail` réel, brouillon de trois pièces, dans la coque.
- Piste : `--haut-colle` à 0 quand la coque ne rend pas d'en-tête (`:has([data-slot="en-tete-mobile"])`). Garde : la règle dans `CoqueHauteur.test.tsx`, et l'en-tête de la pièce à 0.
- Mesure (2026-12-23, 8277c0fea, mesureur) : relu `ParcoursDeTerrain.tsx`, `AppShell.tsx` et `globals.css` ; banc temporaire (retiré : composants réels dans la vraie `AppShell`, React vivant, données simulées, CSS du dépôt, Chrome sans fenêtre en émulation mobile, 390 × 844 et 360 × 740 ; polices de repli, aucun téléphone) → aucun en-tête de coque dans le document, `--haut-colle` à 3,5 rem, en-tête de la pièce de 56 à 129 px, à l'ouverture comme page défilée, aux deux tailles ; page défilée de 150 px, la zone des photos se voit au-dessus de lui (capture). Le récapitulatif à signer, lui, garde l'en-tête de la coque : il n'est pas touché. Classement : A1, ADR-0134 § 2 définit `--haut-colle` comme la hauteur de l'en-tête visible, 0 quand il n'y est pas.
- Mesure (2026-12-23, a8cea9543, implementeur) : `AppShell` montée sur une route d'état des lieux avec `conversation` déclarée, et banc Chrome temporaire (retiré, coque réduite, CSS du dépôt, 390 × 844 et 360 × 740) → avant correctif, la règle des 3,5 rem s'applique sans en-tête et la pièce colle à 56 px. Après, elle colle à 0, et reste à 56 quand la coque a son en-tête ; ancienne règle remise : le test rougit.

### Sous une barre d'action plus haute que 69 px, la fin de la page reste cachée : note d'une pièce, mention d'une signature, récapitulatif d'un bail
- Réf : P259.05
- Statut : fait · TCK-3141
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/app/globals.css:400-402,697-720`, `takussan-web/src/components/ui/barre-d-action.tsx:29-32`, `takussan-web/src/components/inventory/terrain/ParcoursDeTerrain.tsx:382-401`, `takussan-web/src/components/inventory/terrain/RecapEtSignatures.tsx:266-280`, `takussan-web/src/components/leases/CreateLeaseForm.tsx:1327-1332`
- Constat :
  - Le `<main>` réserve une hauteur écrite d'avance : 69 px, ou 73 avec `taille="action"` (lu). Trois écrans y mettent plus.
  - Page défilée au bout :
    - parcours : barre de 109 px ; le champ « Note de la pièce » finit 19 px dessous, aux deux tailles (mesuré) ;
    - récapitulatif à signer : barre de 109 px ; la mention « Une signature est définitive » finit 23 px dessous à 360 × 740 (mesuré) ;
    - dernière étape d'un bail : les deux boutons empilés font une barre de 129 px pour 73 réservés (mesuré). Le formulaire garde 24 px de marge basse (lu) : 32 px cachés, à vérifier sur l'écran réel.
  - Une ligne d'alerte dans la barre du parcours la rend plus haute encore (lu). Le toast et le dock flottant lisent la même variable (lu).
  - `BarreDeSelectionDeLaCoque` publie déjà sa hauteur mesurée (lu).
  - Établi comment : les deux écrans d'état des lieux réels ; pour le bail, sa barre recopiée dans une page d'essai.
- Piste : faire publier sa hauteur réelle à `BarreDAction`, comme la barre de sélection, la valeur écrite restant le repli. Garde : une barre à deux lignes pose sa hauteur dans `--barre-d-action-hauteur`.
- Mesure (2026-12-23, 8277c0fea, mesureur) : relu `globals.css`, `barre-d-action.tsx` et `BarreDeSelectionDeLaCoque.tsx` ; banc temporaire (retiré : composants réels dans la vraie `AppShell`, React vivant, données simulées, CSS du dépôt, Chrome sans fenêtre en émulation mobile, 390 × 844 et 360 × 740 ; polices de repli, aucun téléphone), page défilée au bout → parcours : barre de 108 à 109 px pour 69 réservés, le champ de note finit 19 px dessous, aux deux tailles ; récapitulatif à signer : la mention finit 23 px dessous, aux deux tailles ; dernière étape du bail, jouée cette fois sur le vrai formulaire : barre de 129 px pour 73 réservés, le formulaire passe 32 px dessous, mais 24 sont sa marge vide, et c'est la dernière ligne sur les garants qui perd 8 px, pas le récapitulatif lui-même. Le constat tient, moins fort pour le bail. Classement : A1, ADR-0134 § 2 veut que le `<main>` réserve la hauteur de la barre d'action, et la barre de sélection publie déjà la sienne.
- Mesure (2026-12-23, a8cea9543, implementeur) : banc Chrome temporaire (retiré : vraie `BarreDAction` dans une coque réduite, CSS du dépôt, 390 × 844 et 360 × 740) → avant correctif, sous une barre de 109 px, les 40 derniers px de la page restent cachés. Après, la barre publie 109 px et le dernier champ finit au ras d'elle ; à 69 px, rien ne change. Les écrans du bail et des signatures n'ont pas été rejoués. Test de la hauteur publiée, suivie et retirée ; sans la publication : rouge.

### Sur trois écrans pleins sans barre d'action, l'en-tête et son « ✕ » s'effacent sans la pastille qui les rappelle
- Réf : P259.06
- Statut : fait · TCK-3147
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/layout/AppShell.tsx:158,377-390`, `takussan-web/src/components/maintenance/MaintenanceForm.tsx:214`, `takussan-web/src/app/(dashboard)/app/inventories/new/page.tsx`, `takussan-web/src/components/visits/compte-rendu/EtMaintenant.tsx:530-536`
- Constat :
  - L'effacement est actif sur toute route en mode document ; la pastille n'est rendue que si la barre d'onglets l'est (lu).
  - `/app/maintenance/new` et `/app/inventories/new` : défilé de 300 px, l'état « barres effacées » est posé, sans onglets ni pastille (mesuré sur la coque seule ; témoin `/app/leases` : pastille présente). Le formulaire du personnel et le choix du bail n'y montent pas de barre d'action (lu).
  - « Et maintenant ? » d'une visite, quand aucune question n'est posée, est dans le même cas (lu) : « Passer » part avec l'en-tête.
  - Il reste à remonter de 24 px, puis l'en-tête repart après 2,5 s (lu). ADR-0134 § 3 prévoit la pastille dès que les barres sont effacées.
  - Établi comment : test temporaire sur trois routes.
- Piste : rendre la pastille dès que l'effacement est actif, ou ne pas effacer un en-tête « ✕ » (ADR-0136 ne cite l'effacement que pour le profil `liste`). Garde : aucune route n'efface ses barres sans moyen de les rappeler.
- Mesure (2026-12-23, 8277c0fea, mesureur) : relu `AppShell.tsx`, `useEffacementDesBarres.ts`, `SuiteDeLaVisite.tsx`, ADR-0134 § 3 et ADR-0136 ; banc temporaire (retiré : composants réels dans la vraie `AppShell`, React vivant, données simulées, CSS du dépôt, Chrome sans fenêtre en émulation mobile, 390 × 844 et 360 × 740 ; polices de repli, aucun téléphone) à 360 × 740, page longue d'essai défilée de 300 px → sur `/app/inventories/new` et `/app/maintenance/new`, en-tête sorti de l'écran, ni onglets ni pastille ; remonter de 20 px ne le rend pas, de 30 px oui, et il repart 2,9 s plus tard ; témoin `/app/leases` : pastille présente. Limite : le formulaire du personnel seul, sans le choix du bien, ne défile que de 38 px et n'efface rien ; le défaut demande donc une page plus longue. « Et maintenant ? » est lu, non joué. Classement : V7, la piste laisse deux options et les textes n'en tranchent aucune : ADR-0134 attache une pastille aux barres effacées, ADR-0136 ne prévoit l'effacement que pour le profil `liste`.
- Mesure (2026-12-23, a8cea9543, delegue) : relu `AppShell.tsx` (`barreDOnglets`, `documentDefile`), `useEffacementDesBarres.ts`, `plein-ecran.ts`, ADR-0134 (décision et § 3), ADR-0136 et TCK-2990 ; aucun test lancé → le constat tient par lecture : l'effacement dépend de `documentDefile`, la pastille de `documentDefile && barreDOnglets`, d'où l'écart sur tout écran `plein-ecran` sans barre d'action. Délégation : V7, les textes portent l'option retenue : la décision d'ADR-0134 vise « toute page de `/app` qui porte la barre d'onglets », ADR-0136 ne donne l'effacement qu'au profil `liste` et retire déjà les onglets au `formulaire` ; les écrans pleins qui ont une barre d'action gardent déjà leur en-tête (« jamais effacées : barre d'action présente »), ceux-ci font donc comme eux ; aucun texte ni élément neuf, une condition à défaire ; le coût est de 56 px d'en-tête qui restent.
- Mesure (2026-12-23, 553fc0800, implementeur) : `AppShell` montée, téléphone simulé, défilée de 300 px → avant correctif, `data-barres-effacees` est posé sans pastille sur `/app/inventories/new`, `/app/maintenance/new` et sur un écran plein déclaré par la page (le cas de « Et maintenant ? ») : trois tests rouges. Après, l'en-tête reste et aucune pastille n'est rendue ; sur `/app/leases`, les barres s'effacent et la pastille les rappelle, avant comme après.

### Refermer une feuille du bas efface l'en-tête et la barre d'onglets, sans que personne n'ait défilé
- Réf : P259.07
- Statut : fait · TCK-3143
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/hooks/useVerrouDeDefilement.ts:75-92`, `takussan-web/src/components/layout/useEffacementDesBarres.ts:113-137`
- Constat :
  - Feuille ouverte, le verrou ramène `scrollY` à 0 ; à la fermeture, il rend la position. L'effacement lit ce retour comme un défilement vers le bas de plus de 40 px (lu).
  - Page à 600 px, barres visibles : 200 ms après la fermeture, elles sont effacées (mesuré dans Chrome, les deux crochets réels dans une page d'essai).
  - `FeuilleDuBas` et `PanneauDroit` posent ce verrou au téléphone (lu) : « ⋯ » d'une fiche, gestes d'un bail. Une page qui porte une barre d'action n'est pas touchée (lu).
  - Le focus rendu au bouton « ⋯ » de l'en-tête finirait donc dans une barre sortie de l'écran (à vérifier, l'ordre des deux événements n'a pas été joué).
  - Établi comment : ouverture, attente, fermeture, état lu sur `<html>`.
- Piste : ignorer le défilement que le verrou produit (`ATTRIBUT_POSITION_VERROUILLEE` et `positionVerticale()` existent déjà). Garde : ouvrir puis refermer laisse les barres dans leur état.
- Mesure (2026-12-23, 8277c0fea, mesureur) : relu les deux crochets ; banc temporaire (retiré : composants réels dans la vraie `AppShell`, React vivant, données simulées, CSS du dépôt, Chrome sans fenêtre en émulation mobile, 390 × 844 et 360 × 740 ; polices de repli, aucun téléphone) à 390 × 844 seulement, vraie `FeuilleDuBas` sur `/app/leases`, page à 600 px, barres visibles → feuille ouverte, `scrollY` vaut 0 ; 200 ms après la fermeture, `data-barres-effacees` est posé et l'en-tête sort (de −56 à 0 à la fin) ; témoin sans feuille, même position et même attente : barres toujours visibles. Le point laissé « à vérifier » est joué : un bouton de l'en-tête qui avait le focus à l'ouverture le retrouve, dans une barre sortie de l'écran. `PanneauDroit` pose le même verrou (lu). Classement : A1, ADR-0134 § 3 n'efface les barres qu'au défilement vers le bas ou après 2,5 s de repos, et `useVerrouDeDefilement` publie déjà la position réelle à lire.
- Mesure (2026-12-23, a8cea9543, implementeur) : les deux crochets réels dans un banc Chrome temporaire (retiré, page à 600 px, 390 × 844 et 360 × 740) → avant correctif, barres effacées 200 ms après la fermeture. Après, visibles à 200 ms puis parties au repos, et des barres déjà effacées le restent, feuille ouverte comme refermée. Trois tests avec le vrai verrou ; sans la garde, deux rougissent, sans la position réelle à l'abonnement, le troisième.

## Angle 260 — Coffre de documents

*Exploré le 2026-12-23 sur `pre-dev` c6757d592, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : ADR-0099 (par extraits), `DocumentPolicy`, `app/Services/Documents` (coffre, coffre de l'agence, archive, recherche, visibilité, rappels, auteurs), les contrôleurs des documents, des versions, des liens et des archives, `DocumentVersionService`, `MediaCleanup`, `PruneEndedKycPieces`, l'effacement d'un compte, et au front `CoffreDeDocuments`, la fiche et leurs requêtes. Mesures : un test temporaire (retiré), base de test, charge 5 à 7 sur 8 cœurs. Limites : disque simulé, jamais R2 ; aucun écran joué dans un navigateur.*

*Sans défaut relevé : le locataire garde la lecture de son bail terminé, le coffre et l'archive passent par les mêmes règles, et la purge des archives efface leurs fichiers (lu).*

### L'agent suspendu ou retiré partage encore les documents du bien qu'il a saisi : il crée un lien public, lit les jetons des autres et télécharge le fichier que la fiche lui refuse
- Réf : P260.01
- Statut : fait · TCK-3144
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Policies/DocumentPolicy.php:119-141`, `takussan-api/app/Policies/BasePolicy.php` (`landlordWrites`), `takussan-api/app/Http/Controllers/Api/DocumentShareLinkController.php:29-59`
- Constat :
  - `share` accorde le partage au titulaire du porteur (`$porteur->user_id`) par `landlordWrites`, qui ne refuse que le bailleur bloqué ou parti (lu). Pour un bien saisi par un agent, `properties.user_id` est cet agent.
  - `reaches`, que lit `view`, passe par `BailleurDuBien`, qui exige un profil propriétaire (lu). Les deux règles divergent donc.
  - Document déposé par l'admin sur le bien de l'agent, puis agent suspendu, et de même agent retiré (mesuré, mêmes résultats) :
    - `GET /api/documents/{id}` → 403 ;
    - `GET …/share-links` → 200, avec le jeton du lien de l'admin ;
    - `POST …/share` → 201, et le lien rend le contenu du fichier ;
    - `DELETE …/share/{lien de l'admin}` → 204.
  - P218.06 (TCK-2295) a fermé la branche du téléverseur et testé `share` sur ses propres documents, pas celle du titulaire du bien.
  - Établi comment : lecture, puis requêtes HTTP de test après `TeamMemberSuspensionService::suspend` et `AgencyMemberRemovalService::remove`.
- Piste : juger cette branche par `bailleurEcrit` quand le porteur est un bien, et garder l'identité pour une fiche client ou un profil. Test : agent suspendu et agent retiré × lister, créer, révoquer un lien → 403 ; le bailleur du bien et le sujet d'une fiche gardent le geste.
- Mesure (2026-12-23, 822e27c89, mesureur) : relu `DocumentPolicy::share` (la branche du titulaire passe par `landlordWrites`) et `BasePolicy::bailleurEcrit` ; test temporaire (retiré, base de test, disque simulé, charge 5 sur 8 cœurs), document déposé par l'admin sur le bien saisi par l'agent → agent suspendu et agent retiré, mêmes résultats : fiche 403, liste des liens 200 avec le jeton de l'admin, création 201, téléchargement par ce lien 200, révocation du lien de l'admin 204 ; témoins qui passent partout : agent actif (branche du personnel), bailleur du bien, sujet d'une fiche client. Le constat tient en entier. Classement : A1, ADR-0031 dit que `properties.user_id` est une colonne de bailleur, lue par `BailleurDuBien`, et que l'agent suspendu ou retiré « n'est plus rien pour ces lignes » ; aucun appelant légitime ne perd le geste.
- Mesure (2026-12-23, 9c00a83b7, implementeur) : test écrit d'abord : document déposé par l'admin sur le bien saisi par l'agent, agent suspendu et agent retiré, liste des liens 200 au lieu de 403 → sur un bien, la branche du titulaire de `share` passe par `bailleurEcrit` ; lister, créer et révoquer rendent 403, et le bailleur, le propriétaire d'un bien sans agence et le sujet d'une fiche client gardent les trois gestes. `AgentCreateurDocumentsDuBienTest` : 8 verts ; correctif retiré : 2 rouges ; règle étendue à tout porteur : le témoin de la fiche rougit.

### Le lien de partage d'un document supprimé rend une erreur 500, et la page du destinataire propose de réessayer
- Réf : P260.02
- Statut : fait · TCK-3146
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Http/Controllers/Api/DocumentShareLinkController.php:71-111`, `takussan-api/app/Services/Model/DocumentShareLinkService.php:35-67`, `takussan-web/src/components/share/ShareReception.tsx:31-37,175-190`
- Constat :
  - `Document` est supprimé en douceur : `$link->document` devient nul, et ni `validate` ni le contrôleur ne le vérifient (lu). La suppression ne révoque pas les liens (lu).
  - Document supprimé par `DELETE /api/documents/{id}` (204), puis `GET /api/share/{token}` → 500, `GET …/download` → 500, `revoked_at` toujours nul (mesuré).
  - La page de réception traite 401, 410 et 404. Un 500 tombe dans l'erreur générique, avec une reprise qui ne peut pas aboutir (lu, écran non joué).
  - Établi comment : lecture, puis requêtes HTTP de test.
- Piste : rendre 410 quand le document n'existe plus, comme un lien révoqué ; la page sait déjà le dire. Test : lien, suppression, `show` et `download` → 410.
- Mesure (2026-12-23, 822e27c89, mesureur) : relu `DocumentShareLinkService::validate`, le contrôleur et `ShareReception` ; test temporaire (retiré, base de test, disque simulé, charge 5 sur 8 cœurs) → lien 200, `DELETE` du document 204, puis lecture 500 « Server Error », téléchargement 500, `revoked_at` nul. La page de réception n'a pas été jouée : lu, 410 mène à « Ce lien n'est plus valide », tout autre code à une erreur avec reprise. Classement : A1, le contrat existe des deux côtés (410 pour un lien qui ne vaut plus, `DocumentShareLinkTest` pour l'expiré et le révoqué, et la page qui le lit) ; ni texte ni écran neuf.
- Mesure (2026-12-23, 9c00a83b7, implementeur) : test écrit d'abord : document supprimé, lecture du lien 500 → `validate` rend 410 `share_link.revoked` quand le document n'existe plus, à la lecture et au téléchargement, et avant la demande de mot de passe. `DocumentShareLinkTest`, `DocumentShareLinkDownloadTest` et `DocumentShareLinkPasswordTransportTest` : 30 verts ; contrôle retiré : 500 ; contrôle placé après le mot de passe : 401 pour le lien protégé. Page de réception inchangée, non rejouée dans un navigateur.

### Un compte effacé laisse « Mes pièces » intactes, et son lien de partage sert encore sa carte d'identité sous son nom
- Réf : P260.03
- Statut : validé — à l'effacement d'un compte, les liens qu'il a créés vers ses propres pièces sont révoqués, et les pièces déposées sur le compte sont supprimées, fichier compris ; seules restent celles que la loi ou un dossier d'agence impose, renommées sans nom de personne et datées pour leur purge, comme les pièces de profil ; test : aucun lien ne répond, aucun `Document` du compte ne porte le nom d'origine, une pièce d'un dossier d'agence reste renommée
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Account/AccountDeletionService.php:341-470,845-870`, `takussan-api/app/Console/Commands/PruneEndedKycPieces.php:47-62`, `takussan-api/app/Http/Requests/Api/StoreDocumentShareLinkRequest.php` (`rules`), `takussan-web/src/content/legal/privacy.ts` (§ 6)
- Constat :
  - L'effacement renomme les pièces des profils (P64.02, TCK-1061). Il ne lit ni les documents rattachés au compte lui-même (`documentable_type = User`, la cible par défaut de l'ajout au coffre), ni les liens de partage (lu).
  - Compte sans profil, pièce `id_card` nommée « CNI_Aminata_Diop » déposée sur soi, lien partagé, puis `anonymize()` (mesuré) :
    - document non supprimé, nom du document, du média et du fichier inchangés ;
    - `GET /api/share/{token}` sans session → 200, avec « CNI_Aminata_Diop » ; `download` → 200 ;
    - `media:cleanup` ne retire rien.
  - `kyc:prune-ended-pieces` ne parcourt que les profils et les dossiers d'agence (lu) : rien ne supprime jamais ces pièces.
  - Le front borne un lien à 30 jours ; l'API accepte une échéance à cinq ans (mesuré : 201).
  - La politique dit les données d'identification du compte « effacées ou anonymisées » après le délai (lu, § 6).
  - Établi comment : lecture, puis dépôt et partage par HTTP, effacement par le service.
- Piste : à l'effacement, révoquer les liens créés par le compte vers ses propres pièces, et décider du sort de celles-ci (suppression, ou conservation datée et renommée comme les pièces de profil). Test : après effacement, aucun lien du compte vers ses pièces ne répond, et aucun `Document` du compte ne porte le nom d'origine.
- Mesure (2026-12-23, 822e27c89, mesureur) : relu `anonymize`, `endProfiles` et `PruneEndedKycPieces` (profils et dossiers d'agence seuls) ; test temporaire (retiré, base de test, disque simulé, charge 5 sur 8 cœurs), compte sans profil, `id_card` déposée sur soi par HTTP, lien à cinq ans accepté (201), puis `anonymize()` → sans session, lecture 200 avec « CNI_Aminata_Diop » et téléchargement 200 ; document non supprimé, nom du document, du média et du fichier inchangés ; six ans plus tard, après `kyc:prune-ended-pieces` et `media:cleanup`, il est toujours en base. Le constat tient. Classement : V3, supprimer ou conserver ces pièces, et pour combien de temps, est une décision de conservation de données personnelles.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V3 : sort des pièces déposées sur le compte et de leurs liens à l'effacement ».

### Bien supprimé : les liens publics de ses documents répondent toujours, et l'agence ne peut plus les révoquer
- Réf : P260.04
- Statut : validé — supprimer un bien, un bail ou une fiche client révoque les liens publics de ses documents, et un lien dont le porteur est déjà supprimé rend 410 ; la restauration ne les rouvre pas ; l'agence lit et révoque les liens d'un document au porteur supprimé ; test : les trois porteurs, un collègue qui liste et révoque, puis la restauration → toujours 410
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Policies/DocumentPolicy.php:119-141,172-178,259-268`, `takussan-api/app/Services/Model/DocumentShareLinkService.php:35-67`
- Constat :
  - Lien créé par un admin, puis bien supprimé : `GET /api/share/{token}` et `download` → 200 (mesuré).
  - Un autre admin de l'agence : liste des liens 403, révocation 403 (mesuré). Le porteur supprimé se lit nul, donc la branche du personnel ne vaut plus (lu). Le téléverseur, lui, liste encore : 200 (mesuré).
  - Même cause que P257.02, qui porte sur la lecture d'une pièce d'état des lieux ; ici, c'est un accès public qui reste ouvert. Un bail ou une fiche client supprimés suivent le même code (à vérifier).
  - Aucun texte ne dit si le lien doit survivre à la suppression du bien.
  - Établi comment : lecture, puis requêtes HTTP de test, trois comptes.
- Piste : lire le porteur corbeille comprise pour lister et révoquer, et décider si un lien se ferme avec son porteur. Test : bien supprimé, un collègue révoque → 204, puis le lien rend 410.
- Mesure (2026-12-23, 822e27c89, mesureur) : relu `share`, `agencyOf` et `validate` ; test temporaire (retiré, base de test, disque simulé, charge 5 sur 8 cœurs), lien d'un admin, puis porteur supprimé → lecture et téléchargement publics 200 ; un autre admin 403 à la liste et à la révocation ; le téléverseur 200 et 204 ; le bailleur 403 et 403. Le point « à vérifier » l'est : un bail et une fiche client supprimés rendent exactement les mêmes codes. Classement : V3, aucun texte ne dit si l'accès public survit au porteur, et le correctif change qui atteint les liens d'un document au porteur supprimé, comme P257.02.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V3 : un lien public doit-il se fermer avec son bien, son bail ou sa fiche ».

### Restaurer une ancienne version garde l'échéance de la version remplacée : une pièce qui expire dans 5 jours s'affiche valable un an
- Réf : P260.05
- Statut : validé — au remplacement, l'échéance du document se garde dans les propriétés de la version sortante ; à la restauration, sous le même verrou que l'envoi, l'échéance de la version restaurée est reposée, ou vidée si elle n'est pas connue, et la vérification est vidée et journalisée (`document_verification_reset`) ; une pièce de profil est refusée par `document.profile_piece_not_versioned`, livré dans le même ticket ; une assurance sans échéance ne vaut plus « Assuré » ; test : le scénario mesuré rend 2026-12-28
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Document/DocumentVersionService.php:119-159`, `takussan-api/app/Services/Documents/DocumentExpiryReminder.php:58-75`
- Constat :
  - `restoreVersion` ne change que `is_active` et le journal (lu). L'échéance vit sur le document, pas sur la version : celle du fichier d'origine est perdue au premier remplacement (lu).
  - Document à échéance du 2026-12-28, version 2 avec une échéance au 2027-12-23, puis restauration de la version 1 → version active 1, `expiry_date` 2027-12-23 (mesuré).
  - La marque « expire dans N jours », le compte du coffre et les rappels à J-60 et J-7 lisent cette colonne (lu) : aucun ne partira pour la vraie date.
  - P231.03 (TCK-2300) a traité l'envoi d'une version, pas la restauration. La vérification, vidée à l'envoi, ne revient pas à la restauration (lu).
  - La restauration ne prend pas non plus le verrou que prend l'envoi (lu) : deux gestes simultanés pourraient laisser deux versions actives (à vérifier).
  - Établi comment : lecture, puis envoi, restauration et relecture par HTTP.
- Piste : garder l'échéance dans les propriétés de chaque version et la reposer à la restauration ; pour une version qui n'en porte pas, la vider, comme TCK-2300 à l'envoi. Prendre le même verrou. Test : le scénario ci-dessus rend 2026-12-28.
- Mesure (2026-12-23, 822e27c89, mesureur) : relu `restoreVersion` (ni échéance, ni vérification, ni verrou) et `uploadVersion` ; test temporaire (retiré, base de test, disque simulé, charge 5 sur 8 cœurs), échéance au 2026-12-28, version 2 au 2027-12-23, restauration de la version 1 → 200, version active 1, échéance rendue 2027-12-23 ; les propriétés des deux versions ne portent aucune échéance, celle d'origine est donc perdue. Les deux gestes simultanés n'ont pas été joués. Classement : V7, la décision du porteur sur P231.03 ne vise que la nouvelle version et TCK-2300 laisse la restauration de côté par écrit ; reste à choisir ce qu'affiche une version sans échéance connue (le cas de toutes celles d'aujourd'hui) et ce que devient la vérification.
- Mesure (2026-12-23, 9c00a83b7, delegue) : relu `restoreVersion` et `uploadVersion`, `DocumentPolicy::delete`, `liveInsuranceDocuments`, les routes des documents, P231.03 et TCK-2300 → le constat tient au code ; le porteur a décidé qu'une nouvelle version vide la vérification et l'échéance (P231.03, 2026-10-25), mais TCK-2300 écrit que cette décision « ne vise que la nouvelle version » ; `restoreVersion` ne refuse pas une pièce de profil, alors que `uploadVersion` le fait ; aucune route ne corrige l'échéance d'un document existant ; le badge « Assuré » tient une échéance nulle pour vivante. Recommandation : étendre la règle de P231.03 à la restauration, sous le même verrou que l'envoi : au remplacement, garder l'échéance du document dans les propriétés de la version sortante ; à la restauration, reposer celle de la version restaurée, ou vider l'échéance si elle n'est pas connue ; vider la vérification et la journaliser (`document_verification_reset`) ; refuser une pièce de profil par le 422 `document.profile_piece_not_versioned` ; pourquoi : une échéance absente trompe moins qu'une échéance fausse, et un fichier restauré n'est pas celui qui a été vérifié ; non validé parce que la décision écrite exclut ce cas, et que vider la vérification d'une pièce de profil en rendrait la suppression à son titulaire (`DocumentPolicy::delete`, V2 et V3) si le refus n'était pas livré avec ; manque : l'accord du porteur sur la vérification vidée, et sur l'échéance vide des versions d'aujourd'hui, qui supprime leurs rappels, ne se corrige que par une nouvelle version et laisserait une assurance « Assuré » sans fin.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V7 : échéance et vérification d'une version restaurée ».

### Un dépôt dont le fichier ne s'écrit pas rend 422 mais laisse le document en base, sans fichier, et un nouvel essai en crée un second
- Réf : P260.06
- Statut : fait · TCK-3148
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Http/Controllers/Api/DocumentController.php:192-204`
- Constat :
  - `Document::create()` précède `addMediaFromRequest()`, sans transaction (lu).
  - Disque des médias inexistant, `POST /api/documents` → 422 `media.file_rejected`, une ligne créée ; la liste du bien rend « Titre foncier » avec `file_url` nul (mesuré).
  - L'écran dit l'échec, la personne recommence : la ligne vide reste à côté de la bonne (déduit, à vérifier). Une panne réelle de R2 n'a pas été jouée.
  - Établi comment : lecture, puis requête HTTP de test avec un disque absent de la configuration.
- Piste : créer la ligne et ranger le fichier dans une transaction, ou retirer la ligne si le fichier échoue. Test : disque en échec → aucun document créé.
- Mesure (2026-12-23, 822e27c89, mesureur) : relu `DocumentController::store` (création, puis fichier, sans transaction) ; test temporaire (retiré, base de test, disque simulé, charge 5 sur 8 cœurs) → disque absent de la configuration : 422 `media.file_rejected` et une ligne sans média, un second essai en laisse une seconde, la liste du bien rend deux « Titre foncier » au `file_url` nul (le point « à vérifier » l'est, côté API) ; disque configuré dont l'écriture échoue, cas non relevé par le constat : 500, et restent en base le document ET sa ligne de média, sans fichier. Panne réelle de R2 non jouée. Classement : A1, une création refusée ne doit rien créer : c'est ce que la réponse d'erreur annonce à l'appelant ; aucun choix de produit, la transaction couvre les deux cas.
- Mesure (2026-12-23, 9c00a83b7, implementeur) : tests écrits d'abord : disque absent (422) et disque dont l'écriture lève (500), un document reste en base dans les deux cas → la ligne et son fichier sont créés dans une même transaction ; mêmes codes de réponse, ni document ni média en base. `DocumentTest`, `DocumentInterneEcritureTest` et `DocumentVersionTest` : 36 verts ; transaction retirée : les 2 cas rougissent. Panne simulée par un adaptateur, R2 réel non joué. Le dossier de réservation (`BookingDossierService::upload`) crée aussi la ligne avant le fichier sans transaction (lu) : hors de ce ticket.

### Une archive déjà préparée reste servie 24 heures même si le dossier a changé, et l'écran n'offre pas de la refaire
- Réf : P260.07
- Statut : fait · TCK-3152
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/documents/coffre/CoffreDeDocuments.tsx:164-188`, `takussan-api/app/Http/Controllers/Api/DocumentVaultArchiveController.php` (`store`, `index`), `takussan-api/app/Models/DocumentVaultArchive.php` (`DUREE_EN_HEURES`)
- Constat :
  - Au-delà de 40 entrées, « Tout télécharger » passe par une archive préparée, gardée 24 h (lu).
  - Tant qu'elle est `ready`, le bouton la télécharge et ne fait plus de demande (lu). L'API, elle, remplacerait l'archive terminée à une nouvelle demande (lu).
  - Une quittance ajoutée entre-temps manque donc dans le fichier, sans que l'écran le dise : il annonce seulement « prête » (lu, `fr.json`).
  - ADR-0099 fixe la durée de 24 h et le jugement à la construction ; il ne parle pas d'un dossier modifié depuis.
  - Établi comment : lecture des deux côtés, non joué.
- Piste : comparer `entries_count` ou la date de l'archive au dossier affiché, et redemander quand ils diffèrent, ou offrir « Préparer à nouveau ». Test de composant : archive prête, dossier plus grand → une demande part.
- Mesure (2026-12-23, 822e27c89, mesureur) : relu `CoffreDeDocuments`, `DocumentVaultArchiveController::store` (une demande remplace bien l'archive terminée) et ADR-0099 (§ 5 à 8 de l'amendement du 2026-11-14) ; test de composant temporaire (retiré), dossier de 41 entrées et archive prête de 12 → un clic télécharge l'ancienne archive, aucune demande ne part, et l'écran dit seulement « est prête. Elle reste disponible 24 heures ». Même forme dans `ToutTelechargerLesQuittances.tsx` (page des paiements), absente du constat (lu). Classement : V7, la durée de 24 h est décidée et le cas du dossier modifié ne l'est pas ; les deux options changent ce que voit la personne, la seconde avec un texte neuf.
- Mesure (2026-12-23, 9c00a83b7, delegue) : relu `CoffreDeDocuments`, `ToutTelechargerLesQuittances`, `DocumentVaultArchiveController::store`, `ArchiveDuCoffre::construire`, ADR-0099 (amendements TCK-2812 et TCK-2915) et TCK-2916 → le constat tient sur les deux écrans ; une nouvelle demande efface l'archive prête, fichier compris, avant que la suivante soit bâtie ; l'API rend déjà `created_at` et `entries_count` ; la page des paiements ne connaît pas le nombre de quittances (écrit dans TCK-2916), elle ne peut donc pas comparer ; aucun texte ne traite d'un dossier modifié depuis. Recommandation : offrir « Préparer à nouveau » à côté de « Télécharger l'archive », sur les deux écrans, et dire dans la note la date et l'heure de préparation ; pourquoi : la même règle vaut pour les deux écrans, elle couvre aussi un document remplacé à nombre égal, et la personne prévenue que son archive est prête la reçoit au premier clic, alors que la refaire d'office la ferait attendre de nouveau ; non validé parce que c'est un geste et un texte neufs sur deux écrans, et qu'aucune décision écrite ne départage les options ; manque : le choix du porteur entre ce geste et la refaite d'office, et la place du bouton au téléphone.
- Mesure (2026-12-23, 9c00a83b7, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; suit la recommandation du délégué : la même règle vaut pour les deux écrans, dont un ne connaît pas le nombre de quittances ; statut précédent : « retenu · à valider — V7 : refaire l'archive d'office, ou offrir « Préparer à nouveau » ».
- Mesure (2026-12-23, e365dabe1, implementeur) : tests écrits d'abord, archive prête sur les deux écrans → aucune date et aucun geste pour la refaire (7 rouges) ; après correctif, la note dit « préparée le 14 nov. à 10:00 », « Préparer à nouveau » envoie une demande sans télécharger l'ancienne, au téléphone sous le bouton de téléchargement, au bureau avec la note pour le coffre et à droite du bouton pour les quittances. `CoffreDeDocuments.archive-preparee.tck-2812` et `ToutTelechargerLesQuittances` : 17 verts ; sept ablations, sept rouges. Rendu non joué dans un navigateur.

### La fiche d'un document, ouverte plus de 30 minutes, garde un bouton « Télécharger » dont le lien a expiré
- Réf : P260.08
- Statut : fait · TCK-3150
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/lib/queries/documents.ts:291-300`, `takussan-web/src/components/documents/DocumentDetailClient.tsx:67`, `takussan-web/src/components/documents/agence/ListeDeLAgence.tsx:350`, `takussan-api/app/Services/Media/PrivateMediaAccess.php` (`SIGNED_ROUTE_TTL_MINUTES`)
- Constat :
  - « Télécharger » et l'aperçu lisent `file_url`, une URL signée de 30 min (lu).
  - `useDocumentWithVersions` ne pose pas `rafraichirAvantExpiration`, alors que la liste, le coffre de l'agence et les versions le posent (lu).
  - P63.03 (TCK-1024) a traité cette famille ; cette requête, que lisent la fiche et l'aperçu de l'agence, y échappe.
  - Un retour du focus relit la fiche (réglage par défaut, lu) : le cas demande un onglet resté au premier plan. L'effet au clic est déduit, à vérifier.
  - Établi comment : lecture des trois requêtes et de leurs appelants.
- Piste : même réglage sur `useDocumentWithVersions`, et l'ajouter au test `url-signee.tck-1024`.
- Mesure (2026-12-23, 822e27c89, mesureur) : relu `useDocumentWithVersions` et ses deux lecteurs, dont les boutons ouvrent `document.file_url` ; test temporaire (retiré), copie de `url-signee.tck-1024` étendue à cette requête → rouge : ni `refetchInterval` ni `staleTime` propres, alors que la liste et les versions passent ; l'API signe pour 30 min (`SIGNED_ROUTE_TTL_MINUTES`). TCK-1024 l'avait écartée parce que la fiche n'affichait alors aucun lien signé depuis cette requête, ce qui n'est plus vrai. Clic sur un lien expiré non joué. Classement : A1, la règle est écrite (TCK-1024, `rafraichirAvantExpiration`) et il ne reste qu'à l'appliquer à cette requête.
- Mesure (2026-12-23, 9c00a83b7, implementeur) : test écrit d'abord : `useDocumentWithVersions` ajoutée à `url-signee.tck-1024`, aucun `refetchInterval` → même réglage que la liste et les versions. Relevé au passage : la fiche déjà lue disparaissait derrière l'erreur dès qu'une relecture tombait en panne (test rouge) ; elle reste désormais à l'écran sur une panne, et un refus ou une absence la remplace. `url-signee.tck-1024` et les tests des documents : 94 verts ; trois ablations, trois rouges. Clic sur un lien expiré non joué dans un navigateur.

### Petites améliorations du partage et de la publication des documents
- Réf : P260.09
- Statut : validé — le reste de TCK-3154 : le partage d'une pièce d'état des lieux reste fermé à tous, et l'écran n'offre pas ce geste ; la section des documents de la fiche publique et sa route, que rien n'alimente, sont retirées avec leurs textes ; test : la fiche publique ne rend aucun document
- Gravité : 🟢 amélioration
- Où : `takussan-api/app/Services/Model/DocumentShareLinkService.php:42-47,69-73`, `takussan-api/app/Policies/DocumentPolicy.php:140`, `takussan-api/app/Http/Resources/PropertyResource.php:652-680`, `takussan-api/app/Http/Controllers/Public/PublicPropertyDocumentController.php:38`
- Constat :
  - **Plafond de téléchargements** : il se lit avant l'incrément, sans verrou (lu). Lien à 1 téléchargement, deux validations puis deux enregistrements → compteur à 2 (mesuré par le service, l'entrelacement est simulé).
  - **Pièce d'un état des lieux** : l'admin de l'agence la lit, mais ne peut pas la partager (mesuré : `view` vrai, `share` faux ; sur un bail, `share` vrai). `Inventory` n'a pas d'`agency_id`, que cette branche lit.
  - **Document publié d'un bien** : la fiche publique et sa route exigent `metadata.public`. Aucune écriture de cette clé n'a été trouvée dans `app/`, les seeders ni les écrans de documents (mesuré : `grep`). Aucun document ne peut donc être publié par l'application.
  - Établi comment : lecture, puis le test temporaire pour les deux premiers.
- Piste : incrémenter par une mise à jour conditionnelle qui refuse au plafond ; lire l'agence de l'état des lieux par son bien, comme `agenceDeLaRegle` ; pour la publication, offrir le geste ou retirer la lecture, au choix du porteur.
- Mesure (2026-12-23, 9c00a83b7, mesureur) : relu `DocumentShareLinkService`, `DocumentPolicy::share` et `agencyOf`, `PropertyResource::buildDocuments` ; test temporaire (retiré, base de test, disque simulé, charge 4 sur 8 cœurs), documents déposés par un tiers → les trois points tiennent. Plafond : lien à 1 téléchargement, un second passage du service intercalé pendant la requête HTTP → 200 et compteur à 2, puis 410 (entrelacement simulé, pas deux connexions). État des lieux : admin, agent de l'agence et bailleur lisent la pièce (200), mais liste des liens et création rendent 403 aux trois ; sur un bail, admin et agent passent (200, 201), le bailleur non ; sur le bien, les trois passent. Publication : aucun des six points de création de `Document` (`app/` et seeders) ni aucune route n'écrit `metadata.public`, seuls des tests le font ; `SELECT` en base de développement : 387 documents, 207 sur un bien, 0 avec la clé ; la fiche publique (`PropertyDocuments`) et la route restent donc sans contenu. Classement : V7, publier un document ou retirer cette section est un choix de produit, et V3 pour l'état des lieux, car ouvrir `share` rend publiable une pièce de tiers, dans la même policy que P257.02 et P260.04 ; le plafond seul relèverait de A1 (`models-spec.md` : « nombre maximum de téléchargements autorisés »), par un incrément conditionnel qui rend `share_link.download_limit`.
- Mesure (2026-12-23, 9c00a83b7, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; le plafond seul, les deux autres points ouvrent des documents à des tiers et restent au porteur ; statut précédent : « retenu · à valider — V7 : offrir la publication d'un document de bien ou en retirer la lecture ; V3 : qui partage une pièce d'état des lieux ».
- Mesure (2026-12-23, e365dabe1, implementeur) : test écrit d'abord, lien à 1 téléchargement, un autre téléchargement compté entre la lecture du lien et l'incrément → 200, le fichier sort au-delà du plafond ; après correctif (mise à jour conditionnelle), 410 `share_link.download_limit` et compteur à 1, et deux téléchargements croisés sous le plafond ou sans plafond restent servis et comptés. `DocumentShareLinkDownloadTest` : 13 verts ; trois ablations, trois rouges. Entrelacement simulé, pas deux connexions.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « fait · TCK-3154 — reste : V3, qui partage une pièce d'état des lieux ; et V7, offrir la publication d'un document de bien ou en retirer la lecture ».

## Angle 261 — Copilote du fil et services d'IA

*Exploré le 2026-12-23 sur `pre-dev` 553fc0800, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : ADR-0131, `app/Services/Messaging/Copilote`, `app/Jobs/Copilote`, les trois contrôleurs du copilote et leurs requêtes, la passerelle (`AiGateway`), le budget, la garde de données, `ExternalContent`, `SuggestionRecorder`, les quatre prompts `fil.*`, et au front `lib/queries/copilote.ts` et `components/messages/copilote`. Mesures : un test temporaire de l'API et un du front (retirés), base de test, charge 7 sur 8 cœurs. Limites : modèles simulés par les faux du SDK, aucun vrai fournisseur, aucun écran joué dans un navigateur ; les évaluations et la console IA n'ont pas été relevées (angle 274). Rien trouvé sur deux points de l'angle : le message entrant est délimité comme une donnée et l'agent n'a aucun outil (lu), et un objet que le lecteur ne lit pas arrive « indisponible » au modèle (lu, et déjà gardé par `LectureDuFilPourIaTest`).*

### Une promesse écrite pendant que l'assistant lit le fil n'est jamais repérée
- Réf : P261.01
- Statut : fait · TCK-3151
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Messaging/Copilote/PromessesDuFil.php:34-54`, `takussan-api/app/Jobs/Copilote/DemanderAuCopilote.php:80-119`
- Constat :
  - Le prochain relevé part du `created_at` du dernier appel réussi (lu). Or cette ligne s'écrit à la fin de l'appel au modèle, après la lecture du fil (lu, `AiGateway::run`).
  - Un message arrivé entre les deux est donc plus ancien que la borne, sans avoir été lu par le modèle.
  - Message écrit pendant un appel de 12 s, puis nouvelle demande cinq minutes après → 200, aucun appel (mesuré). Au message suivant, un appel part, mais la promesse manquée n'y figure que dans le `contexte`, pas dans la `fenetre` (mesuré) ; le prompt interdit de citer le contexte (lu).
  - Le commentaire du code dit qu'un message n'est « jamais manqué ». Il ne traite que la même seconde.
  - Établi comment : lecture, puis demandes par HTTP avec un faux modèle qui écrit un message pendant l'appel.
- Piste : borner sur le dernier message réellement lu (son identifiant, gardé avec l'appel ou relevé au départ du job), et non sur l'heure de fin de l'appel. Test : le scénario ci-dessus → le message est dans la `fenetre` du deuxième appel.
- Mesure (2026-12-23, 718e760be, mesureur) : relu `PromessesDuFil::premierNouveau` et `AiGateway::run` ; test temporaire de l'API (retiré, faux modèle, base de test, charge 6 sur 8 cœurs) : un message écrit 3 s après le départ d'un appel de 12 s, nouvelle demande cinq minutes après → 200 et aucun appel ; au message suivant, 202, et le message manqué n'est que dans `contexte`, jamais dans `fenetre`. Le constat tient en entier. `ai_calls` porte `duration_ms` pour chaque maillon, échoués compris : la borne peut se ramener au départ de l'appel sans migration. Classement : A1, le code écrit qu'un message n'est « jamais manqué » et TCK-2978 veut un appel dès qu'il y a de nouveaux messages ; le correctif attendu borne sur le moment où le fil a été lu, et non sur la fin de l'appel ; s'il fallait une colonne neuve, l'entrée reviendrait au porteur (V4).
- Mesure (2026-12-23, 6a0afc07b, implementeur) : reproduit avant correctif dans `CopilotePromessesTest` : un message écrit pendant un appel de 2 s, nouvelle demande cinq minutes après → 200 sans appel. Après : 202, et le message est dans la `fenetre` du deuxième appel, puis plus aucun appel. La borne est le départ de l'appel (`created_at` moins `duration_ms`), maillons échoués de la même chaîne compris, sans migration. Ablation : sans la durée, deux rouges ; sans la remontée des maillons, un rouge ; 7 tests verts avec le correctif.

### Le numéro ou l'adresse électronique tapés dans « Demander au fil » partent en clair chez le fournisseur d'IA
- Réf : P261.02
- Statut : validé — la question de « Demander au fil » passe par le même masquage que les messages du fil avant l'envoi (ADR-0131 § 2) ; la personne garde sa question entière à l'écran ; test : une question avec numéro et adresse → ni l'un ni l'autre dans l'entrée du modèle
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Jobs/Copilote/DemanderAuCopilote.php:141`, `takussan-api/app/Services/Messaging/Copilote/LectureDuFilPourIa.php:219-230`, `takussan-api/app/Services/Ai/AiDataGuard.php:31-34`
- Constat :
  - La question est mise dans son bloc sans passer par `masquer()`, qui est privée et ne sert qu'au fil (lu). La passerelle ne masque que les usages publics (lu).
  - Question « Le 77 123 45 67 ou awa.diop@exemple.sn a-t-il repondu ? » → l'entrée reçue par le modèle porte les deux en clair, alors que le même numéro écrit dans un message du fil y est `[TELEPHONE]` (mesuré).
  - ADR-0131 § 2 : « le texte envoyé au fournisseur passe par le masquage des téléphones et des adresses électroniques ». La politique de confidentialité, elle, ne le promet que pour les messages (lu, `content/legal/privacy.ts` § 4.3).
  - Les noms du bloc `participants` ne passent pas non plus par ce masquage, mais par `nameWithoutContact()` (lu).
  - Établi comment : lecture, puis demande par HTTP et relevé de l'entrée du faux modèle.
- Piste : masquer la question avant l'envoi, par la même fonction que le fil, rendue partageable. Test : `LectureDuFilPourIaTest` ou `CopiloteBrouillonQuestionTest`, une question avec numéro et adresse → ni l'un ni l'autre dans l'entrée.
- Mesure (2026-12-23, 718e760be, mesureur) : relu `DemanderAuCopilote::entree`, `LectureDuFilPourIa::masquer` (privée) et `AiDataGuard::prepare` (masque les seuls usages publics) ; test temporaire de l'API (retiré, faux modèle) : même numéro et même adresse dans un message et dans la question → le message arrive « [TELEPHONE] ou [EMAIL] », la question les porte en clair. Le constat tient. Le prompt `fil.question` dit pourtant au modèle que numéros et adresses sont masqués, et la politique de confidentialité ne promet le masquage que pour les messages du fil. Classement : V3, le correctif change une donnée personnelle transmise à un tiers ; il est mécanique et déjà écrit par ADR-0131 § 2 (masquer la question par la même fonction que le fil), mais le doute sur V3 classe à valider.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V3 : la question part en clair chez un fournisseur ».

### Le brouillon demandé reste « L'assistant prépare un brouillon… » sans fin si le signal d'arrivée se perd
- Réf : P261.03
- Statut : fait · TCK-3157
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/lib/queries/copilote.ts:250-253`, `takussan-web/src/components/messages/copilote/BrouillonDuComposeur.tsx:61-68`
- Constat :
  - L'état se relit à intervalle quand un résumé ou une question est en cours, jamais pour un brouillon ni pour les promesses (lu). Le commentaire de la fonction promet cette relecture dès qu'« une sorte est en cours ».
  - Brouillon « en cours », aucun signal, trois minutes → une seule lecture de l'état, et la phrase d'attente reste (mesuré). Témoin : question « en cours », même durée → plus de 30 lectures (mesuré).
  - La phrase reste aussi quand l'état rend `aucun` (mesuré). C'est ce que rend l'API si le job n'a rien pu faire : droit perdu entre-temps, ou worker tué avant d'écrire (lu).
  - Un retour du focus peut relire l'état ; ce cas n'a pas été joué (à vérifier).
  - Établi comment : lecture, puis test de composant avec horloge simulée.
- Piste : relire tant qu'une sorte quelconque est en cours, et traiter `aucun` après une demande confirmée comme un échec. Test : brouillon en cours sans signal → l'état est relu, puis le brouillon arrive.
- Mesure (2026-12-23, 718e760be, mesureur) : relu `useEtatDuCopilote` et `BrouillonDuComposeur` ; test temporaire du front (retiré, composant seul, horloge simulée, trois minutes) : brouillon `en_cours` → 1 lecture de l'état et la phrase d'attente reste ; brouillon `aucun` → pareil ; témoin avec une question `en_cours` → 37 lectures. Le point « à vérifier » est joué : un retour du focus relit l'état et l'échec s'affiche ; l'attente n'est donc sans fin que si la page garde le focus. Classement : A1, le commentaire de `useEtatDuCopilote` promet la relecture « tant qu'une sorte est en cours » ; le correctif attendu relit aussi pour le brouillon et les promesses, et rend la phrase d'échec existante quand l'état lu après la réponse à la demande est `aucun`, jamais avant cette réponse.
- Mesure (2026-12-23, 6a0afc07b, implementeur) : reproduit avant correctif dans `BrouillonDuComposeur.test.tsx` (horloge simulée) et `ChatView.copilote-brouillon.tck-2978.test.tsx` : brouillon ou promesses en cours sans signal → une seule lecture ; `aucun` après la réponse → la phrase d'attente reste. Après : l'état est relu, le brouillon arrive, et `aucun` lu après la réponse affiche l'échec existant, jamais avant ; la suggestion d'avant encore rendue par l'état prend la même fin. Ablation : sans la relecture, deux rouges ; sans la fin d'attente, trois ; sans la date de lecture, deux ; 13 tests verts avec le correctif.

### Les appuis d'un brouillon s'affichent tous « Objet du fil » : ni bail, ni paiement, ni engagement n'est nommé
- Réf : P261.04
- Statut : fait · TCK-3155
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/lib/queries/copilote.ts:167-172`, `takussan-web/src/components/messages/copilote/BrouillonDuComposeur.tsx:28-33,113-123`, `takussan-api/app/Services/Messaging/Copilote/AppuisDuFil.php:41-45`
- Constat :
  - L'API rend `{type: "objet", id, objet_type: "lease"}` (mesuré). Le front ne garde que `type` et `id`, puis cherche le libellé par `type` dans une table qui attend `lease`, `lease_payment`, `commitment` (lu).
  - Appui sur un bail, tel que l'API le rend → la puce dit « Objet du fil », jamais « Bail » (mesuré).
  - Deux objets de types différents et de même identifiant reçoivent aussi la même clé React (lu).
  - Le test du front est vert parce qu'il double l'API avec `{type: 'lease', id: 3}`, une forme qu'elle ne rend pas (lu, `ChatView.copilote-brouillon.tck-2978.test.tsx:96`).
  - Établi comment : lecture des deux côtés, réponse HTTP relevée, puis test de composant sur cette réponse.
- Piste : lire `objet_type` et s'en servir pour le libellé, l'icône et la clé. Test : la forme réelle de l'API, « Bail » à l'écran.
- Mesure (2026-12-23, 718e760be, mesureur) : relu `AppuisDuFil::garder`, `lirePropositionDeBrouillon` et `PuceDAppui` ; test temporaire de l'API (retiré) : appui sur le bail → `{"type": "objet", "id": 3, "objet_type": "lease"}` ; test temporaire du front (retiré) sur cette forme, avec un bail et un engagement de même identifiant → `objet_type` perdu, deux puces « Objet du fil », et React signale une clé en double. Le constat tient en entier. Classement : A1, TCK-2978 veut des puces « bail, paiement, engagement » et leurs libellés existent déjà ; le correctif attendu lit `objet_type` pour le libellé, l'icône et la clé, garde « Objet du fil » pour les autres types, et aligne le double du test sur la forme réelle.
- Mesure (2026-12-23, 6a0afc07b, implementeur) : reproduit avant correctif dans `BrouillonDuComposeur.test.tsx`, sur la forme de l'API : bail, paiement et engagement de même identifiant → trois puces « Objet du fil ». Après : « Bail », « Paiement », « Engagement », un bien gardant « Objet du fil », et aucune clé React en double. Le double de `ChatView.copilote-brouillon.tck-2978.test.tsx` prend la forme réelle et attend « Bail ». Ablation : sans la lecture du type, cinq rouges ; sans le type dans la clé, un rouge ; 33 tests verts avec le correctif.

### Une réponse vide du modèle est enregistrée comme « prête »
- Réf : P261.05
- Statut : fait · TCK-3153
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Jobs/Copilote/DemanderAuCopilote.php:111,160-180`, `takussan-api/app/Services/Messaging/Copilote/EtatDuCopilote.php:99-106`
- Constat :
  - Brouillon fait d'espaces, réponse vide, résumé dont le seul point cite un message inconnu → les trois états sont `prete`, avec un texte vide ou zéro point (mesuré).
  - À l'écran, le brouillon vide remplacerait le texte du composeur (`form.setValue`, lu), la réponse serait un cadre vide (lu), le résumé ne montrerait rien (lu). Aucun des trois n'a été joué à l'écran (à vérifier).
  - Le résumé vide est ensuite rendu tel quel pour la même fenêtre, sans nouvel appel (lu) : il ne se rattrape pas.
  - ADR-0131 § 4 range une « réponse coupée ou invalide » sous `copilote.echec`. La passerelle ne refuse qu'une sortie sans aucune clé (lu). La fréquence chez un vrai modèle est inconnue.
  - Établi comment : lecture, puis demandes par HTTP avec des sorties vides du faux modèle.
- Piste : ne rien enregistrer quand la proposition est vide après filtrage, et rendre l'état `echec`. Il faut choisir où l'échec s'écrit, puisque l'appel est déjà journalisé réussi. Test : les trois sorties vides → `echec`, et une nouvelle demande repart.
- Mesure (2026-12-23, 718e760be, mesureur) : relu `DemanderAuCopilote::proposition`, `EtatDuCopilote::de` et `resumeDeLaFenetre` ; test temporaire de l'API (retiré, sorties vides du faux modèle) : brouillon d'espaces, réponse vide, résumé au seul point inventé → trois états `prete`, texte vide ou zéro point ; le même résumé redemandé → 200 `prete` sans nouvel appel. À l'écran, lu et non joué : `onArrive` écrit le texte vide dans le champ, la réponse rend un cadre vide, le résumé rien. Classement : A1, ADR-0131 § 4 range une réponse invalide sous `copilote.echec` ; le correctif attendu tient dans l'état, qui est dérivé : une dernière proposition vide du jour se lit `echec`, et un résumé vide ne compte plus comme prêt pour sa fenêtre, sans réécrire `ai_calls` ; une liste de promesses vide reste normale.
- Mesure (2026-12-23, 6a0afc07b, implementeur) : reproduit avant correctif dans `CopiloteBrouillonQuestionTest` et `CopiloteResumeTest` : brouillon d'espaces, réponse vide et résumé au seul point inventé → `prete`. Après : `echec` avec `copilote.echec` le jour même, `aucun` le lendemain, et une nouvelle demande refait un appel, même fenêtre comprise pour le résumé. `ai_calls` n'est pas réécrit. Ablation : sans la lecture du vide, deux rouges ; sans le filtre de la fenêtre, un rouge ; 19 tests verts avec le correctif.

### Sur un fil long, l'assistant ne lit que la fin et ne le dit ni au modèle ni à l'écran
- Réf : P261.06
- Statut : fait · TCK-3161 — reste : une borne en caractères de l'entrée, et la relecture des promesses du début d'une fenêtre de plus de 200 messages
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Jobs/Copilote/DemanderAuCopilote.php:133-138`, `takussan-api/app/Services/Messaging/Copilote/LectureDuFilPourIa.php:57-74`
- Constat :
  - Plafonds lus : 300 messages pour une question, 200 pour un résumé et pour les promesses, 50 pour un brouillon. Les plus anciens sont retirés.
  - Fil de 307 messages, loyer écrit dans le premier → il n'est pas dans l'entrée, et rien n'y dit que le fil est coupé (mesuré). Le prompt demande alors de répondre « La conversation ne le dit pas. » (lu), ce qui serait faux.
  - Résumé de 306 non-lus → le début de la fenêtre manque, et la proposition enregistrée annonce pourtant la fenêtre entière (mesuré). L'écran titre « Ce que vous avez manqué » sans réserve (lu).
  - Les promesses du début d'une fenêtre de plus de 200 messages ne sont jamais relues : la borne suivante est après elles (lu, non joué).
  - Aucun plafond ne porte sur la longueur : un message va jusqu'à 5 000 caractères (lu), soit 1,5 million au plus pour une question. Le plafond de 1,00 $ par jour est jugé avant l'appel et vaut pour toutes les agences (lu) ; un seul fil très long pourrait le dépasser (déduit, à vérifier).
  - Établi comment : lecture, puis demandes par HTTP et relevé de l'entrée du faux modèle.
- Piste : dire la coupe au modèle et à l'écran (« lu depuis le … »), enregistrer la fenêtre réellement lue, et borner aussi en caractères. Test : fil de 307 messages → l'entrée et la proposition portent la coupe.
- Mesure (2026-12-23, 718e760be, mesureur) : relu les plafonds de `DemanderAuCopilote::entree` et `LectureDuFilPourIa::lire` ; test temporaire de l'API (retiré) sur un fil de 307 messages, loyer écrit dans le premier → question : 300 messages dans l'entrée, loyer absent ; résumé : 200 messages, et la proposition annonce la fenêtre depuis le premier ; promesses : 200 messages, le premier absent ; aucune des trois entrées ne dit la coupe (clés `fil`, `contexte`, `fenetre` seulement). Non joués : la perte définitive des promesses du début de fenêtre, et le dépassement du plafond de 1,00 $ par un seul fil. Classement : V7, avertir à l'écran demande un texte neuf, et la `Piste` laisse ouverts la borne en caractères et ce que le résumé annonce.
- Mesure (2026-12-23, 6a0afc07b, delegue) : relu `DemanderAuCopilote::entree` et `proposition`, `LectureDuFilPourIa::lire`, `EtatDuCopilote::resumeDeLaFenetre`, `CeQueVousAvezManque.tsx`, `DemanderAuFil.tsx`, les quatre prompts `fil.*`, TCK-2974, TCK-2975 et ADR-0131 ; cherché les décisions sur les coupures → rien n'a changé depuis la mesure : la coupe n'est dite ni dans l'entrée ni à l'écran. Les plafonds sont écrits (TCK-2974 : 200 ; TCK-2975 : 300 et 50), leur silence ne l'est pas. `depuis_message_id` sert à l'écran (le résumé ne s'affiche que s'il égale le premier non-lu) et à ne pas payer deux fois la même fenêtre : le remplacer par le premier message lu ferait disparaître le résumé, d'où une donnée à côté. Le prompt du brouillon dit déjà « les derniers messages ». Aucun jeu d'évaluation `fil.*` n'existe, donc aucun score ne juge la version neuve du prompt. Délégation : V7, un avis d'une ligne sur un comportement déjà en vigueur, réversible, sans fonction neuve ni donnée de plus chez le fournisseur ; le porteur a tranché de même pour P112.03 (TCK-1308, 2026-10-22 : signaler la coupure et dire le plafond à l'écran), et la même sorte d'avis existe pour les visites et la carte ; la borne en caractères et les promesses, que rien d'écrit ne tranche, restent hors de la décision.
- Mesure (2026-12-23, be2772d17, implementeur) : reproduit avant correctif dans `CopiloteBrouillonQuestionTest` et `CopiloteResumeTest` : 301 messages pour une question, fenêtre de 203 pour un résumé → rien dans l'entrée ni dans la proposition. Après : l'entrée dit, hors des blocs de contenu externe, que des messages plus anciens ne sont pas fournis ; la proposition garde `messages_lus`, `premier_message_lu_id` et `plus_anciens_non_lus` à côté de `depuis_message_id` ; la question joue la v2 de son prompt ; la ligne s'affiche sous le résumé et sous la réponse (`CeQueVousAvezManque.test.tsx`, `DemanderAuFil.test.tsx`), et le brouillon ne change pas. Ablation : sans la phrase dans l'entrée, deux rouges ; sans la ligne à l'écran, trois rouges ; 34 tests de l'API et 6 du front verts avec le correctif. Aucun vrai modèle n'a joué la v2.

### Limite du jour atteinte : le brouillon dit une panne au lieu de dire que l'assistant revient demain
- Réf : P261.07
- Statut : fait · TCK-3159
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/messages/copilote/BrouillonDuComposeur.tsx:69-75`, `takussan-web/src/components/messages/copilote/CopiloteDuFil.tsx`
- Constat :
  - Refus `copilote.budget_epuise` sur le brouillon → « L'assistant n'a pas pu proposer de brouillon. » (mesuré). La personne recommence, et chaque essai dépose un job pour un nouveau refus (lu).
  - ADR-0131 § 4 : le front dit « limite du jour atteinte, il revient demain à 00:00 ». Le résumé et la question le font déjà, par `raisonDuSilence` (lu).
  - Le même message sert si l'assistant est coupé par l'agence ou la plateforme pendant que le fil est ouvert (lu). Le bouton « Proposer une réponse » ne lit pas la coupure du brouillon (lu, `ChatView.tsx`).
  - Établi comment : lecture, puis test de composant.
- Piste : employer `raisonDuSilence` et les phrases existantes de `messaging.copilote.etat` pour le brouillon. Test : budget épuisé → la phrase de la limite du jour.
- Mesure (2026-12-23, 718e760be, mesureur) : relu `BrouillonDuComposeur`, `raisonDuSilence` et ses emplois ; test temporaire du front (retiré) : brouillon refusé par `copilote.budget_epuise`, puis par `copilote.coupe` de portée `agence` → dans les deux cas « L'assistant n'a pas pu proposer de brouillon. ». Le résumé et la question passent déjà par `raisonDuSilence` et `EtatDeLAssistant`, et les phrases existent en français et en anglais (`messaging.copilote.etat`). Le bouton « Proposer une réponse » ne lit pas la coupure (lu). Classement : A1, ADR-0131 § 4 écrit la phrase de la limite du jour ; le correctif attendu rend `EtatDeLAssistant` pour le brouillon quand `raisonDuSilence` donne une raison, la phrase d'échec restant pour les vraies pannes, sans texte neuf et sans toucher au bouton.
- Mesure (2026-12-23, 6a0afc07b, implementeur) : reproduit avant correctif dans `BrouillonDuComposeur.test.tsx` : limite du jour, coupure par l'agence et coupure par la plateforme → « L'assistant n'a pas pu proposer de brouillon. ». Après : les phrases existantes de `messaging.copilote.etat`, aussi quand on redemande un brouillon, le brouillon reçu restant en place ; un droit perdu garde la phrase d'échec. Le bouton n'est pas touché. Ablation : sans la lecture de la raison, quatre rouges ; 18 tests verts avec le correctif.

### Une note vocale déjà transcrite est renvoyée au fournisseur et repayée après 30 jours
- Réf : P261.08
- Statut : validé — la transcription reste effacée à 30 jours ; après la purge, relire le fil ne redemande rien, et une nouvelle transcription ne part que sur un geste de la personne ; test : après la purge, relire ne déclenche aucun appel, le geste en déclenche un (ADR-0131, amendement du 2026-12-23)
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Console/Commands/MessagingPurgeCopilotProposals.php:23-27`, `takussan-api/app/Services/Messaging/Copilote/TranscriptionsDuFil.php:72-95`, `takussan-web/src/components/messages/copilote/TranscriptionDeLaNote.tsx`
- Constat :
  - La purge à 30 jours vise tout usage `fil.*`, transcription comprise (lu). L'état repasse alors à `aucune`, et l'écran demande une transcription dès que la note s'affiche (lu).
  - Note transcrite, 31 jours, purge, relecture → `aucune`, puis 202, puis un second appel au fournisseur avec un texte neuf (mesuré : deux lignes `ai_calls` pour une note).
  - ADR-0131 § 7 veut une transcription « une fois par message » ; son § 6 veut la proposition vidée à 30 jours. Les deux ne tiennent pas ensemble, et la purge n'efface rien durablement tant que quelqu'un relit le fil.
  - Limite : aucun fournisseur n'est affecté au rôle `transcription` par défaut (lu, `config/ai.php`). Le défaut attend donc cette affectation.
  - Établi comment : lecture, puis transcription, voyage dans le temps, purge et relecture par HTTP.
- Piste : trancher entre garder la transcription aussi longtemps que la note, ou l'effacer sans la redemander d'office. Test : après la purge, relire le fil ne déclenche aucun appel.
- Mesure (2026-12-23, 718e760be, mesureur) : relu la purge (planifiée chaque nuit à 04:25), `TranscriptionsDuFil::etats` et `TranscriptionDeLaNote` ; test temporaire de l'API (retiré, rôle affecté à un faux fournisseur) : note transcrite, seconde demande → 200 sans appel ; 31 jours, purge, relecture → `aucune`, demande → 202, texte neuf, deux lignes `ai_calls`. Le constat tient. TCK-2976 veut à la fois une seule transcription par message et la purge à 30 jours, et la politique de confidentialité annonce l'effacement à 30 jours. Le rôle `transcription` reste vide par défaut (`config/ai.php:105`), donc rien n'est payé avant son affectation. Classement : V3, garder la transcription plus longtemps ou l'effacer sans la redemander est un choix de conservation que les textes ne tranchent pas.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V3 : combien de temps garder une transcription, et la redemander ou non ».

### La transcription accepte une chaîne de modèles plus longue que le temps du job, et une note sans fichier ne dit jamais son échec
- Réf : P261.09
- Statut : fait · TCK-3163
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Ai/AiGateway.php:50-51,379-382`, `takussan-api/app/Http/Requests/Api/Admin/UpdateAiRoleRequest.php:25`, `takussan-api/app/Jobs/Copilote/TranscrireLaNoteVocale.php:41,79-82`
- Constat :
  - Chaque maillon a 30 s, la console en accepte cinq, et le job s'arrête à 80 s (lu). Dès trois maillons muets, le job serait tué avant la fin. Le commentaire de la constante affirme pourtant que « la chaîne tient sous le `$timeout` du job ».
  - Un job tué n'exécuterait pas son `finally` : ni signal, ni ligne d'échec pour le maillon en cours (déduit, à vérifier). Les usages de texte, eux, partagent leur délai entre les maillons (lu, `FilResume::timeout`).
  - Note sans fichier, ou de plus de 2 Mo : la demande rend 202, le job sort sans rien écrire, l'état reste `aucune` et aucune ligne `ai_calls` n'existe (mesuré sans fichier). L'écran n'affiche alors rien, et chaque nouvelle session redemande (lu).
  - Même limite que P261.08 : le rôle est vide par défaut.
  - Établi comment : lecture ; la note sans fichier par HTTP ; la chaîne longue n'a pas été jouée.
- Piste : partager le délai entre les maillons comme pour les usages de texte, et rendre « La transcription a échoué » quand le fichier manque. Tests : trois maillons → somme des délais sous 80 s ; note sans fichier → `indisponible`.
- Mesure (2026-12-23, 6a0afc07b, mesureur) : test temporaire de l'API (retiré) : cinq maillons `openai` muets → cinq appels de délai 30, soit 150 s demandées à un job arrêté à 80 s ; note sans fichier, puis note dont le média pèse 2 100 Ko → deux demandes, deux fois 202, état `aucune`, zéro ligne `ai_calls`. Le job tué n'a pas été joué dans un vrai worker : lu, `Worker::kill()` envoie SIGKILL, et un script PHP tué ainsi par son alarme sort en 137 sans exécuter son `finally` (mesuré). Précision au constat : l'état retombe après les 120 s de la marque, et les maillons déjà échoués ont leur ligne, donc `copilote.echec` se lirait alors, sans signal (lu). Le cas « plus de 2 Mo » est surtout théorique, la route d'envoi bornant la note (ADR-0038). Classement : A1, le code dit que la chaîne tient sous le `$timeout` du job, ADR-0131 § 3 borne ce délai, et TCK-2976 prévoit `indisponible` / `copilote.echec` avec sa phrase déjà écrite ; le correctif attendu partage le budget d'appel entre les maillons comme `FilResume::timeout`, et rend cet état quand le fichier manque ou dépasse la taille, sans texte neuf ni appel.
- Mesure (2026-12-23, be2772d17, implementeur) : reproduit avant correctif : dans `TranscriptionDuFilTest`, note sans fichier et note de plus de 2 Mo → état `aucune` ; dans `AiGatewayTranscriptionTest`, le délai de chaque maillon reste à 30 s dès deux maillons. Après : 30 s pour un maillon, 25 pour deux, 5 pour cinq, attentes de nouvelle tentative comprises sous les 80 s du job ; sans fichier transcriptible, `indisponible` / `copilote.echec` en 200, ni job ni ligne `ai_calls`, et une note déjà transcrite garde son texte. Ablation : sans le partage du délai, un rouge ; sans l’état, un rouge ; sans le refus de la route, un rouge ; 17 tests verts avec le correctif. Aucun vrai worker ni fournisseur n’a été joué.

### La politique de confidentialité dit qu'aucune pièce jointe n'est transmise et que tout part à la demande : le code fait autrement
- Réf : P261.10
- Statut : validé — corriger la politique de confidentialité, sans changer le fonctionnement : elle dit que des messages récents partent aussi d'office à l'ouverture d'un fil (résumé, promesses), et que l'audio d'une note vocale part pour être transcrit ; en français et en anglais, le wolof reprenant le français ; à livrer avant que le rôle `transcription` soit affecté
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/messages/copilote/PromessesDuMessage.tsx` (`DemandeDesPromesses`), `takussan-web/src/components/messages/ChatView.tsx:757`, `takussan-api/app/Jobs/Copilote/TranscrireLaNoteVocale.php:83-92`, `takussan-web/src/content/legal/privacy.ts:126`
- Constat :
  - Texte publié : « À la demande d'un membre du personnel », le contenu d'une conversation est transmis, « les notes vocales transcrites » comprises, et « aucune pièce jointe n'est transmise » (lu).
  - À l'ouverture d'un fil par un membre du personnel, le front demande les promesses sans aucun geste ; à dix non-lus, le résumé aussi (lu). Les messages partent donc sans demande, dès qu'il y a du neuf.
  - Pour transcrire, c'est le fichier audio lui-même, pris dans la collection `attachments`, qui part (lu). Ce cas attend qu'un fournisseur soit affecté.
  - ADR-0131 § 3 et § 7 décident ces deux comportements (lu, le résumé et la transcription ; l'extraction à l'ouverture vient de TCK-2978). C'est le texte qui retarde, ou le choix qui se rediscute.
  - Établi comment : lecture du texte français, du front et des jobs.
- Piste : corriger le texte dans les trois langues (le wolof reprenant le français), ou attendre un geste avant l'envoi. Au porteur de choisir.
- Mesure (2026-12-23, 6a0afc07b, mesureur) : relu la politique en français et en anglais (`privacy.ts:126` et `:323`), qui disent « à la demande d'un membre du personnel » et « aucune pièce jointe n'est transmise » ; relu `DemandeDesPromesses` (un effet au montage, sans geste), `CeQueVousAvezManque` (le résumé demandé par un effet dès le seuil de non-lus), `TranscriptionDeLaNote` (demande à l'affichage) et `TranscrireLaNoteVocale` (le fichier de la collection `attachments` est passé à `transcribe()`) → le constat tient dans les deux langues. ADR-0131 § 2 n'exclut que « image, document », et son § 7 fait partir la transcription à la première lecture : le code suit l'ADR, le texte publié non. L'envoi de l'audio attend l'affectation du rôle `transcription`, celui des messages a déjà lieu si l'assistant est servi. Aucun appel réel n'a été joué. Classement : V3, corriger la promesse faite aux personnes ou attendre un geste avant l'envoi est un choix sur leurs données.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V3 : ce que la politique publiée promet sur l'envoi des messages et de l'audio au fournisseur ».

### Petites améliorations du copilote du fil
- Réf : P261.11
- Statut : validé — le reste de TCK-3165 : les liens des messages et de la question sont masqués avant l'envoi au fournisseur, comme les numéros et les adresses, ce que le prompt dit déjà ; test : une adresse web avec jeton n'arrive pas au modèle (ADR-0131, amendement du 2026-12-23)
- Gravité : 🟢 amélioration
- Où : `takussan-api/app/Jobs/Copilote/DemanderAuCopilote.php:90`, `takussan-api/app/Http/Requests/Conversation/DeciderUneSuggestionRequest.php`, `takussan-api/app/Services/Messaging/Copilote/EtatDuCopilote.php:86-88`, `takussan-api/app/Http/Controllers/Api/ConversationCopiloteController.php` (`lancer`)
- Constat :
  - **Coupure par l'agence** : le job rejuge la garde, pas le réglage. Assistant coupé entre la demande et le job → la route rend 409, mais le contenu du fil part quand même (mesuré).
  - **Décision « corrigée »** : le brouillon retouché s'envoie avec le seul `texte`, comparé à la proposition entière. Le différentiel compte donc toujours aussi `ton` et `appuis` comme modifiés (mesuré). `final` accepte de plus n'importe quelle clé et toute taille : 200 000 caractères sous une clé inconnue → 200 et enregistrés (mesuré).
  - **Avis déjà donné** : l'état ne dit pas la décision, la proposition décidée reste `prete` (mesuré). Après un rechargement, « Utile / Pas utile » revient sur la réponse, et l'avis serait refusé en 409 (lu).
  - **Seconde question** : posée pendant la première, d'un autre onglet par exemple, elle rend 202 « en cours » mais aucun job ne la porte (mesuré). Rien ne dit qu'elle est perdue.
  - **Liens** : le prompt du résumé dit au modèle que les liens sont masqués. Ils ne le sont pas : seule la suite de chiffres d'un lien devient `[TELEPHONE]` (mesuré). Un lien porteur collé dans un fil part donc chez le fournisseur.
  - Établi comment : lecture, puis le test temporaire de l'API.
- Piste : relire le réglage dans le job ; comparer et valider les seules clés utiles de chaque sorte ; rendre la décision dans l'état ; refuser la seconde question en 409 ; masquer les liens, ou corriger le prompt.
- Mesure (2026-12-23, 6a0afc07b, mesureur) : test temporaire de l'API (retiré), les cinq points tiennent. Coupure : `copilot_enabled` mis à faux entre la demande et le job → la route rend 409, le job appelle quand même le modèle avec le message du fil. Décision : `edited` avec le seul `texte` → différentiel sur `texte`, `ton` et `appuis` ; `final` de 200 000 caractères sous une clé inconnue → 200 et enregistré. Avis : après `accepted`, l'état reste `prete` sans la décision, un second avis rend 409 `copilote.deja_decidee`. Seconde question : 202 `en_cours`, un seul job, qui porte la première. Liens : `https://exemple.test/partage/abcDEF?jeton=…` arrive entier au modèle, `wa.me/` suivi d'un numéro devient `wa.me/[TELEPHONE]`, alors que `fil.resume/v1.md:19` dit les liens masqués ; ADR-0131 § 2 ne masque que téléphones et adresses électroniques. Classement : V3, masquer les liens ou corriger le prompt décide de ce qui part chez le fournisseur, et V7 pour le refus de la seconde question ; la relecture du réglage dans le job, les clés de `final` et la décision dans l'état relèveraient de A1 si elles étaient seules.
- Mesure (2026-12-23, 203e522a4, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; quatre points sur cinq, aucun n'envoie de donnée de plus au fournisseur ; les liens restent au porteur ; statut précédent : « retenu · à valider — V3 : masquer ou non les liens envoyés au fournisseur ; V7 : ce que voit la personne dont la seconde question est refusée ».
- Mesure (2026-12-23, be2772d17, implementeur) : reproduit avant correctif dans `CopiloteBrouillonQuestionTest` et `CopiloteDecisionTest` (huit rouges) : assistant coupé après la demande → le modèle est appelé ; différentiel sur `ton` et `appuis` ; clé inconnue de 200 000 caractères acceptée ; état sans décision ; seconde question en 202. Après : aucun appel ; seuls les champs de la sorte sont acceptés, bornés et comparés, ceux d’une promesse ramenés aux noms de la proposition ; l’état rend `decision` et l’écran dit « Merci pour votre avis » ; 409 `copilote.question_en_cours`, la phrase s’affiche et la saisie reste. Ablation : chaque point retiré seul fait rougir ses tests, à l’API comme à l’écran ; 45 tests de l’API et 20 du front verts avec le correctif. Les liens envoyés au fournisseur n’ont pas été touchés.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « fait · TCK-3165 — reste : V3, masquer les liens envoyés au fournisseur ou corriger le prompt, au porteur ».

## Angle 262 — Écran resté ouvert quand le droit tombe ou que la relecture échoue

*Exploré le 2026-12-23 sur `pre-dev` 3e8eab67a, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `useApiQuery`, `query-client.ts`, `QueryBoundary`, `nature-de-l-erreur.ts`, les fiches de `/app` (réservation, visite, bail, intervention, état des lieux, document, client, bailleur), la boîte des demandes, les cartes d'intervention du bailleur et du prestataire, `AuthContext`, `useProfiles`, `ResolveActiveProfile`, et les gestes de suspension et de retrait d'un membre. Mesures : des tests temporaires du front (vrais composants, vrai `createQueryClient()`, réseau doublé) et un de l'API (vraies routes, vrais jetons, base de test), tous retirés ; charge 4 à 6 sur 8 cœurs. Limites : aucun écran joué dans un navigateur ; le coffre de documents, la console et les écrans d'argent n'ont été lus que par leur branche d'erreur. Le fil de messagerie (P252.06) est hors de l'angle. Les lectures en échec dès le premier chargement relèvent de l'angle 269.*

### Le membre écarté d'une agence, encore actif dans une autre, y crée sans le savoir les clients et les biens qu'il croit saisir dans la première
- Réf : P262.01
- Statut : validé — une écriture dont l'indice `X-Active-Profile-Hint` désigne un profil du compte qui n'est plus actif est refusée en 409 par un code propre, et rien n'est écrit ; les lectures gardent l'indice muet, comme les routes `auth`, `me` et publiques ; l'écran dit que l'accès à cet espace a pris fin et garde la saisie ; test : suspendu puis retiré de A, `POST` sous l'indice de A → 409, aucune ligne dans B (ADR-0004, amendement du 2026-12-23)
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Http/Middleware/ResolveActiveProfile.php:98-154`, `takussan-web/src/lib/api.ts:910-917`, `takussan-web/src/context/AuthContext.tsx:145-170`, `takussan-api/app/Services/Membership/TeamMemberSuspensionService.php:96-109`
- Constat :
  - Le navigateur envoie le profil actif en indice (`X-Active-Profile-Hint`). Quand ce profil n'est plus actif, l'API ignore l'indice sans le dire. S'il ne reste qu'une agence, elle prend le profil de celle-là (lu).
  - Mesuré par les vraies routes, agent des agences A et B, jeton et indice de A inchangés, après sa suspension ou son retrait de A : `POST /api/customers` → 201, client rangé dans **B** ; `POST /api/properties` → 201, bien rangé dans **B**. La liste des clients passe à celle de B, et la fiche d'un client de A rend 403.
  - Les jetons ne sont pas coupés dans ce cas, exprès : ils servent l'autre agence (lu, commentaire du service).
  - Côté écran, `AuthContext` garde le profil de A tant que la mise en page n'est pas rendue de nouveau (lu). `useMyProfiles`, relu au retour sur l'onglet, reçoit pourtant l'agence B dans `active_profile_id` : personne ne compare les deux, et le cache n'est oublié que par une bascule voulue ou un profil neuf venu de la mise en page (lu, `cache-d-espace.ts`).
  - ADR-0004 veut un indice invalide muet, comme « une optimisation ratée ». Il visait un cache périmé, et cite lui-même le risque de « scopes silencieusement faux ». `ResolveActiveProfileTest` garde ce silence.
  - Établi comment : lecture, puis test temporaire de l'API sur `team/{user}/suspend`, `profiles/{id}/suspend` et `DELETE members/{user}`. L'écran n'a pas été joué.
- Piste : refuser une écriture dont l'indice désigne un profil qui n'est plus actif, avec un code propre, ou rendre le profil réellement appliqué dans un en-tête que le front compare au sien. Côté front, un écart oublie le cache et dit le changement d'espace. Test : suspendu de A, `POST` sous l'indice de A → aucune ligne dans B.
- Mesure (2026-12-23, 6f688503a, mesureur) : test temporaire de l'API (retiré), vrais jetons, agent des agences A et B, indice de A gardé après sa suspension (`team/{user}/suspend`) puis après son retrait (`DELETE members/{user}`) → dans les deux cas `POST /api/customers` et `POST /api/properties` rendent 201 et la ligne est rangée dans B, la fiche d'un client de A rend 403, et `/api/me/profiles` annonce déjà le profil de B. Relu `ResolveActiveProfile` (l'indice invalide tombe sur les niveaux suivants) et `AuthContext` (aucune comparaison avec `active_profile_id`) : inchangés. ADR-0004 l'écrit deux fois, au § Décision et dans l'amendement du 2026-10-23 (« ne produit pas de 403 : l'API retombe sur les niveaux suivants »), et `test_stale_active_profile_hint_is_silently_ignored` le garde. Écran non joué. Classement : V6, le correctif côté API contredit un ADR accepté et demande de l'amender ; V2, il refuserait une écriture qui passe aujourd'hui.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V6 : ADR-0004 veut un indice périmé muet ; V2 : une écriture acceptée aujourd'hui serait refusée ».

### Sur l'état des lieux de terrain, une relecture qui échoue efface la pièce en cours et les photos en attente
- Réf : P262.02
- Statut : fait · TCK-3160
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/inventory/InventoryDetail.tsx:53-73`, `takussan-web/src/components/shared/QueryBoundary.tsx:81`, `takussan-web/src/lib/queries/inventory.ts:213`, `takussan-web/src/components/inventory/terrain/ParcoursDeTerrain.tsx:78-90`, `takussan-web/src/components/inventory/terrain/useFileDePhotos.ts:51-60`
- Constat :
  - `QueryBoundary` remplace son contenu par l'erreur dès que `isError` est vrai, même si la dernière réponse est encore là (lu). Le parcours est alors démonté, avec les pièces saisies et la file de photos, qui ne vivent qu'en mémoire (lu).
  - Chaque photo envoyée relit la fiche (`invalidate`, lu). Sur le terrain, une connexion faible peut donc laisser passer la photo et perdre la relecture. Le retour sur l'onglet relit aussi, après 5 minutes.
  - Mesuré, retour sur l'onglet puis relecture en 503 : l'élément qualifié « Usé » et non enregistré disparaît ; après « Réessayer », l'écran revient sans lui. Témoin, relecture réussie : « Usé » est gardé.
  - Mesuré, deux photos, la première acceptée, sa relecture en 503, la seconde en 503 : l'écran d'erreur prend la place du parcours, et après « Réessayer » la seconde photo n'est plus en attente. Témoin, relecture réussie : elle y est toujours.
  - Hors ligne franchement, TanStack suspend la relecture : le défaut touche la connexion faible, le 5xx et le 429.
  - Établi comment : lecture, puis test temporaire sur `InventoryDetail` et le vrai parcours.
- Piste : garder la dernière réponse à l'écran quand la relecture tombe en panne, et ne la remplacer que sur un refus ou une absence. C'est la règle de TCK-3150 pour la fiche du document. Test : relecture en 503 → la saisie et la photo en attente restent.
- Mesure (2026-12-23, 6f688503a, mesureur) : test temporaire (retiré) sur `InventoryDetail`, vrai parcours, vraie file de photos, vrai `createQueryClient()`, réseau doublé, relecture provoquée par `refetchQueries` et non par un retour d'onglet, charge 4,2 sur 8 cœurs → élément mis sur « Usé », relecture en 503 ou en 429 : le parcours disparaît, et après « Réessayer » « Usé » n'est plus coché ; relecture réussie : il l'est toujours. Deux photos, la première acceptée, sa relecture et la seconde en 503 : écran d'erreur, puis aucun aperçu en attente après la reprise ; témoin : l'aperçu reste. Une relecture en 403 remplace l'écran sans « Réessayer », ce qui est voulu. Classement : A1, la règle est écrite et testée pour la fiche du document (TCK-3150, AC2 : une panne garde la fiche, un refus la remplace), et TCK-2647 veut qu'un échec garde la saisie ; aucun texte neuf.
- Mesure (2026-12-23, a7ef8a56e, implementeur) : test sur `InventoryDetail`, vrai parcours et vraie file de photos, réseau simulé : relecture en 503 et en 429, puis deux photos dont la seconde en 503 → 3 rouges avant correctif (le parcours disparaît) → la règle est écrite une fois (`erreurRemplaceLEcran`, à côté de `natureDeLErreur`) et employée par `QueryBoundary` : « Usé » et la photo en attente restent, un 403 remplace toujours l'écran. Ablation de la clause du refus : 6 rouges.

### Une panne passagère au retour sur l'onglet efface la fiche et le texte en cours de saisie : visite, réservation, bail, intervention
- Réf : P262.03
- Statut : fait · TCK-3160
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/visits/VisitDetail.tsx:83`, `takussan-web/src/components/bookings/BookingDetail.tsx:198`, `takussan-web/src/components/leases/LeaseDetail.tsx:154`, `takussan-web/src/components/maintenance/fiche/FicheDIntervention.tsx:59`, `takussan-web/src/components/maintenance/MaintenanceDetail.tsx:45`, `takussan-web/src/components/kyc/VerificationDeLAgence.tsx:82`
- Constat :
  - Même cause que P262.02 : la branche d'erreur ne regarde pas si une réponse est déjà affichée (lu, chacun des six fichiers). Un 429 n'est même pas réessayé (lu, `query-client.ts`).
  - Mesuré sur la visite : note du compte rendu tapée, retour sur l'onglet, relecture en 503 → « Impossible de charger cette visite. » à la place de la fiche ; après « Réessayer », le champ est vide. Témoin sain : la note reste.
  - L'intervention et la vérification de l'agence se relisent d'elles-mêmes, toutes les 15 et 7,5 minutes, pour leurs liens signés (lu, `url-signee.ts`). La fiche peut donc tomber sans aucun geste.
  - Ce qui se perdrait ailleurs : motif d'un refus de réservation, révision de loyer, choix d'un prestataire (lu : états locaux des feuilles montées sous la fiche, non joués).
  - Seule la fiche du document a la règle inverse (lu, `DocumentDetailClient.tsx:71-73`, TCK-3150).
  - Établi comment : lecture des six, test temporaire sur `VisitDetail` seul.
- Piste : écrire la règle une fois, à côté de `natureDeLErreur` (« panne avec une donnée : on garde »), et l'employer dans `QueryBoundary` et les quatre fiches qui recopient la branche. Garde : un test qui refuse `isError ||` devant une donnée déjà lue sur une fiche.
- Mesure (2026-12-23, 6f688503a, mesureur) : relu les six branches d'erreur : aucune ne regarde si une réponse est déjà là (`BookingDetail`, `VisitDetail`, `LeaseDetail` et `VerificationDeLAgence` en ligne ; `FicheDIntervention` et `MaintenanceDetail` par `QueryBoundary`) ; seule `DocumentDetailClient` a la règle inverse. Test temporaire (retiré) sur `VisitDetail`, étape du compte rendu au téléphone, note tapée puis relecture provoquée → en 503 et en 429, « Impossible de charger cette visite. » remplace la fiche et le champ est vide après « Réessayer » ; relecture réussie : la note reste. Les cinq autres sont lues, non jouées. Classement : A1, même règle déjà écrite que P262.02 (TCK-3150, AC2), à écrire une fois à côté de `natureDeLErreur` ; aucun texte neuf, et le premier chargement en échec garde son écran (TCK-2814).
- Mesure (2026-12-23, a7ef8a56e, implementeur) : relecture en 503 jouée sur les six fiches, cinq qui n'étaient que lues comprises : toutes disparaissaient (7 rouges, note de la visite perdue en 503 et en 429) → même règle que P262.02 dans `BookingDetail`, `VisitDetail`, `LeaseDetail`, `VerificationDeLAgence`, `DocumentDetailClient` et `QueryBoundary` ; une garde refuse `isError || !` sur une fiche neuve et nomme trois fiches de console et de rapprochement qui l'ont encore.

### Retiré de son agence, le membre voit ses listes se vider (« Aucun bail pour le moment ») au lieu d'apprendre qu'il n'y a plus accès
- Réf : P262.04
- Statut : validé — quand une relecture réussie de `useMyProfiles` ne rend plus le profil tenu par `AuthContext`, l'application oublie le cache d'espace, relit le compte et montre « Vous n'avez plus accès à cet espace. » (« You no longer have access to this space. »), avec « Choisir un autre espace » s'il en reste un, sinon « Aller à l'accueil » ; jamais sur une panne de lecture, et sans bascule muette ; à livrer avec P262.01
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Agency/AgencyMemberRemovalService.php`, `takussan-web/src/context/AuthContext.tsx:245-275`, `takussan-web/src/hooks/useProfiles.ts:58-66`, `takussan-web/src/components/leases/liste/ListeDesBauxDeLAgence.tsx:258-261`
- Constat :
  - Mesuré, agent d'une seule agence, retiré par `DELETE members/{user}`, même jeton : la liste des clients rend **200 et zéro ligne**, la fiche 403, les créations 403. Aucune erreur ne permet donc à une liste de dire le refus.
  - Mesuré, profil passé à `suspended` en base : neuf listes sur neuf répondent 200 sans ligne (biens, clients, demandes, réservations, baux, visites, interventions, états des lieux, paiements). Les trois premières avaient une ligne avant.
  - L'écran rend alors ses états vides ordinaires, comme « Aucun bail pour le moment. Créez votre premier bail… » (lu, non joué). La personne peut croire ses données effacées.
  - `/api/auth/me` dit pourtant le changement (rôles réduits à `customer`, agence nulle, mesuré), mais le navigateur ne le relit qu'à certains gestes (lu, `refreshUser`). Le menu garde les anciennes entrées.
  - La suspension par `team/{user}/suspend` ne passe pas par là : sans autre profil actif, elle coupe les jetons (voir P262.08).
  - Établi comment : tests temporaires de l'API, écrans lus.
- Piste : quand `useMyProfiles` ne rend plus le profil que tient `AuthContext`, oublier le cache, relire le compte et remplacer l'écran par un état « Vous n'avez plus accès à cet espace ». Le texte est à valider. Même point de détection que P262.01.
- Mesure (2026-12-23, 6f688503a, mesureur) : test temporaire de l'API (retiré), agent d'une seule agence retiré par `DELETE members/{user}`, même jeton → sept listes sur sept rendent 200 et zéro ligne (clients, biens, demandes, réservations, baux, interventions, états des lieux ; les visites n'ont pas été rejouées), celle des clients en avait une avant ; fiche 403, créations 403 ; `/api/me/profiles` rend `active_profile_id` nul et `/api/auth/me` les seuls rôles `customer`, agence nulle. Relu `ListeDesBauxDeLAgence` (l'état vide ordinaire) et les appelants de `refreshUser` : aucun ne suit un profil disparu. Écran non joué. Classement : V7, la piste demande un écran et un texte neufs ; le point de détection est commun avec P262.01.
- Mesure (2026-12-23, d630f5b46, delegue) : relu `useProfiles.ts` (`useMyProfiles`, fraîcheur de 30 s), ses appelants dans la coque (`MenuDuCompte`, `PaletteDeCommandes`), `AuthContext` (`refreshUser` ferme le compte sur un 401), `cache-d-espace.ts` (deux appelants, « et eux seuls ») et cherché une décision écrite dans `docs/features.md`, les ADR et les tickets → aucune ne dit ce que voit un membre dont l'espace disparaît ; P252.06 ne vaut que pour un fil, pas pour toute la coque. Recommandation : quand une relecture réussie de `useMyProfiles` ne contient plus le profil que tient `AuthContext`, oublier le cache d'espace, relire le compte, et remplacer le contenu de `/app` par « Vous n'avez plus accès à cet espace. » (« You no longer have access to this space. »), avec « Choisir un autre espace » s'il en reste un, sinon « Aller à l'accueil » ; jamais sur une panne de lecture, et sans bascule muette vers l'autre agence. C'est l'option qui dit la vérité au lieu d'un état vide, avec une lecture déjà faite par la coque. Ce qui manque pour trancher : l'état couvre toute l'application et fait perdre toute saisie en cours, et sa détection est celle de P262.01, qui attend le porteur (V6 et V2) ; les deux se tranchent ensemble.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V7 : un état « plus d'accès » et son texte, neufs à l'écran ».

### La demande de contact ouverte reste affichée, téléphone et message compris, après un 403 ou un 404
- Réf : P262.05
- Statut : fait · TCK-3164
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/leads/ContactLeadsInbox.tsx:132-134`
- Constat :
  - La demande désignée par `?ouverte=` et absente de la liste se lit à part (`ouverteLue`). Son erreur n'est jamais lue, alors que la même lecture pour `?lead=` l'est, l. 96 (lu).
  - Mesuré au bureau, demande lue puis relue en 403, et de même en 404 : le message, le lien WhatsApp et le lien d'appel restent. « Proposer une visite », « Convertir en client » et « Marquer traitée » restent offerts, sans aucune alerte.
  - Cas visé : une demande attribuée à un collègue pendant qu'un agent sans vue d'ensemble l'a ouverte (déduit, à vérifier : le test simule le refus, il n'a pas rejoué l'attribution).
  - Les gestes seraient refusés par l'API (à vérifier). Rien ne fuit de neuf : la personne agit sur une demande qui n'est plus la sienne.
  - Établi comment : lecture, puis test temporaire sur `ContactLeadsInbox`.
- Piste : traiter `ouverteLue.isError` comme `designee.isError` pour un refus ou une absence, garder la demande sur une panne, et dire « Cette demande n'est plus dans votre boîte » (texte à valider). Test : 403 → ni numéro ni geste.
- Mesure (2026-12-23, 6f688503a, mesureur) : test temporaire (retiré) sur `ContactLeadsInbox`, vrais hooks de requête, `?ouverte=` absente de la liste, relue en 403 puis en 404 → message, liens WhatsApp et `tel:`, « Proposer une visite », « Convertir en client » et « Marquer traitée » restent, aucune alerte. Le cas à vérifier l'est, par un test de l'API (retiré) : demande attribuée à un collègue pendant qu'un agent sans `crm.view_all` la tient → sa lecture passe de 200 à 403, « traiter » et « convertir » rendent 403. Classement : V7, comme P252.06 : ignorer la réponse ferait ouvrir d'office une autre demande au bureau, et le dire demande un état et un texte.
- Mesure (2026-12-23, d630f5b46, delegue) : relu `ContactLeadsInbox.tsx` (`ouverteLue` lue sans son erreur, repli au bureau sur la première ligne de la liste), `useContactLead`, `PropertyContactLeadPolicy::view`, `AccesPerdu.tsx` et TCK-3108 → le constat tient : seule l'erreur de `?lead=` est lue, et ignorer simplement celle de `?ouverte=` ouvrirait une autre demande au bureau. Le précédent est écrit : le porteur a validé P252.06 le 2026-12-23 pour le même défaut sur un fil (le refus remplace le contenu, cache vidé, retour à la liste), et TCK-2846 fait sortir des récents une fiche qui n'est plus lisible. Aucun test lancé. Délégation : V7, un seul état et une phrase, sur le modèle déjà validé de P252.06 ; aucune règle d'accès ne change, les gestes retirés étaient déjà refusés par l'API, et tout se défait en un commit.
- Mesure (2026-12-23, a7ef8a56e, implementeur) : vraies requêtes, réseau simulé, au bureau et au téléphone → la demande relue en 403 et en 404 restait, numéro et gestes compris, et le bureau ouvrait la première ligne pendant la lecture d'une demande sortie de la liste (11 rouges sur 13) → l'état « Cette demande n'est plus dans votre boîte. » la remplace, la demande sort du cache et des récents, la liste est relue, les raccourcis se taisent ; en 503 elle reste. Six ablations, toutes rouges. Aucun écran joué dans un navigateur.

### Les cartes du devis et de la tournée gardent leurs gestes et l'adresse quand la fiche devient interdite
- Réf : P262.06
- Statut : fait · TCK-3162
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/maintenance/acteurs/DecisionDuDevis.tsx:53-66`, `takussan-web/src/components/maintenance/acteurs/InterventionsDuPrestataire.tsx:196-206,310-321`, `takussan-web/src/components/maintenance/acteurs/InterventionsDuBailleur.tsx:127-133`
- Constat :
  - Ces cartes lisent la fiche de l'intervention pour les gestes et l'adresse, et ignorent son erreur (lu). La fiche se relit toutes les 15 minutes ; un 403 laisse donc la réponse d'avant en place.
  - Mesuré sur `DecisionDuDevis`, fiche relue en 403 : « Approuver 50 000 F CFA » et « Refuser » restent, aucune alerte. Un clic serait refusé, et le message d'erreur est bien prévu (lu).
  - Chez le prestataire, la rue et l'itinéraire du logement restent de même après le retrait de l'intervention (lu, non joué), jusqu'à la relecture de la liste, qui n'a pas d'intervalle propre (à vérifier).
  - Un 404 ou un échec au premier chargement cache les gestes sans rien dire ; ce cas relève de l'angle 269.
  - Établi comment : lecture, puis test temporaire sur `DecisionDuDevis`.
- Piste : sur un refus ou une absence de la fiche, retirer gestes et adresse, et relire la liste, d'où la ligne sort. Test : 403 → aucun bouton d'approbation.
- Mesure (2026-12-23, 6f688503a, mesureur) : test temporaire (retiré), vrais hooks de requête → `DecisionDuDevis`, fiche relue en 403 et en 404 : « Approuver 50 000 F CFA » et « Refuser » restent, aucune alerte ; `InterventionsDuPrestataire`, fiche relue en 403 : la rue du logement reste affichée, ce qui n'était que lu. `CarteAAccepter` a la même forme (lu). La liste du prestataire n'a ni intervalle ni fraîcheur propres (lu, `useSemaineDuPrestataire`), et la carte du bailleur monte la décision sans `onRefuse` (lu). Classement : A1, le contrat est écrit dans ces composants (les gestes ne naissent que des drapeaux de la fiche, l'adresse que du bloc `access` que l'API ouvre, un 403 fait retirer la décision) ; il reste à ne plus lire une fiche refusée ou absente et à relire la liste, sans texte neuf.
- Mesure (2026-12-23, a7ef8a56e, implementeur) : vraies requêtes, réseau simulé : fiche relue en 403 et en 404 → « Approuver », « Refuser », la rue et l'itinéraire restaient, et le formulaire « Je refuse » déjà ouvert aussi (6 rouges sur 7) → `useFicheDUneCarte` ne rend plus une fiche refusée ou absente et relit les listes une fois ; une panne ne retire rien. Deux ablations, un rouge chacune. `AccueilDuPrestataire` (`useFicheDuCreneau`) a la même lecture, hors de la piste.

### Les fiches du client, du bailleur et du bien ne se relisent jamais : l'accès perdu n'y paraît que bloc par bloc
- Réf : P262.07
- Statut : fait · TCK-3166 — reste : la fraîcheur d'une fiche modifiée par un collègue
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/app/(dashboard)/app/customers/[id]/page.tsx:71-115`, `takussan-web/src/app/(dashboard)/app/owners/[id]/page.tsx`, `takussan-web/src/app/(dashboard)/app/properties/[id]/page.tsx`, `takussan-web/src/components/customer-dashboard/fiche/FicheDuClient.tsx:364-420`
- Constat :
  - Ces trois fiches sont lues au serveur et passées en propriétés (lu). Aucune requête du navigateur ne relit l'objet lui-même : ni retour sur l'onglet, ni intervalle. Seuls un rechargement ou un `router.refresh()` la rejouent.
  - Sur la fiche du client, les blocs lus au navigateur (tâches, biens correspondants) passeraient en erreur au retour sur l'onglet, pendant que le nom, le téléphone, la recherche, les notes et les gestes restent (lu, non joué).
  - Le refus existe pourtant au rendu serveur, avec son écran et l'oubli de la fiche dans les récents (lu, `customers/[id]/page.tsx`).
  - C'est aussi une fraîcheur : un client modifié par un collègue reste l'ancien tant que la page n'est pas rouverte.
  - Établi comment : lecture seule.
- Piste : sur un 403 d'un bloc de la fiche, ou au retour sur l'onglet après la durée de fraîcheur, appeler `router.refresh()`, qui rend l'écran de refus déjà écrit. À peser : une saisie en cours ne doit pas s'y perdre. Test : bloc en 403 → la page est relue.
- Mesure (2026-12-23, 6f688503a, mesureur) : lecture seule → les trois pages lisent l'objet au serveur et le passent en propriété ; sous `components/customer-dashboard/fiche` et `components/owners/fiche`, les requêtes du navigateur ne portent que sur des blocs (tâches, correspondances, fil, invitation, pièces, départ), jamais sur l'objet ; aucun `router.refresh()` ne suit un retour d'onglet ou un refus, seulement un geste réussi. Précision : le fil du client, lu au navigateur, passe lui aussi en erreur ; des notes, seules les épinglées restent. Aucun écran joué. Classement : V7, la piste laisse le choix du déclencheur (403 d'un bloc, ou retour sur l'onglet) et dit elle-même que la saisie en cours est à peser.
- Mesure (2026-12-23, d630f5b46, delegue) : relu les trois pages, `ressource-de-detail.ts`, `FilDuClient.tsx` et `PropertyCollaboratorsPanel.tsx` → l'écran de refus sur un 403 de l'objet existe pour le client et le bien, pas pour le bailleur : sa page n'attrape pas l'erreur de `lireBailleurDuRendu`, et la sonde du layout ne juge que le 404 (lu, non joué). Un 403 de bloc ne prouve pas non plus que la fiche est perdue : le panneau des collaborateurs du bien tait volontairement les siens. Aucune décision écrite sur le déclencheur. Recommandation : appeler `router.refresh()` une seule fois quand un bloc de la fiche passe d'une lecture réussie à un 403, et ne rien relire au simple retour sur l'onglet ; si la fiche reste lisible, `router.refresh()` garde l'état des composants, donc la saisie, et si elle ne l'est plus, l'écran de refus prend la place et la saisie est perdue, comme TCK-3108 l'admet pour un fil. Ajouter à la fiche du bailleur le même écran de refus que celle du client. La fraîcheur d'une fiche modifiée par un collègue resterait pour plus tard. Ce qui manque pour trancher : l'accord du porteur sur ce déclencheur et sur la saisie perdue, et l'écran de refus du bailleur, que la piste croyait déjà écrit.
- Mesure (2026-12-23, d630f5b46, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; suit la recommandation du délégué, aucune règle d'accès ne change ; statut précédent : « retenu · à valider — V7 : quand relire une fiche ouverte, et le sort d'une saisie en cours ».
- Mesure (2026-12-23, a7ef8a56e, implementeur) : bloc lu puis refusé (403) → aucune relecture de la page ; fiche du bailleur en 401 et 403 → l’erreur remonte au lieu d’un écran (5 rouges avant correctif) → `RelireAuRefus.test.tsx` (10 cas), `PropertyDetailTabs.bloc-refuse.test.tsx`, un cas par fiche client et bailleur, trois sur la page du bailleur : verts ; cinq ablations, toutes rouges. Aucun écran joué dans un navigateur.

### Session coupée pendant qu'un écran est ouvert : la fiche dit une panne et propose « Réessayer », qui ne peut pas aboutir
- Réf : P262.08
- Statut : validé — au premier 401 d'une lecture authentifiée, un seul point relit le compte ; session fermée → « Votre session a expiré » et un bouton pour se reconnecter, sans « Réessayer », avec retour à la même page ; test : 401 au retour sur l'onglet
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/lib/nature-de-l-erreur.ts:16-23`, `takussan-web/src/lib/query-client.ts:20-39`, `takussan-web/src/components/bookings/BookingDetail.tsx:198-216`, `takussan-web/src/components/visits/VisitDetail.tsx:83-101`
- Constat :
  - Mesuré : la suspension par `team/{user}/suspend` d'un membre sans autre profil actif coupe ses jetons ; ses lectures suivantes rendent 401. Une réinitialisation de mot de passe ou « Fermer les sessions » passe par le même point (lu, `AccountTokenRevoker`).
  - `natureDeLErreur` ne connaît que 403 et 404 : un 401 est une « panne », avec « Réessayer » (lu). Visite et réservation affichent alors leur texte fixe, « Impossible de charger cette visite. », sans parler de session (lu, non joué).
  - `QueryBoundary` dit bien « Votre session a expiré. Reconnectez-vous. », mais avec « Réessayer » et sans lien de connexion (lu).
  - Aucun `QueryCache` ni gestionnaire commun ne réagit au 401 d'une lecture (mesuré : `grep` de `QueryCache` et `onError` dans `components/providers` et `query-client.ts` → rien). Seul `refreshUser` ferme le compte, et rien ne l'appelle ici.
  - Établi comment : test temporaire de l'API pour le 401, écrans lus.
- Piste : une nature `session` pour le 401, et un seul point, le `QueryCache`, qui relit le compte au premier 401 d'une lecture authentifiée ; la garde de session prend la suite. Test : 401 au retour sur l'onglet → l'invite à se reconnecter, sans « Réessayer ».
- Mesure (2026-12-23, 6f688503a, mesureur) : test temporaire de l'API (retiré) : agent d'une seule agence suspendu par `team/{user}/suspend` → toutes ses lectures rendent 401, `/api/auth/me` compris. Test temporaire du front (retiré), lecture en 401 → visite : « Impossible de charger cette visite. » ; réservation : « Réservation introuvable. », et non un texte de panne ; `InventoryDetail` par `QueryBoundary` : un message et aucun lien ; « Réessayer » sur les trois. Relu : `natureDeLErreur` ne connaît que 403 et 404, `createQueryClient` n'a pas de `QueryCache` à gestionnaire, et `refreshUser` seul ferme le compte sur un 401. Classement : V2, relire puis fermer le compte au premier 401 d'une lecture touche la session ; V7, l'invite à se reconnecter est un état neuf.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V2 : ce que fait l'application quand la session est coupée ; V7 : l'écran qui le dit ».

### Petites améliorations des écrans restés ouverts
- Réf : P262.09
- Statut : validé — le reste de TCK-3168 : la route `PATCH /api/profiles/{id}/suspend` reste, mais passe par le même service que `team/{user}/suspend` : jetons coupés, et mêmes refus pour soi-même et pour l'administrateur principal ; test de parité entre les deux routes
- Gravité : 🟢 amélioration
- Où : `takussan-web/src/hooks/useCan.ts:62-80`, `takussan-web/src/components/leases/CreateLeaseForm.tsx:221-233`, `takussan-web/src/lib/nature-de-l-erreur.ts:10-12`, `takussan-api/app/Services/Invitation/AgentInvitationService.php:192`
- Constat :
  - **Capacités** : `useMyCapabilities` garde sa réponse 5 minutes et n'est invalidée que par les gestes de rôle faits dans le même navigateur (lu). Après un 403 dû à une capacité retirée, aucun code ne la relit (lu) : le bouton reste offert.
  - **Bail depuis une réservation** : une relecture de la réservation en échec remplace tout le formulaire par une phrase, sans « Réessayer » (lu). Un brouillon des champs saisis existe (TCK-2912), donc la perte est limitée ; l'impasse demeure.
  - **Commentaire** : `nature-de-l-erreur.ts` annonce depuis TCK-2814 que `BookingDetail` et `VisitDetail` restent à y faire passer. Ils jugent toujours le seul 403 en ligne : un 404 y est une panne avec « Réessayer » (lu).
  - **Deux suspensions** : `PATCH /api/profiles/{id}/suspend` laisse vivre les jetons du membre sans autre profil, alors que `team/{user}/suspend` les coupe (mesuré : 200 contre 401 ensuite). Le front n'appelle que la seconde (lu).
  - Établi comment : lecture, et le test temporaire de l'API pour le dernier point.
- Piste : relire les capacités sur un 403 d'un geste ; donner « Réessayer » au formulaire et garder la réservation déjà lue ; passer les deux fiches par `natureDeLErreur` ; faire passer la route `PATCH` par le même service, ou la retirer (voir P61.04).
- Mesure (2026-12-23, d630f5b46, mesureur) : tests temporaires (retirés), les quatre points tiennent. Capacités, sonde montée sur les vrais `useCan` et `useApiMutation`, geste en 403 → une seule lecture de `/api/me/capabilities`, le bouton reste ; seules les mutations d'`agency-roles.ts` et de `role-delegations.ts` invalident la clé (lu). Bail depuis une réservation, vrai `createQueryClient()`, relecture provoquée en 503 puis en 404 → le formulaire est démonté pour « La réservation n'a pas pu être chargée. », sans « Réessayer » ; témoin réussi : la saisie reste ; la reprise par le brouillon n'a pas été jouée. Fiches en 404 → « Impossible de charger cette visite. » et « Réservation introuvable. », toutes deux avec « Réessayer » ; en 403, un refus sans reprise. Deux suspensions, agent sans autre profil actif, vrai jeton → `PATCH` : 200, un jeton gardé, `/api/auth/me` rend 200 ; `team/{user}/suspend` : 200, aucun jeton, 401. Écart de plus : `PATCH` accepte aussi (200) de suspendre son propre profil d'agent et celui de l'administrateur principal, que l'autre route refuse en 422 (`team.suspension_self`, `team.suspension_primary_admin`). Le front n'appelle pas `PATCH` (`grep`). Classement : V2, aligner la route coupe des sessions et refuse des gestes acceptés aujourd'hui, et la retirer revient sur « routes gardées », décidé par le porteur le 2026-10-23 (TCK-2045) ; les trois points du front relèvent seuls de A1 (règle de TCK-2814 et TCK-3150) et peuvent être validés sans la route.
- Mesure (2026-12-23, a7ef8a56e, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; les trois points d'écran, la route reste au porteur ; statut précédent : « retenu · à valider — V2 : la route `PATCH …/suspend`, à fermer ou à aligner sur l'autre (jetons coupés, refus neufs) ».
- Mesure (2026-12-23, 5980c2efe, implementeur) : 11 rouges avant correctif, vrais composants et réseau simulé : un geste en 403 ne relisait aucune capacité ; le formulaire du bail tombait sur une relecture en 503, 429, 403 et 404, et son premier chargement n'offrait aucune reprise ; visite et réservation en 404 offraient « Réessayer », et la réservation en 503 se disait « introuvable » → relecture par le `MutationCache` du client, une seule même pour deux refus simultanés ; formulaire gardé dès qu'une réservation est lue ; les deux fiches par `ErreurDeLecture`. Tests verts, sept ablations rouges. Hors de portée : les gestes passés par une action serveur, qui rendent un résultat sans statut.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « fait · TCK-3168 — reste : V2, la route `PATCH /api/profiles/{id}/suspend`, à aligner sur l'autre ou à retirer, au porteur ».

## Angle 263 — Compte bloqué ou supprimé, hors session

*Exploré le 2026-12-23 sur `pre-dev` a7ef8a56e, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `UserLifecycleController`, `AccountDeletionService`, `AccessTokenGate`, `AccountTokenRevoker`, les liens d'action (`GestesParLien`, `LiensDAction`, `ActionLinkController`), `LeasePaymentLinkService`, `DocumentShareLinkService`, `CalendarFeedService`, `InvitationService` (acceptation, rappel, envoi), `InvitationsDuPont`, `ResumeDuLundi`, le résumé de notifications, `AdvertiserProvisioner`, l'export iCal d'un bien, les exports de rapport et `RienPourUnCompteNonJoignable`. Mesures : deux tests temporaires (retirés), sur la base de test, le compte bloqué par `POST /api/admin/users/{id}/block` sauf mention ; charge 5 à 7 sur 8 cœurs. Limites : aucun écran joué ; les jobs du copilote et les connexions temps réel déjà ouvertes n'ont pas été éprouvés. Écartés parce que la règle tient ou est décidée : l'agenda `.ics` (coupé), l'alerte de recherche (filtrée), la publication du Radar (refusée), les biens d'un espace individuel dont l'administrateur est bloqué (restent en ligne, décision du 2026-10-29, `features.md`). Le relais du fil et le message entrant sont en P253.05.*

### Un prestataire bloqué accepte une intervention par son lien, et reçoit l'adresse, le téléphone et le code d'accès du locataire
- Réf : P263.01
- Statut : fait · TCK-3179
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Http/Controllers/Api/ActionLinkController.php:53-99`, `takussan-api/app/Services/Pont/GestesParLien.php:121-130,159-185`, `takussan-api/app/Services/Lecture/InterventionsLisibles.php:110-115`
- Constat :
  - Le lien d'action vaut 7 jours. Le blocage supprime les jetons et les agendas, pas les liens d'action (lu, `AccountTokenRevoker`).
  - Le geste charge le compte du lien et le pose sur la requête sans lire `users.status` (lu). La politique rejugée, `respondToAssignment`, ne lit que l'assignation et la collaboration (lu).
  - Mesuré, prestataire assigné, lien émis, puis compte bloqué :
    - `GET /api/a/{jeton}` → 200 ;
    - `POST /api/a/{jeton}` → 200, `accepted_at` posé ;
    - la réponse porte la rue, le téléphone du demandeur et « Code portail 4521 ». Même réponse que le témoin actif.
  - Par sa session, le même compte ne peut rien : son jeton est refusé à chaque requête (lu, `AccessTokenGate` ; gardé par `BlockedUserTokenRejectedTest`).
  - P253.05 notait ce geste « non essayé ».
  - Établi comment : lecture, puis test temporaire avec témoin.
- Piste : refuser au point commun du lien (`show`, `act`, `sendCode`) quand le compte ne peut pas ouvrir de session (`User::canOpenSession()`), avec le 410 d'un lien révoqué. Révoquer aussi les liens vivants au blocage reste possible, mais une réactivation ne les rendrait pas. Test : compte bloqué × chaque geste du registre → 410, rien d'écrit ; compte rétabli → le geste passe.
- Mesure (2026-12-23, 04e095102, mesureur) : relu `ActionLinkController`, `GestesParLien` et `AccountTokenRevoker` (aucun ne lit `users.status` ni ne révoque le lien) ; test temporaire (retiré, base de test, charge 4 à 5 sur 8 cœurs), compte bloqué par `POST /api/admin/users/{id}/block` et témoin actif → bloqué comme actif : lecture 200, acceptation 200, `accepted_at` posé, et la réponse porte la rue, le téléphone du demandeur et « Code portail 4521 » ; `revoked_at` du lien reste nul. Le défaut ne vaut pas pour tout le registre : sur `property_visit.confirm`, le bailleur bloqué lit la page (200) mais son geste est refusé (403, `visit.staff_only`), parce que `PropertyVisitPolicy` lit `joignable`. Le constat tient pour l'intervention. Classement : V2, refuser le lien décide de l'accès d'un compte bloqué, que le porteur s'est réservé (P253.05, 2026-12-23) ; ADR-0132 § 5 ne parle pas de ce cas.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V2 : ce qu'un compte bloqué peut encore faire par un lien d'action ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : rejoué avant correctif par `LienDUnCompteBloqueTest` (chaque geste du registre, compte `blocked` puis `deleted`) : lecture, geste et demande de code en 200 → 4 rouges sur 4 ; `LiensDAction::lienVivant` lit `canOpenSession` → 410 `action_link.revoked` partout, objet et lien inchangés, geste accepté une fois le compte rétabli → 4 verts ; ablation : garde retirée 4 rouges.

### Un locataire ou un bailleur bloqué signe encore un état des lieux par son lien, code SMS compris
- Réf : P263.02
- Statut : fait · TCK-3181
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Http/Controllers/Api/ActionLinkController.php:71-150`, `takussan-api/app/Services/Pont/GestesParLien.php:188-237`, `takussan-api/app/Services/Inventory/InventorySignatureService.php:429-443`, `takussan-api/app/Services/Lease/LandlordSignatory.php:37`
- Constat :
  - `canSignAs` compare des identifiants, et `LandlordSignatory` ne refuse que le bailleur suspendu ou parti de l'agence. Aucun ne lit `users.status` (lu).
  - Mesuré, bien d'un particulier, lien `inventory.sign`, compte bloqué avant toute demande de code :
    - locataire : `POST …/code` → 200, puis signature → 200, `tenant_signed` vrai ;
    - bailleur : `POST …/code` → 200, puis signature → 200, `owner_signed` vrai.
  - Le code part à la demande vers le numéro du lien, donc hors de la règle qui coupe les envois à un compte bloqué (lu, `Notification::route('sms', …)`).
  - Même cause que P263.01. L'effet diffère : une preuve de signature est enregistrée au nom d'un compte fermé.
  - ADR-0098 et ADR-0132 ne disent rien du compte bloqué (lu). Le refus laisserait un bail en cours sans signature du locataire bloqué : la voie sur place envoie aussi un code à son compte, et n'a pas été jouée (à vérifier).
  - Établi comment : lecture, puis test temporaire.
- Piste : la même garde que P263.01, posée avant l'envoi du code. Test : compte bloqué, `code` et signature → 410, aucun SMS, inventaire inchangé.
- Mesure (2026-12-23, 04e095102, mesureur) : relu `canSignAs`, `LandlordSignatory::allows` et `sendCode` ; test temporaire (retiré, base de test, charge 4 à 5 sur 8 cœurs), compte bloqué par `POST /api/admin/users/{id}/block` et témoin actif avant toute demande de code, bien d'un particulier → locataire comme bailleur : code 200, signature 200, `tenant_signed` ou `owner_signed` vrai, comme les témoins. Le point « à vérifier » l'est pour l'envoi du code au locataire sur place, bien d'agence : `POST …/sign/onsite-code` rend 202 dans les deux cas, mais un SMS part pour le compte actif et aucun pour le bloqué ; l'agent n'est pas averti. Fermer le lien laisserait donc le locataire bloqué sans code par ces deux voies. Le constat tient. Classement : V2, même décision que P263.01, avec en plus le sort d'un état des lieux dont une partie est bloquée, qu'aucun texte n'écrit.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V2 : la signature par lien d'un compte bloqué, et la voie qui lui resterait ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : rejoué avant correctif par `InventoryPartieBloqueeTest`, locataire et bailleur : sur place, le code d'une partie bloquée répond 202 → 2 rouges ; par le lien, déjà fermé par TCK-3179 (2 verts, 2 rouges si l'on retire sa garde) → 422 `inventory_signature.signatory_unavailable` au code et à la signature, code non consommé, signature acceptée une fois le compte rétabli → 4 verts, avec les deux classes de la voie sur place ; ablations : 2 rouges pour chaque garde.

### Le résumé du lundi, l'invitation au pont et le rappel d'invitation partent encore vers un compte bloqué
- Réf : P263.03
- Statut : validé — le reste de TCK-3169 : aucune invitation au pont ni aucun rappel d'invitation ne part vers un compte bloqué ; l'agence lit « Cette personne ne peut pas être jointe pour le moment. », sans que le blocage soit nommé ; les SMS du pont suivent P253.05 ; un recensement exige que tout envoi hors notification (`envoyerGabarit`, `RelaisSortant::envoyer`, `Mail::to`) soit classé
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Owners/ResumeDuLundi.php:60-128,205-250`, `takussan-api/app/Services/Pont/InvitationsDuPont.php:34-85`, `takussan-api/app/Services/Invitation/InvitationService.php:783-834,1480-1489`, `takussan-api/app/Listeners/Notifications/RienPourUnCompteNonJoignable.php:50-63`, `takussan-api/app/Jobs/SendDeferredSmsJob.php:46-75`
- Constat :
  - La règle est écrite : un compte bloqué ne reçoit que les avis de son compte, « par aucun canal et par aucun chemin d'envoi » (lu, `features.md:743`, TCK-2363).
  - Elle vit dans un écouteur de `NotificationSending`. Un envoi qui n'est pas une `Notification` Laravel adressée à un `User` passe à côté (lu).
  - Mesuré, bailleur bloqué dont la case WhatsApp est allumée, `owners:weekly-digest` → le gabarit part sur son numéro, avec les compteurs et montants de l'agence. Par e-mail, l'écouteur coupe l'envoi (lu).
  - Mesuré, `InvitationsDuPont::joindre` vers un bailleur bloqué (statut posé à la main) → invitation envoyée, relais `envoye`.
  - Mesuré, invitation ouverte vers l'adresse d'un compte bloqué, `invitations:remind` → un courriel de rappel. Il ne peut pas l'accepter : l'acceptation exige sa session (lu).
  - Lu, non joué : un SMS reporté à 6 h part au numéro gardé dans le job. Un blocage ou un effacement survenu dans la nuit ne l'arrête pas, `DeferredSmsGuard` ne relisant que les liens d'invitation et de paiement.
  - `RienPourUnCompteNonJoignableTest` classe les classes de notification, pas ces chemins (lu, docblock de l'écouteur).
  - Établi comment : lecture, puis tests temporaires pour les trois premiers.
- Piste : juger `PrimaryPropertyContact::joignable` dans `ResumeDuLundi::envoyer`, `InvitationsDuPont::joindre` et `InvitationService::deliver`, et relire le compte au départ d'un SMS reporté. Dire à l'agence que l'invitation n'est pas partie demande un code neuf. Garde : un test par chemin, et un recensement des appels à `envoyerGabarit`, `RelaisSortant::envoyer` et `Mail::to` qui exige qu'ils soient classés.
- Mesure (2026-12-23, 04e095102, mesureur) : relu `ResumeDuLundi`, `InvitationsDuPont::joindre`, `InvitationService::deliver`, `SendDeferredSmsJob` et l'écouteur ; test temporaire (retiré, base de test, charge 4 à 5 sur 8 cœurs), compte bloqué par `POST /api/admin/users/{id}/block` et témoin actif → bloqué comme actif : résumé du lundi par WhatsApp, un gabarit parti ; invitation au pont, 201, un envoi, relais `envoye` ; `invitations:remind`, un courriel. Résumé du lundi par e-mail : un courriel pour l'actif, aucun pour le bloqué. Le point « lu, non joué » l'est : un `SendDeferredSmsJob` créé avant le blocage envoie son SMS après. Une voie de plus, absente du constat : le résumé quotidien des notifications (`SendNotificationDigestJob` puis `BuildUserDigestJob`, `Mail::to`) part aussi vers le compte bloqué. Le constat tient. Classement : V7, le refus de l'invitation au pont demande un code et un texte neufs, et celui du rappel dit à l'agence qu'un compte est fermé ; couper le résumé du lundi, le résumé quotidien et le SMS reporté relève seul de A1 (`features.md`, TCK-2363) et peut être validé à part.
- Mesure (2026-12-23, 8d50eeb28, delegue) : relu `ResumeDuLundi::envoyer`, `BuildUserDigestJob`, `SendDeferredSmsJob`, `DeferredSmsGuard`, `SmsChannel`, `SuiviDesSms`, `InvitationsDuPont::joindre`, `InvitationService::remindPending` et `deliver`, l'écouteur, TCK-2363 et l'amendement d'ADR-0032 du 2026-10-25 ; aucun test lancé → le constat tient par lecture : aucun de ces chemins ne lit `users.status`. `BuildUserDigestJob` n'arrête que le compte `trashed()` ; le contexte d'un SMS reporté ne porte pas l'identifiant du compte destinataire, il faut l'y ajouter ; les SMS du pont passent par le même job, et leur sort dépend de P253.05, que le porteur s'est réservé. Délégation : V7, la partie validée n'ajoute ni écran ni texte et applique une règle écrite, « par aucun canal et par aucun chemin d'envoi » (`docs/features.md` § 2.3), que le porteur a décidée le 2026-10-25 (P239.01, TCK-2363) ; ADR-0032 et TCK-2363 disaient seulement que l'écouteur ne voit pas `Mail::to()`, sans permettre ces envois ; tout se défait en un commit. L'invitation au pont et le rappel restent au porteur : refuser l'une demande un code et un texte neufs, taire l'autre sans le dire laisserait l'agence attendre, et le dire lui apprend que le compte est fermé. Option conseillée pour ce reste : ne rien envoyer, et dire à l'agence « Cette personne ne peut pas être jointe pour le moment », sans nommer le blocage.
- Mesure (2026-12-23, f22eaf0aa, implementeur) : reproduit par test avant correctif, base de test, charge 3 sur 8 cœurs : bailleur bloqué → 2 gabarits partis par WhatsApp, et par e-mail la notification émise, que seul l'écouteur coupe, la semaine se notant envoyée (lu) ; compte bloqué entre la mise en file et le worker → le résumé des notifications part ; SMS retenu à 23 h 30, compte bloqué ou effacé dans la nuit → un SMS à 6 h 30, par le canal SMS comme par le repli de WhatsApp → `ResumeDuLundiTest` et `RienPourUnCompteNonJoignableTest`, compte bloqué et témoin actif par chemin ; 6 ablations, chacune rouge sur son cas ; 32 tests verts.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « fait · TCK-3169 — reste : l'invitation au pont et le rappel d'invitation vers un compte bloqué, avec ce que l'agence en lit, les SMS du pont (P253.05), et le recensement des envois hors notification ».

### Une invitation émise par un compte depuis bloqué est encore relancée et fait entrer un agent dans l'agence
- Réf : P263.04
- Statut : validé — une invitation dont l'émetteur est bloqué est suspendue : ni rappel, ni acceptation, avec un code propre ; elle resert s'il est rétabli avant l'échéance, et un autre administrateur peut la révoquer et réinviter ; test : émetteur bloqué, rétabli, et témoin actif
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Invitation/InvitationService.php:783-834,845-874`, `takussan-api/app/Http/Controllers/Api/Admin/UserLifecycleController.php:39-57`, `takussan-api/app/Services/Account/AccountDeletionService.php:300-310`
- Constat :
  - `lookupActiveInvitation` juge le statut de l'invitation, sa date et l'agence, jamais l'invitant (lu). `block()` ne touche pas aux invitations (lu).
  - Mesuré : un administrateur d'agence invite un agent, puis est bloqué. Trois jours plus tard, `invitations:remind` envoie le rappel ; `POST /api/invitations/{token}/accept` sans session → 200, et le compte neuf est agent actif de l'agence.
  - Un fraudeur bloqué peut donc revenir par une adresse invitée d'avance (déduit, à vérifier).
  - L'effacement ne révoque que les invitations adressées au compte, pas celles qu'il a émises (lu).
  - Aucun texte ne dit ce que deviennent ces invitations. Un autre administrateur peut les révoquer (lu, `InvitationPolicy::revoke`) ; si le bloqué était le seul, il ne reste personne dans l'agence.
  - Établi comment : lecture, puis test temporaire.
- Piste : trancher entre révoquer au blocage les invitations d'équipe encore ouvertes du compte, et refuser leur acceptation tant que l'invitant est bloqué (réversible). Les montrer au super-admin dans la fiche du compte est une troisième voie. Test : invitant bloqué → ni rappel, ni acceptation.
- Mesure (2026-12-23, 04e095102, mesureur) : relu `lookupActiveInvitation`, `remindPending`, `block()` et `invitationsOuvertes` (celles adressées au compte, pas celles qu'il a émises) ; test temporaire (retiré, base de test, charge 4 à 5 sur 8 cœurs), compte bloqué par `POST /api/admin/users/{id}/block` et témoin actif, administrateur qui invite un agent par HTTP, puis trois jours → bloqué comme actif : un rappel envoyé, acceptation sans session 200, profil d'agent `active` dans l'agence. Le retour d'un fraudeur par une adresse invitée d'avance reste déduit. Le constat tient. Classement : V2, la piste laisse trois voies ouvertes (révoquer, suspendre, montrer), et deux d'entre elles ferment une entrée dans l'agence acceptée aujourd'hui.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V2 : ce que deviennent les invitations émises par un compte bloqué ».

### Le lien de partage d'un document créé par un compte bloqué reste ouvert
- Réf : P263.05
- Statut : validé — tant que son créateur est bloqué, un lien de partage rend 410 s'il a été créé par un particulier ; un lien créé par un membre du personnel de l'agence du document reste ouvert, et l'agence peut le révoquer ; test : compte bloqué, rétabli, lien d'un collègue inchangé
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Model/DocumentShareLinkService.php:35-67`, `takussan-api/app/Services/Auth/AccountTokenRevoker.php:32-75`
- Constat :
  - `validate` lit la révocation, l'échéance, le nombre de téléchargements et le document, jamais `created_by_id` (lu).
  - Mesuré : un propriétaire partage une pièce de son bien, il est bloqué, puis `GET /api/share/{token}` sans session → 200, avec le nom de la pièce.
  - Les agendas, eux, tombent à toute révocation de jetons, parce qu'un jeton volé a pu les créer (lu, `AccountTokenRevoker`, TCK-617). Un lien de partage créé avec un jeton volé survit de même au changement de mot de passe (lu : la classe ne coupe que jetons et agendas).
  - P260.03 traite le compte effacé, P260.04 le porteur supprimé ; ni l'un ni l'autre ne couvre le blocage.
  - Établi comment : lecture, puis test temporaire pour le blocage seul.
- Piste : décider si le blocage coupe les liens du compte. Un lien d'agence peut servir un tiers légitime : le couper pour un propriétaire de sa pièce, et laisser l'agence reprendre les siens, est un choix à faire avec P260.03. Test : compte bloqué → 410 ; lien d'un collègue sur le même document → inchangé.
- Mesure (2026-12-23, 04e095102, mesureur) : relu `DocumentShareLinkService::validate` (ne lit jamais `created_by_id`) et `AccountTokenRevoker` (jetons et agendas seuls) ; test temporaire (retiré, base de test, charge 4 à 5 sur 8 cœurs), compte bloqué par `POST /api/admin/users/{id}/block` et témoin actif, propriétaire qui a partagé une pièce de son bien → bloqué comme actif : `GET /api/share/{token}` sans session 200 avec le nom de la pièce, `revoked_at` nul. La survie au changement de mot de passe est lue, non jouée. Le constat tient. Classement : V2, couper ces liens ferme un accès public qu'un tiers légitime peut employer, et aucun texte ne le tranche ; V3 aussi, comme P260.03, pour l'exposition de la pièce.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V2 : le blocage coupe-t-il les liens de partage du compte, à trancher avec P260.03 ».

### L'effacement d'un compte laisse son numéro dans les relais du pont et les liens d'action, jusqu'à 90 jours
- Réf : P263.06
- Statut : fait · TCK-3183
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Account/AccountDeletionService.php:465-483`, `takussan-api/app/Console/Commands/EffacerLesNumerosDuPont.php:25-45`
- Constat :
  - `anonymize()` vide le numéro des tentatives d'envoi (`notification_delivery_attempts.to`, TCK-691 et TCK-1013). Il ne lit ni `message_relays` ni `action_links` (mesuré : `grep` de `MessageRelay` et `message_relays` sous `app/Services/Account` et `app/Services/Privacy` → rien).
  - Mesuré, relais et lien au nom du compte, puis `anonymize()` : `users.phone` est nul, `message_relays.phone` et `action_links.phone` portent toujours le numéro, avec le `user_id`.
  - La tâche de nuit les efface 90 jours après le dernier envoi, ou après l'expiration du lien (lu). ADR-0132 fixe ce délai pour la rétention ordinaire, sans parler de l'effacement.
  - Établi comment : lecture, puis test temporaire.
- Piste : vider ces deux colonnes dans `anonymize()`, par `user_id`, sans toucher `updated_at` des relais (voir P253.02). Test : après effacement, aucune ligne des deux tables ne porte le numéro ; le relais d'un autre compte garde le sien.
- Mesure (2026-12-23, 04e095102, mesureur) : relu `anonymize()` (aucune lecture de `message_relays` ni d'`action_links`) et `EffacerLesNumerosDuPont` ; test temporaire (retiré, base de test, charge 4 à 5 sur 8 cœurs), relais et lien au nom du bailleur, puis `anonymize()` → `users.phone` nul, le numéro et le `user_id` restent dans les deux tables, et le lien n'est pas révoqué ; `pont:effacer-numeros` les garde à J+89 et les a vidés à J+98. Pour un lien, le délai court depuis son expiration : le numéro peut donc rester 97 jours après l'émission, et non 90. Le constat tient. Classement : V3, effacer à l'effacement du compte change la conservation d'une donnée personnelle, qu'ADR-0132 fixe à 90 jours sans exception.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V3 : le numéro d'un compte effacé, gardé par les relais et les liens d'action ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : rejoué avant correctif par `AccountDeletionExecuteTest` : après `executeDeletion`, quatre lignes des deux tables portent encore le numéro, et un SMS retenu pour la nuit peut encore partir → 2 rouges ; `anonymize()` vide les deux colonnes sans toucher `updated_at`, révoque les liens vivants, et un relais sans numéro ne part plus → 2 verts, avec toute la classe et `RelaisParSmsTest` ; ablations : quatre, un rouge chacune.

### Petites améliorations : trace du résumé et lien d'export
- Réf : P263.07
- Statut : validé — le téléchargement d'un export de rapport exige que son demandeur soit encore super-admin et actif, 404 sinon ; la trace du résumé est réglée par TCK-3169 ; test : demandeur en poste, retiré, bloqué
- Gravité : 🟢 amélioration
- Où : `takussan-api/app/Services/Owners/ResumeDuLundi.php:74-88,255-263`, `takussan-api/app/Http/Controllers/Api/ReportExportDownloadController.php`
- Constat :
  - **Trace fausse** : pour un bailleur bloqué abonné par e-mail, `owner_weekly_digests` porte `channel = mail` et une date d'envoi (mesuré), alors que l'écouteur coupe l'avis (lu).
  - **Export de rapport** : le lien signé d'un export de la plateforme sert encore le fichier quand le demandeur est bloqué (mesuré : 200), jusqu'à 7 jours. Le contrôleur vérifie que le demandeur existe, pas qu'il est actif ni encore opérateur (lu). Le fichier porte des agrégats, et un opérateur doit être retiré avant de pouvoir être bloqué (lu).
  - Établi comment : lecture et test temporaire.
- Piste : ne pas réserver la semaine d'un compte non joignable (se règle avec P263.03) ; exiger au téléchargement que le demandeur soit encore super-admin et actif. Test : demandeur retiré ou bloqué → 404.
- Mesure (2026-12-23, 04e095102, mesureur) : relu `ResumeDuLundi::envoyer`, `parEmail` et `ReportExportDownloadController` ; test temporaire (retiré, base de test, charge 4 à 5 sur 8 cœurs). Trace : bailleur bloqué abonné par e-mail → aucun courriel, mais `owner_weekly_digests` porte `channel = mail` et une date d'envoi. Export : lien signé ouvert sans session → 200 pour un super-admin en poste, 200 une fois son profil de plateforme retiré, 200 une fois retiré puis bloqué ; échéance à 7 jours. Les deux points tiennent. Classement : V2, exiger un demandeur encore super-admin et actif resserre l'autorisation d'un lien qui sert aujourd'hui ; la trace seule relève de A1 et se règle avec le résumé du lundi de P263.03.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V2 : qui ouvre encore le lien d'un export de rapport après son retrait ou son blocage ».

## Angle 264 — Routes `GET` qui écrivent

*Exploré le 2026-12-23 sur `pre-dev` f22eaf0aa, par l'explorateur, sans sous-agent. Méthode : les 434 routes `GET` de `route:list`, puis un graphe d'appels bâti par script (hors dépôt) depuis chaque action jusqu'aux écritures, sur 9 niveaux ; chaque écriture retenue a été relue à la main. Mesures : un test temporaire (retiré), base de test, Wave simulé, charge 2,0 à 3,0 sur 8 cœurs. Limites : le graphe ne suit ni les événements, ni les observateurs, ni un appel dont le type n'est pas déductible ; aucun écran n'a été joué au navigateur. La création du dossier KYC par une lecture est déjà en P254.01. Écartés parce que la règle est écrite ou que l'effet est sans conséquence : `opened_at` du lien d'action (lu par le navigateur seul, jamais au rendu serveur), le journal de recherche et les vues de fiche (en `POST`), l'ouverture d'un fil depuis une fiche (n'écrit rien), le désabonnement du résumé (en `POST` depuis TCK-1243), les lignes de réglage recréées par `insertOrIgnore`, l'évaluation IA perdue marquée en échec.*

### Une session d'impersonation « en lecture seule » solde une échéance de loyer : la vérification d'un paiement est un `GET`
- Réf : P264.01
- Statut : fait · TCK-3180
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/routes/api/payments.php:23`, `takussan-api/app/Http/Controllers/Api/PaymentGatewayController.php:54-80`, `takussan-api/app/Services/Payments/PaymentGatewayService.php:489-533`, `takussan-api/app/Http/Middleware/EnforceImpersonationReadOnly.php:46-68`, `takussan-api/tests/Feature/Admin/Platform/ImpersonationReadSweepTest.php`
- Constat :
  - ADR-0055 § 3 : « Aucune écriture permise ». La garde refuse les méthodes d'écriture et les chemins de `REFUSED_READS` ; `{paymentType}/{paymentId}/verify` n'y est pas (lu).
  - Cette route interroge le fournisseur, puis applique le statut reçu à la ligne, sous verrou (lu).
  - mesuré, locataire avec un checkout Wave ouvert, puis réglé chez Wave, session ouverte sur lui : `POST …/initiate` → 403, `GET …/verify` → 200, échéance `late` → `paid`, `paid_at` posé. La même requête insère deux avis (`app_notifications`), deux messages de fil et une activité au nom de la cible, `impersonator_id` renseigné.
  - Le règlement est vrai : c'est la lecture seule qui est fausse, pas le montant. Le webhook aurait soldé la même échéance.
  - Le balayage de P254.01 ne pouvait pas le voir : `paymentType` et `paymentId` sont déclarés « non remplis » (lu). Le lien de paiement public, lui, vérifie en `POST` (lu).
  - Établi comment : lu, puis mesuré.
- Piste : passer la vérification en `POST` (l'écran de retour de paiement l'appelle par `useVerifyPayment`), ou la refuser sous impersonation. Garde : le balayage remplit ces deux paramètres et rougit sur toute écriture hors `personal_access_tokens`, comme le demande P254.01.
- Mesure (2026-12-23, 8ed7cc35a, mesureur) : relu la route (`GET`), `REFUSED_READS` (sans `verify`) et `verifyTransaction`, qui écrit le statut reçu sous verrou ; test temporaire (retiré, base de test, charge 2,4 sur 8 cœurs), checkout Wave ouvert puis réglé, session ouverte sur le locataire : `initiate` → 403, `GET …/verify` → 200, échéance `late` → `paid` avec `paid_at` ; écrits par ce `GET` : l'échéance, une activité, deux avis, une tentative d'envoi, deux messages et deux conversations ; l'activité porte la cible en auteur et l'opérateur en `impersonator_id` → le constat tient. Classement : V1, la piste laisse deux voies, dont l'une change le verbe du chemin qui solde un paiement ; le seul refus sous impersonation relèverait de A1 (ADR-0055 § 3, « aucune écriture permise »).
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V1 : la route qui solde une échéance passe en `POST`, ou se ferme sous impersonation ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : balayage garni d'une échéance au checkout Wave réglé : avant correctif, `GET …/verify` écrit dans six tables (`lease_payments`, `activity_log`, `app_notifications`, `notification_delivery_attempts`, `messages`, `conversations`) → route en `POST`, `GET` et `HEAD` en 405 sans appel sortant, écran de retour en `POST` (constaté `GET` avant), `paymentType` et `paymentId` remplis par le balayage ; retour en `GET` → le balayage rougit de nouveau. 122 tests backend sur 15 classes et 22 tests front verts. En `POST`, un membre d'une agence suspendue reçoit 423, comme pour `initiate`.

### Sous impersonation, un export refusé se retélécharge quand même depuis « Mes derniers exports »
- Réf : P264.02
- Statut : fait · TCK-3170
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Http/Middleware/EnforceImpersonationReadOnly.php:46-68`, `takussan-api/app/Http/Controllers/Api/Me/MeExportsController.php:102-150`
- Constat :
  - ADR-0055 § 3 refuse « les téléchargements d'export ». `REFUSED_READS` nomme `api/export/*`, `api/me/data-exports*` et `api/data-exports/*`, pas `api/me/exports/*`, arrivée ensuite avec TCK-2866 (lu).
  - mesuré, admin d'agence qui a exporté ses clients, puis session ouverte sur lui : `GET /api/export/customers` → 403 ; `GET /api/me/exports` → 200 ; `GET /api/me/exports/{id}/download` → 200, et le fichier porte le prénom et le téléphone du client.
  - Le fichier reste chez l'opérateur après les 15 minutes de la session. La trace existe : `data_export_redownloaded`, avec `impersonator_id` (mesuré).
  - Le balayage d'impersonation ne lit pas cette route : son paramètre `id` est déclaré « non rempli » (lu).
  - Établi comment : lu, puis mesuré.
- Piste : ajouter `api/me/exports/*` à `REFUSED_READS` (la liste `api/me/exports` peut rester lisible). Test : 403 `impersonation.read_only` sous session, 200 pour l'auteur.
- Mesure (2026-12-23, 8ed7cc35a, mesureur) : relu `REFUSED_READS` (`api/export/*`, `api/me/data-exports*`, `api/data-exports/*`, rien pour `api/me/exports/*`) et `MeExportsController::download` ; test temporaire (retiré, base de test, charge 2,4 sur 8 cœurs), admin d'agence qui a exporté ses clients, puis session ouverte sur lui : `GET /api/export/customers` → 403, `GET /api/me/exports` → 200, `GET /api/me/exports/{id}/download` → 200 avec le prénom et le téléphone du client ; `data_export_redownloaded` journalisé avec `impersonator_id` → le constat tient. Classement : A1, ADR-0055 § 3 refuse déjà « les téléchargements d'export » sous impersonation ; correctif : ajouter `api/me/exports/*` à `REFUSED_READS`, la liste `api/me/exports` et l'auteur sous son propre jeton restant servis.
- Mesure (2026-12-23, d4a344fe2, implementeur) : test neuf dans `ImpersonationReadOnlyTest`, admin d'agence qui a exporté ses clients puis session ouverte sur lui : avant correctif, `GET /api/me/exports/{id}/download` → 200 au lieu de 403 → `api/me/exports/*` ajouté à `REFUSED_READS` : 403 `impersonation.read_only`, aucun `data_export_redownloaded` journalisé, la liste `GET /api/me/exports` rend toujours 200, l'auteur sous son propre jeton reçoit le fichier (200) ; ablation : la ligne retirée, le même test rougit (200 au lieu de 403).

### Ouvrir la page d'un document protégé compte comme un mot de passe faux : à la cinquième ouverture, le bon mot de passe est refusé
- Réf : P264.03
- Statut : fait · TCK-3182
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Model/DocumentShareLinkService.php:50-67`, `takussan-web/src/components/share/ShareReception.tsx:32-38,72-84`, `takussan-web/src/lib/queries/share-reception.ts`
- Constat :
  - La page lit d'abord le lien sans mot de passe, et c'est le 401 qui lui fait afficher le formulaire (lu). L'API compte cet appel comme un essai, avant de juger, et ne le rend jamais (lu).
  - ADR-0051 § 7 : « Les mots de passe **faux** sont comptés par lien », 5 par 15 minutes. Une ouverture n'envoie aucun mot de passe.
  - mesuré, cinq ouvertures depuis cinq adresses, puis le bon mot de passe depuis une sixième : 401 ×5, puis **429** `share_link.too_many_attempts`.
  - mesuré, un seul destinataire qui rouvre la page et tape le bon mot de passe à chaque fois : 200 quatre fois, 429 à la cinquième. Seize minutes après la première série, le bon mot de passe passe de nouveau.
  - Le compteur est celui du lien : plusieurs destinataires d'un même lien se bloquent entre eux.
  - L'écran ne connaît pas le 429 : il affiche « Le document n'a pas pu être chargé. Réessayez dans un instant. » (lu, `etatDeLErreur` rend `null`, puis l'état `error`). « Réessayer » relance une lecture sans mot de passe, donc un essai de plus (lu).
  - Établi comment : lu, puis mesuré côté API ; l'écran est lu seulement.
- Piste : sans mot de passe envoyé, rendre 401 sans compter d'essai (et garder le 429 si le lien est déjà verrouillé, ou non : à trancher) ; dire à l'écran que les essais sont épuisés et quand revenir. Tests : dix ouvertures puis le bon mot de passe → 200 ; cinq mots de passe faux → 429, inchangé.
- Mesure (2026-12-23, 8ed7cc35a, mesureur) : relu `DocumentShareLinkService::validate` (l'essai est compté avant le test du mot de passe, et n'est rendu que si le mot de passe est bon) et `ShareReception` ; test temporaire (retiré, base de test, charge 2,4 sur 8 cœurs) : cinq ouvertures sans mot de passe depuis cinq adresses → 401 ×5, puis le bon mot de passe depuis une sixième → 429 `share_link.too_many_attempts`, et 200 seize minutes après ; un seul destinataire qui rouvre puis tape le bon mot de passe → 200 quatre fois, 429 à la cinquième ; écran rendu en test temporaire sur 401 puis 429 → « Le document n'a pas pu être chargé. Réessayez dans un instant. », et « Réessayer » relance un `GET` sans mot de passe → le constat tient, écran compris. Classement : V2, le correctif réécrit le verrou d'un accès par mot de passe, la piste laisse à trancher la réponse d'un lien déjà verrouillé et demande un texte neuf (V7) ; ne plus compter une ouverture sans mot de passe relèverait de A1 seul (ADR-0051 § 7, « les mots de passe faux »).
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V2 : ce que compte le verrou du mot de passe d'un lien, et ce que rend une ouverture d'un lien verrouillé ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : avant correctif, dix ouvertures sans mot de passe → 429 à la sixième, et un 429 sans délai ; l'écran ne connaît pas ce cas (tests rouges) → une ouverture lit le verrou sans compter : dix ouvertures puis le bon mot de passe → 200 ; cinq mots de passe faux → 429 à toute ouverture, avec `retry_after` ; l'écran « Trop d’essais » dit l'heure et ne relance rien ; ablation rouge. 50 tests backend sur 6 classes et 15 tests de l'écran verts.

### Un robot qui ouvre les liens d'un courriel vérifie l'adresse à la place de son titulaire
- Réf : P264.04
- Statut : fait · TCK-3184
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/routes/api/auth.php:49`, `takussan-api/app/Http/Controllers/Api/Auth/EmailVerificationController.php:14-27`, `takussan-web/src/app/(auth)/auth/verify-email/[id]/[hash]/page.tsx:20-40`, `takussan-api/app/Services/Model/CustomerService.php:109-134`
- Constat :
  - La page du lien appelle l'API pendant son rendu serveur : une simple requête vers la page, sans JavaScript ni clic, vérifie l'adresse (lu).
  - mesuré, côté API : une requête `HEAD` sans session, sous un agent de robot, sur le lien signé → 200 et `email_verified_at` posé.
  - Une adresse vérifiée ouvre un droit : la candidature du compte se rattache à la fiche client que l'agence a déjà pour cette adresse (lu). mesuré : pour un compte à l'adresse d'un client connu, `ficheARattacher` ne rend rien avant cette requête, et rend la fiche du client après.
  - Scénario : une personne s'inscrit avec l'adresse d'autrui, et la passerelle de messagerie de celui-ci ouvre le lien pour l'inspecter. Que les passerelles des destinataires réels le fassent est à vérifier.
  - Le dépôt a déjà réglé ce cas deux fois : le désabonnement du résumé est passé en `POST` (TCK-1243), et le lien d'action n'est jamais lu au rendu serveur, « l'aperçu d'un lien par WhatsApp ne doit pas l'« ouvrir » » (lu, `fil/a/[token]/page.tsx`).
  - Établi comment : lu, puis mesuré côté API ; la page n'a pas été servie.
- Piste : la page n'écrit rien à son rendu ; la vérification part d'un `POST`, sur un bouton « Confirmer mon adresse ». Un envoi automatique au montage écarterait les robots sans JavaScript seulement. Test : rendre la page ne fait aucun appel d'écriture ; `GET` et `HEAD` sur l'API ne vérifient plus.
- Mesure (2026-12-23, 8ed7cc35a, mesureur) : relu la route, `EmailVerificationController::verify`, la page et `CustomerService::ficheARattacher` ; test temporaire (retiré, base de test, charge 2,4 sur 8 cœurs) : `HEAD` sans session sur le lien signé → 200 et `email_verified_at` posé ; `ficheARattacher`, pour une fiche client de même adresse, rend rien avant et cette fiche après ; page du lien appelée en test temporaire, comme à son rendu serveur → un `GET` vers `/api/auth/verify-email/…`, sans aucun geste → le constat tient. Non mesuré : qu'une passerelle de messagerie réelle ouvre ces liens. Classement : V2, le correctif change la preuve d'adresse d'un compte et le sort des liens déjà envoyés, et ajoute un bouton et son texte (V7).
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V2 : un clic de confirmation avant de vérifier l'adresse ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : avant correctif, `GET` sur le lien signé → 200 et adresse vérifiée (test rouge) → la route n'accepte que `POST` : `GET` et `HEAD` → 405, sans effet, et le même lien confirmé vérifie ; la page rend le bouton « Confirmer mon adresse » sans aucun appel, avec ou sans session ; appel remis au rendu → le test rougit. 42 tests backend sur 5 classes et 96 tests front sur 6 fichiers verts. Non joué au navigateur.

### Vérifier un paiement connecté appelle le fournisseur sans aucune limite de débit, alors que le lien public est borné à 6 par minute
- Réf : P264.05
- Statut : fait · TCK-3180
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/routes/api/payments.php:23`, `takussan-api/app/Providers/AppServiceProvider.php:603-609`, `takussan-api/app/Services/Payments/PaymentGatewayService.php:504-517`
- Constat :
  - Le limiteur `pay-link-verify` porte son motif : la vérification « déclenche un appel sortant chez le fournisseur avec la clé de l'agence » (lu). La route connectée fait le même appel et n'a que `auth:sanctum` (mesuré : `route:list`).
  - mesuré : 40 `GET /api/lease-payments/{id}/verify` de suite par le locataire → 40 réponses 200 et 40 appels chez Wave. Un `HEAD` en fait un de plus.
  - Un locataire connecté peut donc épuiser le quota de l'agence chez son fournisseur. Le quota réel des fournisseurs est à vérifier.
  - L'écran de retour réinterroge à intervalle fixe pendant 2 minutes au plus (lu, `PaymentReturnClient.tsx`) : la borne doit lui laisser la place.
  - Établi comment : lu, puis mesuré.
- Piste : un limiteur par compte et par paiement, réglé au-dessus du rythme de l'écran de retour. Se livre avec P264.01, sur la même route. Test : au-delà de la borne, 429 et aucun appel sortant.
- Mesure (2026-12-23, 8ed7cc35a, mesureur) : relu la route et le limiteur `pay-link-verify` (6 par minute, par adresse et par jeton) ; test temporaire (retiré, base de test, charge 2,4 sur 8 cœurs) : 40 `GET /api/lease-payments/{id}/verify` de suite par le locataire → 40 réponses 200 et 40 appels chez Wave, un `HEAD` en fait un 41e ; middlewares de la route : `api` et `auth:sanctum` seuls ; l'écran de retour interroge toutes les 15 s pendant 2 min (lu), soit 4 par minute, plus « Vérifier à nouveau » → le constat tient. Non mesuré : le quota réel des fournisseurs. Classement : V7, aucune valeur de borne n'est écrite pour la route connectée, un locataire de bonne foi la verrait en 429, et la piste la lie à P264.01, à valider.
- Mesure (2026-12-23, d4a344fe2, delegue) : relu la route, `verifyTransaction`, les limiteurs `pay-link-*`, `PaymentReturnClient.tsx`, `issue-du-retour.ts`, `query-client.ts`, TCK-606 et P264.01 ; cherché une borne écrite pour la route connectée dans les specs, les ADR et les décisions voisines → aucun changement de ces fichiers d'API depuis la mesure, et aucune borne écrite : `docs/features.md` et TCK-606 ne fixent que celles du lien public (6 par minute, par IP et par jeton). Côté écran (lu, non joué), un 429 n'est pas une issue définitive : la page reste sur « en cours », ne relance pas aussitôt et réinterroge 15 s plus tard. V1 découvert : la même requête solde l'échéance, donc une borne trop basse retarde un règlement quand le webhook n'est pas arrivé, et P264.01, sur la même route, est au porteur pour V1. Recommandation : un limiteur nommé `payment-verify` à deux seaux, 12 par minute par compte et par paiement (trois fois le rythme de l'écran, soit deux onglets et quelques « Vérifier à nouveau ») et 30 par minute par compte (sans lui, un compte qui a plusieurs paiements contourne le premier), sans texte neuf à l'écran, à trancher et livrer avec P264.01 ; la borne tient que la route reste en `GET` ou passe en `POST` ; manque pour trancher : la décision du porteur sur P264.01, son accord sur ces deux valeurs, et le quota réel des fournisseurs, non mesuré.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — V7 : la borne de débit d'une vérification de paiement connectée ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : avant correctif, aucun limiteur sur la route (test rouge) → limiteur `payment-verify` : la 13e vérification d'un même paiement et la 31e d'un même compte dans la minute rendent 429 sans appel chez Wave, un autre paiement et un collègue passent ; chaque borne retirée, son test rougit. Quota réel des fournisseurs non mesuré.

### Petites améliorations : `HEAD`, compteurs sans lecteur, déconnexion par une adresse
- Réf : P264.06
- Statut : fait · TCK-3186
- Gravité : 🟢 amélioration
- Où : `takussan-api/app/Http/Controllers/Api/DocumentShareLinkController.php:94-112`, `takussan-api/app/Http/Controllers/Api/ExportController.php:39-79`, `takussan-api/app/Services/Payments/LeasePaymentLinkService.php:119-126`, `takussan-api/app/Services/Model/DocumentShareLinkService.php:75-85`, `takussan-web/src/app/api/auth/session-expired/route.ts`
- Constat :
  - **`HEAD` écrit comme `GET`** : mesuré, lien de partage limité à un téléchargement, `HEAD …/download` → 200, puis `GET` → 410 : la place est prise sans que personne ait reçu le fichier. mesuré : `HEAD /api/export/customers` → 200, et un fichier d'export de plus est gardé. L'adresse de l'API n'est pas celle qu'on partage : le cas demande un client qui sonde avant de télécharger (lu).
  - **Compteurs que rien ne lit** : `lease_payment_links.access_count` et `last_accessed_at` sont écrits à chaque ouverture du lien de paiement, et aucun écran ni aucune ressource ne les rend (mesuré : `grep` sous `takussan-api/app` et `takussan-web/src`).
  - **Date trompeuse** : `document_share_links.last_accessed_at` est décrite « Dernière consultation » dans `docs/models-spec.md`, mais n'est écrite qu'au téléchargement (lu). Rien ne la lit non plus.
  - **Déconnexion par une adresse** : `GET /api/auth/session-expired` efface le cookie de session sans vérifier que la session est expirée (lu). Un lien posé sur un autre site déconnecterait la personne : à vérifier au navigateur.
  - Établi comment : lecture et test temporaire.
- Piste : ne pas compter sur `HEAD` (`$request->isMethod('HEAD')`) ; montrer « Ouvert le … » à l'agence sur le lien de paiement, ou retirer les deux colonnes ; corriger la spec ; relire la session avant d'effacer le cookie. Tests : `HEAD` puis `GET` sur un lien à une place → 200.
- Mesure (2026-12-23, 8ed7cc35a, mesureur) : test temporaire (retiré, base de test, charge 2,4 sur 8 cœurs) : lien à une place, `HEAD …/download` → 200 puis `GET` → 410 `share_link.download_limit` ; `HEAD /api/export/customers` → 200 et un fichier d'export gardé de plus ; `last_accessed_at` d'un lien de partage reste nul après une lecture ; `grep` sous `takussan-api/app` et `takussan-web/src` : `access_count` et `last_accessed_at` de `lease_payment_links` sont écrits par `LeasePaymentLinkService::touch`, sans lecteur ; gestionnaire `session-expired` appelé en test temporaire avec un jeton présent et un en-tête `cross-site` → 307 vers la connexion, `auth_token` et `active_profile_id` effacés, aucun appel à l'API → les quatre points tiennent. Non mesuré : le lien posé sur un autre site, au navigateur (angle 277). Classement : V7, la piste laisse le choix entre montrer ces compteurs et retirer les colonnes (V4), et relire la session avant d'effacer le cookie touche la session (V2) ; `HEAD` et la spec (A6) seraient autonomes, mais l'entrée ne se scinde pas ici.
- Mesure (2026-12-23, d4a344fe2, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; les points 1 et 2 seulement, que le mesureur dit autonomes si l'entrée se scinde ; les compteurs et la déconnexion restent au porteur ; statut précédent : « retenu · à valider — V7 : montrer ou retirer les compteurs du lien de paiement ; V2 pour la déconnexion par une adresse ».
- Mesure (2026-12-23, 0f0b51fef, implementeur) : test temporaire (retiré, base de test, charge 1,75 sur 8 cœurs) : lien à une place, lecture → 200 et `last_accessed_at` nul, `HEAD …/download` → 200, compteur à 1 et `last_accessed_at` posé, puis `GET` → 410 `share_link.download_limit` ; `HEAD /api/export/customers` → 200, un fichier gardé et une ligne `data_exported` au journal ; `docs/models-spec.md:2690` dit toujours « Dernière consultation » → les points (1) et (2) tiennent. Non implémenté : le point (2) s'écrit dans `docs/models-spec.md`, chemin fermé à l'implémenteur, et `check-pistes` compare le reste d'une entrée `fait` à celui de la précision, mot pour mot, si bien que la ligne de spec ne peut pas passer en reste (même cas que P207.01). Classement : chemin fermé, différent du critère V7 accordé. Pour débloquer : corriger la ligne 2690 en session, puis revalider le point (1) seul, avec le même reste ; dire aussi si un `HEAD` sur un export écrit encore `data_exported` au journal, la précision ne parle que du fichier.
- Mesure (2026-12-23, 550d100e1, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), sur la recommandation de la session ; statut précédent : « retenu · à valider — chemin fermé : `docs/models-spec.md`, que le point (2) de la validation demande de corriger ; le point (1), `HEAD`, est livrable dès que le point (2) sort de la précision ou est écrit en session ».
- Mesure (2026-12-23, 0bee5ff06, implementeur) : avant correctif : `HEAD` prend la place d'un lien à un téléchargement, un export sondé garde un fichier de plus, l'échéancier ne dit rien du lien, `session-expired` efface les cookies d'une session valide (tests rouges) → (1) `HEAD` n'écrit rien sur le partage, l'export et le retéléchargement d'un export, mêmes 403, 404 et 410 ; (3) l'agence lit « Ouvert le … » sous « Copier le lien de paiement », pas le locataire ; (4) les cookies ne tombent que sur un 401, ni en panne ni sur une session valide ; (2) était déjà écrit par la session. 102 tests backend sur 10 classes et 114 tests front sur 4 fichiers verts ; ablation de la condition de lecture rouge. Lien posé sur un autre site non joué au navigateur.

---

## Angle 265 — Publication pour l'annonceur et mandat du radar

*Exploré le 2026-12-23 sur `pre-dev` 0f0b51fef, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : ADR-0079 en entier, ADR-0077 § 8 et § 9, `RadarPublisher`, `RadarMandate`, `RadarMandateTakeBack`, `AdvertiserProvisioner`, `RadarPhotoReserve`, `AdvertiserRevocation`, `AdvertiserAccountRelease`, la confirmation de `RadarClaims`, les trois jobs `PrepareRadarListingPhotos`, `PublishClaimedRadarListings` et `TransmitTakenBackConversations`, `PropertyObserver` (création et mise à jour), et les tables de codes des deux écrans. Mesures : un test temporaire (retiré), base de test, charge 2,6 à 3,1 sur 8 cœurs. Limites : aucun écran joué au navigateur, aucune course jouée à deux processus. Le drapeau `radar_mandate` est éteint tant qu'on ne l'allume pas (ADR-0079) : les entrées qui ne touchent que le mandat sont à régler avant de l'allumer, et chacune le dit.*

*Sans défaut relevé (lu) : deux publications simultanées d'une même annonce se sérialisent sur son verrou, et la seconde est refusée par son étape ; un compte et son espace naissent dans la transaction de la publication, donc ensemble ou pas du tout. mesuré : une photo absente du disque → 422, rien d'écrit. L'indexation d'un bien dont la transaction se défait n'est pas reprise ici : elle dépend de `SCOUT_AFTER_COMMIT` (angles 123 et 156).*

### La page de réclamation affirme que le numéro de l'annonceur n'apparaît pas sur l'annonce, alors qu'il est servi à tout visiteur
- Réf : P265.01
- Statut : validé — les deux phrases (`phoneHint` et `avantageNumero`) disent ce que fait le code : le numéro ne s'écrit pas dans le texte de l'annonce, les visiteurs l'obtiennent par le bouton de contact ; en `fr` et `en`, et le texte français en `wo` ; la publication ne change pas ; test : aucun des deux libellés ne nie l'affichage du numéro
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/messages/fr.json:26048,26313` (et `en.json`, `wo.json`), `takussan-web/src/components/radar-claim/ClaimListingCard.tsx:174`, `takussan-web/src/components/radar-claim/RadarClaimReception.tsx:792`, `takussan-api/app/Services/Radar/RadarPublisher.php` (`createProperty()`), `takussan-api/routes/api/public.php:144`
- Constat :
  - Sous la description à corriger, la page dit : « Votre numéro n'apparaît pas sur l'annonce : les visiteurs vous joignent par Takussan » (lu). La même promesse figure parmi les avantages de la page (lu, `avantageNumero`, `RadarClaimReception.tsx:792`).
  - La publication écrit pourtant ce numéro en contact sur place du bien (lu).
  - mesuré, bien publié sous mandat puis repris par l'annonceur : `GET /api/public/properties/{slug}/contact`, sans session, rend `+221771234567` dans les deux cas, déclaré WhatsApp.
  - Le message d'accord dit l'inverse de la page : « vous acceptez que les visiteurs vous contactent directement à ce numéro » (lu, `accord.v3.fr.md`, point 4). Le second message sous mandat aussi (lu, ADR-0079 § 5).
  - L'annonceur confirme donc sur une affirmation fausse, à propos d'une donnée personnelle. Hors mandat, ce parcours ne dépend pas du drapeau `radar_mandate`.
  - Établi comment : lu, puis mesuré.
- Piste : dire ce que fait le code : le numéro ne s'écrit pas dans le texte, parce que les visiteurs l'obtiennent par le bouton de contact de l'annonce. Corriger les deux phrases en `fr` et `en` ; `wo` porte le texte français. Test : le libellé ne nie plus l'affichage du numéro tant que la publication pose un contact sur place.
- Mesure (2026-12-23, 550d100e1, mesureur) : relu `phoneHint` et `avantageNumero` en `fr`, `en` et `wo`, leurs deux affichages (`ClaimListingCard.tsx:174`, `RadarClaimReception.tsx:792`, ce dernier masqué lors d'une reprise de mandat) et `accord.v3.fr.md` point 4 (« les visiteurs vous contactent directement à ce numéro ») ; test temporaire (retiré, base de test, charge 5 à 7 sur 8 cœurs) : `GET /api/public/properties/{slug}/contact` sans session → 200 et `+221771234567`, WhatsApp, sous mandat (`on_site`) comme après la reprise (`primary`) → le constat tient. Classement : V7, le texte de remplacement est neuf et porte sur l'exposition d'un numéro personnel (V3) ; aucune spec ne l'écrit, et masquer le numéro serait l'autre option.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 51 de la liste ; statut précédent : « retenu · à valider — V7 : deux phrases à réécrire pour l'annonceur, sur l'exposition de son numéro (V3) ».

### Après un STOP, l'espace des mandats peut remettre en ligne le bien de l'annonceur, avec son numéro
- Réf : P265.02
- Statut : validé — un bien sous mandat dont l'annonceur a dit STOP (`do_not_contact`) ne redevient jamais public, par aucune voie (`publish`, `PUT …/status`, `PUT …/visibility`, `PATCH`) : refus 422 `property.advertiser_opted_out`, jugé au point commun des sauvegardes ; message, en `fr` : « Cet annonceur a demandé le retrait de ses annonces. », en `en` : « This advertiser asked for their listings to be taken down. », et le texte français en `wo` ; un bien que l'annonceur tient dans son propre compte n'est pas touché ; tests : révocation puis chaque voie → refus et bien hors ligne ; spec : ADR-0079, amendée par la session
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Radar/AdvertiserRevocation.php` (`retireProperties()`), `takussan-api/app/Http/Controllers/Api/PropertyController.php:415-445`, `takussan-api/app/Services/Property/GestesDuBien.php:56-59`
- Constat :
  - ADR-0077 § 8 : un STOP est définitif et retire les biens du public. ADR-0079 § 7 l'étend aux biens sous mandat.
  - Le retrait archive le bien, rien de plus. Aucune règle de publication ne lit ensuite `do_not_contact_at` ni l'origine du bien (mesuré : `grep` dans `PropertyController`, `PropertyPolicy` et `app/Services/Property`, aucun résultat).
  - mesuré : bien sous mandat, révocation → hors ligne. Puis l'administrateur de l'espace des mandats fait `POST /api/properties/{id}/publish` → 200, et le bien est de nouveau public. `GET …/contact` rend le numéro de l'annonceur. `radar:purge`, lancée ensuite, ne le retire pas.
  - mesuré : la fiche du bien dans la console de l'espace ne dit rien du STOP (`metadata` absent, aucune mention du refus). La personne qui republie ne peut pas le savoir.
  - Portée : espace des mandats, donc drapeau `radar_mandate`. Dans un compte que l'annonceur tient, republier est son propre geste.
  - Établi comment : lu, puis mesuré.
- Piste : au point commun des sauvegardes (`PropertyObserver`), refuser qu'un bien `radar_mandate` redevienne public quand son annonceur est `do_not_contact`, avec un code que l'écran nomme. Test : révocation, puis `publish`, `PUT …/status` et `PATCH` → refus, bien hors ligne.
- Mesure (2026-12-23, 550d100e1, mesureur) : test temporaire (retiré, base de test, charge 5 à 7 sur 8 cœurs), gérant de l'espace des mandats avec un numéro vérifié : révocation → `archived`, `private`, fiche 404 ; puis `POST …/publish` → 200, fiche 200, `GET …/contact` rend `+221771234567` à côté du numéro du gérant ; `radar:purge` ensuite → toujours en ligne ; sur l'autre bien, `PATCH` (`available`, `public`) → 200 et fiche 200 ; la fiche de la console ne porte ni `metadata` ni mention du refus → le constat tient. Précision : si le gérant n'a pas de numéro vérifié, `publish` et `PUT …/visibility` répondent 422 `property.publish_contact_incomplete`, garde sans rapport avec le STOP. Classement : V3, le « définitif » du STOP est écrit (ADR-0077 § 8, `docs/features.md`), mais le correctif touche l'exposition d'un numéro personnel et demande un refus neuf, avec son texte, à un geste permis aujourd'hui (V7).
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 52 de la liste ; statut précédent : « retenu · à valider — V3 : remise en ligne du numéro d'un annonceur qui a dit STOP ; refus neuf à nommer (V7) ».

### L'espace des mandats inactif ou modéré : « publié », lien donné à l'opérateur, et la fiche rend 404
- Réf : P265.03
- Statut : validé — `RadarMandate::space()` n'accepte qu'un espace `active`, qui n'attend pas sa première vérification (`Agency::awaitsFirstVerification()`) et dont l'administrateur principal existe et peut ouvrir une session (`User::canOpenSession()`) ; sinon l'aperçu bloque et `publish-mandate` refuse, avec le même code existant `radar.mandate.space_missing`, sans rien écrire ; son texte dans la console devient « Aucun espace des mandats n’est désigné, ou il n’est pas actif, pas encore vérifié ou sans administrateur principal en mesure de se connecter : rien ne se publie sous mandat. » (« No mandate space is set, or it is not active, not verified yet, or has no primary admin able to sign in: nothing is published under mandate. ») ; test : un cas par état, aperçu et publication ; un espace des mandats soumis à la modération (`moderation_required`) est refusé de même, par le même code, et le texte de la console le dit aussi (« … ou soumis à validation … »)
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Radar/RadarMandate.php:45-60,68-120`, `takussan-api/app/Observers/PropertyObserver.php` (`creating()`), `takussan-api/app/Services/Radar/RadarPublisher.php` (`publishLocked()`)
- Constat :
  - `RadarMandate::space()` n'écarte qu'un espace `suspended`. Les trois autres portes du radar exigent `active`, parce qu'un bien d'espace inactif n'est pas public (lu, ADR-0079, amendement § 7).
  - mesuré, espace `inactive` : aperçu sans blocage ; `publish-mandate` → 201 avec un lien public ; annonce `published` ; la fiche → 404 ; le second message → 422 `radar.publish.nothing_published`.
  - mesuré, espace actif avec `moderation_required` : même suite, le bien naît `pending_review`.
  - mesuré, administrateur principal supprimé : aperçu sans blocage, puis 404 `http.not_found`, sans rien écrire. Administrateur bloqué : 201 et bien en ligne ; qui reçoit alors les demandes par formulaire est à vérifier.
  - mesuré, espace ouvert en libre-service et jamais vérifié : aperçu sans blocage, puis 422 `agency.unverified_publication`, code que l'écran de publication ne nomme pas (lu, `codes-publication.ts`).
  - Une annonce passée `published` sort des annonces à publier (lu) : l'opérateur ne la revoit pas.
  - Portée : drapeau `radar_mandate`.
  - Établi comment : lu, puis mesuré.
- Piste : `space()` exige un espace `active`, sans file de modération ni première vérification en attente, et un administrateur principal qui peut ouvrir une session ; sinon l'aperçu et la publication rendent le même code. Test : un cas par état, aperçu et `publish-mandate`.
- Mesure (2026-12-23, 550d100e1, mesureur) : test temporaire (retiré, base de test, charge 5 à 7 sur 8 cœurs), aperçu puis `publish-mandate` : `inactive` → aucun blocage, 201 avec lien, annonce `published`, fiche 404, second message 422 `radar.publish.nothing_published` ; `moderation_required` → de même, bien `pending_review` ; administrateur supprimé → aucun blocage, puis 404 `http.not_found`, annonce restée `consented` ; jamais vérifié → aucun blocage, puis 422 `agency.unverified_publication`, code absent de `codes-publication.ts` ; témoins : actif → fiche 200, `suspended` → `radar.mandate.space_missing` dès l'aperçu → le constat tient. Point laissé à vérifier, mesuré : administrateur bloqué → 201 et fiche 200, mais le formulaire du visiteur répond 409 `lead.contact_unavailable`, donc personne ne reçoit la demande. Classement : V7, ADR-0079 n'écrit la règle « actif » que pour les autres portes ; refuser un espace modéré ou jamais vérifié est un choix, et le texte de `mandateSpaceMissing` (« suspendu ou sans administrateur principal ») ne le couvre pas.
- Mesure (2026-12-23, 99019f5eb, delegue) : relu `space()`, `assertAvailable()`, `preview()` et leurs appelants, `canOpenSession()`, `awaitsFirstVerification()`, `codes-publication.ts`, ADR-0079 (§ 2 et amendement § 7) et ADR-0125 § 5 → `space()` n'est lu que par l'aperçu et la publication sous mandat, les deux passent donc par ce seul point ; l'état de l'arbre est celui du constat. Aucun test lancé. Délégation : V7, un refus par un code déjà en vigueur et un libellé de console, défaits en un commit, drapeau `radar_mandate` éteint par défaut ; appuyés par ADR-0079 (amendement, § 7 : les autres portes exigent `active` ; § 2 : l'administrateur principal est un prérequis, il reçoit les formulaires) et par ADR-0125 § 5 (aucune mise en ligne avant la première vérification). La modération n'est tranchée par aucun écrit : elle reste au porteur ; recommandé pour elle : la refuser aussi, par le même code.
- Mesure (2026-12-23, 99019f5eb, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; la décision du délégué est reprise entière, et la modération refusée comme il le recommande : un lien donné à l'annonceur ne doit pas mener à une page introuvable ; statut précédent : « validé (délégué), avec un reste : l'espace des mandats soumis à la modération (`moderation_required`), à refuser ou à admettre en disant que le bien attend une validation ».

### Reprendre ses biens dans une agence pas encore vérifiée : le SMS part, puis la confirmation est refusée
- Réf : P265.04
- Statut : validé — sous mandat, quand l'espace où iraient les biens attend sa première vérification (`Agency::awaitsFirstVerification()`), l'envoi du code et la confirmation refusent en 409 `radar.claim.space_unverified`, après la connexion exigée et avant tout SMS et toute lecture du code ; les biens restent en ligne sous mandat ; le texte suit celui de `spaceSuspended` : « Votre agence n'est pas encore vérifiée : vos annonces restent diffusées par Takussan pour votre compte, et vous pourrez les reprendre une fois votre agence vérifiée. » (« Your agency is not verified yet: your listings stay published by Takussan on your behalf, and you can take them back once your agency is verified. ») ; test : aucun SMS, code non consommé, biens inchangés, et rien de l'état de l'agence dit à un visiteur non connecté ; la page annonce cet état dès son ouverture, au titulaire connecté seulement, avec le même texte et sans bouton d'envoi du code ; rien n'en est dit au simple porteur du lien
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Radar/RadarClaims.php:584-603`, `takussan-api/app/Services/Radar/RadarMandateTakeBack.php:86-122`, `takussan-api/app/Observers/PropertyObserver.php:71-87`, `takussan-web/src/components/radar-claim/codes-reclamation.ts`
- Constat :
  - Une agence ouverte en libre-service ne met aucun bien en ligne avant sa première vérification (ADR-0125 § 5), même par déplacement d'un bien (lu). La reprise ne regarde que le statut `active` de l'espace.
  - mesuré, titulaire connecté dont l'agence attend sa vérification : la page rend `space_unavailable: false` ; l'envoi du code → 202 ; la confirmation → 422 `agency.unverified_publication`, et les biens restent dans l'espace des mandats. Le même code, réessayé → `phone_code_invalid`.
  - Chaque nouvel essai dépense donc un SMS pour le même refus, jusqu'à la vérification de l'agence.
  - Le cas est plausible : une agence repérée par le radar s'inscrit, puis ouvre son lien.
  - Portée : drapeau `radar_mandate`, ou un bien publié sous mandat avant qu'on l'éteigne. Le même oubli hors mandat est en P265.05.
  - Établi comment : lu, puis mesuré.
- Piste : juger cette attente avec l'espace inactif, avant le SMS et dans l'état de la page, avec un texte qui dit d'attendre la vérification. Test : aucun SMS, code nommé, biens toujours en ligne sous mandat.
- Mesure (2026-12-23, 550d100e1, mesureur) : test temporaire (retiré, base de test, charge 5 à 7 sur 8 cœurs), titulaire connecté dont l'agence attend sa première vérification : page → `space_unavailable: false` ; envoi du code → 202 ; confirmation → 422 `agency.unverified_publication`, bien toujours `available` et public dans l'espace des mandats ; même code réessayé → 422 `phone_code_invalid` ; le code `agency.unverified_publication` n'est pas dans `codes-reclamation.ts` (lu) → le constat tient. Classement : V7, le refus lui-même est écrit (ADR-0125 § 5), mais l'annoncer avant le SMS demande un texte neuf : celui de `spaceSuspended` parle d'un espace à rétablir, pas d'une vérification à attendre.
- Mesure (2026-12-23, 99019f5eb, delegue) : relu `sendCode()`, `confirm()`, `refuseInactiveSpace()`, `takeBack()`, `PropertyObserver::guardUnverifiedSelfOpenedAgency()`, `codes-reclamation.ts`, TCK-2446, `docs/features.md` § 2.12 et ADR-0125 § 5 → `confirm()` lit le code avant la reprise, seul endroit où l'observateur refuse ; l'espace non actif est, lui, déjà refusé avant le SMS et avant le code. Aucun test lancé. Délégation : V7, le refus est déjà en vigueur (ADR-0125 § 5), il est seulement avancé et nommé, sur le modèle écrit de l'espace non actif (TCK-2446, `docs/features.md` § 2.12), et se défait en un commit. Placé après la connexion, il n'apprend rien de l'agence au simple porteur du lien.
- Mesure (2026-12-23, 99019f5eb, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; la décision du délégué est reprise entière, et l'état annoncé dès l'ouverture ; statut précédent : « validé (délégué), avec un reste : annoncer cet état dès l'ouverture de la page ».

### Une annonce réclamée dans une agence modérée ou pas encore vérifiée est promise « en ligne d'ici quelques minutes » et ne l'est pas
- Réf : P265.05
- Statut : validé — (1) agence jamais vérifiée, hors mandat : l'envoi du code et la confirmation refusent avant tout SMS, comme P265.04, avec « Votre agence n'est pas encore vérifiée : vos annonces ne peuvent pas y être publiées pour l'instant. » (« Your agency is not verified yet: your listings cannot be published there for now. »), dit au seul titulaire connecté ; aucune reprise automatique à la vérification ; (2) agence modérée : la confirmation est acceptée, la page montre ces biens sous « En attente de validation par votre agence » (« Awaiting approval by your agency ») et ne promet plus « en ligne d'ici quelques minutes » ; l'aperçu de « publier pour lui » le dit sans bloquer ; tests : les deux états, page et récapitulatif
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Radar/RadarPublisher.php:317-342`, `takussan-api/app/Services/Radar/RadarClaims.php` (`show()`), `takussan-api/app/Jobs/Radar/PublishClaimedRadarListings.php`, `takussan-web/src/messages/fr.json` (`radarClaim.doneBody`)
- Constat :
  - mesuré, agence `moderation_required` : confirmation → 200 ; l'annonce passe `published`, le bien `pending_review`. La page rechargée ne montre plus rien : 0 annonce à réclamer, 0 en cours, 0 en attente, 0 en ligne.
  - mesuré, agence jamais vérifiée : confirmation → 200 ; l'annonce reste `consented` avec le motif `agency.unverified_publication`, et la page la dit « en attente de vérification ». L'opérateur la voit dans sa file, sous un libellé de repli (lu, `codes-radar.ts`), et ne peut rien y faire avant la vérification.
  - Dans les deux cas, l'écran de confirmation dit : « Votre annonce sera en ligne d'ici quelques minutes » (lu).
  - mesuré, même forme pour « publier pour lui » : espace du compte passé en `moderation_required` → aperçu sans blocage, `publish` → 201, bien `pending_review`.
  - Établi comment : lu, puis mesuré.
- Piste : rendre l'état attendu de l'espace avec la page et l'aperçu, et montrer les biens en file de modération comme « en attente de validation par votre agence ». Pour l'agence pas encore vérifiée, reprendre la publication à la vérification, ou le dire. Tests : les deux états, page et récapitulatif.
- Mesure (2026-12-23, 550d100e1, mesureur) : test temporaire (retiré, base de test, charge 5 à 7 sur 8 cœurs), titulaire connecté : agence `moderation_required` → confirmation 200, annonce `published`, bien `pending_review`, page rechargée à 0 dans `listings`, `publishing`, `awaiting_review` et `published` ; agence jamais vérifiée → confirmation 200, annonce `consented` avec le motif `agency.unverified_publication`, 1 en `awaiting_review` ; `radarClaim.doneBody` promet « en ligne d'ici quelques minutes » dès qu'une annonce est retenue (lu) → le constat tient. Non rejoué : le cas « publier pour lui » dans un espace modéré. Classement : V7, l'état « en attente de validation », son texte et le choix entre reprendre la publication à la vérification ou seulement le dire ne sont écrits nulle part.
- Mesure (2026-12-23, 99019f5eb, delegue) : relu `show()`, `confirm()`, `claim()`, `publishClaimed()`, le job `PublishClaimedRadarListings`, `publishedProperties()`, `radarClaim.doneBody`, `awaitingReviewHint`, TCK-2446 et ADR-0125 → le job laisse l'annonce à l'opérateur avec le code du refus, sans reprise à la vérification ; un bien `pending_review` n'entre dans aucune liste de la page. Aucun test lancé. Recommandation : deux règles. (1) Agence jamais vérifiée, hors mandat : refuser avant le SMS et à la confirmation, comme P265.04 et TCK-2446, avec « Votre agence n'est pas encore vérifiée : vos annonces ne peuvent pas y être publiées pour l'instant. », plutôt que reprendre la publication à la vérification, qui demande un déclencheur neuf et garde un accord en attente sans échéance claire. (2) Agence modérée : accepter, montrer ces biens dans une liste « En attente de validation par votre agence », et ne plus promettre « en ligne d'ici quelques minutes » ; dans l'aperçu de « publier pour lui », le dire sans bloquer. Pourquoi au porteur : (1) ferme à l'annonceur une réclamation acceptée aujourd'hui, et (2) ajoute un état à son parcours. Ce qui manque pour trancher : aucun écrit ne choisit entre refuser et reprendre à la vérification, et le lien de réclamation ne vit que 30 jours, ce qui peut finir avant elle.
- Mesure (2026-12-23, 99019f5eb, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; la recommandation du délégué, qui ne ferme à l'annonceur qu'une réclamation sans effet aujourd'hui ; statut précédent : « retenu · à valider — V7 : états et textes neufs sur la page, et reprise de la publication à la vérification ».

### La copie d'un bien sous mandat échappe au STOP et à la reprise
- Réf : P265.06
- Statut : validé — copier un bien publié sous mandat est refusé (422 `property.mandate_not_duplicable`), et l'écran n'offre plus le geste ; message, en `fr` : « Ce bien est publié sous mandat : il ne peut pas être copié. », en `en` : « This property is published under mandate: it cannot be duplicated. », et le texte français en `wo` ; une fois repris par son annonceur, le bien se copie librement dans son compte ; tests : sous mandat → 422 et aucun bien créé, repris → copie permise ; spec : ADR-0079, amendée par la session
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Property/PropertyDuplicationService.php:50-90`, `takussan-api/app/Services/Radar/AdvertiserRevocation.php` (`retireProperties()`), `takussan-api/app/Services/Radar/RadarMandateTakeBack.php:56-61`
- Constat :
  - Le STOP et la reprise trouvent les biens par `radar_listings.property_id`. La copie n'y est pas, mais elle garde `metadata.radar_listing_id` et `radar_mandate` (lu).
  - mesuré, STOP : bien copié puis publié par l'administrateur de l'espace des mandats, révocation → l'original sort du public, la copie reste en ligne, avec le texte et les photos de l'annonceur. Elle ne porte pas son numéro.
  - mesuré, reprise : l'annonceur reprend ses deux biens ; la copie reste publiée dans l'espace des mandats, avec 2 photos et `radar_mandate` vrai. Le même logement est donc en ligne deux fois, dans deux espaces, et la page ne le dit pas.
  - Portée : drapeau `radar_mandate`, et un geste humain de copie.
  - Établi comment : lu, puis mesuré.
- Piste : refuser la copie d'un bien sous mandat, ou retirer aussi du public les biens dont `metadata.radar_listing_id` désigne une annonce de l'annonceur. Dans un cas comme dans l'autre, une copie dans un compte de l'annonceur reste libre. Test : copie publiée, puis STOP, puis reprise.
- Mesure (2026-12-23, 550d100e1, mesureur) : test temporaire (retiré, base de test, charge 5 à 7 sur 8 cœurs), bien copié avec ses médias puis publié par le gérant, au numéro vérifié : la copie porte `radar_listing_id` et `radar_mandate` vrai ; après révocation, original `archived` et fiche 404, copie toujours en ligne (fiche 200, 2 médias, seul le numéro du gérant en contact) ; après reprise, original en ligne dans l'espace de l'annonceur et copie en ligne dans l'espace des mandats → le constat tient. Classement : V7, la piste laisse deux options (interdire la copie, ou la retirer au STOP), et le sort de la copie à la reprise n'est pas écrit ; le contenu d'une personne qui a dit STOP reste exposé (V3).
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 53 de la liste ; statut précédent : « retenu · à valider — V7 : refuser la copie d'un bien sous mandat, ou la retirer avec l'original ; V3 ».

### La reprise laisse les tâches sans lecteur et donne à l'annonceur les documents internes du bien
- Réf : P265.07
- Statut : validé — un bien qui porte un document ou une tâche renvoie la reprise au support, comme le reste de la gestion (409 `radar.claim.mandate_support_required`, avant l'envoi du code) ; rien n'est transmis ni perdu ; garde : un test énumère les tables liées à un bien, colonnes polymorphes comprises, et exige que chacune soit classée ; tests : document seul, tâche seule → 409, bien sans gestion → reprise ; spec : ADR-0079, amendée par la session
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Radar/RadarMandateTakeBack.php:53,65-80,100-150`
- Constat :
  - ADR-0079 (amendement, § 3 et § 4) nomme ce qui suit le bien, ce qui reste et ce qui renvoie au support. Les documents et les tâches attachés au bien n'y sont pas, et `MANAGEMENT_TABLES` ne les compte pas (lu).
  - mesuré, une tâche de l'équipe sur un bien repris : 200 avant la reprise ; après, 403 pour son créateur et assigné comme pour l'annonceur. Elle est absente de la liste de ce dernier. Aucun des deux ne peut plus la lire ni la clore.
  - mesuré, un document déposé sur le bien par l'équipe Takussan : après la reprise, l'annonceur l'ouvre (200) et l'équipe le perd (403). La page ne prévient ni l'un ni l'autre.
  - Portée : drapeau `radar_mandate`, et un bien sur lequel l'équipe a travaillé.
  - Établi comment : lu, puis mesuré.
- Piste : décider pour chacun des deux : renvoyer au support comme le reste de la gestion, ou écrire ce que deviennent la tâche et le document. Garde : un test qui énumère les tables liées à un bien, colonnes polymorphes comprises, et exige que chacune soit classée.
- Mesure (2026-12-23, 550d100e1, mesureur) : relu `takeBack()` et `MANAGEMENT_TABLES` : ni `tasks` ni `documents` ; test temporaire (retiré, base de test, charge 5 à 7 sur 8 cœurs), tâche et document posés sur le bien par un agent de l'espace des mandats : avant, 200 pour l'agent et le gérant sur les deux ; après la reprise, tâche 403 pour l'agent, le gérant et l'annonceur, absente de leurs trois listes ; document 200 pour l'annonceur, 403 pour l'agent qui l'a déposé et pour le gérant → le constat tient. Classement : V3, le correctif décide qui lit ces documents, et ADR-0079 (amendement, § 3 et § 4) ne dit rien de ces deux objets : renvoyer au support ou écrire leur sort est un choix (V7).
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 54 de la liste ; statut précédent : « retenu · à valider — V3 : des documents internes passent à l'annonceur ; le sort des tâches et des documents est à décider (V7) ».

### Une demande de contact en cours pendant la reprise reste dans l'espace des mandats
- Réf : P265.08
- Statut : retenu · autonome
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Lead/ContactLeadService.php:163-181`, `takussan-api/app/Services/Radar/RadarMandateTakeBack.php:130-135`
- Constat :
  - La demande recopie l'agence et le destinataire du bien lu en début de requête, sans verrou ni relecture (lu). La reprise réécrit les demandes déjà en base, une seule fois (lu).
  - mesuré, entrelacement simulé dans un seul processus : bien lu, reprise confirmée, puis demande créée depuis le bien lu → elle porte l'agence des mandats et son administrateur pour destinataire.
  - L'annonceur n'est pas averti de cette demande, et rien ne la déplace ensuite. Aucun relais automatique n'existe (lu, ADR-0079).
  - `recordClick()` suit le même code (lu). Pour une demande de visite : à vérifier.
  - Portée : drapeau `radar_mandate` ; la fenêtre est d'une requête. Deux processus réels n'ont pas été joués.
  - Établi comment : lu ; l'entrelacement est simulé.
- Piste : relire l'agence et le contact sous un verrou partagé du bien au moment d'écrire la demande. Test : l'entrelacement mesuré → demande dans l'espace de l'annonceur.
- Mesure (2026-12-23, 550d100e1, mesureur) : relu `forProperty()`, `recordClick()` et `takeBack()` : le bien lu en début de requête sert à l'écriture, sans verrou ni relecture ; test temporaire (retiré, base de test, charge 5 à 7 sur 8 cœurs), entrelacement simulé dans un seul processus (bien lu, reprise confirmée, puis écriture depuis le bien lu) : la demande et le clic portent l'agence des mandats et son gérant pour destinataire, alors que le bien est dans l'espace de l'annonceur → le constat tient, `recordClick()` compris, que l'entrée donnait pour lu. Non mesuré : deux processus réels, et la demande de visite. Classement : A1, ADR-0079 (amendement, § 3) écrit que les demandes et les clics suivent le bien, avec l'annonceur pour destinataire ; correctif : dans une transaction, relire le bien sous verrou partagé, en tirer agence, destinataire et destinataires de l'avis, puis écrire, avec le refus 409 `lead.contact_unavailable` existant si personne ne lit, et notifier après le commit.

### Petites améliorations
- Réf : P265.09
- Statut : validé — (1) les aperçus de la publication sous mandat et de « publier pour lui » donnent les places restantes de l'espace et bloquent quand la sélection les dépasse, avec un texte qui nomme l'espace concerné (celui des mandats ou celui de l'annonceur) ; le refus à la publication ne change pas ; (2) le réglage `radar.mandate_agency_id` refuse en 422 à la saisie une agence inconnue, ou que `RadarMandate::space()` n'accepterait pas (règle de P265.03) ; tests : quota atteint, une place pour deux annonces, chaque agence refusée
- Gravité : 🟢 amélioration
- Où : `takussan-api/app/Services/Radar/RadarMandate.php:101-120`, `takussan-api/app/Services/Radar/RadarPublisher.php:104-165`, `takussan-api/app/Domain/Settings/EditablePlatformSettings.php:196-199`
- Constat :
  - **Quota découvert à la confirmation** : mesuré, espace des mandats au bout de son quota → aperçu sans blocage, puis 422 `quota.listings_exceeded`. ADR-0079 annonce pourtant que ces biens comptent dans le quota de l'espace. L'aperçu de « publier pour lui » ne lit pas le quota non plus (lu).
  - **Espace des mandats non vérifié à la saisie** : le réglage `radar.mandate_agency_id` n'accepte qu'une règle d'entier positif (lu). Un numéro qui ne désigne aucune agence est accepté, et ne se voit qu'à la publication.
  - Établi comment : lecture et test temporaire.
- Piste : donner dans l'aperçu les places restantes de l'espace ; refuser à la saisie une agence inconnue. Tests : quota atteint → blocage dans l'aperçu ; identifiant inconnu → 422.
- Mesure (2026-12-23, 99019f5eb, mesureur) : test temporaire (retiré, base de test, charge 5 sur 8 cœurs). Quota : espace des mandats plein → aperçu 200 sans blocage, puis `publish-mandate` 422 `quota.listings_exceeded` ; une place pour deux annonces → même aperçu, 422, aucun bien créé ; « publier pour lui » dans un compte existant plein → aperçu sans blocage, puis 422, ce que l'entrée donnait pour lu. Réglage : `PATCH /api/admin/settings` avec un identifiant inconnu, une agence suspendue ou une agence sans administrateur principal → 200, valeur enregistrée → les deux constats tiennent, à une nuance près : la mauvaise valeur se voit dès l'aperçu d'un annonceur (`radar.mandate.space_missing`), pas seulement à la publication, mais rien ne la signale à la saisie. Classement : V7, ADR-0079 écrit que le quota s'applique, pas qu'il s'annonce : montrer les places restantes, et bloquer ou seulement prévenir quand la sélection les dépasse, est un choix, et le libellé existant (`quotaExceeded`) nomme l'espace de l'annonceur, pas celui des mandats ; le refus à la saisie, séparable, laisse aussi à décider si une agence suspendue ou sans administrateur est refusée comme une inconnue.
- Mesure (2026-12-23, 99019f5eb, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; montrer et bloquer dès l'aperçu évite un refus découvert à la confirmation ; statut précédent : « retenu · à valider — V7 : places restantes affichées dans l’aperçu, et texte neuf pour le quota de l’espace des mandats ».

## Angle 266 — Indice des prix demandés

*Exploré le 2026-12-23 sur `pre-dev` 1054b9676, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : ADR-0141 § 3, TCK-3031 et TCK-3032, `IndiceDesPrix`, `MarketIndexSnapshot`, `SnapshotMarketIndex`, `PublicMarketIndexController`, `MarketIndexRequest`, `CompteursDuLieu`, `SlugPublicDeLieu`, `GeoNeighborhoodModeration`, `BrouillonDeTexteDeLieu::prixPublies()`, et côté front la page, le bloc des pages de lieu, la citation, le JSON-LD et les textes français de la méthode. Mesures : un test temporaire de cinq cas (retiré), base de test, charge 4 sur 8 cœurs ; base de dev en `SELECT`. Limites : les biens de dev sont semés, donc leurs prix et leurs proportions ne disent rien du marché ; aucun écran joué au navigateur ; aucune course jouée à deux processus. L'indice n'a encore rien publié en production : tout se corrige avant la première publication.*

*Sans défaut relevé : biens de test, courte durée et devise étrangère exclus (lu, `annonces()`) ; la page, l'historique et le CSV partent du même prédicat `scopeServie()` (lu) ; un quartier approuvé ne peut plus être refusé (lu, `exigerEnAttente()`) ; mesuré en base de dev : aucun bien n'a deux adresses, donc aucun ne compte à deux endroits.*

### Fusionner un quartier efface de l'indice ses chiffres déjà publiés, historique et CSV compris
- Réf : P266.01
- Statut : validé — une case publiée d'un quartier approuvé, puis fusionné, reste servie dans le CSV et l'historique, sous l'ancien nom et l'ancien slug du quartier ; l'historique de la cible la rend en série à part, le lieu entrant dans la clé, jamais additionnée ; la page de l'indice, le bloc des pages de lieu et le brouillon de texte continuent de l'écarter ; un quartier en attente ou refusé ne sort toujours pas ; test : fusionner après publication → les lignes du mois restent dans le CSV (ADR-0141, amendement du 2026-12-23) ; `docs/models-spec.md` est mis à jour par la session après livraison, rien à y faire
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Models/MarketIndexSnapshot.php` (`scopeServie()`), `takussan-api/app/Services/Geo/GeoNeighborhoodModeration.php` (`fusionner()`), `takussan-api/app/Http/Controllers/Public/PublicMarketIndexController.php` (`resoudre()`, `history()`, `csv()`), `takussan-web/src/messages/fr.json` (`priceIndex.method.points.publication.body`)
- Constat :
  - `scopeServie()` écarte toute case d'un quartier dont `merged_into_id` est posé, quel que soit le mois (lu). `fusionner()` déplace les adresses, la photo et les textes, mais ne touche pas aux cases de l'indice (lu).
  - Mesuré : test temporaire, douze loyers à Mermoz et trois à Ouakam, octobre figé → le CSV porte quatre lignes, dont deux pour Mermoz. Après la fusion de Mermoz dans Ouakam, il n'en porte plus que deux, celles de Dakar ; `history?place=dakar/mermoz` rend une liste vide.
  - La page de méthode dit : « Un instantané publié ne se réécrit jamais : l'historique est la suite des instantanés » (lu). L'ADR-0141 § 3 dit de même (lu). Un chiffre cité par la presse sous CC BY 4.0 disparaît donc de sa source.
  - TCK-3031 prévoit qu'un quartier sans page ne sorte pas (lu). Il ne dit rien d'une case publiée avant la fusion.
  - Établi comment : lecture et test temporaire.
- Piste : garder servies, dans le CSV et l'historique, les cases figées avant la fusion, sous le nom que portait le quartier. Il faut choisir comment les rattacher à la cible : une série à part, jamais une addition des deux. Test : fusionner après publication → les lignes du mois restent dans le CSV.
- Mesure (2026-12-23, 0547df741, mesureur) : relu `scopeServie()` (écarte tout quartier au `merged_into_id` posé, sans regarder le mois) et `fusionner()` (rien sur `market_index_snapshots`) ; test temporaire (retiré, base de test, charge 3 à 4 sur 8 cœurs), douze loyers à Mermoz, trois à Ouakam, octobre figé par la commande → quatre lignes de CSV dont deux pour Mermoz ; après `fusionner()`, deux lignes, celles de Dakar ; `history` rend une liste vide pour `dakar/mermoz` et pour `dakar/ouakam` ; les deux lignes de Mermoz sont toujours en base, `is_published` vrai → le constat tient, à une précision près : rien n'est effacé, les cases sont masquées, donc récupérables. Le masquage d'un quartier fusionné est un choix écrit (TCK-3031, « Quartier sans page ») et gardé par `PublicMarketIndexTest::test_un_quartier_sans_page_ne_sort_pas_et_un_lieu_inconnu_rend_404` ; il contredit l'ADR-0141 § 3 dès que la case a été publiée avant la fusion. Classement : V7, la règle « ne se réécrit pas » est écrite, mais ni le nom, ni le slug, ni la série sous lesquels ressortent ces cases, et il faut revenir sur une règle écrite et testée.
- Mesure (2026-12-23, 2c74ab372, delegue) : relu `scopeServie()`, `resoudre()`, `formater()`, `history()`, `fusionner()`, ADR-0141 § 3, TCK-3031 et `docs/models-spec.md` § 138 → deux règles écrites se contredisent : « un instantané publié ne se réécrit pas » (ADR-0141 § 3, page de méthode) et « une case d'un quartier […] fusionné est écrite mais jamais servie » (`models-spec.md`, TCK-3031, un test). Relevé en plus : la fusion n'est pas datée sur le quartier, mais un quartier en attente au moment de la fusion garde son statut, donc `approved` distingue ceux qui ont pu être publiés ; et la clé des séries de `history()` ne porte pas le lieu, deux quartiers rendus ensemble y seraient mêlés. Aucun test lancé. Recommandation : garder servies dans le CSV et l'historique les cases publiées d'un quartier approuvé puis fusionné, sous son ancien nom et son ancien slug (qui redirige déjà vers la cible) ; `history` de la cible les rend en série à part, le lieu entrant dans la clé, jamais additionnées ; la page de l'indice, le bloc des pages de lieu et le brouillon de texte continuent de les écarter ; un quartier en attente ou refusé ne sort toujours pas. Pourquoi : un chiffre cité sous CC BY doit rester dans sa source. Ce qui manque pour trancher : la décision revient sur une règle écrite dans la spec et testée, et aucun écrit ne dit si le nom d'un quartier fusionné, parfois un doublon mal nommé, peut ressortir.
- Mesure (2026-12-23, 2c74ab372, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; la recommandation du délégué : un chiffre cité sous CC BY 4.0 doit rester dans sa source ; statut précédent : « retenu · à valider — V7 : comment servir et rattacher les cases d’un quartier fusionné ».

### Un seul annonceur suffit à publier le « prix médian » d'un quartier
- Réf : P266.02
- Statut : validé — une case ne se publie qu'avec dix annonces **et** trois annonceurs distincts (l'agence, sinon l'auteur) ; deux biens dont la suspicion de doublon est confirmée comptent une fois ; la page de méthode le dit en `fr` et `en` ; c'est la version 2 de la méthode, à livrer avec P266.05, pour les mois figés ensuite seulement : aucun mois figé n'est recalculé ; tests : dix annonces d'un seul annonceur → non publiée, trois annonceurs → publiée (ADR-0141, amendement du 2026-12-23)
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Market/IndiceDesPrix.php` (`annonces()`, `cases()`), `takussan-api/app/Services/Moderation/DuplicateListingDetector.php:23`, `takussan-api/routes/api/properties.php:46`
- Constat :
  - Le seuil compte des annonces, jamais des annonceurs : ni l'agence, ni l'auteur, ni `parent_id` ne sont lus (lu).
  - Mesuré : test temporaire, dix appartements au même prix, du même auteur, de la même agence et du même immeuble → la case de Mermoz et celle de Dakar sont publiées, `sample_size` 10, médiane 450 000. Le chiffre publié est le tarif d'une seule personne.
  - Un doublon compte autant de fois qu'il est en ligne. La duplication d'un bien est un geste du produit, et le détecteur de doublons ignore volontairement deux biens du même publieur (lu). Une suspicion ouverte entre deux publieurs n'est pas lue non plus par l'indice (lu).
  - Établi comment : lecture et test temporaire. La fréquence réelle est inconnue : aucune donnée de production.
- Piste : exiger en plus un nombre minimal d'annonceurs distincts par case (agence, ou auteur sans agence), et ne compter qu'une fois deux biens dont la suspicion de doublon est confirmée. C'est un changement de méthode : nouvelle version, écrite sur la page. Test : dix annonces d'un seul annonceur → case non publiée.
- Mesure (2026-12-23, 0547df741, mesureur) : relu `annonces()` et `cases()` : ni `agency_id`, ni `user_id`, ni `parent_id`, ni `duplicate_suspicions` n'y sont lus ; test temporaire (retiré, base de test, charge 3 à 4 sur 8 cœurs), dix appartements au même prix, un seul couple auteur et agence → les quatre cases (Dakar et Mermoz, toutes tailles et deux chambres) publiées, échantillon 10, médiane 450 000 → le constat tient ; non rejoué : le cas du même immeuble (`parent_id`), que le calcul ne lit pas. Classement : V7, l'ADR-0141 § 3 fixe le seuil à dix annonces et ne parle pas d'annonceurs : le nombre minimal, la définition de l'annonceur et le sort des doublons sont à choisir, avec une version 2 de la méthode et son texte public.
- Mesure (2026-12-23, 2c74ab372, delegue) : relu `annonces()`, `cases()`, ADR-0141 § 3 et `docs/features.md` (règle de l'indice), cherché « annonceurs distincts » et « nombre minimal » dans les ADR, `features.md`, les pistes et leur archive → aucun écrit ne parle d'un minimum d'annonceurs ; le seuil de dix annonces est, lui, écrit dans l'ADR. Aucun test lancé. Recommandation : ajouter au seuil de dix annonces un minimum de trois annonceurs distincts par case (l'agence, sinon l'auteur), et ne compter qu'une fois deux biens dont la suspicion de doublon est confirmée ; le dire sur la page de méthode ; à livrer avec P266.05, en une seule version 2 de la méthode. Pourquoi trois : à deux, chaque annonceur déduit à peu près les prix de l'autre. Ce qui manque pour trancher : c'est une règle de méthode neuve, qui amende l'ADR-0141 § 3 (V6 avec ADR, non délégué), et le prix en est moins de cases publiées au lancement, sans donnée de production pour dire combien.
- Mesure (2026-12-23, 2c74ab372, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; la recommandation du délégué : à deux annonceurs, chacun déduirait à peu près les prix de l'autre ; statut précédent : « retenu · à valider — V7 : règle de méthode neuve, un nombre minimal d’annonceurs par case ».

### Un mois non figé à l'heure ne se rattrape pas seul, et un rattrapage tardif fige un autre échantillon
- Réf : P266.03
- Statut : validé — la commande est planifiée du 1ᵉʳ au 3 du mois à 02:30, heure de Dakar, sans effet sur un mois déjà figé ; au-delà du 3, `--period` avertit que l'échantillon est reconstitué de l'état du jour et ne fige qu'avec une option explicite ; `PlanificationTest` suit ; tests : passage du 1ᵉʳ manqué → le mois est figé le 2 ; `--period` le 12 sans l'option → rien d'écrit (ADR-0141, amendement du 2026-12-23) ; `docs/models-spec.md` est mis à jour par la session après livraison, rien à y faire
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/routes/console.php:241`, `takussan-api/app/Console/Commands/SnapshotMarketIndex.php` (`handle()`), `takussan-api/app/Services/Market/IndiceDesPrix.php` (`annonces()`), `takussan-api/app/Http/Controllers/Api/PropertyController.php:436`
- Constat :
  - La commande passe une fois par mois, le 1er à 02:30, et ne fige que le mois précédent (lu). Si le planificateur est arrêté à cette minute, rien ne la rejoue avant le mois suivant, qui figera un autre mois. Même famille que P05.02, close, qui ne citait pas cette commande.
  - `--period` permet de rattraper à la main, mais l'échantillon se reconstitue de l'état du jour. Un bien republié depuis porte un `published_at` neuf, et un bien dépublié n'en a plus : les deux sortent du mois (lu).
  - Mesuré : test temporaire, douze annonces d'octobre → 12 retenues le 1er novembre à 02:30. Le 12 novembre, après trois republications et une dépublication → 8 retenues. La commande écrit quatre cases, aucune publiée, et le mois est figé ainsi pour toujours.
  - La commande sort en succès sans avertir que le calcul est tardif (lu).
  - Établi comment : lecture et test temporaire. La console du planificateur sait montrer une tâche en retard (lu) ; qu'une alerte parte est à vérifier.
- Piste : planifier la commande chaque jour des premiers jours du mois, puisqu'elle est déjà sans effet sur un mois figé ; faire avertir un rattrapage tardif. Test : passage du 1er manqué → le mois est figé le 2.
- Mesure (2026-12-23, 0547df741, mesureur) : relu `routes/console.php:241` (`monthlyOn(1, '02:30')`) et `handle()` (mois précédent seul, aucun avertissement) ; test temporaire (retiré, base de test, charge 3 à 4 sur 8 cœurs), douze annonces d'octobre → 12 retenues le 1er novembre et 12 le 2 sans geste entre-temps ; le 12, après trois republications et une dépublication, 8 retenues, `--period=2026-10` sort en 0 avec « 4 case(s) écrite(s), dont 0 publiée(s) », et un rejeu répond « déjà figé » → le constat tient. Le point « à vérifier » : aucune alerte ne nomme une tâche en retard ; `ScheduledTaskInspector` l'affiche à la console, et `HealthcheckService::scheduler()` ne juge que la dernière exécution, toutes tâches confondues (lu). Un mois sans aucune case n'est jamais figé (TCK-3031) : un passage quotidien le recalculerait chaque jour. Classement : V7, TCK-3031 écrit « planifiée le 1ᵉʳ de chaque mois » et `PlanificationTest` le garde ; combien de jours rattraper, et faut-il publier, signaler ou refuser un mois calculé tard, ne sont écrits nulle part.
- Mesure (2026-12-23, 2c74ab372, delegue) : relu `routes/console.php:241`, `handle()`, `figer()`, `PlanificationTest`, `docs/models-spec.md` § 138 et TCK-739 → la spec écrit « le 1ᵉʳ du mois à 02:30 » ; la page de méthode dit seulement « figé au début du mois suivant » ; le rattrapage de trois jours décidé par le porteur (TCK-739) ne vaut que pour les relances de facture et de loyer. Aucun test lancé. Recommandation : planifier la commande du 1ᵉʳ au 3 à 02:30, heure de Dakar, sans rien changer au gel (un mois déjà figé reste intact) ; au-delà, `--period` reste possible à la main, mais avertit que l'échantillon est reconstitué de l'état du jour et demande une option explicite pour figer. Pourquoi : trois jours couvrent une panne courte, et l'échantillon dérive peu en deux jours. Ce qui manque pour trancher : l'horaire est écrit dans la spec, et un instantané publié tard ne se réécrit jamais ; l'erreur ne se déferait donc pas en annulant le commit.
- Mesure (2026-12-23, 2c74ab372, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; la recommandation du délégué : trois jours couvrent une panne courte sans changer l'échantillon de façon sensible ; statut précédent : « retenu · à valider — V7 : jours de rattrapage, et sort d’un instantané tardif ».

### La méthode publique dit compter « toutes les annonces en ligne », alors que les annonces dépubliées ou archivées n'y sont plus
- Réf : P266.04
- Statut : validé (délégué) — la page de méthode dit ce que le calcul retient et ce qu'il manque, sans changer le calcul ni la version de la méthode ; dans `priceIndex.method.points.listings.body`, la première phrase devient, en `fr` : « Les annonces en ligne à un moment quelconque des 90 jours qui précèdent la fin du mois, à leur dernier prix de la fenêtre. Une annonce louée ou vendue pendant ces 90 jours compte encore. En revanche, une annonce qui, au moment du calcul, est dépubliée, archivée, supprimée, retirée par la modération, republiée depuis la fin du mois ou dont l'agence est suspendue ne compte pas, même si elle a été en ligne pendant ces 90 jours. », et en `en` : « Listings online at any time during the 90 days before the end of the month, at their last price within that window. A listing rented or sold during those 90 days still counts. However, a listing that, when the index is computed, is unpublished, archived, deleted, removed by moderation, republished since the end of the month or held by a suspended agency does not count, even if it was online during those 90 days. » ; les phrases suivantes ne changent pas ; le `wo` n'est pas touché
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/messages/fr.json` et `en.json` (`priceIndex.method.points.listings.body`), `takussan-api/app/Services/Market/IndiceDesPrix.php:20-46`
- Constat :
  - La page dit : « Toutes les annonces en ligne à un moment quelconque des 90 jours qui précèdent la fin du mois » (lu).
  - Le calcul exige `published_at` non nul (lu). Dépublier et archiver l'effacent (lu, `PropertyPublication`).
  - Mesuré : test temporaire, une annonce en ligne du 10 au 30 octobre puis dépubliée n'est pas retenue pour octobre ; une annonce louée le même jour l'est.
  - L'ADR-0141 § 3 accepte cette limite et la dit « écrite dans le service » (lu). Le lecteur de la page, à qui l'on promet une méthode publique, ne la voit pas. D'où 🟠 et non 🔴.
  - Établi comment : lecture et test temporaire.
- Piste : écrire les limites sur la page de méthode (dépubliées, archivées, supprimées, agence suspendue), en `fr` et `en`.
- Mesure (2026-12-23, 0547df741, mesureur) : relu `priceIndex.method.points.listings.body` en `fr` et `en` (« Toutes les annonces en ligne à un moment quelconque des 90 jours », « Every listing online at any time ») et le calcul (`published_at` non nul) ; test temporaire (retiré, base de test, charge 3 à 4 sur 8 cœurs), cinq annonces en ligne depuis le 10 octobre et sorties le 30 → la louée et celle dont seule la visibilité passe à privé sont retenues, la dépubliée, l'archivée et la supprimée ne le sont pas → le constat tient ; l'agence suspendue n'a pas été rejouée. Classement : V7, le code suit l'ADR-0141 § 3 et ses limites acceptées, mais le correctif est un texte neuf sur une page publique : quelles limites dire au lecteur, et comment, est un choix.
- Mesure (2026-12-23, 2c74ab372, delegue) : relu le texte `fr` et `en`, `annonces()`, `PropertyPublication`, `PropertyModerationService::hold()`, `PropertyController::publish()` et `Property::conditionsEnLigne()` avec ses commentaires → dépublication, archivage et modération effacent `published_at`, une republication le réécrit, la suspension d'une agence ne date aucune sortie, la suppression écarte le bien ; un bien loué ou vendu garde `published_at` et date sa sortie : chaque cas du texte se lit dans le code, l'agence suspendue comprise, que le mesureur n'avait pas rejouée. `/wo/price-index/method` redirige vers `/fr`. Aucun test lancé. Délégation : V7, un paragraphe corrigé pour dire ce que le code fait, défait en un commit ; appuyé par l'ADR-0141 § 3, qui accepte ces limites et veut une méthode publique.

### Un bien passé de la vente à la location après son retrait entre dans les loyers à son prix de vente
- Réf : P266.05
- Statut : validé — un bien dont le contrat ou la période de loyer a changé à partir de l'instant de référence est écarté du mois, d'après le journal d'activité, sans migration ; la page de méthode le dit ; version 2 de la méthode, à livrer avec P266.02 ; si le journal ne suffit pas à dater le changement, l'entrée revient à `retenu · à valider` au lieu d'une migration ; tests : la vente passée en location, avant et après son retrait → absente des locations (ADR-0141, amendement du 2026-12-23)
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Market/IndiceDesPrix.php` (`annonces()`)
- Constat :
  - Le prix retenu est celui de la sortie du public, mais le contrat et la période de loyer sont ceux d'aujourd'hui (lu). Le service l'écrit : « seul le prix a un historique » (lu). Il n'en tire pas la conséquence.
  - Mesuré : test temporaire, une vente à 45 000 000 retirée le 30 octobre, puis modifiée le 31 en location à 250 000 par mois → octobre la retient en location, à 45 000 000 de loyer mensuel.
  - L'exclusion des valeurs aberrantes écarte d'ordinaire un tel cas isolé dans une case fournie (déduit, à vérifier). Il gonfle quand même l'échantillon brut qui fixe les bornes, et la vente manque à sa propre case.
  - Même mécanisme pour un prix à la nuit devenu mensuel après la sortie (déduit, à vérifier).
  - Établi comment : lecture et test temporaire.
- Piste : écarter un bien dont le contrat ou la période a changé après l'instant de référence, ou garder ces deux valeurs dans l'historique des prix (migration). Test : le cas ci-dessus → aucune location à 45 000 000.
- Mesure (2026-12-23, 0547df741, mesureur) : relu `annonces()` : prix à l'instant de référence, contrat et période de loyer du jour ; test temporaire (retiré, base de test, charge 3 à 4 sur 8 cœurs), une vente à 45 000 000 retirée le 30 octobre puis passée le 31 en location à 250 000 par mois → octobre la retient en loyer mensuel à 45 000 000. Les deux points « à vérifier » : avec neuf loyers normaux, l'exclusion IQR écarte bien cette valeur (9 retenues, médiane 260 000) ; un prix de 35 000 à la nuit passé au mois après la sortie entre à 35 000 de loyer mensuel. En plus du constat, un bien jamais retiré suffit : une vente passée en location le 1er novembre à 01:00, avant le calcul de 02:30, entre de même dans octobre à 45 000 000 → le constat tient, et sa portée est plus large que « après son retrait ». Classement : V7, deux options dans la piste (écarter, ou historiser contrat et période), dont la seconde demande une migration (V4), et le service écrit déjà que ces champs sont ceux d'aujourd'hui : c'est un changement de méthode.
- Mesure (2026-12-23, 2c74ab372, delegue) : relu `annonces()`, son docblock, `Property` (`contract_type` et `rent_period` dans le `fillable`), `Auditable` et `config/activitylog.php` → un changement de contrat ou de période fait par le modèle est déjà daté dans le journal d'activité, gardé 3 653 jours ; l'exclusion semble donc possible sans migration (déduit, à vérifier : une écriture hors du modèle n'y entre pas). Aucun test lancé. Recommandation : écarter du mois un bien dont le contrat ou la période de loyer a changé à partir de l'instant de référence, plutôt que d'historiser ces deux champs ; l'écrire dans les limites de la méthode ; à livrer avec P266.02, en une seule version 2. Pourquoi : le cas est rare, l'exclusion va dans le sens du sous-compte déjà accepté, et elle évite une migration. Ce qui manque pour trancher : c'est une correction de méthode, que l'ADR-0141 § 3 fait passer par une nouvelle version, et le choix entre écarter et historiser n'est écrit nulle part.
- Mesure (2026-12-23, 2c74ab372, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; la recommandation du délégué : écarter un cas rare plutôt qu'historiser deux champs ; statut précédent : « retenu · à valider — V7 et V4 : écarter ces biens ou garder l’historique du contrat, méthode à trancher ».

### Quand le dernier mois ne publie aucune case, l'indice sert un mois plus ancien sans le dire
- Réf : P266.06
- Statut : validé (délégué) — la période servie ne change pas ; `GET /api/public/market-index` rend en plus dans `meta` `latest_snapshot_period`, le mois `AAAA-MM` le plus récent qui a été figé, même sans case servie, ou `null`, et rien d'autre de ce mois (ni case, ni compte, ni échantillon) ; quand ce mois est postérieur à `meta.period`, la page de l'indice ajoute, à la suite de la phrase `priceIndex.snapshot`, en `fr` : « Le dernier instantané ({latest}) n'a publié aucun chiffre : cette page garde le dernier mois publié ({period}). », et en `en` : « The latest snapshot ({latest}) published no figures: this page keeps the last published month ({period}). » ; la clé neuve porte le texte français en `wo` ; le bloc des pages de lieu et le brouillon des textes de lieu ne changent pas, ils portent déjà leur mois ; tests : juillet publié et octobre figé sous le seuil → les deux mois sont distingués et la phrase paraît ; dernier mois publié → aucune phrase
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Http/Controllers/Public/PublicMarketIndexController.php` (`index()`), `takussan-api/app/Services/Places/BrouillonDeTexteDeLieu.php` (`prixPublies()`), `takussan-web/src/components/public/indice/PageDeLIndice.tsx`
- Constat :
  - La période servie est la plus récente qui a une case publiée, pas la plus récente figée (lu).
  - Mesuré : test temporaire, juillet publié, octobre figé avec quatre cases toutes sous le seuil → l'API rend `period: 2026-07` et la case de juillet.
  - Le commentaire de `index()` refuse, pour un lieu, « le chiffre d'un mois plus ancien présenté comme courant » (lu). La règle n'est pas tenue pour l'indice entier.
  - La page affiche le mois servi, mais rien ne dit que des mois plus récents n'ont rien publié (lu). Le brouillon des textes de lieu reprend le même mois (lu).
  - Établi comment : lecture et test temporaire ; l'écran n'a pas été joué.
- Piste : rendre aussi le dernier mois figé dans `meta`, et faire dire à la page que le dernier instantané n'a rien publié. Test : le cas ci-dessus → les deux mois sont distingués.
- Mesure (2026-12-23, 0547df741, mesureur) : relu `index()` et `prixPublies()` (période maximale parmi les cases servies) et `PageDeLIndice.tsx` (n'affiche que `meta.period`) ; test temporaire (retiré, base de test, charge 3 à 4 sur 8 cœurs), une case publiée en juillet, octobre figé par la commande avec quatre cases à neuf annonces → l'API rend `period: 2026-07` et la case de juillet, et `meta` ne porte aucune trace d'octobre → le constat tient ; l'écran n'a pas été joué. Ce choix de période est écrit (TCK-3031, « la plus récente qui a une case SERVIE ») et gardé par `PublicMarketIndexTest::test_la_derniere_periode_et_les_filtres`. Classement : V7, servir l'ancien mois avec un avertissement ou ne rien servir est un choix, et l'avertissement est un texte public neuf.
- Mesure (2026-12-23, 2c74ab372, delegue) : relu `index()`, `prixPublies()`, `PageDeLIndice.tsx:331`, `BlocIndiceDuLieu.tsx` (affiche le mois de ses chiffres), `MetaDeLIndice` et TCK-3031 → servir « la plus récente qui a une case SERVIE » est écrit et testé, ce qui écarte l'option de ne rien servir ; la règle « ni chiffre, ni taille d'échantillon » d'une case non publiée reste tenue, seul le nom du mois sort. Aucun test lancé. Délégation : V7, un champ ajouté et une phrase conditionnelle, sans parcours ni mise en page neufs, défaits en un commit ; appuyés par TCK-3031 (période servie), par le commentaire d'`index()` (jamais un mois plus ancien « présenté comme courant ») et par l'ADR-0141, « Le risque » (la page dit quand rien n'est publiable).

### Le nombre d'annonces d'une case non publiée se déduit des cases voisines
- Réf : P266.07
- Statut : validé — corriger la phrase, pas le calcul : la page de méthode dit qu'une case sous le seuil n'apparaît pas et qu'aucun prix n'en est donné, sans plus promettre que son nombre d'annonces ne peut pas se déduire ; `fr` et `en`, le `wo` reprenant le français
- Gravité : 🟢 amélioration
- Où : `takussan-api/app/Services/Market/IndiceDesPrix.php` (`clesDe()`), `takussan-web/src/messages/fr.json` (`priceIndex.method.points.threshold.body`)
- Constat :
  - La méthode promet qu'une case sous le seuil n'apparaît pas, « ni son chiffre ni son nombre d'annonces » (lu).
  - Une case « toutes tailles » est publiée à côté de ses tranches de chambres, chacune avec son échantillon (lu). La différence donne le reste.
  - Mesuré : test temporaire, douze appartements de deux chambres et trois de trois chambres → « toutes tailles » 15 et « 2 chambres » 12 sont servis, donc 3 pour la tranche cachée.
  - Mesuré en base de dev, novembre, Dakar, location d'appartements : 30 et 20 servis ; les tranches cachées en ont 4, 3 et 3, soit bien les 10 de la différence.
  - La déduction est approchée : chaque case écarte ses propres valeurs aberrantes, et un bien sans nombre de chambres ne compte que dans « toutes tailles » (lu). Aucun prix d'annonce n'en sort, et les annonces sont publiques.
  - Établi comment : lecture, test temporaire et `SELECT`.
- Piste : corriger la phrase plutôt que le calcul, la donnée n'ayant rien de confidentiel.
- Mesure (2026-12-23, 0547df741, mesureur) : relu `clesDe()` et `priceIndex.method.points.threshold.body` ; test temporaire (retiré, base de test, charge 3 à 4 sur 8 cœurs), douze appartements de deux chambres et trois de trois chambres → l'API sert 15 « toutes tailles » et 12 « 2 chambres » pour Mermoz, donc 3 pour la tranche cachée ; `SELECT` en base de dev, novembre, ville 41, location d'appartements : 30 et 20 servis, 4, 3 et 3 cachés, soit les 10 de la différence → le constat tient. Classement : V7, le correctif retire ou nuance une promesse faite au public, dans un texte neuf ; TCK-3031 écrit la même promesse (« ni chiffre, ni taille d'échantillon »), et la tenir par le calcul reste l'autre option.
- Mesure (2026-12-23, 2c74ab372, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; la piste de l'explorateur : les annonces sont publiques et aucun prix n'en sort ; statut précédent : « retenu · à valider — V7 : promesse publique à reformuler ».

### Petites améliorations de l'indice
- Réf : P266.08
- Statut : validé — (1) la page de méthode et le libellé du type disent que les appartements comprennent les studios, en `fr` et `en` ; (2) le commentaire d'`IndiceDesPrix` est corrigé : un bien passé en privé garde `published_at` et reste compté ; (3) `meta.method_version` rend la version des cases servies, pas celle du code ; (4) l'historique reste une route pour les tiers, aucun écran neuf ; test : cases en version 1 et code en version 2 → `meta` dit 1
- Gravité : 🟢 amélioration
- Où : `takussan-web/src/messages/fr.json` (`priceIndex.column.type.apartment`, `priceIndex.method.points.cells.body`), `takussan-api/app/Services/Market/IndiceDesPrix.php:33`, `takussan-api/app/Http/Controllers/Public/PublicMarketIndexController.php` (`meta()`), `takussan-web/src/components/public/indice/PageDeLaMethode.tsx:114-122`
- Constat :
  - **Studios comptés comme appartements, sans le dire.** Le type `apartment` réunit appartements et studios (lu, `CompteursDuLieu::typesRegroupes()`, ADR-0141 § 2). Ni la colonne, ni la citation, ni la méthode ne nomment les studios (lu). Mesuré en base de dev : sur 30 locations au mois à une chambre de ce groupe, en ligne ou non, 22 sont des studios ; « Appartement, 1 chambre » y décrit surtout des studios.
  - **Commentaire faux.** Le service écrit qu'un bien « rendu privé » efface `published_at` et sort de l'indice (lu). Mesuré : test temporaire, un bien dont seule la visibilité passe à privé reste compté. Le résultat est juste, il était en ligne ; c'est le texte qui se trompe.
  - **Version annoncée et version servie.** `meta.method_version` rend la constante du code, pas la version des cases servies (lu). Le jour d'une v2, la page annoncerait v2 sur des chiffres v1 jusqu'au prochain instantané (déduit, à vérifier).
  - **Historique sans lecteur.** Aucun appel à `market-index/history` dans `takussan-web/src` (mesuré : `grep -rn "market-index/history" takussan-web/src` → rien). La route est publique : un tiers peut la lire.
  - Établi comment : lecture, test temporaire et `SELECT`.
- Piste : nommer les studios dans la méthode ; corriger le commentaire ; rendre la version des cases servies ; montrer l'évolution d'un lieu, ou acter que l'historique ne sert que les tiers.
- Mesure (2026-12-23, 0547df741, mesureur) : quatre points mesurés. Studios : `typesRegroupes()` les réunit aux appartements, et aucun texte `priceIndex` ne contient « studio » en `fr` ni en `en` (`grep`, rien) ; `SELECT` en base de dev, locations au mois ou à l'année à une chambre, non supprimées, biens de test compris : 26 studios sur 38 (l'entrée disait 22 sur 30, sur un filtre qu'elle ne donne pas en entier). Commentaire : test temporaire (retiré, base de test, charge 3 à 4 sur 8 cœurs), un bien dont seule la visibilité passe à privé reste compté, `published_at` gardé → le docblock d'`IndiceDesPrix` se trompe, et l'ADR-0141 § 3 dit la même chose fausse (« privé […] perd `published_at` »). Version, « à vérifier » : cases passées en version 7 dans le même test → `meta.method_version` rend 1 et la case 7 ; la page de l'indice affiche celle de `meta` (`PageDeLIndice.tsx:369`). Historique : `grep` de `market-index/history` dans `takussan-web/src` → rien → les quatre points tiennent. Classement : V7, nommer les studios est un texte public, et montrer l'évolution ou réserver l'historique aux tiers est un choix ; séparables et sans choix : le commentaire (A6) et la version servie (A1, TCK-3031 rend la version avec chaque case).
- Mesure (2026-12-23, 2c74ab372, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; quatre points sans donnée sensible ni changement de calcul ; statut précédent : « retenu · à valider — V7 : nommer les studios, et montrer ou non l’historique ».

## Angle 267 — Écritures jugées sur un parent mis en corbeille

*Exploré le 2026-12-23 sur `pre-dev` aa5809671, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : ADR-0138 et son amendement du 2026-12-23, les policies qui jugent par un parent, les modules `app/Services/Lecture` des interventions, états des lieux et réservations, les services de réservation, de reversement, d'intervention, de signature et de messagerie cités. Mesures : un fichier de test PHP temporaire, retiré, sur la base de test (charge 4 sur 8 cœurs) ; chaque geste y est joué par HTTP deux fois, bien en place puis supprimé par `DELETE /api/properties/{id}` (204). Limites : aucun écran joué ; la base de dev n'a aucun bien supprimé (`SELECT`), donc aucun cas réel compté ; toutes les lectures nulles recensées par `grep` n'ont pas été rejouées. Hors de cette section : visites et états des lieux (P257.01, P257.02), liens publics (P260.04).*

*Sans défaut relevé : `MediaPolicy` refuse quand la cible est nulle (lu) ; le renouvellement du bail d'un bien supprimé est refusé par un 422 clair (mesuré) ; un loyer d'un bien supprimé se reverse, car il se juge par le bailleur du bail (mesuré).*

### Bien supprimé : l'acompte encaissé et la facture d'intervention sont proposés au reversement, puis refusés comme « étrangers » à l'agence
- Réf : P267.01
- Statut : validé — la création d'un reversement accepte tout ce que sa préparation propose, bien supprimé compris : `assertItemsInScope()` lit le bien corbeille comprise ; une pièce d'un autre bailleur ou d'une autre agence reste refusée ; tests : bien supprimé, acompte seul, facture avec loyer, tout ensemble → 201 aux montants de la préparation ; autre bailleur → 422
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Model/PayoutService.php:614-665` (`assertItemsInScope()`), `takussan-api/app/Services/Payout/PayoutCalculator.php:244-263`, `takussan-api/app/Services/Payout/PayoutCalculator.php:335-349`
- Constat :
  - La préparation joint `properties` en SQL, corbeille comprise. La création relit le bien par la relation (`booking.property`, `property`), nulle sous la portée `SoftDeletes`, et compare alors `0` au bailleur (lu).
  - Bien en place : la préparation annonce 60 000 brut et 50 200 net, et `POST /api/payouts` avec l'acompte et la facture rend 201 (mesuré).
  - Bien supprimé : la préparation annonce les mêmes montants, mais `POST /api/payouts` rend 422 « does not belong to this agency or this landlord », pour l'acompte seul comme avec la facture (mesuré).
  - Un loyer et la facture ensemble : 422 sur la facture ; le loyer seul : 201 (mesuré). L'agence ne peut donc reverser qu'en laissant la facture à sa charge, et l'argent du séjour reste dû sans moyen de le verser.
  - Le cas s'atteint sans contourner de garde : une réservation `completed` ne retient pas la suppression du bien (lu, `GestesDuBien::refusDeSupprimer()`).
  - Établi comment : lecture, puis test temporaire HTTP avec et sans suppression.
- Piste : relire le bien corbeille comprise dans `assertItemsInScope()`, comme la préparation. Test : bien supprimé, tout ce que la préparation propose se crée ; une pièce d'un autre bailleur reste refusée.
- Mesure (2026-12-23, b93823559, mesureur) : relu `assertItemsInScope()` (relations `booking.property` et `property`, sans corbeille) et `PayoutCalculator` (jointures SQL sur `properties`, corbeille comprise) ; test temporaire (retiré, base de test, charge 7 à 8 sur 8 cœurs), par HTTP, bien en place puis supprimé par `DELETE /api/properties/{id}` (204) → préparation identique dans les deux cas (brut 60 000, commission 6 000, frais 3 800, net 50 200) ; `POST /api/payouts` avec l'acompte et la facture : 201, puis 422 « does not belong to this agency or this landlord » ; bien supprimé, l'acompte seul rend 422, un loyer avec la facture 422, le loyer seul 201 ; l'acompte cité pour un autre bailleur de l'agence rend 422 dans les deux cas. Le constat tient. Classement : V1, le correctif décide quelles pièces entrent dans un reversement et donc ce qui est versé au bailleur, même si l'accord avec la préparation est la seule option de la piste.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 55 de la liste ; statut précédent : « retenu · à valider — V1 : quelles pièces d’un bien supprimé se reversent au bailleur ».

### Bien ou fiche client supprimés : l'agent parti relit, remplace, partage et supprime les documents qu'il y avait déposés, et l'agence ne les ouvre plus
- Réf : P267.02
- Statut : validé — supprimer le porteur d'un document (bien, bail, réservation, fiche client) ne change pas qui agit dessus : le porteur se lit corbeille comprise en un seul endroit, d'où la policy et la forme SQL tirent l'agence ; l'agent parti est refusé pour lire, déposer une version, partager et supprimer ; l'agence et le bailleur gardent les droits qu'ils avaient ; un porteur réellement absent vaut refus ; tests : chaque geste × porteur supprimé × agent parti, admin, téléverseur en place, bailleur, et parité liste et fiche ; spec : ADR-0138, amendée par la session
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Policies/DocumentPolicy.php:122-141`, `takussan-api/app/Policies/DocumentPolicy.php:274`, `takussan-api/app/Policies/DocumentPolicy.php:300-348`, `takussan-api/app/Policies/DocumentPolicy.php:363`
- Constat :
  - Le porteur en corbeille se lit nul, donc sans agence ; `televerseurGarde()` rend alors vrai au seul titre de téléverseur, en lecture comme en écriture (lu).
  - Porteur en place, agent dont le profil est retiré : lire, déposer une version, partager et supprimer rendent 403, et la liste ne montre pas le document (mesuré, sur un bien et sur une fiche client).
  - Porteur supprimé, même agent : lire 200, déposer une version 201, partager 201, supprimer 204, et le document revient dans `GET /api/documents` (mesuré, sur les deux porteurs).
  - L'admin de l'agence, lui, passe de 200 à 403 en lecture (mesuré, deux porteurs).
  - Le docblock de `restreindreAuTeleverseur()` assume ce choix pour la lecture : « Un porteur supprimé ne retire rien : `view` le juge sans agence » (lu). L'ADR-0138, amendée depuis, dit que supprimer un bien ne change pas qui agit sur ses lignes (lu).
  - P257.02 couvre la pièce d'un état des lieux, P260.04 les liens publics existants : ni l'une ni l'autre ne couvre ces gestes sur un document de bien ou de fiche client. Le bail et la réservation suivent le même code (à vérifier).
  - Établi comment : lecture, puis test temporaire HTTP avec trois comptes, avant et après suppression.
- Piste : lire le porteur corbeille comprise en un seul endroit, d'où `agencyOf()`, `agenceDeLaRegle()` et `reaches()` tirent l'agence, et aligner la forme SQL. À livrer avec P257.02 et P260.04. Test : chaque geste × porteur supprimé × agent parti, admin, téléverseur en place, et parité liste et fiche.
- Mesure (2026-12-23, b93823559, mesureur) : relu `DocumentPolicy` (`televerseurGarde`, `agenceDeLaRegle`, `agencyOf`, `restreindreAuTeleverseur`, toutes par `documentable`, sans corbeille) ; test temporaire (retiré, base de test, charge 7 à 8 sur 8 cœurs), gestes joués par HTTP, porteurs supprimés par le modèle → agent parti, porteur en place : lire, déposer une version, partager et supprimer rendent 403, document hors de sa liste ; porteur supprimé : 200, 201, 201, 204, et document dans sa liste ; l'admin passe de 200 à 403 en lecture ; le téléverseur en place garde 200. Le point « à vérifier » l'est : le bail et la réservation rendent les mêmes codes que le bien et la fiche client. En plus du constat, le bailleur perd aussi la lecture des documents du bien, du bail et de la réservation (200 puis 403). Classement : V3, le correctif change qui lit, partage et supprime des pièces de tiers, et il contredit un choix écrit au docblock de `restreindreAuTeleverseur()` ; à trancher avec P257.02 et P260.04, déjà validées, sur la même cause.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 56 de la liste ; statut précédent : « retenu · à valider — V3 : qui lit et modifie les documents d’un porteur supprimé ».

### Bien supprimé après des travaux rendus : si le locataire conteste, l'intervention repart « en cours » et plus personne ne peut la terminer ni l'annuler
- Réf : P267.03
- Statut : validé — l'équipe de l'agence, le bailleur et le prestataire assigné gardent leurs droits sur l'intervention d'un bien supprimé jusqu'à sa clôture : lire, terminer, annuler, clore, selon les mêmes règles que bien en place ; la contestation du locataire reste permise ; tests : bien supprimé, intervention rendue puis contestée → terminée ou annulée par un acteur en place, agent parti et autre prestataire refusés, parité liste et fiche ; spec : ADR-0138, amendée par la session
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Policies/MaintenanceRequestPolicy.php:122`, `takussan-api/app/Policies/MaintenanceRequestPolicy.php:435`, `takussan-api/app/Observers/PropertyObserver.php:316`, `takussan-api/app/Services/Model/MaintenanceRequestService.php:454`
- Constat :
  - La suppression du bien annule les interventions ouvertes, mais laisse une intervention `completed`, en comptant sur la clôture automatique (lu, P130.03).
  - Bien supprimé, le locataire demandeur garde la contestation : `contest-resolution` rend 200 et le statut passe à `in_progress` (mesuré).
  - Ensuite, l'admin, le bailleur et le prestataire assigné reçoivent 403 à la lecture ; le prestataire 403 pour terminer ; l'admin et le locataire 403 pour annuler (mesuré).
  - Soixante jours plus tard, après `maintenance:auto-close`, elle est toujours `in_progress` : la commande ne prend que les `completed` (mesuré).
  - Même sans contestation, l'admin ne peut plus clore une intervention rendue : 403, contre 200 bien en place (mesuré).
  - Établi comment : lecture, puis test temporaire HTTP, quatre comptes.
- Piste : soit l'équipe, le bailleur et le prestataire gardent leurs droits, bien lu corbeille comprise (règle de l'amendement d'ADR-0138), soit une intervention rendue se clôt à la suppression et la contestation est refusée. Test : bien supprimé, intervention rendue puis contestée → un acteur peut encore la mener à un état final.
- Mesure (2026-12-23, b93823559, mesureur) : relu `respondToResolution`, `actorsOf`, `principalWrites` et `PropertyObserver::cancelOpenMaintenance` (une intervention `completed` est laissée à la clôture automatique) ; test temporaire (retiré, base de test, charge 7 à 8 sur 8 cœurs), par HTTP, bien en place puis supprimé par `DELETE /api/properties/{id}` (204), intervention rendue → bien supprimé, le locataire conteste : 200, statut `in_progress` ; ensuite l'admin, le bailleur et le prestataire reçoivent 403 à la lecture, le prestataire 403 pour terminer, l'admin et le locataire 403 pour annuler ; l'admin qui clôt une intervention rendue passe de 200 à 403. Après 60 jours et `maintenance:auto-close`, la contestée est toujours `in_progress`, une rendue non contestée est `closed`. Témoin, bien en place : les trois lisent (200) et le prestataire termine (200). Le constat tient. `InterventionsLisibles` écrit que le bien supprimé « ferme ses interventions » et que seul le demandeur garde la ligne : la contestation contredit cette prémisse. Classement : V2 et V7, la piste laisse deux options, l'une rouvre des droits à l'équipe, au bailleur et au prestataire, l'autre retire la contestation au locataire.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 57 de la liste ; statut précédent : « retenu · à valider — V2 et V7 : rendre les droits sur le bien supprimé, ou clore à la suppression ».

### Bien supprimé : son bailleur perd ses réservations, et un annonceur sans agence ne peut plus ni refuser ni rembourser
- Réf : P267.04
- Statut : validé — le bailleur garde ses droits sur les réservations de son bien supprimé, avec ou sans agence : lire (liste et fiche), refuser, annuler, rembourser ; la confirmation reste refusée (P267.06) ; un autre bailleur reste refusé ; tests : bailleur et annonceur sans agence × les quatre gestes × bien supprimé ; spec : ADR-0138, amendée par la session
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Policies/BookingPolicy.php:178`, `takussan-api/app/Services/Booking/BookingMoneyAccess.php:32-42`, `takussan-api/app/Services/Lecture/ReservationsLisibles.php:46-64`
- Constat :
  - La branche du bailleur passe par `$booking->property`, nul en corbeille (lu). Le personnel, lui, est jugé sur `bookings.agency_id` et garde ses gestes (lu, mesuré).
  - Bailleur d'une agence, bien supprimé : lire la réservation en attente, la refuser et rembourser l'acompte d'une réservation annulée rendent 403, contre 200 bien en place (mesuré).
  - Bien sans agence, supprimé par son annonceur : refuser et rembourser rendent 403, contre 200 avant (mesuré). Aucun personnel ne peut le faire à sa place ; l'acompte reste noté encaissé.
  - Seule une réservation confirmée retient la suppression : une demande en attente et un acompte d'une réservation close y survivent (lu).
  - Établi comment : lecture, puis test temporaire HTTP.
- Piste : lire le bien corbeille comprise dans la branche du bailleur, en lecture (liste et fiche) et en écriture. Test : bailleur et annonceur sans agence × lire, refuser, annuler, rembourser × bien supprimé ; un autre bailleur reste refusé.
- Mesure (2026-12-23, b93823559, mesureur) : relu `BookingPolicy::landlordOf`, `BookingMoneyAccess::isDirectLandlord` et `ReservationsLisibles` (tous par `property`, sans corbeille) ; test temporaire (retiré, base de test, charge 7 à 8 sur 8 cœurs), par HTTP, bien en place puis supprimé par `DELETE /api/properties/{id}` (204), par l'admin pour le bien d'agence et par l'annonceur pour le bien sans agence → bailleur d'agence comme annonceur sans agence : lire, refuser, annuler et rembourser rendent 200 bien en place, 403 bien supprimé, et leur liste passe de 3 réservations à 0 ; un autre bailleur reste refusé au remboursement (403) dans tous les cas. Le constat tient, et il est plus large : l'annulation, que le constat ne citait pas, est perdue aussi. Classement : V2, le correctif rouvre des écritures au bailleur sur un bien supprimé, et V1, l'une d'elles est un remboursement ; l'amendement d'ADR-0138 du 2026-12-23 énonce la règle générale, mais ne nomme que la visite et l'état des lieux.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 58 de la liste ; statut précédent : « retenu · à valider — V2 et V1 : gestes et remboursement du bailleur sur un bien supprimé ».

### Envoyer en signature le bail d'un bien supprimé rend une erreur 500, et la signature sur papier l'active sans rien dire
- Réf : P267.05
- Statut : validé — envoyer ou renvoyer en signature un bail dont le bien est supprimé (ou absent) est refusé par `422 lease_signature.property_deleted`, avant le rendu du contrat et rejugé sous le verrou du bien : le bail garde son statut, rien n'est figé, aucune candidature n'est close, aucun avis ne part ; la fiche du bail n'offre plus ce geste dans ce cas ; message, en `fr` : « Le bien de ce bail a été supprimé : le bail ne peut plus être envoyé en signature. Créez un nouveau bail sur un bien de l'agence. », en `en` : « This lease's property has been deleted: the lease can no longer be sent for signature. Create a new lease on one of the agency's properties. », et le texte français en `wo` ; tests : bien supprimé, bail en brouillon puis en attente de signature → 422 et bail inchangé, geste non offert ; bien en place → 200 ; la signature sur papier d'un bail en brouillon dont le bien est supprimé est refusée de même, par le même code et le même message, et le bail reste en brouillon ; supprimer un bien dont un bail est actif ou en attente de signature est refusé (422 `property.has_open_lease`), ce qui ferme aussi la signature par code d'un contrat déjà envoyé ; message, en `fr` : « Ce bien porte un bail en cours ou en signature : il ne peut pas être supprimé. », en `en` : « This property has an active lease or one awaiting signature: it cannot be deleted. », et le texte français en `wo` ; si une règle existante refuse déjà une partie de ces cas, la compléter et garder son code ; un contrat déjà envoyé dont le bien est supprimé ne se signe plus par code, même refus `lease_signature.property_deleted` ; tests : bail actif, en signature → 422 et bien en place, bail terminé ou brouillon → suppression permise
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Lease/LeaseSignatureService.php:287-302` (`renderContract()`), `takussan-api/resources/views/pdf/leases/contract.blade.php:81`, `takussan-api/app/Services/Model/LeaseService.php:266`
- Constat :
  - Bail en brouillon, bien supprimé : `POST /api/leases/{id}/signature-request` rend 500, « Attempt to read property "id" on null » dans `contract.blade.php` ; le bail reste `draft` (mesuré). Bien en place : 200.
  - TCK-1250 (P130.02) a fait lire le bien supprimé au téléchargement du contrat ; le rendu fait à l'envoi en signature passe encore `$lease->property` (lu).
  - Même bail, `POST /api/leases/{id}/activate` avec le contrat papier : 200, le bail devient `active` sur un bien supprimé (mesuré).
  - Le renouvellement, lui, refuse par `422 lease.renewal_property_deleted` (mesuré) : la règle existe pour un geste voisin.
  - Établi comment : lecture, puis test temporaire HTTP, exception lue sans le gestionnaire d'erreurs.
- Piste : refuser l'envoi en signature et la signature papier d'un bail dont le bien est supprimé par un 422, comme le renouvellement. Test : les deux gestes, bien supprimé → 422 et bail toujours en brouillon.
- Mesure (2026-12-23, b93823559, mesureur) : relu `renderContract()` (`$lease->property`), `contract.blade.php:81`, `signOnPaper()` (aucun contrôle du bien) et `LeaseRenewalService::guardParties()` (422 `lease.renewal_property_deleted`) ; test temporaire (retiré, base de test, charge 7 à 8 sur 8 cœurs), par HTTP, bien en place puis supprimé par `DELETE /api/properties/{id}` (204), bail en brouillon → `signature-request` : 200 puis 500, « Attempt to read property "id" on null » dans `contract.blade.php`, bail resté `draft` ; `activate` avec le contrat papier : 200 dans les deux cas, et le bail devient `active` sur le bien supprimé. Le refus du renouvellement est lu, non rejoué. Le constat tient. Classement : V7, refuser la signature papier retire un geste qui passe aujourd'hui, avec un message neuf ; la règle n'est écrite que pour le renouvellement, et l'autre voie (rendre le contrat du bien supprimé, comme TCK-1250) supprimerait aussi le 500.
- Mesure (2026-12-23, c458e09d4, delegue) : relu l'entrée et la `Mesure` du mesureur, `LeaseSignatureService::request()` (rend le contrat avant toute garde sur le bien, pour un brouillon comme pour un renvoi), `signOnPaper()`, `GestesDuBail::signatureDemandable()` (statut seul, donc le geste est offert), `LeaseRenewalService::guardParties()`, TCK-2753 r0, ADR-0108 et ADR-0042 § 6 ; `grep` des décisions `porteur (` et de l'angle 130 → le refus d'engager un bail sur un bien supprimé est écrit et livré pour le renouvellement (TCK-2753), rien ne l'écrit pour la voie papier, et le refus de supprimer un bien sous bail est laissé au porteur (P130.02). Délégation : V7, seul l'envoi en signature est validé : il échoue déjà toujours en 500, le 422 ne retire donc aucun geste qui passe, il suit la règle du renouvellement et se défait en un commit ; la voie papier passe aujourd'hui et enregistre un contrat peut-être déjà signé par les parties, elle reste au porteur (recommandation : la refuser de même pour un brouillon, avec le même message).
- Mesure (2026-12-23, c458e09d4, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; la décision du délégué est reprise entière, avec sa recommandation pour la voie papier ; statut précédent : « validé (délégué), avec un reste : la signature sur papier d'un bail dont le bien est supprimé, la signature par code d'un contrat déjà envoyé avant la suppression, et le refus de supprimer un bien qui porte un bail ouvert (reste de P130.02), au porteur ».
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 59 de la liste ; statut précédent : « validé, avec un reste : la signature par code d'un contrat déjà envoyé avant la suppression, et le refus de supprimer un bien qui porte un bail ouvert (reste de P130.02), au porteur ».

### Une demande en attente sur un bien supprimé se confirme et s'encaisse encore
- Réf : P267.06
- Statut : validé — la confirmation d'une demande dont le bien est supprimé est refusée par `422 booking.property_deleted`, posé dans `conflitALaConfirmation()`, ce qui couvre l'agence, la contre-offre acceptée par le client (l'offre reste en attente) et l'aptitude `confirm` ; le refus et l'annulation restent permis au personnel ; message, en `fr` : « Ce bien a été supprimé : la demande ne peut plus être acceptée. Refusez-la pour prévenir le client. », en `en` : « This property has been deleted: the request can no longer be accepted. Decline it to let the client know. », et le texte français en `wo` ; au client, l'écran dit seulement que le bien n'est plus disponible ; à la suppression d'un bien, l'écran dit combien de demandes en attente il porte, sans bloquer ; tests : confirmation et contre-offre → 422, refus et annulation → 200, bien en place inchangé ; le client ne peut plus payer un séjour en attente dont le bien est supprimé : l'ouverture du paiement est refusée par `422 booking.property_deleted` et l'écran n'offre plus le geste ; un paiement déjà parti chez l'opérateur suit la règle existante, sans perte d'encaissement ; test : bien supprimé → 422 et aucun paiement ouvert, bien en place inchangé
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Model/BookingService.php:300`, `takussan-api/app/Services/Booking/GestesDeLaReservation.php:307-329`, `takussan-api/app/Services/Property/GestesDuBien.php:75-88`
- Constat :
  - Un bien à réservation confirmée ne se supprime pas (P130.04), mais ses demandes en attente survivent à la suppression (lu).
  - Bien supprimé, l'admin de l'agence confirme une telle demande : 200, statut `confirmed` ; puis il y enregistre un acompte : 201 (mesuré). L'état que P130.04 interdit s'obtient donc dans l'autre ordre.
  - `conflitALaConfirmation()` juge les nuits, les autres candidatures et les baux, jamais l'existence du bien (lu).
  - L'acceptation d'une contre-offre sur un bien supprimé n'a pas été jouée (à vérifier).
  - Établi comment : lecture, puis test temporaire HTTP.
- Piste : refuser la confirmation par un 422 qui nomme le bien supprimé, et dire à l'agence, au moment de supprimer, combien de demandes en attente il porte. Test : demande en attente, bien supprimé → confirmation 422, refus et annulation toujours possibles.
- Mesure (2026-12-23, b93823559, mesureur) : relu `BookingService::confirm()` (le bien est verrouillé, mais son absence n'est pas jugée), `conflitALaConfirmation()` et `refusDeSupprimer()` (seules les réservations confirmées et les visites à venir retiennent) ; test temporaire (retiré, base de test, charge 7 à 8 sur 8 cœurs), par HTTP, bien en place puis supprimé par `DELETE /api/properties/{id}` (204) → bien supprimé, l'admin confirme la demande en attente : 200, statut `confirmed`, puis enregistre un acompte payé : 201, comme bien en place. Le point « à vérifier » l'est : le client accepte une contre-offre sur un bien supprimé, 200, et l'offre passe `confirmed`. Le constat tient, contre-offre comprise. Classement : V7, le refus et l'avertissement à la suppression sont des comportements visibles et des textes neufs ; aucune règle écrite ne dit ce que devient une demande en attente, et P130.04 a laissé en reste le sort des réservations d'un bien supprimé.
- Mesure (2026-12-23, c458e09d4, delegue) : relu l'entrée et la `Mesure` du mesureur, `BookingService::confirm()`, `BookingCounterOfferService::accept()` (passe par `confirm()`, dans la même transaction), `conflitALaConfirmation()` (lue aussi par `abilities.confirm`), `GestesDuBien::refusDeSupprimer()`, `refusDuPaiementDuClient()` (un séjour en attente se paie sans regard sur le bien) et TCK-1708 → son AC3 laisse exprès supprimer un bien à demande `pending`, et son hors périmètre laisse au porteur le sort des réservations ; aucune décision `porteur (` ni règle écrite sur leur confirmation. Recommandation : refuser la confirmation par un `422 booking.property_deleted` posé dans `conflitALaConfirmation()`, ce qui couvre d'un coup l'agence, la contre-offre acceptée par le client (annulée avec la transaction, l'offre reste en attente) et le bouton « Accepter », le refus et l'annulation restant permis au personnel ; message : « Ce bien a été supprimé : la demande ne peut plus être acceptée. Refusez-la pour prévenir le client. » ; et, à la suppression, dire le nombre de demandes en attente sans la bloquer ; parce que P130.04 interdit déjà l'état obtenu (réservation confirmée sur un bien supprimé). Non validé : ce refus retire un geste qui passe aujourd'hui et touche la demande d'un client. À trancher : le refus seul ou avec l'avertissement, et si le client peut encore payer un séjour en attente sur un bien supprimé (lu, non joué ; V1, réservé au porteur) ; à livrer avec P267.04, sans quoi l'annonceur sans agence ne peut pas refuser la demande.
- Mesure (2026-12-23, c458e09d4, humain) : validé par la session, sur la délégation que le porteur lui a donnée le 2026-12-23 ; la recommandation du délégué, refus et avertissement ; le paiement du client touche à l'argent ; statut précédent : « retenu · à valider — V7 : refuser la confirmation sur un bien supprimé, et prévenir à la suppression ».
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 60 de la liste ; statut précédent : « validé, avec un reste : le paiement par le client d'un séjour en attente sur un bien supprimé (V1), au porteur ».

### Petites améliorations : réponse à un avis, documents internes, équipe d'un groupe
- Réf : P267.07
- Statut : validé — les trois points : la réponse à l'avis (écrire, retirer) se juge sur `reviews.agency_id` quand le bien est supprimé ; un document interne d'une fiche client supprimée garde ses lecteurs d'avant, avec P267.02, l'agent parti refusé ; le groupe de messagerie lit l'agence du bien corbeille comprise ; tests : chaque point, supprimé et en place, et un compte d'une autre agence refusé ; spec : ADR-0138, amendée par la session
- Gravité : 🟢 amélioration
- Où : `takussan-api/app/Policies/ReviewPolicy.php:79-93`, `takussan-api/app/Policies/DocumentPolicy.php:206-225`, `takussan-api/app/Services/Messaging/MessagingReach.php:372-380`
- Constat :
  - **Avis.** Bien supprimé, l'admin de l'agence reçoit 403 pour répondre à l'avis comme pour retirer sa réponse, contre 200 avant (mesuré). La modération et la suppression de l'avis se jugent sur `reviews.agency_id` et ne dépendent pas du bien (lu).
  - **Document interne.** Fiche client supprimée, un document interne n'est plus lisible par personne dans l'agence, téléverseur en place compris : 403, contre 200 avant (mesuré). Le docblock de la forme SQL écrit « fiche (non supprimée) » : le choix semble voulu, mais rien ne dit ce que devient la pièce.
  - **Groupe de messagerie.** L'agence du contexte se lit par `$conversation->property?->agency_id` : pour un groupe sur un bien supprimé, la règle « l'équipe de l'agence du bien » n'ouvre plus personne (lu ; effet à vérifier).
  - Établi comment : lecture, et test temporaire HTTP pour les deux premiers.
- Piste : juger la réponse à l'avis sur `reviews.agency_id` quand le bien est supprimé ; écrire le sort des documents internes d'une fiche supprimée, avec P267.02 ; lire le bien corbeille comprise pour le contexte du groupe.
- Mesure (2026-12-23, b93823559, mesureur) : relu `ReviewPolicy::reply` (par `reviewable`), `readsInternalOf` et `MessagingReach::contextAgencyId()` ; test temporaire (retiré, base de test, charge 7 à 8 sur 8 cœurs), par HTTP, bien en place puis supprimé par `DELETE /api/properties/{id}` (204) pour l'avis et le groupe, fiche supprimée par le modèle pour le document → avis : l'admin répond et retire sa réponse, 200 et 200 puis 403 et 403 ; document interne : l'admin et le téléverseur en place passent de 200 à 403. Le point « à vérifier » l'est : `MessagingReach::query()`, pour un compte hors de l'agence et un groupe rattaché au bien, propose l'agent de l'agence bien en place, et ne le propose plus bien supprimé. Les trois points tiennent. Classement : V2, la réponse à l'avis et l'équipe du groupe rouvrent un droit, et V3, le sort d'une pièce interne d'une fiche client supprimée n'est écrit nulle part.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 61 de la liste ; statut précédent : « retenu · à valider — V2 et V3 : réponse à l’avis, pièce interne d’une fiche supprimée, équipe d’un groupe ».

## Angle 268 — Sommes d'argent qui ignorent la devise

*Exploré le 2026-12-23 sur `pre-dev` e1eb88eb4, par l'explorateur, sans sous-agent. Les chiffres viennent de tests temporaires par HTTP ou par le service (retirés, base de test, charge 7 à 10 sur 8 cœurs), taux de l'agence 8 %, baux à 10 %. En base de développement, tout est en XOF (344 baux, 582 biens, 302 réservations, 74 factures, 4 agences) : ces défauts ne s'y voient pas, et le nombre d'agences concernées ailleurs n'est pas mesuré. Le registre, la synthèse financière et la balance âgée sont couverts par P258.03, non repris. Vus sains : `PaymentSupervisionService`, `PlatformPayoutService` (refuse le mélange) et le relevé des factures du prestataire groupent ou refusent par devise.*

### Un seul loyer encaissé en euros rend la liste des bailleurs illisible pour toute l'agence
- Réf : P268.01
- Statut : validé — la lecture se sépare de la garde d'écriture : le relevé, le carnet des bailleurs, la fiche, la préparation et l'écran de départ rendent un total par devise, celle de l'agence d'abord, sans conversion ni addition entre devises ; un départ n'est soldé que si chaque devise l'est ; `payout.mixed_currencies` ne reste qu'à la création d'un reversement ; tests : un loyer en EUR encaissé → ces lectures rendent 200, les totaux en XOF inchangés ; spec : ADR-0039, amendée par la session
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Payout/PayoutCalculator.php:480-494`, `takussan-api/app/Services/Payout/OwnerStatementService.php:192,248-257`, `takussan-api/app/Services/Owners/OwnerDirectory.php:262-280,336-345`, `takussan-api/app/Services/Owners/OwnerDeparture.php:62`
- Constat :
  - `currencyOf()` lève 422 `payout.mixed_currencies` dès qu'une pièce n'est pas dans la devise de l'agence. La garde est faite pour un reversement, mais la lecture du relevé passe par le même `compute()` (lu).
  - Agence en XOF, bailleur A en XOF, bailleur B avec un bail en EUR créé par `POST /api/leases` (201). Tant que le loyer de B n'est pas encaissé, tout rend 200. Après `mark-paid` (200), `GET /api/owners` rend 422 à l'admin : la liste entière est perdue, A compris (mesuré).
  - La fiche de B, son relevé (lu par l'admin ou par B lui-même), la préparation de son reversement et l'écran de son départ rendent 422 aussi ; ceux de A restent à 200 (mesuré).
  - La liste échoue parce qu'elle calcule le solde cumulé de tous les bailleurs depuis l'origine : attendre le mois suivant n'y change rien (lu).
  - Établi comment : lecture, puis test temporaire HTTP, avant et après l'encaissement.
- Piste : séparer la lecture de la garde d'écriture. Le relevé et le carnet rendent un total par devise, comme décidé pour P258.03, et le refus ne reste qu'à la création d'un reversement. Garde : un loyer en EUR encaissé chez un bailleur → la liste, la fiche, le relevé et le départ rendent 200.
- Mesure (2026-12-23, 16c8393fe, mesureur) : relu `PayoutCalculator::currencyOf()` et ses lecteurs (`OwnerStatementService::figures()`, `OwnerDirectory::remainingToPayIn()`, `OwnerDeparture::inventory()`) ; test temporaire (retiré, base de test, charge 5 à 9 sur 8 cœurs), par HTTP, bailleur A en XOF, bailleur B avec un bail en EUR créé par `POST /api/leases` (201, `currency` EUR) → avant l'encaissement, tout rend 200 ; après `mark-paid` (200), `GET /api/owners` rend 422 `payout.mixed_currencies`, et encore 422 deux mois plus tard ; pour B, la fiche, le relevé (admin et bailleur), la préparation et l'écran de départ rendent 422 ; pour A, les mêmes lectures restent à 200. Le constat tient en entier. Classement : V1, le relevé et le solde deviendraient des totaux par devise, un calcul de montants ; la décision de P258.03 ne nomme ni le relevé ni le carnet, et ce que juge le départ d'un bailleur à deux soldes reste à choisir.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 63 de la liste ; statut précédent : « retenu · à valider — V1 : total par devise au relevé et au carnet ».

### Le même loyer en euros arrête l'envoi mensuel des relevés, y compris pour les autres agences
- Réf : P268.02
- Statut : retenu · autonome
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Console/Commands/Payouts/SendOwnerStatements.php:63-79`, `takussan-api/routes/console.php:236` (`payouts:send-owner-statements`, le 1er du mois à 08:00)
- Constat :
  - La boucle parcourt les bailleurs de toutes les agences et n'isole aucun échec : le 422 de P268.01 y sort en exception (lu).
  - Deux agences, la première avec un loyer en EUR : la commande lève `payout.mixed_currencies`, et aucun relevé n'est figé, pas même celui du bailleur en XOF de l'autre agence (mesuré).
  - Une seconde exécution finit et sert l'autre agence (mesuré), mais saute le bailleur en EUR : sa marque de cache de 40 jours est posée avant le calcul (lu ; son instantané manque toujours, mesuré).
  - La tâche est mensuelle : sans relance à la main, les bailleurs restants n'ont ni avis ni instantané du mois (lu).
  - Établi comment : lecture, puis test temporaire, commande jouée deux fois.
- Piste : isoler chaque bailleur (échec signalé, boucle poursuivie, code de sortie en échec à la fin) et ne garder la marque qu'après un envoi réussi. Garde : un bailleur qui lève au milieu → les autres sont servis, et lui l'est à la relance.
- Mesure (2026-12-23, 16c8393fe, mesureur) : relu `SendOwnerStatements::handle()` (aucun `try` dans la boucle, `Cache::add` posé avant `record()` et `send()`) et sa planification mensuelle ; test temporaire (retiré, base de test, charge 5 à 9 sur 8 cœurs), deux agences, un loyer en EUR dans la première, un loyer en XOF dans l'autre, commande jouée deux fois → premier passage : `ApiError payout.mixed_currencies`, aucun instantané ; second passage : code 0, le bailleur en XOF a son instantané, celui en EUR ne l'a toujours pas, alors que la commande sort en succès. Les bailleurs passés avant l'échec gardent leur avis (lu, l'ordre n'est pas fixé). Le constat tient. Classement : A1, TCK-594 et le docblock de la commande écrivent que chaque bailleur encaissé le mois précédent est avisé ; isoler l'échec, le signaler, rendre la marque et sortir en échec ne change aucun montant ni aucun texte, et `ExecuteScheduledAccountDeletions` isole déjà ainsi. Le relevé en EUR lui-même reste à P268.01.

### Le formulaire de bail offre l'euro et le dollar, mais les loyers d'un tel bail ne se reversent jamais
- Réf : P268.03
- Statut : validé — une agence travaille dans une seule devise : créer ou modifier un bail dans une autre devise que celle de son agence (celle du bien, sans agence) est refusé par 422 `lease.currency_mismatch`, et le formulaire ne propose plus de choix de devise ; message, en `fr` : « Le bail doit être dans la devise de l'agence. », en `en` : « The lease must be in the agency's currency. », et le texte français en `wo` ; un bail déjà enregistré dans une autre devise reste lisible et modifiable tant que sa devise ne change pas ; tests : création et modification en EUR dans une agence en XOF → 422, sans devise → celle de l'agence ; spec : `docs/features.md` et ADR-0039, amendée par la session
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Http/Requests/Api/StoreLeaseRequest.php:101`, `takussan-api/app/Services/Payout/PayoutCalculator.php:480-494`, `takussan-web/src/components/leases/CreateLeaseForm.tsx:1228-1233`
- Constat :
  - Le formulaire garde un choix de devise, et l'API accepte toute valeur de `Currency`, sans la comparer au bien ni à l'agence (lu). La réservation, elle, refuse une devise autre que celle du bien (lu, `BookingService.php:239,267`).
  - Bail en EUR dans une agence en XOF, loyer encaissé : `POST /api/payouts` avec cette seule pièce rend 422 « ne mélange pas deux devises », alors qu'il n'y en a qu'une. Celui du bailleur en XOF rend 201 (mesuré).
  - Le reversement prend toujours la devise de l'agence : il n'existe pas d'autre voie pour ce loyer (lu). Le bien, lui, est toujours enregistré en XOF (lu, `StorePropertyRequest.php:166`, TCK-633).
  - Établi comment : lecture, puis test temporaire HTTP.
- Piste : deux voies, au choix du porteur. Refuser à la création un bail dont la devise n'est pas celle de l'agence, ou accepter un reversement dont toutes les pièces partagent une même devise, quelle qu'elle soit. Garde : le bail accepté est reversable, ou il est refusé.
- Mesure (2026-12-23, 16c8393fe, mesureur) : relu `StoreLeaseRequest` (`Rule::enum(Currency::class)` seul), `CreateLeaseForm.tsx` (le choix XOF, EUR, USD, XAF est affiché), `currencyOf()` et le contrôle de devise de `BookingService` ; test temporaire (retiré, base de test, charge 5 à 9 sur 8 cœurs), par HTTP, bail en EUR créé par l'API dans une agence en XOF (201), loyer encaissé → `POST /api/payouts` avec cette seule pièce : 422 `payout.mixed_currencies` ; le loyer en XOF d'un autre bailleur : 201. Le constat tient, message inexact compris. Classement : V1, accepter un reversement dans une autre devise écrit de l'argent, et V7, refuser le bail retire un choix visible ; la piste propose les deux voies. TCK-084 écrit qu'un loyer reste dans sa devise jusqu'au reversement, mais pour une agence elle-même dans cette devise.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 62 de la liste ; statut précédent : « retenu · à valider — V1 et V7 : refuser le bail hors devise, ou reverser dans sa devise ».

### Passer une agence en euros bloque ses relevés et ses reversements, et affiche ses anciens francs en euros
- Réf : P268.04
- Statut : validé — tant que les biens se publient en francs CFA, la devise d'une agence ne se change plus : `PATCH` vers une autre devise → 422 `agency.currency_locked`, la même valeur renvoyée passe ; la fiche montre la devise sans la proposer au choix, et la phrase « Le changement de devise ne s'applique qu'aux nouveaux biens… » disparaît ; message, en `fr` : « La devise de l'agence ne peut pas être changée. », en `en` : « The agency's currency cannot be changed. », et le texte français en `wo` ; tests : avec et sans pièce d'argent → refus, relevé toujours lisible ; spec : `docs/features.md` et ADR-0039, amendée par la session
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Http/Requests/AgencyUpdateRequest.php:114`, `takussan-api/app/Services/Payout/PayoutCalculator.php:480-494`, `takussan-api/app/Services/Reporting/FinanceSummaryService.php:73`, `takussan-api/app/Services/Model/LeaseService.php:106`, `takussan-api/app/Http/Requests/Api/StorePropertyRequest.php:166`, `takussan-web/src/components/admin-agency/fiche/SectionFacturation.tsx:92-109`
- Constat :
  - La fiche d'agence offre XOF, EUR et USD. `PATCH` vers EUR rend 200 malgré un loyer de 600 000 XOF déjà encaissé (mesuré).
  - Aussitôt, la liste des bailleurs, le relevé (côté agence et côté bailleur) et la création du reversement rendent 422 `payout.mixed_currencies` (mesuré).
  - La synthèse financière rend `currency: EUR` et `collected.amount: 600000` : 600 000 F deviennent 600 000 € (mesuré). Le seuil d'approbation de 500 000 garde aussi son nombre (mesuré).
  - L'écran promet : « Le changement de devise ne s'applique qu'aux nouveaux biens, baux et paiements » (lu, `fr.json:2423`). Or un bien créé ensuite avec `currency: EUR` est enregistré en XOF, et un bail créé sans devise naît en XOF ; `leases/defaults` propose XOF (mesuré). L'agence en euros continue donc de produire des pièces qu'elle ne peut pas reverser.
  - Établi comment : lecture, puis test temporaire HTTP.
- Piste : tant que les biens se publient en francs CFA (TCK-633, `docs/features.md:86`), refuser ou retirer le changement de devise d'une agence qui a des pièces d'argent, et corriger la phrase de l'écran. Garde : agence avec un loyer encaissé, changement de devise → refus nommé, relevé toujours lisible.
- Mesure (2026-12-23, 16c8393fe, mesureur) : relu `AgencyUpdateRequest` (`supportedCurrencies()`, sans regard sur les pièces), `FinanceSummaryService`, `LeaseService::attributsDuBien()` (`?? 'XOF'`), `StorePropertyRequest::prepareForValidation()`, `SectionFacturation.tsx` et `fr.json:2423` ; test temporaire (retiré, base de test, charge 5 à 9 sur 8 cœurs), par HTTP, loyer de 600 000 XOF encaissé puis `PATCH` de l'agence vers EUR → 200 ; la liste des bailleurs, le relevé (admin et bailleur) et `POST /api/payouts` rendent 422 `payout.mixed_currencies` ; la synthèse rend `currency` EUR et 600 000 encaissés ; le seuil reste à 500 000 ; un bien créé ensuite avec `currency: EUR` naît en XOF (201), un bail sans devise naît en XOF (201), `leases/defaults` propose XOF. Le constat tient en entier. Classement : V7, le refus ou le retrait et la phrase de l'écran sont des choix de produit, contre `docs/features.md:1034` et TCK-084, qui font de la devise un réglage de l'agence ; V1 pour les montants relus dans l'autre devise.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 62 de la liste ; statut précédent : « retenu · à valider — V7 et V1 : refuser ou retirer le changement de devise d’une agence ».

### Le seuil d'approbation compare des euros à des francs : 3 000 € sortent sans second regard
- Réf : P268.05
- Statut : validé — dès qu'une agence a posé un seuil, toute sortie d'argent dans une autre devise que la sienne demande une approbation, quel que soit son montant (caution et facture de prestataire comprises) ; le cumul des 27 jours ne compte que la devise de l'agence ; sans seuil, rien ne change ; tests : caution et facture en EUR sous un seuil en XOF → `awaiting_approval`, cumul en XOF inchangé ; spec : ADR-0039, amendée par la session
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Payout/PayoutApprovalRule.php:35-69`, `takussan-api/app/Services/Lease/DepositRefundService.php:138-143`, `takussan-api/app/Services/Model/PayoutService.php:176-191`
- Constat :
  - `requiresApproval()` ne reçoit pas la devise, et le cumul des 27 jours somme `net_amount` toutes devises mêlées (lu). Un reversement de 3 000 EUR ajoute 3 000 au cumul (mesuré).
  - Seuil à 500 000, agence en XOF : rendre une caution de 1 967 000 XOF crée un reversement `awaiting_approval` ; rendre 3 000 EUR, soit à peu près la même somme, le crée `pending`, sans approbation (mesuré).
  - Le reversement au bailleur n'est pas touché : il est refusé hors devise (P268.03). La facture d'un prestataire passe par la même règle avec sa propre devise (lu, non joué).
  - Établi comment : lecture, puis test temporaire HTTP sur la restitution de caution.
- Piste : sans conversion, une sortie dans une autre devise que celle de l'agence demande toujours une approbation quand un seuil existe, et le cumul ne compte que la devise du seuil. Garde : caution en EUR sous un seuil en XOF → `awaiting_approval`.
- Mesure (2026-12-23, 16c8393fe, mesureur) : relu `PayoutApprovalRule` (ni `requiresApproval()` ni `unapprovedRecentNet()` ne lisent la devise), `DepositRefundService` et `PayoutService::createForBill()` ; test temporaire (retiré, base de test, charge 5 à 9 sur 8 cœurs), par HTTP, agence en XOF, seuil à 500 000, bail terminé → caution de 1 967 000 XOF : reversement `awaiting_approval` ; caution de 3 000 EUR : `pending`, et le cumul du locataire passe à 3 000. Le point « non joué » l'est : une facture de prestataire de 3 000 EUR, payée par `POST /api/service-provider-bills/{id}/pay`, crée aussi un reversement `pending` en EUR. Le constat tient, facture comprise. Classement : V1, la règle décide de ce qui sort sans second regard ; ADR-0039 § 4 ne dit rien d'une autre devise que celle de l'agence.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 63 de la liste ; statut précédent : « retenu · à valider — V1 : seuil d’approbation d’une sortie dans une autre devise ».

### Les tableaux de bord additionnent euros et francs, et la console plateforme aussi
- Réf : P268.06
- Statut : validé — la forme de P258.03 s'étend aux tableaux de bord de l'agence et du bailleur et à la console : un total par devise, celle de l'agence d'abord, sans conversion ; un taux se calcule par devise, celui de la devise de l'agence est affiché ; le budget de requêtes de l'accueil est tenu ; tests : un loyer en EUR ne change aucun total en XOF, ni les cautions, ni les séries, ni le net reversé
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Dashboard/PortfolioMetrics.php:302-560`, `takussan-api/app/Services/Dashboard/DashboardOwnerService.php:74,209-215`, `takussan-api/app/Services/Dashboard/AgencyRevenue.php:28-47`, `takussan-api/app/Services/Reporting/PlatformMetricsSnapshotter.php:43-88`
- Constat :
  - Aucune de ces sommes ne lit la devise, et les réponses `finance` n'en rendent aucune (lu ; clés de réponse vues au test).
  - Agence avec 100 000 XOF et 1 000 EUR encaissés : `revenue_month` vaut 101 000. Un impayé de 50 000 XOF et un de 700 EUR donnent `overdue_amount` 50 700, et le taux d'impayés est calculé sur ces sommes mêlées (mesuré).
  - Tableau du bailleur dont le seul bail est en EUR : `cashflow_month` 1 000 et `expected_monthly` 1 000, sans devise (mesuré).
  - `revenue_30d` de la console vaut 101 000, et l'encaissé de la plateforme 101 000 (mesuré).
  - Cautions détenues, séries mensuelles et net reversé suivent la même forme (lu, non joué).
  - La décision de P258.03 nomme le registre et la synthèse, pas ces tableaux (lu).
  - Établi comment : lecture, puis test temporaire HTTP et appel des services.
- Piste : étendre la décision de P258.03 à ces sommes, par une forme commune (un total par devise, celle de l'agence d'abord), sans dépasser le budget de requêtes de l'accueil. Garde : un loyer en EUR ne change aucun total en XOF.
- Mesure (2026-12-23, 16c8393fe, mesureur) : relu `PortfolioMetrics`, `DashboardOwnerService`, `AgencyRevenue` et `PlatformMetricsSnapshotter` (aucune somme ne lit la devise) ; test temporaire (retiré, base de test, charge 5 à 9 sur 8 cœurs), 100 000 XOF et 1 000 EUR encaissés, impayés de 50 000 XOF et 700 EUR → accueil de l'agence : `revenue_month` 101 000, `overdue_amount` 50 700, `unpaid_rate_percent` 14,33 sur ces sommes mêlées, aucune devise rendue ; bailleur au seul bail en EUR : `cashflow_month` et `expected_monthly` 1 000, sans devise ; `revenue_30d` 101 000 et encaissé de la plateforme 101 000. Deux points « non joués » le sont : cautions de 200 000 XOF et 2 000 EUR, `deposits_held` 202 000 ; versés de 90 000 XOF et 900 EUR, `net_paid_out_month` 90 900. Les séries mensuelles restent lues, non jouées. Le constat tient. Classement : V1, calcul de montants ; la décision de P258.03 ne nomme pas ces tableaux, et la place des autres devises, comme un taux d'impayés à deux devises, reste à choisir.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 63 de la liste ; statut précédent : « retenu · à valider — V1 : totaux par devise aux tableaux de bord et à la console ».

### Les commissions dues à un agent mêlent les devises, du relevé au rapport d'équipe
- Réf : P268.07
- Statut : validé — les commissions dues, gagnées et payées se rendent par devise dans le résumé, le relevé, le rapport d'équipe et le tableau de l'agent ; payer ensemble des lignes de deux devises est refusé (422 `commission.mixed_currencies`), rien n'est payé ; message, en `fr` : « Ces commissions sont dans des devises différentes : payez-les séparément. », en `en` : « These commissions are in different currencies: pay them separately. », et le texte français en `wo` ; tests : une ligne en EUR ne change pas le dû en XOF, paiement mêlé → 422 et lignes inchangées
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Commission/CommissionSummaryService.php:34-43`, `takussan-api/app/Http/Controllers/Api/CommissionEntryController.php:36-40`, `takussan-api/app/Services/Reporting/TeamPerformanceService.php:92-99,140-144`, `takussan-api/app/Services/Commission/CommissionLedgerService.php:248-267`, `takussan-web/src/components/commissions/Payer.tsx:114`
- Constat :
  - Chaque ligne du grand livre porte la devise de son bail (lu). Le docblock du résumé justifie la somme par « une agence travaille en une devise », ce que l'API n'impose pas (P268.03).
  - Un agent avec 60 000 XOF et 300 EUR dus : `meta.totals.due`, `due_amount` du résumé et `commissions_earned` de l'équipe valent 60 300 (mesuré).
  - Payer plusieurs lignes d'un coup annonce à l'agent la somme mêlée, dans la devise de la première ligne ; l'écran de paiement prend aussi la devise de la première ligne (lu, non joué).
  - Même somme sans devise dans `TeamMemberSummary.php:54` et `DashboardAgentService.php:153,354` (lu).
  - Établi comment : lecture, puis test temporaire HTTP.
- Piste : grouper par devise dans le résumé, le relevé et le rapport d'équipe, et refuser ou séparer un paiement groupé à deux devises. Garde : une ligne en EUR ne change pas le dû en XOF.
- Mesure (2026-12-23, 16c8393fe, mesureur) : relu `CommissionSummaryService`, `CommissionEntryController::index()`, `TeamPerformanceService`, `CommissionLedgerService::notifyPaid()`, `TeamMemberSummary`, `DashboardAgentService` et `Payer.tsx` (devise de la première ligne) ; test temporaire (retiré, base de test, charge 5 à 9 sur 8 cœurs), par HTTP, un agent avec 60 000 XOF et 300 EUR dus → `meta.totals.due`, `due_amount` et `commissions_earned` de l'équipe valent 60 300. Le point « non joué » l'est côté API : `POST /api/commissions/settle` sur les deux lignes rend 200, et l'avis `commission.paid` porte 60 300 XOF. L'écran de paiement et les sommes de `TeamMemberSummary` et de `DashboardAgentService` restent lus. Le constat tient. Classement : V1, calcul de montants dus, et le sort d'un paiement groupé à deux devises (refuser ou séparer) est à choisir.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 63 de la liste ; statut précédent : « retenu · à valider — V1 : commissions dues par devise, et paiement groupé à deux devises ».

### Le résumé du lundi et le bilan des travaux disent au bailleur « XOF » pour des euros
- Réf : P268.08
- Statut : validé — le résumé du lundi et le bilan des travaux lisent la devise sur les pièces et rendent un montant par devise ; dans le message, les montants se suivent dans la même variable (« 100 000 F et 1 000 € »), le gabarit ne change pas ; tests : devises mêlées, et facture seule en EUR → EUR
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Services/Owners/ResumeDuLundi.php:157-190`, `takussan-api/app/Http/Controllers/Api/OwnerMaintenanceSummaryController.php:51-77`
- Constat :
  - Le résumé du lundi somme les loyers et prend `max(currency)`, la dernière par ordre alphabétique. Pour 100 000 XOF et 1 000 EUR encaissés, il annonce 101 000 XOF (mesuré). Ce montant part par e-mail ou par WhatsApp.
  - Le bilan des travaux rend `currency: 'XOF'` écrit en dur : une facture de 250 EUR à la charge du bailleur y est rendue 250 XOF (mesuré).
  - La devise d'une facture d'intervention est celle du bail, sinon celle de l'agence (lu, `MaintenanceQuoteWorkflow.php:319-329`) : une facture en EUR est donc un cas prévu.
  - Établi comment : lecture, puis test temporaire (service du résumé, HTTP pour le bilan).
- Piste : grouper par devise dans les deux, et rendre la devise lue sur les pièces. Garde : un bailleur dont la seule facture est en EUR lit EUR.
- Mesure (2026-12-23, 16c8393fe, mesureur) : relu `ResumeDuLundi::contenu()` (`max(currency)`), `OwnerMaintenanceSummaryController` (`'currency' => 'XOF'` en dur) et `MaintenanceQuoteWorkflow::resolveCurrency()` ; test temporaire (retiré, base de test, charge 5 à 9 sur 8 cœurs) → 100 000 XOF et 1 000 EUR encaissés : le résumé rend 101 000 XOF ; un bailleur dont tous les loyers sont en EUR y lit bien 1 000 EUR, le défaut ne vaut donc que pour des devises mêlées ; bilan des travaux par HTTP, une seule facture de 250 EUR à sa charge : `charged_amount` 250, `currency` XOF, même sans mélange. Le constat tient, avec cette précision. Classement : V1, calcul de montants, et V7, le résumé part dans un gabarit de message à un seul montant : la forme à deux devises est à choisir.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 63 de la liste ; statut précédent : « retenu · à valider — V1 et V7 : montants par devise au résumé du lundi et au bilan des travaux ».

### L'accueil et les rapports affichent tout en francs, quelle que soit la devise de l'agence
- Réf : P268.09
- Statut : validé — l'accueil et les rapports affichent la devise rendue par l'API avec chaque montant, livrés avec P268.06 ; aucun `'XOF'` en dur dans les fichiers cités ni dans ceux que la mesure ajoute ; tests : une réponse en EUR s'affiche en euros, deux devises donnent deux montants
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/accueil/CeMois.tsx:43,52`, `takussan-web/src/components/accueil/admin/AFaireAdmin.tsx:259,416`, `takussan-web/src/components/accueil/bailleur/LoyersDuMois.tsx:66`, `takussan-web/src/components/rapports/TuilesDuRapport.tsx:33,52,60`, `takussan-web/src/components/rapports/ensemble/GraphiquesDuRapport.tsx:74,206`, `takussan-web/src/components/rapports/ensemble/EquipeDuMois.tsx:51`, `takussan-web/src/components/rapports/equipe/EquipeDuRapport.tsx:69,145`
- Constat :
  - Ces écrans passent `'XOF'` en dur au formateur (lu). L'API ne leur rend pas de devise (P268.06) : ils ne peuvent pas faire mieux aujourd'hui.
  - Une agence réglée en EUR lirait donc ses montants en francs à l'accueil, et en euros dans la synthèse financière, qui rend la devise de l'agence (déduit, écran non joué, à vérifier).
  - Établi comment : `grep` de `'XOF'` sous `takussan-web/src/components`, puis lecture de `CeMois.tsx`, `TuilesDuRapport.tsx` et des lignes citées.
- Piste : à faire avec P268.06, en lisant la devise rendue par l'API. Garde : un test d'un de ces écrans pour une agence en EUR.
- Mesure (2026-12-23, 7dfe7dcbb, mesureur) : relu les sept fichiers cités (`'XOF'` en dur à chaque ligne) ; même forme, non citée, dans `GraphiqueDuMois.tsx:70`, `ReglageDesChiffres.tsx:146`, `AlertList.tsx:81` et `ModesDeLaListe.tsx:144` ; test temporaire de rendu (retiré, charge 4 à 7 sur 8 cœurs), mêmes montants, réponses simulées portant `currency: EUR` → `TuilesDuRapport` écrit « 3 k F » et « 700 F », `LoyersDuMois` « 1 k F » et « 700 F », et `TuilesDuMois`, la synthèse financière, « 3 000,00 € » et « 700,00 € ». Le point « à vérifier » l'est donc pour ces trois composants, rendus seuls et non dans la page ; les autres sont lus. Une précision : l'API ne rend pas de devise avec ces chiffres, mais `useAgencyCurrency` sait lire celle de l'agence, et ces écrans ne l'appellent pas ; l'afficher seule mettrait « € » sur des sommes encore mêlées. Le constat tient. Classement : V1, la devise à écrire dépend de la forme des totaux, non tranchée en P268.06 (la décision de P258.03 ne couvre ici que la balance âgée d'`AFaireAdmin`).
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 63 de la liste ; statut précédent : « retenu · à valider — V1 : à trancher avec P268.06, quelle devise ces écrans affichent ».

### Petites améliorations : tuiles d'impayés sans devise
- Réf : P268.10
- Statut : validé — le parc de biens et l'espace du locataire rendent leurs impayés et leurs pénalités par devise, dans la forme de P268.06, rappel du menu « Mon espace » compris ; tests : deux baux en retard, XOF et EUR → deux montants, jamais leur somme
- Gravité : 🟢 amélioration
- Où : `takussan-api/app/Http/Controllers/Api/PropertyPortfolioController.php:76`, `takussan-api/app/Services/Dashboard/DashboardTenantService.php:86-98`
- Constat :
  - **Parc de biens.** `rent_late_amount` somme les loyers en retard de tous les baux visibles, sans devise (lu).
  - **Locataire.** L'impayé et les pénalités à recouvrer sont sommés sur tous ses baux, chez toutes ses agences, sans devise (lu). Les échéances listées à côté portent la leur.
  - Établi comment : lecture seule, aucun de ces deux points n'a été joué.
- Piste : reprendre la forme par devise de P268.06.
- Mesure (2026-12-23, 7dfe7dcbb, mesureur) : relu `PropertyPortfolioController::summary()` et `DashboardTenantService` (aucune somme ne lit la devise) ; test temporaire (retiré, base de test, charge 4 à 7 sur 8 cœurs), par HTTP, deux baux en retard, 50 000 XOF et 700 EUR, pénalités de 5 000 XOF et 70 EUR → `rent_late_amount` 50 700 sans devise ; le locataire des deux baux, dont les fiches sont dans deux agences, lit `overdue_amount` 50 700 et `late_fees_outstanding_amount` 5 070, sans devise, et `GET /api/dashboard/me` rend le même 50 700. Les deux points, non joués jusqu'ici, le sont. À l'écran (lu) : `ModesDeLaListe.tsx:144` écrit le premier en francs, et le rappel du menu « Mon espace » (`useRappelDuPersona.ts:110`) écrit le second sans passer de devise, donc en francs. Le constat tient en entier. Classement : V1, calcul de montants dus, et la forme par devise attend la décision de P268.06, que celle de P258.03 ne nomme pas.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 63 de la liste ; statut précédent : « retenu · à valider — V1 : totaux par devise au parc de biens et chez le locataire, avec P268.06 ».

## Angle 269 — Lectures en échec rendues comme un vide ou un chargement

*Exploré le 2026-12-23 sur `pre-dev` 7dfe7dcbb, par l'explorateur, sans sous-agent. Relevé par le vérificateur de types de TypeScript : tout appel d'un hook qui rend une lecture React Query, sous `src/components` et `src/app`, dont le composant ne lit ni `isError`, ni `error`, ni `status`. Puis lecture des composants les plus lourds de conséquence, et rendu de vingt-huit écrans ou états dans des tests Vitest temporaires (retirés), API en 500, charge 5 à 7 sur 8 cœurs. « Mesuré » veut dire : ce que ces tests ont rendu. Aucun écran n'a été joué dans un navigateur.*

### « Nouveau bail » depuis la fiche d'un bien boucle sans fin quand la lecture des biens échoue
- Réf : P269.01
- Statut : retenu · autonome
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/leases/CreateLeaseForm.tsx:212-219,342`, `takussan-web/src/components/property-dashboard/fiche/BarreDuBien.tsx:109`
- Constat :
  - `CreateLeaseFormDepuisBien` montre un squelette tant que `useLeasePropertyOptions()` est `isLoading`, puis monte `FormulaireDuBail`, qui appelle le même hook, donc la même clé (lu).
  - Une lecture en échec sans donnée est relancée quand un nouvel observateur se monte. Elle redevient `isLoading`, le parent démonte le formulaire, elle échoue, il le remonte, et ainsi de suite (déduit du code et de la mesure qui suit).
  - Mesuré sur 10 s, avec le vrai `createQueryClient()` et une réponse simulée en 50 ms, `propertyId` donné :
    - en 403 : 49 `GET /api/properties`, 48 `GET` du brouillon, 48 `GET /api/customers` ;
    - en 500 : 18, 8 et 8 ;
    - le squelette est resté à l'écran pendant toute la mesure, sans erreur ni « Réessayer ».
  - Témoins : sans `propertyId`, ou avec `customerId` seul, 1 ou 2 requêtes par route, et le formulaire s'affiche (mesuré).
  - Trois liens de la fiche d'un bien y mènent : `BarreDuBien.tsx:109`, `OngletLocation.tsx:193`, `CarteOccupation.tsx:136` (lu).
  - Établi comment : lecture, puis test temporaire hors de `act()`, qui bride la boucle.
- Piste : ne plus démonter le formulaire sur la relecture (garder le premier verdict, ou passer les biens lus au formulaire), et dire l'échec avec « Réessayer ». Garde : un test qui compte les `GET /api/properties` en échec et en refuse plus de deux.
- Mesure (2026-12-23, 693b42b58, mesureur) : relu `CreateLeaseForm.tsx` (le parent et le formulaire lisent tous deux `useLeasePropertyOptions()`) et les trois liens cités ; test Vitest temporaire (retiré, API simulée, charge 6 à 12 sur 8 cœurs), hors de `act()`, vrai `createQueryClient()`, `propertyId` donné, réponse en 50 ms → en 403, 50 `GET /api/properties`, 49 du brouillon et 49 `GET /api/customers` en 7,6 s ; en 500, 9, 4 et 4 en 5,5 s ; squelette seul à chaque relevé, aucune alerte. Témoins : en 500 sans `propertyId`, 2 lectures des biens et le formulaire ; en 200 avec `propertyId`, 1 lecture et le formulaire. Le constat tient en entier. Classement : A1, `docs/design-guidelines.md` prescrit `ErrorState` pour une erreur, le même fichier le fait déjà pour la réservation (`ErreurDeLecture`), et les textes communs existent : aucun choix de produit.

### Quand la lecture de ses moyens de versement échoue, le titulaire qui en ajoute un remplace sans le savoir son moyen par défaut
- Réf : P269.02
- Statut : retenu · autonome
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/profile/PayoutMethodsSection.tsx:55,71,88-97,120,130`, `takussan-api/app/Services/Payout/PayoutMethodService.php:33-44,172-179`, `takussan-api/app/Services/Model/PayoutService.php:792-800`
- Constat :
  - Lecture en 500 : la section écrit « Aucune destination enregistrée. » et ouvre d'emblée le formulaire d'ajout, sans alerte ni « Réessayer » (mesuré).
  - L'ajout envoie alors `is_default: true`, car l'écran calcule `methods.length === 0` (mesuré : corps du `POST /api/me/payout-methods`).
  - L'API obéit : `is_default` reçu à vrai retire le défaut aux autres destinations (lu, `clearOtherDefaults`). Sans ce champ, elle ne poserait le défaut que si le titulaire n'a aucune destination (lu, l. 38).
  - La destination neuve n'est pas vérifiée. Un reversement créé ensuite sans destination citée n'en prend plus aucune : seule la destination par défaut **vérifiée** est prise (lu, `defaultVerifiedDestination`).
  - Établi comment : test temporaire pour l'écran et le corps envoyé, lecture pour l'API. La chaîne complète n'a pas été jouée.
- Piste : dire l'erreur avec « Réessayer » et ne pas ouvrir l'ajout sans liste lue ; ne plus envoyer `is_default` à l'ajout, l'API sachant déjà le décider. Garde : lecture en 500, aucun « Aucune destination » et aucun `is_default: true` envoyé.
- Mesure (2026-12-23, 693b42b58, mesureur) : relu `PayoutMethodsSection.tsx`, `PayoutMethodService::create()` et `PayoutService` ; test Vitest temporaire (retiré, API simulée, charge 6 à 12 sur 8 cœurs), liste en 500 → « Aucune destination enregistrée. », formulaire ouvert, aucune alerte, et l'ajout envoie `is_default: true`. Chaîne de l'API, non jouée jusqu'ici, jouée par un test temporaire (retiré, base de test), titulaire avec une destination par défaut vérifiée : ajout avec `is_default: true` → l'ancienne perd le défaut, la neuve le prend sans être vérifiée, et le reversement créé ensuite a `payout_method_id` nul ; même ajout sans ce champ → l'ancienne garde le défaut et le reversement la prend. Une nuance : le titulaire est avisé de l'ajout (`PayoutMethodAdded`), pas du défaut perdu. Le constat tient. Classement : A1, le défaut revient à la première destination seulement (`PayoutMethodService::create()`, test de l'écran) et le guide de design prescrit `ErrorState` ; le correctif se borne à l'écran (dire l'erreur, ne pas ouvrir l'ajout sans liste lue), sans toucher ni à l'API ni à un montant.

### L'approbateur d'un reversement lit « Aucune destination n'est prévue » quand la lecture des destinations a échoué, et peut approuver ainsi
- Réf : P269.03
- Statut : validé — tant que les destinations de versement ne sont pas lues (chargement ou échec), « Approuver » est fermé ; sur un échec, l'écran le dit et offre « Réessayer », sans écrire « Aucune destination n'est prévue » ; de même au paiement, pour « aucune destination vérifiée » ; une liste lue et vide garde le texte et l'approbation d'aujourd'hui (espèces, chèque) ; tests : lecture en 500 ou en cours → aucun `POST`, lecture vide → approbation permise
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/payments/PayoutDetailDialog.tsx:114-134,284-330,360-386`, `takussan-api/app/Services/Model/PayoutService.php:210-253`
- Constat :
  - Reversement `awaiting_approval` sans destination citée, `GET /api/payout-methods` en 500 : le choix de la destination disparaît, et l'écran écrit « Aucune destination n'est prévue : une fois approuvé, ce reversement ne se paiera qu'en espèces ou par chèque. » (mesuré).
  - Le bouton « Approuver » reste actif, et le `POST /api/payouts/7/approve` part sans `payout_method_id` (mesuré). Quand la liste est lue, l'écran présélectionne la destination vérifiée (lu, l. 127-132).
  - L'approbation fige la destination, absente comprise (lu, `PayoutService::approve` et le commentaire VERIF-594 N-1).
  - Au paiement, le même échec écrit « Ce bénéficiaire n'a aucune destination vérifiée pour ce moyen » (lu, l. 381-384, non joué).
  - Établi comment : test temporaire, capacités simulées ; l'API a été lue.
- Piste : si la lecture échoue, dire l'erreur avec « Réessayer » et tenir « Approuver » fermé jusqu'à une liste lue. Garde : lecture en 500, aucun `POST` d'approbation possible.
- Mesure (2026-12-23, 693b42b58, mesureur) : relu `PayoutDetailDialog.tsx`, `PayoutService::approve()` et l'ADR-0039 § 4 ; test Vitest temporaire (retiré, API simulée, charge 6 à 12 sur 8 cœurs), `GET /api/payout-methods` en 500 → « Aucune destination n'est prévue : une fois approuvé, ce reversement ne se paiera qu'en espèces ou par chèque. », « Approuver » actif, `POST /api/payouts/7/approve` sans corps ; témoin en 200 : destination vérifiée présélectionnée, corps `payout_method_id: 8`. Le cas du paiement, lu seulement jusqu'ici, est joué : en 500, « Ce bénéficiaire n'a aucune destination vérifiée pour ce moyen : vérifiez-la avant de payer. » Le même texte d'approbation et le même bouton actif valent pendant le chargement (lu : `isLoading` n'est pas regardé à l'approbation). Le constat tient en entier. Classement : V1, l'approbation fige la destination d'un reversement, et fermer ce geste pendant une panne, alors qu'un reversement en espèces s'approuve sans destination, est à accorder.
- Mesure (2026-12-23, 896ebae43, humain) : validé par le porteur le 2026-12-23 (« ok, valide tout selon tes recommandations »), décision 64 de la liste ; statut précédent : « retenu · à valider — V1 : fermer « Approuver » d'un reversement tant que les destinations ne sont pas lues ».

### « Ma journée » de l'agent annonce « Rien de prévu aujourd'hui » quand ses lectures ont échoué
- Réf : P269.04
- Statut : retenu · autonome
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/journee/MaJournee.tsx:82-89,115-123,134,148-158,199,239`
- Constat :
  - `libre` se calcule sur `!isPending` et des comptes à zéro, et une lecture en échec donne ces deux valeurs (lu, l. 115-123).
  - Seules les demandes en 500, le reste vide : « Rien de prévu aujourd'hui. Ni visite, ni tâche, rien à régler. » (mesuré).
  - Toutes les lectures en 500 : le même texte, et « Toute la journée est libre » (mesuré). Le bloc d'erreur « La journée n'a pas pu être chargée » existe (l. 148-158), mais `libre` prend sa place.
  - La bande de la semaine écrit « Libre » sur les sept jours (mesuré).
  - Les comptes rendus à faire (`aClore`) et les demandes en attente ne disent jamais leur échec (lu).
  - Établi comment : tests temporaires.
- Piste : `libre` exige que les quatre lectures aient réussi ; « À régler » et la bande de la semaine disent leur échec. Garde : API en 500, ni « Rien de prévu » ni « Journée libre ».
- Mesure (2026-12-23, 693b42b58, mesureur) : relu `MaJournee.tsx` (`libre` ne regarde que `isPending` et des comptes à zéro) ; test Vitest temporaire (retiré, API simulée, charge 6 à 12 sur 8 cœurs) → tout en 500 : « Rien de prévu aujourd'hui. », « Ni visite, ni tâche, rien à régler », « Toute la journée est libre », « Journée libre », et « Libre » sur les sept jours, aucune alerte ; seules les demandes en 500 : le même écran, identique au témoin où tout répond vide. Le constat tient en entier. Classement : A1, l'écran a déjà son bloc d'erreur et ses textes (`journee.erreur`, `journee.reessayer`), que `libre` masque à tort ; un jour de la semaine non lu n'affiche rien au lieu de « Libre », sans texte neuf.

### Quand les commissions ne se lisent pas, l'écran affirme « 0 F, rien n'est dû » à l'admin et « On vous doit 0 » à l'agent
- Réf : P269.05
- Statut : retenu · autonome
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/commissions/VueAdmin.tsx:145-170,274,326,402,541-542`, `takussan-web/src/components/commissions/VueAgent.tsx:49-56,215-231,259,349`, `takussan-web/src/components/commissions/Payer.tsx:105,147-155`
- Constat :
  - API en 500, vue de l'admin : « 0 F », « rien n'est dû · payé en décembre : 0 F », « 0 agent », « Aucune commission » (mesuré, bureau et téléphone).
  - Vue de l'agent : « On vous doit 0 CFA », « Aucun bail », « Payé cette année 0 F », « Aucun paiement reçu en 2026. » (mesuré, bureau et téléphone).
  - Le dialogue « Solder » écrit « 0 commission due » et « Aucune commission due. » (mesuré). « Confirmer le paiement de 0 F » y est désactivé, sans ligne cochée (lu, l. 118).
  - Aucune alerte ni « Réessayer » dans les cinq rendus (mesuré).
  - C'est le défaut de P258.05 (« Argent »), corrigé depuis, sur un écran voisin.
  - Établi comment : tests temporaires.
- Piste : reprendre la forme de TCK-3138 (`PointDuMois`) : chaque bloc dit son erreur avec « Réessayer », et aucun montant ne s'affiche sans réponse. Garde : le même test, en 500, qui refuse « rien n'est dû » et « 0 CFA ».
- Mesure (2026-12-23, 693b42b58, mesureur) : relu `VueAdmin.tsx`, `VueAgent.tsx` et `Payer.tsx` ; test Vitest temporaire (retiré, API simulée, charge 6 à 12 sur 8 cœurs), `/api/commissions*` en 500 → admin, bureau et téléphone : « 0 F », « rien n'est dû · payé en décembre : 0 F », « Aucune commission » ; agent, bureau et téléphone : « On vous doit 0 CFA », « Aucun bail », « Payé cette année 0 F », et « Aucun paiement reçu en 2026. » au bureau seulement ; « Solder » : « 0 commission due », « Aucune commission due. » Aucune alerte ni « Réessayer » dans les cinq rendus. Le constat tient, à cette précision près. Classement : A1, même défaut et même règle que P258.05 (TCK-3138 : chaque bloc dit son erreur, aucun montant sans réponse), textes communs existants ; rien n'est calculé ni écrit autrement, V1 n'est pas touché.

### Une lecture en échec montre comme libres des nuits prises : calendrier du bien, décision d'une réservation, occupation
- Réf : P269.06
- Statut : retenu · autonome
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/property-dashboard/PropertyCalendarPanel.tsx:55-64,77-95,118-120`, `takussan-web/src/components/bookings/detail/nuits-du-bien.tsx:101-116,120`, `takussan-web/src/components/agenda/OccupationDesBiens.tsx:127-147,199,240`
- Constat :
  - Calendrier du bien, tout en 500 : un mois sans aucune nuit réservée, bloquée ni importée, et « Aucune date bloquée sur les douze prochains mois. » (mesuré).
  - Fiche d'une réservation, seules les indisponibilités en 500 : la carte annonce « 29 nuits libres ce mois-ci. » (mesuré). L'échec des séjours, lui, est dit (`sejours.isError`, l. 120) : seul celui des blocages est oublié.
  - Occupation des biens, tout en 500 : « Aucun séjour en cours · aucun bien libre ce soir », « Aucun bien en location à montrer. » (mesuré).
  - À la confirmation, le serveur rejuge les nuits sous verrou et refuse un conflit (lu, `GestesDeLaReservation.php:307-312`, appelé par `BookingService::confirm`). Le risque est donc une réponse fausse donnée à un client d'après l'écran, pas une double réservation.
  - Établi comment : tests temporaires.
- Piste : ne dessiner la grille que si toutes ses sources sont lues, sinon l'erreur avec « Réessayer ». Garde : une source en 500 à la fois, aucune nuit dite libre.
- Mesure (2026-12-23, 693b42b58, mesureur) : relu les trois composants ; test Vitest temporaire (retiré, API simulée, charge 6 à 12 sur 8 cœurs), une source en 500 à la fois → calendrier du bien : séjours seuls, blocages seuls ou tout en panne, la même grille sans aucune nuit prise et « Aucune date bloquée sur les douze prochains mois. », sans alerte ; fiche d'une réservation : blocages en panne, « 29 nuits libres ce mois-ci. », séjours en panne, « Les nuits du bien n'ont pas pu être lues. », sans « Réessayer » ; occupation, biens en 500 : « Aucun séjour en cours · aucun bien libre ce soir », « Aucun bien en location à montrer. » Une précision : dans la page de l'agenda, l'échec des évènements est déjà dit (`CalendarPage.tsx:294`) ; seul celui des biens se tait. La relecture des nuits par le serveur à la confirmation est lue (`conflitALaConfirmation`). Le constat tient. Classement : A1, le guide de design prescrit `ErrorState`, et la carte des nuits applique déjà la règle à l'une de ses deux sources ; textes existants.

### Si l'état du lien d'agenda ne se lit pas, l'écran propose « Créer mon lien », et ce geste coupe le lien déjà installé sur le téléphone
- Réf : P269.07
- Statut : retenu · autonome
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/crm/CalendarSubscription.tsx:54-58,78,146-150`, `takussan-api/app/Services/Calendar/CalendarFeedService.php:36-64`
- Constat :
  - Lecture en 500 : l'écran ne montre que « Créer mon lien », actif, sans alerte (mesuré). Le clic envoie `POST /api/me/calendar-feed` (mesuré).
  - `issue()` révoque les liens vivants de la personne avant d'en créer un (lu, l. 52).
  - Quand l'état est lu, le même geste s'appelle « Générer un nouveau lien », avec l'avertissement « Générer un nouveau lien éteint l'ancien. » (lu, l. 137-143). Ici, rien ne prévient.
  - L'agenda du téléphone, abonné à l'ancien lien, cesse alors de se mettre à jour (déduit, à vérifier).
  - Établi comment : test temporaire pour l'écran, lecture pour l'API.
- Piste : sur échec, « Réessayer » et aucun bouton de création. Garde : lecture en 500, aucun `POST` possible.
- Mesure (2026-12-23, 693b42b58, mesureur) : relu `CalendarSubscription.tsx` et `CalendarFeedService::issue()` ; test Vitest temporaire (retiré, API simulée, charge 6 à 12 sur 8 cœurs), état du lien en 500 → « Créer mon lien » seul et actif, aucune alerte, et le clic envoie `POST /api/me/calendar-feed`. Le point « à vérifier » l'est : test temporaire de l'API (retiré, base de test), l'ancien lien rend 200, puis 404 dès qu'un second est créé ; un agenda abonné ne se met donc plus à jour. Le constat tient en entier. Classement : A1, l'écran promet ailleurs d'avertir que « Générer un nouveau lien éteint l'ancien », et le guide de design prescrit `ErrorState` ; le correctif retire un bouton proposé à tort et reprend les textes communs.

### État des lieux de sortie : si l'entrée signée ne se lit pas, l'écran repart du modèle de logement sans le dire
- Réf : P269.08
- Statut : retenu · autonome
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/inventory/terrain/Demarrer.tsx:64-88,150-180`, `takussan-api/app/Services/Model/InventoryService.php:44-71`, `takussan-api/app/Services/Inventory/InventoryExitPrefill.php:41-60`
- Constat :
  - `entree.isError` et `detailDeLEntree.isError` ne sont pas lus ; seul l'échec du modèle l'est (lu, l. 85).
  - Bail résilié, `GET /api/inventories` en 500 : l'écran propose les pièces du modèle, sans alerte. « Commencer » envoie un `move_out` sans `from_inventory_id`, avec les pièces du modèle, des éléments sans état et `general_condition: good` (mesuré).
  - Le serveur retrouve quand même la dernière entrée signée et y rattache les états, mais seulement pour les pièces et éléments du même nom (lu, `attach()`). Il garde les pièces envoyées : une pièce propre à l'entrée manque à la sortie.
  - L'enjeu est la comparaison entrée/sortie, qui sert à la caution.
  - Établi comment : test temporaire pour l'écran, lecture pour l'API.
- Piste : en sortie, une entrée illisible bloque « Commencer » et dit l'erreur avec « Réessayer ». Garde : lecture en 500, aucun `POST /api/inventories`.
- Mesure (2026-12-23, 693b42b58, mesureur) : relu `Demarrer.tsx`, `InventoryService` et `InventoryExitPrefill` ; test Vitest temporaire (retiré, API simulée, charge 6 à 12 sur 8 cœurs), bail résilié → liste des entrées en 500, ou détail de l'entrée en 500 : les pièces du modèle, aucune alerte, et « Commencer » envoie un `move_out` sans `from_inventory_id`, états nuls, `general_condition: good`. Côté API, test temporaire (retiré, base de test) : entrée signée Séjour et Cuisine, sortie envoyée avec Séjour et Chambre 1 → 201, l'entrée est rattachée et « Murs » du Séjour reçoit son `entry_state`, mais la Cuisine et son évier endommagé manquent à la sortie. Le constat tient en entier, et vaut aussi pour l'échec du seul détail. Classement : A1, TCK-2647 (AC6) veut qu'une sortie dont l'entrée est signée montre chaque état d'entrée, et l'écran dit déjà l'échec du modèle ; ni retenue ni caution n'est calculée ici.

### Bail : « Aucune échéance en attente », « Échéancier (0) », état des lieux « Pas encore établi » et garants tus quand la lecture a échoué
- Réf : P269.09
- Statut : retenu · autonome
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/leases/LeasePaymentDialog.tsx:46-58,103-104`, `takussan-web/src/components/leases/LeaseDetail.tsx:135,247,264,882-914`, `takussan-web/src/components/leases/LeaseRenewalDialog.tsx:94,318-321`
- Constat :
  - « Enregistrer un paiement », échéances en 500 : « Aucune échéance en attente sur ce bail. », et « Enregistrer » fermé (mesuré). On ne peut pas encaisser, pour une raison fausse.
  - Fiche du bail, tout sauf le bail en 500 : le dossier écrit « Échéancier (0) » et « État des lieux d'entrée · Pas encore établi » (mesuré). La carte « Échéancier », plus bas sur la même page, dit bien « Impossible de charger l'échéancier. » avec « Réessayer ».
  - Garants en 500 : la carte « Parties » n'en montre aucun et propose « Ajouter un garant » (mesuré).
  - Renouvellement, garants en 500 : le récapitulatif ne dit pas que les garants ne sont pas reportés (mesuré). C'est l'avertissement ajouté par P231.01 (TCK-2316), qui se tait en silence.
  - Établi comment : tests temporaires.
- Piste : lire l'erreur dans les trois composants ; au renouvellement, avertir aussi quand le nombre de garants n'est pas connu. Garde : les mêmes rendus, en 500.
- Mesure (2026-12-23, 5f9473f56, mesureur) : relu les trois composants ; test Vitest temporaire (retiré, API simulée au niveau de `fetch`, charge 2 à 5 sur 8 cœurs) → « Enregistrer un paiement », échéances en 500 : « Aucune échéance en attente sur ce bail. », « Enregistrer » fermé, aucune alerte ; fiche du bail, tout sauf le bail en 500 : « Échéancier (0) » et « État des lieux d’entrée · Pas encore établi » au dossier, « Parties » sans garant avec « Ajouter un garant », et une seule alerte, celle de la carte « Échéancier » ; renouvellement, garants en 500 : récapitulatif sans avertissement, « Confirmer le renouvellement » offert, alors que le témoin (un garant lu) dit « Le garant du bail actuel n’est pas reporté sur le nouveau bail ». Le constat tient en entier. Classement : A1, TCK-2316 veut que l'écran dise les garants non reportés et le guide de design prescrit `ErrorState` pour une erreur ; le correctif dit l'échec avec « Réessayer » par des textes existants (`lease.schedule.error`, `common.status.error`), sans compte ni « Pas encore établi » tant que rien n'est lu, et ne change ni l'encaissement ni ce que le renouvellement envoie.

### Listes qui affirment « Aucun… » pendant une panne : reversements, relances, abonnement, engagements, exports
- Réf : P269.10
- Statut : retenu · autonome
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/components/billing/AgencyPayoutsClient.tsx:13-26`, `takussan-web/src/components/billing/AdminAgencySubscriptionPanel.tsx:66-108`, `takussan-web/src/components/admin/finances/impayes/DossierDImpaye.tsx:48-55,140-143`, `takussan-web/src/components/messages/engagements/EngagementsDeLaMessagerie.tsx:83-111`, `takussan-web/src/components/bookings/detail/candidature-et-bail.tsx:182-197`, `takussan-web/src/components/privacy/DataExportsPanel.tsx:67-124`, `takussan-web/src/components/owners/fiche/FicheDuBailleur.tsx:922-937`, `takussan-web/src/components/payments/bailleur/RevenusDuBailleur.tsx:597-613`, `takussan-web/src/components/messages/salle/DossierDuFil.tsx:164-193`
- Constat :
  - Mesuré, lecture en 500, sans alerte ni « Réessayer » :
    - reversements de la plateforme à l'agence : « Aucun reversement plateforme reçu pour le moment. » ;
    - abonnement d'une agence, dans la console : « Aucun abonnement actif. » ;
    - dossier d'un impayé : « Aucune relance », la caution détenue disparaît, et les échéances dues se réduisent à la ligne ouverte. On peut relancer deux fois le même locataire ;
    - engagements de la messagerie : « Aucun engagement » ;
    - fil d'une candidature : « Rien dans le fil pour l'instant. » ;
    - exports de données : « Aucun export demandé. »
  - Lu seulement, même forme : les derniers reversements de la fiche du bailleur, les derniers versements vus par le bailleur, les documents du bail dans la messagerie.
  - Établi comment : tests temporaires pour les six premiers.
- Piste : `QueryBoundary` ou `ErrorState`, que `docs/design-guidelines.md` prescrit pour une erreur. Garde : un test paramétré qui rend chacun de ces composants en 500.
- Mesure (2026-12-23, 5f9473f56, mesureur) : relu les neuf composants ; test Vitest temporaire (retiré, API simulée au niveau de `fetch`, charge 2 à 5 sur 8 cœurs), tout en 500 → les six textes cités, sans alerte ni « Réessayer » ; dossier d'un impayé : « Aucune relance », pas de caution, la seule échéance ouverte. Les trois cas « lu seulement » sont joués et tiennent : fiche du bailleur « Aucun reversement pour l’instant. », revenus du bailleur « Aucun versement pour l'instant. », dossier du fil « Aucun document pour l’instant. ». Deux précisions : la dernière relance reste dite par la table des impayés et portée par la ligne (`row.last_reminder`, lu), le risque de relancer deux fois est donc moindre qu'écrit ; et l'abonnement en 500 offre encore « Changer de plan… » au `super_admin`, alors que l'API rend 200 et `data: null` à une agence sans abonnement (lu, `show()`), donc l'échec se distingue de l'absence. Le constat tient. Classement : A1, le guide de design prescrit `ErrorState` pour une erreur et réserve `EmptyState` au vide ; textes existants, aucun montant calculé ni écrit autrement.

### Sélecteurs et choix qui prennent une panne pour une absence : bien, locataire, bailleur, bénéficiaire, prestataire, remplaçant
- Réf : P269.11
- Statut : retenu · autonome
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/leases/CreateLeaseForm.tsx:199-209,506-507,917,988`, `takussan-web/src/components/property-form/ChoixDuBailleur.tsx:95,130-133`, `takussan-web/src/components/admin/roles/CreateDelegationDialog.tsx:114,213`, `takussan-web/src/components/maintenance/fiche/FicheDIntervention.tsx:386-394`, `takussan-web/src/components/admin/equipe/CouvrirUneAbsence.tsx:209-220`, `takussan-web/src/components/admin/super/kyc/FileKyc.tsx:81-93,231-233`
- Constat :
  - Mesuré, en 500, sans alerte :
    - bail neuf : « Aucun bien ne peut encore recevoir de bail : un bien vendu, loué ou archivé n'est pas proposé. », avec « Créer un bien », et « Aucun locataire ne correspond. ». On invite à recréer ce qui existe ;
    - bail neuf avec `?customer=` : le locataire choisi est abandonné sans un mot ;
    - saisie d'un bien : « Aucun bailleur actif ne correspond. », et le bien reste à l'agence ;
    - délégation : « Aucun autre membre de l'agence ne peut recevoir de délégation. »
  - Lu seulement :
    - relance d'un prestataire : « n'est pas dans le carnet actif : aucun numéro à relancer » si le carnet ne se lit pas ;
    - remplaçant d'une absence : si les absences ne se lisent pas, un membre lui-même absent n'est plus signalé ;
    - dossier KYC ouvert par son adresse, hors de la page : « Ce dossier est introuvable. » pour toute erreur, 500 compris.
  - Établi comment : tests temporaires, puis lecture.
- Piste : dans ces champs, une ligne d'erreur avec « Réessayer » à la place du texte vide, une fois pour toutes dans un composant commun. Garde : ces composants rendus en 500.
- Mesure (2026-12-23, 5f9473f56, mesureur) : relu les six composants ; test Vitest temporaire (retiré, API simulée au niveau de `fetch`, charge 2 à 5 sur 8 cœurs), lectures en 500 → les quatre cas mesurés tiennent, sans alerte (bail neuf ouvert au personnel : même phrase sur les biens, mais aucun texte sur les locataires, seulement « Nouveau locataire »). Les trois cas « lu seulement » sont joués et tiennent : « Cheikh Gueye n’est pas dans le carnet actif : aucun numéro à relancer. » ; absences en 500, un membre déjà absent est annoncé « aucune absence prévue » et passe en tête, quand le témoin dit « absence en cours jusqu’au… » et le range après ; dossier KYC hors de la page, « Ce dossier est introuvable. » en 500 comme en 404. Une limite : écarter un `?customer=` que l'API refuse (403, 404) est voulu (TCK-2643, lu dans le code) ; seule la panne est un défaut. Le constat tient. Classement : A1, le guide de design prescrit `ErrorState` pour une erreur et `CreateLeaseForm` l'applique déjà à la réservation (`ErreurDeLecture`) ; textes existants, aucun droit ni choix par défaut changé.

### Rien ne garde contre une lecture dont l'échec n'est pas lu : 383 appels sur 736
- Réf : P269.12
- Statut : retenu · autonome
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components`, `takussan-web/src/app`, `takussan-web/src/components/feedback/`, `takussan-web/src/lib/query-client.ts:26-60`
- Constat :
  - Relevé par types : 736 appels de hooks de lecture, dont 383 où le composant ne lit ni `isError`, ni `error`, ni `status`, ni `isSuccess` (mesuré). Le relevé compte les appels, pas les défauts. Une partie est légitime : un compte de menu, un bandeau ou un résumé qui se tait, ou un échec dit par un autre lecteur de la même clé.
  - Il laisse aussi de côté 83 lectures passées telles quelles à une fonction ou à un composant (mesuré, non classées).
  - La faute revient écran par écran : P258.05 pour « Argent », puis dix entrées ici. Les mutations, elles, ont une garde statique depuis P228.06 (`mutations-chemin-d-erreur.p228-06.test.ts`) ; les lectures n'en ont aucune (lu).
  - Établi comment : script temporaire sur l'API du compilateur (hors du dépôt), `getProperty('fetchStatus')` sur le type rendu par chaque appel `use…`.
- Piste : le pendant de la garde de P228.06, borné au cas dangereux : une lecture sans erreur lue dans un composant qui rend un état vide ou un compte. Avec une liste d'exceptions motivées, qui ne peut que baisser. À poser après les entrées ci-dessus.
- Mesure (2026-12-23, 5f9473f56, mesureur) : relevé refait par un script à moi sur l'API du compilateur (hors du dépôt, `src/components` et `src/app` sans les tests) → 736 appels, comme écrit ; 270 lisent l'erreur, 365 ne la lisent pas (383 au constat), 101 sont passés tels quels (83 au constat) : l'écart tient à ce que chaque script compte comme « passé ». Parmi les 365, 116 appels dans 79 fichiers sont dans une fonction qui contient `<EmptyState` ou `length === 0`, un ordre de grandeur du cas dangereux ; le relevé retrouve tous les composants de P269.09 à P269.11. Gardes cherchées dans `src/lib/__tests__`, `src/test/__tests__`, `scripts/check-*.mjs` et la configuration ESLint : aucune ne porte sur les lectures. Le constat tient, aux deux comptes près. Classement : A5, une garde vitest de relevé statique ajoutée sans resserrer de seuil existant, comme P228.06 (TCK-2220), classée de même ; les sites encore ouverts au moment de l'écrire (P269.03 compris) entrent dans sa liste d'exceptions motivées.

## Angle 270 — Site public au téléphone pendant la saisie

*Exploré le 2026-12-23 sur `pre-dev` 5f9473f56, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : ADR-0133 et ses amendements, TCK-3149, `fenetre.ts`, les primitives (`Dialog`, `Sheet`, `FeuilleDuBas`, `PanneauDroit`, `Toaster`), le tunnel de réservation, les pages par lien, la demande de visite, le tiroir des filtres, le contact sans compte et le signalement. Mesures : ces composants réels dans une page d'essai temporaire (retirée), données simulées, CSS du dépôt, Chrome sans fenêtre en émulation tactile, 390 × 844 et 360 × 740. Limites : clavier simulé (336 px, comme dans ADR-0133, fenêtre visible non décalée), polices de repli, aucun téléphone. Un vrai navigateur peut décaler la fenêtre visible : un bouton « sous le clavier » s'atteint alors en glissant l'écran, ou en fermant le clavier.*

*Sans défaut relevé, à ces deux tailles : le bouton d'envoi de la demande de visite, du signalement, du contact sans compte et de la feuille « Publier » de la réclamation reste au-dessus du clavier depuis TCK-3149 (mesuré). La signature par lien ne demande le clavier que pour le code, et les corrections d'annonces de la réclamation s'envoient depuis une feuille : leur barre cachée ne bloque rien pendant la frappe (lu).*

### Le champ qu'on remplit reste sous le clavier dans un dialogue ou une feuille du bas : il est ramené en vue avant que la surface ait fini de rétrécir
- Réf : P270.01
- Statut : retenu · autonome
- Gravité : 🔴 défaut avéré
- Où : `takussan-web/src/lib/fenetre.ts:184-194`, `takussan-web/src/components/ui/dialog.tsx:73-74`, `takussan-web/src/components/ui/feuille-du-bas.tsx:117-120`, `takussan-web/src/components/ui/sheet.tsx:108`, `takussan-web/src/app/[locale]/(public)/properties/[slug]/components/PropertyVisitDialog.tsx`
- Constat :
  - `SuiviDeLaFenetre` appelle `scrollIntoView` une fois, dès que la hauteur visible change (lu). Or `duration-100` et `duration-200`, sur ces surfaces, animent aussi leur hauteur et leur place : la propriété de transition calculée est `all` (mesuré). Le champ est donc ramené dans l'ancienne géométrie, puis la surface rétrécit sur lui.
  - Champ touché, clavier ouvert, état relevé 500 à 700 ms après (mesuré) :
    - demande de visite, « E-mail » : de 404 à 444, pour un pied qui commence à 431 (390 × 844) et à 327 (360 × 740). À 360, le champ est entièrement caché ;
    - demande de visite, message : de 590 à 654 pour un clavier à 508, de 486 à 550 pour un clavier à 404 ;
    - `FeuilleDuBas` d'essai, septième champ : de 440 à 484 aux deux tailles, pour un clavier à 508 et à 404 ;
    - contact sans compte, message : 16 px cachés à 360 × 740.
  - Ablation : transition retirée, le reste inchangé, les mêmes champs finissent au ras du pied ou du clavier (e-mail de 287 à 327, message de 263 à 327, à 360 × 740).
  - `PanneauDroit` n'est pas touché (mesuré). `Sheet` porte la même transition (lu), sans champ caché dans la feuille essayée.
  - Les tests de TCK-3149 jouent sous jsdom, sans transition ni géométrie (lu).
  - À vérifier sur un téléphone : le navigateur peut ramener le champ en vue de lui-même.
- Piste : borner la transition de ces surfaces à ce qu'elles animent vraiment, ou aucune en saisie (`saisie:transition-none`), dans les primitives. Garde : aucune surface qui monte `SuiviDeLaFenetre` n'anime sa hauteur ni sa place en saisie.
- Mesure (2026-12-23, 53826ffcb, mesureur) : relu `fenetre.ts` (un seul `scrollIntoView` par changement de `--vue-h`) et les quatre primitives, inchangés ; banc temporaire (retiré : composants réels servis par `next dev`, API doublée, Chrome sans fenêtre en tactile, clavier simulé, aucun téléphone ; charge 7 à 12 sur 8 cœurs), clavier de 336 px, relevé 900 ms après → `transition-property` vaut `all` partout ; e-mail de la visite de 404 à 444, pour un pied qui commence à 431 (390 × 844) et à 327 (360 × 740, champ entièrement caché) ; son message de 703 à 767 et de 599 à 663, pour un clavier à 508 et à 404 ; septième champ de `FeuilleDuBas` de 556 à 596 aux deux tailles ; message du contact de 374 à 440, visible à 390, 36 px cachés à 360. Transition retirée, tous finissent au-dessus du pied ou du clavier. Le constat tient, avec une correction : `PanneauDroit` est touché aussi, son neuvième champ d'essai va de 712 à 752 pour un pied à 435 (627 à 667 pour 331), et de 395 à 435 (291 à 331) sans transition. Pas de champ caché dans la `Sheet` essayée, qui porte la même transition. Le comportement d'un vrai téléphone reste à voir. Classement : A1, ADR-0133 (§ 6, 7 et 11) écrit que le champ focalisé est ramené en vue ; seule la transition de hauteur et de place en saisie change, dans les quatre primitives, `PanneauDroit` compris.

### Réservation au téléphone : le code SMS se tape avec « Confirmer et envoyer la demande » caché sous le clavier
- Réf : P270.02
- Statut : retenu · à valider — V7 : la forme de la barre du tunnel en saisie n'est écrite nulle part
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/bookings/BookingTunnel.tsx:658,690-700,823-829`, `takussan-web/src/lib/navigation/barre-publique.ts` (`PREMIERS_SEGMENTS_SANS_BARRE`)
- Constat :
  - Le tunnel tient tout l'écran et sa barre basse est collée en `sticky bottom-0` (lu). Il ne s'abonne pas à la mesure d'ADR-0133, et la barre d'onglets publique, qui l'abonnerait, ne se monte pas sous `/bookings` (lu) : `data-saisie` n'est jamais posé (mesuré).
  - À 390 × 844, clavier à 508 (mesuré) : « Recevoir le code » est de 780 à 828 ; puis « Confirmer et envoyer la demande » de 766 à 814, et y reste page défilée au bout.
  - Le champ du code prend le focus de lui-même, au-dessus d'un pavé numérique (lu) : le visiteur doit refermer le clavier pour trouver le bouton.
  - ADR-0133 demande à un formulaire plein écran hors de la coque d'entrée de s'abonner. La connexion par téléphone, même geste, pose son bouton sur le clavier (lu, `BoutonCollant`).
- Piste : abonner le tunnel, et poser sa barre basse sur le clavier en saisie (`saisie:`). Garde : un test du tunnel, saisie ouverte.
- Mesure (2026-12-23, 53826ffcb, mesureur) : relu `BookingTunnel.tsx` (`BarreBasse` en `sticky bottom-0`, aucun abonnement) et `barre-publique.ts` (`bookings` sans barre d'onglets), inchangés ; banc temporaire (retiré : composants réels servis par `next dev`, API doublée, Chrome sans fenêtre en tactile, clavier simulé, aucun téléphone ; charge 7 à 12 sur 8 cœurs), `phone_login` ouvert, clavier de 336 px → `data-saisie` jamais posé ; « Recevoir le code » de 780 à 828 pour un clavier à 508 (676 à 724 pour 404) ; code demandé, le champ `booking-code` a le focus et « Confirmer et envoyer la demande » est de 766 à 814 (662 à 710), page défilée au bout comprise, et actif une fois les six chiffres saisis. Le constat tient. Classement : V7, ADR-0133 demande à un tel écran de s'abonner, mais son profil « formulaire plein écran » ne nomme que la coque d'entrée et `WizardShell` ; poser la seule barre sur le clavier, prix compris, ou caler tout le cadre est un choix.

### Un message sans compte refusé ne le dit que dans un toast, affiché sous le clavier
- Réf : P270.03
- Statut : retenu · à valider — V7 : où dire le refus, et la place de tous les toasts en saisie
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/public/AnonymousLeadDialog.tsx:134-148`, `takussan-web/src/components/ui/toast.tsx` (`Toaster`), `takussan-web/src/app/globals.css:694-740` (`--toast-bas`)
- Constat :
  - Quand l'envoi échoue, le dialogue reste ouvert et la raison n'est écrite que dans un toast (lu). C'est le formulaire de contact de la fiche d'un bien et de celle d'un agent (`grep`).
  - Le bas du toast ne tient compte d'aucun clavier (lu). Envoi refusé, clavier ouvert (mesuré) : le texte du refus est de 796 à 816 pour un clavier à 508, de 692 à 712 pour un clavier à 404. Rien dans le dialogue ne le reprend.
  - Le visiteur voit son bouton revenir, sans explication, et peut croire son message parti.
  - À vérifier sur un téléphone : toucher le bouton peut fermer le clavier avant la réponse. Safari laisse d'ordinaire le focus au champ, Chrome Android le déplace.
  - Tout toast levé pendant une saisie est au même endroit (lu), `/app` compris.
- Piste : dire le refus dans le dialogue, au-dessus du bouton, comme le signalement et la demande de visite ; et ajouter `--clavier` à `--toast-bas` en saisie. Garde : un refus de l'API s'affiche dans le dialogue.
- Mesure (2026-12-23, 53826ffcb, mesureur) : relu `AnonymousLeadDialog.tsx` (échec : `toast.add` seul) et `--toast-bas` (aucun terme `--clavier`), inchangés ; banc temporaire (retiré : composants réels servis par `next dev`, API doublée, Chrome sans fenêtre en tactile, clavier simulé, aucun téléphone ; charge 7 à 12 sur 8 cœurs), formulaire rempli, envoi refusé, clavier de 336 px laissé ouvert → dialogue toujours ouvert, raison absente de son texte, et lue dans le toast de 796 à 816 pour un clavier à 508 (692 à 712 pour 404). Le constat tient ; que le toucher du bouton ferme le clavier reste à voir sur un téléphone. Classement : V7, la demande de visite dit son refus dans la boîte, mais le guide de design ne fixe la place du toast que hors saisie ; garder ou retirer le toast, et remonter tous ceux de l'application, `/app` compris, est un choix visible.

### Le tiroir des filtres ne suit pas le clavier : « Voir N biens » passe dessous pendant qu'on tape un budget
- Réf : P270.04
- Statut : retenu · à valider — V7 : passer le tiroir par `FeuilleDuBas` ou le régler à part
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/search/FilterSidebar.tsx:1173-1192`, appelé par `takussan-web/src/components/property/PropertiesDiscoveryPage.tsx:505` et `takussan-web/src/components/public/fiche/RechercheDuPortefeuille.tsx:287`
- Constat :
  - Ce tiroir est écrit à la main : ni `Sheet`, ni `FeuilleDuBas`, ni réglage `saisie:` (lu). TCK-3149, qui a corrigé les primitives, ne l'atteint pas.
  - Budget en cours de frappe, `data-saisie` posé (mesuré) : le tiroir va toujours de 84 à 844, « Voir 48 biens » de 780 à 828 pour un clavier à 508 ; à 360 × 740, de 676 à 724 pour un clavier à 404.
  - Le budget se saisit au pavé numérique, et ne s'applique qu'en quittant le champ ou par Entrée (lu).
  - Sur la fiche d'une agence ou d'un agent, la barre d'onglets n'est pas montée (lu) : l'écran n'y est même pas abonné à la mesure.
- Piste : passer le tiroir par `FeuilleDuBas`, en gardant son retour arrière (TCK-556), ou lui donner le même réglage et l'abonnement. À faire après P270.01, dont il hériterait. Garde : le tiroir tient dans la fenêtre visible en saisie.
- Mesure (2026-12-23, 53826ffcb, mesureur) : relu `TiroirMobile` (`FilterSidebar.tsx`, `max-h-[90dvh]`, aucun variant `saisie:`), inchangé ; banc temporaire (retiré : composants réels servis par `next dev`, API doublée, Chrome sans fenêtre en tactile, clavier simulé, aucun téléphone ; charge 7 à 12 sur 8 cœurs), un montant en cours de frappe, clavier de 336 px → « Voir 48 biens » de 780 à 828 pour un clavier à 508 (676 à 724 pour 404), avec ou sans abonnement à la mesure ; sans abonné, `data-saisie` n'est pas posé. Le tiroir va de 84 à 844, puis de 74 à 740. Le champ, lui, reste visible (305 à 345). Le constat tient. Classement : V7, la piste laisse deux voies, et `FeuilleDuBas` change la forme du tiroir (en-tête, poignée, panneau latéral dès `md`, quand le tiroir y est centré).

### Document partagé protégé : « Ouvrir le document » est 320 px sous le champ du mot de passe, donc sous le clavier
- Réf : P270.05
- Statut : retenu · à valider — V7 : poser la barre sur le clavier, ou le bouton sous le champ
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/share/ShareReception.tsx:189-228`, `takussan-web/src/components/lien-public/BasDeLien.tsx:21-25`
- Constat :
  - Le champ prend le focus à l'ouverture (`autoFocus`), et le bouton est dans la barre collée en bas (lu).
  - Clavier ouvert (mesuré) : champ de 309 à 349, bouton de 672 à 720 pour un clavier à 508 ; à 360 × 740, de 568 à 616 pour un clavier à 404. La page ne défile pas, et rien n'est abonné à la mesure.
  - La touche Entrée envoie quand même le formulaire (lu : bouton relié par `form`).
  - `BasDeLien` sert six écrans par lien ; celui-ci est le seul où l'on tape juste avant d'employer sa barre (lu).
- Piste : poser `BasDeLien` sur le clavier en saisie et abonner la page, ou rendre le bouton sous le champ. Garde : un test de la page protégée, saisie ouverte.
- Mesure (2026-12-23, 53826ffcb, mesureur) : relu `ShareReception.tsx` (`autoFocus`, bouton relié par `form` dans `BasDeLien`) et `BasDeLien.tsx` (`sticky bottom-0`), inchangés ; banc temporaire (retiré : composants réels servis par `next dev`, API doublée, Chrome sans fenêtre en tactile, clavier simulé, aucun téléphone ; charge 7 à 12 sur 8 cœurs), vraie page `/fr/share/…`, lecture du lien en 401, clavier de 336 px → le champ a le focus dès l'arrivée, de 309 à 349 ; « Ouvrir le document » de 672 à 720 pour un clavier à 508 (568 à 616 pour 404) ; document de la hauteur de l'écran, donc rien à défiler ; `data-saisie` absent. Six écrans emploient `BasDeLien` (`grep`). L'envoi par Entrée est lu, non joué. Le constat tient. Classement : V7, la piste propose deux dispositions, et TCK-2514 a posé ce bouton sous le pouce.

### Téléphone couché et tablette : les dialogues et les feuilles du site public ignorent le clavier dès 768 px de large
- Réf : P270.06
- Statut : retenu · à valider — V6 : ADR-0133 § 11 écrit que rien ne change dès `md`
- Gravité : 🟠 risque ou dette
- Où : `takussan-web/src/components/ui/dialog.tsx:74`, `takussan-web/src/components/ui/sheet.tsx:120-127`, `takussan-web/src/components/lien-public/FeuilleDeLien.tsx:35-55`
- Constat :
  - Le réglage de saisie des primitives est borné à `md` (lu, ADR-0133 § 11). Un téléphone récent tenu couché fait plus de 768 px de large.
  - 844 × 390, clavier simulé de 210 px, donc à 180 (mesuré) :
    - contact sans compte : le message est de 310 à 374, le bouton de 318 à 358 ;
    - réclamation, feuille « Publier » : bouton de 297 à 345 ;
    - demande de visite : l'e-mail est de 164 à 204, le bouton de 314 à 358.
  - `FeuilleDeLien` reste une feuille du bas jusqu'à 1024 px (lu). Sur une tablette de 820 × 1180, clavier de 400 px, donc à 780 (mesuré) : la feuille va de 765 à 1180, champs et bouton compris, presque toute sous le clavier.
  - Les hauteurs de clavier de ces deux formats sont supposées, non relevées sur un appareil.
- Piste : borner le réglage sur le clavier mesuré plutôt que sur la largeur (il ne joue déjà qu'en saisie tactile), ou étendre la borne à `lg` ; amendement d'ADR-0133. Garde : la feuille de lien porte son réglage à toute largeur où elle est une feuille.
- Mesure (2026-12-23, 53826ffcb, mesureur) : relu `dialog.tsx`, `sheet.tsx` (`max-md:saisie:`) et `FeuilleDeLien.tsx` (feuille sous `lg`), inchangés ; banc temporaire (retiré : composants réels servis par `next dev`, API doublée, Chrome sans fenêtre en tactile, clavier simulé, aucun téléphone ; charge 7 à 12 sur 8 cœurs) → `data-saisie` est posé, mais aucune surface ne bouge. À 844 × 390, clavier supposé de 210 px, donc à 180 : contact, message de 194 à 258 et bouton de 318 à 358 (champ focalisé par script) ; visite, e-mail de 257 à 297 et bouton de 314 à 358 ; `FeuilleDeLien` à trois champs d'essai, bouton de 326 à 374. À 820 × 1180, clavier supposé à 780 : la feuille va de 779 à 1180, tout entière dessous. Le constat tient, à des positions de champ près ; la feuille « Publier » de la réclamation n'a pas été rejouée elle-même, et la hauteur de ces claviers reste supposée. Classement : V6, l'ADR borne ce réglage à `md` ; l'étendre demande un amendement, comme la piste l'écrit.

### Petites améliorations
- Réf : P270.07
- Statut : retenu · autonome
- Gravité : 🟢 amélioration
- Où : `docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md:64`, `takussan-web/src/lib/fenetre.ts:12,21,84-85,101-112`, `takussan-web/src/components/entree/useDecalageDuClavier.ts:8-9`, `takussan-web/src/components/auth/BoutonCollant.tsx:24`
- Constat :
  - ADR-0133 § 2 et `fenetre.ts` disent que le clavier d'Android réduit la fenêtre de mise en page. `useDecalageDuClavier.ts` dit l'inverse pour Chrome depuis la version 108 (lu), et la note de Chrome sur ce changement lui donne raison (recherche web : https://developer.chrome.com/blog/viewport-resize-behavior). La formule reste juste, mais les défauts de cet angle touchent donc aussi Chrome Android, pas seulement l'iPhone.
  - Un agrandissement au pincement est pris pour un clavier. `BoutonCollant` seul, sans champ actif, agrandi 1,6 fois par un vrai geste dans Chrome (mesuré) : `--clavier` passe à 279 px, et le bouton remonte de 800 à 529, sur le texte qu'on agrandit. La mesure ne lit pas `visualViewport.scale` (lu). Sont concernés la connexion et les invitations (lu).
- Piste : corriger les deux phrases ; ne pas compter de clavier quand `visualViewport.scale` dépasse 1 sans champ actif, avec un cas dans `fenetre.tck-2988.test.tsx`.
- Mesure (2026-12-23, 53826ffcb, mesureur) : relu ADR-0133 § 2, l'en-tête de `fenetre.ts` et `useDecalageDuClavier.ts` → les deux premiers disent que le clavier d'Android réduit la fenêtre de mise en page, le troisième dit l'inverse depuis Chrome 108, et la note de Chrome citée le confirme (page relue). Pincement : banc temporaire (retiré : composants réels servis par `next dev`, API doublée, Chrome sans fenêtre en tactile, clavier simulé, aucun téléphone ; charge 7 à 12 sur 8 cœurs), 390 × 844, `BoutonCollant` seul, aucun champ actif, geste synthétisé à 1,6 → `visualViewport.height` passe de 844 à 528, `--clavier` de 0 à 242 px, et le bouton remonte de 776 à 542. Le constat tient ; la valeur dépend du point pincé (279 px au constat). À savoir : `BoutonCollant` lit `cache`, par `useDecalageDuClavier`, et non `--clavier` ; le correctif doit donc couvrir les deux. Classement : A6 pour les deux phrases, et A1 pour le pincement, le contrat écrit de `--clavier` étant « ce que le clavier cache en bas ».

## Angle 271 — Liens porteurs dont l'objet a disparu

*Exploré le 2026-12-23 sur `pre-dev` 46698faf6, par l'explorateur, sans sous-agent. Relu par l'explorateur lui-même : `LeasePaymentLinkService`, `LiensDAction`, `GestesParLien`, leurs contrôleurs, `CalendarFeedService`, `CalendarEventCollector`, l'export iCal, `InvitationService` et son aperçu public, les alertes sans compte, le désabonnement du résumé, `ClaimLinks`, et au front les pages du lien d'action, du paiement, de l'alerte et de la sélection partagée. Mesures : un fichier de test PHP temporaire, retiré, sur la base de test (charge 7 à 9 sur 8 cœurs) ; courriels simulés. Limites : aucun écran joué dans un navigateur, voie SMS des invitations lue seulement. Le partage de document est hors de l'angle (P260.02, P260.04).*

*Sans défaut relevé : aucun lien de l'angle n'a rendu 500 (mesuré sur les cas ci-dessous). Une visite supprimée rend 410 (lu, `LienDActionTest`). Une échéance ou un bail supprimés rendent 410 au lien de paiement (lu). L'agenda suit le retrait de l'agence (lu, `CalendarFeedService::resolve`). Le flux iCal d'un bien supprimé rend 404 (mesuré). La sélection de favoris n'est qu'une liste d'identifiants, et un bien retiré y disparaît par choix écrit (lu). Une invitation dont l'agence est supprimée rend 410 (lu), et aucune route ne supprime plus une agence.*

### Fiche client supprimée : l'invitation à créer un compte reste ouverte, un rappel part encore, et le refus n'arrive qu'au dernier écran
- Réf : P271.01
- Statut : à mesurer
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Http/Controllers/Api/CustomerController.php:261-284`, `takussan-api/app/Services/Invitation/InvitationService.php:783-835` (`remindPending()`), `takussan-api/app/Services/Invitation/InvitationService.php:614` (`resend()`), `takussan-api/app/Services/Invitation/InvitationService.php:845-875` (`lookupActiveInvitation()`), `takussan-api/app/Services/Invitation/InvitationService.php:1028`
- Constat :
  - Supprimer la fiche ne ferme pas son invitation (lu). Seule l'acceptation regarde si la fiche existe : « Supprimée depuis l'envoi, l'invitation ne lie plus rien : elle vaut révoquée » (lu, commentaire l. 1025-1027).
  - Fiche invitée par courriel, puis `DELETE /api/customers/{id}` → 204 (mesuré) :
    - l'invitation reste `sent`, et la liste de l'agence la rend avec `resend: true` ;
    - `remindPending()` joué trois jours plus tard envoie un second courriel à la personne supprimée ;
    - `POST /api/invitations/{id}/resend` → 200, et un troisième courriel part ;
    - `GET /api/public/invitations/{jeton}` → 200, avec le nom de l'agence et le prénom et le nom de la fiche supprimée en préremplissage ;
    - `POST /api/invitations/{jeton}/accept` → 410 `invitation.token_revoked`, aucun compte créé.
  - L'invité remplit donc son nom et son mot de passe avant d'apprendre que l'invitation est révoquée.
  - Établi comment : lecture, puis requêtes HTTP de test ; le rappel est joué par le service.
- Piste : révoquer l'invitation ouverte d'une fiche dans la transaction qui la supprime, et juger la cible dans `lookupActiveInvitation()`, qui sert l'aperçu et l'acceptation, comme l'agence supprimée. Le rappel et le renvoi écartent une cible disparue. Test : fiche supprimée → aucun courriel de plus, aperçu et acceptation en 410, renvoi refusé.

### Le lien d'action s'ouvre sur un geste que la personne n'a plus à faire, et montre l'objet à qui n'y a plus droit
- Réf : P271.02
- Statut : à mesurer
- Gravité : 🔴 défaut avéré
- Où : `takussan-api/app/Http/Controllers/Api/ActionLinkController.php:55-69`, `takussan-api/app/Services/Pont/LiensDAction.php:321-328` (`objetVivant()`), `takussan-api/app/Services/Pont/GestesParLien.php:121-129` (`attendEncore()`), `takussan-api/app/Services/Pont/GestesParLien.php:239`, `takussan-web/src/components/lien-d-action/PageDuLienDAction.tsx:285-303`
- Constat :
  - La lecture du lien ne vérifie que l'état du lien et l'existence de l'objet. `attendEncore()`, qui dit si le geste est encore attendu de ce compte, ne sert qu'à l'émission et au renvoi (lu).
  - `GET /api/a/{jeton}` rend 200, `state: open`, dans tous ces cas (mesuré), puis le geste est refusé :
    - visite annulée, ou déjà confirmée ailleurs : 422 `visit.not_scheduled_confirm` ;
    - intervention confiée à un autre prestataire : 403 ;
    - bien transféré à un autre bailleur : 403 ;
    - bien supprimé : 403, avec titre et quartier vides pour la visite, et une intervention annulée encore proposée ;
    - état des lieux déjà signé par la partie, ou bail supprimé : 409 `action_link.nothing_to_sign` à la demande du code.
  - La projection est lue au présent. L'ancien prestataire et l'ancien bailleur ont lu le titre écrit après leur départ (mesuré), et le prestataire le nouveau créneau, jusqu'à la fin des 7 jours du lien.
  - La page montre le bouton, puis le refus sous le récapitulatif ; le bouton reste (lu, écran non joué).
  - ADR-0132 § 5 dit : « Un compte qui a perdu le droit voit le refus de l'objet, sans plus. » Il ne dit rien de la lecture (lu).
  - Établi comment : lecture, puis requêtes HTTP de test. `LienDActionTest` ne couvre que le refus du geste.
- Piste : juger `attendEncore()` à la lecture. Droit perdu : 410 `action_link.revoked`, sans projection. Geste déjà fait ou sans objet : un état que la page sait dire, sans bouton. Ne pas consommer le lien, puisqu'une réassignation peut revenir. Test : chaque geste du registre × annulé, réassigné, transféré, bien supprimé, déjà signé.

### Le lien de désinscription d'une alerte rattachée à un compte répond « désinscrit » et ne coupe rien
- Réf : P271.03
- Statut : à mesurer
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Http/Controllers/Api/SavedSearchController.php:77-114` (`claim()`), `takussan-api/app/Http/Controllers/Api/PublicSearchAlertController.php:91-99`, `takussan-api/app/Http/Controllers/Api/PublicSearchAlertController.php:137-151`, `takussan-api/app/Notifications/SavedSearchMatchesNotification.php:109-110`
- Constat :
  - Le rattachement déplace la recherche vers le compte et supprime la ligne de l'abonné, donc l'empreinte du jeton que portent les courriels déjà partis (lu).
  - Alerte quotidienne confirmée, puis rattachée (mesuré), avec le jeton d'un courriel d'avant :
    - `POST …/unsubscribe` → 200 `unsubscribed` ;
    - `POST …/frequency` → 200 `weekly` ;
    - la recherche reste active, `notification_frequency` à `daily`.
  - Le balayage retient toute recherche active d'un compte (lu, `SendSavedSearchAlerts::handle`) : les alertes continuent.
  - Le bouton de désinscription de la messagerie appelle ce même `POST` (lu, en-tête `List-Unsubscribe`) : il annonce un succès. La page du front, elle, lit d'abord le jeton, reçoit 404 (mesuré), et dit que le lien ne fonctionne plus (lu).
  - Portée : aucun écran n'appelle `POST /api/saved-searches/claim` (mesuré : `grep -rn "saved-searches/claim" takussan-web --include='*.ts' --include='*.tsx'` → rien). Le cas n'arrive que par l'API, tant que le rattachement promis par `docs/features.md:163` n'a pas d'écran.
  - Établi comment : lecture, puis requêtes HTTP de test.
- Piste : garder sur la recherche rattachée l'empreinte du jeton d'origine, et faire agir la désinscription et l'espacement sur elle. À livrer avant de brancher le rattachement au front. Test : alerte rattachée, désinscription par l'ancien jeton → fréquence `off` ; un jeton inconnu garde la réponse neutre d'aujourd'hui.

### Profil d'agent invité supprimé : l'invitation s'accepte quand même et crée un compte sans aucune agence
- Réf : P271.04
- Statut : à mesurer
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Invitation/AgentInvitationService.php:232-263` (`remove()`), `takussan-api/app/Services/Invitation/InvitationService.php:1016-1130` (`finalizeAccept()`), `takussan-api/routes/api/profiles.php:18`
- Constat :
  - `DELETE /api/profiles/{agent_profile}` sur un profil jamais accepté le supprime sans révoquer son invitation (lu).
  - À l'acceptation, une cible nulle n'est refusée que pour un locataire. Pour les autres rôles, chaque étape du profil est sautée (lu).
  - Agent invité, profil supprimé (204), invitation toujours `sent`, aperçu 200, acceptation 200 `accepted` (mesuré). Le compte existe, avec aucun profil d'agent, supprimés compris. L'invitant est prévenu d'une acceptation (lu).
  - Portée : aucun appel à cette route n'a été trouvé au front, qui révoque l'invitation ou passe par `DELETE /api/agencies/{agency}/members/{user}` (lu). Le cas demande un appel direct à l'API.
  - Même cause que P271.01, effet inverse : ici, l'acceptation passe.
  - Établi comment : lecture, puis requêtes HTTP de test.
- Piste : révoquer l'invitation avec le profil, et refuser toute acceptation dont la cible attendue n'existe plus (410 `invitation.token_revoked`), hors cooptation du super-admin, qui n'a pas de cible. À livrer avec P271.01. Test : chaque rôle à cible × cible supprimée → 410, aucun compte créé.

### Bien supprimé : le lien de paiement réclame un loyer sans dire de quel logement
- Réf : P271.05
- Statut : à mesurer
- Gravité : 🟠 risque ou dette
- Où : `takussan-api/app/Services/Payments/LeasePaymentLinkService.php:94`, `takussan-api/app/Http/Controllers/Api/PublicPaymentLinkController.php:114-165` (`present()`), `takussan-web/src/components/pay/PayLinkReception.tsx:204`
- Constat :
  - Le lien charge le bien sans la corbeille (lu). La quittance du même lien, elle, le lit corbeille comprise depuis P130.02 (lu, `DocumentPdfController::streamRentReceipt`).
  - Loyer en retard, bien supprimé par `DELETE /api/properties/{id}` → 204, bail en cours comme bail terminé (mesuré) :
    - `GET /api/pay/{jeton}` → 200, 150 000 XOF dus, `property.title` et `neighborhood` nuls ;
    - `initiate` → 200, avec une adresse de paiement ;
    - l'agence révoque encore le lien (200).
  - La page retire alors la ligne du bien (lu, écran non joué). Restent la période, le montant et l'agence : un locataire de deux logements de la même agence ne sait pas lequel il paie.
  - Que la dette reste payable n'est pas en cause : le bail existe toujours. Refuser la suppression d'un bien sous bail est le reste de P130.02, au porteur.
  - Établi comment : lecture, puis requêtes HTTP de test, fournisseur simulé.
- Piste : charger le bien corbeille comprise dans `resolve()`, pour ce seul affichage. Test : bien supprimé → titre et quartier rendus, montant et fournisseurs inchangés.

### Le lien d'export iCal d'un bien ne se coupe pas, et l'écran ne dit qu'après coup que générer désactive l'ancien
- Réf : P271.06
- Statut : à mesurer
- Gravité : 🟢 amélioration
- Où : `takussan-api/app/Http/Controllers/Api/PropertyIcalTokenController.php:16-28`, `takussan-web/src/components/property-dashboard/PropertyCalendarPanel.tsx:388-443`, `takussan-web/src/messages/fr.json:28231-28236`
- Constat :
  - Couper un lien donné à une plateforme demande d'en générer un autre, que personne n'utilisera (lu : la route n'a que `POST`).
  - Rien n'indique qu'un lien est déjà actif. La phrase « En générer un nouveau désactive le précédent » ne s'affiche qu'une fois le nouveau lien créé, donc l'ancien déjà coupé (lu, `exportOnce` rendu sous `url !== null`).
  - Bien supprimé puis restauré : l'ancien lien répond de nouveau, 200 (mesuré).
- Piste : rendre au personnel du bien un booléen « lien actif », prévenir avant de générer, et offrir de couper.
