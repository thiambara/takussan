---
id: TCK-3034
title: "Alertes de la console : journal des déclenchements, résultat de chaque envoi, acquittement et résolution automatique des alertes d'état"
status: done
phase: P1
family: back
estimate: L
wave: 101
created: 2026-12-03
updated: 2026-12-04
depends_on: []
blocks: [TCK-3038, TCK-3039]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#59-alertrule-"
tags: [back, console, super-admin, alertes, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

L'opérateur d'astreinte voit dans la console ce qui a sonné, quand, sur quoi, qui a été prévenu et si l'envoi est parti, marque une alerte « vue », et voit une alerte d'état (santé, file à l'arrêt, rafale d'échecs) passer seule à « réglée » quand l'état revient ([ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) § 7).

## Contrat de données

**Re-mesurer chaque affirmation de ce paragraphe avant d'implémenter** (relevé du 2026-12-03, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

Existant (lu le 2026-12-03) :

- `AlertRule` (`event`, `channels_json`, `recipients_json` = `{emails: [], webhooks: []}`, `is_active`, `last_triggered_at`, `failure_count`) ; `AlertRuleService::dispatchForActivity()` part de chaque `Activity` dont l'`event` est dans `AlertableEvents::keys()` (29 clés) ; les événements `ops_*` sont livrés en synchrone (`deliverNow`), les autres en file.
- `SendAdminAlert` envoie **tous les canaux d'une règle dans un seul job**, lève au premier envoi en échec (3 tentatives, `failed()` incrémente `failure_count`) et ne date `last_triggered_at` qu'après un succès complet. Un nouvel essai **renvoie donc les canaux déjà partis**.
- `alerts:evaluate` (`EvaluateOperationalAlerts::transition()`) n'écrit l'activité `ops_*` qu'à l'**entrée** dans l'état (`Cache::forever`), et ré-alerte la santé quand la signature (statut + sondes en échec) change. **Rien n'est écrit à la sortie** : aucun crochet de résolution n'existe.
- `is_active` est **déjà** accepté par `AlertRuleRequest` (`sometimes`, `boolean`) et écrit par `AlertRuleService::update()` (TCK-1242 a seulement cessé de l'envoyer depuis le front). Ici : le vérifier et l'épingler par un test ; l'interrupteur est dans TCK-3039.

À créer (prescriptif) :

- Migration `create_alert_triggers_table` — un **déclenchement** = une activité alertable qui a trouvé au moins une règle active : `id`, `event`, `activity_id` (FK `activity_log`, `nullOnDelete`), `subject_type` / `subject_id` (nullables, copiés de l'activité), `detail` (`jsonb`, **liste blanche par événement**, voir les contraintes), `triggered_at`, `acknowledged_at`, `acknowledged_by_id` (FK `users`, `nullOnDelete`), `resolved_at`, `resolution` (`auto` | `superseded`, nullable), timestamps ; index `(resolved_at, acknowledged_at, triggered_at)` et `(event, resolved_at)`.
- Migration `create_alert_deliveries_table` — un **envoi** = (déclenchement, règle, canal, destinataire) : `id`, `alert_trigger_id` (FK, `cascadeOnDelete`), `alert_rule_id` (FK, `nullOnDelete`), `channel` (`email` | `slack` | `discord`), `recipient_label` (l'adresse pour un e-mail ; **l'hôte seul** pour un webhook, jamais l'URL), `recipient_hash` (empreinte HMAC de l'URL ou de l'adresse, pour l'idempotence), `status` (`pending` | `sent` | `failed`), `attempts`, `error_code` (court, sûr : `http_404`, `timeout`, `smtp_refused`… — jamais le corps de la réponse), `sent_at`, timestamps ; unique `(alert_trigger_id, alert_rule_id, channel, recipient_hash)`.
- Les deux `down()` suppriment les tables (dans cet ordre : `alert_deliveries`, puis `alert_triggers`).
- Modèles `App\Models\AlertTrigger` (`Prunable` : 180 jours après `triggered_at`) et `App\Models\AlertDelivery` ; factories.
- `App\Domain\Alerts\AlertableEvents::family(string $event): string` — `exploitation` (`ops_*`, `webhook_processing_failed`), `argent` (`super_admin_payout_*`), `securite` (impersonation, agences, comptes, opérateurs, double authentification, configuration), `radar` (`radar_*`) ; et `isState(string $event): bool` — vrai pour `ops_failed_jobs_spike`, `ops_queue_stalled`, `ops_health_degraded` seulement. Un test casse si une clé du catalogue n'a pas de famille.
- `AlertRuleService::dispatchForActivity()` crée le déclenchement et ses lignes d'envoi **avant** de livrer ; `SendAdminAlert` prend l'identifiant du déclenchement, livre **chaque ligne `pending` ou `failed` séparément**, écrit son résultat dans sa ligne, ne renvoie jamais une ligne `sent` à la tentative suivante, et ne lève (pour relancer) qu'après avoir tenté toutes ses lignes. `failure_count` et `last_triggered_at` gardent leur sens (compteur d'échecs, dernier envoi réussi).
- Le bouton « Tester » (`AlertRuleService::test`) **n'écrit aucun déclenchement**.
- Résolution : `EvaluateOperationalAlerts::transition()` gagne la sortie — état actif → inactif : tout déclenchement ouvert de cet événement reçoit `resolved_at = now()`, `resolution = auto`. Changement de signature pendant l'état (santé) : le déclenchement ouvert est clos en `superseded`, le nouveau s'ouvre. Ouvrir un déclenchement d'état clôt aussi en `superseded` un ouvert du même événement (cache vidé entre deux passages). Un événement qui n'est pas d'état ne se résout jamais seul.
- Routes (`routes/api/admin.php`), contrôleur `App\Http\Controllers\Api\Admin\AlertTriggerController`, service `App\Services\Admin\AlertTriggerService`, ressource `AlertTriggerResource` :
  - `GET /api/admin/alert-triggers` — sous `platform-can:platform.health.view` ; paginé (`PaginationMeta`), `filter[family]`, `filter[state]` (`to_see` = ni vu ni réglé · `seen` = vu, non réglé · `resolved`), `filter[event]`, `filter[since]` (défaut 30 jours), `sort=-triggered_at`, `include=deliveries,acknowledgedBy` ; **portée par niveau** (ci-dessous).
  - `GET /api/admin/alert-triggers/summary` — même geste, même portée : `{to_see: int, latest: {id, event, family, triggered_at} | null}` (bandeau de l'accueil, compteur de la colonne).
  - `POST /api/admin/alert-triggers/{alertTrigger}/acknowledge` et `POST /api/admin/alert-triggers/acknowledge-all` (filtres de l'index acceptés) — **sans geste : `super_admin` seul** ; idempotents (un déjà vu garde son premier `acknowledged_by`) ; journalisés `super_admin_alert_acknowledged`, **hors du catalogue alertable**.
  - Ressource : `id`, `event` (clé, que le front traduit), `family`, `is_state`, `state` (`to_see` | `seen` | `resolved`), `triggered_at`, `acknowledged_at`, `acknowledged_by: {id, name}`, `resolved_at`, `resolution`, `subject: {type, id, label}` (`label` résolu côté API : nom de l'agence, de la personne, période — jamais une classe PHP), `actor: {id, name} | null` (le causeur de l'activité ; `null` pour une alerte d'exploitation), `detail`, `deliveries: [{channel, recipient_label, status, error_code, sent_at}]`. Instants par `BaseResource::instantOnWire`.
- `GET /api/admin/alert-rules` (index) gagne, par règle, `last_fired_at` (dernier déclenchement journalisé, envoi réussi ou non) et `last_failure: {at, channel, recipient_label, error_code} | null`, et, au niveau de la réponse, `catalogue_families: {<clé>: <famille>}`. `catalogue` reste une liste de clés (le front actuel la lit).

## Contraintes strictes (métier)

**Qui lit le journal — décision de ce ticket.** Le brief recommandait `super_admin` seul. Il y a une raison contraire : ADR-0142 (« Ce que voit chaque niveau ») et la maquette retenue `console-alertes` a=a (écrans « Niveau Lecture », « Niveau Support ») donnent l'onglet « Déclenchées » en lecture aux trois niveaux, et le bandeau de l'accueil le montre à tous. Mais un déclenchement d'action d'opérateur rejoue le journal d'audit (qui a impersonné qui, avec quel motif ; quel reversement, quel montant), et ADR-0047 § 1 réserve l'audit au `super_admin`. Retenu, **par famille** :

| Famille | Événements | Lue par |
|---|---|---|
| Exploitation | `ops_*`, `webhook_processing_failed` | tout niveau (`platform.health.view` : ils lisent déjà la santé et le planificateur) |
| Radar | `radar_*` | `platform.radar.operate` (support et au-dessus) |
| Argent, Sécurité des comptes | reversements ; impersonation, comptes, agences, opérateurs, configuration | `super_admin` seul |

La maquette montre à « Lecture » les cinq lignes, impersonation comprise : l'écart se déclare en **donnée** (l'API ne rend pas ces lignes à ce niveau), hors des trois exceptions d'ADR-0106 § 2 ; TCK-3039 le porte et le porteur le valide sur le rideau. Acquitter, et tout ce qui touche aux règles : `super_admin` seul.

- **Non-fuite.** Un déclenchement hors de la portée de l'appelant n'apparaît ni dans l'index, ni dans les totaux de pagination, ni dans `summary`, ni par `filter[event]` (un compte qui inclurait des lignes invisibles en révèle l'existence). L'acquittement est au `super_admin`, qui voit tout : aucune portée à y appliquer.
- **Jamais d'URL de webhook** dans le journal, la ressource, les journaux applicatifs ou `error_code` : elle porte le secret du canal Slack ou Discord. Seul l'hôte (`hooks.slack.com`) sort.
- **`detail` est une liste blanche par événement** (`AlertableEvents::detailKeys()`), jamais `activity.properties` en entier : rafale → `failed_jobs_1h`, `threshold` ; file → `queue_status`, `oldest_pending_seconds`, `workers_status` ; santé → `status`, `failing` (noms et statuts des sondes) ; reversement → identifiants et montant ; impersonation → identifiants seulement, **jamais le motif**. Montant décimal tel qu'en base (principe 3).
- L'écriture du journal ne bloque jamais l'alerte : un échec d'écriture est journalisé sous sa forme sûre (ADR-0044, `SafeExceptionContext`) et l'envoi part quand même.
- Une alerte d'exploitation reste livrée dans le processus qui l'évalue (TCK-679) : la création du déclenchement est synchrone, sans file.
- Migrations pensées pour PostgreSQL (`jsonb`, `down()` juste) ; aucune modification de `alert_rules`.
- Tests sur PostgreSQL ; aucune clé `fr`/`en`/`wo` côté API (l'API émet des codes).

## Delta à produire

- [x] Migrations, modèles, factories, `Prunable`, planification de `model:prune` pour `AlertTrigger` si elle n'est pas déjà générique.
- [x] `AlertableEvents::family()`, `isState()`, `detailKeys()`.
- [x] `AlertRuleService::dispatchForActivity()` : déclenchement + lignes d'envoi ; `SendAdminAlert` par ligne, idempotent.
- [x] `EvaluateOperationalAlerts::transition()` : sortie d'état et `superseded`.
- [x] `AlertTriggerController`, `AlertTriggerService` (portée par niveau en un seul endroit), `AlertTriggerResource`, routes ; `last_fired_at`, `last_failure`, `catalogue_families` sur l'index des règles.
- [x] `docs/models-spec.md` : rien dans ce ticket (règle du dépôt) — les deux tables entrent par `/sync-specs` après la fusion.
- [x] Tests : `AlertTriggerJournalTest`, `AlertTriggerScopeTest`, `AlertTriggerAcknowledgeTest`, `OperationalAlertResolutionTest`, `SendAdminAlertDeliveriesTest`, `AlertRuleTest` (complété : `is_active`).

## Critères d'acceptation

- [x] AC1 — Une activité `super_admin_agency_suspended` avec deux règles actives (e-mail vers deux adresses ; Slack) écrit **un** déclenchement et **trois** lignes d'envoi ; sans règle active, elle n'en écrit aucun ; « Tester » n'en écrit aucun.
- [x] AC2 — Slack répond 404, l'e-mail part : après le job, la ligne e-mail est `sent`, la ligne Slack `failed` avec `error_code = http_404` ; à la tentative suivante, **aucun second e-mail** ne part (`Mail::assertSentCount`) et seul Slack est retenté. Ablation : livrer toutes les lignes à chaque tentative → rouge.
- [x] AC3 — `alerts:evaluate` avec 25 échecs sur l'heure ouvre un déclenchement `ops_failed_jobs_spike` ; repassé avec 3 échecs, ce déclenchement passe `resolved_at` non nul, `resolution = auto`, `state = resolved`. Ablation : retirer la branche de sortie de `transition()` → rouge. Un `ops_critical_job_failed` reste `to_see` quel que soit l'état.
- [x] AC4 — Santé `degraded` (SMS) puis `degraded` (SMS + e-mail) : le premier déclenchement est `superseded`, un second est ouvert ; cache vidé avec la condition toujours vraie : un seul déclenchement ouvert pour l'événement.
- [x] AC5 — **Non-fuite** (une assertion par niveau) : avec un déclenchement de chaque famille, `viewer` reçoit l'exploitation seule (`meta.total` = 1, `summary.to_see` = 1), `support` exploitation + radar, `super_admin` tout ; `viewer` avec `filter[event]=super_admin_impersonation_started` reçoit `meta.total` = 0 ; `viewer` et `support` qui acquittent reçoivent 403, `super_admin` 200. Ablation : retirer la portée du service → rouge pour `viewer` et `support`.
- [x] AC6 — **Pas de secret** : une règle Discord dont l'URL est `https://discord.com/api/webhooks/123/SECRET` ; ni l'index, ni `summary`, ni l'index des règles **hors du champ `recipients` réservé au super-admin**, ni le journal applicatif d'un envoi en échec ne contiennent `SECRET` (assertion sur le JSON sérialisé et sur `Log::spy`) ; `recipient_label` vaut `discord.com`. Ablation : écrire l'URL dans `recipient_label` → rouge.
- [x] AC7 — `detail` d'un déclenchement d'impersonation ne contient pas le motif présent dans `activity.properties`, et `actor.name` / `subject.label` y nomment l'opérateur et la personne ; celui d'une rafale contient `failed_jobs_1h` et `threshold`, avec `actor: null`.
- [x] AC8 — Acquitter deux fois garde le premier `acknowledged_by` et le premier instant ; `acknowledge-all` avec `filter[family]=exploitation` n'acquitte que cette famille ; chaque acquittement écrit une activité `super_admin_alert_acknowledged`, qui ne déclenche aucune alerte.
- [x] AC9 — `PATCH /api/admin/alert-rules/{id}` avec `{is_active: false}` désactive la règle, et une activité de son événement n'écrit plus de déclenchement pour elle ; un `PATCH` sans `is_active` garde l'état.
- [x] AC10 — `php artisan migrate:rollback --step=2` puis `migrate` passent sur PostgreSQL ; un déclenchement de 181 jours est purgé par `model:prune`, un de 179 jours reste.

## Hors périmètre

- L'écran (TCK-3039) et le bandeau de l'accueil (TCK-3038).
- Les destinataires communs par canal (approche C de la maquette, non retenue).
- Changer le seuil de la rafale (20 sur une heure glissante, `FAILED_JOBS_SPIKE_THRESHOLD`) — la maquette écrit « 20 en 10 minutes » : c'est le texte du front qui suivra le code, pas l'inverse.
- Une alerte poussée sur le téléphone (notification push) : FB1 attend le porteur.

## Notes d'implémentation

- Re-mesure du contrat (2026-12-03) : tout était exact. Deux écarts au code : les reversements
  `approved` / `marked_paid` / `cancelled` ne portent que `agency_id` dans leurs propriétés — le montant
  (`net_amount`, décimal tel qu'en base), la devise et la période se lisent donc sur le reversement ; et
  `Mail::fake()` n'enregistre pas `Mail::raw()` (méthode vide) : AC2 compte les messages du transport `array`.
- `SendAdminAlert` garde un job par règle ; l'identifiant du déclenchement est un 4ᵉ argument optionnel. Sans
  lui (« Tester », journal qui n'a pas pu s'écrire), les destinataires se calculent depuis la règle sans rien
  écrire. Un e-mail part désormais par adresse (une ligne par adresse, AC1).
- Le job lève après tout tenté une `AlertDeliveryFailed` sans donnée : une `ConnectionException` recopie l'URL
  du webhook, qui finirait dans `failed_jobs.exception`. Un destinataire retiré de la règle entre deux essais
  passe `failed` / `recipient_removed`, sans relance.
- Le journal s'écrit dans son propre point de sauvegarde (`DB::transaction` imbriquée) : l'écouteur tourne dans
  la transaction de l'appelant, et une erreur SQL nue y abandonnerait le geste métier.
- `superseded` se pose à l'ouverture d'un déclenchement d'état ; la sortie (`auto`) ne lit pas l'état en cache.
- `MassPrunable` (variante de `Prunable`) : les envois partent par la clé étrangère `cascadeOnDelete`.
- Une famille inconnue retombe en `securite` (la plus fermée) : un événement neuf mal rangé est caché, jamais
  montré.

## Livraison

- ⚠ `scripts/check-models-spec.mjs` rougit (Repo CI) sur `AlertTrigger` et `AlertDelivery` : `docs/models-spec.md`
  n'est pas touché (règle du ticket), il faut `/sync-specs` avant la fusion. §59 dit `last_triggered_at` =
  « dernier déclenchement » ; le code garde « dernier envoi réussi » (ticket), le nouveau `last_fired_at` porte l'autre sens.
- Fait : deux tables, modèles, factories, purge à 180 jours (`model:prune`, 04:40 Dakar, `PlanificationTest`) ;
  `family/isState/detailKeys` ; envoi ligne par ligne idempotent ; résolution `auto` / `superseded` ; index,
  `summary`, `acknowledge`, `acknowledge-all` ; `last_fired_at`, `last_failure`, `catalogue_families`.
- Choix : filtres faits à la main dans le service (famille et état ne sont pas des colonnes) ; fenêtre de 30 jours
  par défaut aussi pour `summary` et `acknowledge-all` ; `acknowledge-all` lit `filter` dans la query ou le corps
  (exception déclarée dans `QueryNeverFeedsAWriteTest`) et écrit UNE activité d'audit par lot.
- Tests verts : les six classes du ticket, les alertes voisines (livraison, évaluation, santé, jobs critiques,
  catalogue, webhooks, Radar, 2FA) et les recensements (`PlatformRoutesDefaultDeny`, `NamespaceAccessGuard`,
  `Planification`, `QueryNeverFeedsAWrite`, `ValeursEnListe*`, `ImpersonationReadSweep`, `SchedulerRunStatus`).
- Ablations (rouge constaté, md5 restauré) : AC2, AC3, AC5, AC6, AC7, point de sauvegarde, table des familles.
- AC10 : rollback des deux migrations par `--path` (les deux dernières, lot 16 de la base de dev), puis `migrate`.
