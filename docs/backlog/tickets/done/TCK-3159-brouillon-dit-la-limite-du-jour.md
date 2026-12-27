---
id: TCK-3159
title: "Le brouillon refusé dit la limite du jour ou la coupure, pas une panne"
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
tags: [front, messagerie, copilote, pistes, adr-0131]
---

## Objectif utilisateur

L'agent dont le brouillon est refusé sait si l'assistant revient demain, ou s'il a été désactivé.

## Contexte

Réf : **P261.07** du fichier de pistes.

Le résumé et la question disent déjà la limite du jour et la coupure (ADR-0131 § 4). Le brouillon disait une panne dans
tous les cas, ce qui invite à recommencer pour rien.

## Contraintes strictes (métier)

- Les phrases existantes, sans texte neuf.
- Une vraie panne, ou un droit perdu, garde la phrase d'échec.

## Delta à produire

- [x] Le brouillon rend l'état de l'assistant quand le refus a une raison à dire.
- [x] Tests dans `BrouillonDuComposeur.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Limite du jour : « Il revient demain à 00:00 ».
- [x] AC2 — Coupure : la phrase de l'agence ou celle de la plateforme.
- [x] AC3 — La raison se dit aussi en redemandant un brouillon, et le brouillon déjà reçu reste.

## Hors périmètre

- Le bouton « Proposer une réponse », qui reste offert quand la fonction est coupée.
- Une vraie panne en redemandant un brouillon : le brouillon reçu reste, sans message, comme avant.

## Notes d'implémentation

- Ablation : sans la lecture de la raison, quatre tests rougissent.
