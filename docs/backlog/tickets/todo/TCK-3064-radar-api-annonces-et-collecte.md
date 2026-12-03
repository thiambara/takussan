---
id: TCK-3064
title: "Radar, API des annonces et de la collecte : recherche, filtres Cible et passage, annonceur sur la ligne, file des sources disparues, entonnoir par cible, synthèse de la collecte sur 7 jours, cibles actives par site"
status: todo
phase: P1
family: back
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
depends_on: []
blocks: [TCK-3065, TCK-3066, TCK-3067, TCK-3068]
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
  models:
    - "docs/models-spec.md#109-radarlisting-"
    - "docs/models-spec.md#112-radarcrawlsource-"
    - "docs/models-spec.md#113-radarcrawlrun-"
    - "docs/models-spec.md#118-radartarget-"
tags: [back, api, console, super-admin, radar, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Retrouver une annonce sans parcourir les pages (« le duplex d'Ouakam », un numéro), voir l'annonceur sur la ligne, traiter les biens dont la source a disparu comme une file, et savoir **si la collecte rapporte** et ce que chaque cible fait entrer ([audit 12](../../../qa/audit-ux-2026-11/12-console-radar.md), chantiers **C**, **D**, **E**, **F** ; décision **6a**).

## Contrat de données

**Re-mesurer chaque affirmation de ce paragraphe avant d'implémenter** (relevé du 2026-12-03, par lecture).

Aujourd'hui `RadarListing` filtre par `stage`, `source_site`, `radar_advertiser_id` / `advertiser_id`, trie par `created_at`, `stage`, et n'inclut que l'annonceur. Aucune recherche, aucun filtre par cible ni par passage (`discovered_by_run_id` existe, `RadarListing::discoveredBy()`, `targets()`). Les sources disparues ne se lisent que dans `GET observatory` (section `gone_sources`, limitée à `GONE_SOURCES_LIMIT`, sans pagination). Les cibles rendent `matches_count` et `last_matched_at`, pas l'entonnoir. Les sources de collecte rendent leur réglage, pas leur rendement ; les passages (`crawl/runs`) leurs comptes un par un, sans total.

**API (prescriptif)**, tout sous `platform.radar.operate` (lecture) — aucune route d'écriture neuve :

1. **Annonces** (`GET /api/admin/radar/listings`) :
   - `filter[search]` : titre extrait, quartier lu (repli de casse : `CaseInsensitive`, piège n° 9), ou numéro écrit comme on veut (`RadarPhone::canonical()`, égalité sur le numéro de l'annonceur ou un numéro retenu) ;
   - `filter[target_id]` (annonces liées à la cible), `filter[discovered_by_run_id]` (annonces neuves d'un passage) ;
   - `sort=created_at` (la plus ancienne d'abord) confirmé permis ; c'est l'ordre de « suivante » (`useGestesFiche.ts:125`) ;
   - `include=advertiser` rend `advertiser: { id, display_name, listings_count }` (compte aliasé, piège n° 7) sous un sparse fieldset.
2. **Sources disparues** (décision 6a) : `filter[source_gone]=1` sur la même liste — annonces dont `source_gone_at` est posé et qui représentent un bien **encore public** (même jointure que `RadarObservatory::goneSources()`, extraite en une portée partagée, pas copiée), triées par `source_gone_at` décroissant, paginées, avec `property: { id, title, reference_number, slug, is_public }` (les champs que lit déjà « Voir la fiche publique » de `RadarMatchesPanel` : `/properties/{slug}`) ; le tableau de bord rend `source_gone_online` (même portée).
   **Tranché à la rédaction** : pas d'acquittement (« vérifié ») dans ce ticket — un bien sort de la file quand il n'est plus public ; si le porteur veut garder la trace d'une vérification, c'est un ticket à part.
3. **Cibles** (`GET targets`, `GET targets/{id}`) : `funnel: { found, reviewed, contacted, published }` par cible, une requête groupée (pas de N+1) — *relue* = étape `reviewed` ou au-delà dans le parcours (`contacted`, `consented`, `published`), *contactée* = `contacted` ou au-delà, *publiée* = `published` ; définition écrite une fois, au modèle ou dans un service.
4. **Collecte** :
   - `GET crawl/summary?days=7` (1 à 30) : `{ runs, runs_failed, pages, cards, new, known, out_of_scope, published_from_new }` sur la période, **et** par site ;
   - dans `GET crawl/sources`, par site : `last_run: { id, started_at, status, stop_reason } | null`, `new_last_7_days`, `active_targets_reading` (cibles actives dont le critère `sites` est vide ou contient ce site — la règle même qu'applique le passage à une source ciblée, réemployée, pas réécrite).
5. **Observatoire, chiffres-clés du Marché** (TCK-3068) : `GET observatory` section `summary` rend en plus `median_days_online` (durée médiane en ligne de toutes les annonces disparues de la période, mêmes filtres que `time_on_market`) — une médiane d'ensemble ne se déduit pas des médianes par groupe ; « où il manque le plus » et « médiane au m² » se lisent en tête de `supply_gap` et de `price_per_m2` (le groupe le plus fourni), sans champ neuf.
6. **Coût de l'IA** : rien de neuf (`dashboard.ai` rend déjà `usd_to_xof`) ; le front convertit.

## Direction UX / Artistique

Sans objet (API). Écrans lecteurs : `?p=console-f12-annonces&a=a` (TCK-3065), `?p=console-f12-fiche-annonce&a=a` (TCK-3066, recherche du doublon), `?p=console-f12-collecte&a=a` (TCK-3067), `?p=console-f12-observatoire&a=a` (TCK-3068).

## Contraintes strictes (métier)

- **Non-fuite** : la recherche par numéro ne rend que des annonces déjà lisibles à `operate` ; une annonce purgée n'a plus de numéro et ne se retrouve pas par lui. Aucune donnée de l'observatoire ne gagne de champ nominatif (ADR-0083).
- **Pas de régression** : les filtres et tris existants rendent les mêmes lignes ; `gone_sources` reste dans `GET observatory` (la synthèse du Marché en lit le compte).
- Un nom de tri ou d'inclusion venu de l'URL passe par la liste blanche avant tout appel (mémoire « nom venu de l'URL jamais appelé »).

## Delta à produire

- [x] Filtres `search`, `target_id`, `discovered_by_run_id`, `source_gone` ; `advertiser.listings_count`.
- [x] Portée « source disparue d'un bien public » partagée avec l'observatoire ; `source_gone_online` au tableau de bord.
- [x] `funnel` des cibles.
- [x] `summary.median_days_online` de l'observatoire.
- [x] `crawl/summary` ; `last_run`, `new_last_7_days`, `active_targets_reading` des sources.
- [x] Tests : `RadarListingSearchTest`, `RadarListingSourceGoneTest`, `RadarTargetFunnelTest`, `RadarCrawlSummaryTest` ; `docs/models-spec.md` par `/sync-specs` après fusion.

## Critères d'acceptation

- [x] AC1 — `filter[search]=ouakam` trouve l'annonce dont le quartier lu est « Ouakam » ; `filter[search]=77 598 94 75` trouve celles de l'annonceur `+221775989475` ; `filter[search]=ÉLÉGANT` trouve « élégant » (repli non ASCII).
- [x] AC2 — `filter[source_gone]=1` rend le bien public dont la source a disparu, **pas** celui qui n'est plus public ; le total égale `source_gone_online` ; ablation : retirer la condition « public » → rouge.
- [x] AC3 — Une cible à 5 annonces (1 `extracted`, 2 `reviewed`, 1 `contacted`, 1 `published`) rend `{found: 5, reviewed: 4, contacted: 2, published: 1}`.
- [x] AC4 — Sur un jeu de 3 passages (dont un échoué, un hors période), `crawl/summary?days=7` rend les sommes des deux passages de la période ; `filter[discovered_by_run_id]` rend exactement les annonces neuves d'un passage (`new` de ce passage).
- [x] AC5 — Un site en portée ciblée sans cible active qui le lit rend `active_targets_reading: 0` ; une cible active sans critère `sites` compte pour tous les sites.
- [x] AC5b — Trois annonces disparues après 10, 20 et 40 jours en ligne : `summary.median_days_online` = 20.
- [x] AC6 — `viewer` : 403 sur chaque route ; aucune route neuve hors du groupe `platform.radar.operate`.
- [x] AC7 — Requêtes en nombre constant pour 25 annonces avec `include=advertiser` et pour 20 cibles avec `funnel`.

## Hors périmètre

- Un acquittement des sources disparues.
- Le refus côté API d'un passage lancé sur un site éteint (voir TCK-3067, tranché : le front ne l'offre plus).
- Les écrans.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- Annonces : `filter[search]` (titre et quartier lus, `CaseInsensitive::sqlCheminJson()` neuf ; numéro par `RadarPhone::canonical()` sur l'annonceur ou `extracted.phones`, jamais sur une annonce purgée), `filter[target_id]`, `filter[discovered_by_run_id]`, `filter[source_gone]=1` (tri défaut `-source_gone_at`, clé `source_gone_at`, `property: {id, title, reference_number, slug, is_public}`) ; `include=advertiser` rend `listings_count` (volume du classement, une requête groupée — `RadarListingResource::preparePage()`, aussi pour `targets/{id}/listings`).
- Portée partagée `RadarGoneSources` (jointure de l'observatoire, extraite) ; `scopeSourceGoneOnline` ; `source_gone_online` au tableau de bord ; `gone_sources` inchangé (garde le bien non public, drapeau baissé).
- Cibles : `funnel` par `RadarTargetFunnel` (une requête), étapes sur `RadarListingStage::reachedOrBeyond()`.
- Collecte : `GET crawl/summary?days=` (`RadarCrawlSummaryRequest`, 1-30, 422 sinon ; période jugée sur `created_at` du passage) ; `RadarCrawlYield` sert aussi `new_last_7_days`, `last_run` (`distinct on`) ; `active_targets_reading` = `RadarTargetMatcher::activeFor()->count()`.
- Observatoire : `summary.median_days_online` (même expression que `time_on_market`).
- **Écart** : `funnel` et le rendement des sources sont **opt-in** — `include=funnel` (liste et fiche des cibles), `include=yield` (`crawl/sources`) — pour tenir les sparse fieldsets (`RadarTargetApiTest` l'exige) ; inclusions déclarées par `InclusionLueParLeControleur`. Le front (TCK-3065, 3067) doit les demander.
- Preuves : 4 classes neuves (13 tests) + `RadarObservatoryTest` (AC5b) ; 172 tests verts avec les classes voisines et les gardes (`DateInventoryByValueTest` : 2 entrées, `PlatformRoutesDefaultDenyTest` : 1 route). Ablations (md5 vérifié) : condition « public » retirée → 2 rouges ; garde « purgée » du numéro retirée → 1 rouge.

