---
id: TCK-3382
title: "Un catalogue d'équipements illisible se dit, et n'efface plus les équipements choisis"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-286--pages-serveur-qui-avalent-une-lecture-en-échec"
tags: [front, resilience, pistes]
---

## Objectif utilisateur

L'agent qui reprend un brouillon pendant une panne du catalogue garde les équipements qu'il avait choisis, et sait qu'ils ne peuvent pas s'afficher.

## Contexte

Réf : **P286.02** du fichier de pistes. La page de création remplaçait l'échec par un catalogue vide. Le champ n'affichait alors aucun équipement choisi, et réécrivait `tag_ids` depuis ce qu'il affichait : retirer un nom proposé les effaçait tous.

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- Catalogue LU : un équipement refusé depuis tombe toujours à l'écriture, l'API le rejetterait.
- Un brouillon se reprend sans perdre la saisie (TCK-250).

## Delta à produire

- [x] Les deux pages (création, modification) passent `null` quand le catalogue n'a pas pu être lu.
- [x] `ChampEquipements` garde à chaque écriture les identifiants qu'il ne sait pas nommer, dans ce seul cas.
- [x] Il dit l'échec (`EchecDuRendu`, TCK-3380) sous la liste ; la relecture garde la saisie.

## Critères d'acceptation

- [x] AC1 — Catalogue illisible, `tag_ids: [1, 2]`, retirer « Hammam » : `tag_ids` inchangé.
- [x] AC2 — Un équipement nommé se retire seul.
- [x] AC3 — L'échec est dit ; « Réessayer » relit la page, et le catalogue relu rend les étiquettes.
- [x] AC4 — Catalogue lu : aucun message, et un identifiant inconnu tombe à l'écriture.

## Hors périmètre

- Un nom tapé pendant la panne part en proposition : l'API le rattache s'il égale un nom français (`TagProposals`).
- Le choix du bailleur absent sur la même page : P286.08, réservée au porteur.

## Notes d'implémentation

- Ablation 1, le champ et la page de création remis à leur version d'avant : quatre cas rouges. Ablation 2, le message seul sans la conservation : les deux cas d'écriture rougissent.
- L'écran de modification reçoit `null` aussi, sans test propre : il monte le même champ, dont le cas « déjà rattaché » (`attaches`) est couvert.
