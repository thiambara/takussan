---
id: TCK-3869
title: "Une visite sans durée dit partout les trente minutes qu'elle réserve"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-333--ce-que-lécran-ou-le-document-dit-dune-colonne-vide-face-à-ce-que-le-service-applique"
tags: [api, front, visits, agenda, pistes]
---

## Objectif utilisateur

L'agent lit dans son agenda, sa journée et la liste des visites la durée que la visite réserve vraiment.

## Contexte

Réf : **P333.05** du fichier de pistes. Le service réserve 30 minutes à une visite sans durée ; l'agenda la servait finie à l'heure où elle commence, et trois écrans se taisaient.

## Contrat de données

- `GET /api/calendar` : `end` et `duration_minutes` d'une visite portent la durée appliquée, jamais vides. `GET /api/property-visits` garde la valeur de la colonne.

## Contraintes strictes (métier)

- Rien ne s'écrit en base : la colonne reste vide.
- Une seule valeur par défaut à l'API, `VisitSchedulingService::DEFAULT_DURATION_MINUTES` ; une seule au front, `lib/visites/duree.ts`.

## Delta à produire

- [x] `CalendarEventCollector` sert la fin et la durée appliquées.
- [x] `dureeAppliquee()`, lue par l'agenda, la journée, les listes et la fiche des visites.

## Critères d'acceptation

- [x] AC1 — Visite à 10:00 sans durée : l'agenda rend 10:00 → 10:30 et 30 minutes ; une visite de 45 minutes ne change pas.
- [x] AC2 — La fiche d'un événement, « Ma journée » et la liste des visites disent « 30 min ».

## Hors périmètre

- `docs/models-spec.md` écrit « 60 min par défaut » pour `duration_minutes` : le code dit 30. Reste à corriger par `/sync-specs`, ce fichier étant fermé à l'implémenteur.
- Le repli de 30 minutes d'`IcsCalendarRenderer` reste : il vaut pour tout événement sans fin, plus pour une visite.

## Notes d'implémentation

- Les créneaux libres reçoivent encore la durée brute, vide comprise : l'API y applique la même valeur.
- Les seeders posent toujours une durée, le défaut ne se voit pas en local.
- Rouges avant correctif : 1 à l'API, 3 au front.
