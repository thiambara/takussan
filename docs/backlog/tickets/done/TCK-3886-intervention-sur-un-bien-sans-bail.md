---
id: TCK-3886
title: "« Nouvelle intervention » s'ouvre sur le bien nommé, même sans bail en cours"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#21-maintenancerequest-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-332--deux-écrans-qui-créent-le-même-objet-dont-lun-envoie-un-corps-plus-court"
tags: [front, maintenance, pistes]
---

## Objectif utilisateur

L'agent ou le bailleur signale un problème sur un bien vacant depuis la fiche de ce bien.

## Contexte

Réf : **P332.02** du fichier de pistes. La fiche du bien mène à `/app/maintenance/new?property=…`, mais l'écran ne connaissait que les biens des baux en cours : sans bail, il disait « contactez votre agence » à l'agence elle-même, alors que l'API accepte la demande.

## Décision du porteur (déléguée)

> quand `/app/maintenance/new` reçoit `?property=` d'un bien que la personne gère (celui que `GET /api/properties/{id}` lui rend), ouvrir le formulaire sur ce bien, avec son bail en cours s'il en a un et sans bail sinon, même si elle n'a aucun bail en cours ; un bien illisible garde l'écran d'aujourd'hui, et la liste des biens loués ne change pas ; reste : choisir parmi tous les biens gérés quand l'adresse n'en nomme aucun, avec la recherche et les états vides à écrire, dont « contactez votre agence » montré à l'agence

## Delta à produire

- [x] Lanceur : un `?property=` hors des biens loués se lit par `GET /api/properties/{id}` ; lisible, il entre au choix et ouvre le formulaire sans bail.
- [x] Une panne de cette lecture se dit et se réessaie.
- [x] Tests du lanceur, passés au harnais `rendre` / `doublerLApi`.

## Critères d'acceptation

- [x] AC1 — Bien vacant, aucun bail en cours : le formulaire s'ouvre sur lui, sans bail.
- [x] AC2 — Bien vacant, d'autres biens loués : il est choisi, et les autres restent au choix.
- [x] AC3 — Bien loué : son bail est joint, comme avant.
- [x] AC4 — Bien illisible (403, 404) : l'écran d'avant.

## Reste à faire

choisir parmi tous les biens gérés quand l'adresse n'en nomme aucun, avec la recherche et les états vides à écrire, dont « contactez votre agence » montré à l'agence

## Hors périmètre

- `?lease=` reste documenté et non lu.
- Le signalement du locataire (`SignalementDuLocataire`) ne change pas.

## Notes d'implémentation

- Le bien vacant paraît en tête du sélecteur : sans lui, le champ serait vide et la personne ne pourrait pas y revenir après un autre choix. La liste des biens loués, elle, est la même.
- Une panne n'est pas « illisible » : l'écran d'avant aurait dit « aucun bail » sans le savoir.
