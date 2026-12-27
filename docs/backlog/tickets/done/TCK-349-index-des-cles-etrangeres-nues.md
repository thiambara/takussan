---
id: TCK-349
title: "Indexer les clés étrangères nues que la mesure justifie (~142 nues au 2026-11-16, à recompter à la reprise)"
status: done
phase: P3
family: technique
estimate: M
wave: 44
created: 2026-08-22
updated: 2026-12-27
depends_on: [TCK-343]
blocks: []
spec_refs:
  models:
    - docs/models-spec.md
tags: [back, postgresql, performance]
---

## Livré le 2026-12-27 : neuf index créés, 151 clés écartées

**Pourquoi l'ajournement est levé.** Il attendait la distribution réelle. Elle décide entre deux plans quand un index
existe déjà ; elle ne change rien quand **aucun** index ne sert la colonne : la seule issue est alors de parcourir la
table. On mesure donc la lecture, pas la distribution. Ce que ce relevé ne dit pas : les temps exacts de production, ni
si les index **déjà posés** sont tous empruntés. Cette seconde question se lira dans `pg_stat_user_indexes` après la
mise en service ; elle n'est pas un critère de ce ticket.

**Banc (fabriqué, et dit comme tel).** Base semée puis gonflée **en ordre aléatoire** à un volume supposé après environ
trois ans, 500 agences : 2 M de messages, 1 M d'échéances de bail, 300 000 visites, 300 000 documents, 100 000
paiements de réservation, 100 000 interventions, 100 000 clients, 50 000 biens, 50 000 avis. PostgreSQL 17, `ANALYZE`
avant chaque relevé, troisième passage retenu (cache chaud). Les vrais services ont été appelés, leurs `SELECT`
capturés puis expliqués ; les relevés ci-dessous isolent le filtre de chacun.

### Inventaire (catalogue PostgreSQL, 2026-12-27)

**399 clés étrangères à une colonne, 160 sans index utilisable** : 139 vers un parent en suppression douce (dont 112
vers `users`), 21 vers un parent en suppression réelle. Après la migration : 151.

```sql
SELECT count(*) AS total,
       count(*) FILTER (WHERE NOT idx) AS nues,
       count(*) FILTER (WHERE NOT idx AND doux) AS parent_en_suppression_douce
FROM (
  SELECT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1]
                   AND i.indpred IS NULL AND i.indisvalid) AS idx,
         EXISTS (SELECT 1 FROM pg_attribute p WHERE p.attrelid = c.confrelid AND p.attname = 'deleted_at'
                   AND NOT p.attisdropped) AS doux
  FROM pg_constraint c WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1
) f;
```

### Les neuf index (`2026_12_27_349010_index_hot_foreign_keys.php`)

`EXPLAIN (ANALYZE, BUFFERS)` ; un tampon vaut 8 Ko.

