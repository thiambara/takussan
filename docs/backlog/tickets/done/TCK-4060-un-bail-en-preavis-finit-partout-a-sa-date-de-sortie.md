---
id: TCK-4060
title: "Un bail en préavis finit partout à sa date de sortie"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-360--dates-brutes-face-à-léchéance-qui-sapplique"
tags: [api, front, baux, pistes]
---

## Objectif utilisateur

Le même bail en préavis, ou résilié, donne la même date de fin sur tous les écrans.

## Contexte

Réf : **P360.01**, **P360.02**, **P360.03**, **P360.04** du fichier de pistes. Le bandeau de la fiche disait la sortie ; la fiche du bien, « Mon logement », l'agenda, les listes, la fiche du client et le fil disaient le terme du contrat.

## Décision du porteur (déléguée)

> Un bail résilié se lit au jour de sa résiliation, comme le fait déjà le calcul de la vacance.
>
> L'API sert la fin effective sous `end_date` dans ces résumés, comme elle le fait déjà pour les baux en cours d'un bien.

## Contraintes strictes (métier)

- Une seule règle côté API, `BauxEnCours::finEffective`, et une seule côté écran, `finDuBail`.

## Delta à produire

- [x] `PropertyOccupancy`, `TenantRentSummary` et `CalendarEventCollector` lisent la fin effective.
- [x] `SujetsDuFil` sert `early_termination_effective_date` ; les listes et la fiche du client demandent aussi `terminated_at`.
- [x] `takussan-web/src/lib/fin-du-bail.ts` : listes de baux, dossier et carte du fil, fiche du client.

## Critères d'acceptation

- [x] AC1 — Bail en préavis → la date de sortie dans l'occupation du bien et « Mon logement ».
- [x] AC2 — Agenda : l'événement de fin est au jour de la sortie, même si le terme est hors de la fenêtre.
- [x] AC3 — Listes, fil et fiche du client → sortie en préavis, jour de la résiliation, sinon le terme.

## Hors périmètre

- La durée du contrat sur la fiche du bail et les exports : le terme écrit.
