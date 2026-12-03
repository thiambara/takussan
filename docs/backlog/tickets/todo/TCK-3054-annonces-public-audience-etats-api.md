---
id: TCK-3054
title: "API des annonces : brouillon par défaut, wolof facultatif pendant la pause, critère de public « locataires » / « clients », compte d'audience tiré du même prédicat que la diffusion, état « arrêtée » distinct du brouillon, relance, « fermée par »"
status: todo
phase: P1
family: back
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
depends_on: []
blocks: [TCK-3055]
spec_refs:
  features:
    - "docs/features.md#23-notifications"
tags: [back, console, super-admin, confiance, annonces, ciblage, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le super-admin prévient **le bon public** — dont les locataires, qu'aucun rôle ne désigne — en sachant **combien de personnes** verront le bandeau avant de le publier, sans jamais publier à tous par défaut, et distingue une annonce arrêtée d'un brouillon ([audit 11 § 7](../../../qa/audit-ux-2026-11/11-console-confiance.md#7-annonces--super-adminannouncements), chantier C ; décisions 7a et 8a).

## Contrat de données

**Re-mesurer chaque affirmation de ce paragraphe avant d'implémenter** (relevé du 2026-12-03, par lecture) ; écrire ce qui différait dans les notes.

**Existant** : routes `admin.announcements.index|store|update|deactivate` ; `StoreAnnouncementRequest` / `UpdateAnnouncementRequest` : `title.{fr,en,wo}` et `body.{fr,en,wo}` **tous requis**, `severity`, `segment.roles`, `segment.agency_ids`, `segment.rollout_percentage`, `starts_at` requis, `ends_at` facultatif, `is_active` facultatif — colonne `is_active` **par défaut `true`** (migration `create_announcements_table`). `AnnouncementResolver::matches()` : **OU** entre rôles (profils actifs), agences (profil actif dans l'agence) **et** part progressive (`bucket() < %`, stable par annonce et par compte) — une part progressive **élargit** le public au lieu de le restreindre. `deactivate` remet `is_active = false` : brouillon et arrêtée se confondent. `AnnouncementDismissal` existe (fermetures par utilisateur). Aucun locataire ne porte de rôle (`tenant` ciblé « partait sans atteindre personne », docblock de `RoleTargeting`).

**Prescriptif** :

- **Brouillon par défaut** : `is_active` absent à la création → `false` (règle du FormRequest ; la colonne garde son défaut pour les lignes existantes ou passe à `false` par migration — trancher à l'implémentation en re-mesurant les appelants).
- **Wolof facultatif** (décision 7a, pause du wolof) : `title.wo` et `body.wo` deviennent `nullable` ; au rendu (`GET /api/announcements` et ressource), une langue absente **reprend le français** — la même règle que le dictionnaire du front.
- **Critère de public** (décision 8a) : `segment.audiences: [tenants, clients]` (liste fermée, `nullable`) — `tenants` = compte titulaire d'**un bail actif** ; `clients` = compte qui a **une réservation ou une visite** (re-mesurer les tables et statuts : `leases`, `bookings`, visites ; une définition par classe, testée).
- **Règle de ciblage** (un seul prédicat, `AnnouncementResolver::matches()`), écrite dans le docblock et dans `docs/features.md` § 2.3 :
  - le **public** = (rôles cochés) **∪** (critères cochés) ; aucun des deux → tout le monde ;
  - les **agences** cochées **restreignent** ce public (profil actif dans l'agence, ou bail / réservation / visite sur un bien de l'agence pour un critère) ;
  - la **part progressive** restreint le résultat : `bucket(annonce, compte) < %` (« toujours les mêmes ») ; `null`, `0` et `100` valent **tout le public choisi** (aucune restriction).
  - `declaresNoRestriction()` reste *fail-closed* sur une clé inconnue.
- **Compte d'audience** : `POST /api/admin/announcements/audience` `{ segment }` → `{ count, computed_at }`, calculé par **le même prédicat** (une portée SQL dont `matches()` est l'équivalent ligne à ligne, ou `matches()` sur les comptes candidats par paquets) — jamais une seconde règle. Borné en temps (requête unique ou paquets de 1 000) ; mis en cache 60 s par empreinte de segment.
- **États** : migration `stopped_at`, `stopped_by_id` (nullable). `deactivate` pose `stopped_at` (en plus de `is_active = false`) ; `POST admin/announcements/{id}/resume` les efface et remet `is_active = true` (journalisé). La ressource rend `state` ∈ `draft | scheduled | live | ended | stopped`, dérivé au serveur (une seule fonction), et `dismissals_count`.
- Journal : `super_admin_announcement_*` existants, plus `…_stopped`, `…_resumed`.

**Tranché à la rédaction** (la restriction ci-dessous est **validée par la session le 2026-12-03**, par délégation du porteur : sens prudent, aucune production à migrer) :

- La part progressive et les agences **restreignent** au lieu d'élargir. C'est un changement de sens (aujourd'hui : OU) : il va dans le sens prudent (ne jamais diffuser à plus de monde que la phrase de confirmation ne le dit) et c'est ce que la maquette affiche (« 50 % des comptes, toujours les mêmes », « Locataires · toutes les agences · 100 % »). **Avant de basculer**, une commande en lecture liste les annonces existantes dont le segment combine plusieurs critères (leur public change) ; le relevé (préproduction) va dans les notes. Il n'y a pas de production (CLAUDE.md, « L'API n'a jamais servi en production »).
- `clients` = réservation **ou** visite, sans borne de date ; une borne (« dans les 12 derniers mois ») est hors périmètre.

## Contraintes strictes (métier)

- Le compte d'audience et la diffusion ne peuvent pas diverger : un test tire 200 comptes variés et vérifie `count == |{u : matches(a, u)}|`.
- Aucune donnée personnelle dans la réponse d'audience (un nombre).
- `super_admin` seul (routes sans geste), comme aujourd'hui.
- **Pas de régression** : sévérités `info|success|warning|critical` ; fenêtre `starts_at`/`ends_at` (`after:starts_at`) ; ciblage par rôle limité aux profils **actifs** (TCK-2006) ; segment vide = tout le monde (TCK-366) ; fermeture par l'utilisateur ; ordre par sévérité ; bandeau rendu dans le flux de la page (TCK-572).

## Delta à produire

- [x] **Amendement d'ADR d'abord** : la règle de ciblage est écrite dans [ADR-0005](../../../adr/0005-contrat-http-conserve-roles.md) (amendement du 2026-10-23, point 2, cité par `matches()`) ; l'amender, daté du jour, avant le code (OU → restriction, critères de public).
- [x] FormRequests (WO facultatif, `audiences`, brouillon par défaut), migration (`stopped_at`, `stopped_by_id`, éventuellement défaut de `is_active`), résolveur (règle réécrite, critères), route d'audience, route de relance, ressource (`state`, `dismissals_count`), journal.
- [x] Commande en lecture des annonces dont le public change ; relevé dans les notes. *(dev : 0 annonce ; préproduction NON relevée — à jouer avant la promotion)*
- [x] `docs/models-spec.md` (`Announcement`) ; `docs/features.md` § 2.3 par `/sync-specs` après fusion (à faire).

## Critères d'acceptation

- [x] AC1 — `POST admin/announcements` sans `is_active` → `is_active = false`, `state = draft`. Ablation : retirer la règle → rouge.
- [x] AC2 — Création sans `title.wo` ni `body.wo` → 201 ; `GET /api/announcements` en `Accept-Language: wo` rend le titre français.
- [x] AC3 — `audiences: [tenants]` : un locataire à bail actif voit l'annonce ; un locataire à bail terminé et un agent ne la voient pas.
- [x] AC4 — Restriction : `roles: [agent]`, `agency_ids: [Dakar Immo]` → un agent de Teranga ne la voit pas (aujourd'hui il la voit) ; `rollout_percentage: 50` sur un public de 200 → entre 70 et 130 comptes la voient, et **les mêmes** à deux lectures. Ablation : remettre le OU → rouge.
- [x] AC4 bis — `rollout_percentage` absent, `0` ou `100` avec `roles: [agent]` → **tous** les agents la voient (la part ne restreint rien) ; ablation : traiter `0` comme « 0 % » → rouge.
- [x] AC5 — **Audience = diffusion** : sur 200 comptes variés et cinq segments (vide, rôles, critère, agence, part), `audience.count` égale le nombre de comptes pour lesquels `matches()` est vrai.
- [x] AC6 — `deactivate` → `state = stopped`, `stopped_at` posé ; un brouillon jamais publié reste `draft` ; `resume` → `live` (ou `scheduled` si `starts_at` futur) ; une annonce dont `ends_at` est passé → `ended`.
- [x] AC7 — `dismissals_count` = nombre de fermetures.
- [x] AC8 — `support` et `viewer` : 403 sur toutes les routes `admin/announcements*`, `audience` comprise.
- [x] AC9 — Les `down()` des migrations s'exécutent.

## Tests attendus

`AnnouncementDraftDefaultTest`, `AnnouncementWolofFallbackTest`, `AnnouncementAudienceCriteriaTest` (locataires, clients), `AnnouncementTargetingRuleTest` (restriction par agence et part), `AnnouncementAudienceCountTest` (AC5), `AnnouncementStateTest` ; les tests existants du résolveur adaptés à la nouvelle règle, chaque cas modifié justifié dans la PR.

## Hors périmètre

- L'écran (TCK-3055).
- Une borne de date pour « clients » ; d'autres critères (propriétaires bailleurs, prestataires actifs).
- La notification push ou l'e-mail d'une annonce (le bandeau seul).

## Notes d'implémentation

Re-mesures du 2026-12-03 (ce qui différait du contrat de données) :

- **`roles:[tenant]` atteignait DÉJÀ les locataires** : `activeProfileTypes()` émet `tenant` (bail en cours) et `customer` depuis TCK-492 ; le docblock de `RoleTargeting` (front) est périmé. Le critère `audiences` reste utile : c'est lui que les agences restreignent par le bien du bail (un rôle sans agence demande un profil dans l'agence).
- `Booking` n'a pas de lien direct au compte : réservation = `bookings.customer_id → customers.user_id` ; visite = `property_visits.visitor_id` **ou** `customer_id → customers.user_id`. Bail = `tenantLeases` (hasManyThrough `customers`), statuts `Lease::ONGOING_STATUSES`. Lignes supprimées en douceur exclues ; l'agence est celle du **bien** (`properties.agency_id`, bien supprimé compris).
- Défaut de colonne `is_active` **gardé** à `true` (seeders, `JeuSemeTest`, tests qui créent par le modèle) : le brouillon par défaut est la règle de la création HTTP (`Admin\AnnouncementController::store`, `is_active => false` avant le validé : la garde `InstantRecuConvertiTest` veut que le contrôleur lise `validatedAvecInstants()`).
- Relevé de la commande `announcements:segments-combines` : base de dev, **0 annonce** ; **préproduction non relevée** (pas d'accès depuis l'agent) — à jouer avant la promotion.

## Livraison

- ADR-0005 amendé (2026-12-03) : rôles ∪ critères, agences et part **restreignent** ; drapeaux inchangés (OU). Cas tranchés : rôle d'agence tenu **dans** l'agence cochée ; rôle sans agence = + profil actif dans l'agence.
- Un prédicat : `AnnouncementAudienceScope::users()` (portée SQL) ; `matches()` = part (`bucket`) puis `whereKey()->exists()` ; `audienceCount()` = la même portée comptée, part tirée par paquets de 1 000. Cache 60 s (empreinte triée du segment + annonce).
- `POST admin/announcements/audience` → `{count, public_count, exact, computed_at}` ; **écart** : sans `announcement_id`, une part restrictive ne peut pas se tirer (`bucket` lit l'id) → `count = public × %`, `exact: false` (TCK-3055 : passer l'id du brouillon pour la confirmation).
- `POST admin/announcements/{id}/resume` (409 `announcement.not_stopped` hors arrêt) ; `deactivate` pose `stopped_at/by` et journalise `…_stopped` (remplace `…_deactivated`, aucun lecteur) ; un brouillon « désactivé » reste `draft` ; un `PATCH is_active=true` lève l'arrêt.
- Ressource : `state` (`Announcement::state()`, `null` si les colonnes manquent aux sparse fieldsets), `stopped_at`, `stopped_by_id`, `dismissals_count` (`include=dismissalsCount`). Repli français **sur le bandeau seul** (la console rend le texte tel qu'enregistré).
- Front a minima : WO facultatif dans la validation locale du composeur, types ; état local et « Désactiver » inchangés (TCK-3055).
- Tests : `tests/Feature/Announcements/AnnouncementTargetingRuleTest.php` (AC3-5, oracle PHP `activeProfileTypes()` contre la portée SQL pour chaque rôle, négatifs compris, commande), `AnnouncementLifecycleTest.php` (AC1, 2, 6-8) ; classes existantes vertes sans modification. Ablations rouges puis restaurées (md5) : brouillon, restriction d'agence, part en OU, `0` = 0 %, repli WO, levée de l'arrêt au PATCH, statuts du bail, `revoked_at` du profil plateforme. `clients` compte réservations et visites de tout statut. AC9 : `migrate:rollback --path` puis `migrate --path` sur la base de dev.

