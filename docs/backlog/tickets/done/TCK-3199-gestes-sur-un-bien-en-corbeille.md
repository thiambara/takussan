---
id: TCK-3199
title: "Les gestes de visite et d'état des lieux lisent le bien corbeille comprise"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: [TCK-3201]
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
  adr:
    - "docs/adr/0138-qui-peut-lire-s-ecrit-une-fois-pour-la-liste-et-la-fiche.md"
    - "docs/adr/0139-une-fiche-lit-ses-gestes-sur-l-api-policy-et-etat-compris.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-257--qui-peut-lire-et-gestes-de-la-fiche"
tags: [api, visites, etat-des-lieux, autorisation, isolation, pistes]
---

## Objectif utilisateur

L'agence termine les visites et les états des lieux d'un bien qu'elle a supprimé ; l'agent qui l'a quittée n'y écrit plus.

## Contexte

Réf : **P257.01** du fichier de pistes.

La lecture retrouvait le bien en corbeille, l'écriture le lisait par `->property`, nul sous `SoftDeletes`.

## Décision du porteur

> les gestes de visite et d'état des lieux lisent le bien corbeille comprise, par la même règle que si le bien était en place : l'agent parti est refusé, le personnel et le bailleur gardent leurs droits ; un bien réellement absent vaut refus ; test : chaque geste × bien en corbeille × agent parti, agent en place, administrateur, bailleur (ADR-0138, amendement du 2026-12-23)

## Contraintes strictes (métier)

- Bien en place, aucun verdict ne change.
- La liste (`can_confirm`, `abilities`) rend le verdict de la fiche.

## Delta à produire

- [x] `VisitesLisibles::bien()` et `InventairesLisibles::bien()` lus par les policies, les gestes et les requêtes de visite.
- [x] Aptitudes servies en liste jugées sur l'existence du bien, corbeille comprise.
- [x] Avis au visiteur : titre du bien et intégration SMS de son agence.
- [x] `GestesSurUnBienEnCorbeilleTest`.

## Critères d'acceptation

- [x] AC1 — Chaque geste rend, bien en corbeille, le statut qu'il rend bien en place, pour les quatre acteurs.
- [x] AC2 — Un refus n'écrit rien.
- [x] AC3 — Un bien réellement absent refuse, même à l'agent de la visite ou au conducteur.

## Hors périmètre

- Servir la fiche client et le compte rendu d'une visite dont le bien est en corbeille : `VisitesChampsDemandesTest` fige leur
  fermeture, et l'amendement n'ouvre que les gestes.

## Notes d'implémentation

- Sur un bien en corbeille, le personnel écrit le compte rendu, mais la fiche ne le lui sert pas (hors périmètre ci-dessus).
- Sans le bien relu dans `VisitNotifier::toVisitor`, le geste rouvert au personnel aurait prévenu le visiteur de « #12 » au
  lieu du titre, hors de l'intégration SMS et des bornes de l'agence.
- Ablations, une par une : `->property` dans `InventoryPolicy` (1 rouge), dans `PropertyVisitPolicy` (4), dans
  `VisitNotifier` (1), `property_live` dans la ressource (1).
