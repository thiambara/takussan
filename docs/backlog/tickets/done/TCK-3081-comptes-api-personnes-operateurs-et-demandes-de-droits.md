---
id: TCK-3081
title: "API des comptes (2/2) : la personne reconnue d'un coup d'œil (qui, verrou, vérifications), sa fiche de dépannage (profil d'admin, rattachements, activité séparée, consultation possible ou non), « Changer de niveau » d'un opérateur (ADR-0047 amendé d'abord), demandes de droits à échéance reliées à ce qui y répond, et l'alerte à 3 jours"
status: done
phase: P1
family: back
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3034]
blocks: [TCK-3087, TCK-3088, TCK-3089]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#1-user"
    - "docs/models-spec.md#51-platformprofile-"
    - "docs/models-spec.md#79-privacyrequest-"
    - "docs/models-spec.md#59-alertrule-"
tags: [back, console, super-admin, comptes, utilisateurs, operateurs, droits, adr, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le support répond à « que se passe-t-il pour cette personne ? » depuis **une** fiche ; un super-admin fait d'un `support` un `super_admin` **sans le retirer ni le réinviter** ; une demande de droits n'atteint jamais son échéance sans qu'on l'ait vue venir ([audit 09](../../../qa/audit-ux-2026-11/09-console-comptes-et-agences.md), chantiers D, G, H ; « Retenu (délégué, 2026-12-03) » : **4a**, **5a**, **6a**, **7a**). Ce ticket porte les contrats ; les pages sont TCK-3087 (utilisateurs), TCK-3088 (opérateurs), TCK-3089 (demandes de droits).

## Contrat de données

**Re-mesurer chaque affirmation avant d'implémenter** (relevé du 2026-12-03, par lecture).

### 0. D'abord : l'amendement d'ADR-0047 (avant tout code du § 3)

[ADR-0047](../../../adr/0047-niveaux-d-operateur-plateforme.md) § 5 dit : « Changer le niveau d'un opérateur actif = le retirer puis le recoopter (hors périmètre). » **Premier commit du ticket** : la ligne **Statut** devient « Accepté, **amendé le 2026-12-03** (cf. § *Amendement du 2026-12-03 — changer le niveau d'un opérateur actif*) », et une section de ce nom est ajoutée en fin d'ADR, sur la forme des amendements d'ADR-0003 et d'ADR-0004 : « **accepté par délégation du porteur le 2026-12-03** » (audit 09, décision 5a), le contexte (un retrait suivi d'une invitation coupe l'accès entre les deux et fait refaire la double authentification), la décision (§ 3 ci-dessous, gardes comprises), ce qui ne change pas (la cooptation reste le seul chemin d'**octroi** ; `granted_by_id` garde le coopteur d'origine), et l'application (route, service, tests). L'index `docs/adr/README.md` porte la mention de l'amendement.

### 1. Liste des personnes — `GET admin/users` (`UserDetailController::index`, `platform.users.view`)

Relevé : la colonne « Rôles » est vide pour un client, un locataire et un opérateur (`attachRoleRows`) ; `locked_until` et `phone_verified_at` ne sont servis que par `show`.

