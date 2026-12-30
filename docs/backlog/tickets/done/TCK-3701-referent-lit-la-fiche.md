---
id: TCK-3701
title: "Le référent d'un client lit sa fiche ; l'assigné d'une tâche qui ne la lit pas est signalé"
status: done
phase: P2
family: full
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-309--champs-décriture-qui-nomment-un-objet-que-lauteur-ne-lit-pas"
tags: [back, front, crm, authorization, pistes]
---

## Objectif utilisateur

L'agent désigné référent d'un client ouvre sa fiche, même sans `crm.view_all`. Qui confie une tâche voit, au moment de choisir, la personne qui n'ouvrira pas la fiche.

## Contexte

Réf : **P309.05** du fichier de pistes.

## Décision du porteur

> le référent en titre d'un client, tant qu'il est du personnel actif de l'agence, lit la fiche de ce client ; une tâche confiée n'ouvre pas la fiche : l'écran signale, au moment de choisir, la personne qui ne la lit pas ; tests : référent actif → fiche lue ; référent suspendu ou remplacé → refus ; assigné seul → refus, et mention à l'écran ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0031, amendée par la session

## Contrat de données

`GET /api/customers` et `GET /api/customers/{id}` : le référent en titre s'ajoute à ceux qui lisent.

`GET /api/agencies/{agency}/members?reads_customer=<id>` : chaque membre rend `reads_customer` (booléen). La clé est absente si la fiche est inconnue, d'une autre agence ou fermée à l'appelant.

## Contraintes strictes (métier)

- ADR-0031, amendement du 2026-12-25, point 2.
- Référent en titre : relation `agent_client`, principale et active, celle que lisent déjà `filter[referent]` et la passation.
- Il est du personnel de l'agence de la fiche, celle de son profil actif, et n'est pas le client de la fiche (TCK-2757).
- Une tâche confiée n'ouvre rien.

## Delta à produire

- [x] `ClientsLisibles` : troisième branche, en SQL et en PHP ; `lecteursParmi()` juge des tiers.
- [x] `CustomerResource` : le référent entre dans la clé des verdicts gardés pour la page, et se lit en une requête par page.
- [x] Membres de l'agence : `reads_customer`.
- [x] « Nouvelle tâche » et fiche d'une tâche : la personne est signalée dans la liste, puis sous le choix. Textes en `fr` et `en`, texte français en `wo`.
- [x] Tests : `PrimaryContactScopeTest`, `ListeEtFicheParityTest`, `PageDesTaches`.

## Critères d'acceptation

- [x] AC1 — Référent actif : fiche 200 et présente en liste ; remplacé : 403 et absente.
- [x] AC2 — Référent suspendu, ou profil retiré : 403.
- [x] AC3 — Assigné seul : 403, et signalé à l'écran, à la création comme sur la fiche de la tâche.
- [x] AC4 — Une page qui mêle ses clients et ceux d'un collègue : les champs réservés ne sortent que pour les siens.
- [x] AC5 — La liste coûte autant de requêtes pour une fiche que pour cinq.

## Hors périmètre

- Le libellé et le numéro du client restent masqués sur la tâche d'un assigné qui ne lit pas la fiche.

## Notes d'implémentation

- `CustomerPolicy::update` reprend `view` : le référent modifie donc la fiche, comme quiconque la lit. Les pièces du client suivent aussi (TCK-3693).
- Les verdicts de lecture étaient gardés par agence et par auteur : sans le référent dans la clé, un verdict passait d'une fiche à la suivante.
- Ablation : branche 3 retirée en PHP → 3 rouges, en SQL → 2 ; référent hors de la clé → 1 rouge ; référents lus fiche par fiche → 1 rouge ; signalement retiré de l'écran → 2 rouges.
