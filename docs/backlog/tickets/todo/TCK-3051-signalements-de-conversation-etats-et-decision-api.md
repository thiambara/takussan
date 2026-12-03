---
id: TCK-3051
title: "API des signalements de conversation : un fil par ligne (signalements regroupés, participants, agence, bien, bail), états « à traiter » → « traité » et décision motivée sans sanction neuve, antécédents, filtre par motif, compte des fils ouverts — jamais le contenu des messages"
status: todo
phase: P1
family: back
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
depends_on: []
blocks: [TCK-3059]
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
    - "docs/features.md#29-administration--configuration"
tags: [back, console, super-admin, confiance, moderation, messagerie, signalement, non-fuite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Un signalement de conversation ne part plus dans le vide : le super-admin voit **le fil** signalé (qui y parle, de quelle agence, à propos de quel bien), ce que disent les signalants, ce qui a déjà été signalé sur ces personnes, et **marque le fil traité** avec un motif — sans jamais lire les messages ([audit 11 § 1, « Les signalements de conversation »](../../../qa/audit-ux-2026-11/11-console-confiance.md#1-modération--super-adminmoderation) ; décision 2, **ajustée** dans « Retenu (délégué, 2026-12-03) » ; [ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) § 5, qui précise [ADR-0114](../../../adr/0114-signaler-une-conversation-et-elargir-un-fil-direct.md) § 2).

## Contrat de données

**Re-mesurer chaque affirmation de ce paragraphe avant d'implémenter** (relevé du 2026-12-03, par lecture, rien exécuté) ; écrire ce qui différait dans les notes.

**Existant** : route `admin.conversation-reports.index` (`GET /api/admin/conversation-reports`, sans geste → `super_admin` seul, TCK-2859), `Admin\ConversationReportController@index` : une ligne **par signalement**, 25 par page, du plus récent au plus ancien ; `ConversationReportResource` rend `id`, `conversation_id`, `reason` (code de `ReportConversationRequest::REASONS` : `spam`, `harassment`, `fraud`, `inappropriate`, `other`), `comment` (≤ 500, facultatif), `reporter` (`nameWithoutContact()`), `conversation` (`id`, `type`), `created_at`. Table `conversation_reports` : `conversation_id`, `reporter_id`, `reason`, `comment`, horodatages, unique `(conversation_id, reporter_id)`. **Aucun état** : un signalement ne sort jamais de la liste. `Conversation` porte `property_id`, `lease_id`, `subject_type`/`subject_id`, `type`, **`subject`** et **`last_message_preview`** (texte de message) ; participants par `conversation_participants` (`left_at`, `archived_at`).

**Prescriptif** :

- **Migration** (`conversation_reports`) : `handled_at` (nullable), `handled_by_id` (nullable, `users`), `outcome` (nullable, `string(32)`), `outcome_note` (nullable, `string(1000)`). Index `(handled_at, created_at)`. `down()` juste.
- **États** : un fil est **à traiter** s'il porte au moins un signalement sans `handled_at` ; **traité** sinon. Un nouveau signalement (d'un autre participant) sur un fil traité le rend de nouveau « à traiter ».
- **Lecture par fil** — `GET /api/admin/conversation-reports` change de forme (la seule lectrice est la console : re-mesurer qu'aucun autre appelant n'existe) :
  - paramètres : `filter[status]=open|handled` (défaut `open`), `filter[reason]=<code>`, `filter[agency_id]` (agence du fil), `sort=oldest|-latest` (défaut `oldest` : le plus ancien signalement ouvert d'abord), pagination 25 ;
  - `meta.counts = {open, handled}` (nombre de **fils**) ;
  - par fil :

```
{ conversation: { id, type, participants_count,
                  agency: {id, name} | null, property: {id, title, reference} | null, lease: {id, reference} | null },
  participants: [ { id, name, role: client|tenant|owner|agent|agency_admin|service_provider|other, agency_name | null } ],
  reports: [ { id, reporter: {id, name}, reason, comment | null, created_at, handled_at | null } ],
  reports_count, oldest_at, latest_at, status: open|handled,
  handled: { by: {id, name}, at, outcome, note | null } | null,
  prior: [ { user_id, name, conversation_id, reported_at, outcome | null } ] }   // autres fils signalés où figure un participant visé
```

  - `role` est un **code** (le front porte les libellés), dérivé du profil du participant dans le contexte du fil (re-mesurer la source : `ConversationAccess`, profils) ; `name` = `nameWithoutContact()`.
  - « Participant visé » = tout participant qui n'est pas un signalant du fil ; `prior` liste au plus 5 autres fils signalés sur 90 jours où il figure, avec leur issue.
- **Décision** — `POST /api/admin/conversation-reports/conversations/{conversation}/handle` (sans geste → `super_admin` seul), corps `{ outcome, note? }` :
  - `outcome` ∈ `dismissed` (sans suite) · `account_blocked` (traité : compte bloqué) · `property_withdrawn` (traité : bien retiré) · `agency_notified` (traité : agence prévenue) ; `note` ≤ 1 000, **requise pour tout `outcome` autre que `dismissed`** ;
  - ferme **tous** les signalements ouverts du fil (même `handled_at`, `handled_by_id`, `outcome`, `outcome_note`) sous verrou des lignes (`lockForUpdate`, ordre par `id`) ; aucun ouvert → **409 `conversation_report.already_handled`** ;
  - journal : `activity('Admin')->event('conversation_reports_handled')`, propriétés : fil, signalements fermés, `outcome` — **jamais** de texte de message ;
  - rend le fil sous la forme de la lecture.
- **Ce que la décision ne fait pas** : elle **déclare** une issue, elle n'exécute aucune action. Bloquer un compte se fait par la fiche utilisateur (famille 09), retirer un bien par « Retirer du site » (TCK-3053) ; aucune notification ne part ; **aucune sanction neuve sur le fil** (ni gel, ni restriction, ni fermeture : décision 2 ajustée, ADR-0114 l'a laissé ouvert).
- **Accueil** (TCK-3038, file `conversation_reports`) : son compte = `meta.counts.open`, même calcul, exposé par une méthode publique. Si TCK-3038 est déjà fusionné, ce ticket y branche le calcul (« ouvert » = au moins un signalement sans `handled_at`) ; sinon TCK-3038 le lit à sa livraison.

**Tranché à la rédaction** :

- La décision vaut pour **le fil** (tous ses signalements ouverts), pas pour un signalement isolé : c'est l'objet jugé, comme le bien dans la file des biens (« une décision = un objet »).
- `subject` du fil n'est **pas** rendu : il peut être écrit par un participant ; le fil s'identifie par son type, son agence, son bien et son bail.
- « Agence prévenue » reste une issue **déclarée** : la console n'a pas, au 2026-12-03, de canal pour écrire à une agence (re-mesurer ; s'il existe, le lien de l'écran y mène, la route ne change pas).

## Contraintes strictes (métier)

- **Jamais le contenu des messages** (ADR-0114 § 2, ADR-0142 § 5) : ni `messages.*`, ni `last_message_preview`, ni `subject`, ni pièce jointe, dans aucune réponse ni aucun journal.
- **Non-fuite** : aucune coordonnée (e-mail, téléphone) de signalant, participant ou opérateur.
- `super_admin` seul : `support` et `viewer` reçoivent 403 sur la lecture **et** la décision (aucun geste déclaré).
- Une décision ne se joue pas deux fois (409) ; deux décisions simultanées sur le même fil : une seule réussit.
- **Pas de régression** : `POST /api/conversations/{id}/report` inchangé (un par auteur et par fil, 409 `conversation.already_reported`, non-participant 403) ; rien n'est gelé ni personne prévenu au signalement.

## Delta à produire

- [x] **Amendement d'ADR d'abord** (CLAUDE.md : la décision structurelle s'écrit avant le code) : ADR-0114 § 2 (ou ADR-0142 § 5) daté du jour, « un signalement a un état et une issue déclarée ; aucune sanction neuve sur le fil » ; renvoi depuis l'autre ADR.
- [x] Migration, modèle (`ConversationReport` : colonnes, `handledBy`, portée `open()`), `docs/models-spec.md` (`ConversationReport`).
- [x] Contrôleur de lecture par fil, ressource de fil, contrôleur de décision + `HandleConversationReportsRequest`, journal.
- [x] `docs/features.md` § 1.7 mis à jour par `/sync-specs` après fusion (le « traitement dans la console n'est pas livré » devient faux) — reporté avant fusion, 2026-12-03.

## Critères d'acceptation

- [x] AC1 — Deux signalements (Aïssatou Ba, puis un second participant) sur un fil direct → **une** ligne de fil, `reports_count = 2`, `participants` à 2 entrées avec `role` codé, `conversation.agency.name` et `conversation.property.title` renseignés ; `meta.counts.open` = 1.
- [x] AC2 — **Non-fuite du contenu** : un fil dont un message et `last_message_preview` contiennent la sentinelle `ZZ-CONTENU-SECRET` et dont `subject` vaut `ZZ-SUJET` → aucune réponse (lecture, décision) ni ligne d'`activity_log` ne contient l'une ou l'autre. Ablation : ajouter `last_message_preview` à la ressource → rouge.
- [x] AC3 — **Non-fuite des coordonnées** : aucune valeur de la réponse ne contient l'e-mail ni le téléphone d'un utilisateur du jeu.
- [x] AC4 — `handle` avec `outcome = dismissed` → les deux signalements portent `handled_at`, `outcome`, `handled_by_id` ; le fil passe dans `filter[status]=handled` avec `handled.by.name`. Un second `handle` → 409 `conversation_report.already_handled`.
- [x] AC5 — `outcome = account_blocked` sans `note` → 422 ; avec `note` → 200, et **aucun** compte n'a changé d'état (la décision ne bloque rien) ; aucun message ni notification envoyé (`Notification::fake()` vide).
- [x] AC6 — Un troisième participant signale le fil traité → le fil redevient `open`, ses deux anciens signalements gardent leur issue.
- [x] AC7 — `prior` : l'agent visé a un autre fil signalé il y a 20 jours, traité « sans suite » → une entrée avec `outcome = dismissed` ; un fil de plus de 90 jours n'apparaît pas.
- [x] AC8 — `filter[reason]=harassment` ne rend que les fils portant au moins un signalement de ce motif ; tri par défaut : le plus ancien signalement ouvert d'abord.
- [x] AC9 — `support` et `viewer` : 403 sur la lecture et sur `handle`. Ablation : déclarer un geste `platform.*` sur la route → rouge.
- [x] AC10 — Le `down()` de la migration s'exécute et rend la table d'avant.

## Tests attendus

`ConversationReportThreadsTest` (forme, regroupement, états, filtres, tri, `prior`), `ConversationReportHandleTest` (décision, 409, 422, rien d'exécuté, réouverture), `ConversationReportNoLeakTest` (AC2, AC3), `ConversationReportAccessTest` (AC9) ; `ReportConversationTest` existant passe inchangé.

## Hors périmètre

- L'écran (TCK-3059).
- Toute sanction sur le fil (geler, restreindre, fermer), toute lecture des messages.
- Prévenir le signalant que son signalement a été examiné (ambition de l'audit).
- Ouvrir la lecture des signalements à l'administrateur de l'agence du fil (ADR-0114 § 2 : à rouvrir si le porteur le décide).

## Notes d'implémentation

- Re-mesuré : aucun appelant front de `GET admin/conversation-reports` (hors maquettes) ; le test existant s'appelle `tests/Feature/Messaging/ConversationReportTest.php` et la route de signalement est `POST conversations/{id}/reports` (pas `/report`). Son test de lecture est adapté à la forme par fil, les quatre tests d'écriture sont inchangés.
- `meta.counts` n'est filtré par rien : c'est le compte de l'accueil, `ConversationReportThreads::openCount()` (TCK-3038 n'est pas livré : il le lira).
- `handled` n'est rendu que pour un fil **traité** ; un fil rouvert montre l'issue passée sur chaque signalement (`reports[].outcome`, ajouté à la forme).
- `prior` : une personne n'a d'antécédent que dans un fil où elle est **visée** (participante, non signalante) ; au plus 5 fils par ligne, l'issue `null` tant que l'autre fil est à traiter.
- `role` : assigné de l'intervention → `service_provider`, titulaire du bail → `tenant`, bailleur (`BailleurDuBien`) → `owner`, personnel actif de l'agence du fil, sinon d'une autre (`agency_name` rendu) → `agency_admin`/`agent`, profil prestataire, client (`customers`) de l'agence du fil → `client`, profil propriétaire de l'agence → `owner`, sinon `other` (`ConversationParticipantRoles`). Les participants comptés incluent ceux qui ont quitté le fil.
- « Agence prévenue » reste déclarée : la console n'a pas de canal d'écriture à une agence.

## Livraison

- ADR-0114 § 2 amendé (2026-12-03), renvoi depuis ADR-0142 § 5 ; `docs/models-spec.md` § 127 mis à jour (précédent : TCK-3034).
- Migration `2026_12_03_430500` (up / down / up rejoués sur la base de dev par `--path`, table d'avant constatée : AC10).
- `ConversationReportThreads` (lecture par fil, comptes, antécédents, `openCount()`), `ConversationParticipantRoles`, contrôleur `index` réécrit + `handle` (verrou `FOR UPDATE` par `id`, 409, journal `conversation_reports_handled` sans texte), deux FormRequest, route `admin.conversation-reports.handle` (`withTrashed`), code `conversation_report.already_handled` en fr/en/wo.
- Tests : `ConversationReportThreadsTest`, `ConversationReportHandleTest`, `ConversationReportNoLeakTest`, `ConversationReportAccessTest` (trait `Tests\Support\FilsSignales`) ; `ConversationReportTest`, `NamespaceAccessGuardTest` (fil lié avant la garde), `PlatformRoutesDefaultDenyTest`, `DateInventoryByValueTest`, `LangGroupParityTest`, `PerPageBorneTest`, `ProtectedActionsCoverageTest` verts.
- Ablations (md5 restauré) : `last_message_preview` rendu → AC2 rouge ; e-mail au lieu du nom → AC3 rouge ; geste `platform.moderation.view` sur la lecture → AC9 rouge.
- Écart : la course « deux décisions simultanées » est tenue par le verrou des lignes ouvertes, sans test de course à deux processus. Le libellé front de l'événement du journal est laissé à TCK-3059.