- Par ligne, **`who: [{kind, agency: {id, name}|null, level|null}]`** — `kind` ∈ `tenant` (bail en cours, via `tenantLeases`), `owner`, `agent`, `agency_admin`, `service_provider`, `operator` (avec `level`), `customer` (aucun des précédents) — calculé **par lot** (une requête par type, pas une par ligne) ; les codes, que le front traduit. Plus `locked_until`, `phone_verified_at`, `email_verified_at`, `two_factor_enabled`, `created_at`.
- `filter[search]` trouve aussi une **référence de bail** (`leases.reference_number`, exacte, insensible à la casse) en plus du nom, de l'e-mail, de l'identifiant et du téléphone.
- `filter[state]` ∈ `locked` (verrou en cours, `LoginLock`), `blocked`, `no_2fa`, `phone_unverified` ; `meta.counts` des mêmes états (ignorent le filtre qu'ils comptent).
- **`filter[viewed_by_me]=1`** (vue d'arrivée « récemment consultées ») : les personnes dont l'appelant a ouvert la fiche dans les 30 derniers jours, d'après le journal des consultations (`PersonalDataAccessLogger`, surface `user_detail`), de la plus récente à la plus ancienne ; `meta.total_users` porte le total de la plateforme.

### 2. Fiche d'une personne — `GET admin/users/{user}` et `…/activity`

- **Profil d'admin d'agence** : `profiles.agency_admin: [{agency_id, agency_name, status, since}]` (aujourd'hui absent : un admin lit « Aucun profil agence ») ; chaque `agency_id` des rôles est accompagné de `agency_name` (fini « agence 1 »).
- **`attachments`** : `leases: [{id, reference_number, agency: {id, name}, property_label, status}]` (baux en cours où la personne est locataire), `privacy_requests: [{id, type, status, due_at}]` et `data_exports: [{id, status, created_at, expires_at}]` — ces deux listes **au seul `super_admin`** (clés absentes sinon : le registre lui est réservé), `erasure: {scheduled_for, cancellable_until}|null` (idem).
- **`can_impersonate: bool`** et `impersonation_refusal: "target_self"|"target_operator"|"target_inactive"|null` — calculés par **les gardes mêmes** d'`ImpersonationService` (`:46-48`), extraites en une fonction que `start` et la ressource appellent ; servis au seul `super_admin` (absents sinon).
- `operator: {level, granted_at}|null` pour une personne qui est opératrice.
- **Activité séparée** : `GET admin/users/{user}/activity?filter[side]=self|team` (sans `filter[side]` : le comportement actuel, les deux mêlés, pour ne casser aucun appelant) — `self` = causée par la personne (`causer = user`, impersonation comprise, marquée) ; `team` = causée par un **opérateur** sur cette personne (`subject = user`, causeur opérateur), **plus** les consultations de sa fiche lues dans le journal des consultations (aujourd'hui mêlées à son activité). Lignes au contrat du résolveur par lot de [TCK-3077](TCK-3077-journal-d-audit-en-phrases-et-phrase-d-une-action.md) (`causer {id, name}`, `subject {type, id, label}` ; **s'il n'existe pas encore, il s'écrit ici au même contrat**) ; les motifs des gestes de support (`reason`) se lisent.
- Les gestes de dépannage (`force-password-reset`, `unlock`, `reset-2fa`, `revoke-sessions`, `sessions/{id}`) exigent **déjà** un `reason` (relevé : `SupportActionRequest`, `required|min:3|max:500`) : rien à changer ; un numéro de ticket (« ticket 4833 ») y suffit, et le motif se lit dans `side=team`.

### 3. « Changer de niveau » d'un opérateur (décision 5a)

- Route `POST admin/super-admins/{user}/level` (`SuperAdminInvitationController@changeLevel` ou contrôleur dédié), corps `{level, reason}` (`reason` 5 à 500 caractères) ; **sans geste déclaré : `super_admin` seul** ; ajoutée à `ProtectedActions::STEP_UP` (« donner ou reprendre les clés de la console »).
- `SuperAdminCooptationService::changeLevel(User $actor, User $target, PlatformProfileLevel $level, string $reason)`, **dans une transaction, sous le verrou de § 5** (lignes `super_admin` actives `lockForUpdate()->get()`, compte en PHP — piège PostgreSQL n° 2) :
  - jamais soi-même → 422 `platform.operator_self_level` ;
  - même niveau → 422 `platform.operator_level_unchanged` ;
  - descendre le **dernier** `super_admin` actif → 422 `platform.last_super_admin` ;
  - cible non opératrice ou retirée → 404 `platform.operator_not_found` ;
  - l'acteur doit être, sous le verrou, un `super_admin` actif (retrait croisé) → 403 `platform.ability_missing`.
- Effet : `level` changé sur le **même** `PlatformProfile` (ni `revoked_at`, ni nouvelle invitation, ni jeton supprimé : les gestes se lisent par requête, l'effet est immédiat) ; `granted_by_id` et `granted_at` **inchangés**. Activité `super_admin_operator_level_changed` (`{from, to, reason}`), **ajoutée au catalogue alertable** (famille `securite`, `detail` en liste blanche : `from`, `to`) ; pairs `super_admin` prévenus comme au retrait. **Tranché à la rédaction** : un `super_admin` descendu voit ses sessions d'impersonation ouvertes **fermées** (`ImpersonationService::closeForOperator`, raison neuve `operator_level_changed`, cibles prévenues, ADR-0055 § 4) — il n'a plus le geste qui les a ouvertes.
- Index `GET admin/super-admins` : chaque opérateur gagne `granted_at` et `granted_by: {id, name}|null` (aujourd'hui absents), et `is_self`.

### 4. Demandes de droits — `GET/POST/PATCH admin/privacy-requests` (`super_admin`)

- Par ligne : `days_left` (entier signé, jours civils à l'heure de Dakar jusqu'à `due_at`), `user: {id, name, who}|null` (même `who` qu'au § 1), `handler: {id, name}|null`, `response_summary`, et les objets liés **résolus** : `data_export: {id, status, created_at, expires_at}|null`, `erasure: {scheduled_for, cancellable_until, obligations: {open_leases, pending_payments}}|null` (les obligations lues par le service même qui refuse l'effacement, une seule fonction).
- `filter[due_within]=N` (ouvertes dont l'échéance tombe dans N jours **ou est dépassée**, borné 1-30) ; tri par défaut `due_at` gardé ; `meta.counts: {open, urgent_7, overdue}` et `meta.deadline_days` (`config('privacy.rights_request_deadline_days')`, pour que le dialogue de saisie annonce l'échéance sans recopier le délai). Le scope `PrivacyRequest::scopeDueWithin(int $days)` est **le seul** calcul : la file `privacy_requests` de l'accueil (TCK-3038) et la pastille de la colonne l'emploient (branché par TCK-3089).
- `GET admin/privacy-requests/{id}/activity` : le journal de la demande (enregistrée, prise, export préparé, répondue), au contrat du résolveur par lot.
- `POST` : `user_id` reste accepté (la recherche de compte par nom passe par `GET admin/users?filter[search]=`, déjà ouverte au `super_admin`).
- **« Préparer l'export de ses données » depuis la demande** : `POST admin/users/{user}/data-exports` accepte `privacy_request_id` facultatif — demande **ouverte**, du **même** `user_id`, de type `access` ou `portability` (422 `privacy_request.not_linkable` sinon) — et pose `data_export_id` sur cette demande dans la même transaction. Relevé : `PrivacyRegistryObserver::dataExportCreated` n'ouvre pas d'entrée pour un export lancé par la plateforme, et `dataExportUpdated` passe « Répondue » l'entrée liée quand l'export est prêt ; **tranché à la rédaction** : une demande saisie à la main suit la même règle une fois liée (la preuve reste joignable).

### 5. L'alerte à 3 jours (décision 6a, journal des alertes de TCK-3034)

- Commande planifiée quotidienne `privacy:flag-due-soon` (08:00 Dakar, dans `routes/console.php`) : pour chaque demande **ouverte** dont `days_left` ≤ 3 (et ≥ 0), écrit **une fois** l'activité `privacy_request_due_soon` (sujet : la demande ; idempotence par l'existence de l'activité pour ce sujet et cet événement ; une demande rouverte puis à nouveau proche ne réalerte pas — **tranché à la rédaction**).
- `privacy_request_due_soon` entre dans `AlertableEvents::keys()` — **sans préfixe `ops_`** : famille `securite` par défaut, donc lue par le seul `super_admin` dans le journal (portée de TCK-3034) ; `detail` en liste blanche : `type`, `due_at` — **jamais** le nom ni le contact du demandeur ; `subject.label` résolu sans donnée personnelle (« Demande d'accès reçue le 2 nov. »).
- Un déclenchement n'existe que si une **règle active** porte l'événement (TCK-3034). Ce ticket crée `docs/deploiement/actions/2026-12-03-regle-d-alerte-echeance-des-demandes-de-droits.md` (ADR-0127) : créer, dans `/super-admin/alerts`, une règle sur « Demande de droits à 3 jours de l'échéance » vers l'adresse du responsable des données. **Tranché à la rédaction** : aucune règle n'est créée par migration (les destinataires sont des personnes, à choisir) ; la file de l'accueil à 7 jours tient la visibilité sans elle.

## Contraintes strictes (métier)

- **Non-fuite** : `support` ne reçoit jamais `attachments.privacy_requests`, `data_exports`, `erasure`, `can_impersonate` (clés absentes) ; `viewer` reste refusé sur `admin/users*` ; un déclenchement `privacy_request_due_soon` n'apparaît ni dans l'index ni dans `summary` des alertes pour `viewer` et `support`.
- **Le second facteur et les gardes de « Changer de niveau » sont éprouvés par ablation**, une par garde.
- Le journal des consultations continue de tracer chaque lecture de fiche, de sessions et d'activité ; la vue `viewed_by_me` **ne trace pas** une consultation (elle n'ouvre aucune fiche).
- **Pas de régression** : filtres de la liste (`role`, `agency`, `status`, `email_verified`, `two_factor`, recherche par téléphone), pagination, `roles` existant (gardé tant que le front le lit) ; `profiles.agent` / `owner` / `service_provider` ; « via l'impersonation de … » ; gestes de cycle de vie et leurs preuves (TCK-1203) ; refus d'effacement avec obligations ouvertes ; invitations (`store`, `resend`, `revoke`), retrait (`revokeOperator`, refus de soi `platform.operator_self_revoke` et du dernier `super_admin`) ; registre : alimentation automatique (export → Portabilité, effacement → Effacement, annulation → Retirée), `due_at` dérivé de `received_at`, `overdue`, export du registre, preuve de réponse.
- Tests : la classe du module (ADR-0140).

## Delta à produire

- [x] **ADR-0047 amendé** (premier commit) et index des ADR.
- [x] Liste des personnes : `who`, états, recherche par bail, `viewed_by_me`, `meta.counts`.
- [x] Fiche : `profiles.agency_admin`, noms d'agence, `attachments`, `can_impersonate`, `operator`, activité `side` (le `reason` des gestes de dépannage existe déjà).
- [x] Changer de niveau : route, service, `STEP_UP`, activité alertable, notification des pairs, fermeture des impersonations, `granted_by` à l'index.
- [x] Demandes de droits : champs résolus, `due_within`, `meta.counts`, journal de la demande, scope partagé.
- [x] Alerte : commande planifiée, événement au catalogue avec famille et liste blanche, fichier d'action de déploiement. **Tranché à la rédaction** : aucune règle « journal seul » n'est possible (relevé : `AlertRuleRequest` exige `channels` `min:1`) ; sans la règle posée au déploiement, l'alerte à 3 jours n'écrit rien — la file de l'accueil à 7 jours (TCK-3089) reste la garde.
- [x] Libellés `superAdmin.alerts.events.privacy_request_due_soon` et `…super_admin_operator_level_changed` (`fr`/`en`/`wo`, `wo` = le français tel quel) ajoutés par ce ticket, pour que le journal des alertes et le choix d'une règle les nomment.

## Critères d'acceptation

- [x] AC1 — `who` : un locataire de Dakar Immo rend `[{kind: "tenant", agency: {name: "Dakar Immo"}}]`, un opérateur `[{kind: "operator", level: "support"}]`, un client sans rattachement `[{kind: "customer"}]` ; une page de 20 lignes coûte un nombre de requêtes **constant** (compté, indépendant du nombre de lignes).
- [x] AC2 — `filter[search]=B-2024-031` rend la locataire de ce bail ; `filter[state]=locked` rend une personne verrouillée et pas une personne dont le verrou est échu.
- [x] AC3 — Fiche d'un admin d'agence : `profiles.agency_admin[0].agency_name` = « Dakar Immo ». `can_impersonate` : `false` + `target_operator` sur un opérateur, `target_self` sur soi, `target_inactive` sur un bloqué, `true` sur une locataire active ; **la même fonction** refuse `start` (test croisé). `support` ne reçoit ni `can_impersonate` ni `attachments.privacy_requests`. Ablation : servir les clés sans geste → rouge.
- [x] AC4 — `activity?filter[side]=team` d'une personne débloquée par Pape Ndiaye rend « Pape Ndiaye » et le motif ; `side=self` ne contient aucune consultation de fiche par un opérateur.
- [x] AC5 — **Changer de niveau** : `support` → `super_admin` passe (même `PlatformProfile`, `granted_by_id` inchangé, aucun jeton supprimé, activité avec `from`/`to`/`reason`) ; sans step-up récent → 403 `two_factor_step_up_required` sans rien écrire ; soi → 422 ; même niveau → 422 ; dernier `super_admin` vers `support` → 422 ; appel par `support` → 403. **Ablation, une par garde** (écrites dans la PR). Deux descentes concurrentes des deux derniers `super_admin` : une seule passe (verrou).
- [x] AC6 — Un `super_admin` descendu en `support` avec une impersonation ouverte : la session est close (`end_reason = operator_level_changed`), sa cible prévenue ; sa requête suivante sur `POST admin/users/{id}/erase` rend 403.
- [x] AC7 — Registre : `filter[due_within]=7` rend une demande à J+4 et une demande en retard, pas une à J+12 ; `days_left` vaut 4, -2, 12 ; une demande d'effacement rend `erasure.scheduled_for` et ses obligations.
- [x] AC8 — Alerte : avec une règle active sur `privacy_request_due_soon`, une demande à J+3 écrit **un** déclenchement au premier passage et **aucun** au second ; son `detail` ne contient ni `requester_name` ni `requester_contact` (assertion sur le JSON) ; `viewer` et `support` ne le voient ni dans l'index ni dans `summary` des alertes. Ablation : préfixer l'événement `ops_` → le test de portée rougit.
- [x] AC9 — L'ADR-0047 amendé existe dans l'arbre **avant** le premier commit qui touche `SuperAdminCooptationService` (ordre vérifié dans l'historique de la PR). — vérifié le 2026-12-03 : l'amendement est 2e460edc5 (`docs/adr/0047-…` et `README.md` seuls) ; le seul commit de `origin/dev..HEAD` qui touche `SuperAdminCooptationService.php` est 5929f256e ; `git merge-base --is-ancestor 2e460edc5 5929f256e` → vrai.

## Hors périmètre

- Les pages (TCK-3087, TCK-3088, TCK-3089) ; le résolveur de libellés lui-même (TCK-3077).
- Une file « comptes signalés » ; la recherche par numéro de réservation.
- Un geste « exiger la double authentification » : `RequireTwoFactor` l'exige déjà à l'entrée de la console (TCK-589, TCK-3040).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **ADR-0047 amendé** (§ « Amendement du 2026-12-03 », index `docs/adr/README.md`) — **à commiter en premier** (AC9 : l'ordre se tient au commit, non coché ici).
- §3 : `POST admin/super-admins/{user}/level` (`changeLevel`, `STEP_UP`, `super_admin` seul), même verrou et même ordre de gardes que le retrait ; `end_reason` élargi à 32 (migration, `down()` qui replie `operator_level_changed` sur `operator_revoked`) ; avis `platform_operator.level_changed` (`from`/`to` en `PARAM_ROLE`, d'où `support`/`viewer` dans `invitations.roles` et `profile.roles`) ; index : `granted_at`, `granted_by`, `is_self`.
- §1/§2 : `PersonWho` (qui, par lot : compte de requêtes identique à 2 et 20 lignes), `filter[state]` + `meta.counts`, recherche par référence de bail, `viewed_by_me` (+ `meta.total_users`), fiche (`profiles.agency_admin`, `agency_name` des rôles, `attachments`, `operator`, `can_impersonate` par `ImpersonationService::refusal()`), `activity?filter[side]=self|team` au contrat de TCK-3077 (`App\Services\Audit\ActivityLabels`, écrit ici, minimal).
- §4/§5 : `PrivacyRequest::scopeDueWithin` / `daysLeft`, champs résolus, `meta.counts`/`deadline_days`, `GET privacy-requests/{id}/activity`, export lié par `privacy_request_id` ; `privacy:flag-due-soon` (08:00 Dakar), `privacy_request_due_soon` au catalogue (`securite`, détail `type`, `due_at`), libellé du sujet sans donnée du demandeur ; action de déploiement `2026-12-03-regle-d-alerte-…`.
- Tests : `ChangePlatformOperatorLevelTest`, `PersonnesDeLaConsoleTest`, `PrivacyRequestDueSoonAlertTest`, `PrivacyRequestRegistryTest` (+4), `PlanificationTest`, `DateInventoryByValueTest` (2 clés `when(super_admin)`).
- **Ablations (toutes rouges, md5 restauré)** : soi, même niveau, dernier `super_admin`, acteur retiré sous verrou, cible non opératrice, `STEP_UP`, route sans geste (`support` → `auth.super_admin_required`), fermeture des impersonations ; clés `super_admin` servies à `support` ; garde `target_inactive` (fiche et `start` ensemble) ; `who` par ligne (compte de requêtes) ; recherche par bail ; verrou échu ; `side=self` ; tri de `viewed_by_me` ; préfixe `ops_` (portée), idempotence, nom du demandeur dans l'activité ; borne de `due_within`.
- Écarts : `filter[state]=locked` ne lit que le verrou du mot de passe (`metadata.locked_at`) — celui du numéro vit en cache, hors SQL (la colonne `locked_until` le compte, elle) ; `cancellable_until` = `scheduled_for` (l'effacement s'annule jusqu'à son exécution).

