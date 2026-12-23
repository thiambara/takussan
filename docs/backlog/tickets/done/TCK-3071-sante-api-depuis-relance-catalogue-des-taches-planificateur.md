---
id: TCK-3071
title: "Santé, l'API : « depuis » par service, relance des sondes, détail par file, message brut au seul super-admin ; catalogue des tâches (nom, domaine, sûreté du rejeu), échecs groupés ; planificateur qui voit le retard"
status: done
phase: P1
family: back
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3073]
blocks: [TCK-3072]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
tags: [back, console, super-admin, sante, taches, planificateur, non-fuite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Que la page Santé puisse dire en une lecture **quel service ne va pas et depuis quand**, quelle tâche a échoué **en mots** et si on peut la rejouer sans risque, et quelle tâche planifiée **est en retard ou ne tourne plus** — la panne silencieuse que la page ne peut pas voir aujourd'hui ([audit 13](../../../qa/audit-ux-2026-11/13-console-plateforme.md) §§ 2-4, décisions 2a, 3a, 4a).

## Contrat de données

**Re-mesurer chaque affirmation avant d'implémenter** (relevé du 2026-12-03, par lecture).

### 1. État — `GET admin/health` (`platform.health.view`, inchangé)

Aujourd'hui : `HealthcheckService::snapshot()` (cache 60 s, `SNAPSHOT_KEY`), 15 sondes (`probe()`, `HealthcheckService.php:135-171`), `generated_at`, statut agrégé ; le détail par file de `queue` et `workers` est calculé (`:354-413`) mais le front le jette ; une sonde en échec rend `$e->getMessage()` (≤ 300 caractères, `:522`) **à tous les niveaux** ; `refresh()` n'est appelé que par la commande planifiée `ProbeHealth`.

Delta (prescriptif) — par sonde :

```
<probe>: { status, reason|null, domain: data|delivery|processing|configuration,
           since: ISO|null, checked_at, latency_ms?|value?|driver?,
           error?: string }          // clé PRÉSENTE pour le super_admin seul
queue:   { …, queues: [ { name, pending, oldest_at|null, status } ] }
workers: { …, queues: [ { name, last_heartbeat_at|null, status } ] }
```

- **`since` — une seule source, propriété de ce ticket** : à chaque `probe()`, l'instant d'entrée de chaque sonde dans son statut courant est gardé sous `health:since:<probe>` (`{status, since}`, `Cache::forever`) ; inchangé tant que le statut ne change pas, réécrit au changement. `null` quand il est inconnu (premier passage après déploiement : le front écrit alors « SMS dégradé » sans heure). Le `since` global de l'accueil (TCK-3038, `health.since`) **se dérive de cette source** (le plus ancien `since` des sondes en faute) ; si TCK-3038 est fusionné avant avec la clé `EvaluateOperationalAlerts::stateKey('ops_health_degraded')`, ce ticket l'aligne sur cette source et le dit dans ses notes.
- **`domain`** : `db, cache, storage, media_storage, search` → `data` ; `mail, sms, whatsapp` → `delivery` ; `queue, workers, scheduler` → `processing` ; `proxies, lemon_squeezy_webhook, radar_phone_key, ai_providers` → `configuration`. Une constante, testée contre la liste des sondes (une sonde ajoutée sans domaine rougit).
- **Non-fuite du message brut** : `error` n'est rendu qu'au `super_admin` ; pour `viewer` et `support`, la clé est **absente** (le motif traduit `reason` reste). Le filtrage se fait au contrôleur sur la copie rendue, jamais dans l'instantané en cache (qui sert aussi l'accueil et les alertes).

### 2. Relancer les sondes — `POST admin/health/refresh` (neuf)

