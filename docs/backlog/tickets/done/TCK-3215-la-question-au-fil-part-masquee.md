---
id: TCK-3215
title: "La question tapée dans « Demander au fil » part masquée, comme les messages"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  adr:
    - "docs/adr/0131-le-copilote-du-fil-propose-au-personnel-et-n-envoie-rien.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-261--copilote-du-fil-et-services-dia"
tags: [back, messagerie, copilote, ia, donnees-personnelles, pistes, adr-0131]
---

## Objectif utilisateur

Un agent questionne le fil sans que le numéro ou l'adresse qu'il tape arrivent chez le fournisseur d'IA.

## Contexte

Réf : **P261.02** du fichier de pistes. La question entrait dans son bloc sans le masquage appliqué au fil.

## Décision du porteur

> la question de « Demander au fil » passe par le même masquage que les messages du fil avant l'envoi (ADR-0131 § 2) ; la personne garde sa question entière à l'écran ; test : une question avec numéro et adresse → ni l'un ni l'autre dans l'entrée du modèle

## Contraintes strictes (métier)

- Un seul masquage pour le fil et la question.
- La proposition gardée porte la question telle qu'elle a été tapée.

## Delta à produire

- [x] `LectureDuFilPourIa::masquer()` devient publique ; `DemanderAuCopilote` l'applique à la question.
- [x] Test : `CopiloteBrouillonQuestionTest`.

## Critères d'acceptation

- [x] AC1 — Question avec numéro et adresse : l'entrée du modèle porte `[TELEPHONE]` et `[EMAIL]`, jamais les valeurs.
- [x] AC2 — L'état du copilote rend la question entière.

## Hors périmètre

- Les liens : P261.11.

## Notes d'implémentation

- Ablation : sans l'appel à `masquer()`, le test rougit sur le numéro (relevé avant le correctif).