| Index | Lecture servie dans `takussan-api/app/` | Sans | Avec | Taille |
|---|---|---|---|---|
| `property_visits (customer_id, scheduled_at)` | `Services/Crm/CustomerTimeline.php:167`, `CustomerNextActionQuery.php:84`, `CustomerFollowUpQuery.php:138` | parcours parallèle, 23,7 ms, 4 960 tampons | 0,02 ms, 12 | 9,3 Mo |
| `property_visits (agent_id, scheduled_at)` | `Services/Visit/VisitSchedulingService.php:262` (sous verrou de l'agent), `Services/Calendar/CalendarEventCollector.php:270` | 0,31 ms, 286 (fenêtre d'un jour, par l'index de date) | 0,01 ms, 3 | 9,3 Mo |
| `lease_payments (payer_id, due_date)` | `Services/Dashboard/DashboardTenantService.php:43` et `:97`, `Services/Payments/PaymentHistory.php:613` | parcours parallèle, 103 ms, 82 990 | 0,01 ms, 12 | 30 Mo |
| `lease_payments (platform_payout_id)` | `Services/Billing/PlatformPayoutService.php:376` et `:386` | parcours parallèle, 176 ms, 82 912 | 0,03 ms, 47 | 6,9 Mo |
| `booking_payments (platform_payout_id)` | `Services/Billing/PlatformPayoutService.php:373` et `:385` | parcours, 21,7 ms, 7 129 | 0,01 ms, 9 | 0,8 Mo |
| `reviews (author_id)` | `Http/Controllers/Api/ReviewController.php:83` | parcours, 5,0 ms, 1 474 | 0,01 ms, 4 | 0,8 Mo |
| `maintenance_requests (requester_id)` | `Services/Dashboard/DashboardTenantService.php:125` | parcours, 25,2 ms, 3 419 | 0,01 ms, 6 | 1,2 Mo |
| `documents (uploaded_by)` | `Services/Dashboard/DashboardTenantService.php:133` | parcours parallèle, 32,7 ms, 7 389 | 0,02 ms, 22 | 2,5 Mo |
| `properties (parent_id)` | `Http/Controllers/Api/PropertyChildrenController.php:23` | parcours, 13,5 ms, 3 824 | 0,03 ms, 30 | 0,4 Mo |

Sur le service entier, toutes requêtes comprises : page du fil d'un client **2 426 → 1,0 ms**, tri par prochaine action
579 → 1,0 ms, filtre « à relancer » 700 → 0,4 ms, accueil du locataire 280 → 0,4 ms, paiements d'un reversement
427 → 0,5 ms, créneau d'un agent (sans borne haute proche) 26 → 0,2 ms. Chaque index a aussi été retiré seul : sa
lecture redevient lente à chaque fois.

**Ce qu'ils coûtent à l'écriture.** 50 000 lignes insérées d'un bloc, avec les index du banc (dont un troisième sur
les visites, écarté depuis) puis sans : visites 1,99 s contre 1,25 s, échéances 5,56 s contre 3,95 s, soit 15 et 32 µs
de plus par ligne. Ces lignes naissent une à une d'un geste humain ou par échéancier : le coût ne se voit pas.

### Les 151 clés écartées, et pourquoi

1. **139 − 7 = 132 vers un parent en suppression douce.** Supprimer le parent est un `UPDATE` : aucun contrôle de clé
   ne se déclenche. Reste la lecture, cherchée colonne par colonne dans `app/` :
   - **traces d'auteur** (`*_by`, `*_by_id`, `conducted_by`, `collector_id`…) : lues avec leur ligne, jamais comme
     filtre d'une page chaude ; au plus par l'export ou l'effacement d'un compte, rares et en tâche de fond ;
   - `property_visits.visitor_id` : **mesuré, aucun gain**. Ses lectures le joignent par `OR` à d'autres branches
     (`VisitesLisibles`) et le planificateur ne l'emprunte pas ;
   - `booking_payments.payer_id` : 19 → 0,1 ms, mais seulement à l'export et à la suppression d'un compte ;
   - `messages.sender_id`, `message_relays.user_id` et `.customer_id` : toujours filtrés **dans un fil**, que l'index
     de `conversation_id` borne déjà ;
   - `favorites.property_id` : toujours filtré avec `user_id`, déjà indexé ; `leases.property_id` : servi par
     `(status, property_id)`, 0,9 ms ;
   - `conversations.lease_id`, `.maintenance_request_id`, `.last_message_id` : branches d'un `OR` ou jointure vers le
     parent, dont la clé primaire sert ; `leases.early_termination_invoice_id` : lu sur un bail déjà désigné par sa clé ;
   - le reste (profils, dossiers, états des lieux, invitations, configuration) : quelques centaines à quelques milliers
     de lignes, volume négligeable.
2. **21 − 2 = 19 vers un parent en suppression réelle.** Quatre parents ont un chemin de suppression dans `app/` :
   `agency_roles` (`Agency/RoleController.php:137`), `property_calendar_feeds` (`PropertyCalendarFeedController.php:66`),
   `alert_rules` (`AlertRuleService.php:94`) et `activity_log` (purge planifiée). Les trois premiers sont des gestes
   rares sur de petites tables. Pour le dernier, supprimer 1 000 lignes a coûté 2,5 ms de contrôle sur
   `alert_triggers`, vide sur le banc et purgée à 180 jours. `bank_statement_lines` (6 clés), `plans`, `ai_calls`,
   `message_relays`, `data_exports`, `account_deletion_requests`, `property_visits` : aucun chemin trouvé.

