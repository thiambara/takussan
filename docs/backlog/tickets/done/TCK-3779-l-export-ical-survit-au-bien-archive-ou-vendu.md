---
id: TCK-3779
title: "L'export iCal d'un bien archivé ou vendu garde les nuits déjà prises"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-327--bien-vendu-archivé-ou-indisponible-avec-des-engagements-ouverts"
tags: [api, properties, bookings, pistes]
---

## Objectif utilisateur

Une nuit prise ici reste prise chez l'autre plateforme, même quand le bien quitte le site.

## Contexte

Réf : **P327.08** du fichier de pistes. ADR-0041 § 5 fermait l'export au même instant que le statut ; son amendement du 2026-12-25 écrit la règle neuve. Critère accordé : V6.

## Décision du porteur

> l'export d'un bien à la nuit ou à la semaine, archivé ou vendu, reste à 200 tant qu'il lui reste un séjour confirmé non terminé ou un bail en cours, et rend 404 ensuite ; il n'y sert que ces plages ; import, synchronisation et ajout de flux restent fermés ; un lien coupé reste coupé ; tests : séjour confirmé à venir, bien archivé puis vendu → 200 avec cette seule plage ; séjour terminé → 404 ; import → fermé ; spec : ADR-0041 § 5, amendé par la session

## Hypothèses (mode sans humain)

- Un séjour est « non terminé » jusqu'au jour de son départ compris ; un bail, jusqu'à sa fin effective comprise, même si la tâche nocturne ne l'a pas encore dit échu.
- Un séjour passé, que l'export d'un bien ouvert sert encore trois mois, n'est pas servi pour un bien fermé.

## Delta attendu

- [x] API : `IcalExportController` juge le bien fermé et ne sert alors que les plages qui l'occupent encore ; `Property::isLetByTheNight()` porte la part de `hasHostCalendar()` qui ne dépend pas du statut.

## Critères d'acceptation

- [x] Séjour confirmé à venir, bien archivé ou vendu → 200 avec cette seule plage.
- [x] Séjour terminé ou annulé → 404.
- [x] Ajout d'un flux → 422 `calendar_feed.property_closed`.
- [x] Lien coupé → 404.

## Hors périmètre

- L'import, la synchronisation et l'ajout d'un flux gardent `hasHostCalendar()`.

## Notes d'implémentation

- La fin d'un bail est servie exclusive (`+1 jour`), celle d'un séjour est le jour du départ : les deux bornes diffèrent donc d'un jour.
