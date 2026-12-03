---
id: TCK-3050
title: "API de la modération : un dossier par objet jugé — le bien (photos, prix, adresse, original du doublon) ou l'avis (note, titre, texte, cible, signalements) —, une décision qui ferme les sources sœurs, codes au lieu de textes, le plus ancien d'abord, retard compté sur la file"
status: todo
phase: P1
family: back
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-03
depends_on: []
blocks: [TCK-3052, TCK-3053]
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
    - "docs/features.md#111-avis--réputation"
    - "docs/features.md#29-administration--configuration"
tags: [back, console, super-admin, confiance, moderation, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le modérateur tranche **en voyant ce qu'il juge** — le texte et la note d'un avis, les photos, le prix et l'adresse d'un bien, l'original d'un doublon à côté de sa copie — et **une décision vaut pour un objet** : masquer un bien ferme ses quatre soupçons de doublon, au lieu de le laisser revenir quatre fois dans la file ([audit 11 § 1](../../../qa/audit-ux-2026-11/11-console-confiance.md#1-modération--super-adminmoderation), chantier A, constats P1 « on tranche un avis sans le lire », « on valide un bien sans le voir », « une ligne par soupçon » ; décision 1a).

## Contrat de données

**Re-mesurer chaque affirmation de ce paragraphe avant d'implémenter** (relevé du 2026-12-03, par lecture, rien exécuté) ; écrire ce qui différait dans les notes. Les numéros de ligne de `routes/api/admin.php` cités par l'audit ont dérivé : on cite les **noms** de route.

**Existant** : `admin.moderation.index` (geste `platform.moderation.view`), `admin.moderation.decide-batch`, `admin.moderation.claim`, `admin.moderation.release`, `admin.moderation.decide` (sans geste → `super_admin` seul). `App\Services\Admin\UnifiedModerationService` : union de quatre sources (`property` à valider, `property_report`, `suspected_duplicate`, `review`), une **ligne par source** ; `reason` y est un **texte français écrit par l'API** (`'Bien en attente de validation'`, `'Avis en attente de validation'`), le **titre** de l'avis, ou le **code** du signal (`ds.signal`) ; `reporter_id` vaut l'**auteur** de l'avis (`r.author_id`) et `NULL` pour un doublon ; `hydrateItems()` charge déjà le bien, l'avis et l'original du doublon (`matchedProperty.agency`) sans les rendre. Le champ du texte de l'avis est **`content`** (`Review::$fillable`), pas `comment`. `PropertyModerationService::resolveReport()` ferme déjà **tous** les signalements ouverts du bien sur `hide`/`remove` ; `resolveDuplicate()` ne ferme **que** le soupçon décidé. Prise en charge : `moderation_claims.item_key` = clé de source, 10 min.

**Prescriptif** — une lecture **neuve** rend des **dossiers**, un par objet jugé : `GET /api/admin/moderation/dossiers` (route `admin.moderation.dossiers`, même geste `platform.moderation.view`, déclarée avant `moderation/{id}/…`). **`admin.moderation.index` reste inchangée** tant que la page d'aujourd'hui la lit : la console bascule sur la route neuve avec TCK-3052, et le retrait de l'ancienne forme (après relevé de ses lecteurs) est hors périmètre — ainsi ce ticket se fusionne seul sans casser la page en service.

- Clé de dossier `subject:property:<id>` ou `subject:review:<id>`. Un dossier « bien » réunit toutes les sources ouvertes de ce bien (à valider, signalements, soupçons). Filtres : `filter[type]=property|review` = l'onglet ; `filter[agency_id]` (existant) ; pour les biens `filter[source]=pending_review|report|duplicate` (dossiers qui portent au moins une source de ce genre : le filtre « Source » de la maquette) ; pour les avis `filter[status]=pending|flagged` (le filtre « État ») ; `meta.counts = {property, review}` compte des **dossiers** (TCK-2165 : sur la file filtrée).
- Tri : défaut **`oldest`** (plus ancienne source ouverte d'abord) ; `sort=flagged` (« Signalés d'abord » : dossiers portant un signalement d'annonce ou un avis signalé d'abord, puis ancienneté) ; `sort=suspicious` (« Suspects d'abord », onglet Avis : avis suspects d'abord, puis ancienneté) ; `sort=-oldest` (plus récents) gardé. `meta.overdue = <nombre de dossiers de la file filtrée dont la plus ancienne source a plus de 7 jours>` — la **file**, pas la page. `meta.last_decision = {by: {id, name}, at} | null` (la dernière décision de la file, toutes sources, lue au journal ; pour l'état vide « Rien à trancher. Dernière décision : Mariama Diallo, il y a 12 min. »).
- Chaque dossier :

```
{ key, type: property|review, oldest_at, age_minutes, agency: {id, name} | null,
  claim: {by: {id, name}, claimed_at, expires_at} | null,           // name sans coordonnée
  sources: [ { queue_id, source_type, reason_code | null, created_at,
               reporter: {id, name} | null, details | null } ],     // details = texte du signalant, tel quel
  counts: { pending_review: 0|1, reports: n, duplicates: n },
  suspicious: { flag: bool, signals: [code] },                       // avis
  property: { id, title, reference, type, transaction, price, rent_period | null, surface | null,
              address_line, city, neighborhood | null, description_excerpt (≤ 300),
              photos: [ {url, thumb_url} ] (≤ 6), is_public, public_slug | null, platform_hold_at | null },
  duplicates: [ { queue_id, signal: photo|address_surface_price|…, distance | null,
                  matched: <même forme que property>, matched_agency: {id, name} } ],
  review: { id, rating, title | null, content, created_at,
            target: { type: property|agency|agent|service_provider, id, label },
            author: {id, name},                                       // jamais d'e-mail
            eligibility: { context_type, context_label } | null,      // ADR-0043 § 3
            reports: [ {by: {id, name} | null, by_kind: agency|user, reason_code, at} ] } }
```

- **Codes, jamais de texte** (principe n° 5) : `reason_code` vaut `pending_review` pour un bien à valider, le **code** du signalement pour un signalement d'annonce, le **signal** pour un soupçon, `pending` ou `reported` pour un avis ; les deux chaînes françaises disparaissent de `unionQuery()`. `details` (texte libre saisi par un signalant) reste tel quel.
- **Rapporteur** : une source « avis » n'a plus de `reporter` (l'auteur passe dans `review.author`, **sans e-mail**) ; un soupçon a `reporter: null` (« Détection automatique » se dit au front) ; les signalants d'un avis viennent de `metadata.reports` (re-mesurer leur forme).
- **Une décision = un objet** : `hide` et `remove` sur toute source d'un bien ferment **toutes** les sources ouvertes de ce bien (signalements — déjà — **et soupçons de doublon**), dans la même transaction, dans l'ordre d'ADR-0043 § 7 (le bien d'abord, puis les sources) ; la réponse rend `closed: [queue_id]`. « Pas un doublon » (`reject` sur `suspected_duplicate`) ne ferme que **la paire** décidée (un autre original peut être un vrai doublon).
- **Prise en charge par dossier** : `claim`/`release` acceptent une clé de dossier ; une prise de dossier protège toutes ses sources (`decide` sur une source refuse 409 `moderation.claimed_by_other` si le dossier est tenu par un autre), et une prise de source existante reste lue (compatibilité pendant le déploiement).
- `decide` et `decide-batch` gardent leurs routes, leurs codes de décision (`DECISIONS`) et leurs 409 ; le lot accepte des `queue_id` de sources (inchangé).
- **Non-fuite** : rien de ce que le `support` lit n'est une coordonnée (auteur, signalant, opérateur qui tient la prise : nom sans e-mail ni téléphone, `nameWithoutContact()`).
- **Accueil** (TCK-3038, file `moderation`) : son compte devient le nombre de **dossiers**, mêmes filtres — un seul calcul partagé, exposé par une méthode publique du service. Si TCK-3038 est déjà fusionné, ce ticket y branche le calcul ; sinon TCK-3038 le lit à sa livraison (pas de dépendance dure : les deux tickets ne touchent pas les mêmes fichiers).

**Tranché à la rédaction** :

- Le lien « Voir l'annonce telle qu'elle serait publiée » de l'audit n'a pas de page de console : le dossier montre les photos, la description et l'adresse **en ligne**, et « Voir sur le site ↗ » seulement si le bien est public. Une page d'aperçu de console est hors périmètre.
- « Pas un doublon » ne ferme que la paire décidée (prudence : fermer les autres paires classerait sans examen des originaux différents).

## Contraintes strictes (métier)

- Aucune décision ne se joue deux fois (ADR-0043 § 7) : verrou du bien puis des sources ; 409 `moderation.already_decided`, `moderation.claimed_by_other`, `moderation.concurrent_decision` inchangés.
- Le verrou plateforme (ADR-0043 § 4) inchangé : `hide`/`remove` le posent, seule l'approbation super-admin le lève.
- `support` : lecture seule — `decide`, `decide-batch`, `claim`, `release` restent sans geste déclaré (`super_admin` seul), et les nouvelles formes de clé n'y changent rien.
- **Pas de régression** : les quatre sources et leurs décisions (`property` : approve|reject ; `property_report` : hide|remove|reject ; `review` : approve|hide|remove ; `suspected_duplicate` : hide|reject) ; filtres statut, agence (TCK-363), ancienneté ; `meta.counts` sur la file filtrée (TCK-2165) ; `age_minutes` calculé au serveur ; drapeau « avis suspect » ; lot de 50 au plus avec résultat par élément (TCK-597) ; motif codé + texte libre requis pour `other` ; notifications de l'agence à la décision.

## Delta à produire

- [ ] `UnifiedModerationService` : regroupement par sujet (une requête pour la page, pas une par dossier), tri `oldest`/`flagged`/`-oldest`, `meta.overdue`, codes au lieu de textes, `reporter` corrigé, objet jugé hydraté.
- [ ] `PropertyModerationService` : `hide`/`remove` ferment aussi les soupçons ouverts du bien ; journal (`closed_suspicion_ids`).
- [ ] Prise en charge par clé de dossier.
- [ ] Ressource de dossier ; documentation de la route ; `docs/models-spec.md` si une colonne change (aucune prévue).
- [ ] Le compte de l'accueil (TCK-3038) lit le même calcul.

## Critères d'acceptation

- [ ] AC1 — Un bien avec 4 soupçons ouverts → **un** dossier `subject:property:<id>`, `counts.duplicates = 4`, 4 entrées dans `duplicates` (chacune avec l'original : titre, photos, prix, agence) ; `meta.counts.property` compte 1 pour lui. Ablation : revenir à une ligne par source → rouge.
- [ ] AC2 — `hide` sur l'un des soupçons → les 4 soupçons **et** les signalements ouverts du bien sont fermés (`resolved_at` posé, même `resolved_by_id`), `closed` les liste ; le dossier quitte la file. Ablation : retirer la fermeture des soupçons de `hide` → rouge.
- [ ] AC3 — `reject` sur un soupçon (« pas un doublon ») ne ferme que lui ; les 3 autres restent ouverts.
- [ ] AC4 — Avis 83 (titre « Moyen », note 3, texte connu) : le dossier rend `review.rating = 3`, `review.title = "Moyen"`, `review.content` = le texte, la cible avec son libellé, l'auteur **sans clé `email`** ; un avis signalé par une agence rend ce signalant dans `review.reports`, et aucun `reporter` n'est l'auteur. Test de non-fuite : aucune valeur de la réponse sérialisée ne contient un `@` d'e-mail d'utilisateur du jeu.
- [ ] AC5 — Aucune chaîne « Bien en attente de validation » ni « Avis en attente de validation » dans la réponse ni dans `UnifiedModerationService` (test sur la réponse ; recherche dans le source) ; `reason_code` vaut `pending_review`, le code du signalement ou le signal.
- [ ] AC6 — Tri par défaut : sur un jeu de trois dossiers (9 j, 2 j, 20 j), l'ordre est 20 j, 9 j, 2 j ; `sort=flagged` met un dossier signalé de 1 j avant un bien à valider de 20 j.
- [ ] AC7 — `meta.overdue` compte les dossiers de **toute** la file filtrée de plus de 7 jours : 25 dossiers anciens sur 2 pages de 20 → `overdue = 25`.
- [ ] AC8 — Prise de dossier par A ; B (`super_admin`) décide une de ses sources → 409 `moderation.claimed_by_other`. Ablation : ne vérifier que la clé de source → rouge.
- [ ] AC9 — `support` : index 200 avec dossiers ; `claim`, `decide`, `decide-batch` 403 (sur clé de source **et** de dossier). Ablation : déclarer `platform.moderation.view` sur `decide` → rouge.
- [ ] AC10 — `admin.moderation.index` rend exactement la forme d'aujourd'hui (test d'instantané de clés) ; `filter[source]=duplicate` ne rend que des dossiers portant un soupçon ; `sort=suspicious` met un avis suspect de 1 j avant un avis de 20 j.
- [ ] AC11 — Non-régression : la suite existante de la file (`ModerationQueue*Test`, `UnifiedModeration*Test` — re-mesurer les noms) passe, adaptée à la forme dossier sans retirer un cas.

## Tests attendus

`ModerationDossierTest` (regroupement, objet jugé, codes, tri, retard), `ModerationDecisionClosesSiblingsTest` (AC2-AC3), `ModerationDossierClaimTest` (AC8), `ModerationSupportReadOnlyTest` (AC9), `ModerationDossierNoLeakTest` (AC4).

## Hors périmètre

- L'écran (TCK-3052) et l'onglet Conversations (TCK-3051, TCK-3059).
- Prévenir le signalant que son signalement a été examiné (ambition de l'audit).
- Le dossier « import d'une agence : 40 doublons » à décision commune (ambition de l'audit).
- Une page d'aperçu de console pour un bien non public.

## Notes d'implémentation

_(à remplir par implementing-specs)_