**Reste lent, et aucun index simple ne le corrige** : `VisitesLisibles` (220 à 360 ms), `InterventionsLisibles` (520 à
800 ms) et `ReviewEligibility::opportunities` (208 ms) au volume du banc. Leur `OR` entre sous-requêtes demande une
réécriture, pas un index : c'est un autre travail.

**Preuves.** `HotForeignKeysAreIndexedTest` : 9 échecs avant la migration, 9 réussites après. `migrate` →
`rollback --step=1` → `migrate` sur la base semée et gonflée : 9 index, 0, puis 9.

## Re-vérification du 2026-11-16 (sur dev @ 9112194ec)

**Verdict : bloqué externe.** La condition de reprise écrite plus bas (« que l'API serve en
production et que les tables portent des lignes », TCK-288) n'est pas remplie : l'API n'a jamais
servi en production (phase F, TCK-517). Seul commit citant le ticket : `85df97ee7` (l'ajournement).

**Nouveau recompte** (catalogue PostgreSQL de la base locale, même prédicat que
`AgencyIdIsIndexedTest` généralisé à `pg_constraint contype='f'` : FK à une colonne, « utilisable » =
`indkey[0]` est la colonne et `indpred IS NULL`) : **342 FK à une colonne, 136 nues** sur la base
locale, plus les 12 migrations du 2026-11-15 en attente (+11 FK, dont +6 nues, toutes vers `users`)
→ **~353 FK à une colonne, ~142 nues à la tête de `dev` : 124 vers un parent en soft delete
(dont ~99 vers `users`), 18 vers un parent en suppression dure.** `forceDelete` : 0 occurrence dans
`app/` — l'argument « soft delete = aucun contrôle de FK » tient toujours pour les 124.

**Reste à faire** : rien avant la production. À la reprise : recompter, puis la démarche du ticket,
en commençant par `pg_stat_user_indexes.idx_scan`. Facultatif dès maintenant : trier les 18 FK à
parent en suppression dure qui ont un chemin de suppression réel dans `app/` (p. ex. `agency_roles`,
`property_calendar_feeds`) — le seul tri qui ne dépend pas de la distribution.

## Contexte

**PostgreSQL n'indexe pas automatiquement une clé étrangère, là où InnoDB le faisait.** C'est le
piège n°8 du `CLAUDE.md` racine, et la contrepartie directe d'ADR-0020 : les 164 FK du dépôt étaient
indexées gratuitement, aucune ne l'est plus.

Mesuré le 2026-08-22 sur la base semée, dans le cadre de TCK-343 : **164 FK à une colonne, dont 88
sans index utilisable** (colonne FK en première position d'un index non partiel). TCK-343 en a
traité **3** — les colonnes `agency_id` de `payouts`, `integrations` et `invitations`, justifiées par
la lecture et gardées par `AgencyIdIsIndexedTest`. **Il en reste 85.**

> Recompté le 2026-11-16 : **353 FK à une colonne, 142 sans index utilisable**, dont 124 vers un
> parent en soft delete et 18 vers un parent en suppression dure (voir la re-vérification en tête).

## ⚠ La conclusion à ne pas tirer : « il reste 85 index à créer »

Le travail de TCK-343 a surtout établi **pourquoi la plupart ne méritent rien**, et ce raisonnement
est le point de départ ici :

- **78 des 88 pointaient vers un parent en SOFT DELETE.** `User` et 27 autres modèles portent
  `deleted_at` : `->delete()` y est un `UPDATE`, et **aucun contrôle de FK ne se déclenche**. Mesuré :
  `UPDATE users SET deleted_at = now()` → 0,456 ms, plan **sans un seul nœud `Trigger`**. Leur
  `ON DELETE SET NULL` est du code mort tant que rien ne fait de suppression dure.
  *Indexer pour un `ON DELETE` qui ne se déclenche jamais, c'est payer l'écriture sans rien acheter.*
- *(Au 2026-11-16 : 124 / 18. Les 18 ajoutent aux 10 d'origine `agency_roles` (×4, `ON DELETE
  RESTRICT`), `plans`, `ai_calls`, `property_visits`, `account_deletion_requests`, `data_exports`,
  `property_calendar_feeds` (`CASCADE`).)*
- **10 ont un parent en suppression dure**, et là le coût est réel : supprimer une ligne de
  `bank_statement_lines` coûte 1,124 ms dont **1,064 ms de contrôles de FK** (3 nœuds `Trigger`
  scannant `lease_payments`, `invoices`, `booking_payments`), ramenés à 0,597 ms avec les index.
  **Mais aucun site de suppression de `bank_statement_lines` ni de `platform_payouts` n'existe dans
  `app/`** — le gain porte sur une opération qui n'a pas lieu.

## Ce qu'il y a à faire

1. **Rejouer l'inventaire** — il se recompte, il ne se recopie pas. La requête est dans l'en-tête de
   `2026_08_22_090000_add_agency_id_indexes_on_scoped_tables.php`, et
   `AgencyIdIsIndexedTest::test_toute_colonne_agency_id_porte_un_index_utilisable` en porte la forme
   exacte pour `agency_id`.
2. **Trier par ce qui EXÉCUTE la requête, pas par ce qui la rend possible.** Une FK mérite un index
   quand une lecture chaude la filtre, ou quand son parent est réellement supprimé. Les deux se
   vérifient dans `app/`, pas dans le schéma.
3. **Mesurer avec `EXPLAIN (ANALYZE, BUFFERS)`** — et se méfier du seed, qui ne peut pas trancher
   pour deux raisons indépendantes établies par TCK-343 :
   - il est trop petit (une table de quelques milliers de lignes tient en mémoire, et PostgreSQL
     préférera un `Seq Scan` quel que soit l'index) ;
   - **il est trié.** `pg_stats` donne une corrélation de **1,0** sur `payouts.agency_id` : le seed a
     inséré agence par agence, si bien qu'un `Index Scan` y lit une tranche CONTIGUË et fabrique un
     gain qui n'existe pas en production. En cassant l'ordre physique, ce gain disparaît.

   La sortie honnête est d'extrapoler explicitement — gonfler une table à une forme réaliste, le
   DIRE, et mesurer là — comme TCK-343 l'a fait (800 000 lignes, 500 agences, ordre aléatoire).
4. **Préférer le composite quand la table se liste triée.** L'essentiel du gain mesuré par TCK-343 ne
   venait pas du filtre mais du `ORDER BY` : un index `(fk, created_at)` laisse le `LIMIT 20` de la
   pagination s'arrêter après 21 entrées au lieu de trier tout le lot. Un index ASC sert un tri DESC
   (`Index Scan Backward`) sans pénalité — le constructeur de schéma de Laravel suffit.
5. **Nommer les index explicitement.** Au-delà de 63 caractères PostgreSQL tronque avec un simple
   `NOTICE`, et c'est le `dropIndex()` d'une migration future qui casse.
6. **Dire ce que chaque index coûte** : taille (`pg_size_pretty(pg_relation_size(…))`) et fréquence
   d'écriture de la table.

## Critères d'acceptation

Tenus le 2026-12-27, preuves en tête.

- [x] L'inventaire est re-mesuré et daté, avec la commande qui l'a produit.
- [x] Chaque index créé porte un `EXPLAIN (ANALYZE, BUFFERS)` avant/après, et la requête réelle de
      `app/` qu'il sert, citée en `fichier:ligne`.
- [x] Chaque FK **écartée** l'est pour une raison écrite (parent en soft delete, aucune lecture
      chaude, volume négligeable) — l'absence d'index est une décision, pas un oubli.
- [x] Si la mesure ne justifie aucun index, **aucune migration n'est écrite** et le ticket dit
      pourquoi. C'est une issue recevable.
- [x] La migration passe `migrate` → `rollback --step=1` → `migrate` sur une base semée.

## Ce que ce ticket ne fait pas

Il ne revient pas sur les 3 index `agency_id` de TCK-343, ni sur la garde
`AgencyIdIsIndexedTest`. Il ne touche pas aux index GIN — TCK-343 a mesuré qu'aucun n'est justifié.

## Références

- `CLAUDE.md` racine, § « Migrations — les pièges PostgreSQL », piège n°8
- [TCK-343](TCK-343-index-gin-et-requetes-jsonb.md) — la mesure fondatrice et le tri des 88
- `takussan-api/database/migrations/2026_08_22_090000_add_agency_id_indexes_on_scoped_tables.php`
- [ADR-0020](../../../adr/0020-postgresql-sur-tous-les-environnements.md)

---

## Ajourné du lot des vagues 50-51 — décidé le 2026-08-29, sur mesure

**Ce ticket sort du lot, et la raison est un relevé `EXPLAIN`, pas un arbitrage de charge.**

Il a été mesuré incidemment par TCK-457, qui devait justifier *un* index sur `role_delegations`
avant de le poser. Banc : table temporaire de **200 000 lignes** (5 000 utilisateurs × 200 agences,
25 % `active`), `ANALYZE` avant chaque plan.

| config | plan | temps | buffers |
|---|---|---|---|
| A — index du dépôt | `Bitmap Index Scan` sur `(user_id, status)` | 0,122 ms | 14 |
| B — **sans** `(agency_id, status)` | **identique à A** | 0,124 ms | 14 |
| C — avec `(user_id, agency_id, status)` | `Index Scan` | 0,096 ms | **6** |
| D — témoin, aucun index utile | 49 985 lignes rejetées | **23,6 ms** | 3 118 |

**Trois résultats, et le troisième décide :**

1. L'index portant `agency_id` en tête **existe déjà** (`$table->index(['agency_id','status'])`).
2. **Le planificateur ne l'emprunte pas** : A et B sont indiscernables. Un index posé n'est pas un
   index employé, et rien dans le compte des « 85 FK nues » ne distingue les deux.
3. Le seul gain mesurable — 0,026 ms sur 200 000 lignes — est à comparer à ce que la table porte
   **en production : zéro ligne** (l'API n'a jamais servi, D-04/TCK-288).

> Le témoin **D** est ce qui rend les trois autres lisibles : sans lui, on ne saurait pas si le banc
> mesure quelque chose. *Un banc sans témoin ne mesure pas la requête, il mesure la confiance qu'on
> lui accorde.*

### Ce que l'ajournement dit, et ce qu'il ne dit pas

Il ne dit **pas** que les 85 FK n'ont pas besoin d'index. Il dit que **la mesure qui déciderait
n'est pas disponible** : ce ticket exige un `EXPLAIN` sur des tables gonflées, et une table gonflée
artificiellement ne répond que sur la *forme* du plan — jamais sur la distribution réelle, qui est
ce qui fait choisir un index à PostgreSQL.

Le premier relevé réel le montre déjà : sur données fabriquées, un index existant et pertinent
**n'est pas emprunté**. Poser 85 index sur cette base-là, c'est écrire 85 fois la même incertitude.

**Reprise conditionnée à un fait, pas à une date** : que l'API serve en production et que les tables
portent des lignes (TCK-288). Ce ticket reprend alors, avec les `EXPLAIN` de la vraie distribution —
et il commencera par vérifier lesquels des index **déjà posés** sont réellement empruntés, ce qui
est la question que le relevé ci-dessus vient d'ouvrir et qu'aucun ticket ne porte encore.

⚠ Le ticket annonçait lui-même que « il reste 85 index à créer » est la conclusion à ne pas tirer.
La mesure va plus loin : elle rend suspecte l'hypothèse inverse aussi — que ceux qui existent
servent.
