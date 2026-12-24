---
id: TCK-3422
title: "Tablette et téléphone couché : la messagerie descend jusqu'au bas de l'écran"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  adr:
    - "docs/adr/0090-la-coque-de-app-sans-barre-du-haut.md"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-288--téléphone-couché-et-tablette"
tags: [front, messagerie, responsive, pistes, adr-0090]
---

## Objectif utilisateur

Sur une tablette ou un téléphone couché, la conversation et la liste occupent toute la hauteur de l'écran.

## Contexte

Réf : **P288.05** du fichier de pistes. De `md` à `lg`, le cadre retirait encore la hauteur de la barre du haut, supprimée par ADR-0090 § 2.

## Contraintes strictes

- Rien ne change sous `md` ni dès `lg`.

## Delta à produire

- [x] Dès `md`, le fil prend tout l'écran ; la liste ne retire que la marge haute de l'enveloppe.
- [x] Le plancher de hauteur ne vaut plus que sous `md`.
- [x] Le commentaire de la page décrit la coque d'aujourd'hui.

## Critères d'acceptation

- [x] AC1 — À 844 × 390, 820 × 1180 et 1023 × 768, le cadre finit au bord bas, liste comme fil.
- [x] AC2 — À 844 × 390, plus rien ne défile autour de la liste.
- [x] AC3 — À 1024 × 768, aucun écart.

## Hors périmètre

- La hauteur des barres au téléphone couché (P288.07, P288.10).

## Notes d'implémentation

- Banc hors du dépôt : classes lues dans le code, CSS compilé du dépôt, Chrome sans fenêtre, coque réduite à son `<main>` et à son enveloppe. Avant, il rend les nombres du mesureur au pixel près.
- Bas du cadre avant → après : fil 384 → 390, 1124 → 1180, 712 → 768 ; liste 416 → 390 (26 px de défilement → 0), 1124 → 1180, 712 → 768.
- Ablation : les anciennes hauteurs et l'ancien plancher rendus, 2 rouges.
