---
id: TCK-3741
title: "Un état des lieux contesté prévient l'autre partie et l'agence"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#19-état-des-lieux--inventaires"
  adr:
    - "docs/adr/0098-le-locataire-signe-l-etat-des-lieux-sur-place-par-code-sms.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-321--gestes-que-seul-un-événement-du-fil-annonce"
tags: [back, front, inventory, notifications, pistes]
---

## Objectif utilisateur

Une personne qui conteste un état des lieux sait que l'autre partie et l'agence l'apprennent.

## Contexte

Réf : **P321.01** du fichier de pistes. `InventoryService::dispute` changeait le statut sans prévenir personne, alors que le bouton dit « Envoyer le litige ».

## Décision du porteur

> à la contestation, un avis par cloche et e-mail, sans SMS, à l'autre partie et à l'auteur de l'état des lieux (`conducted_by`), à défaut aux administrateurs actifs de l'agence ; un seul avis par personne, jamais à qui conteste ; il dit que l'état des lieux est contesté et mène à sa fiche, sans le motif ; l'événement du fil est celui de P321.02 ; tests : contesté avant et après signature, par le locataire et par le bailleur ; textes en fr et en, le wolof portant le texte français

## Contrat de données

- Code d'avis neuf `inventory.disputed` (référence du bail, titre du bien ; cible : la fiche de l'état des lieux).
- Aucune route ni colonne neuve.

## Contraintes strictes (métier)

- Jamais qui conteste ; jamais le motif ; un seul avis par personne.
- L'agence : la règle de TCK-3533 (l'auteur de l'état des lieux, à défaut ses administrateurs actifs).
- Cloche et e-mail, sans SMS ; l'avis n'a pas d'interrupteur, comme les autres avis de signature.

## Delta à produire

- [x] `DestinatairesDeLEtatDesLieux` : les parties, l'agence et l'envoi, repris de `SendSignedInventoryPdf`, qui l'emploie désormais.
- [x] `AdminsDeLAgence::membreSinonDestinataires()`.
- [x] `InventoryService::dispute()` reçoit l'auteur du geste et envoie l'avis une fois la contestation écrite.
- [x] Textes `fr`, `en` ; `wo` porte le texte français.
- [x] Tests : `InventoryNoticesTest`.

## Critères d'acceptation

- [x] AC1 — contesté par le locataire avant signature : le bailleur et l'auteur ont chacun un avis, qui mène à la fiche et ne porte pas le motif.
- [x] AC2 — contesté par le bailleur après les deux signatures : le locataire et l'auteur.
- [x] AC3 — auteur parti de l'agence : ses administrateurs actifs à sa place.
- [x] AC4 — bailleur auteur de l'état des lieux : un seul avis, aucun s'il conteste lui-même.

## Hors périmètre

- L'événement du fil : TCK-3743.

## Notes d'implémentation

- Ablation : sans le retrait de l'auteur du geste, les 5 tests rougissent.