`super_admin` seul (aucun geste déclaré : refus par défaut d'`EnsureSuperAdmin`) ; appelle `HealthcheckService::refresh()` et rend l'instantané (même forme que `GET`). Limité à **1 appel / 30 s par opérateur** (429 `health.refresh_throttled`, avec `retry_after`). Ni second facteur ni récapitulatif : le geste relit, il n'écrit rien d'autre que le cache. Si une garde recense les routes mutantes de `/api/admin/*`, la ranger avec ce motif.

### 3. Le catalogue des tâches (neuf) — `App\Support\Jobs\CatalogueDesTaches`

Une table **en code** : pour chaque classe de tâche mise en file (`ShouldQueue`) et chaque tâche planifiée (`routes/console.php`, 77 appels `Schedule::` relevés), `{ key, domain, replay }` :

- `key` : identifiant stable du nom lisible, traduit côté front (« Frais de retard sur les baux ») ;
- `domain` : `leases | billing | bookings | radar | compliance | notifications | messaging | search | system` ;
- `replay` : `safe` (idempotente : rejouer ne fait rien de plus) ou `unsafe` (s'applique une fois : argent, envoi), **avec une phrase de motif en commentaire**. **Tranché à la rédaction** : dans le doute, `unsafe`.
- Garde : `CatalogueDesTachesTest` parcourt **toute classe `ShouldQueue` sous `app/`** (tâches, mais aussi notifications, écouteurs et e-mails mis en file : ils arrivent aussi dans `failed_jobs`) et les événements planifiés ; une classe ou une commande absente du catalogue rougit.
- **Une tâche absente du catalogue** (`replay: unknown`, par exemple une classe d'un paquet) **se traite comme `unsafe`** : rejeu unitaire seulement avec `force`, jamais emportée par `retry-all`. **Tranché à la rédaction**.

### 4. Tâches en échec (`super_admin`, aucun geste — inchangé)

- `GET admin/jobs/failed` et `GET admin/jobs/failed/{id}` ajoutent `job: { type, key|null, domain|null, replay: safe|unsafe|unknown }` (type lu dans `payload.displayName`, jamais par `unserialize` d'un payload dans une route de lecture) et `exception_first_line` (première ligne de l'exception, sans chemin de fichier). Le filtre existant `filter[queue]` reste.
- `GET admin/jobs/failed/groups` (neuf, déclaré **avant** `jobs/failed/{id}`) : `[{ type, key, domain, replay, count, queues: [..], first_failed_at, last_failed_at, exception_first_line, latest_ids: [..≤ 50] }]`, tri par `last_failed_at` décroissant, `filter[queue]` ; `meta: { total, types, oldest_failed_at }`.
- `POST admin/jobs/failed/{id}/retry` sur une tâche `unsafe` (ou `unknown`) : 409 `failed_job.replay_unsafe` **sauf** `{ "force": true }` (le « Rejouer quand même » de la maquette) ; journalisé avec `force`.
- `POST admin/jobs/failed/retry-all` : **n'emporte pas** les tâches `unsafe` ni `unknown` (**Tranché à la rédaction**, la plus prudente) et rend `{ retried, skipped_unsafe }` ; la limite de 500 reste.
- Le step-up de ces trois routes et de `DELETE` vient de TCK-3070.
- **Transition** : le refus 409 casserait le « Rejouer » de l'écran actuel sur la plupart des tâches (le catalogue penche vers `unsafe`). C'est pourquoi ce ticket **dépend de TCK-3073**, dont le dialogue de « Rejouer » lit déjà ce 409 et propose « Rejouer quand même » (`force: true`) ; TCK-3072 le reprend ensuite au pixel.

### 5. Planificateur — `GET admin/scheduler` (`platform.health.view`, inchangé)

Aujourd'hui `ScheduledTaskInspector::all()` ne lit que `scheduled_task_runs` (tâches **déjà** exécutées) et rend `next_due_at => null` (`ScheduledTaskInspector.php:53`).

Delta : partir des **événements planifiés**, joints à `scheduled_task_runs`. **Source à re-mesurer d'abord** : `routes/console.php` est chargé par `withRouting(commands: …)` (`bootstrap/app.php:43`), donc d'ordinaire **sous artisan seulement** — `Schedule::events()` risque d'être vide dans une requête HTTP. Si c'est le cas, la source est un **instantané** : une commande planifiée (toutes les 10 min, par le planificateur lui-même) écrit la liste des événements (`task`, `expression`, `timezone`) en cache sans expiration ; l'API le lit, et rend `meta.catalogue_at` ; un instantané absent ou de plus de 30 min rend `meta.catalogue_stale: true` (que l'écran dit) plutôt que des retards inventés. Forme rendue :

```
data: [ { task, key|null, domain|null, expression, timezone,
          cadence: { kind: every_minutes|hourly|daily|weekly|monthly|cron, minutes?, at?, weekday? },
          last_run_at|null, last_status|null, next_due_at,
          state: on_time|late|failed|running|never_run, late_since|null,
          recent_runs: [ { status, started_at, duration_ms|null } ]   // 7 au plus, du plus récent
          average_duration_ms|null } ]                                // 7 jours, « — » jamais 0 (TCK-801)
meta: { total, on_time, late, failed, never_run }
```

- **En retard** : l'échéance précédente attendue (calculée par l'expression cron, fuseau de l'événement) est passée de plus d'une **grâce** = max(5 min, 10 % de l'intervalle), et aucune exécution n'a commencé depuis ; `late_since` = cette échéance. `failed` = dernière exécution échouée ; `never_run` = événement planifié sans aucune ligne.
- Une ligne de `scheduled_task_runs` sans événement planifié (tâche retirée) reste rendue, `next_due_at: null`, `state` tiré du dernier statut.
- `task` garde la forme d'aujourd'hui (classe, ou commande artisan sans chemin du binaire) : le front l'affiche en petit sous le nom.

## Direction UX / Artistique

Sans objet (API). Les écrans qui lisent ce contrat : `?p=console-f13-sante&a=a` (TCK-3072).

## Contraintes strictes (métier)

- **Non-fuite** : `error` absent (pas `null`) pour `viewer` et `support` ; `GET admin/jobs/failed/groups` et la relance au `super_admin` seul.
- **Une seule source pour « depuis »** : aucune seconde clé de cache, aucun calcul parallèle dans l'accueil.
- **Coût** : la relance passe par le cache existant et sa limite ; `GET admin/health` ne relance jamais de sonde.
- **Pas de régression** : l'ordre et le nombre des 15 sondes, `HealthcheckTuilesConcordanceTest` (TCK-2129), le cache 60 s, `publicStatus()` ; le statut du planificateur est celui de la **dernière** exécution, la durée moyenne sur 7 jours, « — » sans mesure (TCK-801, TCK-1116) ; la troncature à 1 024 caractères de la liste des tâches en échec et le payload entier au détail.

## Delta à produire

- [x] `HealthcheckService` : `since` par sonde, `domain`, détail par file exposé ; contrôleur : `error` réservé au `super_admin`.
- [x] Route, contrôleur et limite de `POST admin/health/refresh`.
- [x] `CatalogueDesTaches` et sa garde.
- [x] `FailedJobService` / `FailedJobController` : `job`, `exception_first_line`, `groups`, refus du rejeu `unsafe` sans `force`, `retry-all` qui saute les `unsafe`.
- [x] `ScheduledTaskInspector` : événements planifiés, cadence, prochaine, état, retard, 7 derniers passages, `meta`.
- [x] Types front (`types/super-admin.ts`) mis à jour, sans changer l'affichage (TCK-3072 le fait).
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — **Depuis** : `Carbon::setTestNow(13:50)`, la sonde SMS passe à `degraded` → `since = 13:50` ; à 14:02 (toujours dégradée) `since` vaut encore 13:50 ; à 14:20, revenue `ok` → `since = 14:20`. Une régression qui écrirait `now()` à chaque sonde rougit au deuxième temps.
- [x] AC2 — **Non-fuite** : une sonde qui lève « SQLSTATE[08006] host db-internal:5432 » rend `error` au `super_admin` ; pour `viewer` et `support`, `assertJsonMissingPath('data.db.error')` et la chaîne `db-internal` n'apparaît nulle part dans la réponse. **Ablation** : retirer le filtrage → rouge.
- [x] AC3 — `POST admin/health/refresh` : `super_admin` 200 et `generated_at` neuf ; deuxième appel dans les 30 s → 429 `health.refresh_throttled` ; `viewer` 403 `auth.super_admin_required`.
- [x] AC4 — **Catalogue** : ajouter une classe `ShouldQueue` factice sous `app/Jobs`, puis une notification mise en file sous `app/Notifications`, sans entrée → `CatalogueDesTachesTest` rougit ; idem pour un `Schedule::command` ajouté. Une tâche en échec d'une classe hors catalogue : `retry` sans `force` → 409, et `retry-all` ne l'emporte pas.
- [x] AC4b — **Source du planificateur** : le test qui appelle `GET admin/scheduler` **par HTTP** rend les tâches jamais exécutées (`never_run`) — preuve que la source n'est pas vide hors d'artisan.
- [x] AC5 — **Groupes** : 2 échecs d'`ApplyLateFeesJob` (file `payments`) et 1 de résumé des notifications → deux groupes, le premier `count: 2`, `replay: unsafe`, `exception_first_line` sans chemin de fichier ; `filter[queue]=notifications` → un groupe.
- [x] AC6 — **Rejeu non sûr** : `retry` sur un `ApplyLateFeesJob` → 409 `failed_job.replay_unsafe`, la ligne reste dans `failed_jobs` ; avec `force: true` → rejouée, et l'activité journalisée porte `force: true`. `retry-all` sur 2 `unsafe` + 1 `safe` → `{ retried: 1, skipped_unsafe: 2 }`.
- [x] AC7 — **Retard** : une tâche `dailyAt('08:00')` dont la dernière exécution date d'hier 08:00, à 14:00 aujourd'hui → `state: late`, `late_since` = aujourd'hui 08:00, `next_due_at` = demain 08:00 ; à 08:04 (dans la grâce) → `on_time`. Une tâche planifiée sans aucune exécution → `never_run`. `meta` compte juste sur ce jeu.
- [x] AC8 — Non-régression : `HealthcheckTuilesConcordanceTest` vert ; 15 sondes dans le même ordre ; le statut d'une tâche est celui de sa dernière exécution (une tâche « Échouée » puis « Terminée » rend `on_time`/`completed`).

## Hors périmètre

- L'écran (TCK-3072) et les correctifs sans API (TCK-3073).
- L'état « connu et accepté » qui éteint le point de santé (ambition de l'audit § 5) ; la « ligne de vie » d'un incident qui relie santé, alertes et journal (ambition § 2).
- Résoudre l'**objet** d'une tâche en échec (le bail, l'agence) : exigerait de désérialiser le payload ; la première ligne d'exception en tient lieu.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **Santé** : `since` par sonde sous `health:since:<sonde>` (premier passage `null`, jamais `now()`), `domain` (`HealthcheckService::DOMAINS`), `reason` toujours présent (`null`), `queue.queues`/`workers.queues` en **listes nommées** (`oldest_at`, `last_heartbeat_at`, l'âge en secondes gardé). `error` retiré de la copie rendue pour `viewer`/`support`. `POST admin/health/refresh` (super_admin, 429 `health.refresh_throttled` + `retry_after`).
- **Une seule source de « depuis »** : l'accueil (TCK-3038) dérive `health.since` du plus ancien `since` des sondes en faute (`HealthcheckService::since()`) ; `EvaluateOperationalAlerts::sinceKey` et sa clé de cache sont retirés (tests ConsoleHome/HealthAlertRealert alignés). Une sonde en faute au `since` inconnu ne compte pas : `null` si aucune n'est datée.
- **Catalogue** `App\Support\Jobs\CatalogueDesTaches` : 112 classes `ShouldQueue` (dont les tâches planifiées par `Schedule::job`) + 53 commandes planifiées, motif de `replay` en commentaire ; garde `tests/Unit/Architecture/CatalogueDesTachesTest.php` (aussi : aucune entrée morte, clés uniques).
- **Tâches en échec** : `job`, `exception_first_line`, `GET jobs/failed/groups`, 409 `failed_job.replay_unsafe` sans `force` (journal `force`, `type`, `replay`), `retry-all` → `{retried, skipped_unsafe}`. **Bogue corrigé en chemin** : `queue:retry` recevait l'identifiant numérique alors que le fournisseur `database-uuids` cherche par UUID — le rejeu unitaire ne rejouait rien ; il passe l'UUID (prouvé : la ligne quitte `failed_jobs` pour `jobs`).
- **Planificateur** : mesuré, le noyau HTTP amorcé rend 0 événement → instantané par `scheduler:snapshot` (toutes les 10 min, ajouté à `PlanificationTest::PLAN`), `meta.catalogue_at`/`catalogue_stale` (> 30 min). États `on_time|late|failed|running|never_run`, grâce max(5 min, 10 %), 7 passages (`started_at` = fin − durée), `enabled: false` (filtre `when()`, `ai:eval --all`) jamais en retard et hors des comptes de `meta`.
- Tests ajustés à la forme neuve : HealthcheckProbesTest et WorkerHeartbeatOutsideQueueTest ré-indexent `queues` par nom ; `reason` vaut `null` (HealthcheckRadarPhoneKeyTest, AiProviderSelectabilityTest). Front : types, `retryAllFailedJobs` → `{retried, skipped_unsafe}`, fixtures de 4 tests ; aucun affichage changé.
- **Écarts au contrat** : `cadence` porte `minute` (hourly) et `day` (monthly), `weekday` ISO ; `meta.running` et `enabled` en plus.
- Preuves : SanteDesSondesTest, TachesEnEchecRejeuTest, PlanificateurEtatDesTachesTest, CatalogueDesTachesTest + gardes de recensement verts. Ablations rouges : filtrage d'`error`, `since` réécrit, refus `unsafe`, `retry-all` sans tri, UUID→id, source = `Schedule` vivant, test « exécutée depuis l'échéance », grâce ; classe `ShouldQueue` / notification / `Schedule::command` factices.

