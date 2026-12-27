# ADR-0044 — Données personnelles : chiffrement applicatif, périmètre d'agence du journal, registre des droits

- **Statut** : Accepté
- **Date** : 2026-10-08
- **Tickets** : [TCK-601](../backlog/tickets/done/TCK-601-donnees-personnelles-audit-kyc.md)
- **Amendement du 2026-12-26 (pistes P348.01, P348.03, P348.04 et P348.05)** : ce que l'agence lit d'un geste de la plateforme, le détail d'une ligne, et quatre sujets rattachés à leur agence. Voir le dernier amendement.
- **Amendement du 2026-12-26 (pistes P334.04 et P334.05)** : un effacement décidé par la plateforme le dit, et une demande en cours ne se réécrit pas. Voir l'amendement « un effacement décidé par la plateforme le dit ».
- **Amendement du 2026-10-25 ([TCK-2342](../backlog/tickets/done/TCK-2342-purge-du-journal-d-activite-par-famille.md), piste P19.04)** : le journal d'activité se conserve par famille de journaux — 12 mois par défaut, 5 ans pour onze journaux de preuve, 10 ans pour sept journaux de pièces comptables — et une purge maison, `audit:prune-activity-log`, planifiée chaque jour, le tient. Voir [§ Amendement du 2026-10-25](#amendement-du-2026-10-25--le-journal-dactivité-se-conserve-par-famille-tck-2342).
- **Amendement du 2026-10-22 (piste P84.01)** : le NINEA d'une agence `standard` est une mention légale publique de personne morale, en clair dans `agencies.ninea` ; celui de la demande de passage reste chiffré et masqué le temps de la revue ; le journal le rend en clair pour le seul sujet `Agency`. Voir [§ Amendement du 2026-10-22](#amendement-du-2026-10-22--le-ninea-dune-personne-morale-est-une-mention-légale-publique).
- **Amendement du 2026-10-18 ([TCK-883](../backlog/tickets/done/TCK-883-sauvegardes-consignes-et-retour-d-une-restauration.md))** : une donnée effacée survit dans les sauvegardes le temps de leur rétention ; après une restauration, les effacements postérieurs à la sauvegarde se rejouent depuis une liste tenue hors de la base ; `APP_KEY` est rangée hors du serveur et son empreinte est au relevé. Voir [§ Amendement du 2026-10-18](#amendement-du-2026-10-18--les-sauvegardes-gardent-ce-que-la-base-a-effacé-tck-883).
- **Amendement du 2026-10-30 ([TCK-2407](../backlog/tickets/review/TCK-2407-sauvegarde-du-seau-prive-conserve-les-fichiers-purges.md))** : la copie de la liste des effacements (`effacements/`) n'est jamais tournée, alors que le reste du seau privé se garde en instantanés de 14 jours (ADR-0029 amendé) ; voir § B, « La copie de la liste n'est jamais tournée ».
- **Précisé par [ADR-0070](0070-piece-et-revenu-du-locataire-et-de-la-caution-chiffres-masques-lus-sous-step-up.md) (2026-10-18)** : l'application de l'amendement A — périmètre, migrations, masques, lectures claires et leurs lecteurs, exports, contrat du front.
- **Amendement du 2026-10-16 ([TCK-723](../backlog/tickets/done/TCK-723-adr-0044-etendu-et-erratum-adr-0055.md))** : la règle du §1 s'étend au numéro de pièce du locataire et de la caution (`customers.id_number`, `guarantors.id_number`) ; les jobs échoués sont purgés à **30 jours**. le revenu mensuel de la caution et du bailleur suit la même règle, et seul l'admin d'agence lit la valeur claire. Voir [§ Amendement du 2026-10-16](#amendement-du-2026-10-16--la-pièce-du-locataire-et-de-la-caution-et-la-purge-des-jobs-échoués-tck-723).

## Contexte

Relevé sur `dev` (`f1220c3c`) le 2026-10-08, avant tout code :

- `owner_profiles.rib`, `tax_id`, `id_document_number` sont des `varchar(255)` en clair
  (`2026_05_02_000001_create_owner_profiles_table.php:16-19`), rendus bruts par `GET /api/owners`
  (`OwnerProfileController::index`, `$paginator->items()`) et par tout `toArray()` d'un profil —
  dont `/api/users?include=ownerProfiles`. `agency_upgrade_requests.ninea` et `rib_pro` sont en clair
  aussi, et le RIB professionnel est **recopié** dans `agencies.metadata.legal_info.rib_pro`
  (`AgencyKindFlipService::LEGAL_FIELDS`), que `AgencyResource` rend verbatim à tout membre.
- Le chiffrement du dépôt (`Crypt`, AES-256-CBC, `APP_KEY`) produit 200 caractères pour 13 en
  entrée, 256 pour 34 : il ne tient pas dans un `varchar(255)`. Quatre colonnes sont déjà chiffrées
  par cast (`users.two_factor_secret`, `two_factor_recovery_codes`, `integrations.credentials`,
  `data_exports.archive_path`) ; **aucun document ne dit ce que devient la donnée si `APP_KEY` est
  perdue ou changée.**
- Le journal d'agence (`AuditLogController::index`) filtre sur l'**acteur** : les actes d'un admin
  qui n'a qu'un `AgencyAdminProfile` sont invisibles, ceux d'un bailleur présent chez A et chez B
  sont visibles de A même quand ils portent sur B, et les actes système sont exclus.
  `indexByEntity` n'a **aucun** filtre d'agence. `activity_log` n'a pas de colonne d'agence.
- Toute `QueryException` non rattrapée est journalisée par le rapporteur du framework avec son
  message, qui porte les valeurs liées et le `DETAIL` PostgreSQL ; `failed_jobs.exception` reçoit
  `(string) $e`, message **et** trace.
- Aucune trace ne reste d'une consultation de données personnelles depuis la console, et l'annulation
  d'une demande d'effacement **supprime** sa seule trace (`AccountDeletionService::cancelDeletion`).

## Décision

**Une donnée personnelle sensible est chiffrée par le cast `encrypted` de Laravel sous `APP_KEY`,
ne sort jamais en clair ni dans une réponse par défaut, ni dans un journal ; le journal d'audit est
cloisonné par l'agence de son SUJET ; chaque consultation et chaque demande de droits laisse une
trace conservée cinq ans.**

### 1. Chiffrement applicatif, et la clé qui le porte

- **Mécanisme** : cast `encrypted` sur des colonnes `text`. Retenu pour `owner_profiles.rib`,
  `tax_id`, `id_document_number` et `agency_upgrade_requests.ninea`, `rib_pro` ; tout RIB stocké
  ailleurs (moyens de versement de TCK-594) suit la même forme. **Étendu le 2026-10-16** à
  `customers.id_number` et `guarantors.id_number` ([§ Amendement](#amendement-du-2026-10-16--la-pièce-du-locataire-et-de-la-caution-et-la-purge-des-jobs-échoués-tck-723)). **Exception du
  2026-10-22** : le NINEA d'une agence `standard`, mention légale publique, vit en clair dans
  `agencies.ninea` ([§ Amendement](#amendement-du-2026-10-22--le-ninea-dune-personne-morale-est-une-mention-légale-publique)). Les migrations chiffrent l'existant
  par lots, de façon idempotente (une valeur déjà déchiffrable est laissée telle quelle), et leur
  `down()` **déchiffre** — l'aller-retour est testé.
- **`APP_KEY` devient une donnée de production à part entière.** Elle chiffre désormais des données
  qu'aucune autre source ne détient : la perdre rend ces colonnes **définitivement illisibles**.
  Elle se sauvegarde hors de l'hébergeur (coffre du porteur), au même titre qu'une sauvegarde de base,
  et une restauration de base sans la clé de la même époque est une restauration ratée.
- **Rotation** : la nouvelle clé va dans `APP_KEY`, l'ancienne dans `APP_PREVIOUS_KEYS` (liste
  séparée par des virgules, lue par `config('app.previous_keys')`) ; Laravel déchiffre avec la
  courante puis les précédentes. Une clé ne quitte `APP_PREVIOUS_KEYS` qu'après un ré-chiffrement
  complet (relire puis réécrire chaque valeur à travers le cast) — commande à écrire par le ticket qui
  fera la première rotation ; aucune rotation n'est prévue avant.
- **Recherche** : une colonne chiffrée n'est plus cherchable (l'IV aléatoire interdit même
  l'égalité). **Pas d'empreinte HMAC** : aucun écran ne cherche un RIB, et une empreinte est une
  seconde copie dérivée à gouverner. Si le besoin naît, ce sera une colonne `<col>_hmac`
  (HMAC-SHA256 sous une clé **distincte** d'`APP_KEY`), par ADR.
  Voir [ADR-0082](0082-l-empreinte-des-refus-du-radar-a-sa-propre-cle.md) (TCK-2414) : premier cas, l'empreinte des refus du Radar.
  **Amendement du 2026-11-16 (TCK-614)** : hors du Radar, les empreintes passent sous `APP_HMAC_KEY`, et la commande de
  ré-chiffrement existe (`security:reencrypt`) ; une ancienne clé peut quitter `APP_PREVIOUS_KEYS` après elle —
  [ADR-0084, § Amendement du 2026-11-16](0084-les-empreintes-sous-app-key-se-lisent-sous-ses-anciennes-cles.md#amendement-du-2026-11-16--la-clé-dempreinte-distincte-et-le-retrait-dune-ancienne-app_key-tck-614).
- **Masquage** : une seule fonction, `App\Support\Masking` — `iban()` (forme `SN•• •••• ••34`) et
  `tail()` (quatre derniers caractères). Les autres masqueurs s'y ramènent.
- **Écarté** : chiffrement au niveau de PostgreSQL (`pgcrypto`) — la clé voyagerait dans chaque
  requête SQL, donc dans ses journaux et dans les `QueryException` ; chiffrement d'une clé d'un
  `jsonb` — la copie `metadata.legal_info.rib_pro` n'a aucun lecteur : elle est **supprimée**, pas
  chiffrée.

### 2. Rien de sensible dans un journal

- `App\Support\Logging\SafeExceptionContext::of()` est la forme d'une exception dans les journaux
  que ce ticket écrit ou reprend : classe, code, et pour une `QueryException` le SQLSTATE, le SQL à
  placeholders, la connexion et le **nombre** de valeurs liées ; une trace réduite à `fichier:ligne`.
  Jamais `getMessage()` (le message d'une exception est une donnée : bindings, adresse refusée par
  un serveur SMTP, valeur refusée par une validation), jamais l'objet exception.
- `bootstrap/app.php` déclare `report(QueryException)->stop()` : le rapport par défaut de toute
  `QueryException`, quelle que soit la route ou le job, est remplacé par `query_exception` +
  `SafeExceptionContext`.
- **Ce qui est garanti, exactement** (corrigé après verif-601, m4) : **toute `QueryException`**
  rapportée par le framework, les `catch` repris par ce ticket (`PropertyController::store`,
  `FlipAgencyKindOnUpgradeApproved`, `ExpirePendingBookingsJob::failed`) et `failed_jobs.exception`.
  Une version antérieure de ce paragraphe disait « la **seule** forme d'une exception dans un
  journal » : c'était faux.
- **Toute AUTRE exception rapportée** (depuis TCK-613, [§ Amendement du 2026-11-16](#amendement-du-2026-11-16--toute-exception-et-lexport-du-journal-daudit-tck-613)) :
  le rapport par défaut du framework est remplacé de même (`exception` + `SafeExceptionContext`), et
  les `catch` qui journalisent passent par la forme sûre — une garde le tient.
- **`failed_jobs.exception`** : le fournisseur de jobs échoués (`queue.failer`) est **décoré** pour
  écrire `SafeExceptionContext` (JSON) au lieu de `(string) $e`. Écarté : une purge périodique (la
  donnée vit jusqu'au passage) et `zend.exception_ignore_args` seul (il ne retire pas les valeurs du
  message). Le `payload` reste intact : il est nécessaire au rejeu. **Depuis le 2026-10-16**, sa
  durée de vie est bornée à 30 jours par `queue:prune-failed` ([§ Amendement](#amendement-du-2026-10-16--la-pièce-du-locataire-et-de-la-caution-et-la-purge-des-jobs-échoués-tck-723)) :
  l'écart de la purge vaut pour l'exception, pas pour le `payload`.
- Un modèle `Auditable` journalise une **liste blanche** (`logOnly`), jamais tout son `fillable`.
  Une donnée chiffrée n'y figure jamais ; une `Integration` journalise `credentials_changed: true`,
  sans valeur.
- Les lectures du journal (audit d'agence, audit plateforme et leurs exports) passent `properties`
  par `App\Support\Audit\PropertyRedactor` : toute clé dont le nom évoque un secret ou un
  identifiant (`password`, `token`, `rib`, `iban`, `tax_id`, `ninea`, `id_document`…) rend
  `[REDACTED]`. C'est une défense en profondeur, pas le mécanisme principal. Depuis le 2026-10-22,
  `ninea` sort en clair pour le seul sujet `Agency` ([§ Amendement](#amendement-du-2026-10-22--le-ninea-dune-personne-morale-est-une-mention-légale-publique)).

### 3. Le journal est cloisonné par l'agence de son SUJET

`activity_log.agency_id` (nullable, FK `nullOnDelete`) est résolu **à l'écriture** par
`App\Services\Audit\AuditAgencyResolver`, dans cet ordre :

1. `agency_id` passé explicitement à l'écriture (`withProperties`/attribut) ;
2. `auditAgencyId()` du sujet s'il implémente `App\Models\Contracts\HasAuditAgency` (modèles enfants :
   `LeasePayment` → bail, `BookingPayment` → réservation, `BankStatementLine` → relevé, `KycDossier`
   → agence sujet) ;
3. la colonne **réelle** `agency_id` du sujet, lue dans `getAttributes()` — **jamais** l'accesseur
   pont `User::getAgencyIdAttribute()`, qui dérive de l'acteur ;
4. sujet `Agency` → son identifiant ;
5. **sans sujet seulement** : l'agence du profil actif de la requête HTTP ;
6. sinon `null` — visible du seul super-admin.

**L'acteur n'entre jamais dans la résolution.** Un admin d'agence voit `agency_id = <agence de son
profil actif>`, et rien d'autre — actes d'autres admins et actes système compris. `indexByEntity`
résout le type en classe exacte (plus de `LIKE`) et applique le même filtre. L'export asynchrone
reçoit l'`agency_id` à la répartition : un job n'a pas de requête. Le rattrapage des lignes
existantes se fait par migration, une jointure par type de sujet.

### 4. Les consultations et les demandes de droits laissent une trace

- `App\Services\Privacy\PersonalDataAccessLogger::record(viewer, subject, surface)` écrit une
  activité `personal_data_viewed` dans le journal `PersonalDataAccess`, au plus une par (lecteur,
  sujet, surface) par fenêtre de **15 minutes** — un rafraîchissement n'est pas une seconde
  consultation. Surfaces : détail, sessions et activité d'un utilisateur, dossier et pièce KYC,
  valeurs complètes d'un bailleur, demande de passage en agence ; `global_search` est réservée à
  TCK-600.
- **Registre des demandes de droits** : table `privacy_requests` (demandeur — `user_id` nullable,
  nom, contact —, `type`, `channel`, `received_at`, `due_at`, `status`, `answered_at`,
  `response_summary`, `handled_by`, liens nullables vers `data_exports` et
  `account_deletion_requests`, preuve de réponse en média privé). Types : `access`,
  `rectification`, `opposition`, `erasure`, `portability`. Statuts : `received`, `in_progress`,
  `answered`, `rejected`, `withdrawn`. Une demande d'export crée une entrée `portability`, une
  demande d'effacement une entrée `erasure` ; l'annulation de l'effacement passe l'entrée à
  `withdrawn` **sans l'effacer**. Une demande reçue par courriel se saisit à la main. Super-admin
  seul.
- **Délai de réponse** : `config('privacy.rights_request_deadline_days')`, **30 jours** par défaut —
  valeur de travail, à confirmer par le conseil juridique avant la production (loi n° 2008-12 ;
  la déclaration à la CDP est un geste du porteur, hors code). `due_at = received_at + délai`.
- **Conservation** : les journaux `PersonalDataAccess` et `Privacy` se conservent **5 ans**, alignés
  sur la conservation KYC. La purge du journal (`activitylog:clean`, 365 jours) n'est pas planifiée
  aujourd'hui ; TCK-537, qui la planifiera, doit **exempter** ces deux journaux. *(Étendu par le
  [§ Amendement du 2026-10-25](#amendement-du-2026-10-25--le-journal-dactivité-se-conserve-par-famille-tck-2342) :
  une durée par famille, et la purge est planifiée.)* Les jobs échoués
  (`failed_jobs`, `payload` compris) se conservent **30 jours** ([§ Amendement](#amendement-du-2026-10-16--la-pièce-du-locataire-et-de-la-caution-et-la-purge-des-jobs-échoués-tck-723)).

### 5. Le KYC d'agence a une échéance

`kyc_dossiers.expires_at` = la plus petite échéance parmi les pièces **les plus récentes** de chaque
type (seule la pièce du dirigeant en porte une). À l'échéance, le dossier repasse `pending` et
l'agence perd `is_verified` **sans changer de statut** : la suspension relève de TCK-600 et serait
disproportionnée pour une pièce à renouveler. Le NINEA et le RIB professionnel d'une demande de
passage sont comparés à ceux des autres agences (forme normalisée sans aucun format supposé,
comparaison en PHP sur les valeurs déchiffrées) : un signal pour le super-admin, jamais un refus.
Aucun contrôle de forme du NINEA ni du RCCM (dette D-68).

## Conséquences

- **Perdre `APP_KEY`, c'est perdre des données**, et non plus seulement des sessions. La
  sauvegarde de la clé devient une obligation d'exploitation (`docs/infra/hebergement.md`, à porter
  par la session).
- Une colonne chiffrée ne se trie, ne se filtre ni ne se cherche plus : `requestSearchFields`
  d'`OwnerProfile` devient `['employer']`. Une écriture brute (`DB::table()->update`) sur ces colonnes
  doit poser une valeur chiffrée ou `null`, sinon la lecture lève `DecryptException` — TCK-537
  (anonymisation) écrit à travers le cast.
- Le droit d'accès reste entier : l'export `DataExportBuilder` rend les valeurs complètes au
  titulaire (`makeVisible`).
- Une ligne de journal sans agence résolue n'est visible que du super-admin : c'est le prix de
  « jamais l'acteur ».
- Le diagnostic d'une erreur SQL se fait par SQLSTATE, SQL à placeholders et `fichier:ligne` ; la
  valeur fautive ne se lit plus dans les journaux, par construction.

## Application

- Chiffrement : `OwnerProfile`, `AgencyUpgradeRequest` (casts, `$hidden`, `SENSITIVE`) ; migrations
  `encrypt_sensitive_columns_on_owner_profiles`, `encrypt_legal_identifiers_on_agency_upgrade_requests`
  ; `OwnerProfileSensitiveDataTest`, `AgencyUpgradeRequestEncryptionTest` (aller-retour du `down()`).
- Journaux : `SafeExceptionContext`, `bootstrap/app.php`, décorateur de `queue.failer` ;
  `SafeExceptionLoggingTest`, `PropertyStoreFailureLogTest`.
- Journal d'agence : `App\Models\Activity` (déclaré dans `config/activitylog.php`),
  `AuditAgencyResolver`, `PropertyRedactor` ; `AgencyAuditScopeTest`, `ActivityLogAgencyBackfillTest`.
- Consultations et registre : `PersonalDataAccessLogger`, `PrivacyRequest` ;
  `PersonalDataAccessLogTest`, `PrivacyRequestRegistryTest`, `CrossTenantAuditExportTest`.

## Amendement du 2026-10-16 — la pièce du locataire et de la caution, et la purge des jobs échoués (TCK-723)

Deux décisions du porteur (2026-10-15 et 2026-10-16), issues des pistes P23.03 et P19.07 du
[fichier de pistes](../plans/2026-10-15-pistes-d-amelioration.md). **Cet amendement ne change aucun
code** : A s'applique dans un ticket à part, B est planifié par l'implémenteur des pistes.

### A. La règle du §1 s'étend à `customers.id_number` et `guarantors.id_number`

#### Pourquoi

Relu le 2026-10-16 sur `pre-dev` (`2bbc9956`) :

- Le numéro de pièce du **bailleur** suit le §1 : `owner_profiles.id_document_number` est chiffré,
  `$hidden`, rendu masqué (`id_document_number_masked`, `Masking::tail()`), et sa valeur claire ne
  sort que par `GET /api/owners/{ownerProfile}/sensitive`, sous step-up
  (`ProtectedActions::STEP_UP`) et journalisée (`PersonalDataAccessLogger`, surface
  `owner_sensitive`).
- Le numéro de pièce du **locataire** et de la **caution** est un `varchar` en clair
  (`2026_04_17_160006_create_customers_table.php:21`, `2026_04_17_160007_create_guarantors_table.php:18`),
  sans cast (`Customer`, `Guarantor`). Il est rendu en clair à tout lecteur de la fiche :
  `CustomerResource` (l. 20) — y compris imbriqué dans un bail ou une réservation —, et
  `GuarantorController::format` (l. 93). `fields[customers]=id,id_number` le demande
  (`Customer::$queryFields`). Aucune lecture n'exige de step-up ni ne laisse de ligne
  `PersonalDataAccess`.
- Le dépôt le traitait déjà en donnée sensible partout ailleurs : hors du journal d'activité
  (`Customer::getActivitylogOptions`), hors de Meilisearch (`Customer::toSearchableArray`), hors de
  l'export CSV (`ExportDataService::customers`). La même donnée était protégée chez le bailleur et
  livrée chez son locataire.

#### Décision

**Le numéro de pièce d'identité du locataire et de la caution suit la règle du §1 sans exception :
chiffré par le cast `encrypted`, jamais en clair dans une réponse par défaut, lisible en clair par
une lecture dédiée seulement, sous step-up et journalisée.**

1. **Chiffrement** : cast `encrypted` sur `customers.id_number` et `guarantors.id_number`, passées
   en `text`. La migration chiffre l'existant par lots, de façon idempotente (une valeur déjà
   déchiffrable est laissée telle quelle), et son `down()` **déchiffre** puis rend le `varchar` —
   l'aller-retour est testé, comme `encrypt_sensitive_columns_on_owner_profiles`.
2. **Jamais en clair par défaut** : `id_number` entre dans `$hidden` des deux modèles. Les fiches,
   les listes et les formes imbriquées (`include=tenant`, `include=customer`) rendent
   `id_number_masked` (`Masking::tail()`), jamais `id_number`. Qui reçoit le masque reste réglé par
   P23.02 (le lecteur qu'admet `CustomerPolicy::view`).
3. **Hors des sparse fieldsets et de la recherche** : `id_number` quitte `Customer::$queryFields` ;
   le contrôleur ajoute la colonne au `select` pour calculer le masque, comme
   `OwnerProfileController::index`. `Guarantor` n'a pas de `$queryFields` (`fields[guarantors]` n'est
   pas ouvert) et n'en reçoit pas qui le contienne. Aucune des deux colonnes n'entre dans
   `$requestSearchFields` : une colonne chiffrée ne se cherche pas (§1, pas d'empreinte HMAC).
4. **Lecture claire dédiée**, sur le modèle d'`OwnerProfileController::sensitive` : une route `GET
   …/{id}/sensitive` par modèle, autorisée par une capacité `viewSensitive` de sa policy, inscrite
   dans `ProtectedActions::STEP_UP` — donc refusée sous impersonation par
   `EnforceImpersonationReadOnly` (ADR-0055 §3) —, et une ligne `PersonalDataAccessLogger::record()`
   par consultation, sous une surface propre à chaque modèle.
5. **Écriture inchangée pour le client de l'API** : `id_number` reste accepté en entrée
   (`Store`/`UpdateCustomerRequest`, `Store`/`UpdateGuarantorRequest`, `AttachGuarantorLeaseRequest`)
   et s'écrit à travers le cast ; une écriture brute pose une valeur chiffrée ou `null` (voir
   Conséquences).

#### Deux questions tranchées par le porteur le 2026-10-16

6. **Le revenu mensuel suit la même règle, chez la caution comme chez le bailleur.**
   `guarantors.monthly_income` et `owner_profiles.monthly_income` sont chiffrés, masqués par
   défaut et lisibles en clair par la même lecture dédiée que la pièce. Pour le bailleur, la colonne
   entre dans `OwnerProfile::SENSITIVE`. Le prix est accepté : un montant chiffré ne se trie, ne se
   filtre ni ne se somme plus côté base.
7. **Seul l'admin de l'agence lit la valeur claire**, comme pour le bailleur
   (`OwnerProfilePolicy::viewSensitive`). L'agent qui saisit le locataire ou la caution écrit la
   valeur, et ne la relit ensuite que masquée.

#### Application

Un ticket à part, écrit par l'implémenteur des pistes (P23.03, validée le 2026-10-16) : TCK-723 ne
fait que cet amendement. Gardes attendues : aller-retour
de la migration ; aucune réponse par défaut (fiche et liste de clients, `include=tenant`, fiche de caution) ne porte la
clé `id_number` ; `fields[customers]=id_number` refusé ; une lecture claire exige le step-up,
laisse une ligne `PersonalDataAccess`, et rend 403 sous impersonation. Le contrat change pour le
front, qui lit `id_number` aujourd'hui (types, formulaire client, section des cautions).

### B. Les jobs échoués sont purgés à 30 jours

#### Pourquoi

Le §2 rend `failed_jobs.exception` sûr dès l'écriture et garde le `payload` **intact**, pour le
rejeu (`SanitizingFailedJobProvider`). Le `payload` porte le job sérialisé, donc ses propriétés :
une donnée personnelle qui y entre y vit aussi longtemps que la ligne. Or rien ne purge la table :
`queue:prune-failed` n'est pas planifiée (`routes/console.php`, relu le 2026-10-16), et la file est
`database` en préproduction (`docs/infra/prod-drivers.json`). L'écart d'une purge, au §2, visait
l'exception, que le décorateur rend sûre ; le `payload` ne peut pas l'être sans perdre le rejeu —
sa durée de vie est le seul levier.

#### Décision

**Un job échoué se conserve 30 jours, `payload` compris : `queue:prune-failed --hours=720` est
planifiée chaque jour, et `queue:prune-batches` l'est aussi.** Un job échoué se rejoue dans les
30 jours, ou ne se rejoue plus. La purge ne remplace pas le décorateur du §2 : l'exception reste
sûre dès l'écriture, la purge borne le `payload`. `queue:prune-batches` garde la durée par défaut du
framework ; aucun code ne crée de lot aujourd'hui (`Bus::batch` absent d'`app/`), la planification
borne `job_batches` le jour où il en naîtra.

#### Application

La planification est faite par l'implémenteur des pistes (P19.07), hors de TCK-723. Le docblock de
`SanitizingFailedJobProvider` (« Écarté (ADR-0044) : une purge périodique ») est à reprendre avec
elle. La politique de confidentialité (`privacy.ts` §6) ne cite pas les jobs échoués : qu'elle doive
le faire relève de TCK-537.

## Amendement du 2026-10-18 — les sauvegardes gardent ce que la base a effacé (TCK-883)

Décisions du porteur du 2026-10-18, sur les pistes P42.02 et P42.06 du
[fichier de pistes](../plans/2026-10-15-pistes-d-amelioration.md).

### A. Combien de temps une donnée effacée survit

L'anonymisation et l'effacement (les demandes de droits du § 4) agissent sur la base. Les sauvegardes, elles, gardent l'état
d'avant : **une donnée effacée survit dans les sauvegardes le temps de leur rétention**, puis
disparaît avec la plus ancienne d'entre elles. Aujourd'hui (relevé de
[`hebergement.md`](../infra/hebergement.md)) :

- préproduction : 14 sauvegardes nocturnes, donc **14 jours** ;
- production (plan F3) : 30 sauvegardes nocturnes, donc **30 jours** ; avec WAL-G
  ([ADR-0069](0069-deux-environnements-dokploy-configuration-hors-de-github.md) § 5), 14 jours de
  journaux en plus de la sauvegarde de base la plus ancienne qu'ils supposent.

Ce délai est écrit ici pour qu'il puisse être dit à un utilisateur ; le texte public qui l'annonce
relève de TCK-537.

### B. Une restauration rejoue les effacements postérieurs à la sauvegarde

Restaurer une sauvegarde antérieure à un effacement rendrait le compte en clair, et effacerait en
même temps la trace (`account_deletion_requests`, `privacy_requests`) qui permettrait de le
retrouver. **La liste des effacements se tient donc aussi hors de la base**, et la procédure
« Après une restauration » de `hebergement.md` rejoue ceux qui sont postérieurs à l'instant
restauré.

Sa forme ([TCK-885](../backlog/tickets/doing/TCK-885-liste-des-effacements-hors-de-la-base.md)) :
**chaque effacement exécuté écrit un objet sur le disque privé des médias**
(`config('media-library.disk_name')` : `local` en dev et en test, `r2-private` en préproduction et
en production), sous `effacements/AAAA-MM-JJ/<user_id>-<AAAAMMJJTHHMMSSZ>.json`, qui ne contient
que l'identifiant du compte et l'instant — ni courriel, ni nom, ni téléphone
(`App\Services\Account\ErasureLedger`).

- **Pourquoi ce support** : le seau privé vit hors du serveur ; il est copié chaque nuit dans
  `vps-sauvegardes/takussan-preview-private/` (`deploy/server/sauvegarde-seau-prive.sh`), et
  `vps-sauvegardes` porte un verrou de rétention de 7 jours ([ADR-0069](0069-deux-environnements-dokploy-configuration-hors-de-github.md)). Aucun
  jeton ni variable d'environnement de plus. L'export nocturne vers le seau des sauvegardes,
  envisagé d'abord, aurait demandé à l'application une écriture sur `vps-sauvegardes`, qu'elle n'a
  pas, et laissé jusqu'à 24 h d'effacements sans trace.
- **La copie de la liste n'est jamais tournée** (amendement du 2026-10-30,
  [TCK-2407](../backlog/tickets/review/TCK-2407-sauvegarde-du-seau-prive-conserve-les-fichiers-purges.md)).
  Depuis [ADR-0029 amendé](0029-medias-sur-r2-servis-par-cloudflare-transformations.md), le seau
  privé se copie en instantanés datés gardés 14 jours. Ils ne portent la liste que tant qu'elle vit
  dans le seau. Le préfixe `effacements/` a donc, en plus, une copie qui ne supprime rien et ne
  tourne pas : `vps-sauvegardes/takussan-preview-private/effacements/`, mise à jour à chaque passage
  et exclue du retrait de l'ancienne copie. Si le préfixe disparaît du seau (VPS compromis, erreur
  d'exploitation), la liste survit à la rotation. Elle ne porte que l'identifiant et l'instant : la
  garder sans limite ne contredit pas la rétention de 14 jours des sauvegardes.
- **Un objet par effacement** : un objet S3 ne s'allonge pas ; un journal unique serait un
  lire-réécrire concurrent.
- **L'objet s'écrit avant l'effacement, et un échec l'annule** : le disque qui refuse fait sortir
  `AccountDeletionService::executeDeletion()` avant tout effet (ni courriel, ni anonymisation,
  `executed_at` nul) ; `account:execute-deletions` le journalise, sort en 1 et retente au passage
  suivant. Écrit après le commit, un échec scellerait un effacement sans trace — le compte même
  que cette liste existe pour retrouver.
- **La lecture** : `php artisan account:list-erasures --since=<instant restauré>` dit, pour chaque
  compte de la liste, ce qu'en garde la base courante (`effacé`, `absent`, `à ré-effacer`) ;
  `--execute` ré-efface ceux qu'elle a en clair, sans renvoyer le courriel de confirmation.

⚠ Le seau privé de **production** (`takussan-prod-private`) n'existe pas encore : sa copie
nocturne vers `vps-sauvegardes` se pose avec lui (plan d'auto-hébergement, F1 étape 6), sans quoi
la liste de production ne vivrait qu'à un endroit.

### C. La clé se garde hors du serveur

`APP_KEY` chiffre les colonnes du § 1 : une restauration sans la clé de la même époque est une
restauration ratée. Chaque environnement range sa clé **hors du serveur** (gestionnaire de mots de
passe du porteur), et le relevé de `hebergement.md` porte son **empreinte** (12 premiers caractères
du `sha256`), qui se compare sans afficher la clé. Le plan F3 range la clé de production avant le
premier déploiement.

### D. Le volume `storage` de production ne se sauvegarde plus

Depuis ADR-0029, les médias sont sur R2 et le volume `storage` ne porte plus que des fichiers
temporaires, dont les archives d'export RGPD que `PurgeExpiredDataExports` supprime. Sa sauvegarde
les aurait gardées 14 jours de plus que leur purge. La préproduction l'a désactivée le 2026-09-22 ;
le plan F3 ne la crée plus pour la production.

## Amendement du 2026-10-22 — le NINEA d'une personne morale est une mention légale publique

Décision du porteur du 2026-10-22, sur la piste P84.01 du
[fichier de pistes](../plans/2026-10-15-pistes-d-amelioration.md). **Cet amendement ne change aucun
code** : l'alignement du journal (point 3 ci-dessous) revient à l'implémenteur des pistes.

### Ce qui a été constaté

Relu le 2026-10-22 sur `pre-dev` (`fbf2acedf`) :

- Le § 1 chiffre `agency_upgrade_requests.ninea` et ne nomme `agencies.ninea` nulle part
  (`grep -n ninea` sur cet ADR, avant cet amendement : l. 17, 45, 103, 157, 160).
- Au passage en `standard`, le flip recopie le NINEA de la demande dans la colonne en clair
  `agencies.ninea` quand elle est vide (`AgencyKindFlipService.php:61-66`, `:94-105`).
- La même valeur reçoit ensuite des traitements contraires :
  - masquée (`Masking::tail`) dans toute réponse sur la demande, hors du détail de la console
    (`AgencyUpgradeRequestResource.php:41`) ;
  - rendue en clair par `AgencyResource` (`:52`) ;
  - cherchable dans `Agency::$queryFields` (`Agency.php:100`) et par la recherche globale de la
    console (`AdminGlobalSearchService.php:127-130`) ;
  - imprimée au pied des factures et des relevés (`pdf/invoices/default.blade.php:26`,
    `pdf/statements/owner.blade.php:8`) ;
  - journalisée en clair dans `attribute_changes`, puisque `ninea` est dans `Agency::AUDIT_ONLY`
    (`Agency.php:42-46`), ce que `GovernanceAuditTest.php:129-146` éprouve ;
  - puis rendue `[REDACTED]` à la lecture, puisque `ninea` est un segment d'identifiant de
    `PropertyRedactor` (`:41`). Des lectures du journal, seuls les exports rendent `attribute_changes` : l'export du journal
    (`ActivityLogExporter.php:139-143`) et l'export des données d'un utilisateur
    (`DataExportBuilder.php:177-178`). Les listes JSON du journal ne rendent que `properties`.
- La raison n'était écrite que dans deux commentaires (`Agency.php:36-41`, « décision du
  2026-10-08 » ; `SharedLegalIdentifierDetector.php:25-27`, « mention légale publique ») et dans les
  tickets : la note du porteur du 2026-10-08 dans TCK-601 (l. 39-43) et l'exclusion motivée de
  TCK-594 (l. 256-264). ADR-0039 § 7 en fait une mention légale imprimée sur la facture (l. 286-289),
  `models-spec.md` la décrit « NINEA (mention légale) » (l. 542).

**Le caractère public du NINEA d'une entreprise est la position du porteur** (2026-10-08, reprise le
2026-10-22). Aucun texte de droit sénégalais ne le fonde dans le dépôt ; le dépôt l'applique déjà
(factures, relevés, et la page de l'éditeur, qui doit porter le sien : `editeur.ts:12,32`).

### Décision

**Le NINEA d'une agence `standard` est une mention légale publique de personne morale, et non une
donnée personnelle sensible au sens du § 1 : il vit en clair dans `agencies.ninea`. Celui de la
demande de passage reste chiffré et masqué le temps de la revue.**

1. **`agencies.ninea` est en clair**, sans cast ni `$hidden`. Il se rend, se cherche, s'imprime et se
   journalise comme les autres mentions légales (`legal_name`, `rccm`, `legal_address`).
2. **`agency_upgrade_requests.ninea` ne change pas** : chiffré, `$hidden`, masqué dans toute réponse
   hors du détail de la console, dont la lecture claire est journalisée (§ 4). Une demande est une
   pièce de dossier, refusable, saisie avant toute vérification. Elle n'est pas encore la mention de
   l'entreprise. La copie dans `agencies.ninea` au flip est le moment où la valeur devient publique.
3. **Le journal le rend en clair pour le seul sujet `Agency`** : à la lecture, la clé `ninea` d'une
   ligne dont `subject_type` est `Agency` sort de `PropertyRedactor`. Pour tout autre sujet, et pour
   toute autre clé d'identifiant d'une ligne d'agence (`rib`, `rib_pro`…), l'expurgation reste
   entière.

### Les bornes de l'exception

- **Une agence `standard`, c'est-à-dire une personne morale.** Une agence `individual` (l'hôte, une
  personne physique) ne peut pas écrire de NINEA : les mentions légales y sont `prohibited`
  (`AgencyUpdateRequest.php:107-125`), et le flip ne les recopie qu'en passant à `standard`.
- **Le NINEA d'une personne physique reste chiffré** : `owner_profiles.tax_id` (« Numéro fiscal /
  NINEA », `models-spec.md:2259`) suit le § 1 sans changement, et la pièce `ninea` d'un bailleur est
  un document privé (`OwnerProfileController.php:37`, `PersonalDataAccessLogger.php:60`).
- **Le RIB professionnel n'est pas concerné** : il ne vit que dans la demande, chiffré, et n'est
  jamais recopié (`AgencyKindFlipService.php:47-49`).

### Ce qu'elle change, ce qu'elle ne change pas

- Elle **écrit** une exception que le code appliquait depuis TCK-594 ; elle n'expose rien de neuf
  dans les réponses.
- Elle **change** la lecture du journal : l'export d'un changement de NINEA d'agence montrera
  l'ancienne et la nouvelle valeur, au lieu de `[REDACTED]`.
- Elle **ne change pas** le § 2 pour les autres sujets : `ninea` reste un segment d'identifiant de
  `PropertyRedactor`. Une ligne dont le sujet n'est pas une agence et qui porterait un `ninea` (un
  bien, une demande) reste expurgée.

### Ce qui la garde

- Aujourd'hui : `AgencyUpdateRequest` (`prohibited` pour `individual`) borne l'exception aux
  personnes morales ; `EncryptedColumnsAreHiddenTest` et `AgencyUpgradeRequestEncryptionTest` gardent
  le chiffrement et le `$hidden` de la demande ; `AgencyAuditScopeTest.php:269-319` garde
  l'expurgation de `ninea` sur un sujet `Property`, et doit rester vert.
- À écrire avec le point 3, par l'implémenteur des pistes : un test qui exporte la ligne
  d'un changement de NINEA d'agence et y lit la valeur en clair, à côté d'une clé `rib` de la même
  ligne toujours `[REDACTED]`. Avec l'ablation : sans la règle par sujet, la valeur sort
  `[REDACTED]`.

## Amendement du 2026-10-25 — le journal d'activité se conserve par famille (TCK-2342)

Décision du porteur du 2026-10-25, sur la piste P19.04 (angle 19 du fichier de pistes,
`docs/plans/2026-10-15-pistes-d-amelioration.md`). Elle étend la ligne *Conservation* du § 4. Relu
sur `pre-dev` f10a94ff3. Ticket :
[TCK-2342](../backlog/tickets/done/TCK-2342-purge-du-journal-d-activite-par-famille.md), qui fait la
partie « purge du journal » de [TCK-537](../backlog/tickets/done/TCK-537-ecarts-entre-la-politique-de-confidentialite-et-le-code.md).

### Constat

- Rien ne purgeait `activity_log` : `activitylog:clean` n'était pas planifiée, alors que la politique
  de confidentialité promet 12 mois (`privacy.ts` § 6).
- La commande du paquet purge un journal ou tous, sans exclusion (`CleanActivitylogCommand`). Le
  § 4 n'exemptait que `PersonalDataAccess` et `Privacy`, quand la console tient onze journaux pour
  sensibles (`CrossTenantAuditController::SENSITIVE_LOG_NAMES`), que la suppression de compte écrit
  sous `Account`, et que `Auditable` écrit les pièces comptables sous le nom court de leur modèle,
  pièces que la politique et l'Acte uniforme OHADA gardent 10 ans. Une purge à 365 jours les aurait
  effacés.

### Décision

**Le journal d'activité se conserve par famille de journaux (`log_name`), et la durée de chaque
famille est écrite dans la politique de confidentialité :**

- **12 mois** par défaut, et pour tout journal qu'aucune liste ne nomme (`log_name` nul compris) ;
- **5 ans** pour `PersonalDataAccess`, `Privacy`, `Security`, `UserSupport`, `KYC`, `KycDossier`,
  `Account`, `Membership`, `AgencyRole`, `Integration` et `export` ;
- **10 ans** pour les pièces comptables : `LeasePayment`, `BookingPayment`, `Invoice`, `Payout`,
  `PlatformPayout`, `CommissionEntry`, `Billing`.

La purge est une commande maison, `audit:prune-activity-log` (`App\Console\Commands\PruneActivityLog`,
qui porte les deux listes et les trois durées), planifiée chaque jour à 04:10 (Dakar),
`withoutOverlapping`. Elle supprime par lots au-delà de la durée comptée depuis `created_at`, et
une seconde exécution ne trouve rien. 12 mois se comptent en mois, comme la politique l'écrit.

### Ce qui n'est pas gardé

- **`activitylog:clean`** reste enregistrée par le paquet, non planifiée, et ne sait rien exclure.
  Lancée à la main sans `--days`, elle purge à `activitylog.clean_after_days`, porté de 365 à
  **3653 jours** (10 ans, la plus longue durée de la purge par famille) : elle n'efface plus une
  pièce comptable ni un journal de preuve qu'on doit garder (test
  `test_activitylog_clean_lancee_a_la_main_n_efface_pas_une_piece_comptable_de_deux_ans`, rouge à
  365). C'est la clé de la v5 du paquet ; `delete_records_older_than_days`, celle de la v4, serait
  ignorée (mesuré : rouge). Un `--days` explicite passe outre, comme tout geste d'exploitant.
- **Un journal neuf** relève des 12 mois tant qu'il n'est nommé dans aucune liste : rien ne relie la
  liste de la console (`SENSITIVE_LOG_NAMES`) à celle de la purge, qui diffèrent déjà (`PrivacyRequest`,
  que la console nomme et sous lequel aucun code n'écrit).
- Les sauvegardes gardent une ligne purgée le temps de leur rétention (§ Amendement du 2026-10-18).

### Application

- `PruneActivityLog` et sa ligne de `routes/console.php` ; `config/activitylog.php`
  (`clean_after_days` = 3653) ; `privacy.ts` § 6 (`fr`, `en`) et
  `VERSION_DOCUMENTS` au 25 octobre 2026 ; TCK-537 (contrainte 5, AC3b).
- **Gardes**, vérifiées par ablation (`tests/Feature/Console/PruneActivityLogCommandTest.php`) : un
  cas par journal de chaque famille (un nom retiré d'une liste → son cas rougit), la frontière de
  chaque durée, le `log_name` nul, les lots, la seconde exécution, la planification ;
  `takussan-web/src/content/legal/__tests__/textes.test.ts` pour le texte.

## Amendement du 2026-11-16 — toute exception, et l'export du journal d'audit (TCK-613)

Le §2 garantissait la forme sûre pour les seules `QueryException` et trois `catch` ; il listait en
« limites connues » le reste, renvoyé à un ticket de suite. TCK-613 les ferme.

### A. Toute exception rapportée passe par `SafeExceptionContext`

- `bootstrap/app.php` enregistre, **en dernier**, un rapporteur `Throwable` qui **remplace**
  (`->stop()`) le rapport par défaut : `Log::error('exception', SafeExceptionContext::of($e) +
  ['user_id' => …])`. Il ne court-circuite ni la ligne JSON du canal `exceptions` (TCK-2356), ni
  `query_exception`. `dontReport` reste respecté : le framework le juge avant tout rapporteur. Ni le
  message, ni `context()` de l'exception, ni l'objet. Aucun rapporteur tiers n'est branché ; celui
  qui le serait reçoit la même forme, s'il s'enregistre comme les autres par `report()`.
- Les sites qui journalisaient `getMessage()` à la main (pilotes SMS et WhatsApp, envoi vocal,
  jobs de médias, `PropertyVisitController`, `PdfImageEmbedder`) passent par la forme sûre ;
  l'erreur d'un relevé d'accusés Mtarget ne porte plus que la classe de l'exception.
- **La garde** : `tests/Feature/Logging/NoPersonalDataInLogsTest.php` balaie `app/` et rougit sur
  tout appel `Log::…`/`logger(…)` qui reçoit `getMessage()`, ou une variable d'exception telle quelle
  (`=> $e`, `(string) $e`). Les sorties de console (`$this->error(…)`) n'en sont pas : elles ne vont
  à aucun journal. Une exemption s'écrit dans la garde, avec son motif.
- Les pilotes de journal : `LogWhatsappDriver` écrit, comme `LogSmsDriver` (TCK-1025), les quatre
  derniers chiffres du numéro et la **longueur** du texte, jamais le texte — qui porte un code ou
  un lien porteur `/pay/{jeton}` quand `SMS_LOG_FALLBACK` est actif.

### B. L'export du journal d'audit n'est plus un droit au porteur

- `GET /api/activity-logs/export/download` est sous `auth:sanctum` ; le demandeur porté par le chemin
  signé doit être l'appelant (403 à tout autre, super-admin compris) ; chaque téléchargement écrit
  une ligne `export` / `audit_export_downloaded` (le fichier, jamais son contenu), de la famille
  gardée 5 ans (TCK-2342). Le fichier est purgé à l'échéance du lien (TCK-1143).
- La signature est **relative** (`absolute: false`, `hasValidRelativeSignature()`) : le front la
  relaie par son BFF, dont l'hôte amont n'est pas celui du lien. Le lien du courriel vise le front
  (`/api/activity-logs/export/download?…`, route handler) ; la console télécharge par son relais
  `/api/super-admin/audit/export/download`, une seconde route de l'API signée pour son propre chemin.
- L'export ne porte plus l'adresse des auteurs : `causer_email` devient `causer_id` et `causer_name`,
  comme l'historique d'un objet (TCK-2763).

## Amendement du 2026-11-16 (TCK-537) — preuve du consentement, effacement des profils, trois purges

**Preuve du consentement.** Une table `consent_proofs`, en ajout seul : une ligne par document accepté
(`terms`, `privacy`), avec la version (`PublishReadiness::TERMS_VERSION`, reflet gardé de
`VERSION_DOCUMENTS`, qui fait foi), le geste (`register`, `host_onboarding`, `offer`, `publish`,
`phone_login`, `radar_claim`), l'adresse IP et l'instant. Écrite par `ConsentLedger` là où une case
est cochée, jamais présumée ailleurs. `users.terms_accepted_at` reste ce qu'il était : la date qui
gouverne la case de la première publication, pas une preuve.

**Effacement des profils.** À l'exécution d'une suppression de compte, les colonnes identifiantes de
chaque profil (`AccountDeletionService::IDENTIFYING_PROFILE_COLUMNS`) passent à nul par requête de
masse — sans événement, donc sans copie au journal —, profils déjà terminés compris ; les moyens de
versement perdent IBAN, titulaire et relevé, la forme masquée reste. Les lignes comptables demeurent
(10 ans, OHADA), détachées de l'identité.

**Trois purges planifiées**, idempotentes : `kyc:prune-ended-pieces` (pièces de vérification d'un
profil terminé depuis 5 ans ; dossier KYC d'une agence supprimée depuis 5 ans — le mandat de gestion
et les documents `other` n'en sont pas), `crm:prune-contact-leads` (demande sans compte dont le
dernier échange — la plus récente de ses quatre dates — a plus de 3 ans), `account:prune-consent-proofs`
(5 ans après l'effacement du compte). Les durées sont des constantes de commande, comme pour
`audit:prune-activity-log`.

## Amendement du 2026-12-26 — un effacement décidé par la plateforme le dit

*Décisions du porteur du 2026-12-26 (« ok pour tout »), pistes P334.04 et P334.05.*

1. La demande d'effacement garde son origine, la personne ou la plateforme, et l'opérateur qui a décidé.
2. Décidée par la plateforme, elle n'entre pas au registre des droits comme une demande de la personne. Son courriel et son bandeau disent
   que Takussan l'a décidée, et comment la contester. La contestation annule l'effacement, comme avant, et prévient l'opérateur.
3. Une demande en cours ne se réécrit pas : en redemander une rend celle qui existe, échéance et motif inchangés. Si elle vient de la
   plateforme, la demande de la personne s'inscrit alors au registre, avec la même échéance.

## Amendement du 2026-12-26 — ce que l'agence lit au journal

*Décisions du porteur du 2026-12-26 (« ok pour tout »), pistes P348.01, P348.03, P348.04 et P348.05. Précise le § 3.*

**Constat.** Des écrans de la console annoncent un motif « gardé au journal », que l'agence visée lisait pourtant, avec l'adresse de l'opérateur.
À l'inverse, des écrans de l'agence promettent un motif que son journal ne montre pas, et quatre sujets n'y entraient jamais.

**Décision.**

1. **La précision d'un retrait reste à la plateforme.** Quand elle masque ou retire un bien, le bailleur et l'agence n'en reçoivent que le
   motif choisi dans la liste : dans l'avis, sur la fiche et au journal. Le motif d'un refus ou d'une correction demandée est écrit pour
   l'auteur du bien et lui reste servi.
2. **D'un geste de la plateforme, l'agence lit la ligne, le nom de l'opérateur et le motif codé**, jamais son adresse ni le texte libre.
   Seul un motif que l'écran annonce transmis à l'agence lui est servi : il se déclare, et tout autre est retenu par défaut. La règle vaut
   pour la liste, l'historique d'un objet et l'export.
3. **Une ligne s'ouvre et montre le motif et la référence de paiement**, rien d'autre du contenu de l'événement, sous la règle du point 2.
4. **`Task`, `Inventory`, `TenantOnboardingChecklist` et `Document` rendent l'agence de leur parent.** Une pièce de profil (carte
   d'identité, RIB) n'en rend aucune : ses lignes restent à la seule console. Les lignes déjà écrites sont rattachées par migration.

**Ce qui ne change pas.** La console lit tout. Les points 1 et 2 s'appliquent à la lecture : aucune ligne du journal n'est réécrite pour eux,
et un avis déjà envoyé reste tel qu'il est parti.
