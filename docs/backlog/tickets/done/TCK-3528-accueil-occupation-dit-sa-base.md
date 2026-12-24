---
id: TCK-3528
title: "À l'accueil de l'agence, le taux d'occupation dit sa base"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2622, TCK-2626]
blocks: []
spec_refs:
  features:
    - "docs/features.md#25-reporting--tableaux-de-bord"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-300--un-bien-loué-par-un-bail-en-vigueur-reste--disponible--et-en-ligne"
tags: [back, front, dashboard, pistes]
---

## Objectif utilisateur

L'administrateur d'agence lit à l'accueil un taux d'occupation et une base qui se correspondent.

## Contexte

Réf : **P300.05** du fichier de pistes. « 100 % » s'affichait au-dessus de « aucun bien loué » : le taux vient des baux en cours, la ligne du statut « Loué ». Critère accordé : V7 (texte de la ligne).

## Décision du porteur (déléguée)

> à l'accueil de l'administrateur d'agence, la ligne sous le taux d'occupation dit la base du taux, avec la phrase du rapport : « 1 bien loué sur 1 en location » (`en` : « 1 property let out of 1 for rent » ; `wo` : le texte français), au lieu du nombre de biens au statut « Loué » ; `/dashboard/me` rend pour cela, en plus, le nombre de biens occupés et le nombre de biens éligibles déjà calculés par `DashboardAgencyService` ; aucune clé existante ne change de nom ni de sens, et les deux neuves n'entrent ni dans les indicateurs réglables ni dans les alertes de seuil ; les indicateurs choisis par l'agence, dont « Biens loués », ne changent pas ; tests : un bien « Disponible » sous bail actif → 100 % et « 1 bien loué sur 1 en location », jamais « aucun bien loué » ; `properties_rented` inchangé ; reste : les « loués » et « libres » du bailleur, à l'accueil et au rapport, à lire dans l'occupation (`occupied` et `vacant` de `portfolio-summary`) une fois dit si la vente et la courte durée comptent comme libres

## Hypothèses (mode sans humain)

- Les deux clés neuves s'appellent `occupancy_occupied_count` et `occupancy_eligible_count`. Comme le taux, elles sont rendues sans `reports.view_agency`.
- Sans elles (API plus ancienne), le taux s'affiche sans ligne, comme au rapport.
- Au téléphone, la puce « 100 % d'occupation » n'a jamais porté de ligne : elle ne change pas.

## Delta à produire

- [x] `GET /api/dashboard/me`, vue `agency_admin` : les deux comptes, ajoutés par `AgencyMeMetrics` et non par `KpiResolver::flatten()`.
- [x] Accueil : la ligne sous le taux reprend la phrase du rapport, dans les trois langues ; l'ancien texte est retiré.

## Critères d'acceptation

- [x] Un bien « Disponible » sous bail actif : 100 % et « 1 bien loué sur 1 en location », jamais « aucun bien loué ».
- [x] `properties_rented` et `properties_available` gardent leur sens.
- [x] Les deux clés ne sont ni un indicateur réglable, ni une mesure d'alerte de seuil.
- [x] L'indicateur « Biens loués » choisi par l'agence ne change pas.

## Reste à faire

Les « loués » et « libres » du bailleur, à l'accueil et au rapport, à lire dans l'occupation (`occupied` et `vacant` de `portfolio-summary`) une fois dit si la vente et la courte durée comptent comme libres.

## Hors périmètre

- La base du taux sur la puce du téléphone.

## Notes d'implémentation

- Ablations, toutes rouges : une clé retirée de l'API (1 cas) ; les clés passées par `flatten()` (1 cas) ; l'accueil relisant `properties_rented` (3 cas).
- En wolof, le même texte rend « 1 biens loués » : la langue n'a pas de catégorie `one` (CLDR). Le rapport et l'ancienne ligne ont le même défaut ; le wolof est en pause.
