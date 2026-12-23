---
id: TCK-3060
title: "Radar, API du démarchage : files « Réponses à lire » et « Accord reçu », compte par file, état calculé de l'annonceur, échéance du lien de réclamation, préparation de la publication résumée, files du Radar sur l'accueil"
status: done
phase: P1
family: back
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3038]
blocks: [TCK-3061, TCK-3062, TCK-3063]
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
  models:
    - "docs/models-spec.md#108-radaradvertiser-"
    - "docs/models-spec.md#110-radaroutreach-"
    - "docs/models-spec.md#111-radarconsent-"
tags: [back, api, console, super-admin, radar, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Un annonceur qui répond « oui » est vu **le jour même**, pas à l'échéance de relance ; un accord confirmé qui n'a rien publié se suit jusqu'à l'échéance de son lien ; le `support` sait, en ouvrant une fiche d'annonceur, où il en est et quel est le prochain geste ([audit 12](../../../qa/audit-ux-2026-11/12-console-radar.md), constat P1 du § 3, décisions **1a**, **3a**, **7a** retenues le 2026-12-03).

## Contrat de données

**Re-mesurer chaque affirmation de ce paragraphe avant d'implémenter** (relevé du 2026-12-03, par lecture).

Aujourd'hui `filter[queue]` (`RadarAdvertiser::customQueryFilters()`) connaît `to_contact`, `awaiting`, `follow_up`, `left_to_operator` ; une file inconnue ne rend rien. Les files `awaiting` et `follow_up` ne lisent que `sent_at`, `outcome` et l'échéance (`RadarFollowUps::constrainOpen()`) : une réponse reçue (`RadarWhatsappInbox`) ne change pas la file, et `RadarDashboardController` ne la compte pas. Un accord confirmé (`RadarConsent::confirmed_at`, annonces `consented` **sans** `stage_reason`) n'est dans aucune file. L'échéance du lien de réclamation est `ClaimLinks::expiresAt($issuedAt)` (`radar.claim.link_ttl_days` = 30, depuis le `created_at` du message d'accord). `publication-preview` est sous `platform.radar.publish`.

**API (prescriptif).**

1. **Deux files de plus** dans `filter[queue]`, définies **une seule fois** dans `RadarFollowUps` (ou un voisin `RadarAdvertiserQueues`, même règle : la seule définition, réemployée par la liste, le compte, le tableau de bord, la fiche et l'accueil) :
   - `replied` — **réponse à lire** : l'annonceur a au moins une `RadarConsent` **non confirmée** (`confirmed_at` nul, `revoked_at` nul) sur un message **sans issue** (`outcome` nul), **quelle que soit la preuve** (`provider_message` reçue par l'API, ou captures déposées à la main). Tri : la réponse la plus ancienne d'abord.
   - `consented` — **accord reçu** : l'annonceur a un accord valide (`RadarConsent::scopeValid` ou équivalent) et au moins une annonce `consented` **sans** `stage_reason` (rien n'est publié, et la publication automatique ne l'a pas laissée : sinon c'est `left_to_operator`, qui reste telle quelle), pas de STOP. Tri : l'échéance du lien la plus proche d'abord.
   - **Exclusivité** : un annonceur de `replied` **sort** d'`awaiting` et de `follow_up` (il n'est plus « en attente » : il a répondu) ; `to_contact` et `left_to_operator` ne changent pas. **Tous les comptes lisent la définition exclusive** : `follow_ups_due` et `outreaches_awaiting` du tableau de bord, la file `radar_follow_ups` de l'accueil (TCK-3038) et la pastille de la colonne (TCK-3061) — un annonceur qui a répondu après l'échéance ne compte plus comme relance due (sinon le compte de l'accueil et le total de « À relancer » divergent). L'ordre des files dans la réponse du compte est celui des onglets : `replied`, `to_contact`, `follow_up`, `consented`, `left_to_operator`, `awaiting`.
   - **Tranché à la rédaction** : `replied` couvre aussi les réponses déposées à la main (le texte de la maquette : « Une réponse reçue par WhatsApp ou déposée reste ici jusqu'à ce que son issue soit posée »). **Le verrou d'ADR-0081 ne change pas** : `refuseIfReplyPending()` continue de ne bloquer que sur une réponse `provider_message` ; la file est une lecture, pas une règle d'envoi.
2. **Compte par file** : `GET /api/admin/radar/advertisers/queue-counts` (groupe `platform.radar.operate`), `{ data: { replied, to_contact, follow_up, consented, left_to_operator, awaiting } }`, chacun égal au `total` de `GET advertisers?filter[queue]=<file>` (même requête, même filtre `do_not_contact`). Une seule requête par file, pas de N+1.
3. **Tableau de bord** (`RadarDashboardController`) : `replies_to_read` (annonceurs distincts de `replied`) et `consented_awaiting_claim` (annonceurs distincts de `consented`) à côté de `follow_ups_due` ; les clés existantes inchangées.
4. **Colonnes par file**, dans `RadarAdvertiserResource` de la liste, **chacune seulement dans sa file** (la liste ne calcule pas ce qu'elle ne montre pas) :
   - `replied` → `reply: { excerpt (≤ 140 caractères, transcription ou texte reçu ; null pour des captures sans transcription), proof, received_at, ai_verdict: { decision, confidence } | null, verification_status }` — **étendu le 2026-12-04 (TCK-3061, clôture de la fidélité)** de `deposited_by: { id, name } | null` (qui a déposé les captures) et `listing: { id, title, neighborhood } | null` (la première annonce non purgée du message, titre et quartier lus), chargés groupés (`consents.depositor`, `consents.outreach.listings`) ;
   - `follow_up` → `follow_up: { sent_at, due_at, rank, proposes_no_answer }` (existe en partie : re-mesurer) ;
   - `to_contact` → `oldest_reviewed_at` (saisie de la plus ancienne annonce relue) ;
   - `consented` → `consent: { confirmed_at, claim_expires_at, consented_count }`, `claim_expires_at` calculé **par `ClaimLinks::expiresAt()`**, jamais recompté ailleurs ;
   - `left_to_operator` → inchangé (`left_purge_at`, motif).
5. **État calculé de l'annonceur** sur la fiche (`show`, `asCard()`) : `state: { key, since|null, next_action|null, queue|null }`, une seule règle ordonnée, testée :
   `do_not_contact` > `reply_to_read` (`replied`) > `consented` (avec `claim_expires_at`) > `follow_up_due` > `awaiting` > `left_to_operator` > `to_contact` > `idle`. `next_action` ∈ `decide_reply`, `follow_up`, `prepare_message`, `remind_claim`, `publish`, `null` ; **`publish` n'est rendu qu'au niveau qui porte `platform.radar.publish`** (au `support` sur un accord : `remind_claim`). `queue` = la clé de la file où la liste le range (pour « ← À relancer » et « Annonceur 2 sur 5 »).
6. **Préparation de la publication résumée** sur la fiche, au niveau `operate`, **sans aucune donnée du compte à créer** : `publication_readiness: { ready, total, listings: [{ id, ready, missing: [ 'photos' | 'fields' | 'neighborhood' ] }] }`, calculé par la **même** règle que `publication-preview` (extraire la règle des blocages de `RadarPublisher` / `RadarPublicationController::preview` en une méthode partagée, pas une copie). Le reste de l'aperçu (nom, numéro, espace, compte existant) reste sous `platform.radar.publish`.
7. **Accueil** (`ConsoleHomeService` de TCK-3038) : deux files de plus sous `platform.radar.operate` — `radar_replies` (urgence `high`, plus ancienne réponse) et `radar_to_review` (annonces `extracted`, urgence `normal`, plus ancienne saisie) ; et, sous `platform.radar.publish` (décision 3a : « une ligne dans l'« À traiter » du super-admin quand le lien approche de son échéance »), `radar_claims_expiring` — annonceurs de `consented` dont le lien expire dans **7 jours ou moins** (tranché à la rédaction : le seuil d'`deadline` de TCK-3038), `due_at` = l'échéance la plus proche, urgence `deadline`. `radar_follow_ups` inchangée. Le compte de chacune = celui qu'on trouve en cliquant (règle de TCK-3038).
8. **Glossaire** (`docs/glossaire.md`, par `/grill-with-docs`, ADR-0137 — le glossaire ne grandit pas en inventaire) : *réponse à lire*, *accord reçu* / *accord confirmé*, *réclamation*, *extraction en attente* (≠ *en attente* d'une réponse), *source disparue* — un terme par concept, identifiant du code à côté.

**Gestes** : tout est sous `platform.radar.operate`, sauf `next_action = publish` (lu sous `platform.radar.publish`). Aucune route n'est ajoutée sous un autre groupe.

## Direction UX / Artistique

Sans objet (API). Les écrans qui lisent ce contrat : `?p=console-f12-annonceurs&a=a` (TCK-3061), `?p=console-f12-fiche-annonceur&a=a` (TCK-3062), l'accueil (TCK-3038). Vocabulaire des codes : l'API émet des clés, le front les traduit (principe 5).

## Contraintes strictes (métier)

- **ADR-0077, ADR-0081 inchangés** : aucune règle d'envoi ne bouge ; une file est une lecture. Rien ne part vers un annonceur tant qu'une réponse API n'est pas tranchée, comme aujourd'hui.
- **ADR-0047 inchangé** : `publish` reste au `super_admin` ; la préparation résumée ne rend au `support` ni nom, ni numéro, ni espace du compte à créer.
- **Non-fuite** : `reply.excerpt` n'est rendu qu'à `operate` (la route l'est déjà) ; la purge (`RadarPurger`) vide la transcription : l'extrait d'une réponse purgée est `null`.
- **Pas de régression** : les quatre files existantes rendent les mêmes annonceurs **sauf** ceux qui passent dans `replied` (exclusivité, AC2) ; `follow_ups_due` garde sa valeur pour les annonceurs sans réponse et perd ceux qui ont répondu ; la recherche (`filter[search]`) se combine à toute file.

## Delta à produire

- [x] Définitions `replied` et `consented` (un seul endroit) ; exclusivité dans `awaiting` / `follow_up`.
- [x] `GET advertisers/queue-counts` ; `replies_to_read`, `consented_awaiting_claim` au tableau de bord.
- [x] Colonnes par file dans la ressource de la liste.
- [x] `state` et `publication_readiness` sur la fiche ; règle des blocages partagée avec `publication-preview`.
- [x] Files `radar_replies` et `radar_to_review` de l'accueil.
- [x] `docs/glossaire.md` (cinq termes, écrits directement — `/grill-with-docs` est interactif) ; `docs/models-spec.md` par `/sync-specs` après fusion.
- [x] Tests : `RadarAdvertiserQueuesTest` (chaque file sur un jeu connu, exclusivité), `RadarAdvertiserQueueCountsTest`, `RadarAdvertiserStateTest` (une ligne par état, par niveau), `RadarPublicationReadinessTest`, extension de `ConsoleHomeTest`.

## Critères d'acceptation

- [x] AC1 — **La réponse se voit** : un annonceur dont le message envoyé il y a 1 jour a reçu par l'API « Oui c'est d'accord » (non tranchée) est dans `replied`, **pas** dans `awaiting` ; `queue-counts.replied` = 1 ; `replies_to_read` = 1 ; l'accueil d'un `support` a `radar_replies` (count 1). Ablation : retirer la clause `replied` du filtre → les quatre assertions rougissent.
- [x] AC2 — **Exclusivité** : le même annonceur, réponse tranchée (issue posée « Question »), sort de `replied` ; un annonceur sans réponse dont l'échéance est passée reste dans `follow_up` (valeur inchangée).
- [x] AC2b — **Un seul chiffre** : un annonceur dont l'échéance de relance est passée **et** qui a une réponse non tranchée est dans `replied`, pas dans `follow_up` ; `follow_ups_due`, `queue-counts.follow_up`, le `count` de `radar_follow_ups` à l'accueil et le `total` de `GET advertisers?filter[queue]=follow_up` sont égaux (0 sur ce jeu). Ablation : laisser `follow_ups_due` sur l'ancienne définition → rouge.
- [x] AC3 — Une réponse **déposée à la main** (captures, non confirmée, message sans issue) met l'annonceur dans `replied` ; elle ne déclenche **pas** le 409 `radar.outreach.reply_pending` (verrou d'ADR-0081 inchangé, test existant vert).
- [x] AC4 — **Accord reçu** : accord confirmé le J, annonces `consented` sans `stage_reason` → `consented`, `claim_expires_at` = J + 30 j (lu de `ClaimLinks`) ; une annonce `consented` **avec** `stage_reason` → `left_to_operator`, pas `consented` ; un STOP → aucune des deux.
- [x] AC5 — **Comptes justes** : pour chaque file, `queue-counts.<file>` = `total` de `GET advertisers?filter[queue]=<file>` sur un jeu de 6 annonceurs (un par file).
- [x] AC6 — **État par niveau** : sur un accord confirmé, `state.next_action` vaut `publish` au `super_admin` et `remind_claim` au `support` ; ablation : ne pas tester le geste → le test du `support` rougit.
- [x] AC7 — **Préparation sans fuite** : au `support`, `publication_readiness` rend `{ready: 1, total: 2, listings: [{…, missing: ['photos']}]}` et la réponse ne contient ni le nom, ni le numéro, ni l'espace du compte à créer (assertion sur les clés) ; les blocages rendus égalent ceux de `publication-preview` sur le même jeu (une seule règle).
- [x] AC7b — Accueil : un accord dont le lien expire dans 5 jours donne `radar_claims_expiring` (urgence `deadline`) au `super_admin` ; la clé est **absente** des `queues` du `support` (ablation : ne pas tester `platform.radar.publish` → rouge) ; un lien à 20 jours ne la donne pas.
- [x] AC8 — `viewer` : `queue-counts`, la liste et la fiche rendent 403 avec le code de `EnsurePlatformAbility` (relevé le 2026-12-03 : `platform.ability_missing` ; **re-mesurer**, `AuthRefusal` est en cours de modification sur la branche).
- [x] AC9 — Aucun N+1 : la liste de 25 annonceurs de `replied` s'exécute en un nombre de requêtes constant (assertion sur le compteur de requêtes).

## Hors périmètre

- Le geste « Relancer la réclamation » : TCK-3063 (il demande un amendement d'ADR).
- Une notification ou une alerte à la réception d'une réponse (l'événement `radar_consent_reply_received` n'est pas au catalogue des alertes) : la file et le compte de l'accueil suffisent à 1a.
- Les écrans : TCK-3061, TCK-3062.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- Définition unique : `RadarAdvertiserQueues` (`apply()`, `order()`, `counts()`, `contains()`) ; « réponse à lire » = `RadarFollowUps::pendingReplies()` (STOP exclu) ; `due()`/`awaiting()` en excluent les annonceurs qui ont répondu — liste, `queue-counts`, tableau de bord, accueil et fiche lisent tout par là. `constrainOpen()`/`open()` et le verrou d'ADR-0081 inchangés.
- `GET advertisers/queue-counts` (avant `{advertiser}`) ; `replies_to_read`, `consented_awaiting_claim` ; colonnes `reply`, `oldest_reviewed_at`, `consent` chacune dans sa file ; `state` (`RadarAdvertiserState`) et `publication_readiness` (`RadarPublisher::readiness()`, blocages extraits en `listingBlocking()` que `previewOf()` emploie) sur la fiche ; files d'accueil `radar_replies`, `radar_to_review`, `radar_claims_expiring` (publish).
- Tests : `RadarAdvertiserQueuesTest` (10, comptes compris), `RadarAdvertiserStateTest` (9, préparation et accueil compris) — une classe par module (ADR-0140) au lieu des cinq noms du delta ; `ConsoleHomeTest`, `PlatformRoutesDefaultDenyTest` complétés. Ablations rouges : clause `replied` (AC1), ancienne `due()` (AC2b), geste `publish` non testé (AC6), file des liens sous `operate` (AC7b), compte à créer ajouté à la préparation (AC7).
- Écarts assumés : l'échéance du lien court depuis la **composition** du message (`created_at`, `ClaimLinks`), pas la confirmation — AC4 l'éprouve avec un message composé avant l'accord ; lien retenu = dernier message porteur d'un accord valide. Clé existante `propose_no_answer` gardée (le front la lit) ; `follow_up` reste rendu sur toutes les files (`awaiting` le montre). `ai_verdict.decision` vient de `classification`. Une réponse arrivée sur un message déjà tranché « Question » n'entre pas dans `replied` (définition du ticket). `radar_claims_expiring` compte aussi un lien déjà expiré.
- Front minimal pour ne pas casser l'accueil : trois clés dans `CleDeFile`, `ATraiter.FILES` et `superAdmin.accueil.aTraiter.files` (fr/en/wo).

